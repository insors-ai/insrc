import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { constants } from 'node:fs';
import { chmod, lstat, open, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { BUNDLE_LIMITS, canonicalJson, digest } from '../out/installer/release-descriptor.js';
import { controlBinding } from '../out/installer/native.js';
import { readBoundedFile } from '../out/installer/safe-zip.js';
import { qualificationSocketIdentity } from '../out/installer/qualification-delivery.js';
import { parseQualificationDaemonLaunch, parseQualificationDaemonObservation, qualificationDaemonObservationLimit } from '../out/installer/qualification-daemon-timing.js';
import { readDaemonIdentity, daemonSocketMatch } from '../out/installer/daemon-identity-record.js';
import { probeDataLease } from '../out/installer/daemon-data-lease.js';
import { resolveInstallationLocation } from '../out/installer/location.js';
import { qualificationPolicy } from '../src/installer/operation-time-budgets.mjs';
import { sameQualificationFile } from './installer-qualification-evidence.mjs';

const sha256 = /^[a-f0-9]{64}$/;
const publishLock = 'qualification.lock';
const deliverySocket = 'qualification.sock';
const timingRoles = new Set([
  'bootstrap-publication', 'terminal', 'manager', 'lifetime-wrapper', 'dev-preparation', 'ollama-service',
  'daemon',
]);

/** Track ownership from before the first startup action, including a failure
 * before the broker handle can be returned to the caller. */
export function qualificationDeliveryLifetime(start = openInstallerPrivateDelivery) {
  let broker, attempted = false, confirmedClosed = true, closure;
  return {
    get confirmedClosed() { return confirmedClosed; },
    get closure() { return attempted ? closure : { state: 'not-opened' }; },
    async open(options) {
      if (attempted) throw new Error('Qualification delivery already attempted startup');
      attempted = true;
      confirmedClosed = false;
      try { broker = await start(options); return broker; }
      catch (error) { confirmedClosed = error?.code !== 'resource-close-uncertain'; throw error; }
    },
    async close() {
      if (!broker) return;
      closure = await broker.close();
      confirmedClosed = true;
    },
  };
}

function matchesSecret(candidate, secret) {
  return typeof candidate === 'string' && sha256.test(candidate)
    && timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(secret, 'hex'));
}

async function serveAsset(root, role, reference, response) {
  if (!Number.isSafeInteger(reference.bytes) || reference.bytes < 1 || !sha256.test(reference.sha256)
    || /[\\:\u0000-\u001f\u007f]/.test(reference.path) || reference.path.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Private delivery cannot read an invalid artifact role');
  }
  const path = join(root, reference.path);
  if (await realpath(path) !== path) throw new Error('Private delivery role is aliased: ' + role);
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const start = await file.stat({ bigint: true });
    if (!start.isFile() || start.nlink !== 1n || start.size !== BigInt(reference.bytes)) throw new Error('Private delivery role changed: ' + role);
    const hash = createHash('sha256');
    let size = 0;
    const meter = new Transform({
      transform(chunk, _encoding, done) {
        size += chunk.length;
        hash.update(chunk);
        done(size > reference.bytes ? new Error('Private delivery exceeded its role size') : null, chunk);
      },
    });
    response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': reference.bytes });
    await pipeline(file.createReadStream({ autoClose: false, end: reference.bytes - 1 }), meter, response);
    if (size !== reference.bytes || hash.digest('hex') !== reference.sha256
      || !sameQualificationFile(start, await file.stat({ bigint: true }))
      || !sameQualificationFile(start, await lstat(path, { bigint: true }))) {
      throw new Error('Private delivery bytes differ from their sealed role: ' + role);
    }
    return { bytes: size, sha256: reference.sha256 };
  } finally { await file.close(); }
}

/** Local only. Each artifact URL maps to one sealed role for this live owner. */
export async function openInstallerPrivateDelivery({ root, scope, assertOwner, assets, descriptors, ideScripts, timingProfile = 'normal',
  timingReleases, signal, retainClosure = false }) {
  assertOwner();
  if (timingProfile !== 'normal' && (timingProfile !== 'slow-vm' || scope.target.os !== process.platform
    || !['darwin', 'linux'].includes(scope.target.os))) {
    throw new Error('Invalid private qualification timing profile');
  }
  const phaseRoot = dirname(scope.home);
  const binding = controlBinding();
  if (signal?.aborted || scope.home !== join(phaseRoot, 'home') || scope.scratch !== join(phaseRoot, 'scratch')
    || await realpath(phaseRoot) !== phaseRoot || !binding.safePath(phaseRoot, true, true)
    || !binding.safePath(scope.home, true, true) || !binding.safePath(scope.scratch, true, true)) {
    throw new Error('Private delivery requires its exact owner-controlled phase root');
  }
  const secret = randomBytes(32).toString('hex');
  const scopeHeader = Buffer.from(canonicalJson(scope)).toString('base64url');
  const endpoint = join(phaseRoot, deliverySocket);
  const handle = binding.acquire(join(phaseRoot, publishLock));
  let active = 'predecessor', closing = false, closePromise;
  const sockets = new Set(), inFlight = new Set(), consumed = new Map(), authorizedIde = new Map(), errors = [];
  const timing = [];
  const daemonTiming = new Map();
  const daemonLaunches = new Map();
  function timingResponse(response) {
    if (timingProfile === 'normal') { response.writeHead(204); response.end(); return; }
    response.writeHead(200, { 'content-type': 'text/plain', 'content-length': timingProfile.length });
    response.end(timingProfile);
  }
  function registerTiming(role, phase) {
    if (!timing.some(entry => entry.endpoint === phase && entry.role === role)) timing.push({ role, endpoint: phase, profile: timingProfile });
  }
  async function readDaemonTiming(request, phase) {
    const limit = qualificationDaemonObservationLimit;
    const expectedBytes = Number(request.headers['content-length']);
    if (!Number.isSafeInteger(expectedBytes) || expectedBytes < 1 || expectedBytes > limit) throw new Error('Invalid timing observation size');
    const chunks = [];
    let bytes = 0;
    for await (const chunk of request) {
      bytes += chunk.length;
      if (bytes > expectedBytes) throw new Error('Invalid timing observation size');
      chunks.push(chunk);
    }
    if (bytes !== expectedBytes) throw new Error('Invalid timing observation size');
    assertOwner();
    if (closing || signal?.aborted || !binding.held(handle) || phase !== active || scope.scenarioId !== 'install-upgrade') {
      throw new Error('No matching live timing phase');
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  const expectedTimingRelease = phase => timingReleases?.[phase] ?? descriptors[phase]?.content.manifest.releaseId;
  function registerDaemonLaunch(input, phase) {
    const launch = parseQualificationDaemonLaunch(input);
    if (!launch) throw new Error('Invalid daemon timing launch');
    if (timingProfile === 'slow-vm') {
      const selectedRelease = launch.releaseId === expectedTimingRelease(phase);
      const rollbackRelease = phase === 'successor' && launch.releaseId === expectedTimingRelease('predecessor');
      if (!selectedRelease && !rollbackRelease) throw new Error('Daemon timing admission does not match the selected release');
      // Only the first selected activation can supply evidence for this phase.
      // A rollback or restart can still obtain the budget needed for startup.
      if (selectedRelease && !daemonLaunches.has(phase)) daemonLaunches.set(phase, launch);
    }
    registerTiming('daemon', phase);
  }
  function recordDaemonTiming(input, phase) {
    const observed = parseQualificationDaemonObservation(input);
    const launch = daemonLaunches.get(phase);
    const policy = qualificationPolicy(timingProfile);
    if (!observed || !launch || observed.profile !== timingProfile || Object.keys(launch).some(key => observed[key] !== launch[key])
      || observed.verificationMs !== policy.runtime.verificationMs || observed.shutdownMs !== policy.lifecycle.shutdownMs
      || !['lifetime-wrapper', 'daemon'].every(role => timing.some(row => row.endpoint === phase && row.role === role))) {
      throw new Error('Timing observation does not match the live phase');
    }
    const row = { ...observed, endpoint: phase, installationId: scope.installationId };
    const previous = daemonTiming.get(phase);
    if (previous) {
      if (canonicalJson(previous) !== canonicalJson(row)) throw new Error('Conflicting daemon timing observation');
      return;
    }
    // Role requests reserve the launch. The published ready identity and its
    // live native lease corroborate the wrapper's first observation.
    const location = resolveInstallationLocation(scope.installationId, { home: scope.home, os: scope.target.os });
    const identity = readDaemonIdentity(location);
    if (!identity || identity.admission.purpose !== 'activation' || identity.admission.operationId !== observed.operationId
      || identity.ready.sessionId !== observed.sessionId || identity.ready.identity.releaseId !== observed.releaseId
      || identity.ready.identity.instanceId !== observed.instanceId || daemonSocketMatch(location, identity) !== 'exact'
      || probeDataLease(location) !== 'held') {
      throw new Error('Daemon timing observation lacks live managed readiness');
    }
    daemonTiming.set(phase, row);
  }
  async function recordTransfer(role, transfer, response) {
    inFlight.add(transfer);
    try {
      const bytes = await transfer;
      assertOwner();
      consumed.set(role, bytes);
    } catch (error) { errors.push(error.message); response.destroy(); }
    finally { inFlight.delete(transfer); }
  }
  const server = createServer(async (request, response) => {
    const refuse = status => { response.writeHead(status); response.end(); };
    const daemonAdmission = request.method === 'POST' && request.url === '/timing/daemon';
    const daemonObservation = request.method === 'POST' && request.url === '/daemon-timing';
    if (closing || signal?.aborted || (!daemonAdmission && !daemonObservation && request.method !== 'GET')
      || request.headers['x-insrc-qualification-scope'] !== scopeHeader
      || !matchesSecret(request.headers['x-insrc-qualification-secret'], secret)) { refuse(403); return; }
    try {
      assertOwner();
      if (!binding.held(handle)) throw new Error('Private delivery lost its native owner lock');
      if (inFlight.size >= 8) { refuse(503); return; }
      if (daemonAdmission || daemonObservation) {
        const phase = active;
        const timingRequest = readDaemonTiming(request, phase).then(input => {
          if (daemonAdmission) registerDaemonLaunch(input, phase);
          else recordDaemonTiming(input, phase);
        });
        inFlight.add(timingRequest);
        try {
          await timingRequest;
          if (daemonAdmission) timingResponse(response);
          else refuse(204);
        }
        catch { errors.push('qualification-evidence-invalid'); refuse(409); }
        finally { inFlight.delete(timingRequest); }
        return;
      }
      const paths = request.url?.split('/') ?? [];
      const timingRole = paths[2];
      if (paths[1] === 'timing' && paths.length === 3 && timingRoles.has(timingRole)) {
        // Earlier installed daemons can request timing without a launch tuple.
        // Only the registered POST path can establish a launch for evidence.
        if (timingRole === 'daemon' && scope.scenarioId !== 'install-upgrade') { refuse(403); return; }
        registerTiming(timingRole, active);
        timingResponse(response);
        return;
      }
      if (paths[1] === 'ide' && paths.length === 4) {
        const selected = ideScripts?.[active];
        if (!selected || scope.surface === 'manual' || paths[2] !== selected.releaseId || paths[3] !== selected.sha256) { refuse(403); return; }
        authorizedIde.set(active, selected);
        response.writeHead(204);
        response.end();
        return;
      }
      if (paths[1] === 'descriptor' && paths.length <= 3 && scope.mode === 'bundle') {
        const item = paths[2] ? Object.entries(descriptors).find(([, value]) => value.content.manifest.releaseId === paths[2]) : [active, descriptors[active]];
        if (!item?.[1] || (active === 'predecessor' && item[0] !== active)) { refuse(404); return; }
        const [role, { content, manifest }] = item;
        const transfer = (async () => {
          const manifestPath = join(root, manifest.path);
          if (await realpath(manifestPath) !== manifestPath) throw new Error('Private manifest is aliased');
          const bytes = await readBoundedFile(manifestPath, BUNDLE_LIMITS.descriptorBytes);
          if (bytes.length !== manifest.bytes || digest(bytes) !== manifest.sha256) throw new Error('Private manifest differs from the sealed candidate');
          assertOwner();
          const data = canonicalJson({ content, manifest: bytes.toString('base64'), sha256: manifest.sha256 });
          response.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) });
          await pipeline(Readable.from([data]), response);
          return { bytes: manifest.bytes, sha256: manifest.sha256 };
        })();
        await recordTransfer(role + 'Manifest', transfer, response);
        return;
      }
      if (paths[1] !== 'asset' || paths.length !== 3 || !paths[2]) { refuse(404); return; }
      const url = Buffer.from(paths[2], 'base64url').toString('utf8');
      if (Buffer.from(url).toString('base64url') !== paths[2]) { refuse(404); return; }
      const selected = assets.get(url);
      if (!selected || (selected.endpoint && (selected.endpoint !== active || (scope.mode !== 'bundle' && !selected.sharedControl)))) { refuse(404); return; }
      const transfer = serveAsset(selected.root ?? root, selected.role, selected.reference, response);
      await recordTransfer(selected.role, transfer, response);
    } catch (error) {
      errors.push(error.message);
      if (response.headersSent) response.destroy();
      else refuse(500);
    }
  });
  server.on('connection', socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    if (closing || sockets.size > 12) socket.destroy();
  });
  server.on('error', error => errors.push(error.message));
  const stop = () => { for (const socket of sockets) socket.destroy(); };
  const close = () => {
    if (closePromise) return closePromise;
    closing = true;
    signal?.removeEventListener('abort', stop);
    closePromise = (async () => {
      const pending = [...inFlight];
      const socketCloses = retainClosure
        ? Promise.all([...sockets].map(socket => new Promise(resolve => socket.once('close', resolve))))
        : undefined;
      const closed = server.listening ? new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      }) : Promise.resolve();
      stop();
      try {
        await closed;
        if (socketCloses) await socketCloses;
        const transfers = await Promise.allSettled(pending);
        if (transfers.some(transfer => transfer.status === 'rejected')) throw new Error('A private delivery transfer had to be interrupted');
      } finally { binding.close(handle); }
      if (!retainClosure) return;
      const endpointState = await lstat(endpoint).catch(error => { if (error.code !== 'ENOENT') throw error; });
      if (server.listening || sockets.size || inFlight.size || endpointState) throw new Error('Private delivery transport still has live resources');
      const probe = binding.acquire(join(phaseRoot, publishLock));
      binding.close(probe);
      return { state: 'closed', endpoint, listening: server.listening, sockets: sockets.size,
        transfers: inFlight.size, endpointPresent: Boolean(endpointState), ownerLockReleased: true };
    })().catch(cause => { throw Object.assign(new Error('Private delivery closure is uncertain', { cause }), { code: 'resource-close-uncertain' }); });
    return closePromise;
  };
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(endpoint, () => { server.off('error', reject); resolve(); });
    });
    await chmod(endpoint, 0o600);
    signal?.addEventListener('abort', stop, { once: true });
    assertOwner();
    return {
      hint: JSON.stringify({ scope, secret, scopeHeader, daemonSocketIdentity: qualificationSocketIdentity(endpoint) }),
      advance() {
        assertOwner();
        if (closing || active !== 'predecessor' || inFlight.size || errors.length) throw new Error('Private delivery cannot advance to the successor');
        active = 'successor';
      },
      async observe() {
        await Promise.allSettled([...inFlight]);
        return { consumed: Object.fromEntries(consumed), errors: [...errors], timing: structuredClone(timing),
          ...(timingProfile === 'slow-vm' && { daemonTiming: structuredClone([...daemonTiming.values()]) }),
          ...(ideScripts && { authorizedIde: Object.fromEntries(authorizedIde) }) };
      },
      daemonTimingStatus(endpoint) {
        assertOwner();
        if (closing || signal?.aborted || active !== endpoint || !binding.held(handle)) {
          throw new Error('Private delivery has no matching live timing endpoint');
        }
        return { observed: structuredClone(daemonTiming.get(endpoint)), failed: errors.length > 0 };
      },
      close,
    };
  } catch (error) { await close(); throw error; }
}

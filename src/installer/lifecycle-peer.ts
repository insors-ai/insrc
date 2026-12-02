import { chmodSync } from 'node:fs';
import type { ChildProcess } from 'node:child_process';
import { createConnection, createServer } from 'node:net';
import type { Socket } from 'node:net';
import { join } from 'node:path';
import { InstallerError, LaunchNotStartedError, MAX_CONTROL_BYTES } from './contracts.js';
import type { ControllerSnapshot, InstallationLocation, Target } from './contracts.js';
import type { PreparedCandidate } from './bundle.js';
import { inspectController, readPrivateControlRecord, readPrivateOperationData } from './controller-store.js';
import { probeDataLease } from './daemon-data-lease.js';
import { daemonSocketMatch, readDaemonIdentity, removeExitedSocket } from './daemon-identity-record.js';
import type { DaemonIdentityRecord } from './daemon-identity-record.js';
import { parseDaemonIdentity, parseLaunchAdmission, parseReadyEvidence, parseShutdownAccepted, parseShutdownCompletion, parseShutdownRequest } from './lifecycle-evidence.js';
import { assertPrivateLifecycleRoot } from './lifecycle-root.js';
import { readMigrationExit, readShutdownExit } from './lifetime-receipts.js';
import { prepareLifetimeLaunch } from './lifetime-launch.js';
import { openLiveAdmission } from './live-admission.js';
import { migrationHookEntry } from './managed-launch.js';
import { resolveInstalledControl } from './installed-receipt.js';
import { controlBinding } from './native.js';
import { operationTimeBudgets } from './operation-time-budgets.mjs';
import type { IntegrityOperation } from './operation-integrity.js';
import type { DaemonIdentity, DaemonObservation, LaunchAdmission, LifecyclePort, ReadyEvidence, ShutdownCompletion, ShutdownRequest } from './peer-contracts.js';
import { canonicalJson } from './release-descriptor.js';

const uncertain = () => new InstallerError('shutdown-uncertain', 'Exact daemon control, actual exit, or released data ownership is uncertain');
const rpcMs = 3_000;

function receiveFrame(socket: Socket, receive: (input: unknown) => void, reject: () => void): void {
  let text = '', size = 0;
  socket.setEncoding('utf8');
  socket.on('data', chunk => {
    size += Buffer.byteLength(chunk);
    if (size > MAX_CONTROL_BYTES) { reject(); return; }
    text += chunk;
    const line = text.indexOf('\n');
    if (line < 0) return;
    try {
      if (text.slice(line + 1).trim()) throw uncertain();
      receive(JSON.parse(text.slice(0, line)) as unknown);
    } catch { reject(); }
  });
}

function control(location: InstallationLocation, record: DaemonIdentityRecord, method: string, request?: ShutdownRequest,
  inspection?: { operationId: string; signal: AbortSignal }): Promise<unknown> {
  inspection?.signal.throwIfAborted();
  assertPrivateLifecycleRoot(location);
  const params = { installationId: location.installationId, capability: record.admission.completionNonce,
    ...(request ? { request } : {}),
    ...(inspection ? { immediateStopOperationId: inspection.operationId } : {}) };
  const frame = JSON.stringify({ method, id: 1, params }) + '\n';
  return new Promise((resolve, reject) => {
    const socket = createConnection(location.daemonEndpoint.address);
    let settled = false;
    const deadline = setTimeout(failed, rpcMs);
    function finish(value: unknown, error?: InstallerError): void {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      inspection?.signal.removeEventListener('abort', failed);
      socket.destroy();
      if (error) reject(error); else resolve(value);
    }
    function failed(): void { finish(undefined, uncertain()); }
    inspection?.signal.addEventListener('abort', failed, { once: true });
    socket.on('error', failed);
    socket.once('close', failed);
    receiveFrame(socket, input => {
      const reply = input as { id?: number; result?: unknown; error?: unknown };
      if (!reply || reply.id !== 1 || Object.keys(reply).length !== 2) throw uncertain();
      if (Object.hasOwn(reply, 'result')) finish(reply.result);
      else if (request?.mode === 'immediate' && reply.error === 'shutdown-immediate-unsupported') {
        finish(undefined, new InstallerError('shutdown-immediate-unsupported', 'Immediate shutdown is unavailable on this installed target'));
      } else throw uncertain();
    }, failed);
    socket.once('connect', () => socket.write(frame));
  });
}

function bindLifecycleStatus(location: InstallationLocation, record: DaemonIdentityRecord, reply: unknown): DaemonIdentity {
  const identity = parseDaemonIdentity(reply, record.ready.identity);
  if (canonicalJson(readDaemonIdentity(location)) !== canonicalJson(record)) throw uncertain();
  return identity;
}

export async function reachableIdentity(location: InstallationLocation, record: DaemonIdentityRecord): Promise<DaemonIdentity> {
  return bindLifecycleStatus(location, record, await control(location, record, 'daemon.lifecycleStatus'));
}

interface CompletionLane {
  readonly record: DaemonIdentityRecord;
  readonly request: ShutdownRequest;
  readonly proof: Promise<ShutdownCompletion>;
  close(): void;
}

async function listenForExit(location: InstallationLocation, record: DaemonIdentityRecord, request: ShutdownRequest, waitMs: number): Promise<CompletionLane> {
  assertPrivateLifecycleRoot(location);
  const sockets = new Set<Socket>();
  let resolveProof!: (value: ShutdownCompletion) => void;
  let rejectProof!: (reason: Error) => void;
  const proof = new Promise<ShutdownCompletion>((resolve, reject) => { resolveProof = resolve; rejectProof = reject; });
  void proof.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  const server = createServer(socket => {
    if (closed || sockets.size >= 8) { socket.destroy(); return; }
    sockets.add(socket);
    const expires = setTimeout(() => socket.destroy(), rpcMs);
    socket.on('error', () => socket.destroy());
    socket.once('close', () => { clearTimeout(expires); sockets.delete(socket); });
    receiveFrame(socket, input => {
      const completion = parseShutdownCompletion(input, request);
      resolveProof(completion);
      close();
    }, () => socket.destroy());
  });
  function close(): void {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    for (const socket of sockets) socket.destroy();
    server.close();
    rejectProof(uncertain());
  }
  try {
    await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(request.completionEndpoint, resolve); });
    if (location.daemonEndpoint.kind === 'unix') chmodSync(request.completionEndpoint, 0o600);
    timer = setTimeout(close, waitMs);
    return { record, request, proof, close };
  } catch (error) { close(); throw error; }
}

function permitsNeverStarted(location: InstallationLocation, snapshot: ControllerSnapshot): boolean {
  const prior = snapshot.lastResult;
  if (!prior) return true;
  if (prior.phase !== 'stopped' || prior.candidateId !== undefined || prior.predecessorId !== undefined) return false;
  // S3 can leave a historical stopped result after closing pre-delivery work.
  // Only that exact protected cleanup proof permits a subsequent first boot.
  const operations = join(location.home, 'install', 'operations');
  const directory = join(operations, prior.operationId);
  const file = join(directory, 'install-retry.json'), binding = controlBinding();
  if (!binding.safePath(operations, true, true) || !binding.safePath(directory, true, true)
    || !binding.safePath(file, false, true)) return false;
  return canonicalJson(readPrivateControlRecord(file)) === canonicalJson({ schemaVersion: 1, installationId: location.installationId,
    home: location.home, operationId: prior.operationId, cleanupComplete: true });
}

function previousShutdown(location: InstallationLocation, snapshot: ControllerSnapshot, identity: DaemonIdentity): ShutdownRequest | undefined {
  const operation = snapshot.lastResult?.phase === 'stopped' ? snapshot.lastResult.operationId : undefined;
  if (!operation) return undefined;
  const raw = readPrivateControlRecord(join(location.home, 'install', 'operations', operation, 'shutdown.json'));
  if ((raw as { operationId?: unknown })?.operationId !== operation) throw uncertain();
  return parseShutdownRequest(raw, location, identity);
}

function confirmedExit(location: InstallationLocation, record: DaemonIdentityRecord, request: ShutdownRequest, proof: unknown): ShutdownCompletion {
  const completion = parseShutdownCompletion(proof, request);
  if (probeDataLease(location) !== 'released' || canonicalJson(readDaemonIdentity(location)) !== canonicalJson(record)) throw uncertain();
  return completion;
}

/** Read the exact selected POSIX daemon without acquiring a lock or unlinking an endpoint.
 * Conflicting evidence suppresses lifecycle and recovery projection. Missing
 * readiness alone is expected while a controller operation is in flight. */
export async function observeInstalledDaemon(location: InstallationLocation, snapshot: ControllerSnapshot,
  candidate: PreparedCandidate): Promise<DaemonObservation | { state: 'conflict' }> {
  const unclear = { state: 'uncertain' } as const;
  const conflict = { state: 'conflict' } as const;
  try {
    const record = readDaemonIdentity(location);
    if (!record) return unclear;
    if (snapshot.installation.activeReleaseId !== candidate.releaseId || record.admission.controllerRevision > snapshot.revision) return conflict;
    const selected = record.ready.identity.releaseId === candidate.releaseId;
    if (selected) {
      if (record.ready.candidateInventorySha256 !== candidate.inventorySha256) return conflict;
    } else {
      // A successor may publish its identity just before the manager selects
      // it. The exact retained live admission permits discovery of that
      // operation for recovery without presenting the successor as selected.
      const { operation } = snapshot;
      if (!operation || operation.candidateId !== record.ready.identity.releaseId ||
        operation.operationId !== record.admission.operationId || record.admission.purpose !== 'activation' ||
        (operation.phase !== 'activating' && operation.phase !== 'blocked') ||
        canonicalJson(readPrivateOperationData(location, operation.operationId, 'admission')) !== canonicalJson(record.admission)) return conflict;
    }
    const socket = daemonSocketMatch(location, record);
    if (socket === 'different') return conflict;
    if (socket === 'exact') {
      const reply = await control(location, record, 'daemon.lifecycleStatus').then(value => ({ value }), () => undefined);
      if (reply) {
        // Authenticated lifecycleStatus asserts the exact daemon's data lease.
        const identity = bindLifecycleStatus(location, record, reply.value);
        if (daemonSocketMatch(location, record) !== 'exact') return conflict;
        return selected ? { state: 'present', identity, endpoint: location.daemonEndpoint } : unclear;
      }
    }
    if (!selected) return unclear;
    try {
      const shutdown = previousShutdown(location, snapshot, record.ready.identity);
      if (!shutdown) return unclear;
      // The bound wrapper writes this only after the exact daemon exits.
      // Discovery needs no data lease to read the receipt.
      readShutdownExit(location, shutdown, { readOnly: true });
    } catch { return unclear; }
    if (canonicalJson(readDaemonIdentity(location)) !== canonicalJson(record) || daemonSocketMatch(location, record) === 'different') return conflict;
    return { state: 'absent', resourceOwnershipReleased: true, evidence: { kind: 'observed-exit', identity: record.ready.identity } };
  } catch { return conflict; }
}

type ShutdownPeer = Pick<LifecyclePort, 'observe' | 'shutdown' | 'waitShutdownCompletion' | 'reconcileShutdown'>
  & Required<Pick<LifecyclePort, 'inspectImmediate'>>;

export function lifecycleShutdownPeer(waitMs = operationTimeBudgets().lifecycle.shutdownMs): ShutdownPeer {
  const lanes = new Map<string, CompletionLane>();
  const key = (location: InstallationLocation, operation: string) => location.home + '\0' + operation;
  const release = (location: InstallationLocation, record: DaemonIdentityRecord, request: ShutdownRequest, proof: unknown) => {
    const completion = confirmedExit(location, record, request, proof);
    removeExitedSocket(location, record);
    return completion;
  };
  return {
    async inspectImmediate(location, releaseId, input, signal) {
      try {
        signal.throwIfAborted();
        if (input.mode !== 'graceful') return false;
        const record = readDaemonIdentity(location);
        if (!record || record.ready.identity.releaseId !== releaseId || daemonSocketMatch(location, record) !== 'exact') return false;
        const request = parseShutdownRequest(input, location, record.ready.identity);
        const reply = await control(location, record, 'daemon.lifecycleStatus', undefined,
          { operationId: request.operationId, signal }) as { operationId?: unknown; eligible?: unknown; identity?: unknown } | null;
        return !signal.aborted && !!reply && Object.keys(reply).sort().join(',') === 'eligible,identity,operationId'
          && reply.operationId === request.operationId && reply.eligible === true
          && bindLifecycleStatus(location, record, reply.identity).state === 'draining'
          && daemonSocketMatch(location, record) === 'exact';
      } catch { return false; }
    },
    async observe(location): Promise<DaemonObservation> {
      try {
        const selected = inspectController(location);
        if (selected.kind !== 'present') return { state: 'uncertain' };
        const { snapshot } = selected;
        const record = readDaemonIdentity(location);
        if (!record) {
          if (!snapshot.installation.activeReleaseId && permitsNeverStarted(location, snapshot)
            && (!snapshot.operation || snapshot.operation.phase === 'preparing')
            && probeDataLease(location) === 'absent') {
            return { state: 'absent', resourceOwnershipReleased: true, evidence: { kind: 'never-started' } };
          }
          return { state: 'uncertain' };
        }
        if (snapshot.installation.activeReleaseId !== record.ready.identity.releaseId) return { state: 'uncertain' };
        try {
          const identity = await reachableIdentity(location, record);
          return { state: 'present', identity, endpoint: location.daemonEndpoint };
        } catch {
          const shutdown = previousShutdown(location, snapshot, record.ready.identity);
          if (!shutdown) return { state: 'uncertain' };
          confirmedExit(location, record, shutdown, readShutdownExit(location, shutdown));
          return { state: 'absent', resourceOwnershipReleased: true, evidence: { kind: 'observed-exit', identity: record.ready.identity } };
        }
      } catch { return { state: 'uncertain' }; }
    },
    async shutdown(location, input) {
      const record = readDaemonIdentity(location);
      if (!record) throw uncertain();
      const request = parseShutdownRequest(input, location, record.ready.identity);
      const identity = key(location, request.operationId);
      const existing = lanes.get(identity);
      if (existing) {
        parseShutdownRequest(request, location, existing.record.ready.identity, existing.request);
        if (canonicalJson(existing.record) !== canonicalJson(record)) throw uncertain();
      } else {
        const lane = await listenForExit(location, record, request, waitMs);
        lanes.set(identity, lane);
        void lane.proof.catch(() => { if (lanes.get(identity) === lane) lanes.delete(identity); });
      }
      try { return parseShutdownAccepted(await control(location, record, 'daemon.shutdown', request), request); }
      catch (error) {
        if (!existing) { lanes.get(identity)?.close(); lanes.delete(identity); }
        throw error;
      }
    },
    async waitShutdownCompletion(location, input) {
      const identity = key(location, input.operationId), lane = lanes.get(identity);
      if (!lane) throw uncertain();
      const request = parseShutdownRequest(input, location, lane.record.ready.identity, lane.request);
      try { return release(location, lane.record, request, await lane.proof); }
      finally { lane.close(); lanes.delete(identity); }
    },
    async reconcileShutdown(location, input) {
      try {
        const record = readDaemonIdentity(location);
        if (!record) return undefined;
        const request = parseShutdownRequest(input, location, record.ready.identity);
        return release(location, record, request, readShutdownExit(location, request));
      } catch { return undefined; }
    },
  };
}

function launchEvent(child: ChildProcess, kind: 'ready' | 'migration-admitted'): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const deadline = setTimeout(failed, operationTimeBudgets().manager.fileMs);
    function cleanup(): void {
      clearTimeout(deadline);
      child.off('error', failed);
      child.off('exit', failed);
      child.off('disconnect', failed);
      child.off('message', received);
    }
    function failed(): void {
      cleanup();
      reject(new InstallerError('readiness-uncertain', 'The detached wrapper did not prove the exact launch admission'));
    }
    function received(input: unknown): void {
      if (!input || typeof input !== 'object') { failed(); return; }
      const frame = input as Record<string, unknown>;
      if (frame['kind'] !== kind || Object.keys(frame).length !== 2) { failed(); return; }
      cleanup();
      resolve(frame[kind === 'ready' ? 'evidence' : 'admission']);
    }
    child.once('error', failed);
    child.once('exit', failed);
    child.once('disconnect', failed);
    child.on('message', received);
    if (!child.connected || child.exitCode !== null || child.signalCode !== null) failed();
  });
}

export function lifecyclePeer(location: InstallationLocation, target: Target): LifecyclePort {
  const shutdown = lifecycleShutdownPeer();
  function candidateAdmission(candidate: PreparedCandidate, input: LaunchAdmission, purpose: LaunchAdmission['purpose']) {
    const admission = parseLaunchAdmission(input, location, input);
    if (admission.purpose !== purpose || candidate.releaseId !== admission.candidateReleaseId
      || candidate.inventorySha256 !== admission.candidateInventorySha256) throw uncertain();
    return admission;
  }
  function assertSelected(expected: PreparedCandidate, installed: PreparedCandidate): void {
    if (canonicalJson(installed) !== canonicalJson(expected)) {
      throw new InstallerError('candidate-conflict', 'The admitted release differs from the verified installed candidate');
    }
  }
  async function launch(prepared: Awaited<ReturnType<typeof prepareLifetimeLaunch>>, admission: LaunchAdmission,
    assertLiveOwner: () => void, kind: 'ready' | 'migration-admitted'): Promise<unknown> {
    let owner: Awaited<ReturnType<typeof openLiveAdmission>>;
    try {
      const lease = probeDataLease(location);
      if (lease === 'held' || lease === 'unknown') throw uncertain();
      owner = await openLiveAdmission(location, admission, assertLiveOwner);
    } catch (cause) { throw new LaunchNotStartedError(cause); }
    try {
      return await launchEvent(await prepared.launch(owner.reference, assertLiveOwner), kind);
    } finally { await owner.close(); }
  }
  async function reconcile(admission: LaunchAdmission, candidate?: PreparedCandidate, integrity?: IntegrityOperation): Promise<ReadyEvidence> {
    const record = readDaemonIdentity(location);
    if (!record) throw uncertain();
    parseLaunchAdmission(record.admission, location, admission);
    const ready = parseReadyEvidence(record.ready, location, admission);
    if (candidate) {
      candidateAdmission(candidate, admission, 'activation');
      assertSelected(candidate, (await resolveInstalledControl(location, admission.candidateReleaseId, target, { integrity })).candidate);
    }
    if ((await reachableIdentity(location, record)).state !== 'ready' || probeDataLease(location) !== 'held') throw uncertain();
    return ready;
  }
  return {
    ...shutdown,
    async activate(candidate, input, assertLiveOwner, integrity) {
      const admission = candidateAdmission(candidate, input, 'activation');
      let prepared: Awaited<ReturnType<typeof prepareLifetimeLaunch>>;
      try {
        prepared = await prepareLifetimeLaunch(location, target, admission, integrity);
        assertSelected(candidate, prepared.selected.candidate);
      } catch (cause) { throw new LaunchNotStartedError(cause); }
      const existing = readDaemonIdentity(location), snapshot = inspectController(location);
      if (existing && snapshot.kind === 'present') {
        let prior: ShutdownRequest | undefined;
        try { prior = previousShutdown(location, snapshot.snapshot, existing.ready.identity); } catch { /* Missing exit evidence stays unavailable. */ }
        if (prior) await shutdown.reconcileShutdown(location, prior);
      }
      const reported = parseReadyEvidence(await launch(prepared, admission, assertLiveOwner, 'ready'), location, admission);
      const confirmed = await reconcile(admission);
      if (canonicalJson(reported) !== canonicalJson(confirmed)) throw uncertain();
      return confirmed;
    },
    async reconcileActivation(candidate, input, integrity) {
      try { return await reconcile(input, candidate, integrity); }
      catch { return undefined; }
    },
    async launchMigration(candidate, input, assertLiveOwner, integrity) {
      const admission = candidateAdmission(candidate, input, 'migration');
      let prepared: Awaited<ReturnType<typeof prepareLifetimeLaunch>>;
      try {
        prepared = await prepareLifetimeLaunch(location, target, admission, integrity);
        assertSelected(candidate, prepared.selected.candidate);
        if (!prepared.selected.inventory.files.some(file => file.path === migrationHookEntry)) {
          throw new InstallerError('migration-unavailable', 'The selected release does not contain its migration runner');
        }
      } catch (cause) { throw new LaunchNotStartedError(cause); }
      parseLaunchAdmission(await launch(prepared, admission, assertLiveOwner, 'migration-admitted'), location, admission);
    },
    async readMigrationExitReceipt(expected) { return readMigrationExit(location, expected); },
    async migrationOwnership(expected) {
      try {
        readMigrationExit(location, expected);
        const ownership = probeDataLease(location);
        return ownership === 'absent' ? 'unknown' : ownership;
      } catch { return 'unknown'; }
    },
  };
}

import { chmodSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import type { Socket } from 'node:net';
import { join } from 'node:path';
import { InstallerError, MAX_CONTROL_BYTES } from './contracts.js';
import type { ImmediateStopEligibility, InstallationLocation, ManagerEvent, ManagerRequest } from './contracts.js';
import { inspectController, readPrivateControlRecord } from './controller-store.js';
import type { ControllerStore } from './controller-store.js';
import { assertLocalControlRoot, assertToken } from './location.js';
import { canonicalJson } from './release-descriptor.js';
import { parseInstaller, parseManagerRequest } from './schemas.js';
import { controlBinding } from './native.js';

const IO_MS = 3_000;
const IMMEDIATE_PROOF_MS = 1_000;
interface Discovery {
  protocolVersion: 1; installationId: string; operationId: string;
  ownerNonce: string; endpoint: string;
}
const unavailable = (): InstallerError => new InstallerError('escalation-unavailable', 'The matching operation owner is unavailable or uncertain; inspect and explicitly reconcile before recovery');
function endpoint(location: InstallationLocation, nonce: string): string {
  const suffix = Buffer.from(nonce.slice(0, 14), 'hex').toString('base64url');
  return location.daemonEndpoint.kind === 'unix' ? join(location.home, `c${suffix}`) : `${location.daemonEndpoint.address}-control-${nonce.slice(0, 24)}`;
}
function discovery(location: InstallationLocation, operationId: string, record = 'control'): Discovery {
  assertToken(operationId); assertLocalControlRoot(location.home, process.platform === 'win32' ? path => controlBinding().localVolume(path) : undefined);
  const directory = join(location.home, 'install/operations', operationId);
  assertLocalControlRoot(directory, process.platform === 'win32' ? path => controlBinding().localVolume(path) : undefined);
  const value = readPrivateControlRecord(join(directory, record + '.json')) as Discovery;
  if (!value || Object.keys(value).sort().join(',') !== 'endpoint,installationId,operationId,ownerNonce,protocolVersion'
    || value.protocolVersion !== 1 || value.installationId !== location.installationId || value.operationId !== operationId
    || typeof value.ownerNonce !== 'string' || !/^[a-f0-9]{64}$/.test(value.ownerNonce) || value.endpoint !== endpoint(location, value.ownerNonce)) throw unavailable();
  return value;
}
function immediate(input: unknown, location: InstallationLocation): ManagerRequest {
  const request = parseManagerRequest(input);
  if (request.installationId !== location.installationId || request.action !== 'stop' || request.shutdownMode !== 'immediate') throw unavailable();
  return request;
}

/** A single bounded UTF-8 frame; connection loss is uncertainty, never exit evidence. */
function readFrame(socket: Socket, receive: (value: unknown) => void): void {
  let raw = '', bytes = 0, received = false;
  socket.setEncoding('utf8'); socket.setTimeout(IO_MS, () => socket.destroy());
  socket.on('error', () => {});
  socket.on('data', chunk => {
    if (received) { socket.destroy(); return; }
    bytes += Buffer.byteLength(chunk); if (bytes > MAX_CONTROL_BYTES) { socket.destroy(); return; }
    raw += chunk;
    const end = raw.indexOf('\n'); if (end < 0) return;
    received = true;
    try { if (raw.slice(end + 1).trim()) throw unavailable(); receive(JSON.parse(raw.slice(0, end)) as unknown); }
    catch { socket.destroy(); }
  });
}

/** Only the native-lock owner publishes discovery. Its private record is a
 * same-user capability: POSIX private modes / the inherited Windows user DACL
 * protect a fresh 256-bit owner nonce. No caller-supplied endpoint or PID is used. */
export async function openOperationControl(location: InstallationLocation, store: ControllerStore, operationId: string,
  ownerNonce: string, handle: (request: ManagerRequest) => Promise<ManagerEvent>, trackOwner = false,
  inspectImmediate?: (signal: AbortSignal) => Promise<ImmediateStopEligibility | undefined>): Promise<{ close(): Promise<void> }> {
  store.assertHeld();
  if (!/^[a-f0-9]{64}$/.test(ownerNonce)) throw unavailable();
  const record: Discovery = { protocolVersion: 1, installationId: location.installationId, operationId, ownerNonce, endpoint: endpoint(location, ownerNonce) };
  const sockets = new Set<Socket>(); let closing = false;
  const assertOwner = () => {
    store.assertHeld();
    if (closing || canonicalJson(store.readOperationData(operationId, 'control')) !== canonicalJson(record)) throw unavailable();
  };
  const server = createServer(socket => {
    if (closing || sockets.size >= 32) { socket.destroy(); return; }
    const deadline = setTimeout(() => socket.destroy(), IO_MS);
    sockets.add(socket); socket.once('close', () => { clearTimeout(deadline); sockets.delete(socket); });
    readFrame(socket, input => {
      void (async () => {
        const message = input as { owner?: unknown; request?: unknown; inspectImmediate?: unknown };
        assertOwner();
        if (!message || canonicalJson(message.owner) !== canonicalJson(record)) throw unavailable();
        if (Object.hasOwn(message, 'inspectImmediate')) {
          if (!inspectImmediate || Object.keys(message).length !== 2 || message.inspectImmediate !== operationId) throw unavailable();
          const abort = new AbortController();
          const onClose = () => abort.abort();
          const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(IMMEDIATE_PROOF_MS)]);
          const disconnect = () => socket.destroy();
          socket.once('close', onClose);
          signal.addEventListener('abort', disconnect, { once: true });
          try {
            const proof = await inspectImmediate(signal);
            signal.throwIfAborted();
            assertOwner();
            const immediateStop = proof === undefined ? null : parseInstaller('immediateStopEligibility', proof);
            if (immediateStop && immediateStop.operationId !== operationId) throw unavailable();
            socket.end(JSON.stringify({ ownerNonce, operationId, immediateStop }) + '\n');
          } finally {
            socket.off('close', onClose);
            signal.removeEventListener('abort', disconnect);
          }
          return;
        }
        const request = immediate(message.request, location);
        if (request.operationId !== operationId) throw unavailable();
        const outcome = await handle(request).then(event => ({ event }), (error: unknown) => {
          if (error instanceof InstallerError && error.code === 'shutdown-immediate-unsupported') return { error: error.code };
          throw error;
        });
        const reply = JSON.stringify({ ownerNonce, operationId, ...outcome }) + '\n';
        if (Buffer.byteLength(reply) > MAX_CONTROL_BYTES) throw unavailable();
        socket.end(reply);
      })().catch(() => { if (!socket.destroyed) socket.end(JSON.stringify({ error: 'escalation-unavailable' }) + '\n'); });
    });
  });
  server.on('error', () => {});
  const close = async (): Promise<void> => {
    if (closing) return; closing = true;
    // Stop new admission. Existing replies may flush; each connection has its
    // own bounded I/O deadline. This does not release the controller lease.
    await new Promise<void>(resolve => server.close(() => resolve()));
  };
  try {
    await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(record.endpoint, () => { server.off('error', reject); resolve(); }); });
    if (location.daemonEndpoint.kind === 'unix') chmodSync(record.endpoint, 0o600);
    store.assertHeld(); store.writeOperationData(operationId, 'control', record, true);
    if (trackOwner) store.writeOperationData(operationId, 'owner-control', record, true);
    return { close };
  } catch (error) { for (const socket of sockets) socket.destroy(); await close(); throw error; }
}

/** Query the authenticated owner once. Absence, old peers and uncertain proof
 * leave the caller's already verified base observation usable. */
export async function observeImmediateStop(location: InstallationLocation, operationId: string, signal: AbortSignal): Promise<ImmediateStopEligibility | undefined> {
  const budget = AbortSignal.any([signal, AbortSignal.timeout(IMMEDIATE_PROOF_MS)]);
  try {
    budget.throwIfAborted();
    const owner = discovery(location, operationId);
    return await new Promise<ImmediateStopEligibility | undefined>(resolve => {
      const socket = createConnection(owner.endpoint);
      function finish(proof?: ImmediateStopEligibility): void {
        budget.removeEventListener('abort', cancelled);
        socket.destroy();
        resolve(proof);
      }
      function cancelled(): void { finish(); }
      budget.addEventListener('abort', cancelled, { once: true });
      socket.once('error', cancelled);
      socket.once('close', cancelled);
      readFrame(socket, input => {
        try {
          const reply = input as { ownerNonce?: unknown; operationId?: unknown; immediateStop?: unknown } | null;
          if (budget.aborted || !reply || Object.keys(reply).sort().join(',') !== 'immediateStop,operationId,ownerNonce'
            || reply.ownerNonce !== owner.ownerNonce || reply.operationId !== operationId || reply.immediateStop === null
            || canonicalJson(discovery(location, operationId)) !== canonicalJson(owner)) throw unavailable();
          const proof = parseInstaller('immediateStopEligibility', reply.immediateStop);
          finish(proof.operationId === operationId ? proof : undefined);
        } catch { finish(); }
      });
      socket.once('connect', () => socket.write(JSON.stringify({ owner, inspectImmediate: operationId }) + '\n'));
    });
  } catch { return undefined; }
}

/** Owner observation is advisory. Only a subsequent manager lock admission
 * can authorize recovery or establish that a previous owner is gone. */
export async function observeOperationOwner(location: InstallationLocation, operationId: string): Promise<'present' | 'unreachable' | 'unknown'> {
  try {
    // Older owners only listened during shutdown; their endpoint cannot
    // distinguish ongoing preparation or migration from an abandoned operation.
    const owner = discovery(location, operationId, 'owner-control');
    const state = await new Promise<'present' | 'unreachable' | 'unknown'>(resolve => {
      const socket = createConnection(owner.endpoint);
      const finish = (state: 'present' | 'unreachable' | 'unknown') => {
        clearTimeout(deadline);
        socket.destroy();
        resolve(state);
      };
      const deadline = setTimeout(() => finish('unknown'), IO_MS);
      socket.once('connect', () => finish('present'));
      socket.once('error', (error: NodeJS.ErrnoException) => {
        finish(error.code === 'ENOENT' || error.code === 'ECONNREFUSED' ? 'unreachable' : 'unknown');
      });
    });
    return canonicalJson(discovery(location, operationId, 'owner-control')) === canonicalJson(owner) ? state : 'unknown';
  } catch { return 'unknown'; }
}

/** Forward before lock admission. Never acquires a lease or writes a snapshot,
 * and never treats a missing endpoint, timeout or free lock as recovery proof. */
export async function forwardImmediate(location: InstallationLocation, input: unknown): Promise<ManagerEvent> {
  const request = immediate(input, location);
  let owner: Discovery;
  try {
    const inspected = inspectController(location);
    if (inspected.kind !== 'present' || inspected.snapshot.operation?.phase !== 'quiescing' || inspected.snapshot.operation.operationId !== request.operationId) throw unavailable();
    owner = discovery(location, request.operationId);
  } catch { throw unavailable(); }
  return new Promise((resolve, reject) => {
    const socket = createConnection(owner.endpoint); let settled = false;
    const finish = (event?: ManagerEvent, error?: InstallerError): void => {
      if (settled) return; settled = true; clearTimeout(deadline); socket.destroy();
      if (event) resolve(event); else reject(error ?? unavailable());
    };
    const deadline = setTimeout(() => finish(), IO_MS);
    socket.once('error', () => finish()); socket.once('close', () => finish());
    readFrame(socket, raw => {
      try {
        const reply = raw as { ownerNonce?: unknown; operationId?: unknown; event?: unknown; error?: unknown };
        if (!reply || reply.ownerNonce !== owner.ownerNonce || reply.operationId !== request.operationId || canonicalJson(discovery(location, request.operationId)) !== canonicalJson(owner)) throw unavailable();
        if (reply.error === 'shutdown-immediate-unsupported' && Object.keys(reply).length === 3) {
          finish(undefined, new InstallerError(reply.error, 'Immediate shutdown is unavailable on this installed target')); return;
        }
        const event = parseInstaller('managerEvent', reply.event);
        if (event.operationId !== request.operationId) throw unavailable();
        finish(event);
      } catch { finish(); }
    });
    socket.once('connect', () => socket.write(JSON.stringify({ owner, request }) + '\n'));
  });
}

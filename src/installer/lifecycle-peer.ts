import { chmodSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import type { Socket } from 'node:net';
import { join } from 'node:path';
import { InstallerError, MAX_CONTROL_BYTES } from './contracts.js';
import type { ControllerSnapshot, InstallationLocation } from './contracts.js';
import { inspectController, readPrivateControlRecord } from './controller-store.js';
import { probeDataLease } from './daemon-data-lease.js';
import { readDaemonIdentity, removeExitedSocket } from './daemon-identity-record.js';
import type { DaemonIdentityRecord } from './daemon-identity-record.js';
import { parseDaemonIdentity, parseShutdownAccepted, parseShutdownCompletion, parseShutdownRequest } from './lifecycle-evidence.js';
import { assertPrivateLifecycleRoot } from './lifecycle-root.js';
import { readShutdownExit } from './lifetime-receipts.js';
import type { DaemonIdentity, DaemonObservation, LifecyclePort, ShutdownCompletion, ShutdownRequest } from './peer-contracts.js';
import { canonicalJson } from './release-descriptor.js';

const uncertain = () => new InstallerError('shutdown-uncertain', 'Exact daemon control, actual exit, or released data ownership is uncertain');
const rpcMs = 3_000;
const shutdownMs = 120_000;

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

function control(location: InstallationLocation, record: DaemonIdentityRecord, method: string, request?: ShutdownRequest): Promise<unknown> {
  assertPrivateLifecycleRoot(location);
  const params = { installationId: location.installationId, capability: record.admission.completionNonce,
    ...(request ? { request } : {}) };
  const frame = JSON.stringify({ method, id: 1, params }) + '\n';
  return new Promise((resolve, reject) => {
    const socket = createConnection(location.daemonEndpoint.address);
    let settled = false;
    const deadline = setTimeout(failed, rpcMs);
    function finish(value: unknown, ok: boolean): void {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      socket.destroy();
      if (ok) resolve(value); else reject(uncertain());
    }
    function failed(): void { finish(undefined, false); }
    socket.on('error', failed);
    socket.once('close', failed);
    receiveFrame(socket, input => {
      const reply = input as { id?: number; result?: unknown };
      if (!reply || reply.id !== 1 || !Object.hasOwn(reply, 'result') || Object.keys(reply).length !== 2) throw uncertain();
      finish(reply.result, true);
    }, failed);
    socket.once('connect', () => socket.write(frame));
  });
}

export async function reachableIdentity(location: InstallationLocation, record: DaemonIdentityRecord): Promise<DaemonIdentity> {
  const identity = parseDaemonIdentity(await control(location, record, 'daemon.lifecycleStatus'), record.ready.identity);
  const current = readDaemonIdentity(location);
  if (canonicalJson(current) !== canonicalJson(record)) throw uncertain();
  return identity;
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

type ShutdownPeer = Pick<LifecyclePort, 'observe' | 'shutdown' | 'waitShutdownCompletion' | 'reconcileShutdown'>;

export function lifecycleShutdownPeer(waitMs = shutdownMs): ShutdownPeer {
  const lanes = new Map<string, CompletionLane>();
  const key = (location: InstallationLocation, operation: string) => location.home + '\0' + operation;
  const release = (location: InstallationLocation, record: DaemonIdentityRecord, request: ShutdownRequest, proof: unknown) => {
    const completion = confirmedExit(location, record, request, proof);
    removeExitedSocket(location, record);
    return completion;
  };
  return {
    async observe(location): Promise<DaemonObservation> {
      try {
        const selected = inspectController(location);
        if (selected.kind !== 'present') return { state: 'uncertain' };
        const { snapshot } = selected;
        const record = readDaemonIdentity(location);
        if (!record) {
          if (!snapshot.installation.activeReleaseId && !snapshot.lastResult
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

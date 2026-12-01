/** Main-thread installer control; ordinary application dispatch remains separate. */
import { timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { InstallerError } from '../installer/contracts.js';
import { inspectController, readPrivateControlRecord } from '../installer/controller-store.js';
import { parseShutdownRequest } from '../installer/lifecycle-evidence.js';
import type { DaemonIdentity, ShutdownAccepted, ShutdownRequest } from '../installer/peer-contracts.js';
import { managedReadyEvidence } from './managed-boot.js';
import type { ManagedDaemonBoot } from './managed-boot.js';
import type { MainLifecycleMethod } from './threads/method-class.js';

export interface LifecycleReply {
  result: DaemonIdentity | ShutdownAccepted;
  afterWrite?: () => void | Promise<void>;
}
export type LifecycleControl = (method: MainLifecycleMethod, params: unknown, signal: AbortSignal) => Promise<LifecycleReply>;

export interface ShutdownControl {
  state(): DaemonIdentity['state'];
  prepare(request: ShutdownRequest, signal: AbortSignal): Promise<() => void | Promise<void>>;
}

const refused = () => new InstallerError('shutdown-control-unavailable', 'The exact managed daemon control authority is unavailable');

function authorize(params: unknown, method: MainLifecycleMethod, boot: ManagedDaemonBoot): Record<string, unknown> {
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw refused();
  const value = params as Record<string, unknown>;
  const keys = method === 'daemon.shutdown' ? ['installationId', 'capability', 'request'] : ['installationId', 'capability'];
  if (Object.keys(value).length !== keys.length || !keys.every(key => Object.hasOwn(value, key))) throw refused();
  const token = value['capability'];
  if (value['installationId'] !== boot.location.installationId || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)
    || !timingSafeEqual(Buffer.from(token, 'hex'), Buffer.from(boot.admission.completionNonce, 'hex'))) throw refused();
  return value;
}

function assertOperation(boot: ManagedDaemonBoot, request: ShutdownRequest, identity: DaemonIdentity): void {
  const { location } = boot;
  const active = inspectController(location);
  if (active.kind !== 'present' || active.snapshot.installation.activeReleaseId !== identity.releaseId
    || active.snapshot.operation?.operationId !== request.operationId || active.snapshot.operation.phase !== 'quiescing') throw refused();
  const saved = readPrivateControlRecord(join(location.home, 'install', 'operations', request.operationId, 'shutdown.json'));
  const durable = parseShutdownRequest(saved, location, identity);
  parseShutdownRequest(request, location, identity, durable);
}

export function managedLifecycleControl(boot: ManagedDaemonBoot, shutdown?: ShutdownControl, isReady = () => true): LifecycleControl {
  return async (method, params, signal) => {
    const data = authorize(params, method, boot);
    if (!isReady()) throw new InstallerError('lifecycle-starting', 'The selected daemon has not reached application readiness');
    const identity = { ...managedReadyEvidence(boot).identity, state: shutdown?.state() ?? 'ready' };
    if (method === 'daemon.lifecycleStatus') return { result: identity };
    const request = parseShutdownRequest(data['request'], boot.location, identity);
    assertOperation(boot, request, identity);
    if (!shutdown) throw refused();
    const afterWrite = await shutdown.prepare(request, signal);
    signal.throwIfAborted();
    return { result: { operationId: request.operationId, instanceId: identity.instanceId, accepted: true, mode: request.mode }, afterWrite };
  };
}

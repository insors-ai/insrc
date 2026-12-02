/** Main-thread installer control; ordinary application dispatch remains separate. */
import { timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { InstallerError } from '../installer/contracts.js';
import { inspectController, readPrivateControlRecord } from '../installer/controller-store.js';
import { parseShutdownRequest } from '../installer/lifecycle-evidence.js';
import { assertRelativeFile, assertToken } from '../installer/location.js';
import type { DaemonIdentity, ImmediateStopStatus, ShutdownAccepted, ShutdownRequest } from '../installer/peer-contracts.js';
import { managedReadyEvidence } from './managed-boot.js';
import type { ManagedDaemonBoot } from './managed-boot.js';
import type { MainLifecycleMethod } from './threads/method-class.js';

export interface LifecycleReply {
  result: DaemonIdentity | ImmediateStopStatus | ShutdownAccepted;
  afterWrite?: () => void | Promise<void>;
}
export type LifecycleControl = (method: MainLifecycleMethod, params: unknown, signal: AbortSignal) => Promise<LifecycleReply>;

export interface ShutdownControl {
  state(): DaemonIdentity['state'];
  canEscalate?(request: ShutdownRequest): boolean;
  prepare(request: ShutdownRequest, signal: AbortSignal): Promise<() => void | Promise<void>>;
}

const refused = () => new InstallerError('shutdown-control-unavailable', 'The exact managed daemon control authority is unavailable');

function authorize(params: unknown, method: MainLifecycleMethod, boot: ManagedDaemonBoot): Record<string, unknown> {
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw refused();
  const value = params as Record<string, unknown>;
  const keys = ['installationId', 'capability'];
  if (method === 'daemon.shutdown') keys.push('request');
  else if (Object.hasOwn(value, 'immediateStopOperationId')) keys.push('immediateStopOperationId');
  if (Object.keys(value).length !== keys.length || !keys.every(key => Object.hasOwn(value, key))) throw refused();
  const token = value['capability'];
  if (value['installationId'] !== boot.location.installationId || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)
    || !timingSafeEqual(Buffer.from(token, 'hex'), Buffer.from(boot.admission.completionNonce, 'hex'))) throw refused();
  return value;
}

function readQuiescingRequest(boot: ManagedDaemonBoot, operationId: string, identity: DaemonIdentity): ShutdownRequest {
  const { location } = boot;
  const active = inspectController(location);
  if (active.kind !== 'present' || active.snapshot.installation.activeReleaseId !== identity.releaseId
    || active.snapshot.operation?.operationId !== operationId || active.snapshot.operation.phase !== 'quiescing') throw refused();
  const saved = readPrivateControlRecord(join(location.home, 'install', 'operations', operationId, 'shutdown.json'));
  const durable = parseShutdownRequest(saved, location, identity);
  if (durable.operationId !== operationId) throw refused();
  return durable;
}

export function managedLifecycleControl(boot: ManagedDaemonBoot, shutdown?: ShutdownControl, isReady = () => true): LifecycleControl {
  return async (method, params, signal) => {
    const data = authorize(params, method, boot);
    if (!isReady()) throw new InstallerError('lifecycle-starting', 'The selected daemon has not reached application readiness');
    const identity = { ...managedReadyEvidence(boot).identity, state: shutdown?.state() ?? 'ready' };
    if (method === 'daemon.lifecycleStatus') {
      if (!Object.hasOwn(data, 'immediateStopOperationId')) return { result: identity };
      signal.throwIfAborted();
      const operationId = data['immediateStopOperationId'];
      if (typeof operationId !== 'string') throw refused();
      let durable: ShutdownRequest;
      try {
        assertToken(operationId);
        assertRelativeFile(operationId);
        durable = readQuiescingRequest(boot, operationId, identity);
      } catch {
        throw refused();
      }
      if (durable.mode !== 'graceful') throw refused();
      const eligible = identity.state === 'draining' && shutdown?.canEscalate?.(durable) === true;
      return { result: { operationId, identity, eligible } };
    }
    const request = parseShutdownRequest(data['request'], boot.location, identity);
    parseShutdownRequest(request, boot.location, identity, readQuiescingRequest(boot, request.operationId, identity));
    if (!shutdown) throw refused();
    const afterWrite = await shutdown.prepare(request, signal);
    signal.throwIfAborted();
    return { result: { operationId: request.operationId, instanceId: identity.instanceId, accepted: true, mode: request.mode }, afterWrite };
  };
}

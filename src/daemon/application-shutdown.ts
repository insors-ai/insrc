import { InstallerError } from '../installer/contracts.js';
import { parseShutdownRequest } from '../installer/lifecycle-evidence.js';
import type { DaemonIdentity, ShutdownRequest } from '../installer/peer-contracts.js';
import { canonicalJson } from '../installer/release-descriptor.js';
import type { ShutdownControl } from './installation-lifecycle.js';
import type { ManagedDaemonBoot } from './managed-boot.js';

const unavailable = () => new InstallerError('shutdown-control-unavailable', 'The lifetime wrapper did not confirm the exact shutdown request');

export function armLifetimeShutdown(request: ShutdownRequest): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!process.connected || !process.send) { reject(unavailable()); return; }
    const deadline = setTimeout(disconnected, 3_000);
    function finish(error?: Error): void {
      clearTimeout(deadline);
      process.off('disconnect', disconnected);
      process.off('message', received);
      if (error) reject(error); else resolve();
    }
    function disconnected(): void { finish(unavailable()); }
    function received(input: unknown): void {
      if (!input || typeof input !== 'object') return;
      const frame = input as Record<string, unknown>;
      if (Object.keys(frame).length === 2 && frame['kind'] === 'shutdown-armed'
        && canonicalJson(frame['request']) === canonicalJson(request)) finish();
    }
    process.once('disconnect', disconnected);
    process.on('message', received);
    try { process.send({ kind: 'arm-shutdown', request }, error => { if (error) disconnected(); }); }
    catch { disconnected(); }
  });
}

export function applicationShutdownControl(boot: ManagedDaemonBoot, stop: () => Promise<void>,
  arm = armLifetimeShutdown, immediate?: () => never): ShutdownControl {
  const { location, admission } = boot;
  let state: DaemonIdentity['state'] = 'ready';
  let armed: { request: ShutdownRequest; acknowledged: Promise<void> } | undefined;
  let closing: Promise<void> | undefined;
  const identity = (): DaemonIdentity => ({ instanceId: admission.childInstanceId,
    installationId: location.installationId, releaseId: admission.candidateReleaseId, protocolVersion: 1, state });
  return {
    state: () => state,
    canEscalate(request) {
      return immediate !== undefined && state === 'draining' && armed?.request.mode === 'graceful'
        && canonicalJson(armed.request) === canonicalJson(request);
    },
    async prepare(raw, signal) {
      signal.throwIfAborted();
      const previous = armed;
      const supersededDrain = state === 'draining' && previous?.request.mode === 'immediate';
      const request = parseShutdownRequest(raw, location, identity(),
        supersededDrain ? { ...previous.request, mode: 'graceful' } : previous?.request);
      // A new owner may reconnect to an already running graceful drain after
      // an override was armed. Its acknowledgement never rearms the wrapper.
      if (supersededDrain && request.mode === 'graceful') return () => closing;
      if (request.mode === 'immediate' && !immediate) {
        throw new InstallerError('shutdown-immediate-unsupported', 'Immediate shutdown is unavailable on this installed target');
      }
      if (!armed || armed.request.mode !== request.mode) {
        const started = { request, acknowledged: arm(request) };
        armed = started;
        void started.acknowledged.catch(() => { if (armed === started) armed = previous; });
      }
      await armed.acknowledged;
      signal.throwIfAborted();
      return () => {
        if (request.mode === 'immediate') immediate?.();
        state = 'draining';
        return closing ??= stop();
      };
    },
  };
}

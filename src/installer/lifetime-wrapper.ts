/** A detached wrapper observes one retained child handle from spawn through exit. */
import { fork } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { createConnection } from 'node:net';
import type { Readable, Writable } from 'node:stream';
import { InstallerError } from './contracts.js';
import { parseLaunchAdmission, parseReadyEvidence, parseShutdownRequest } from './lifecycle-evidence.js';
import type { LaunchAdmission, MigrationExitReceipt, ReadyEvidence, ShutdownCompletion, ShutdownRequest } from './peer-contracts.js';
import { authorizeLiveAdmission } from './live-admission.js';
import type { InstalledLaunch } from './managed-launch.js';
import { privateRuntimeEnvironment } from './runtime-policy.js';
import { operationTimeBudgets, qualificationEnvironment, qualificationNodeArguments } from './operation-time-budgets.mjs';
import { publishMigrationExit, publishShutdownExit } from './lifetime-receipts.js';
import { parseQualificationDaemonTiming } from './qualification-daemon-timing.js';
import type { QualificationDeliveryClient } from './qualification-delivery.js';

export interface ChildExit {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
}

export type LifetimeEvent = { kind: 'ready'; evidence: ReadyEvidence }
  | { kind: 'migration-admitted'; admission: LaunchAdmission }
  | { kind: 'exit'; exit: ChildExit; migrationReceipt?: MigrationExitReceipt }
  | { kind: 'uncertain'; code: string };

const uncertain = () => new InstallerError('lifetime-uncertain', 'The selected daemon lifetime could not be confirmed');

function observeLog(input: Readable, sink: Writable, notify: (event: LifetimeEvent) => void): void {
  let blocked: ReturnType<typeof setTimeout> | undefined;
  let failed = false;
  const failure = (): void => {
    if (failed) return;
    failed = true;
    clearTimeout(blocked);
    input.unpipe(sink);
    input.resume();
    notify({ kind: 'uncertain', code: 'child-log-unavailable' });
  };
  input.on('error', failure);
  sink.on('error', failure);
  input.on('pause', () => {
    if (failed) return;
    clearTimeout(blocked);
    blocked = setTimeout(failure, 3_000);
    blocked.unref();
  });
  const resumed = () => clearTimeout(blocked);
  input.on('resume', resumed);
  input.once('end', resumed);
  input.pipe(sink, { end: false });
}

function sendCompletion(request: ShutdownRequest, completion: ShutdownCompletion): Promise<void> {
  return new Promise(resolve => {
    const socket = createConnection(request.completionEndpoint);
    const deadline = setTimeout(() => socket.destroy(), 3_000);
    socket.once('error', () => socket.destroy());
    socket.once('close', () => { clearTimeout(deadline); resolve(); });
    socket.once('connect', () => socket.end(JSON.stringify(completion) + '\n', () => socket.destroy()));
  });
}

function sendToChild(child: ChildProcess, frame: object): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!child.connected) { reject(uncertain()); return; }
    const deadline = setTimeout(() => reject(uncertain()), 3_000);
    function finish(error: Error | null): void {
      clearTimeout(deadline);
      if (error) reject(uncertain()); else resolve();
    }
    try { child.send(frame, finish); } catch { finish(uncertain()); }
  });
}

/** The child may outlive the manager. A private channel fault never becomes exit evidence. */
export async function runLifetime(launch: InstalledLaunch, notify: (event: LifetimeEvent) => void,
  options: { readinessMs?: number; stdout?: Writable; stderr?: Writable;
    qualificationTiming?: Pick<QualificationDeliveryClient, 'recordDaemonTiming'> } = {}): Promise<void> {
  const { location, admission, reference, target } = launch;
  await authorizeLiveAdmission(location, admission, reference, 'spawn');
  const child = fork(launch.daemonEntry, [], {
    execPath: launch.runtime.node, execArgv: qualificationNodeArguments([]), stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: qualificationEnvironment(privateRuntimeEnvironment({ ...process.env, INSRC_HOME: location.home, INSRC_INSTALLATION_ID: location.installationId })),
  });
  if (child.stdout) observeLog(child.stdout, options.stdout ?? process.stdout, notify);
  if (child.stderr) observeLog(child.stderr, options.stderr ?? process.stderr, notify);
  let shutdown: ShutdownRequest | undefined;
  let ready: ReadyEvidence | undefined;
  let migrationAdmitted = false;
  const policy = operationTimeBudgets();
  const readinessMs = options.readinessMs ?? policy.runtime.verificationMs;
  const readinessDeadline = performance.now() + readinessMs;
  const deadline = admission.purpose === 'activation' ? setTimeout(() => {
    notify({ kind: 'uncertain', code: 'child-readiness-timeout' });
  }, readinessMs) : undefined;
  deadline?.unref();
  const timingAbort = new AbortController();
  let timingSubmission: Promise<void> | undefined;
  const timingPort = options.qualificationTiming;
  const reportTimingFailure = (code: string): void => {
    (options.stderr ?? process.stderr).write(code + '\n');
  };
  let spawnConfirmed = false;
  child.once('spawn', () => { spawnConfirmed = true; });
  const actualExit = new Promise<ChildExit>((resolve, reject) => {
    child.once('exit', (exitCode, signal) => {
      if (!spawnConfirmed || (exitCode === null) === (signal === null)) reject(uncertain());
      else resolve({ exitCode, signal });
    });
    child.on('error', () => {
      if (!spawnConfirmed) reject(uncertain());
      else notify({ kind: 'uncertain', code: 'child-channel-error' });
    });
  });
  // Observe actualExit immediately while passing the initial frame.
  void actualExit.catch(() => {});
  child.on('message', (input: unknown) => {
    try {
      if (!input || typeof input !== 'object') throw uncertain();
      const frame = input as Record<string, unknown>;
      if (frame['kind'] === 'ready' && admission.purpose === 'activation') {
        if (ready) {
          if (!timingPort) throw uncertain();
          reportTimingFailure('child-timing-evidence-invalid');
          return;
        }
        if (!timingPort && Object.keys(frame).length !== 2) throw uncertain();
        const evidence = parseReadyEvidence(frame['evidence'], location, admission);
        ready = evidence;
        clearTimeout(deadline);
        notify({ kind: 'ready', evidence });
        if (!timingPort) return;
        const timing = parseQualificationDaemonTiming(frame['qualificationTiming']);
        const remainingMs = Math.ceil(readinessDeadline - performance.now());
        if (Object.keys(frame).length !== 3 || !timing || timing.pid !== child.pid || timing.profile !== policy.profile
          || timing.verificationMs !== policy.runtime.verificationMs || timing.shutdownMs !== policy.lifecycle.shutdownMs || remainingMs <= 0) {
          reportTimingFailure('child-timing-evidence-invalid');
          return;
        }
        const signal = AbortSignal.any([timingAbort.signal, AbortSignal.timeout(remainingMs)]);
        timingSubmission = timingPort.recordDaemonTiming({ ...timing, releaseId: evidence.identity.releaseId,
          instanceId: evidence.identity.instanceId, sessionId: evidence.sessionId, operationId: admission.operationId }, signal)
          .catch(() => reportTimingFailure('child-timing-evidence-unavailable'));
      } else if (Object.keys(frame).length !== 2) throw uncertain();
      else if (frame['kind'] === 'migration-admitted' && admission.purpose === 'migration' && !migrationAdmitted) {
        parseLaunchAdmission(frame['admission'], location, admission);
        migrationAdmitted = true;
        notify({ kind: 'migration-admitted', admission });
      } else if (frame['kind'] === 'arm-shutdown' && ready) {
        shutdown = parseShutdownRequest(frame['request'], location, ready.identity, shutdown);
        void sendToChild(child, { kind: 'shutdown-armed', request: shutdown }).catch(() => {
          notify({ kind: 'uncertain', code: 'child-channel-error' });
        });
      } else throw uncertain();
    } catch { notify({ kind: 'uncertain', code: 'child-frame-invalid' }); }
  });
  child.once('disconnect', () => {
    if (child.exitCode === null && child.signalCode === null) notify({ kind: 'uncertain', code: 'child-channel-closed' });
  });
  await sendToChild(child, { protocolVersion: 1, installationId: location.installationId, target, admission, reference })
    .catch(() => notify({ kind: 'uncertain', code: 'child-frame-unavailable' }));
  const exit = await actualExit.finally(() => {
    clearTimeout(deadline);
    timingAbort.abort();
  });
  await timingSubmission;
  if (admission.purpose === 'migration') {
    const migrationReceipt = publishMigrationExit(location, admission, exit);
    notify({ kind: 'exit', exit, migrationReceipt });
    return;
  }
  if (shutdown) {
    const completion: ShutdownCompletion = { operationId: shutdown.operationId, instanceId: shutdown.expectedInstanceId,
      completionNonce: shutdown.completionNonce, resourceOwnershipReleased: true };
    try { publishShutdownExit(location, shutdown, completion); }
    catch { notify({ kind: 'uncertain', code: 'shutdown-receipt-unavailable' }); }
    await sendCompletion(shutdown, completion);
  }
  notify({ kind: 'exit', exit });
}

/** Starts only the verified installed wrapper, detached from terminal streams. */
import { fork } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { constants, mkdirSync, openSync } from 'node:fs';
import { join } from 'node:path';
import { InstallerError, LaunchNotStartedError } from './contracts.js';
import type { InstallationLocation, Target } from './contracts.js';
import { resolveInstalledControl } from './installed-receipt.js';
import { parseLaunchAdmission } from './lifecycle-evidence.js';
import type { LiveAdmissionReference } from './live-admission.js';
import { assertPrivateLifecycleRoot } from './lifecycle-root.js';
import { wrapperEntry } from './managed-launch.js';
import { controlBinding } from './native.js';
import { closeOwnedDescriptor } from './owned-file.js';
import type { LaunchAdmission } from './peer-contracts.js';
import { privateRuntimeEnvironment } from './runtime-policy.js';
import { qualificationEnvironment, qualificationNodeArguments } from './operation-time-budgets.mjs';
import type { IntegrityOperation } from './operation-integrity.js';

/** Retain the verified control for this single manager launch. The wrapper and
 * daemon each verify their own installed control before acting. */
export async function prepareLifetimeLaunch(location: InstallationLocation, target: Target, input: LaunchAdmission, integrity?: IntegrityOperation) {
  const admission = parseLaunchAdmission(input, location, input);
  assertPrivateLifecycleRoot(location);
  const selected = await resolveInstalledControl(location, admission.candidateReleaseId, target, { integrity });
  const { candidate, runtime, inventory } = selected;
  if (candidate.inventorySha256 !== admission.candidateInventorySha256
    || !inventory.files.some(file => file.path === wrapperEntry)) {
    throw new InstallerError('lifetime-unavailable', 'The selected release has no verified matching daemon lifetime wrapper');
  }
  return { selected, async launch(reference: LiveAdmissionReference, assertLiveOwner: () => void): Promise<ChildProcess> {
    return spawnLifetime(location, target, admission, reference, assertLiveOwner, join(candidate.directory, wrapperEntry), runtime.node);
  } };
}

async function spawnLifetime(location: InstallationLocation, target: Target, admission: LaunchAdmission,
  reference: LiveAdmissionReference, assertLiveOwner: () => void, entry: string, node: string): Promise<ChildProcess> {
  let env: NodeJS.ProcessEnv;
  let log: number;
  try {
    assertLiveOwner();
    env = qualificationEnvironment(privateRuntimeEnvironment({ ...process.env, INSRC_HOME: location.home, INSRC_INSTALLATION_ID: location.installationId }));
    const root = join(location.home, 'install', 'logs');
    mkdirSync(root, { mode: 0o700, recursive: true });
    if (!controlBinding().safePath(root, true, true)) throw new InstallerError('lifetime-unavailable', 'Lifetime logs require a private local directory');
    try {
      log = openSync(join(root, admission.sessionId + '.log'), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    } catch (cause) {
      throw new InstallerError('lifetime-log-unavailable', 'Could not reserve a private lifetime log for the selected session', { cause });
    }
  } catch (cause) {
    throw new LaunchNotStartedError(cause);
  }
  let child: ChildProcess;
  try {
    try { assertLiveOwner(); }
    catch (cause) { throw new LaunchNotStartedError(cause); }
    child = fork(entry, [], { detached: true, execPath: node, execArgv: qualificationNodeArguments([]),
      stdio: ['ignore', log, log, 'ipc'], env });
    child.on('error', () => {});
  } finally { closeOwnedDescriptor(log); }
  const frame = { protocolVersion: 1, installationId: location.installationId, target, admission, reference };
  try {
    await new Promise<void>((resolve, reject) => {
      const deadline = setTimeout(() => finish(new Error('Private launch delivery timed out')), 3_000);
      function finish(cause?: Error | null): void {
        clearTimeout(deadline);
        child.off('error', finish);
        if (cause) reject(new InstallerError('lifetime-launch-uncertain', 'The wrapper did not confirm private launch delivery', { cause }));
        else resolve();
      }
      child.once('error', finish);
      try { child.send(frame, finish); }
      catch (error) { finish(error instanceof Error ? error : new Error('Private launch delivery failed')); }
    });
  } finally {
    // An actor without a complete launch frame reaches its own bounded exit.
    child.unref();
    child.channel?.unref();
  }
  return child;
}

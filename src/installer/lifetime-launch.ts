/** Starts only the verified installed wrapper, detached from terminal streams. */
import { fork } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { constants, mkdirSync, openSync } from 'node:fs';
import { join } from 'node:path';
import { InstallerError } from './contracts.js';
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

export async function launchDetachedLifetime(location: InstallationLocation, target: Target, input: LaunchAdmission,
  reference: LiveAdmissionReference, assertLiveOwner: () => void): Promise<ChildProcess> {
  const admission = parseLaunchAdmission(input, location, input);
  assertPrivateLifecycleRoot(location);
  const { candidate, runtime, inventory } = await resolveInstalledControl(location, admission.candidateReleaseId, target);
  if (candidate.inventorySha256 !== admission.candidateInventorySha256
    || !inventory.files.some(file => file.path === wrapperEntry)) {
    throw new InstallerError('lifetime-unavailable', 'The selected release has no verified matching daemon lifetime wrapper');
  }
  assertLiveOwner();
  const root = join(location.home, 'install', 'logs');
  mkdirSync(root, { mode: 0o700, recursive: true });
  if (!controlBinding().safePath(root, true, true)) throw new InstallerError('lifetime-unavailable', 'Lifetime logs require a private local directory');
  const log = openSync(join(root, admission.sessionId + '.log'), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  let child: ChildProcess;
  try {
    assertLiveOwner();
    child = fork(join(candidate.directory, wrapperEntry), [], { detached: true, execPath: runtime.node, execArgv: [],
      stdio: ['ignore', log, log, 'ipc'],
      env: privateRuntimeEnvironment({ ...process.env, INSRC_HOME: location.home, INSRC_INSTALLATION_ID: location.installationId }),
    });
    child.on('error', () => {});
  } finally { closeOwnedDescriptor(log); }
  const frame = { protocolVersion: 1, installationId: location.installationId, target, admission, reference };
  // Queue transmission synchronously and attach the caller before events can run.
  // A delivery failure cannot authorize another launch under this admission.
  try { child.send(frame, () => {}); }
  catch { /* Wrapper without a frame exits on its own bounded read. */ }
  child.unref();
  child.channel?.unref();
  return child;
}

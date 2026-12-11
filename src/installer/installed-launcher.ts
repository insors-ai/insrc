import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, unlinkSync, writeFileSync, fsyncSync, existsSync } from 'node:fs';
import { join, posix, win32 } from 'node:path';
import { InstallerError } from './contracts.js';
import type { InstallationLocation, ManagerEvent, ManagerRequest, Target } from './contracts.js';
import { ControllerStore, inspectController, resolveInstalledReleaseDirectory } from './controller-store.js';
import { holdInstalledDevVersion } from './dev-version-actors.js';
import { assertLocalControlRoot, assertToken } from './location.js';
import { controlBinding } from './native.js';
import type { ManagerPeers } from './peer-contracts.js';
import { resolveInstalledControl } from './installed-receipt.js';
import { privateRuntimeEnvironment, privateRuntimeIdentity, runtimeStorePaths } from './runtime-policy.js';
import { parseReleaseManifest } from './schemas.js';

export interface TuiSelection { node: string; entry: string; managerEntry: string; releaseId: string; location: InstallationLocation }
export interface TuiExit { code: number | null; signal: NodeJS.Signals | null }
const quotePosix = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
const quotePowerShell = (value: string) => `'${value.replaceAll("'", "''")}'`;

function launchCommand(location: InstallationLocation, target: Target, root: string, node: string): string {
  const paths = target.os === 'win32' ? win32 : posix;
  const bootstrap = paths.join(root, 'bootstrap.mjs');
  const quote = target.os === 'win32' ? quotePowerShell : quotePosix;
  return (target.os === 'win32' ? '& ' : '') + [node, bootstrap, '--launch-tui', '--home', location.home, '--installation-id', location.installationId].map(quote).join(' ');
}

export async function retryCommand(location: InstallationLocation, target: Target, releaseId: string): Promise<string> {
  const { candidate, runtime } = await resolveInstalledControl(location, releaseId, target);
  return launchCommand(location, target, candidate.directory, runtime.node);
}

export async function migrationRetryCommand(location: InstallationLocation, target: Target, releaseId: string, operationId: string): Promise<string> {
  assertToken(operationId);
  const { candidate, runtime } = await resolveInstalledControl(location, releaseId, target);
  const request: ManagerRequest = { protocolVersion: 1, installationId: location.installationId, operationId, action: 'retry-migration' };
  const args = [runtime.node, join(candidate.directory, candidate.manifest.managerEntry), '--home', location.home, '--installation-id', location.installationId];
  const frame = JSON.stringify(request);
  return target.os === 'win32'
    ? `${quotePowerShell(frame)} | & ${args.map(quotePowerShell).join(' ')}`
    : `printf '%s\\n' ${quotePosix(frame)} | ${args.map(quotePosix).join(' ')}`;
}

function readySnapshot(location: InstallationLocation, event: ManagerEvent) {
  const inspected = inspectController(location);
  if (event.kind !== 'result' || event.state.phase !== 'ready' || inspected.kind !== 'present' || inspected.snapshot.operation
    || inspected.snapshot.lastResult?.operationId !== event.operationId || inspected.snapshot.lastResult.phase !== 'ready'
    || !inspected.snapshot.installation.activeReleaseId || inspected.snapshot.installation.activeReleaseId !== event.state.candidateId) throw new InstallerError('readiness-uncertain', 'Ready installation selection changed before TUI handoff');
  return inspected.snapshot;
}

/** Read the selected immutable manager/runtime pair and require fresh owning-peer readiness. */
export async function selectInstalledTui(location: InstallationLocation, target: Target, peers: ManagerPeers, event: ManagerEvent): Promise<TuiSelection> {
  const snapshot = readySnapshot(location, event), id = snapshot.installation.activeReleaseId!;
  const delivery = snapshot.installation.delivery.mode === 'bundle' ? peers.bundle : peers.dev;
  if (!delivery || !peers.lifecycle) throw new InstallerError('capability-unavailable', 'Delivery and lifecycle readiness capabilities are required');
  const { candidate, runtime, installed } = await resolveInstalledControl(location, id, target);
  if (installed.mode !== snapshot.installation.delivery.mode) throw new InstallerError('candidate-conflict', 'Selected control receipt differs from delivery mode');
  const manifest = parseReleaseManifest(candidate.manifest, { target });
  if (candidate.releaseId !== id) throw new InstallerError('candidate-conflict', 'Selected release identity differs');
  const observed = await peers.lifecycle.observe(location);
  const again = inspectController(location);
  if (again.kind !== 'present' || JSON.stringify(again.snapshot) !== JSON.stringify(snapshot) || observed.state !== 'present'
    || observed.identity.protocolVersion !== 1 || observed.identity.state !== 'ready' || observed.identity.installationId !== location.installationId
    || observed.identity.releaseId !== id || JSON.stringify(observed.endpoint) !== JSON.stringify(location.daemonEndpoint)) throw new InstallerError('readiness-uncertain', 'Selected daemon readiness is uncertain');
  const selection = { node: runtime.node, entry: join(candidate.directory, manifest.tuiEntry), managerEntry: join(candidate.directory, manifest.managerEntry), releaseId: id, location };
  return selection;
}

const launcherMarker = '# insrc-installed-launcher-v2 ';
function readLauncher(fd: number): string {
  const before = fstatSync(fd);
  if (!before.isFile() || before.nlink !== 1 || before.size > 64 * 1024) throw new Error('Unsafe launcher record');
  const bytes = Buffer.alloc(before.size + 1); let count = 0;
  while (count < bytes.length) { const read = readSync(fd, bytes, count, bytes.length - count, null); if (!read) break; count += read; }
  const after = fstatSync(fd);
  if (count !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) throw new Error('Launcher changed while reading');
  return bytes.subarray(0, count).toString('utf8');
}
function launcherContents(target: Target, releaseId: string, command: string): string {
  const marker = launcherMarker + JSON.stringify(releaseId) + '\n';
  return target.os === 'win32'
    ? `${marker}$ErrorActionPreference = 'Stop'\nRemove-Item Env:NODE_OPTIONS -ErrorAction SilentlyContinue\nRemove-Item Env:NODE_PATH -ErrorAction SilentlyContinue\n${command}\nexit $LASTEXITCODE\n`
    : `#!/bin/sh\n${marker}unset NODE_OPTIONS NODE_PATH\nexec ${command}\n`;
}
/** Replace only an exact installer-owned template under the existing native lease. */
export async function publishInstalledLauncher(location: InstallationLocation, target: Target, releaseId: string, event: ManagerEvent): Promise<string> {
  const store = ControllerStore.acquire(location);
  let temporary: string | undefined;
  try {
    if (readySnapshot(location, event).installation.activeReleaseId !== releaseId) throw new InstallerError('readiness-uncertain', 'Launcher release differs from ready selection');
    const directory = join(location.home, 'bin');
    assertLocalControlRoot(directory, process.platform === 'win32' ? path => controlBinding().localVolume(path) : undefined);
    mkdirSync(directory, { recursive: true, mode: 0o700 }); controlBinding().protect(directory);
    const name = target.os === 'win32' ? 'insrc.ps1' : 'insrc', file = join(directory, name);
    let command: string | undefined, resolutionFailure: unknown;
    try { command = await retryCommand(location, target, releaseId); }
    catch (cause) { resolutionFailure = cause; }
    store.assertHeld();
    // Defer a new-selection failure until the existing private template has
    // been classified. All asynchronous resolution precedes its final recheck.
    let present = false, previousContents: string | undefined;
    try {
      const stat = lstatSync(file); present = true;
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 64 * 1024 || (process.platform !== 'win32' && (stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0))) throw new Error('Not a private regular launcher');
      const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      let existing: string;
      try {
        const opened = fstatSync(fd);
        if (opened.ino !== stat.ino || opened.dev !== stat.dev) throw new Error('Launcher changed while opening');
        existing = readLauncher(fd);
      } finally { closeSync(fd); }
      const line = existing.split('\n')[target.os === 'win32' ? 0 : 1];
      if (!line?.startsWith(launcherMarker)) throw new Error('Missing launcher ownership marker');
      const previous: unknown = JSON.parse(line.slice(launcherMarker.length));
      if (typeof previous !== 'string') throw new Error('Launcher release is missing');
      assertToken(previous);
      const paths = target.os === 'win32' ? win32 : posix, identity = privateRuntimeIdentity(target);
      const canonicalNode = paths.join(runtimeStorePaths(location.home, identity).directory, identity.relativeExecutable);
      const legacyRelease = paths.join(location.home, 'releases', previous);
      const legacyNode = paths.join(legacyRelease, 'tools/node', identity.relativeExecutable);
      // Prove the entire private template before distinguishing an unavailable
      // predecessor from unrelated/user-modified bytes. Neither case is replaced.
      if (existing === launcherContents(target, previous, launchCommand(location, target, legacyRelease, legacyNode))) {
        throw new InstallerError('legacy-runtime-format', `Owned launcher for ${previous} uses an embedded Node runtime. Retain ${file} and reinstall the launcher after inspecting the predecessor; automatic migration is unavailable.`);
      }
      const placement = resolveInstalledReleaseDirectory(location, previous);
      if (existing !== launcherContents(target, previous, launchCommand(location, target, placement.directory, canonicalNode))) throw new Error('Launcher template differs');
      try { await retryCommand(location, target, previous); }
      catch (cause) { throw new InstallerError('launcher-predecessor-unresolvable', `Owned launcher predecessor ${previous} cannot be verified. Retain ${file}; inspect its release receipt, control files and shared Node runtime before retrying.`, { cause }); }
      const current = lstatSync(file), check = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const opened = fstatSync(check);
        if (!current.isFile() || current.isSymbolicLink() || current.nlink !== 1 || current.ino !== stat.ino || current.dev !== stat.dev
          || (process.platform !== 'win32' && (current.uid !== process.getuid?.() || (current.mode & 0o077) !== 0))
          || opened.ino !== stat.ino || opened.dev !== stat.dev || opened.size > 64 * 1024 || readLauncher(check) !== existing) throw new Error('Owned launcher changed during verification');
      } finally { closeSync(check); }
      store.assertHeld();
      previousContents = existing;
    } catch (cause) {
      if (cause instanceof InstallerError && ['legacy-runtime-format', 'launcher-predecessor-unresolvable'].includes(cause.code)) throw cause;
      if (present || (cause as NodeJS.ErrnoException).code !== 'ENOENT') throw new InstallerError('launcher-conflict', 'Existing launcher is not owned by this installation', { cause });
    }
    if (command === undefined) throw resolutionFailure;
    const contents = launcherContents(target, releaseId, command);
    if (previousContents === contents) return command;
    temporary = join(directory, `.launcher-${randomUUID()}`);
    const fd = openSync(temporary, 'wx', 0o700);
    try { writeFileSync(fd, contents); fsyncSync(fd); } finally { closeSync(fd); }
    store.replaceLauncher(temporary, name);
    return command;
  } finally {
    try { if (temporary && existsSync(temporary)) unlinkSync(temporary); } finally { store.close(); }
  }
}

export async function launchInstalledTui(selection: TuiSelection): Promise<TuiExit> {
  const { directory } = resolveInstalledReleaseDirectory(selection.location, selection.releaseId);
  const close = await holdInstalledDevVersion(directory, selection.location);
  try { return await new Promise((resolve, reject) => {
    const env = privateRuntimeEnvironment(process.env);
    env['INSRC_HOME'] = selection.location.home; env['INSRC_INSTALLATION_ID'] = selection.location.installationId;
    env['INSRC_CWD'] = process.env['INSRC_CWD'] ?? process.cwd();
    const child = spawn(selection.node, [selection.entry], { cwd: selection.location.home, env, stdio: 'inherit' });
    child.once('error', reject); child.once('close', (code, signal) => resolve({ code, signal }));
  }); } finally { close?.(); }
}

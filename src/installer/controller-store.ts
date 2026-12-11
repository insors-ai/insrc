import { randomUUID } from 'node:crypto';
import { closeSync, constants, existsSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readlinkSync, readSync, realpathSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, isAbsolute, sep } from 'node:path';
import { InstallerError, MAX_CONTROL_BYTES } from './contracts.js';
import type { ControllerSnapshot, InstallationLocation, RuntimeIdentity } from './contracts.js';
import type { DownloadTransport } from './download.js';
import type { ResolvedPrivateRuntime } from './runtime-metadata.js';
import { assertLocalControlRoot, assertRelativeFile, assertToken, sameInstallationHome } from './location.js';
import { controlBinding } from './native.js';
import { parseInstaller } from './schemas.js';
import { flushDirectory, flushDirectoryTree, flushParents } from './durability.js';
import type { StagedRuntime } from './runtime-acquire.js';
import { runtimeStorePaths } from './runtime-policy.js';
import { RUNTIME_LIMITS } from './runtime-metadata.js';
import type { BootstrapHashes } from './bootstrap-control.js';
import { BUNDLE_LIMITS, canonicalJson } from './release-descriptor.js';
import { assertDevVersionName, devVersionName, parseDevPreparation, parseDevVersionBinding } from './dev.js';
import type { DevPreparationRecord, DevVersionBinding, DevVersionDirectory } from './dev.js';
import { hasRetainedDevSelection } from './dev-cutover.js';

export type ControllerInspection = { kind: 'missing' } | { kind: 'present'; snapshot: ControllerSnapshot } | { kind: 'corrupt'; reason: string };
export type CommitPoint = 'temp-flushed' | 'replaced' | 'directory-flushed';
const privateFile = (file: string): void => {
  const s = lstatSync(file);
  if (!s.isFile() || s.isSymbolicLink() || s.nlink !== 1 || (process.platform !== 'win32' && (s.uid !== process.getuid?.() || (s.mode & 0o077) !== 0))) {
    throw new InstallerError('controller-corrupt', 'Control record is not a private regular file');
  }
};
// Larger records are private, bounded release or directory evidence.
const releaseOfferBytes = BUNDLE_LIMITS.descriptorBytes + MAX_CONTROL_BYTES;
const devRetirementTreeBytes = 64 * 1024 * 1024;
function readRecord(file: string, maximum = MAX_CONTROL_BYTES): unknown {
  privateFile(file);
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const s = fstatSync(fd);
    if (!Number.isSafeInteger(maximum) || maximum < 1 || maximum > devRetirementTreeBytes || !s.isFile() || s.size > maximum) throw new Error('Control record exceeds bound');
    const bytes = Buffer.alloc(s.size + 1);
    let count = 0, got: number;
    while (count < bytes.length && (got = readSync(fd, bytes, count, bytes.length - count, null)) > 0) count += got;
    if (count !== s.size) throw new Error('Control record changed during read');
    return JSON.parse(bytes.subarray(0, count).toString('utf8')) as unknown;
  } finally { closeSync(fd); }
}
/** Read-only control-lane discovery uses the same private, bounded record checks. */
export { readRecord as readPrivateControlRecord };
function present(path: string): boolean {
  try { lstatSync(path); return true; } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error; }
}
export function readPrivateOperationData(location: InstallationLocation, operationId: string, name: string): unknown {
  assertToken(operationId); assertToken(name);
  const directory = join(location.home, 'install', 'operations', operationId);
  assertLocalControlRoot(directory, process.platform === 'win32' ? path => controlBinding().localVolume(path) : undefined);
  const file = join(directory, `${name}.json`);
  return present(file) ? readRecord(file, name === 'release-offer' ? releaseOfferBytes : MAX_CONTROL_BYTES) : undefined;
}
function safeRoot(location: InstallationLocation): void {
  parseInstaller('location', location);
  assertLocalControlRoot(location.home, process.platform === 'win32' ? path => controlBinding().localVolume(path) : undefined);
  const root = join(location.home, 'install');
  if (existsSync(root)) {
    const s = lstatSync(root);
    if (process.platform !== 'win32' && (s.uid !== process.getuid?.() || (s.mode & 0o077) !== 0)) throw new InstallerError('permissions-invalid', 'Installer control directory must be private');
  }
}

function devVersionPath(location: InstallationLocation, name: string): { directory: string; uid: number; device: bigint } {
  assertDevVersionName(name);
  if (location.daemonEndpoint.kind !== 'unix') throw new InstallerError('target-unsupported', 'Dev version directories require a POSIX installation');
  safeRoot(location);
  const root = lstatSync(location.home, { bigint: true }), uid = process.getuid?.();
  if (uid === undefined) throw new InstallerError('target-unsupported', 'Dev version directories require a POSIX owner');
  if (!root.isDirectory() || root.uid !== BigInt(uid) || (root.mode & 0o022n) !== 0n || realpathSync(location.home) !== location.home) {
    throw new InstallerError('permissions-invalid', 'Dev version parent must be a real, owner-controlled installation home');
  }
  return { directory: join(location.home, name), uid, device: root.dev };
}

function devVersionIdentity(path: ReturnType<typeof devVersionPath>): DevVersionDirectory['directoryIdentity'] {
  const stat = lstatSync(path.directory, { bigint: true });
  if (!stat.isDirectory() || stat.uid !== BigInt(path.uid) || (stat.mode & 0o077n) !== 0n || stat.dev !== path.device
      || realpathSync(path.directory) !== path.directory) {
    throw new InstallerError('candidate-conflict', 'Dev version must be a private, real directory on the installation filesystem');
  }
  return { device: String(stat.dev), inode: String(stat.ino) };
}

/** Reopen the exact directory reserved by the manager without following an alias. */
export function assertOwnedDevVersionDirectory(location: InstallationLocation, version: DevVersionDirectory): string {
  const path = devVersionPath(location, version.versionName), actual = devVersionIdentity(path);
  if (actual.device !== version.directoryIdentity.device || actual.inode !== version.directoryIdentity.inode) {
    throw new InstallerError('candidate-conflict', 'Dev version directory differs from the original reservation');
  }
  return path.directory;
}

const devBindingRoot = (location: InstallationLocation) => join(location.home, 'install', 'dev-versions');

function devBindingPreparation(location: InstallationLocation, binding: DevVersionBinding) {
  const input = readPrivateOperationData(location, binding.operationId, 'dev-preparation');
  const record = input === undefined ? undefined : parseDevPreparation(input);
  if (binding.installationId !== location.installationId || record?.schemaVersion !== 2 || record.stage !== 'prepared'
    || record.operationId !== binding.operationId || record.installationId !== binding.installationId
    || record.sourceOffer.releaseId !== binding.releaseId || record.versionName !== binding.versionName
    || record.directoryIdentity.device !== binding.directoryIdentity.device || record.directoryIdentity.inode !== binding.directoryIdentity.inode) {
    throw new InstallerError('candidate-conflict', 'Dev version binding lacks its exact completed preparation');
  }
  return record;
}

/** Resolve from the protected release binding. The stable alias never supplies a physical path. */
export function resolveInstalledReleaseDirectory(location: InstallationLocation, releaseId: string):
  { directory: string; binding?: undefined; preparation?: undefined }
  | { directory: string; binding: DevVersionBinding; preparation: Extract<DevPreparationRecord, { schemaVersion: 2 }> } {
  assertToken(releaseId); assertRelativeFile(releaseId);
  const legacy = join(location.home, 'releases', releaseId);
  if (location.daemonEndpoint.kind !== 'unix') return { directory: legacy };
  const root = devBindingRoot(location);
  const file = join(root, `${releaseId}.json`);
  try {
    assertLocalControlRoot(root);
    // POSIX discovery runs from stdin before any installed native addon is trusted.
    const info = lstatSync(root, { throwIfNoEntry: false });
    if (info && (!info.isDirectory() || info.uid !== process.geteuid?.() || (info.mode & 0o077) !== 0)) {
      throw new InstallerError('candidate-conflict', 'Dev version binding root is not private');
    }
    if (!present(file)) return { directory: legacy };
    const binding = parseDevVersionBinding(readRecord(file));
    if (binding.releaseId !== releaseId || present(legacy)) throw new InstallerError('candidate-conflict', 'Ambiguous installed release placement');
    const preparation = devBindingPreparation(location, binding);
    const directory = assertOwnedDevVersionDirectory(location, binding);
    return { directory, binding, preparation };
  } catch (cause) {
    if (cause instanceof InstallerError && cause.code === 'candidate-conflict') throw cause;
    throw new InstallerError('candidate-conflict', 'Installed dev version binding could not be verified', { cause });
  }
}

/** Gate ordinary startup and observation on the committed placement. */
export function assertSelectedDevVersion(location: InstallationLocation, binding: DevVersionBinding, directory: string): void {
  const state = inspectController(location);
  if (state.kind !== 'present') throw new InstallerError('candidate-conflict', 'Dev version has no valid installation controller');
  if (state.snapshot.installation.activeReleaseId !== binding.releaseId) return;
  if (hasRetainedDevSelection(location, state.snapshot, binding)) return;
  const alias = join(location.home, 'daemon');
  try {
    const stat = lstatSync(alias);
    if (stat.isSymbolicLink() && stat.uid === process.getuid?.() && readlinkSync(alias) === binding.versionName && realpathSync(alias) === directory) return;
  } catch (cause) {
    throw new InstallerError('candidate-conflict', 'Selected dev version alias cannot be verified', { cause });
  }
  throw new InstallerError('candidate-conflict', 'Selected dev version alias conflicts with the controller');
}
/** Read-only inspection: no identity allocation, mkdir, application DB or lock. */
export function inspectController(location: InstallationLocation): ControllerInspection {
  try {
    safeRoot(location);
    const root = join(location.home, 'install'), controller = join(root, 'controller.json'), enrolled = join(root, 'enrollment.json');
    const hasController = present(controller), hasEnrollment = present(enrolled);
    if (!hasController && !hasEnrollment) return { kind: 'missing' };
    if (!hasController || !hasEnrollment) throw new Error('Incomplete enrollment; explicit recovery required');
    const identity = readRecord(enrolled) as Record<string, unknown>;
    if (!identity || Object.keys(identity).sort().join(',') !== 'dataHome,installationId,schemaVersion' || identity['schemaVersion'] !== 1
      || identity['installationId'] !== location.installationId || typeof identity['dataHome'] !== 'string' || !sameInstallationHome(identity['dataHome'], location.home, location.daemonEndpoint.kind === 'named-pipe' ? 'win32' : 'linux')) throw new Error('Enrollment identity mismatch');
    const snapshot = parseInstaller('snapshot', readRecord(controller));
    if (snapshot.installation.installationId !== location.installationId || !sameInstallationHome(snapshot.installation.dataHome, location.home, location.daemonEndpoint.kind === 'named-pipe' ? 'win32' : 'linux')) throw new Error('Controller identity mismatch');
    return { kind: 'present', snapshot };
  } catch (error) { return { kind: 'corrupt', reason: error instanceof Error ? error.message : 'Unreadable controller' }; }
}

/** One retained lock capability. No PID or file-age ownership inference. */
export class ControllerStore {
  readonly #handle: object;
  readonly #root: string;
  #closed = false;
  private constructor(readonly location: InstallationLocation, handle: object) {
    this.#handle = handle; this.#root = join(location.home, 'install');
    Object.freeze(location.daemonEndpoint); Object.freeze(location);
    Object.defineProperty(this, 'location', { value: location, writable: false, configurable: false, enumerable: true });
  }
  static acquire(location: InstallationLocation): ControllerStore {
    // Validate ancestors before allocation. Recheck after each allocation.
    parseInstaller('location', location);
    assertLocalControlRoot(location.home, process.platform === 'win32' ? path => controlBinding().localVolume(path) : undefined);
    mkdirSync(location.home, { recursive: true, mode: 0o700 });
    const root = join(location.home, 'install');
    mkdirSync(root, { mode: 0o700, recursive: true });
    assertLocalControlRoot(location.home, process.platform === 'win32' ? path => controlBinding().localVolume(path) : undefined);
    controlBinding().protect(root);
    safeRoot(location);
    return new ControllerStore(structuredClone(location), controlBinding().acquire(join(root, 'operation.lock')));
  }
  assertHeld(): void {
    if (this.#closed || !controlBinding().held(this.#handle)) throw new InstallerError('lock-lost', 'Controller mutation requires the original OS lock');
    safeRoot(this.location);
  }
  inspect(): ControllerInspection { return inspectController(this.location); }
  reserveDevVersion(operationId: string, now = new Date()): DevVersionDirectory {
    this.assertHeld();
    const current = this.inspect();
    if (current.kind !== 'present' || current.snapshot.installation.delivery.mode !== 'dev'
        || current.snapshot.operation?.operationId !== operationId || current.snapshot.operation.phase !== 'preparing') {
      throw new InstallerError('phase-conflict', 'Dev version allocation requires an owned preparing operation');
    }
    const versionName = devVersionName(now), path = devVersionPath(this.location, versionName);
    try { mkdirSync(path.directory, { mode: 0o700 }); }
    catch (cause) {
      if ((cause as NodeJS.ErrnoException).code === 'EEXIST') {
        throw new InstallerError('version-minute-busy', 'This dev version minute is occupied. Retry with a fresh timestamp.', { cause });
      }
      throw cause;
    }
    const directoryIdentity = devVersionIdentity(path);
    this.assertHeld();
    flushDirectory(path.directory); flushDirectory(this.location.home);
    return { versionName, directoryIdentity };
  }
  /** expectedRevision=null is explicit first enrollment, never a recovery shortcut. */
  commit(next: ControllerSnapshot, expectedRevision: number | null, checkpoint?: (point: CommitPoint) => void): void {
    this.assertHeld();
    const value = parseInstaller('snapshot', next), current = this.inspect();
    if (current.kind === 'corrupt') throw new InstallerError('controller-corrupt', current.reason);
    if (value.installation.installationId !== this.location.installationId || !sameInstallationHome(value.installation.dataHome, this.location.home, this.location.daemonEndpoint.kind === 'named-pipe' ? 'win32' : 'linux')) throw new InstallerError('identity-invalid', 'Snapshot belongs to another installation');
    if (current.kind === 'missing') {
      if (expectedRevision !== null || value.revision !== 0) throw new InstallerError('revision-conflict', 'First enrollment must explicitly start at revision zero');
      // Immutable enrollment sentinel is not a selected-release record. If interrupted
      // before controller publication, subsequent ordinary mutation fails closed.
      const marker = join(this.#root, 'enrollment.json');
      const fd = openSync(marker, 'wx', 0o600);
      try { writeFileSync(fd, JSON.stringify({ schemaVersion: 1, installationId: this.location.installationId, dataHome: this.location.home })); fsyncSync(fd); }
      finally { closeSync(fd); }
      flushDirectory(this.#root);
    } else if (expectedRevision !== current.snapshot.revision || value.revision !== expectedRevision + 1) {
      throw new InstallerError('revision-conflict', 'Controller revision changed or next revision is not consecutive');
    }
    const temp = join(this.#root, `.controller-${randomUUID()}.tmp`);
    try {
      const fd = openSync(temp, 'wx', 0o600);
      try { writeFileSync(fd, JSON.stringify(value) + '\n'); fsyncSync(fd); } finally { closeSync(fd); }
      checkpoint?.('temp-flushed');
      this.assertHeld();
      controlBinding().replace(this.#handle, temp, join(this.#root, 'controller.json'));
      checkpoint?.('replaced');
      flushDirectory(this.#root);
      checkpoint?.('directory-flushed');
    } catch (cause) {
      throw new InstallerError('controller-write-uncertain', 'Publication failed; inspect authoritative state before any further mutation', { cause });
    } finally { try { unlinkSync(temp); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; } }
  }
  /** Manager-owned operation metadata. Candidate journals and wrapper receipts
   * use separate namespaces and are never written through this API. */
  hasOperationDirectory(operationId: string): boolean {
    this.assertHeld(); assertToken(operationId);
    return present(join(this.#root, 'operations', operationId));
  }
  readOperationData(operationId: string, name: string): unknown | undefined {
    this.assertHeld();
    return readPrivateOperationData(this.location, operationId, name);
  }
  writeOperationData(operationId: string, name: string, value: unknown, replace = false): void {
    this.assertHeld(); assertToken(operationId); assertToken(name);
    const bytes = JSON.stringify(value);
    if (!bytes || Buffer.byteLength(bytes) > (name === 'release-offer' ? releaseOfferBytes : MAX_CONTROL_BYTES)) throw new InstallerError('record-invalid', 'Operation metadata exceeds its bound');
    const directory = join(this.#root, 'operations', operationId);
    this.#writePrivateRecord(directory, name, bytes, replace);
  }
  /** Release-keyed pointer for installed verification after the operation rolls forward. */
  writeMigrationCompletion(releaseId: string, value: unknown): void {
    this.assertHeld();
    assertToken(releaseId); assertRelativeFile(releaseId);
    const bytes = JSON.stringify(value);
    if (!bytes || Buffer.byteLength(bytes) > MAX_CONTROL_BYTES) throw new InstallerError('record-invalid', 'Migration completion exceeds its bound');
    this.#writePrivateRecord(join(this.#root, 'migration-completions'), releaseId, bytes, false);
    flushDirectory(this.#root);
  }
  writeDevVersionBinding(input: DevVersionBinding): void {
    this.assertHeld();
    const value = parseDevVersionBinding(input);
    const state = this.inspect();
    if (state.kind !== 'present' || state.snapshot.installation.delivery.mode !== 'dev'
      || state.snapshot.operation?.operationId !== value.operationId || state.snapshot.operation.phase !== 'preparing') {
      throw new InstallerError('phase-conflict', 'Dev binding publication requires its preparing operation');
    }
    devBindingPreparation(this.location, value);
    assertOwnedDevVersionDirectory(this.location, value);
    const { binding, directory } = resolveInstalledReleaseDirectory(this.location, value.releaseId);
    if (binding ? canonicalJson(binding) !== canonicalJson(value) : present(directory)) {
      throw new InstallerError('candidate-conflict', 'Dev release ID is already bound to a different placement');
    }
    if (!binding) this.#writePrivateRecord(devBindingRoot(this.location), value.releaseId, canonicalJson(value), false);
    flushDirectory(this.#root);
  }
  readDevRetirement(releaseId: string): unknown | undefined {
    this.assertHeld(); assertToken(releaseId); assertRelativeFile(releaseId);
    const directory = join(this.#root, 'dev-retirements');
    if (!present(directory)) return undefined;
    assertLocalControlRoot(directory);
    if (!controlBinding().safePath(directory, true, true)) throw new InstallerError('dev-retirement-uncertain', 'Dev retirement records must be private');
    const file = join(directory, `${releaseId}.json`);
    return present(file) ? readRecord(file) : undefined;
  }
  writeDevRetirement(releaseId: string, value: unknown, replace = false): void {
    this.assertHeld(); assertToken(releaseId); assertRelativeFile(releaseId);
    const bytes = JSON.stringify(value);
    if (!bytes || Buffer.byteLength(bytes) > MAX_CONTROL_BYTES) throw new InstallerError('record-invalid', 'Dev retirement record exceeds its bound');
    this.#writePrivateRecord(join(this.#root, 'dev-retirements'), releaseId, bytes, replace);
    flushDirectory(this.#root);
  }
  readDevRetirementTree(releaseId: string): unknown {
    this.assertHeld(); assertToken(releaseId); assertRelativeFile(releaseId);
    const directory = join(this.#root, 'dev-retirements');
    assertLocalControlRoot(directory);
    if (!controlBinding().safePath(directory, true, true)) throw new InstallerError('dev-retirement-uncertain', 'Dev retirement tree must be private');
    return readRecord(join(directory, `${releaseId}.tree.json`), devRetirementTreeBytes);
  }
  writeDevRetirementTree(releaseId: string, bytes: string): void {
    this.assertHeld(); assertToken(releaseId); assertRelativeFile(releaseId);
    if (Buffer.byteLength(bytes) > devRetirementTreeBytes) throw new InstallerError('record-invalid', 'Dev retirement tree exceeds its bound');
    this.#writePrivateRecord(join(this.#root, 'dev-retirements'), `${releaseId}.tree`, bytes, true);
  }
  quarantineDevVersion(version: DevVersionDirectory, successorId: string): void {
    this.assertHeld(); assertToken(successorId);
    const state = this.inspect();
    if (state.kind !== 'present' || state.snapshot.operation || state.snapshot.installation.activeReleaseId !== successorId) {
      throw new InstallerError('dev-retirement-uncertain', 'Dev version retirement needs the current committed successor');
    }
    const source = assertOwnedDevVersionDirectory(this.location, version);
    controlBinding().publishDirectory(this.#handle, source, join(this.location.home, `.retiring-${version.versionName}`));
    flushDirectory(this.location.home);
  }
  archiveDevRetirementMetadata(version: DevVersionDirectory, successorId: string, kind: 'scratch' | 'git', identity: DevVersionDirectory['directoryIdentity']): void {
    this.assertHeld(); assertDevVersionName(version.versionName); assertToken(successorId);
    const directory = join(this.location.home, `.retiring-${version.versionName}`);
    const root = lstatSync(directory, { bigint: true });
    if (!root.isDirectory() || String(root.dev) !== version.directoryIdentity.device || String(root.ino) !== version.directoryIdentity.inode) {
      throw new InstallerError('dev-retirement-uncertain', 'Dev retirement directory changed before metadata preservation');
    }
    const source = join(directory, kind === 'scratch' ? '.insrc/tmp' : '.git');
    const target = join(this.#root, 'dev-retirements', `${successorId}.${kind}`);
    assertLocalControlRoot(source);
    const metadata = lstatSync(source, { bigint: true });
    if (!metadata.isDirectory() || metadata.uid !== root.uid || metadata.dev !== root.dev
      || String(metadata.dev) !== identity.device || String(metadata.ino) !== identity.inode) {
      throw new InstallerError('dev-retirement-uncertain', 'Dev retirement metadata changed before preservation');
    }
    controlBinding().publishDirectory(this.#handle, source, target);
    flushDirectory(dirname(target)); flushDirectory(dirname(source));
  }
  retainLegacyDaemon(operationId: string, identity: DevVersionDirectory['directoryIdentity']): void {
    this.#assertDevCutoverOperation(operationId);
    const { home } = this.location, current = join(home, 'daemon');
    const stat = lstatSync(current, { bigint: true });
    if (!stat.isDirectory() || stat.uid !== BigInt(process.getuid?.() ?? -1) || (stat.mode & 0o022n) !== 0n
      || String(stat.dev) !== identity.device || String(stat.ino) !== identity.inode) throw new InstallerError('dev-cutover-conflict', 'Legacy daemon identity changed before retention');
    controlBinding().publishDirectory(this.#handle, current, join(home, `daemon-legacy-${operationId}`));
    flushDirectory(home);
  }
  stageDevDaemonAlias(operationId: string, version: DevVersionDirectory): DevVersionDirectory['directoryIdentity'] {
    this.#assertDevCutoverOperation(operationId);
    assertOwnedDevVersionDirectory(this.location, version);
    const { home } = this.location, stage = join(home, `.daemon-swap-${operationId}`);
    symlinkSync(version.versionName, stage);
    const stat = lstatSync(stage, { bigint: true });
    if (!stat.isSymbolicLink() || stat.uid !== BigInt(process.getuid?.() ?? -1) || readlinkSync(stage) !== version.versionName) {
      throw new InstallerError('dev-cutover-conflict', 'Staged daemon link differs from its owned version');
    }
    flushDirectory(home);
    return { device: String(stat.dev), inode: String(stat.ino) };
  }
  replaceDevDaemonAlias(operationId: string, version: DevVersionDirectory, staged: DevVersionDirectory['directoryIdentity'],
    previous?: { identity: DevVersionDirectory['directoryIdentity']; target: string }): void {
    this.#assertDevCutoverOperation(operationId);
    assertOwnedDevVersionDirectory(this.location, version);
    const { home } = this.location, stage = join(home, `.daemon-swap-${operationId}`), alias = join(home, 'daemon');
    const stageStat = lstatSync(stage, { bigint: true });
    if (!stageStat.isSymbolicLink() || stageStat.uid !== BigInt(process.getuid?.() ?? -1) || String(stageStat.dev) !== staged.device
      || String(stageStat.ino) !== staged.inode || readlinkSync(stage) !== version.versionName) {
      throw new InstallerError('dev-cutover-conflict', 'Staged daemon link identity changed before replacement');
    }
    if (previous) {
      const stat = lstatSync(alias, { bigint: true });
      if (!stat.isSymbolicLink() || stat.uid !== BigInt(process.getuid?.() ?? -1) || String(stat.dev) !== previous.identity.device
        || String(stat.ino) !== previous.identity.inode || readlinkSync(alias) !== previous.target) {
        throw new InstallerError('dev-cutover-conflict', 'Stable daemon link changed before replacement');
      }
      controlBinding().replace(this.#handle, stage, alias);
    } else controlBinding().publishDirectory(this.#handle, stage, alias);
    flushDirectory(home);
  }
  removeDevDaemonAlias(operationId: string, link: { identity: DevVersionDirectory['directoryIdentity']; target: string }): void {
    this.#assertDevCutoverOperation(operationId);
    const { home } = this.location, alias = join(home, 'daemon'), stat = lstatSync(alias, { bigint: true });
    if (!stat.isSymbolicLink() || stat.uid !== BigInt(process.getuid?.() ?? -1) || String(stat.dev) !== link.identity.device
      || String(stat.ino) !== link.identity.inode || readlinkSync(alias) !== link.target) throw new InstallerError('dev-cutover-conflict', 'Cannot remove a changed daemon alias');
    unlinkSync(alias);
    flushDirectory(home);
  }
  restoreLegacyDaemon(operationId: string, identity: DevVersionDirectory['directoryIdentity']): void {
    this.#assertDevCutoverOperation(operationId);
    const { home } = this.location, retained = join(home, `daemon-legacy-${operationId}`), stat = lstatSync(retained, { bigint: true });
    if (!stat.isDirectory() || stat.uid !== BigInt(process.getuid?.() ?? -1) || (stat.mode & 0o022n) !== 0n
      || String(stat.dev) !== identity.device || String(stat.ino) !== identity.inode) throw new InstallerError('dev-cutover-conflict', 'Cannot restore a changed legacy daemon directory');
    controlBinding().publishDirectory(this.#handle, retained, join(home, 'daemon'));
    flushDirectory(home);
  }
  #assertDevCutoverOperation(operationId: string): void {
    this.assertHeld(); assertToken(operationId); assertRelativeFile(operationId);
    const state = this.inspect();
    if (this.location.daemonEndpoint.kind !== 'unix' || state.kind !== 'present' || state.snapshot.installation.delivery.mode !== 'dev'
      || state.snapshot.operation?.operationId !== operationId || !state.snapshot.operation.candidateId) {
      throw new InstallerError('phase-conflict', 'Dev placement mutation requires the current cutover operation');
    }
  }
  #writePrivateRecord(directory: string, name: string, bytes: string, replace: boolean): void {
    assertLocalControlRoot(directory, process.platform === 'win32' ? path => controlBinding().localVolume(path) : undefined);
    mkdirSync(directory, { recursive: true, mode: 0o700 }); controlBinding().protect(directory);
    const target = join(directory, `${name}.json`), temp = join(directory, `.record-${randomUUID()}.tmp`);
    if (!replace && present(target)) throw new InstallerError('operation-conflict', 'Operation metadata already exists');
    try {
      const fd = openSync(temp, 'wx', 0o600);
      try { writeFileSync(fd, bytes); fsyncSync(fd); } finally { closeSync(fd); }
      this.assertHeld(); controlBinding().replace(this.#handle, temp, target); flushDirectory(directory);
    } finally { try { unlinkSync(temp); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; } }
  }
  /** Launcher publication shares operation ownership; never exposes the native handle. */
  replaceLauncher(stagedFile: string, name: 'insrc' | 'insrc.ps1'): void {
    this.assertHeld();
    const directory = join(this.location.home, 'bin'), part = relative(directory, stagedFile);
    if (isAbsolute(part) || !/^\.launcher-[a-f0-9-]{36}$/.test(part)) throw new InstallerError('path-invalid', 'Launcher stage must be in the installation bin directory');
    assertLocalControlRoot(directory, process.platform === 'win32' ? path => controlBinding().localVolume(path) : undefined);
    privateFile(stagedFile);
    controlBinding().replace(this.#handle, stagedFile, join(directory, name));
    flushDirectory(directory);
  }
  /** Publish only a caller-owned candidate stage; never replace an existing release. */
  publishCandidate(stagedDirectory: string, releaseId: string): string {
    this.assertHeld(); assertToken(releaseId);
    const staging = join(this.#root, 'staging'), rel = relative(staging, stagedDirectory);
    if (!rel || isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`)) throw new InstallerError('path-invalid', 'Candidate must originate in owned installer staging');
    const releases = join(this.location.home, 'releases');
    const probe = process.platform === 'win32' ? (path: string) => controlBinding().localVolume(path) : undefined;
    assertLocalControlRoot(stagedDirectory, probe); assertLocalControlRoot(releases, probe);
    mkdirSync(releases, { recursive: true, mode: 0o700 }); controlBinding().protect(releases);
    const destination = join(releases, releaseId);
    controlBinding().publishDirectory(this.#handle, stagedDirectory, destination);
    flushDirectory(releases); flushDirectory(dirname(stagedDirectory)); flushDirectory(this.location.home); return destination;
  }
  /** Runtime stages keep their original owner; no raw native handle escapes. */
  async ensureRuntime(identity: RuntimeIdentity, options: { signal?: AbortSignal | undefined; transport?: DownloadTransport | undefined } = {}): Promise<ResolvedPrivateRuntime> {
    this.assertHeld();
    return (await import('./runtime-install.js')).ensurePrivateRuntime(this, identity, options);
  }
  async publishRuntime(stage: StagedRuntime, signal?: AbortSignal): Promise<string> {
    this.assertHeld();
    const { assertRuntimeStage, retainUncertainRuntimeStage, closedRuntimeOperation } = await import('./runtime-acquire.js');
    const { verifyRuntimeEntry } = await import('./runtime-store.js');
    assertRuntimeStage(stage, this); signal?.throwIfAborted();
    if (stage.directory !== join(stage.workDirectory, 'candidate')
      || dirname(stage.workDirectory) !== this.#root || !/^runtime-stage-[A-Za-z0-9]+$/.test(relative(this.#root, stage.workDirectory))) {
      throw new InstallerError('path-invalid', 'Runtime publication requires its exact owned stage');
    }
    const before = lstatSync(stage.directory);
    // Protection and namespace durability perform thousands of writes. They use
    // the acquisition/work allowance; each verifier retains its own read bound.
    const deadline = AbortSignal.timeout(RUNTIME_LIMITS.networkMs);
    const operation = signal ? AbortSignal.any([deadline, signal]) : deadline;
    let publicationAttempted = false;
    const held = () => { assertRuntimeStage(stage, this); operation.throwIfAborted(); };
    try {
      await closedRuntimeOperation(verifyRuntimeEntry(stage.directory, stage.identity, operation, 'source-stage'), operation);
      const { protectRuntimeDescendants } = await import('./runtime-protection.js');
      await closedRuntimeOperation(protectRuntimeDescendants(stage.directory, held), operation);
      await closedRuntimeOperation(flushDirectoryTree(stage.directory, operation), operation);
      await closedRuntimeOperation(verifyRuntimeEntry(stage.directory, stage.identity, operation, 'permission-transition'), operation);
      assertRuntimeStage(stage, this); operation.throwIfAborted();
      const after = lstatSync(stage.directory);
      if (before.dev !== after.dev || before.ino !== after.ino) throw new InstallerError('runtime-invalid', 'Runtime candidate root changed');
      const destination = runtimeStorePaths(this.location.home, stage.identity).root;
      const parents: string[] = [];
      for (let path = dirname(destination); path !== this.location.home; path = dirname(path)) parents.unshift(path);
      for (const path of parents) {
        if (!present(path)) { mkdirSync(path, { mode: 0o700 }); controlBinding().protect(path); }
        if (!controlBinding().safePath(path, true, true)) throw new InstallerError('permissions-invalid', 'Runtime publication parent is unsafe');
      }
      held();
      if (process.platform !== 'win32' && (lstatSync(stage.directory).mode & 0o7777) !== 0o700) throw new InstallerError('runtime-invalid', 'Runtime candidate root must remain0700');
      publicationAttempted = true;
      controlBinding().publishDirectory(this.#handle, stage.directory, destination);
      await this.#finishRuntime(destination, stage.identity, operation, stage.workDirectory, held);
      return destination;
    } catch (cause) {
      if (publicationAttempted && (cause as NodeJS.ErrnoException | undefined)?.code !== 'candidate-exists') {
        retainUncertainRuntimeStage(stage, this);
        throw new InstallerError('resource-close-uncertain', 'Runtime publication or durability is uncertain; retain canonical entry and stage', { cause });
      }
      if (cause instanceof InstallerError && cause.code === 'resource-close-uncertain') retainUncertainRuntimeStage(stage, this);
      throw cause;
    }
  }
  /** Internal recovery of only an independently verified root-write window. */
  async finalizeRuntime(identity: RuntimeIdentity, external?: AbortSignal): Promise<void> {
    this.assertHeld();
    const root = runtimeStorePaths(this.location.home, identity).root;
    if (process.platform !== 'win32') {
      let mode: number;
      try { mode = lstatSync(root).mode; }
      catch (cause) { throw new InstallerError('runtime-invalid', `Cannot inspect shared Node runtime at "${root}"; retain the entry and request operator assistance`, { cause }); }
      if ((mode & 0o7777) !== 0o700) {
        throw new InstallerError('runtime-invalid', 'Runtime finalization requires the exact root0700 permission-transition state');
      }
    }
    // Finalization spans two bounded reads and a durable permission change.
    const deadline = AbortSignal.timeout(RUNTIME_LIMITS.networkMs);
    const signal = external ? AbortSignal.any([deadline, external]) : deadline;
    const { verifyRuntimeEntry } = await import('./runtime-store.js');
    const { closedRuntimeOperation } = await import('./runtime-acquire.js');
    await closedRuntimeOperation(verifyRuntimeEntry(root, identity, signal, 'permission-transition'), signal);
    this.assertHeld(); signal.throwIfAborted();
    try { await this.#finishRuntime(root, identity, signal); }
    catch (cause) { throw new InstallerError('resource-close-uncertain', 'Runtime finalization durability is uncertain; retain canonical entry', { cause }); }
  }
  async #finishRuntime(root: string, identity: RuntimeIdentity, signal: AbortSignal, source?: string, original?: () => void): Promise<void> {
    const { sealRuntimeRoot } = await import('./runtime-protection.js');
    const { verifyRuntimeEntry } = await import('./runtime-store.js');
    const { closedRuntimeOperation } = await import('./runtime-acquire.js');
    const held = () => { original?.(); this.assertHeld(); signal.throwIfAborted(); };
    held();
    await closedRuntimeOperation(sealRuntimeRoot(root, held), signal);
    held(); flushDirectory(root); flushParents(dirname(root), this.location.home);
    if (source) flushDirectory(source);
    held(); await closedRuntimeOperation(verifyRuntimeEntry(root, identity, signal), signal); held();
  }
  /** Copies authenticated bytes into a fresh nonexecuting control stage. */
  async publishBootstrapControl(input: { bootstrap: Buffer; native: Buffer }, hashes: BootstrapHashes, signal?: AbortSignal): Promise<string> {
    this.assertHeld();
    const { assertBootstrapHashes, assertBootstrapBytes, verifyBootstrapControl } = await import('./bootstrap-control.js');
    const { mkdir, mkdtemp, open, rm } = await import('node:fs/promises');
    const { closeOwnedFile } = await import('./owned-file.js');
    const { closedRuntimeOperation } = await import('./runtime-acquire.js');
    const deadline = AbortSignal.timeout(RUNTIME_LIMITS.verificationMs);
    signal = signal ? AbortSignal.any([deadline, signal]) : deadline;
    signal.throwIfAborted();
    return closedRuntimeOperation((async () => {
      assertBootstrapHashes(hashes);
      assertBootstrapBytes(input.bootstrap, hashes.bootstrap); assertBootstrapBytes(input.native, hashes.native);
      const bytes = { bootstrap: Buffer.from(input.bootstrap), native: Buffer.from(input.native) };
      const parent = join(this.#root, 'bootstrap'), destination = join(parent, `${hashes.bootstrap}-${hashes.native}`);
      this.assertHeld(); signal?.throwIfAborted();
      if (present(destination)) { await verifyBootstrapControl(destination, hashes, this.location.home, signal); this.assertHeld(); signal?.throwIfAborted(); return destination; }
      assertLocalControlRoot(parent, process.platform === 'win32' ? path => controlBinding().localVolume(path) : undefined);
      if (!present(parent)) { mkdirSync(parent, { mode: 0o700 }); controlBinding().protect(parent); }
      if (!controlBinding().safePath(parent, true, true)) throw new InstallerError('permissions-invalid', 'Unsafe bootstrap publication root');
      const work = await mkdtemp(join(this.#root, 'bootstrap-publication-'));
      const candidate = join(work, 'candidate');
      await mkdir(join(candidate, 'native'), { recursive: true, mode: 0o700 });
      // Errors deliberately retain this owned stage; no uncertain actor is discarded.
      for (const [name, value] of [['bootstrap.mjs', bytes.bootstrap], ['native/control.node', bytes.native]] as const) {
        this.assertHeld(); signal?.throwIfAborted();
        const file = await open(join(candidate, name), 'wx', 0o600);
        try { await file.writeFile(value); await file.sync(); } finally { await closeOwnedFile(file); }
      }
      await verifyBootstrapControl(candidate, hashes, this.location.home, signal); await flushDirectoryTree(candidate, signal);
      this.assertHeld(); signal?.throwIfAborted();
      controlBinding().publishDirectory(this.#handle, candidate, destination);
      flushDirectory(parent); flushDirectory(work); flushDirectory(this.#root); flushDirectory(this.location.home);
      await rm(work, { recursive: true }); signal?.throwIfAborted(); return destination;
    })(), signal);
  }
  close(): void { if (!this.#closed) { controlBinding().close(this.#handle); this.#closed = true; } }
}

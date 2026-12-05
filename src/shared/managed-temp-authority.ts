import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, mkdir, open, realpath, stat, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { PATHS } from './paths.js';

export interface ProjectTempLocation {
  readonly kind: 'project';
  readonly canonicalPath: string;
  readonly projectKey: string;
  readonly root: string;
}

export interface DaemonTempLocation {
  readonly kind: 'daemon';
  readonly installationId: string;
  readonly scopeKey: string;
  readonly root: string;
}

export type ManagedTempScope = ProjectTempLocation | DaemonTempLocation;

export interface ManagedTempScopeDiscovery {
  readonly scopes: readonly ManagedTempScope[];
  readonly faults: readonly { readonly scopeKey: string; readonly reason: string }[];
  readonly dedicatedExt4?: readonly { readonly scopeKey: string; readonly device: string; readonly mount: string }[];
  readonly dedicatedApfs?: readonly { readonly scopeKey: string; readonly device: string; readonly mount: string }[];
}

export class TempPathError extends Error {
  override readonly name = 'TempPathError';
}

export class TempAuthorityMissingError extends TempPathError {}

interface FileIdentity {
  readonly device: string;
  readonly inode: string;
}

interface AuthorityBinding {
  readonly version: 1;
  readonly installationId: string;
  readonly payloadBase: string;
  readonly payloadIdentity: FileIdentity;
  readonly stateDirectory: string;
  readonly stateIdentity: FileIdentity;
}

export interface ManagedTempAuthority {
  readonly stateDirectory: string;
  readonly payloadBase: string;
  resolve(fullProjectPath: string): Promise<ProjectTempLocation>;
  daemonScope(): Promise<DaemonTempLocation>;
  listScopes(): Promise<ManagedTempScopeDiscovery>;
}

const BINDING = 'binding.json';
const BINDING_LIMIT = 64 * 1024;

/** Capture at daemon or isolated-run startup, before constructing child environments. */
export function captureManagedTempBase(): string {
  return tmpdir();
}

/** Explicit upgrade for an existing shared-write parent. Never called by readiness. */
export async function provisionManagedTempParent(authority: ManagedTempAuthority): Promise<void> {
  await authority.daemonScope();
  const parent = join(authority.payloadBase, '.insrc');
  const base = await lstat(authority.payloadBase, { bigint: true });
  const directory = await open(parent, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const info = await directory.stat({ bigint: true });
    if (!info.isDirectory() || info.dev !== base.dev || info.uid !== BigInt(requireUid())
      || !sameIdentity(identity(info), identity(await lstat(parent, { bigint: true })))) {
      throw new TempPathError('Managed temp parent is not owned by the installation on its bound filesystem');
    }
    const mode = Number(info.mode & 0o7777n);
    const ownerControlledMode = mode & ~0o022;
    if (mode !== ownerControlledMode) {
      await directory.chmod(ownerControlledMode);
      await directory.sync();
    }
    const current = await lstat(parent, { bigint: true });
    if (!sameIdentity(identity(info), identity(current)) || (current.mode & 0o022n) !== 0n) {
      throw new TempPathError('Managed temp parent changed during provisioning');
    }
  } finally {
    await directory.close();
  }
}

function identity(info: { dev: bigint; ino: bigint }): FileIdentity {
  return { device: String(info.dev), inode: String(info.ino) };
}

function sameIdentity(first: FileIdentity, second: FileIdentity): boolean {
  return first.device === second.device && first.inode === second.inode;
}

function requireUid(): number {
  const uid = process.getuid?.();
  if (uid === undefined) throw new TempPathError('Managed temp authority requires verified filesystem ownership');
  return uid;
}

async function stateDirectory(path: string): Promise<string> {
  const requested = resolve(path);
  if (!isAbsolute(path) || requested === dirname(requested)) {
    throw new TempPathError('Managed temp state requires a dedicated absolute directory');
  }
  const parent = await realpath(dirname(requested));
  return join(parent, basename(requested));
}

async function ensureState(directory: string): Promise<void> {
  try {
    await mkdir(directory, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  // A directory created by a concurrent initializer must also be durable.
  await syncDirectory(dirname(directory));
}

function managedRoot(payloadBase: string): string {
  return join(payloadBase, '.insrc', 'temp');
}

function requireSeparateState(directory: string, payloadBase: string): void {
  const fromPayload = relative(managedRoot(payloadBase), directory);
  if (fromPayload === '' || (!isAbsolute(fromPayload) && fromPayload !== '..' && !fromPayload.startsWith(`..${sep}`))) {
    throw new TempPathError('Managed temp authority state must remain outside the disposable payload tree');
  }
}

async function verifyState(path: string): Promise<FileIdentity> {
  const info = await lstat(path, { bigint: true });
  if (!info.isDirectory() || info.uid !== BigInt(requireUid()) || (info.mode & 0o077n) !== 0n
    || await realpath(path) !== path) {
    throw new TempPathError('Managed temp state directory is not private, owned and canonical');
  }
  return identity(info);
}

async function canonicalDirectory(path: string): Promise<string> {
  if (!isAbsolute(path)) throw new TempPathError('Managed temp requires an absolute directory path');
  try {
    const canonical = await realpath(path);
    if (!(await stat(canonical)).isDirectory()) throw new TempPathError('Managed temp path must be a directory');
    return canonical;
  } catch (cause) {
    if (cause instanceof TempPathError) throw cause;
    throw new TempPathError('Managed temp path cannot be canonicalized', { cause });
  }
}

function isIdentity(value: unknown): value is FileIdentity {
  return typeof value === 'object' && value !== null && 'device' in value && 'inode' in value
    && typeof value.device === 'string' && /^\d+$/.test(value.device)
    && typeof value.inode === 'string' && /^\d+$/.test(value.inode);
}

function readRecord(bytes: Buffer): AuthorityBinding {
  let value: unknown;
  try {
    value = JSON.parse(bytes.toString('utf8'));
  } catch (cause) {
    throw new TempPathError('Invalid managed temp authority record', { cause });
  }
  if (typeof value !== 'object' || value === null || !('version' in value) || value.version !== 1
    || !('installationId' in value) || typeof value.installationId !== 'string'
    || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value.installationId)
    || !('payloadBase' in value) || typeof value.payloadBase !== 'string' || !isAbsolute(value.payloadBase)
    || !('stateDirectory' in value) || typeof value.stateDirectory !== 'string' || !isAbsolute(value.stateDirectory)
    || !('payloadIdentity' in value) || !isIdentity(value.payloadIdentity)
    || !('stateIdentity' in value) || !isIdentity(value.stateIdentity)) {
    throw new TempPathError('Invalid managed temp authority record');
  }
  return {
    version: value.version, installationId: value.installationId, payloadBase: value.payloadBase,
    payloadIdentity: value.payloadIdentity, stateDirectory: value.stateDirectory, stateIdentity: value.stateIdentity,
  };
}

async function readBinding(directory: string): Promise<AuthorityBinding | undefined> {
  const path = join(directory, BINDING);
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return undefined;
      throw error;
    });
  if (file === undefined) return undefined;
  try {
    const before = await file.stat({ bigint: true });
    if (!before.isFile() || before.uid !== BigInt(requireUid()) || (before.mode & 0o077n) !== 0n
      || before.size > BigInt(BINDING_LIMIT)) {
      throw new TempPathError('Managed temp authority record is not a bounded, private, owned file');
    }
    const bytes = Buffer.alloc(Number(before.size) + 1);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    const after = await file.stat({ bigint: true });
    // Removing the publisher's staging hard link can change ctime without changing the record.
    if (BigInt(bytesRead) !== before.size || after.mtimeNs !== before.mtimeNs || after.size !== before.size) {
      throw new TempPathError('Managed temp authority record changed during read');
    }
    if (!sameIdentity(identity(before), identity(await lstat(path, { bigint: true })))) {
      throw new TempPathError('Managed temp authority record was replaced during read');
    }
    return readRecord(bytes.subarray(0, bytesRead));
  } finally {
    await file.close();
  }
}

async function syncDirectory(path: string): Promise<void> {
  const directory = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try { await directory.sync(); } finally { await directory.close(); }
}

async function publishBinding(binding: AuthorityBinding): Promise<void> {
  const directory = binding.stateDirectory;
  const staged = join(directory, `.binding-${randomUUID()}`);
  const file = await open(staged, 'wx', 0o600);
  try {
    try {
      await file.writeFile(JSON.stringify(binding) + '\n');
      await file.sync();
    } finally {
      await file.close();
    }
    if (!sameIdentity(await verifyState(directory), binding.stateIdentity)) {
      throw new TempPathError('Managed temp state directory changed during publication');
    }
    try {
      await link(staged, join(directory, BINDING));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  } finally {
    // Do not act on a staging pathname once its containing directory has changed.
    if (sameIdentity(await verifyState(directory), binding.stateIdentity)) await unlink(staged);
  }
  await syncDirectory(directory);
}

async function verifyBinding(binding: AuthorityBinding, directory: string): Promise<void> {
  requireSeparateState(directory, binding.payloadBase);
  if (binding.stateDirectory !== directory || !sameIdentity(await verifyState(directory), binding.stateIdentity)) {
    throw new TempPathError('Managed temp state directory does not match the authority binding');
  }
  if (await canonicalDirectory(binding.payloadBase) !== binding.payloadBase
    || !sameIdentity(identity(await stat(binding.payloadBase, { bigint: true })), binding.payloadIdentity)) {
    throw new TempPathError('Managed temp payload filesystem does not match the authority binding');
  }
}

async function openAuthority(directory: string, payloadBase?: string): Promise<ManagedTempAuthority> {
  const stateIdentity = await verifyState(directory);
  let binding = await readBinding(directory);
  if (binding === undefined && payloadBase !== undefined) {
    await publishBinding({
      version: 1, installationId: randomUUID(), payloadBase,
      payloadIdentity: identity(await stat(payloadBase, { bigint: true })), stateDirectory: directory, stateIdentity,
    });
    binding = await readBinding(directory);
  }
  if (binding === undefined) throw new TempAuthorityMissingError('Managed temp authority has not been initialized');
  if (payloadBase !== undefined && binding.payloadBase !== payloadBase) {
    throw new TempPathError('Startup temp base differs from the installed managed temp binding');
  }
  await verifyBinding(binding, directory);
  const checkedBinding = binding;
  const managed = managedRoot(binding.payloadBase);
  async function verifyCurrentBinding(): Promise<void> {
    await verifyBinding(checkedBinding, directory);
    if (!isDeepStrictEqual(await readBinding(directory), checkedBinding)) {
      throw new TempPathError('Managed temp authority changed after it was opened');
    }
  }
  const authority: ManagedTempAuthority = {
    stateDirectory: directory,
    payloadBase: binding.payloadBase,
    async resolve(fullProjectPath) {
      await verifyCurrentBinding();
      const canonicalPath = await canonicalDirectory(fullProjectPath);
      const projectKey = createHash('sha256').update(canonicalPath, 'utf8').digest('hex');
      return { kind: 'project', canonicalPath, projectKey, root: join(managed, projectKey) };
    },
    async daemonScope() {
      await verifyCurrentBinding();
      const installationId = checkedBinding.installationId;
      const scopeKey = `daemon-${installationId}`;
      return { kind: 'daemon', installationId, scopeKey, root: join(managed, scopeKey) };
    },
    async listScopes() {
      const { listManagedTempScopes } = await import('./managed-temp-ownership.js');
      return listManagedTempScopes(authority);
    },
  };
  return authority;
}

/** An initializer must pass the captured host base explicitly. Existing bindings cannot be changed here. */
export async function initializeManagedTempAuthority(
  startupBase: string,
  statePath: string,
): Promise<ManagedTempAuthority> {
  requireUid();
  const payloadBase = await canonicalDirectory(startupBase);
  const directory = await stateDirectory(statePath);
  requireSeparateState(directory, payloadBase);
  await ensureState(directory);
  return openAuthority(directory, payloadBase);
}

/** Daemon, MCP, and nested local consumers use the binding instead of their ambient temp environment. */
export async function openManagedTempAuthority(statePath: string = PATHS.managedTempAuthority): Promise<ManagedTempAuthority> {
  requireUid();
  return openAuthority(await stateDirectory(statePath));
}

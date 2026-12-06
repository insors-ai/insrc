import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { constants, lstatSync, readFileSync } from 'node:fs';
import { lstat, mkdir, open, readdir, realpath, rename, unlink } from 'node:fs/promises';
import { uptime } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { readProcessIdentity } from './daemon-process.js';
import type { ProcessIdentity } from './daemon-process.js';
import { readDarwinIncarnationSync } from './darwin-lifecycle.js';
import { acquireRunFileGuard, runFileGuardConflict } from './daemon-run-files.js';
import type { RunFileGuard } from './daemon-run-files.js';
import type { ManagedTempAuthority, ManagedTempScope, ManagedTempScopeDiscovery } from './managed-temp-authority.js';
import { managedExt4Uuid, readManagedExt4Root } from './managed-temp-ext4.js';
import { managedApfsBindingSchema, readManagedApfsScope, readManagedApfsTarget } from './managed-temp-apfs.js';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const projectKey = /^[a-f0-9]{64}$/;
const daemonKey = /^daemon-[a-f0-9-]{36}$/;
const leaseToken = /^([a-f0-9]{64}|daemon-[a-f0-9-]{36})\.([a-f0-9-]{36})$/;
const launchToken = /^([a-f0-9]{64}|daemon-[a-f0-9-]{36})\.([a-f0-9-]{36})\.([a-f0-9-]{36})$/;
const limit = 8 * 1024 * 1024;
const quarantinePrefix = '.insrc-quarantine-';
export const MANAGED_TEMP_LAUNCH_MODE = 'managed-temp-v2';
const scopeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('project'), canonicalPath: z.string(), projectKey: z.string().regex(projectKey), root: z.string() }).strict(),
  z.object({ kind: z.literal('daemon'), installationId: z.string().regex(uuid), scopeKey: z.string().regex(daemonKey), root: z.string() }).strict(),
]);
const ownerSchema = z.object({ pid: z.number().int().positive().safe(), identity: z.string().min(1).max(256) }).strict();
const anchorSchema = z.object({ wallMs: z.number().int().nonnegative().safe(), uptimeMs: z.number().int().nonnegative().safe(), boot: z.string().regex(uuid) }).strict();
const retentionClass = z.enum(['scratch', 'cache', 'evidence']);
const legacyReservationSchema = z.object({
  id: z.string().regex(uuid),
  monitor: ownerSchema.nullable(),
  settled: z.boolean(),
}).strict();
const reservationSchema = legacyReservationSchema.extend({
  protocol: z.union([z.literal(1), z.literal(2)]),
  arm: z.string().regex(uuid).nullable(),
});
const claimTargetSchema = z.string().refine(path =>
  !path.includes('\\') && !path.includes('\0') && path.split('/').every(part => part !== '' && part !== '.' && part !== '..'));
const targetIdentitySchema = z.object({
  device: z.string().regex(/^\d+$/),
  inode: z.string().regex(/^\d+$/),
  changeNs: z.string().regex(/^-?\d+$/),
  type: z.enum(['directory', 'file']),
}).strict();
const claimFenceSchema = z.object({
  id: z.string().regex(uuid),
  target: claimTargetSchema,
  identity: targetIdentitySchema.nullable(),
  claimant: ownerSchema.nullable(),
}).strict();
const evidenceHoldSchema = z.object({ holder: ownerSchema, retirementToken: z.string().regex(uuid) }).strict();
const legacyEntrySchema = z.object({
  id: z.string().regex(uuid),
  owner: ownerSchema,
  retentionClass,
  expiresAt: z.number().int().nonnegative().safe(),
  state: z.enum(['allocating', 'active', 'released', 'orphaned']),
  inactiveAt: anchorSchema.nullable(),
  pinned: z.boolean(),
  pinGeneration: z.number().int().nonnegative().safe(),
  evidenceHold: evidenceHoldSchema.nullable(),
  launches: z.array(legacyReservationSchema),
}).strict();
const entrySchema = legacyEntrySchema.extend({
  launches: z.array(reservationSchema),
  inactiveObservation: anchorSchema.optional(),
});
const registryFields = z.object({
  revision: z.number().int().positive().safe(),
  scope: scopeSchema,
  rootDevice: z.string().regex(/^\d+$/),
  rootInode: z.string().regex(/^\d+$/),
  claims: z.array(claimFenceSchema),
}).strict();
const registrySchema = z.discriminatedUnion('version', [
  registryFields.extend({ version: z.literal(1), entries: z.array(legacyEntrySchema) }),
  registryFields.extend({ version: z.literal(2), entries: z.array(legacyEntrySchema) }),
  registryFields.extend({ version: z.literal(3), entries: z.array(entrySchema) }),
  registryFields.extend({ version: z.literal(4), entries: z.array(entrySchema), ext4Uuid: z.string().regex(managedExt4Uuid) }),
  registryFields.extend({ version: z.literal(5), entries: z.array(entrySchema), apfs: managedApfsBindingSchema }),
]);

export type TempClass = z.infer<typeof retentionClass>;
export type TempOwner = z.infer<typeof ownerSchema>;
export type TempInactivityAnchor = z.infer<typeof anchorSchema>;
type EntryRecord = z.infer<typeof entrySchema>;
type LaunchRecord = EntryRecord['launches'][number];
type Registry = z.infer<typeof registryFields> & { entries: EntryRecord[] } & (
  { version: 1 | 2 | 3 } | { version: 4; ext4Uuid: string } | { version: 5; apfs: z.infer<typeof managedApfsBindingSchema> }
);

export interface TempEntry {
  readonly id: string;
  readonly projectKey: string;
  readonly path: string;
  readonly retentionClass: TempClass;
  readonly pinned: boolean;
}

export interface TempLease {
  readonly entry: TempEntry;
  readonly leaseId: string;
  readonly expiresAt: number;
}

export type TempOwnerState = 'live' | 'absent' | 'replaced' | 'unknown';

export interface LaunchReservation {
  readonly reservationId: string;
  readonly token: string;
  readonly receiptDirectory: string;
}

export interface BorrowerProof {
  readonly owner: TempOwner;
  readonly monitor: TempOwner;
}

export interface OpenManagedTempLaunch {
  readonly reservation: LaunchReservation;
  readonly scope: ManagedTempScope;
  readonly entryPath: string;
}

export type ManagedTempLaunchRecovery =
  | { readonly reservationId: string; readonly kind: 'never-started' | 'drained' }
  | { readonly reservationId: string; readonly kind: 'protected'; readonly reason: string };

export interface TempEvidenceHold {
  readonly generation: number;
  readonly retirementToken: string;
}

export type TempEvidenceDisposition = 'published' | 'no-longer-required';
export type RelativeTarget = string;
export type RemovalOutcome = 'unchanged' | 'unresolved' | { readonly kind: 'removed'; readonly receipt: string };

interface DeterminateObservation {
  readonly scope: ManagedTempScope;
  readonly target: RelativeTarget;
  readonly revision: number;
  readonly rootIdentity: { readonly device: string; readonly inode: string };
  readonly identity: z.infer<typeof targetIdentitySchema>;
}

export interface RegisteredObservation extends DeterminateObservation {
  readonly kind: 'registered';
  readonly entryId: string;
  readonly retentionClass: TempClass;
  readonly inactiveAt: TempInactivityAnchor | null;
  /** Same-boot comparison anchor after a conservative reobservation, or the original completion. */
  readonly retentionAnchor: TempInactivityAnchor | null;
  readonly protectedEntry: boolean;
}

export interface ProvenAbsentObservation extends DeterminateObservation {
  readonly kind: 'proven-absent';
}

export type EligibilityObservation = RegisteredObservation | ProvenAbsentObservation | {
  readonly kind: 'uncertain';
  readonly reason: string;
};

export type ClaimResult =
  | { readonly kind: 'granted'; readonly claimId: string; readonly quarantineTarget: RelativeTarget }
  | { readonly kind: 'stale' | 'protected' | 'blocked'; readonly reason: string };

export interface ManagedTempCleanupClaim {
  readonly claimId: string;
  readonly scope: ManagedTempScope;
  readonly rootIdentity: DeterminateObservation['rootIdentity'];
  readonly target: RelativeTarget;
  readonly identity: DeterminateObservation['identity'] | null;
  readonly claimant: TempOwner | null;
  readonly quarantineTarget: RelativeTarget;
}

export const managedTempCleanupClaimSchema = z.object({
  claimId: z.string().regex(leaseToken), scope: scopeSchema,
  rootIdentity: targetIdentitySchema.pick({ device: true, inode: true }),
  target: claimTargetSchema, identity: targetIdentitySchema.nullable(), claimant: ownerSchema.nullable(),
  quarantineTarget: claimTargetSchema,
}).strict();

function cleanupClaim(registry: Registry, claim: Registry['claims'][number]): ManagedTempCleanupClaim {
  return {
    claimId: `${keyOf(registry.scope)}.${claim.id}`,
    scope: registry.scope,
    rootIdentity: { device: registry.rootDevice, inode: registry.rootInode },
    target: claim.target,
    identity: claim.identity,
    claimant: claim.claimant,
    quarantineTarget: `${quarantinePrefix}${claim.id}`,
  };
}

export class TempOwnershipError extends Error {
  override readonly name = 'TempOwnershipError';
}

export class TempBusyError extends Error {
  override readonly name = 'TempBusyError';
}

type OwnerReader = (pid: number) => string | undefined;
type AllocationBoundary = 'reservation-durable' | 'payload-created';

interface OwnershipOptions {
  readonly leaseMs: number;
  readonly readOwner?: OwnerReader;
  readonly clock?: () => TempInactivityAnchor;
  readonly atAllocationBoundary?: (stage: AllocationBoundary) => void;
  readonly launchSupervisor?: string;
  readonly readMounts?: () => string;
  /** Internal verifier supplied by the qualified contained removal implementation. */
  readonly verifyRemovalReceipt?: (claim: ManagedTempCleanupClaim, receipt: string) => Promise<boolean>;
  readonly prepareCleanupRetirement?: (
    claim: ManagedTempCleanupClaim, settledRevision: number, result: Exclude<RemovalOutcome, 'unresolved'>,
    ext4Uuid: string | undefined,
    apfs: z.infer<typeof managedApfsBindingSchema> | undefined,
  ) => Promise<void>;
  readonly beforeClaimCommit?: () => void;
}

function keyOf(scope: ManagedTempScope): string {
  return scope.kind === 'project' ? scope.projectKey : scope.scopeKey;
}

function overlaps(first: string, second: string): boolean {
  return first === second || first.startsWith(`${second}/`) || second.startsWith(`${first}/`);
}

async function candidateIdentity(registry: Registry, target: string, mountInfo: string) {
  if (!claimTargetSchema.safeParse(target).success) throw new TempOwnershipError('Invalid managed cleanup target');
  if (mountInfo.length === 0) throw new TempOwnershipError('Cannot establish mount identity');
  const candidate = join(registry.scope.root, target);
  for (const line of mountInfo.trim().split('\n')) {
    const field = line.split(' ')[4];
    if (field === undefined) throw new TempOwnershipError('Cannot read mount identity');
    const mount = field.replace(/\\([0-7]{3})/g, (_whole, octal: string) => String.fromCharCode(parseInt(octal, 8)));
    const scopeMount = mount === registry.scope.root && registry.version !== 4;
    if ((scopeMount || mount.startsWith(`${registry.scope.root}/`)) && overlaps(mount, candidate)) {
      throw new TempOwnershipError('Managed cleanup target intersects a mount boundary');
    }
  }
  let next = registry.scope.root;
  for (const part of target.split('/')) {
    next = join(next, part);
    const info = await lstat(next, { bigint: true }).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return undefined;
      throw error;
    });
    if (info === undefined) return undefined;
    if (info.isSymbolicLink() || String(info.dev) !== registry.rootDevice || (next !== candidate && !info.isDirectory())) {
      throw new TempOwnershipError('Managed cleanup target escapes its verified path or filesystem');
    }
    if (next !== candidate) continue;
    if (!info.isDirectory() && !info.isFile()) throw new TempOwnershipError('Unrecognized managed cleanup target type');
    return { device: String(info.dev), inode: String(info.ino), changeNs: String(info.ctimeNs), type: info.isDirectory() ? 'directory' as const : 'file' as const };
  }
  return undefined;
}

function parseLaunchToken(value: string): [string, string, string] {
  const match = launchToken.exec(value);
  const key = match?.[1], entry = match?.[2], nonce = match?.[3];
  if (key === undefined || entry === undefined || nonce === undefined || !uuid.test(entry) || !uuid.test(nonce)) {
    throw new TempOwnershipError('Invalid managed temp launch reservation');
  }
  return [key, entry, nonce];
}

function linuxParent(pid: number): number {
  const data = readFileSync(`/proc/${pid}/stat`, 'utf8');
  const end = data.lastIndexOf(')');
  return end < 0 ? NaN : Number(data.slice(end + 1).trim().split(/\s+/)[1]);
}

function readSameUserBirth(pid: number): string | undefined {
  if (process.platform === 'darwin') {
    try {
      const identity = readDarwinIncarnationSync(pid);
      if (identity.uid !== process.getuid?.()) throw new TempOwnershipError('Cannot verify same-user process ownership');
      return `darwin:${managedTempBootId()}:${identity.startedAt}`;
    } catch (error) {
      // An unavailable observer is not proof of exit. Only the kernel's ESRCH is.
      try { process.kill(pid, 0); }
      catch (probe) { if ((probe as NodeJS.ErrnoException).code === 'ESRCH') return undefined; throw probe; }
      throw error;
    }
  }
  if (process.platform !== 'linux') throw new TempOwnershipError('Process ownership requires platform qualification');
  const first = readProcessIdentity(pid);
  if (first === undefined) {
    // An invisible procfs entry must not be treated as verified exit.
    try {
      process.kill(pid, 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH') return undefined;
      throw error;
    }
    throw new TempOwnershipError('Cannot prove process exit from the available observations');
  }
  const uid = process.getuid?.();
  if (uid === undefined || lstatSync(`/proc/${pid}`).uid !== uid || readProcessIdentity(pid)?.startedAt !== first.startedAt) {
    throw new TempOwnershipError('Cannot verify same-user process ownership');
  }
  return first.startedAt;
}

export function currentManagedTempOwner(): TempOwner {
  const identity = readSameUserBirth(process.pid);
  if (identity === undefined) throw new TempOwnershipError('Cannot capture the current process owner');
  return { pid: process.pid, identity };
}

export function observeManagedTempOwner(owner: TempOwner, read: OwnerReader = readSameUserBirth): TempOwnerState {
  try {
    const actual = read(owner.pid);
    if (actual === undefined) return 'absent';
    return actual === owner.identity ? 'live' : 'replaced';
  } catch {
    return 'unknown';
  }
}

let darwinBootId: string | undefined;

function managedTempBootId(): string {
  if (process.platform === 'linux') return readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
  if (process.platform !== 'darwin') throw new TempOwnershipError('Managed temp clock requires platform qualification');
  if (darwinBootId === undefined) {
    const boot = execFileSync('/usr/sbin/sysctl', ['-n', 'kern.bootsessionuuid'], {
      encoding: 'utf8', timeout: 2000, maxBuffer: 256, stdio: ['ignore', 'pipe', 'pipe'],
    }).trim().toLowerCase();
    if (!uuid.test(boot)) throw new TempOwnershipError('Cannot verify Darwin boot identity');
    darwinBootId = boot;
  }
  return darwinBootId;
}

export function currentManagedTempClock(): TempInactivityAnchor {
  return anchorSchema.parse({
    wallMs: Date.now(), uptimeMs: Math.floor(uptime() * 1000),
    boot: managedTempBootId(),
  });
}

/** Return proven elapsed time only from comparable observations. */
export function managedTempInactiveElapsed(first: TempInactivityAnchor, now: TempInactivityAnchor): number | undefined {
  if (first.boot !== now.boot || now.wallMs < first.wallMs || now.uptimeMs < first.uptimeMs) return undefined;
  return Math.min(now.wallMs - first.wallMs, now.uptimeMs - first.uptimeMs);
}

async function privateDirectory(path: string, create: boolean): Promise<{ dev: bigint; ino: bigint }> {
  if (create) {
    try { await mkdir(path, { mode: 0o700 }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  }
  const info = await lstat(path, { bigint: true });
  if (!info.isDirectory() || info.uid !== BigInt(process.getuid?.() ?? -1)
    || (info.mode & 0o077n) !== 0n || await realpath(path) !== path) {
    throw new TempOwnershipError('Managed temp directory is not private, owned and canonical');
  }
  return info;
}

async function syncDirectory(path: string): Promise<void> {
  const handle = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try { await handle.sync(); } finally { await handle.close(); }
}

async function readRegistry(directory: string): Promise<Registry | undefined> {
  const file = await open(join(directory, 'entries.json'), constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW)
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return undefined;
      throw error;
    });
  if (file === undefined) return undefined;
  try {
    const info = await file.stat();
    if (!info.isFile() || info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0 || info.size > limit) {
      throw new TempOwnershipError('Managed temp registry is not a private, bounded file');
    }
    const bytes = Buffer.alloc(info.size + 1);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== info.size) throw new TempOwnershipError('Managed temp registry changed while reading');
    const parsed = registrySchema.parse(JSON.parse(bytes.subarray(0, bytesRead).toString('utf8')));
    const result: Registry = parsed.version === 3 || parsed.version === 4 || parsed.version === 5 ? parsed : {
      ...parsed,
      entries: parsed.entries.map(entry => ({
        ...entry,
        launches: entry.launches.map(launch => ({ ...launch, protocol: 1, arm: null })),
      })),
    };
    if (new Set(result.entries.map(entry => entry.id)).size !== result.entries.length
      || new Set(result.claims.map(claim => claim.id)).size !== result.claims.length
      || (process.platform === 'darwin' && result.claims.some(claim => claim.target !== claim.target.normalize('NFC')))
      || result.entries.some(entry => (entry.state === 'released' || entry.state === 'orphaned') !== (entry.inactiveAt !== null)
        || (entry.inactiveObservation !== undefined
          && (entry.inactiveAt === null || entry.inactiveObservation.boot === entry.inactiveAt.boot))
        || (entry.pinned && (entry.retentionClass !== 'evidence' || entry.pinGeneration === 0 || entry.evidenceHold === null))
        || (!entry.pinned && entry.evidenceHold !== null)
        || new Set(entry.launches.map(launch => launch.id)).size !== entry.launches.length
        || entry.launches.some(launch => (launch.settled && launch.monitor === null && launch.protocol === 1)
          || (launch.arm !== null && (launch.protocol !== 2 || launch.monitor === null)))
        || (entry.state !== 'active' && entry.launches.some(launch => !launch.settled)))) {
      throw new TempOwnershipError('Managed temp registry contains inconsistent entry state');
    }
    return result;
  } finally {
    await file.close();
  }
}

async function commitRegistry(directory: string, registry: Registry, guard: RunFileGuard): Promise<void> {
  if (!Number.isSafeInteger(registry.revision + 1)) throw new TempOwnershipError('Managed temp registry revision exhausted');
  const bytes = JSON.stringify({ ...registry, revision: registry.revision + 1 }) + '\n';
  if (Buffer.byteLength(bytes) > limit) throw new TempOwnershipError('Managed temp registry size exceeded');
  const path = join(directory, `.entries-${randomUUID()}`);
  const file = await open(path, 'wx', 0o600);
  try {
    try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
    guard.assertOwned();
    await rename(path, join(directory, 'entries.json'));
    await syncDirectory(directory);
    registry.revision++;
  } finally {
    await unlink(path).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
  }
}

function guardedOwner(pid: number): ProcessIdentity | undefined {
  const identity = readSameUserBirth(pid);
  // Existing run-file guard uses this field when matching. No process command is stored.
  return identity === undefined ? undefined : { pid, startedAt: identity, commandLine: 'managed-temp' };
}

export async function listManagedTempScopes(authority: ManagedTempAuthority): Promise<ManagedTempScopeDiscovery> {
  await authority.daemonScope();
  const catalog = join(authority.stateDirectory, 'scopes');
  const catalogIdentity = await privateDirectory(catalog, false).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
  if (catalogIdentity === undefined) {
    const payload = join(authority.payloadBase, '.insrc', 'temp');
    const entries = await privateDirectory(payload, false).then(() => readdir(payload)).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    if (entries.length > 0) throw new TempOwnershipError('Managed temp scope catalog is missing for existing payload');
    return { scopes: [], faults: [] };
  }
  const scopes: ManagedTempScope[] = [];
  const faults: ManagedTempScopeDiscovery['faults'][number][] = [];
  const dedicatedExt4: NonNullable<ManagedTempScopeDiscovery['dedicatedExt4']>[number][] = [];
  const dedicatedApfs: NonNullable<ManagedTempScopeDiscovery['dedicatedApfs']>[number][] = [];
  for (const key of (await readdir(catalog)).sort()) {
    try {
      if (!projectKey.test(key) && !daemonKey.test(key)) throw new TempOwnershipError('Invalid managed temp scope key');
      const directory = join(catalog, key);
      await privateDirectory(directory, false);
      const registry = await readRegistry(directory);
      if (registry === undefined || keyOf(registry.scope) !== key) throw new TempOwnershipError('Managed temp scope registry is incomplete');
      const scope = registry.scope;
      const expected = scope.kind === 'project' ? await authority.resolve(scope.canonicalPath) : await authority.daemonScope();
      if (!isDeepStrictEqual(scope, expected)) throw new TempOwnershipError('Managed temp scope does not match the authority');
      const root = registry.version === 5 ? await readManagedApfsScope(scope.root, authority.stateDirectory) : undefined;
      const pin = root === undefined ? await privateDirectory(scope.root, false)
        : { dev: BigInt(root.device), ino: BigInt(root.inode) };
      const volume = await verifyRegistryRoot(registry, authority.stateDirectory, String(pin.dev), String(pin.ino));
      if (volume !== undefined) (registry.version === 5 ? dedicatedApfs : dedicatedExt4)
        .push({ scopeKey: key, device: volume.device, mount: volume.mount });
      scopes.push(scope);
    } catch (error) {
      const reason = error instanceof TempOwnershipError ? error.message : 'Managed temp scope metadata is unreadable or invalid';
      faults.push({ scopeKey: key, reason });
    }
  }
  const currentCatalog = await privateDirectory(catalog, false);
  if (currentCatalog.dev !== catalogIdentity.dev || currentCatalog.ino !== catalogIdentity.ino) {
    throw new TempOwnershipError('Managed temp scope catalog changed during discovery');
  }
  await authority.daemonScope();
  return { scopes, faults, ...(dedicatedExt4.length ? { dedicatedExt4 } : {}), ...(dedicatedApfs.length ? { dedicatedApfs } : {}) };
}

async function verifyRegistryRoot(registry: Registry, state: string, device: string, inode: string) {
  if (registry.rootInode !== inode) throw new TempOwnershipError('Managed temp payload scope identity changed');
  if (registry.version === 5) {
    try {
      const apfs = await readManagedApfsScope(registry.scope.root, state);
      if (!isDeepStrictEqual(apfs.binding, registry.apfs) || apfs.device !== device || apfs.inode !== inode) {
        throw new Error('The live APFS scope differs from its recorded volume, container or quota');
      }
      if (registry.rootDevice !== device && registry.claims.length > 0) {
        throw new TempOwnershipError('Managed APFS device changed with unresolved cleanup claims');
      }
      return apfs;
    } catch (cause) {
      if (cause instanceof TempOwnershipError) throw cause;
      throw new TempOwnershipError('Managed temp scope cannot verify its bound APFS volume', { cause });
    }
  }
  if (registry.version === 4) {
    try {
      const ext4 = await readManagedExt4Root(registry.scope.root, state);
      if (ext4.uuid !== registry.ext4Uuid || ext4.device !== device || ext4.inode !== inode) {
        throw new Error('The live ext4 root differs from its recorded binding');
      }
      if (registry.rootDevice !== device && registry.claims.length > 0) {
        throw new TempOwnershipError('Managed temp ext4 device changed with unresolved cleanup claims');
      }
      return ext4;
    } catch (cause) {
      if (cause instanceof TempOwnershipError) throw cause;
      throw new TempOwnershipError('Managed temp scope cannot verify its bound ext4 volume', { cause });
    }
  }
  if (registry.rootDevice !== device) throw new TempOwnershipError('Managed temp payload scope identity changed');
  return undefined;
}

export class ManagedTempOwnership {
  readonly #readOwner: OwnerReader;
  readonly #clock: () => TempInactivityAnchor;
  readonly #readMounts: () => string;
  readonly launchSupervisor: string;

  constructor(private readonly authority: ManagedTempAuthority, private readonly options: OwnershipOptions) {
    if (!Number.isSafeInteger(options.leaseMs) || options.leaseMs <= 0) {
      throw new TempOwnershipError('Managed temp lease duration must be a positive integer');
    }
    this.#readOwner = options.readOwner ?? readSameUserBirth;
    this.#clock = options.clock ?? currentManagedTempClock;
    this.#readMounts = options.readMounts ?? (() => readFileSync('/proc/self/mountinfo', 'utf8'));
    this.launchSupervisor = options.launchSupervisor ?? fileURLToPath(new URL('../../out/bin/insrc-source-actor', import.meta.url));
  }

  async #verifyScope(scope: ManagedTempScope): Promise<void> {
    const expected = scope.kind === 'project' ? await this.authority.resolve(scope.canonicalPath) : await this.authority.daemonScope();
    if (!isDeepStrictEqual(scope, expected)) throw new TempOwnershipError('Managed temp scope does not match the authority');
  }

  async #scopeStorage(key: string, create: boolean): Promise<string> {
    const parent = join(this.authority.stateDirectory, 'scopes');
    await privateDirectory(parent, create);
    const directory = join(parent, key);
    await privateDirectory(directory, create);
    if (create) {
      await syncDirectory(this.authority.stateDirectory);
      await syncDirectory(parent);
    }
    return directory;
  }

  async #withGuard<T>(directory: string, fn: (guard: RunFileGuard) => Promise<T>): Promise<T> {
    const owner = guardedOwner(process.pid);
    if (owner === undefined) throw new TempOwnershipError('Cannot establish a managed temp transaction owner');
    const guardPath = join(directory, 'guard');
    let guard: RunFileGuard;
    try {
      guard = acquireRunFileGuard(guardPath, owner, guardedOwner);
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code === undefined && runFileGuardConflict(guardPath, guardedOwner) !== undefined) {
        throw new TempBusyError('Managed temp scope transaction is already held', { cause });
      }
      throw new TempOwnershipError('Cannot establish the managed temp transaction', { cause });
    }
    try { return await fn(guard); } finally { guard.release(); }
  }

  async #payloadRoot(scope: ManagedTempScope, create: boolean, dedicated = false, apfs = false) {
    const base = await lstat(this.authority.payloadBase, { bigint: true });
    const insrc = join(this.authority.payloadBase, '.insrc');
    // Existing .insrc may hold diagnostics, so allow owner-controlled shared read permissions.
    if (create) {
      try { await mkdir(insrc, { mode: 0o700 }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
    }
    const shell = await lstat(insrc, { bigint: true });
    if (!shell.isDirectory() || shell.uid !== BigInt(process.getuid?.() ?? -1) || (shell.mode & 0o022n) !== 0n
      || shell.dev !== base.dev || await realpath(insrc) !== insrc) {
      throw new TempOwnershipError('Managed temp parent is not owner-controlled on the bound filesystem');
    }
    const managed = join(insrc, 'temp');
    const parent = await privateDirectory(managed, create);
    const observed = apfs ? await readManagedApfsScope(scope.root, this.authority.stateDirectory) : undefined;
    if (apfs && create) throw new TempOwnershipError('APFS admission requires an existing broker');
    const root = observed === undefined ? await privateDirectory(scope.root, create)
      : { dev: BigInt(observed.device), ino: BigInt(observed.inode) };
    if (parent.dev !== base.dev || (root.dev !== base.dev) !== dedicated) {
      throw new TempOwnershipError('Managed temp scope crosses a filesystem boundary or its dedicated volume is missing');
    }
    if (create) {
      await syncDirectory(this.authority.payloadBase);
      await syncDirectory(insrc);
      await syncDirectory(managed);
    }
    return { rootDevice: String(root.dev), rootInode: String(root.ino) };
  }

  async #loadScope(directory: string, key: string, guard: RunFileGuard): Promise<Registry> {
    const registry = await readRegistry(directory);
    if (registry === undefined || keyOf(registry.scope) !== key) throw new TempOwnershipError('Managed temp registry scope is missing or inconsistent');
    await this.#verifyScope(registry.scope);
    const pin = await this.#payloadRoot(registry.scope, false, registry.version === 4 || registry.version === 5, registry.version === 5);
    await verifyRegistryRoot(registry, this.authority.stateDirectory, pin.rootDevice, pin.rootInode);
    const upgrade = registry.version === 1 || registry.version === 2;
    if (upgrade || registry.rootDevice !== pin.rootDevice) {
      if (upgrade) registry.version = 3;
      registry.rootDevice = pin.rootDevice;
      await commitRegistry(directory, registry, guard);
    }
    return registry;
  }

  #verifyOwner(owner: TempOwner): void {
    if (!ownerSchema.safeParse(owner).success || observeManagedTempOwner(owner, this.#readOwner) !== 'live') {
      throw new TempOwnershipError('Cannot verify current temp owner');
    }
  }

  #deadline(): number {
    const value = this.#clock().wallMs + this.options.leaseMs;
    if (!Number.isSafeInteger(value)) throw new TempOwnershipError('Managed temp lease deadline is out of range');
    return value;
  }

  #lease(registry: Registry, entry: EntryRecord): TempLease {
    const key = keyOf(registry.scope);
    return {
      leaseId: `${key}.${entry.id}`, expiresAt: entry.expiresAt,
      entry: { id: entry.id, projectKey: key, path: join(registry.scope.root, entry.id), retentionClass: entry.retentionClass, pinned: entry.pinned },
    };
  }

  async allocate(scope: ManagedTempScope, category: TempClass, owner: TempOwner): Promise<TempLease> {
    return this.#allocateEntry(scope, category, owner);
  }

  /** Initial admission after an operator provisions an empty dedicated ext4 volume. */
  async provisionDedicatedExt4(scope: ManagedTempScope, expectedUuid: string): Promise<void> {
    await this.#verifyScope(scope);
    if (!managedExt4Uuid.test(expectedUuid)) throw new TempOwnershipError('Invalid managed temp ext4 UUID');
    const key = keyOf(scope);
    const directory = await this.#scopeStorage(key, true);
    await this.#withGuard(directory, async guard => {
      const existing = await readRegistry(directory);
      if (existing !== undefined) {
        if (existing.version !== 4 || existing.ext4Uuid !== expectedUuid || !isDeepStrictEqual(existing.scope, scope)) {
          throw new TempOwnershipError('Managed temp scope already has a different registry binding');
        }
        await this.#loadScope(directory, key, guard);
        return;
      }
      const pin = await this.#payloadRoot(scope, false, true);
      const registry: Registry = {
        version: 4, ext4Uuid: expectedUuid, revision: 0, scope, ...pin, entries: [], claims: [],
      };
      await verifyRegistryRoot(registry, this.authority.stateDirectory, pin.rootDevice, pin.rootInode);
      if ((await readdir(scope.root)).some(name => name !== 'lost+found')) {
        throw new TempOwnershipError('Dedicated managed temp scope must be empty before admission');
      }
      await verifyRegistryRoot(registry, this.authority.stateDirectory, pin.rootDevice, pin.rootInode);
      await commitRegistry(directory, registry, guard);
    });
  }

  /** Admit a brokered APFS scope for ownership/writers. Destructive capability
   * has its own qualification gate and is never inferred from this registry. */
  async provisionDedicatedApfs(scope: ManagedTempScope, expected: z.infer<typeof managedApfsBindingSchema>): Promise<void> {
    await this.#verifyScope(scope);
    const binding = managedApfsBindingSchema.parse(expected);
    const key = keyOf(scope);
    const directory = await this.#scopeStorage(key, true);
    await this.#withGuard(directory, async guard => {
      const existing = await readRegistry(directory);
      if (existing !== undefined) {
        if (existing.version !== 5 || !isDeepStrictEqual(existing.apfs, binding) || !isDeepStrictEqual(existing.scope, scope)) {
          throw new TempOwnershipError('Managed temp scope already has a different registry binding');
        }
        await this.#loadScope(directory, key, guard);
        return;
      }
      const view = await readManagedApfsScope(scope.root, this.authority.stateDirectory);
      if (view.sealed || !isDeepStrictEqual(view.binding, binding)) {
        throw new TempOwnershipError('APFS admission cannot verify the expected unsealed volume, container and quota');
      }
      const pin = await this.#payloadRoot(scope, false, true, true);
      const registry: Registry = { version: 5, apfs: binding, revision: 0, scope, ...pin, entries: [], claims: [] };
      await verifyRegistryRoot(registry, this.authority.stateDirectory, pin.rootDevice, pin.rootInode);
      if ((await readdir(scope.root)).some(name => name !== '.fseventsd')) {
        throw new TempOwnershipError('Dedicated managed APFS scope must be empty before admission');
      }
      const checked = await readManagedApfsScope(scope.root, this.authority.stateDirectory);
      if (checked.sealed || checked.device !== pin.rootDevice || checked.inode !== pin.rootInode
        || !isDeepStrictEqual(checked.binding, binding)) throw new TempOwnershipError('APFS scope changed during admission');
      await commitRegistry(directory, registry, guard);
    });
  }

  /** Register an already staged private directory before producer writes begin. */
  async registerExisting(scope: ManagedTempScope, entryId: string, category: TempClass, owner: TempOwner): Promise<TempLease> {
    if (!uuid.test(entryId)) throw new TempOwnershipError('Invalid staged managed temp entry');
    return this.#allocateEntry(scope, category, owner, entryId);
  }

  async #allocateEntry(scope: ManagedTempScope, category: TempClass, owner: TempOwner, stagedId?: string): Promise<TempLease> {
    await this.#verifyScope(scope);
    this.#verifyOwner(owner);
    if (!retentionClass.safeParse(category).success) throw new TempOwnershipError('Unknown managed temp retention class');
    const key = keyOf(scope);
    const directory = await this.#scopeStorage(key, stagedId === undefined);
    return this.#withGuard(directory, async guard => {
      this.#verifyOwner(owner);
      const existing = await readRegistry(directory);
      if (existing === undefined && stagedId !== undefined) throw new TempOwnershipError('A staged entry requires an admitted scope registry');
      const registry: Registry = existing === undefined
        ? { version: 3 as const, revision: 0, scope, ...await this.#payloadRoot(scope, true), entries: [], claims: [] }
        : await this.#loadScope(directory, key, guard);
      if (!isDeepStrictEqual(scope, registry.scope)) throw new TempOwnershipError('Managed temp registry belongs to a different checkout');
      if (registry.version === 5) {
        const view = await readManagedApfsScope(scope.root, this.authority.stateDirectory);
        if (view.sealed || !isDeepStrictEqual(view.binding, registry.apfs)
          || view.device !== registry.rootDevice || view.inode !== registry.rootInode) {
          throw new TempBusyError('Managed APFS scope cannot currently admit writers');
        }
      }
      if (registry.version === 4) {
        try {
          const view = await readManagedExt4Root(scope.root, this.authority.stateDirectory);
          const options = this.#readMounts().split('\n').find(line => line.startsWith(`${view.mount} `))?.split(' ')[5];
          if (view.uuid !== registry.ext4Uuid || view.device !== registry.rootDevice || view.inode !== registry.rootInode
            || !options?.split(',').includes('rw')) {
            throw new TempOwnershipError('Managed temp writable ext4 identity is unavailable');
          }
        } catch (cause) {
          throw new TempBusyError('Managed temp ext4 scope cannot currently admit writers', { cause });
        }
      }
      if (existing === undefined && (await readdir(scope.root)).length !== 0) {
        throw new TempOwnershipError('Managed temp scope has payload with no verified registry');
      }
      const entry: EntryRecord = {
        id: stagedId ?? randomUUID(), owner: { ...owner }, retentionClass: category, expiresAt: this.#deadline(),
        state: 'allocating', inactiveAt: null, pinned: false, pinGeneration: 0, evidenceHold: null, launches: [],
      };
      if (registry.claims.some(claim => overlaps(claim.target, entry.id))) throw new TempBusyError('A cleanup claim overlaps this allocation');
      const entryPath = join(scope.root, entry.id);
      let stagedIdentity: Awaited<ReturnType<typeof candidateIdentity>>;
      if (stagedId !== undefined) {
        if (registry.entries.some(item => item.id === stagedId)) throw new TempOwnershipError('Staged entry already has a registry record');
        stagedIdentity = await this.#targetIdentity(registry, stagedId);
        await privateDirectory(entryPath, false);
        if (stagedIdentity?.type !== 'directory' || (await readdir(entryPath)).length !== 0) {
          throw new TempOwnershipError('Staged managed temp entry must be an empty private directory');
        }
      }
      registry.entries.push(entry);
      await commitRegistry(directory, registry, guard);
      this.options.atAllocationBoundary?.('reservation-durable');
      guard.assertOwned();
      if (stagedId === undefined) {
        await mkdir(entryPath, { mode: 0o700 });
      } else if (!isDeepStrictEqual(stagedIdentity, await this.#targetIdentity(registry, stagedId))) {
        throw new TempOwnershipError('Staged managed temp entry changed during registration');
      }
      await syncDirectory(scope.root);
      this.options.atAllocationBoundary?.('payload-created');
      this.#verifyOwner(owner);
      entry.state = 'active';
      await commitRegistry(directory, registry, guard);
      return this.#lease(registry, entry);
    });
  }

  async #updateLease<T>(
    leaseId: string, owner: TempOwner, update: (entry: EntryRecord, registry: Registry, directory: string) => T | Promise<T>,
  ): Promise<T> {
    const token = leaseToken.exec(leaseId);
    if (token?.[1] === undefined || token[2] === undefined || !uuid.test(token[2])) throw new TempOwnershipError('Invalid managed temp lease');
    const key = token[1], id = token[2];
    const directory = await this.#scopeStorage(key, false);
    return this.#withGuard(directory, async guard => {
      this.#verifyOwner(owner);
      const registry = await this.#loadScope(directory, key, guard);
      const entry = registry.entries.find(item => item.id === id);
      if (entry === undefined || !isDeepStrictEqual(entry.owner, owner)) throw new TempOwnershipError('Managed temp lease owner does not match');
      if (registry.claims.some(claim => overlaps(claim.target, id))) throw new TempBusyError('A cleanup claim overlaps this lease');
      const previous = structuredClone(entry);
      const result = await update(entry, registry, directory);
      if (!isDeepStrictEqual(previous, entry)) await commitRegistry(directory, registry, guard);
      return result;
    });
  }

  async renew(leaseId: string, owner: TempOwner): Promise<TempLease> {
    return this.#updateLease(leaseId, owner, (entry, registry) => {
      if (entry.state !== 'active') throw new TempOwnershipError('Only the current active managed temp lease may renew');
      entry.expiresAt = Math.max(entry.expiresAt, this.#deadline());
      return this.#lease(registry, entry);
    });
  }

  async release(leaseId: string, owner: TempOwner): Promise<void> {
    await this.#updateLease(leaseId, owner, entry => {
      if (entry.state === 'released') return;
      if (entry.state !== 'active') throw new TempOwnershipError('Only the current active managed temp lease may release');
      if (entry.launches.some(launch => !launch.settled)) throw new TempOwnershipError('Managed temp launch remains protected');
      entry.inactiveAt = anchorSchema.parse(this.#clock());
      entry.state = 'released';
    });
  }

  async #updateEvidence<T>(
    scope: ManagedTempScope, entryId: string, actor: TempOwner, update: (entry: EntryRecord) => T,
  ): Promise<T> {
    await this.#verifyScope(scope);
    if (!uuid.test(entryId)) throw new TempOwnershipError('Invalid managed evidence entry');
    const key = keyOf(scope);
    const directory = await this.#scopeStorage(key, false);
    return this.#withGuard(directory, async guard => {
      this.#verifyOwner(actor);
      const registry = await this.#loadScope(directory, key, guard);
      const entry = registry.entries.find(candidate => candidate.id === entryId);
      if (entry === undefined || entry.retentionClass !== 'evidence' || entry.state === 'allocating'
        || (entry.state === 'active' && !isDeepStrictEqual(entry.owner, actor))) {
        throw new TempOwnershipError('Evidence hold is unavailable to the current scoped actor');
      }
      if (registry.claims.some(claim => overlaps(claim.target, entryId))) {
        throw new TempBusyError('An overlapping cleanup claim holds this evidence');
      }
      const previous = entry.pinned;
      const result = update(entry);
      if (previous !== entry.pinned) await commitRegistry(directory, registry, guard);
      return result;
    });
  }

  /** Callers provide the admitted scope and verified actor. A hold survives release. */
  async pin(scope: ManagedTempScope, entryId: string, actor: TempOwner): Promise<TempEvidenceHold> {
    return this.#updateEvidence(scope, entryId, actor, entry => {
      if (entry.evidenceHold !== null) {
        if (!isDeepStrictEqual(entry.evidenceHold.holder, actor)) {
          throw new TempOwnershipError('Only the existing evidence holder can recover its retirement authorization');
        }
        return { generation: entry.pinGeneration, retirementToken: entry.evidenceHold.retirementToken };
      }
      if (!Number.isSafeInteger(entry.pinGeneration + 1)) throw new TempOwnershipError('Evidence hold generation exhausted');
      const retirementToken = randomUUID();
      entry.pinGeneration++;
      entry.pinned = true;
      entry.evidenceHold = { holder: { ...actor }, retirementToken };
      return { generation: entry.pinGeneration, retirementToken };
    });
  }

  /** Retire exactly the observed hold without moving the inactivity anchor. */
  async retirePin(
    scope: ManagedTempScope, entryId: string, hold: TempEvidenceHold, disposition: TempEvidenceDisposition, actor: TempOwner,
  ): Promise<void> {
    if (!Number.isSafeInteger(hold.generation) || hold.generation <= 0) throw new TempOwnershipError('Invalid evidence hold generation');
    if (disposition !== 'published' && disposition !== 'no-longer-required') {
      throw new TempOwnershipError('Evidence retirement requires an explicit disposition');
    }
    await this.#updateEvidence(scope, entryId, actor, entry => {
      if (hold.generation !== entry.pinGeneration) throw new TempOwnershipError('Evidence hold generation changed');
      if (entry.evidenceHold === null || entry.evidenceHold.retirementToken !== hold.retirementToken) {
        throw new TempOwnershipError('Evidence retirement is not authorized by this hold');
      }
      entry.pinned = false;
      entry.evidenceHold = null;
    });
  }

  async #targetIdentity(registry: Registry, target: RelativeTarget) {
    const identity = process.platform === 'darwin'
      ? await readManagedApfsTarget(registry.scope.root, { device: registry.rootDevice, inode: registry.rootInode }, target)
      : await candidateIdentity(registry, target, this.#readMounts());
    const pin = await this.#payloadRoot(registry.scope, false, registry.version === 4 || registry.version === 5, registry.version === 5);
    await verifyRegistryRoot(registry, this.authority.stateDirectory, pin.rootDevice, pin.rootInode);
    if (pin.rootDevice !== registry.rootDevice || pin.rootInode !== registry.rootInode) {
      throw new TempOwnershipError('Managed cleanup root changed during observation');
    }
    return identity;
  }

  async #observeTarget(registry: Registry, target: RelativeTarget): Promise<EligibilityObservation> {
    if (process.platform === 'darwin') target = target.normalize('NFC');
    if (registry.version === 5 && overlaps('.fseventsd', target)) {
      return { kind: 'uncertain', reason: 'APFS system metadata is reserved' };
    }
    if (registry.version === 4 && overlaps('lost+found', target)) {
      return { kind: 'uncertain', reason: 'Ext4 recovery directory is reserved' };
    }
    if (target.startsWith(quarantinePrefix)) {
      return { kind: 'uncertain', reason: 'Managed quarantine is owned by a cleanup claim' };
    }
    const identity = await this.#targetIdentity(registry, target);
    if (identity === undefined) return { kind: 'uncertain', reason: 'Managed cleanup target is missing or changed' };
    const known = registry.entries.find(entry => overlaps(entry.id, target));
    const shared = {
      scope: registry.scope, target, revision: registry.revision, identity,
      rootIdentity: { device: registry.rootDevice, inode: registry.rootInode },
    };
    if (known === undefined) return { ...shared, kind: 'proven-absent' };
    if (known.id !== target || known.state === 'allocating') {
      return { kind: 'uncertain', reason: 'Managed cleanup target overlaps incomplete or differently scoped entry state' };
    }
    return {
      ...shared, kind: 'registered', entryId: known.id,
      retentionClass: known.retentionClass, inactiveAt: known.inactiveAt,
      retentionAnchor: known.inactiveObservation ?? known.inactiveAt,
      protectedEntry: known.pinned || known.inactiveAt === null || known.launches.some(launch => !launch.settled),
    };
  }

  async observe(scope: ManagedTempScope, target: RelativeTarget): Promise<EligibilityObservation> {
    try {
      await this.#verifyScope(scope);
      const key = keyOf(scope);
      const directory = await this.#scopeStorage(key, false);
      return await this.#withGuard(directory, async guard => this.#observeTarget(await this.#loadScope(directory, key, guard), target));
    } catch (error) {
      return { kind: 'uncertain', reason: error instanceof Error ? error.message : String(error) };
    }
  }

  async compareAndClaim(observation: RegisteredObservation | ProvenAbsentObservation): Promise<ClaimResult> {
    try {
      await this.#verifyScope(observation.scope);
      const key = keyOf(observation.scope);
      const directory = await this.#scopeStorage(key, false);
      return await this.#withGuard<ClaimResult>(directory, async guard => {
        const registry = await this.#loadScope(directory, key, guard);
        if (registry.revision !== observation.revision) return { kind: 'stale', reason: 'Managed registry revision changed' };
        const current = await this.#observeTarget(registry, observation.target);
        if (current.kind === 'uncertain') return { kind: 'blocked', reason: current.reason };
        if (!isDeepStrictEqual(current, observation)) return { kind: 'stale', reason: 'Managed cleanup observation changed' };
        if ((current.kind === 'registered' && current.protectedEntry)
          || registry.claims.some(claim => overlaps(claim.target, current.target))) {
          return { kind: 'protected', reason: 'Managed entry or overlapping claim is protected' };
        }
        if (registry.version === 5 && (registry.claims.length > 0
          || (await readManagedApfsScope(registry.scope.root, this.authority.stateDirectory)).sealed)) {
          return { kind: 'protected', reason: 'Managed APFS scope retains another cleanup claim or seal' };
        }
        const id = randomUUID();
        const claim = { id, claimant: currentManagedTempOwner(), target: current.target, identity: current.identity };
        const { claimId, quarantineTarget } = cleanupClaim(registry, claim);
        if (await this.#targetIdentity(registry, quarantineTarget) !== undefined) {
          return { kind: 'blocked', reason: 'Managed cleanup quarantine is already occupied' };
        }
        registry.claims.push(claim);
        this.options.beforeClaimCommit?.();
        await commitRegistry(directory, registry, guard);
        return { kind: 'granted', claimId, quarantineTarget };
      });
    } catch (error) {
      const reason = (error as NodeJS.ErrnoException)?.code === 'ENOSPC' ? 'Managed temp authority cannot persist claim: ENOSPC'
        : error instanceof Error ? error.message : String(error);
      return { kind: 'blocked', reason };
    }
  }

  /** Discover durable fences without relying on an earlier worker's response. */
  async listCleanupClaims(scope: ManagedTempScope): Promise<readonly ManagedTempCleanupClaim[]> {
    await this.#verifyScope(scope);
    const key = keyOf(scope);
    const directory = await this.#scopeStorage(key, false);
    return this.#withGuard(directory, async guard => {
      const registry = await this.#loadScope(directory, key, guard);
      return registry.claims.map(claim => cleanupClaim(registry, claim));
    });
  }

  /** Confirm both final paths and require a qualified receipt for removal. */
  async settleClaim(claimId: string, result: RemovalOutcome): Promise<void> {
    this.#verifyRemovalOutcome(result);
    await this.#completeCleanupClaim(claimId, async () => result);
  }

  /** Run the native actor while the exact claim still owns its scope transaction. */
  async applyCleanupClaim(
    expected: ManagedTempCleanupClaim, apply: () => Promise<RemovalOutcome>,
  ): Promise<void> {
    await this.#completeCleanupClaim(expected.claimId, async current => {
      if (!isDeepStrictEqual(current, expected)) throw new TempOwnershipError('Managed cleanup claim changed before native handoff');
      return apply();
    });
  }

  /** Only a verified registry under its scope guard can prove that the claim is absent. */
  async withVacatedCleanupClaim(
    expected: ManagedTempCleanupClaim, ext4Uuid: string | undefined, settledRevision: number | undefined,
    retire: (revision: number) => Promise<void>,
    apfs?: z.infer<typeof managedApfsBindingSchema>,
  ): Promise<boolean> {
    const key = keyOf(expected.scope);
    const token = leaseToken.exec(expected.claimId);
    if (token?.[1] !== key || !token[2] || !uuid.test(token[2]) || expected.quarantineTarget !== quarantinePrefix + token[2]
      || expected.claimant === null || expected.identity === null) return false;
    await this.#verifyScope(expected.scope);
    const directory = await this.#scopeStorage(key, false);
    return this.#withGuard(directory, async guard => {
      const registry = await this.#loadScope(directory, key, guard);
      // For an admitted ext4 scope the UUID reverified by #loadScope survives Linux device renumbering.
      const sameVolume = registry.version === 5 ? ext4Uuid === undefined && isDeepStrictEqual(registry.apfs, apfs)
        : apfs === undefined && (registry.version === 4 ? registry.ext4Uuid === ext4Uuid
          : ext4Uuid === undefined && registry.rootDevice === expected.rootIdentity.device);
      if (!sameVolume || !isDeepStrictEqual(registry.scope, expected.scope) || registry.rootInode !== expected.rootIdentity.inode
        || registry.claims.some(claim => claim.id === token[2])) return false;
      if (settledRevision === undefined) {
        // A legacy receipt also needs positive proof of the original and quarantine paths' absence.
        if (registry.entries.some(entry => overlaps(entry.id, expected.target))
          || registry.claims.some(claim => overlaps(claim.target, expected.target))
          || await this.#targetIdentity(registry, expected.target) !== undefined
          || await this.#targetIdentity(registry, expected.quarantineTarget) !== undefined) return false;
      } else if (registry.revision < settledRevision) return false;
      guard.assertOwned();
      // A previous settlement may have renamed its registry just before a failed directory sync.
      await syncDirectory(directory);
      guard.assertOwned();
      await retire(registry.revision);
      return true;
    });
  }

  #verifyRemovalOutcome(result: RemovalOutcome): void {
    if (result !== 'unchanged' && result !== 'unresolved'
      && (result?.kind !== 'removed' || typeof result.receipt !== 'string' || result.receipt.length === 0)) {
      throw new TempOwnershipError('Unknown managed cleanup outcome');
    }
  }

  async #completeCleanupClaim(
    claimId: string, outcome: (claim: ManagedTempCleanupClaim) => Promise<RemovalOutcome>,
  ): Promise<void> {
    const token = leaseToken.exec(claimId);
    const key = token?.[1], id = token?.[2];
    if (key === undefined || id === undefined || !uuid.test(id)) throw new TempOwnershipError('Invalid managed cleanup claim');
    const directory = await this.#scopeStorage(key, false);
    await this.#withGuard(directory, async guard => {
      const registry = await this.#loadScope(directory, key, guard);
      const claim = registry.claims.find(item => item.id === id);
      if (claim === undefined || claim.claimant === null || claim.identity === null) {
        throw new TempOwnershipError('Managed cleanup claim lacks verified ownership');
      }
      const alive = observeManagedTempOwner(claim.claimant);
      if (!isDeepStrictEqual(claim.claimant, currentManagedTempOwner()) && alive !== 'absent' && alive !== 'replaced') {
        throw new TempOwnershipError('Managed cleanup claimant state is live or uncertain');
      }
      const recovery = cleanupClaim(registry, claim);
      const result = await outcome(recovery);
      this.#verifyRemovalOutcome(result);
      if (result === 'unresolved') return;
      const removed = result !== 'unchanged';
      if (removed && await this.options.verifyRemovalReceipt?.(recovery, result.receipt) !== true) {
        throw new TempOwnershipError('Managed cleanup has no verified removal receipt for this claim');
      }
      const current = await this.#targetIdentity(registry, claim.target);
      const quarantine = await this.#targetIdentity(registry, recovery.quarantineTarget);
      if (quarantine !== undefined || (removed ? current !== undefined : !isDeepStrictEqual(current, claim.identity))) {
        throw new TempOwnershipError('Managed cleanup result does not match the verified target');
      }
      await this.options.prepareCleanupRetirement?.(recovery, registry.revision + 1, result,
        registry.version === 4 ? registry.ext4Uuid : undefined, registry.version === 5 ? registry.apfs : undefined);
      if (removed) registry.entries = registry.entries.filter(entry => entry.id !== claim.target);
      registry.claims = registry.claims.filter(item => item.id !== id);
      await commitRegistry(directory, registry, guard);
    });
  }

  async reserveLaunch(leaseId: string, owner: TempOwner): Promise<LaunchReservation> {
    return this.#updateLease(leaseId, owner, async (entry, _registry, directory) => {
      if (entry.state !== 'active') throw new TempOwnershipError('Managed temp launch requires an active lease');
      const token = randomUUID();
      const receiptDirectory = join(directory, `launch-${token}`);
      await mkdir(receiptDirectory, { mode: 0o700 });
      entry.launches.push({ id: token, protocol: 2, monitor: null, arm: null, settled: false });
      return { token, reservationId: `${leaseId}.${token}`, receiptDirectory };
    });
  }

  async openLaunch(reservationId: string, owner: TempOwner): Promise<OpenManagedTempLaunch> {
    const [key, id, nonce] = parseLaunchToken(reservationId);
    return this.#updateLease(`${key}.${id}`, owner, async (entry, registry, directory) => {
      const launch = entry.launches.find(candidate => candidate.id === nonce);
      if (entry.state !== 'active' || launch?.protocol !== 2 || launch.settled || launch.monitor !== null) {
        throw new TempOwnershipError('Managed temp reservation is unavailable for launch');
      }
      const receiptDirectory = join(directory, `launch-${nonce}`);
      await privateDirectory(receiptDirectory, false);
      const entryPath = join(registry.scope.root, id);
      const payload = await privateDirectory(entryPath, false);
      if (String(payload.dev) !== registry.rootDevice) throw new TempOwnershipError('Managed temp launch payload crossed a filesystem boundary');
      return { reservation: { reservationId, token: nonce, receiptDirectory }, scope: registry.scope, entryPath };
    });
  }

  async bindBorrower(reservationId: string, proof: BorrowerProof): Promise<void> {
    const [key, id, nonce] = parseLaunchToken(reservationId);
    await this.#updateLease(`${key}.${id}`, proof.owner, async (entry, _registry, directory) => {
      const launch = entry.launches.find(candidate => candidate.id === nonce);
      if (entry.state !== 'active' || launch?.protocol !== 2 || launch.settled || launch.arm !== null) {
        throw new TempOwnershipError('Managed temp launch cannot be bound');
      }
      const monitor = proof.monitor;
      if (!ownerSchema.safeParse(monitor).success || readSameUserBirth(monitor.pid) !== monitor.identity) {
        throw new TempOwnershipError('Cannot verify the supervised managed temp launch');
      }
      const command = readFileSync(`/proc/${monitor.pid}/cmdline`, 'utf8').split('\0');
      if (command[1] !== MANAGED_TEMP_LAUNCH_MODE || command[2] !== join(directory, `launch-${nonce}`)
        || command[3] !== nonce || command[4] !== String(proof.owner.pid)
        || await realpath(`/proc/${monitor.pid}/exe`) !== await realpath(this.launchSupervisor)
        || linuxParent(monitor.pid) !== proof.owner.pid
        || readSameUserBirth(monitor.pid) !== monitor.identity) {
        throw new TempOwnershipError('Cannot verify the supervised managed temp launch');
      }
      if (launch.monitor !== null && !isDeepStrictEqual(launch.monitor, monitor)) {
        throw new TempOwnershipError('Managed temp launch is already bound to another borrower');
      }
      launch.monitor = { ...monitor };
    });
  }

  /** Issue an exec grant only after the same monitor was durably bound. */
  async armBorrower(reservationId: string, proof: BorrowerProof): Promise<string> {
    const [key, id, nonce] = parseLaunchToken(reservationId);
    const { arm, receiptDirectory } = await this.#updateLease(`${key}.${id}`, proof.owner, async (entry, _registry, directory) => {
      const launch = entry.launches.find(candidate => candidate.id === nonce);
      if (entry.state !== 'active' || launch?.protocol !== 2 || launch.settled || launch.arm !== null
        || !isDeepStrictEqual(launch.monitor, proof.monitor)
        || readSameUserBirth(proof.monitor.pid) !== proof.monitor.identity) {
        throw new TempOwnershipError('Managed temp launch has no eligible bound monitor to arm');
      }
      const receiptDirectory = join(directory, `launch-${nonce}`);
      await privateDirectory(receiptDirectory, false);
      launch.arm = randomUUID();
      return { arm: launch.arm, receiptDirectory };
    });
    // Native exec checks this exact marker through the open receipt directory.
    // Publish it only after the guarded registry mutation is durable.
    const file = await open(join(receiptDirectory, 'armed'), 'wx', 0o600);
    try {
      await file.writeFile(`ARM ${nonce} ${arm} ${proof.monitor.pid} ${proof.monitor.identity}\n`);
      await file.sync();
    } finally {
      await file.close();
    }
    await syncDirectory(receiptDirectory);
    return arm;
  }

  async #launchQuiescence(directory: string, entry: EntryRecord, launch: LaunchRecord): Promise<'never-started' | 'drained'> {
    if (launch.protocol === 2 && launch.arm === null) {
      const liveness = observeManagedTempOwner(entry.owner, this.#readOwner);
      if (liveness === 'absent' || liveness === 'replaced') {
        // This gate version cannot start a command without a published arm.
        return 'never-started';
      }
      throw new TempOwnershipError('Unarmed managed temp launch owner is live or uncertain');
    }
    if (launch.monitor === null) throw new TempOwnershipError('Managed temp launch has no verified borrower');
    const receiptDirectory = join(directory, `launch-${launch.id}`);
    await privateDirectory(receiptDirectory, false);
    const path = join(receiptDirectory, 'closed');
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
      .catch((cause: unknown) => { throw new TempOwnershipError('Managed temp launch has no drain proof', { cause }); });
    try {
      const info = await file.stat();
      const expected = `CLOSED ${launch.id} ${launch.monitor.pid} ${launch.monitor.identity}\n`;
      if (!info.isFile() || info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0 || info.nlink !== 1
        || info.size !== Buffer.byteLength(expected) || await file.readFile('utf8') !== expected) {
        throw new TempOwnershipError('Managed temp launch drain proof differs from the bound borrower');
      }
    } finally { await file.close(); }
    return 'drained';
  }

  async #recoverLaunches(directory: string, registry: Registry): Promise<ManagedTempLaunchRecovery[]> {
    const results: ManagedTempLaunchRecovery[] = [];
    const key = keyOf(registry.scope);
    for (const entry of registry.entries) {
      for (const launch of entry.launches) {
        if (launch.settled) continue;
        const reservationId = `${key}.${entry.id}.${launch.id}`;
        try {
          const kind = await this.#launchQuiescence(directory, entry, launch);
          launch.settled = true;
          results.push({ reservationId, kind });
        } catch (error) {
          results.push({ reservationId, kind: 'protected', reason: error instanceof Error ? error.message : String(error) });
        }
      }
    }
    return results;
  }

  /** Discover and reconcile outstanding launches without a surviving caller ID. */
  async reconcileLaunches(scope: ManagedTempScope): Promise<readonly ManagedTempLaunchRecovery[]> {
    await this.#verifyScope(scope);
    const key = keyOf(scope);
    const directory = await this.#scopeStorage(key, false);
    return this.#withGuard(directory, async guard => {
      const registry = await this.#loadScope(directory, key, guard);
      const results = await this.#recoverLaunches(directory, registry);
      if (results.some(result => result.kind !== 'protected')) await commitRegistry(directory, registry, guard);
      return results;
    });
  }

  /** Reconcile one reservation when its ID is already available. */
  async confirmQuiescence(reservationId: string, owner?: TempOwner): Promise<void> {
    const [key, id, nonce] = parseLaunchToken(reservationId);
    const directory = await this.#scopeStorage(key, false);
    await this.#withGuard(directory, async guard => {
      const registry = await this.#loadScope(directory, key, guard);
      const entry = registry.entries.find(entry => entry.id === id);
      const launch = entry?.launches.find(candidate => candidate.id === nonce);
      if (entry === undefined || launch === undefined) throw new TempOwnershipError('Managed temp launch is unknown');
      if (owner !== undefined) {
        this.#verifyOwner(owner);
        if (!isDeepStrictEqual(entry.owner, owner)) throw new TempOwnershipError('Managed temp lease owner does not match');
      }
      if (launch.settled) return;
      await this.#launchQuiescence(directory, entry, launch);
      launch.settled = true;
      await commitRegistry(directory, registry, guard);
    });
  }

  /** Mark only conclusively ended owners inactive. An incomplete allocation always remains fenced. */
  async observeInactivity(scope: ManagedTempScope): Promise<void> {
    await this.#verifyScope(scope);
    const key = keyOf(scope);
    const directory = await this.#scopeStorage(key, false);
    await this.#withGuard(directory, async guard => {
      const registry = await this.#loadScope(directory, key, guard);
      const recovered = await this.#recoverLaunches(directory, registry);
      let changed = recovered.some(result => result.kind !== 'protected');
      const now = anchorSchema.parse(this.#clock());
      for (const entry of registry.entries) {
        if (entry.inactiveAt !== null) {
          if (entry.inactiveAt.boot !== now.boot && entry.inactiveObservation?.boot !== now.boot) {
            entry.inactiveObservation = now;
            changed = true;
          }
          continue;
        }
        if (entry.state !== 'active' || entry.launches.some(launch => !launch.settled)) continue;
        const liveness = observeManagedTempOwner(entry.owner, this.#readOwner);
        if (liveness !== 'absent' && liveness !== 'replaced') continue;
        entry.inactiveAt = anchorSchema.parse(this.#clock());
        entry.state = 'orphaned';
        changed = true;
      }
      if (changed) await commitRegistry(directory, registry, guard);
    });
  }
}

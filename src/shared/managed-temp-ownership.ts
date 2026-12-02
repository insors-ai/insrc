import { randomUUID } from 'node:crypto';
import { constants, lstatSync, readFileSync } from 'node:fs';
import { lstat, mkdir, open, readdir, realpath, rename, unlink } from 'node:fs/promises';
import { uptime } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { readProcessIdentity } from './daemon-process.js';
import type { ProcessIdentity } from './daemon-process.js';
import { acquireRunFileGuard, runFileGuardConflict } from './daemon-run-files.js';
import type { RunFileGuard } from './daemon-run-files.js';
import type { ManagedTempAuthority, ManagedTempScope } from './managed-temp-authority.js';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const projectKey = /^[a-f0-9]{64}$/;
const daemonKey = /^daemon-[a-f0-9-]{36}$/;
const leaseToken = /^([a-f0-9]{64}|daemon-[a-f0-9-]{36})\.([a-f0-9-]{36})$/;
const launchToken = /^([a-f0-9]{64}|daemon-[a-f0-9-]{36})\.([a-f0-9-]{36})\.([a-f0-9-]{36})$/;
const limit = 8 * 1024 * 1024;
const scopeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('project'), canonicalPath: z.string(), projectKey: z.string().regex(projectKey), root: z.string() }).strict(),
  z.object({ kind: z.literal('daemon'), installationId: z.string().regex(uuid), scopeKey: z.string().regex(daemonKey), root: z.string() }).strict(),
]);
const ownerSchema = z.object({ pid: z.number().int().positive().safe(), identity: z.string().min(1).max(256) }).strict();
const anchorSchema = z.object({ wallMs: z.number().int().nonnegative().safe(), uptimeMs: z.number().int().nonnegative().safe(), boot: z.string().regex(uuid) }).strict();
const retentionClass = z.enum(['scratch', 'cache', 'evidence']);
const reservationSchema = z.object({
  id: z.string().regex(uuid),
  monitor: ownerSchema.nullable(),
  settled: z.boolean(),
}).strict();
const claimTargetSchema = z.string().refine(path =>
  !path.includes('\\') && !path.includes('\0') && path.split('/').every(part => part !== '' && part !== '.' && part !== '..'));
const claimFenceSchema = z.object({ id: z.string().regex(uuid), target: claimTargetSchema }).strict();
const evidenceHoldSchema = z.object({ holder: ownerSchema, retirementToken: z.string().regex(uuid) }).strict();
const entrySchema = z.object({
  id: z.string().regex(uuid),
  owner: ownerSchema,
  retentionClass,
  expiresAt: z.number().int().nonnegative().safe(),
  state: z.enum(['allocating', 'active', 'released', 'orphaned']),
  inactiveAt: anchorSchema.nullable(),
  pinned: z.boolean(),
  pinGeneration: z.number().int().nonnegative().safe().default(0),
  evidenceHold: evidenceHoldSchema.nullable().default(null),
  launches: z.array(reservationSchema).default([]),
}).strict();
const registrySchema = z.object({
  version: z.literal(1),
  revision: z.number().int().positive().safe(),
  scope: scopeSchema,
  rootDevice: z.string().regex(/^\d+$/),
  rootInode: z.string().regex(/^\d+$/),
  entries: z.array(entrySchema),
  claims: z.array(claimFenceSchema).default([]),
}).strict();

export type TempClass = z.infer<typeof retentionClass>;
export type TempOwner = z.infer<typeof ownerSchema>;
export type TempInactivityAnchor = z.infer<typeof anchorSchema>;
type EntryRecord = z.infer<typeof entrySchema>;
type Registry = z.infer<typeof registrySchema>;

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

export interface TempEvidenceHold {
  readonly generation: number;
  readonly retirementToken: string;
}

export type TempEvidenceDisposition = 'published' | 'no-longer-required';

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
}

function keyOf(scope: ManagedTempScope): string {
  return scope.kind === 'project' ? scope.projectKey : scope.scopeKey;
}

function overlaps(first: string, second: string): boolean {
  return first === second || first.startsWith(`${second}/`) || second.startsWith(`${first}/`);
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

function currentClock(): TempInactivityAnchor {
  return anchorSchema.parse({
    wallMs: Date.now(), uptimeMs: Math.floor(uptime() * 1000),
    boot: readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(),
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
    const result = registrySchema.parse(JSON.parse(bytes.subarray(0, bytesRead).toString('utf8')));
    if (new Set(result.entries.map(entry => entry.id)).size !== result.entries.length
      || new Set(result.claims.map(claim => claim.id)).size !== result.claims.length
      || result.entries.some(entry => (entry.state === 'released' || entry.state === 'orphaned') !== (entry.inactiveAt !== null)
        || (entry.pinned && (entry.retentionClass !== 'evidence' || entry.pinGeneration === 0 || entry.evidenceHold === null))
        || (!entry.pinned && entry.evidenceHold !== null)
        || new Set(entry.launches.map(launch => launch.id)).size !== entry.launches.length
        || entry.launches.some(launch => launch.settled && launch.monitor === null)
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

export class ManagedTempOwnership {
  readonly #readOwner: OwnerReader;
  readonly #clock: () => TempInactivityAnchor;
  readonly launchSupervisor: string;

  constructor(private readonly authority: ManagedTempAuthority, private readonly options: OwnershipOptions) {
    if (!Number.isSafeInteger(options.leaseMs) || options.leaseMs <= 0) {
      throw new TempOwnershipError('Managed temp lease duration must be a positive integer');
    }
    this.#readOwner = options.readOwner ?? readSameUserBirth;
    this.#clock = options.clock ?? currentClock;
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

  async #payloadRoot(scope: ManagedTempScope, create: boolean) {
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
    const root = await privateDirectory(scope.root, create);
    if (parent.dev !== base.dev || root.dev !== base.dev) throw new TempOwnershipError('Managed temp scope crosses a filesystem boundary');
    if (create) {
      await syncDirectory(this.authority.payloadBase);
      await syncDirectory(insrc);
      await syncDirectory(managed);
    }
    return { rootDevice: String(root.dev), rootInode: String(root.ino) };
  }

  async #loadScope(directory: string, key: string): Promise<Registry> {
    const registry = await readRegistry(directory);
    if (registry === undefined || keyOf(registry.scope) !== key) throw new TempOwnershipError('Managed temp registry scope is missing or inconsistent');
    await this.#verifyScope(registry.scope);
    const pin = await this.#payloadRoot(registry.scope, false);
    if (pin.rootDevice !== registry.rootDevice || pin.rootInode !== registry.rootInode) {
      throw new TempOwnershipError('Managed temp payload scope identity changed');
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
    await this.#verifyScope(scope);
    this.#verifyOwner(owner);
    if (!retentionClass.safeParse(category).success) throw new TempOwnershipError('Unknown managed temp retention class');
    const key = keyOf(scope);
    const directory = await this.#scopeStorage(key, true);
    return this.#withGuard(directory, async guard => {
      this.#verifyOwner(owner);
      const existing = await readRegistry(directory);
      const registry: Registry = existing === undefined
        ? { version: 1 as const, revision: 0, scope, ...await this.#payloadRoot(scope, true), entries: [], claims: [] }
        : await this.#loadScope(directory, key);
      if (!isDeepStrictEqual(scope, registry.scope)) throw new TempOwnershipError('Managed temp registry belongs to a different checkout');
      if (existing === undefined && (await readdir(scope.root)).length !== 0) {
        throw new TempOwnershipError('Managed temp scope has payload with no verified registry');
      }
      const entry: EntryRecord = {
        id: randomUUID(), owner: { ...owner }, retentionClass: category, expiresAt: this.#deadline(),
        state: 'allocating', inactiveAt: null, pinned: false, pinGeneration: 0, evidenceHold: null, launches: [],
      };
      registry.entries.push(entry);
      await commitRegistry(directory, registry, guard);
      this.options.atAllocationBoundary?.('reservation-durable');
      guard.assertOwned();
      await mkdir(join(scope.root, entry.id), { mode: 0o700 });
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
      const registry = await this.#loadScope(directory, key);
      const entry = registry.entries.find(item => item.id === id);
      if (entry === undefined || !isDeepStrictEqual(entry.owner, owner)) throw new TempOwnershipError('Managed temp lease owner does not match');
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
      const registry = await this.#loadScope(directory, key);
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

  /** Guarded registry decision used when acquiring cleanup claims. A fence alone
   * holds conflicting updates; it carries no filesystem removal authorization. */
  async reserveCleanupFence(scope: ManagedTempScope, target: string, expectedRevision: number): Promise<'recorded' | 'stale' | 'protected'> {
    await this.#verifyScope(scope);
    if (!claimTargetSchema.safeParse(target).success) throw new TempOwnershipError('Invalid managed cleanup target');
    const key = keyOf(scope);
    const directory = await this.#scopeStorage(key, false);
    return this.#withGuard(directory, async guard => {
      const registry = await this.#loadScope(directory, key);
      if (registry.revision !== expectedRevision) return 'stale';
      if (registry.claims.some(claim => overlaps(claim.target, target))
        || registry.entries.some(entry => overlaps(entry.id, target)
          && (entry.pinned || entry.state === 'active' || entry.state === 'allocating'))) {
        return 'protected';
      }
      registry.claims.push({ id: randomUUID(), target });
      await commitRegistry(directory, registry, guard);
      return 'recorded';
    });
  }

  async reserveLaunch(leaseId: string, owner: TempOwner): Promise<LaunchReservation> {
    return this.#updateLease(leaseId, owner, async (entry, _registry, directory) => {
      if (entry.state !== 'active') throw new TempOwnershipError('Managed temp launch requires an active lease');
      const token = randomUUID();
      const receiptDirectory = join(directory, `launch-${token}`);
      await mkdir(receiptDirectory, { mode: 0o700 });
      entry.launches.push({ id: token, monitor: null, settled: false });
      return { token, reservationId: `${leaseId}.${token}`, receiptDirectory };
    });
  }

  async bindBorrower(reservationId: string, proof: BorrowerProof): Promise<void> {
    const [key, id, nonce] = parseLaunchToken(reservationId);
    await this.#updateLease(`${key}.${id}`, proof.owner, async (entry, _registry, directory) => {
      const launch = entry.launches.find(candidate => candidate.id === nonce);
      if (entry.state !== 'active' || launch === undefined || launch.settled) {
        throw new TempOwnershipError('Managed temp launch cannot be bound');
      }
      const monitor = proof.monitor;
      if (!ownerSchema.safeParse(monitor).success || readSameUserBirth(monitor.pid) !== monitor.identity) {
        throw new TempOwnershipError('Cannot verify the supervised managed temp launch');
      }
      const command = readFileSync(`/proc/${monitor.pid}/cmdline`, 'utf8').split('\0');
      if (command[1] !== 'managed-temp' || command[2] !== join(directory, `launch-${nonce}`)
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

  /** Reconcile a native drain receipt, including after the launching owner has exited. */
  async confirmQuiescence(reservationId: string): Promise<void> {
    const [key, id, nonce] = parseLaunchToken(reservationId);
    const directory = await this.#scopeStorage(key, false);
    await this.#withGuard(directory, async guard => {
      const registry = await this.#loadScope(directory, key);
      const launch = registry.entries.find(entry => entry.id === id)?.launches.find(candidate => candidate.id === nonce);
      if (launch === undefined || launch.monitor === null) throw new TempOwnershipError('Managed temp launch has no verified borrower');
      if (launch.settled) return;
      const receiptDirectory = join(directory, `launch-${nonce}`);
      await privateDirectory(receiptDirectory, false);
      const path = join(receiptDirectory, 'closed');
      const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
        .catch((cause: unknown) => { throw new TempOwnershipError('Managed temp launch has no drain proof', { cause }); });
      try {
        const info = await file.stat();
        const expected = `CLOSED ${nonce} ${launch.monitor.pid} ${launch.monitor.identity}\n`;
        if (!info.isFile() || info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0 || info.nlink !== 1
          || info.size !== Buffer.byteLength(expected) || await file.readFile('utf8') !== expected) {
          throw new TempOwnershipError('Managed temp launch drain proof differs from the bound borrower');
        }
      } finally { await file.close(); }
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
      const registry = await this.#loadScope(directory, key);
      let changed = false;
      for (const entry of registry.entries) {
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

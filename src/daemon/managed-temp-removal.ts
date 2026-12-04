import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, promisify } from 'node:util';
import { z } from 'zod';
import type { ManagedTempAuthority, ManagedTempScope } from '../shared/managed-temp-authority.js';
import { managedExt4Uuid, readManagedExt4Root } from '../shared/managed-temp-ext4.js';
import { currentManagedTempOwner, ManagedTempOwnership, observeManagedTempOwner } from '../shared/managed-temp-ownership.js';
import type { ClaimResult, ManagedTempCleanupClaim, ProvenAbsentObservation, RegisteredObservation } from '../shared/managed-temp-ownership.js';
import type { TempSubtreeProof } from './managed-temp-stability.js';
import { sampleManagedTempVolume } from './managed-temp-policy.js';

const execute = promisify(execFile);
const idPattern = /^(?:[a-f0-9]{64}|daemon-[a-f0-9-]{36})\.[a-f0-9-]{36}$/;
const limit = 8 * 1024 * 1024;
const digest = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const hex = z.string().regex(/^[a-f0-9]{64}$/);
// Historical removal/recovery integration fixtures use a separate build of the
// native actor. A release actor cannot advertise this protocol.
const legacyFixturePaths = new Set([
  'insrc-managed-temp-removal-fixture-v1 Linux x86_64 7.0.0-44-generic ext4\n',
  'insrc-managed-temp-removal-fixture-v1 Linux x86_64 7.0.0-44-generic tmpfs\n',
]);
const mutationDisabled = 'Managed temp native removal is disabled without a qualified namespace and writer boundary';
const manifestSchema = z.object({
  version: z.literal(1),
  claim: z.unknown(),
  mount: z.string().regex(/^[1-9][0-9]*$/),
  fingerprint: hex,
  manifestHash: hex,
  ext4Uuid: z.string().regex(managedExt4Uuid).optional(),
}).strict();

type Candidate = RegisteredObservation | ProvenAbsentObservation;

export type TempRemovalResult =
  | { readonly kind: 'removed'; readonly claimId: string }
  | { readonly kind: 'unchanged'; readonly claimId: string }
  | { readonly kind: 'unresolved'; readonly claimId: string; readonly reason: string }
  | Exclude<ClaimResult, { kind: 'granted' }>;

export interface TempRemovalOptions {
  readonly binary?: string;
  readonly bindNativeToDaemon?: boolean;
  /** Allows the separately compiled actor inside an isolated test fixture. */
  readonly legacyFixture?: boolean;
}

function claimPaths(directory: string, id: string) {
  if (!idPattern.test(id)) throw new Error('Invalid managed temp removal claim identifier');
  const root = join(directory, `sweep-removal-${id}`);
  return { directory, journal: `${root}.json`, manifest: `${root}.manifest`, receipt: `${root}.receipt` };
}

async function readPrivate(path: string): Promise<Buffer | undefined> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    .catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return undefined; throw error; });
  if (file === undefined) return undefined;
  try {
    const info = await file.stat();
    if (!info.isFile() || info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0 || info.nlink !== 1 || info.size > limit) {
      throw new Error('Managed temp removal record is not a bounded private file');
    }
    const bytes = Buffer.alloc(info.size + 1);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== info.size) throw new Error('Managed temp removal record changed while reading');
    return bytes.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

async function writeRecord(path: string, contents: string, directory: string): Promise<void> {
  if (Buffer.byteLength(contents) > limit) throw new Error('Managed temp removal record exceeds its limit');
  const file = await open(path, 'wx', 0o600);
  try { await file.writeFile(contents); await file.sync(); } finally { await file.close(); }
  const parent = await open(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try { await parent.sync(); } finally { await parent.close(); }
}

function renderManifest(proof: TempSubtreeProof): string {
  return proof.entries.map(row => [
    row.device, row.inode, row.changeNs, row.modifiedNs, row.size, row.mode, row.links,
    row.path === '' ? '-' : Buffer.from(row.path).toString('hex'),
  ].join(' ')).join('\n') + '\n';
}

async function readJournal(claim: ManagedTempCleanupClaim, paths: ReturnType<typeof claimPaths>) {
  const bytes = await readPrivate(paths.journal);
  if (bytes === undefined) return undefined;
  const journal = manifestSchema.parse(JSON.parse(bytes.toString('utf8')));
  if (!isDeepStrictEqual(journal.claim, claim)) throw new Error('Managed temp removal journal belongs to a different claim');
  return { journal, hash: digest(bytes) };
}

export class ManagedTempRemoval {
  readonly storage: ManagedTempOwnership;
  readonly #binary: string;
  readonly #directory: string;
  readonly #bindNativeToDaemon: boolean;
  readonly #legacyFixture: boolean;

  constructor(authority: ManagedTempAuthority, options: TempRemovalOptions = {}) {
    this.#directory = authority.stateDirectory;
    this.#binary = options.binary ?? fileURLToPath(new URL('../../out/bin/insrc-managed-temp-removal', import.meta.url));
    this.#bindNativeToDaemon = options.bindNativeToDaemon ?? false;
    this.#legacyFixture = options.binary !== undefined && options.legacyFixture === true;
    this.storage = new ManagedTempOwnership(authority, {
      leaseMs: 60_000,
      verifyRemovalReceipt: async (claim, hash) => {
        const paths = claimPaths(this.#directory, claim.claimId);
        const record = await readJournal(claim, paths);
        const receipt = await readPrivate(paths.receipt);
        return record?.hash === hash && receipt?.equals(Buffer.from(`REMOVED ${hash}\n`, 'ascii')) === true;
      },
    });
  }

  async available(scope: ManagedTempScope, identity: Candidate['rootIdentity'], mount: string): Promise<boolean> {
    if (process.platform !== 'linux') return false;
    try {
      if (!this.#legacyFixture) {
        const ext4 = await readManagedExt4Root(scope.root, this.#directory);
        return ext4.device === identity.device && ext4.inode === identity.inode && ext4.mount === mount;
      }
      const { stdout } = await execute(this.#binary, ['probe', scope.root, identity.device, identity.inode, mount],
        { env: {}, timeout: 1000, maxBuffer: 1024 });
      return legacyFixturePaths.has(stdout);
    } catch {
      return false;
    }
  }

  async priorActorDrained(): Promise<boolean> {
    if (process.platform !== 'linux') return false;
    try {
      await execute(this.#binary, ['drain', this.#directory], { env: {}, timeout: 1000, maxBuffer: 1024 });
      return true;
    } catch {
      return false;
    }
  }

  async #apply(claim: ManagedTempCleanupClaim, paths: ReturnType<typeof claimPaths>): Promise<TempRemovalResult> {
    let kind: 'unchanged' | 'removed' = 'unchanged';
    await this.storage.applyCleanupClaim(claim, async () => {
      const record = await readJournal(claim, paths);
      if (record === undefined) return 'unchanged';
      const ext4 = this.#legacyFixture ? undefined : await readManagedExt4Root(claim.scope.root, this.#directory);
      if (ext4 !== undefined && (record.journal.ext4Uuid !== ext4.uuid
        || claim.rootIdentity.device !== ext4.device || claim.rootIdentity.inode !== ext4.inode)) {
        throw new Error('Managed temp removal journal cannot verify its brokered ext4 volume');
      }
      const receipt = await readPrivate(paths.receipt);
      if (receipt === undefined) {
        const manifest = await readPrivate(paths.manifest);
        if (manifest === undefined || digest(manifest) !== record.journal.manifestHash) {
          throw new Error('Managed temp removal manifest cannot be verified');
        }
        const command = ext4 === undefined ? [
          'remove', claim.scope.root, claim.rootIdentity.device, claim.rootIdentity.inode, record.journal.mount,
          claim.target, claim.quarantineTarget, paths.manifest, paths.receipt, record.hash,
        ] : [
          'remove-ext4', claim.scope.root, ext4.uuid, ext4.device, ext4.inode, ext4.mount,
          claim.target, claim.quarantineTarget, record.hash,
        ];
        try {
          await execute(this.#binary, command, {
            env: this.#bindNativeToDaemon || ext4 !== undefined ? { INSRC_MANAGED_TEMP_PARENT: String(process.pid) } : {},
            timeout: 30_000, maxBuffer: 4096,
          });
        } catch (error) {
          if (ext4 === undefined) throw error;
          const status = (error as { code?: number | string }).code;
          if (status === 8) throw new Error('Managed temp ext4 writer is busy', { cause: error });
          if (status === 7) throw new Error(mutationDisabled, { cause: error });
          throw error;
        }
      }
      kind = 'removed';
      return { kind, receipt: record.hash };
    });
    return { kind, claimId: claim.claimId };
  }

  async remove(observation: Candidate, proof: TempSubtreeProof): Promise<TempRemovalResult> {
    const key = observation.scope.kind === 'project' ? observation.scope.projectKey : observation.scope.scopeKey;
    if (proof.scopeKey !== key || proof.target !== observation.target || !isDeepStrictEqual(proof.identity, observation.identity)
      || !isDeepStrictEqual(proof.rootIdentity, observation.rootIdentity) || proof.entries.length === 0) {
      return { kind: 'stale', reason: 'Managed temp removal proof differs from authority observation' };
    }
    if (!await this.available(observation.scope, observation.rootIdentity, proof.mount)) {
      return { kind: 'blocked', reason: mutationDisabled };
    }
    const ext4 = this.#legacyFixture ? undefined : await readManagedExt4Root(observation.scope.root, this.#directory).catch(() => undefined);
    if (!this.#legacyFixture && ext4 === undefined) return { kind: 'blocked', reason: mutationDisabled };
    const grant = await this.storage.compareAndClaim(observation);
    if (grant.kind !== 'granted') return grant;
    try {
      const claim = (await this.storage.listCleanupClaims(observation.scope)).find(row => row.claimId === grant.claimId);
      if (claim === undefined || claim.quarantineTarget !== grant.quarantineTarget) throw new Error('Durable managed temp removal claim is missing');
      const paths = claimPaths(this.#directory, claim.claimId);
      const manifest = renderManifest(proof);
      await writeRecord(paths.manifest, manifest, paths.directory);
      const record = manifestSchema.parse({
        version: 1, claim, mount: proof.mount, fingerprint: proof.fingerprint, manifestHash: digest(manifest),
        ...(ext4 === undefined ? {} : { ext4Uuid: ext4.uuid }),
      });
      await writeRecord(paths.journal, JSON.stringify(record), paths.directory);
      return await this.#apply(claim, paths);
    } catch (error) {
      return { kind: 'unresolved', claimId: grant.claimId, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  async recover(claim: ManagedTempCleanupClaim, priorNativeDrained: boolean): Promise<TempRemovalResult> {
    if (process.platform !== 'linux') return { kind: 'blocked', reason: 'Managed temp native removal is disabled on this OS' };
    const claimant = claim.claimant;
    if (!priorNativeDrained || claimant === null) {
      return { kind: 'unresolved', claimId: claim.claimId, reason: 'Prior managed temp removal actor is not proven drained' };
    }
    const alive = observeManagedTempOwner(claimant);
    if (!isDeepStrictEqual(claimant, currentManagedTempOwner()) && alive !== 'absent' && alive !== 'replaced') {
      return { kind: 'unresolved', claimId: claim.claimId, reason: 'Prior managed temp claimant is live or uncertain' };
    }
    try {
      const { mount } = await sampleManagedTempVolume(claim.scope, claim.rootIdentity);
      if (!await this.available(claim.scope, claim.rootIdentity, mount)) {
        return { kind: 'blocked', reason: mutationDisabled };
      }
      return await this.#apply(claim, claimPaths(this.#directory, claim.claimId));
    } catch (error) {
      return { kind: 'unresolved', claimId: claim.claimId, reason: error instanceof Error ? error.message : String(error) };
    }
  }
}

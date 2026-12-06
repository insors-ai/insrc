import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, promisify } from 'node:util';
import type { ManagedTempAuthority, ManagedTempScope } from '../shared/managed-temp-authority.js';
import { readManagedExt4Root } from '../shared/managed-temp-ext4.js';
import { readManagedApfsScope } from '../shared/managed-temp-apfs.js';
import { currentManagedTempOwner, ManagedTempOwnership, observeManagedTempOwner } from '../shared/managed-temp-ownership.js';
import type { ClaimResult, ManagedTempCleanupClaim, ProvenAbsentObservation, RegisteredObservation } from '../shared/managed-temp-ownership.js';
import type { TempSubtreeProof } from './managed-temp-stability.js';
import { sampleManagedTempVolume } from './managed-temp-policy.js';
import { apfsBatchSchema, apfsManifestSchema, batchSchema, claimPaths, manifestSchema, readJournal, readPrivate, recoveryDigest as digest, writeRecord }
  from './managed-temp-recovery-records.js';
import { prepareManagedTempRetirement, reconcileManagedTempRetirement } from './managed-temp-retirement.js';
import type { ManagedTempRetirementReport, RetirementBoundary } from './managed-temp-retirement.js';

const execute = promisify(execFile);
// Historical removal/recovery integration fixtures use a separate build of the
// native actor. A release actor cannot advertise this protocol.
const legacyFixturePaths = new Set([
  'insrc-managed-temp-removal-fixture-v1 Linux x86_64 7.0.0-44-generic ext4\n',
  'insrc-managed-temp-removal-fixture-v1 Linux x86_64 7.0.0-44-generic tmpfs\n',
]);
const mutationDisabled = 'Managed temp native removal is disabled without a qualified namespace and writer boundary';
type Candidate = RegisteredObservation | ProvenAbsentObservation;

export type TempRemovalResult =
  | { readonly kind: 'removed'; readonly claimId: string }
  | { readonly kind: 'unchanged'; readonly claimId: string }
  | { readonly kind: 'pending'; readonly claimId: string; readonly reason: string }
  | { readonly kind: 'unresolved'; readonly claimId: string; readonly reason: string; readonly batch?: true }
  | Exclude<ClaimResult, { kind: 'granted' }>;

export interface TempRemovalOptions {
  readonly binary?: string;
  readonly bindNativeToDaemon?: boolean;
  /** Allows the separately compiled actor inside an isolated test fixture. */
  readonly legacyFixture?: boolean;
  /** Separately compiled APFS actor on an explicitly selected disposable guest. */
  readonly apfsFixture?: boolean;
  readonly retirementBoundary?: RetirementBoundary;
}

function renderManifest(proof: TempSubtreeProof): string {
  return proof.entries.map(row => [
    row.device, row.inode, row.changeNs, row.modifiedNs, row.size, row.mode, row.links,
    row.path === '' ? '-' : Buffer.from(row.path).toString('hex'),
  ].join(' ')).join('\n') + '\n';
}

export class ManagedTempRemoval {
  readonly storage: ManagedTempOwnership;
  get discoveryBinary(): string { return this.#binary; }
  readonly #binary: string;
  readonly #directory: string;
  readonly #bindNativeToDaemon: boolean;
  readonly #legacyFixture: boolean;
  readonly #apfsFixture: boolean;

  constructor(private readonly authority: ManagedTempAuthority, private readonly options: TempRemovalOptions = {}) {
    this.#directory = authority.stateDirectory;
    this.#binary = options.binary ?? fileURLToPath(new URL('../../out/bin/insrc-managed-temp-removal', import.meta.url));
    this.#bindNativeToDaemon = options.bindNativeToDaemon ?? false;
    this.#legacyFixture = options.binary !== undefined && options.legacyFixture === true;
    this.#apfsFixture = process.platform === 'darwin' && options.binary !== undefined && options.apfsFixture === true;
    this.storage = new ManagedTempOwnership(authority, {
      leaseMs: 60_000,
      verifyRemovalReceipt: async (claim, hash) => {
        const paths = claimPaths(this.#directory, claim.claimId);
        const record = await readJournal(claim, paths);
        const receipt = await readPrivate(paths.receipt);
        return record?.hash === hash && receipt?.equals(Buffer.from(`REMOVED ${hash}\n`, 'ascii')) === true;
      },
      prepareCleanupRetirement: (claim, revision, result, ext4Uuid, apfs) =>
        prepareManagedTempRetirement(this.#directory, claim, revision, result, ext4Uuid, options.retirementBoundary, apfs),
    });
  }

  retireSettled(): Promise<ManagedTempRetirementReport> {
    return reconcileManagedTempRetirement(this.authority, this.storage, this.#binary, this.options.retirementBoundary);
  }

  async available(scope: ManagedTempScope, identity: Candidate['rootIdentity'], mount: string): Promise<boolean> {
    if (process.platform === 'darwin') {
      // The APFS deployment record qualifies this exact Node/runtime pair.
      if (!this.#apfsFixture && process.versions.node !== '22.22.1') return false;
      try {
        const view = await readManagedApfsScope(scope.root, this.#directory);
        return (this.#apfsFixture || view.mutationQualified) && view.device === identity.device && view.inode === identity.inode && view.mount === mount;
      } catch { return false; }
    }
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
    if (process.platform === 'darwin') {
      if (!this.#apfsFixture && process.versions.node !== '22.22.1') return false;
      try {
        const catalog = await this.authority.listScopes();
        if (catalog.faults.length) return false;
        if (!this.#apfsFixture && !catalog.dedicatedApfs?.length) return false;
        for (const binding of catalog.dedicatedApfs ?? []) {
          const scope = catalog.scopes.find(scope => (scope.kind === 'project' ? scope.projectKey : scope.scopeKey) === binding.scopeKey);
          if (!scope) return false;
          if (!this.#apfsFixture && !(await readManagedApfsScope(scope.root, this.#directory)).mutationQualified) return false;
          await execute(this.#binary, ['drain-apfs', scope.root, this.#directory], { env: {}, timeout: 30_000, maxBuffer: 1024 });
        }
        return true;
      } catch { return false; }
    }
    if (process.platform !== 'linux') return false;
    try {
      await execute(this.#binary, ['drain', this.#directory], { env: {}, timeout: 1000, maxBuffer: 1024 });
      return true;
    } catch {
      return false;
    }
  }

  async #apply(claim: ManagedTempCleanupClaim, paths: ReturnType<typeof claimPaths>): Promise<TempRemovalResult> {
    let result: TempRemovalResult = { kind: 'unchanged', claimId: claim.claimId };
    await this.storage.applyCleanupClaim(claim, async () => {
      const record = await readJournal(claim, paths);
      if (record === undefined) return 'unchanged';
      const apfs = record.journal.version === 3 || record.journal.version === 4
        ? await readManagedApfsScope(claim.scope.root, this.#directory) : undefined;
      if (apfs !== undefined && ((!this.#apfsFixture && !apfs.mutationQualified)
        || !isDeepStrictEqual(record.journal.apfs, apfs.binding) || claim.rootIdentity.device !== apfs.device
        || claim.rootIdentity.inode !== apfs.inode)) throw new Error('Managed APFS journal cannot verify its qualified volume');
      const ext4 = this.#legacyFixture || apfs !== undefined ? undefined
        : await readManagedExt4Root(claim.scope.root, this.#directory, record.journal.version === 2);
      if (ext4 !== undefined && (record.journal.ext4Uuid !== ext4.uuid
        || claim.rootIdentity.device !== ext4.device || claim.rootIdentity.inode !== ext4.inode)) {
        throw new Error('Managed temp removal journal cannot verify its brokered ext4 volume');
      }
      const receipt = await readPrivate(paths.receipt);
      if (receipt === undefined || record.journal.version !== 1) {
        let command: string[];
        if (record.journal.version === 4) {
          const manifest = await readPrivate(paths.manifest);
          if (manifest === undefined) return 'unchanged';
          if (apfs === undefined || claim.identity === null || digest(manifest) !== record.journal.manifestHash) {
            throw new Error('Managed APFS complete proof cannot verify its manifest');
          }
          command = ['proof-apfs', claim.scope.root, apfs.volumeUuid, apfs.device, apfs.inode, apfs.mount,
            claim.target, claim.quarantineTarget, record.hash, claim.identity.inode, claim.identity.changeNs, record.journal.manifestHash];
        } else if (record.journal.version === 3) {
          if (apfs === undefined || claim.identity?.type !== 'directory') throw new Error('APFS batch claim lacks its volume grant');
          command = ['batch-apfs', claim.scope.root, apfs.volumeUuid, apfs.device, apfs.inode, apfs.mount,
            claim.target, claim.quarantineTarget, record.hash, claim.identity.inode, claim.identity.changeNs];
        } else if (record.journal.version === 2) {
          if (ext4 === undefined || claim.identity?.type !== 'directory') throw new Error('Managed batch claim lacks its ext4 grant');
          command = [
            'batch-ext4', claim.scope.root, ext4.uuid, ext4.device, ext4.inode, ext4.mount,
            claim.target, claim.quarantineTarget, record.hash, claim.identity.inode, claim.identity.changeNs,
          ];
        } else {
          const manifest = await readPrivate(paths.manifest);
          // Journal publication precedes native input. Without a manifest and
          // receipt, the actor could not have run; authority still verifies
          // the unchanged original and absent quarantine before settlement.
          if (manifest === undefined) return 'unchanged';
          if (digest(manifest) !== record.journal.manifestHash) {
            throw new Error('Managed temp removal manifest cannot be verified');
          }
          command = ext4 === undefined ? [
            'remove', claim.scope.root, claim.rootIdentity.device, claim.rootIdentity.inode, record.journal.mount,
            claim.target, claim.quarantineTarget, paths.manifest, paths.receipt, record.hash,
          ] : [
            'remove-ext4', claim.scope.root, ext4.uuid, ext4.device, ext4.inode, ext4.mount,
            claim.target, claim.quarantineTarget, record.hash,
          ];
        }
        try {
          await execute(this.#binary, command, {
            env: this.#bindNativeToDaemon || ext4 !== undefined ? { INSRC_MANAGED_TEMP_PARENT: String(process.pid) } : {},
            timeout: 30_000, maxBuffer: 4096,
          });
        } catch (error) {
          if (ext4 === undefined && apfs === undefined) throw error;
          const status = (error as { code?: number | string }).code;
          if (status === 10 && record.journal.version === 4) {
            // Native refusal before stage intent proves no actor mutation.
            // Authority must still verify the unchanged original identity.
            result = { kind: 'unchanged', claimId: claim.claimId };
            return 'unchanged';
          }
          if (status === 9 && (record.journal.version === 2 || record.journal.version === 3)) {
            result = { kind: 'pending', claimId: claim.claimId, reason: 'Verified managed temp cleanup batch is complete' };
            return 'unresolved';
          }
          if (status === 8) throw new Error('Managed temp dedicated writer is busy', { cause: error });
          if (status === 7) throw new Error(mutationDisabled, { cause: error });
          if (record.journal.version !== 1 && (status === 4 || status === 10)) {
            throw new Error('Managed temp registered cleanup cannot verify its batch intent or target', { cause: error });
          }
          throw error;
        }
      }
      result = { kind: 'removed', claimId: claim.claimId };
      return { kind: 'removed', receipt: record.hash };
    });
    return result;
  }

  async remove(observation: Candidate, proof: TempSubtreeProof): Promise<TempRemovalResult> {
    const key = observation.scope.kind === 'project' ? observation.scope.projectKey : observation.scope.scopeKey;
    if (proof.scopeKey !== key || proof.target !== observation.target || !isDeepStrictEqual(proof.identity, observation.identity)
      || !isDeepStrictEqual(proof.rootIdentity, observation.rootIdentity) || proof.entries.length === 0) {
      return { kind: 'stale', reason: 'Managed temp removal proof differs from authority observation' };
    }
    // A registered directory is authorized as a whole by its authority claim;
    // use the same bounded actor for both small and oversized APFS entries.
    const registeredApfs = process.platform === 'darwin' && observation.kind === 'registered' && observation.identity.type === 'directory';
    return this.#begin(observation, proof.mount, registeredApfs ? undefined : proof);
  }

  async removeRegisteredBatch(observation: RegisteredObservation, mount: string): Promise<TempRemovalResult> {
    if (this.#legacyFixture || observation.kind !== 'registered' || observation.entryId !== observation.target
      || observation.protectedEntry || observation.identity.type !== 'directory') {
      return { kind: 'blocked', reason: 'Managed temp batches require a qualified, unprotected registered directory' };
    }
    return this.#begin(observation, mount);
  }

  async #begin(observation: Candidate, mount: string, proof?: TempSubtreeProof): Promise<TempRemovalResult> {
    if (!await this.available(observation.scope, observation.rootIdentity, mount)) {
      return { kind: 'blocked', reason: mutationDisabled };
    }
    const apfs = process.platform === 'darwin' ? await readManagedApfsScope(observation.scope.root, this.#directory) : undefined;
    if (apfs?.sealed) return { kind: 'blocked', reason: 'Managed APFS scope retains a cleanup seal' };
    const ext4 = this.#legacyFixture || apfs !== undefined ? undefined
      : await readManagedExt4Root(observation.scope.root, this.#directory, proof === undefined).catch(() => undefined);
    if (!this.#legacyFixture && ext4 === undefined && apfs === undefined) return { kind: 'blocked', reason: mutationDisabled };
    const grant = await this.storage.compareAndClaim(observation);
    if (grant.kind !== 'granted') return grant;
    try {
      const claim = (await this.storage.listCleanupClaims(observation.scope)).find(row => row.claimId === grant.claimId);
      if (claim === undefined || claim.quarantineTarget !== grant.quarantineTarget) throw new Error('Durable managed temp removal claim is missing');
      const paths = claimPaths(this.#directory, claim.claimId);
      if (proof !== undefined) {
        const manifest = renderManifest(proof);
        const record = (apfs === undefined ? manifestSchema : apfsManifestSchema).parse({
          version: apfs === undefined ? 1 : 4, claim, mount, fingerprint: proof.fingerprint, manifestHash: digest(manifest),
          ...(ext4 === undefined ? {} : { ext4Uuid: ext4.uuid }),
          ...(apfs === undefined ? {} : { apfs: apfs.binding }),
        });
        await writeRecord(paths.journal, JSON.stringify(record), paths.directory);
        await writeRecord(paths.manifest, manifest, paths.directory);
      } else {
        const record = apfs === undefined ? batchSchema.parse({ version: 2, claim, mount, ext4Uuid: ext4?.uuid })
          : apfsBatchSchema.parse({ version: 3, claim, mount, apfs: apfs.binding });
        await writeRecord(paths.journal, JSON.stringify(record), paths.directory);
      }
      return await this.#apply(claim, paths);
    } catch (error) {
      return { kind: 'unresolved', claimId: grant.claimId, reason: error instanceof Error ? error.message : String(error),
        ...(proof === undefined || apfs !== undefined ? { batch: true } : {}) };
    }
  }

  async recover(claim: ManagedTempCleanupClaim, priorNativeDrained: boolean): Promise<TempRemovalResult> {
    if (process.platform !== 'linux' && process.platform !== 'darwin') {
      return { kind: 'blocked', reason: 'Managed temp native removal is disabled on this OS' };
    }
    let batch = false;
    const unresolved = (reason: string): TempRemovalResult => ({
      kind: 'unresolved', claimId: claim.claimId, reason, ...(batch ? { batch: true } : {}),
    });
    try {
      const paths = claimPaths(this.#directory, claim.claimId);
      const version = (await readJournal(claim, paths))?.journal.version;
      batch = version === 2 || version === 3 || version === 4;
      const claimant = claim.claimant;
      if (!priorNativeDrained || claimant === null) return unresolved('Prior managed temp removal actor is not proven drained');
      const alive = observeManagedTempOwner(claimant);
      if (!isDeepStrictEqual(claimant, currentManagedTempOwner()) && alive !== 'absent' && alive !== 'replaced') {
        return unresolved('Prior managed temp claimant is live or uncertain');
      }
      const { mount } = await sampleManagedTempVolume(claim.scope, claim.rootIdentity);
      if (!await this.available(claim.scope, claim.rootIdentity, mount)) {
        return batch ? unresolved(mutationDisabled) : { kind: 'blocked', reason: mutationDisabled };
      }
      return await this.#apply(claim, paths);
    } catch (error) {
      return unresolved(error instanceof Error ? error.message : String(error));
    }
  }
}

/** Dev delivery consumes manager-owned metadata/publication capabilities only. */
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRun, qualificationEnvironment } from '../../scripts/test-harness/context.mjs';
import { operationTimeBudgets } from './operation-time-budgets.mjs';
import type { BuildRun } from '../../scripts/test-harness/context.mjs';
import { withRun } from '../../scripts/test-harness/process.mjs';
import type { CommandScope } from '../../scripts/test-harness/process.mjs';
import { InstallerError, MAX_CONTROL_BYTES, PRIVATE_NODE_VERSION } from './contracts.js';
import type { InstallationLocation, RuntimeIdentity, Target } from './contracts.js';
import type { PreparedCandidate, PreparationLease } from './bundle.js';
import { devPreparationPaths, parseDevDelivery, parseDevPreparation, parseDevSourceOffer, parseSourceMigrations } from './dev.js';
import type { DevPreparationRecord, DevReleaseReceipt, DevSourceOffer, PreparationContext } from './dev.js';
import { inspectLocalDevSource, inspectManagedDevCheckout, ownedDevGit, resolveDevSource } from './dev-git.js';
import { devWorkerPaths, launchDevWorker, readClosedDevFailure, readVerifiedDevBuildResult, readVerifiedDevSourceResult } from './dev-worker.js';
import { devBuildEnvironment, verifyDevToolchain } from './dev-toolchain.js';
import { readInstalledDevPayloadReceipt, verifyDevPayload } from './dev-payload.js';
import { rememberCandidateIntegrity, rememberDevVersionIntegrity, verifyCandidateIntegrity } from './candidate-integrity.js';
import { assertIntegrityOperationCurrent, bindIntegritySignal, createIntegrityOperation, invalidateIntegrityOperation } from './operation-integrity.js';
import type { IntegrityOperation } from './operation-integrity.js';
import { readInstalledReceipt, resolveInstalledControl } from './installed-receipt.js';
import { assertToken } from './location.js';
import { BUNDLE_LIMITS, canonicalJson, digest } from './release-descriptor.js';
import { runtimeArchive } from './runtime-policy.js';
import { parseInstaller, parseReleaseManifest } from './schemas.js';
import { readBoundedFile } from './safe-zip.js';
import type { DeliveryPort } from './peer-contracts.js';
import { flushDevVersion, flushDirectoryTree, flushParents } from './durability.js';
import { verifyDevVersionInventory } from './dev-version-inventory.js';
import { resolveInstalledReleaseDirectory } from './controller-store.js';

export interface DevDeliveryOptions {
  /** Internal target-specific control entrypoint, never a manager request field. */
  workerEntrypoint: string;
  environment?: (() => NodeJS.ProcessEnv) | undefined;
  /** Route isolated preparation through the timestamped layout while cutover is gated. */
  versionedPreparation?: true;
}
function uncertain(message: string, cause?: unknown): InstallerError { return new InstallerError('preparation-uncertain', message, { cause }); }
async function ownedScope<T>(environment: NodeJS.ProcessEnv, work: (run: BuildRun, scope: CommandScope, deadline: Readonly<{ expiresAt: number; reserveMs: number }>) => Promise<T>): Promise<T> {
  const inherited = qualificationEnvironment(environment);
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'insrc-dev-manager-'));
  let base: BuildRun;
  try { base = createRun(root, { mode: 'build', budgets: operationTimeBudgets().manager }); }
  catch (cause) { rmSync(root, { recursive: true }); throw cause; }
  const run: BuildRun = { ...base, environment: () => ({ ...inherited, INSRC_TEST_RUN_ID: base.runId, INSRC_TEST_ROOT: base.root, INSRC_BUILD_CONFIRM_CLOSURE: '1' }) };
  const deadline = Object.freeze({ expiresAt: performance.now() + run.budgets.runMs, reserveMs: run.budgets.cleanupMs });
  let result: T | undefined, failure: unknown;
  try { result = await withRun(run, scope => work(run, scope, deadline)); } catch (cause) { failure = cause; }
  // Parent actor ownership is independent of the child worker's own proof.
  // Missing/unknown parent cleanup keeps evidence and blocks every publication.
  try {
    const cleanup = JSON.parse(readFileSync(join(run.workspace, 'cleanup.json'), 'utf8')) as { confirmedClosed?: boolean; closureMode?: string };
    if (existsSync(run.active) || cleanup.confirmedClosed !== true || cleanup.closureMode !== 'owned-groups') throw new Error('unclosed manager actors');
  } catch (cause) { throw uncertain('Manager preparation actor cleanup is unconfirmed', cause); }
  rmSync(root, { recursive: true });
  if (failure) throw failure;
  return result as T;
}

export async function openPreparedDev(location: InstallationLocation, releaseId: string, target: Target, options: { signal?: AbortSignal | undefined; integrity?: IntegrityOperation | undefined } = {}): Promise<PreparedCandidate> {
  parseInstaller('location', location); assertToken(releaseId);
  const { installed, candidate } = await resolveInstalledControl(location, releaseId, target, options);
  if (installed.mode !== 'dev') throw new InstallerError('candidate-conflict', 'Selected release is not dev delivery');
  return candidate;
}

async function finalVersion(store: PreparationLease, record: Extract<DevPreparationRecord, { schemaVersion: 2 }>, target: Target,
  context: PreparationContext): Promise<PreparedCandidate> {
  if (!context.bindVersion) throw uncertain('Timestamped preparation requires its private binding writer');
  const { checkout } = devWorkerPaths(store.location.home, record);
  const { integrity } = context, releaseId = record.sourceOffer.releaseId;
  const budget = AbortSignal.timeout(operationTimeBudgets().manager.fileMs);
  const signal = context.signal ? AbortSignal.any([context.signal, budget]) : budget;
  const result = await readVerifiedDevBuildResult(store.location.home, record);
  if (result.outcome !== 'prepared') throw uncertain('Timestamped version has no closed successful build');
  const installed = await readInstalledReceipt(checkout, target);
  if (installed.mode !== 'dev' || installed.receipt.schemaVersion !== 3) throw uncertain('Timestamped version has no matching dev receipt');
  const receipt = installed.receipt;
  const pkg = JSON.parse((await readBoundedFile(join(checkout, 'package.json'), MAX_CONTROL_BYTES)).toString('utf8')) as { insrcInstaller?: unknown };
  if (receipt.inventorySha256 !== result.inventorySha256 || canonicalJson(receipt.sourceOffer) !== canonicalJson(record.sourceOffer)
    || canonicalJson(receipt.manifest.compatiblePredecessors) !== canonicalJson(record.predecessorId ? [record.predecessorId] : [])
    || canonicalJson(receipt.manifest.migrations) !== canonicalJson(parseSourceMigrations(pkg.insrcInstaller))) {
    throw new InstallerError('candidate-conflict', 'Timestamped receipt differs from its exact prepared source and build');
  }
  const bytes = await readBoundedFile(join(checkout, 'inventory.json'), BUNDLE_LIMITS.inventoryBytes);
  const inventory = await verifyDevVersionInventory(checkout, JSON.parse(bytes.toString('utf8')) as unknown, receipt, signal);
  await readVerifiedDevBuildResult(store.location.home, record);
  store.assertHeld(); signal.throwIfAborted();
  try { await flushDevVersion(checkout, inventory, signal); }
  catch (cause) { throw uncertain('Dev version durability could not be established; retain the closed build for recovery', cause); }
  store.assertHeld(); signal.throwIfAborted();
  context.checkpoint({ ...record, stage: 'prepared' });
  context.bindVersion({ schemaVersion: 1, installationId: record.installationId, operationId: record.operationId, releaseId,
    versionName: record.versionName, directoryIdentity: record.directoryIdentity, descriptorSha256: digest(canonicalJson(receipt)),
    inventorySha256: receipt.inventorySha256 });
  const candidate = await openPreparedDev(store.location, releaseId, target, { signal, integrity });
  await rememberDevVersionIntegrity(candidate, store.location, inventory, integrity);
  return candidate;
}

async function finalStage(store: PreparationLease, record: DevPreparationRecord, target: Target, context: PreparationContext): Promise<PreparedCandidate> {
  store.assertHeld(); context.signal?.throwIfAborted();
  const current = context.readCheckpoint();
  if (!current || !['building', 'prepared'].includes(current.stage) || canonicalJson({ ...current, stage: record.stage }) !== canonicalJson(record)) throw uncertain('Finalization lacks its matching admitted attempt');
  if (record.schemaVersion === 2) return finalVersion(store, record, target, context);
  const destination = join(store.location.home, 'releases', record.sourceOffer.releaseId), published = existsSync(destination);
  const proof = published ? readVerifiedDevSourceResult : readVerifiedDevBuildResult;
  const result = await proof(store.location.home, record);
  if (result.outcome !== 'prepared') throw new InstallerError(result.outcome === 'cancelled' ? 'source-cancelled' : 'source-build-failed', 'Private source preparation did not complete; inspect its retained diagnostic');
  const paths = devWorkerPaths(store.location.home, record);
  const { receipt, inventory } = await verifyDevPayload(published ? destination : paths.stage, target, store.location, { integrity: context.integrity, ...(context.signal ? { signal: context.signal } : {}) });
  const pkg = JSON.parse((await readBoundedFile(join(paths.checkout, 'package.json'), MAX_CONTROL_BYTES)).toString('utf8')) as { insrcInstaller?: unknown };
  if (canonicalJson(receipt.sourceOffer) !== canonicalJson(record.sourceOffer) || receipt.checkoutRelativePath !== record.checkoutRelativePath
    || receipt.inventorySha256 !== result.inventorySha256 || canonicalJson(receipt.manifest.migrations) !== canonicalJson(parseSourceMigrations(pkg.insrcInstaller))
    || canonicalJson(receipt.manifest.compatiblePredecessors) !== canonicalJson(record.predecessorId ? [record.predecessorId] : [])
    || receipt.manifest.daemonEntry !== 'out/daemon/index.js' || receipt.manifest.tuiEntry !== 'out/cli/index.js') throw new InstallerError('candidate-conflict', 'Final receipt differs from closed accepted-source preparation');
  // Recheck the positive closure/source/output evidence after reading the stage.
  await proof(store.location.home, record);
  store.assertHeld(); context.signal?.throwIfAborted();
  context.checkpoint({ ...record, stage: 'prepared' });
  if (published) {
    try {
      await flushDirectoryTree(destination, context.signal); flushParents(destination, store.location.home);
    } catch (cause) { throw new InstallerError('candidate-conflict', 'Immutable dev release ID already has different or invalid bytes', { cause }); }
  } else {
    context.signal?.throwIfAborted(); store.assertHeld(); store.publishCandidate(paths.stage, receipt.manifest.releaseId);
  }
  const candidate = await openPreparedDev(store.location, receipt.manifest.releaseId, target, { integrity: context.integrity, signal: context.signal });
  await rememberCandidateIntegrity(candidate, store.location, inventory, context.integrity, context.signal);
  store.assertHeld(); context.signal?.throwIfAborted(); return candidate;
}

export function devDelivery(target: Target, options: DevDeliveryOptions): DeliveryPort {
  const runtime: RuntimeIdentity = { version: PRIVATE_NODE_VERSION, target, sha256: runtimeArchive(target).sha256,
    relativeExecutable: target.os === 'win32' ? 'node.exe' : 'bin/node' };
  const inherited = () => options.environment?.() ?? process.env;
  const versioned = options.versionedPreparation === true && target.os !== 'win32';
  async function guarded<T>(location: InstallationLocation, context: PreparationContext, work: () => Promise<T>): Promise<T> {
    try { bindIntegritySignal(context.integrity, location, context.signal); assertIntegrityOperationCurrent(context.integrity, location, context.operationId); return await work(); }
    catch (cause) { invalidateIntegrityOperation(context.integrity); throw cause; }
  }
  const prepare: DeliveryPort['prepare'] = (store, input, context) => guarded(store.location, context, () => prepareCandidate(store, input, context));
  async function prepareCandidate(store: PreparationLease, input: Parameters<DeliveryPort['prepare']>[1], context: PreparationContext, retry?: DevPreparationRecord): Promise<PreparedCandidate> {
    store.assertHeld(); context.signal?.throwIfAborted();
    if (input.kind !== 'dev-source') throw new InstallerError('delivery-invalid', 'Dev preparation requires an accepted dev source offer');
    const offer: DevSourceOffer = parseDevSourceOffer(input), inspected = store.inspect();
    if (inspected.kind !== 'present' || inspected.snapshot.operation?.operationId !== context.operationId || inspected.snapshot.operation.phase !== 'preparing'
      || canonicalJson(parseDevDelivery(inspected.snapshot.installation.delivery)) !== canonicalJson(offer.delivery) || canonicalJson(target) !== canonicalJson(offer.target)) throw uncertain('Preparation lacks the matching manager operation');
    const previous = context.readCheckpoint();
    if (previous && (!retry || canonicalJson(previous) !== canonicalJson(retry) || !['failed', 'cancelled'].includes(previous.stage))) throw uncertain('An existing attempt requires explicit reconciliation');
    if (retry && (!previous || canonicalJson(retry.sourceOffer) !== canonicalJson(offer))) throw uncertain('Retry source or prior attempt differs');
    await store.ensureRuntime(offer.runtime, { signal: context.signal });
    store.assertHeld(); context.signal?.throwIfAborted();
    const predecessorId = inspected.snapshot.installation.activeReleaseId;
    let predecessor: DevReleaseReceipt | undefined;
    if (predecessorId) {
      // No implicit bundle/legacy adoption. Selected source preflight is done
      // by the fresh worker, or below when reusing an existing payload.
      predecessor = await readInstalledDevPayloadReceipt(store.location, predecessorId, target, context.signal);
      const prior = predecessor.sourceOffer;
      if (canonicalJson(prior.delivery) !== canonicalJson(offer.delivery) || canonicalJson(prior.target) !== canonicalJson(offer.target)
        || canonicalJson(prior.runtime) !== canonicalJson(offer.runtime) || prior.recipeVersion !== offer.recipeVersion) throw new InstallerError('source-incompatible', 'Selected dev provenance differs from the accepted source recipe');
    }
    const toolchain = await verifyDevToolchain(store.location, offer.runtime, { requireCurrentProcess: false, signal: context.signal, integrity: context.integrity }), environment = devBuildEnvironment(toolchain, inherited());
    const { directory: destination, binding } = resolveInstalledReleaseDirectory(store.location, offer.releaseId);
    if (binding) throw uncertain('A timestamped candidate must be replayed through its original preparation');
    if (existsSync(destination)) {
      let verified: Awaited<ReturnType<typeof verifyDevPayload>>;
      try { verified = await verifyDevPayload(destination, target, store.location, { integrity: context.integrity, ...(context.signal ? { signal: context.signal } : {}) }); }
      catch (cause) { throw new InstallerError('candidate-conflict', 'Existing immutable dev release is invalid; retain it for inspection', { cause }); }
      const { receipt, inventory } = verified;
      if (canonicalJson(receipt.sourceOffer) !== canonicalJson(offer)) throw new InstallerError('candidate-conflict', 'Existing dev release ID names another source');
      parseReleaseManifest(receipt.manifest, { target, ...(offer.releaseId !== predecessorId ? { predecessorId } : {}) });
      await ownedScope(environment, async (run, scope) => {
        const git = ownedDevGit(run, scope, context.signal);
        await inspectLocalDevSource(offer.delivery, git);
        if (predecessor) await inspectManagedDevCheckout(store.location, predecessor, git);
        await inspectManagedDevCheckout(store.location, receipt, git);
      });
      store.assertHeld(); context.signal?.throwIfAborted();
      await flushDirectoryTree(destination, context.signal); flushParents(destination, store.location.home);
      const candidate = await openPreparedDev(store.location, offer.releaseId, target, { integrity: context.integrity, signal: context.signal });
      await rememberCandidateIntegrity(candidate, store.location, inventory, context.integrity, context.signal);
      store.assertHeld(); context.signal?.throwIfAborted(); return candidate;
    }
    const attemptId = randomUUID(), operationId = context.operationId;
    if (versioned && !context.reserveVersion) throw uncertain('Timestamped preparation requires its private allocator');
    const version = versioned ? context.reserveVersion!() : undefined;
    const record = parseDevPreparation({ ...(version ? { schemaVersion: 2, ...version } : { schemaVersion: 1 }), installationId: store.location.installationId, operationId, sourceOffer: offer,
      ...(predecessorId ? { predecessorId } : {}), attemptId, workerNonce: randomBytes(32).toString('hex'), ...devPreparationPaths(operationId, attemptId, version?.versionName),
      coordinatorRunId: randomUUID(), stage: 'accepted' });
    context.checkpoint(record); // Durable acceptance precedes every worker admission.
    context.checkpoint({ ...record, stage: 'building' });
    const result = await ownedScope(environment, (_run, scope, deadline) => launchDevWorker(scope, store.location, record, {
      entrypoint: options.workerEntrypoint, environment, deadline, integrity: context.integrity,
      ...(context.signal ? { signal: context.signal } : {}),
    }));
    if (result.outcome !== 'prepared') {
      context.checkpoint({ ...record, stage: result.outcome });
      throw new InstallerError(result.outcome === 'cancelled' ? 'source-cancelled' : 'source-build-failed', 'Private source preparation failed; inspect its retained diagnostic');
    }
    return finalStage(store, record, target, context);
  }
  return {
    resolve: (delivery, signal) => resolveDevSource(delivery, target, runtime, { environment: inherited(), ...(signal ? { signal } : {}) }),
    prepare,
    async resumePreparation(store, context) {
      return guarded(store.location, context, async () => {
        store.assertHeld(); context.signal?.throwIfAborted();
        const record = context.readCheckpoint();
        const inspected = store.inspect();
        if (!record || inspected.kind !== 'present' || inspected.snapshot.operation?.operationId !== context.operationId
          || inspected.snapshot.operation.phase !== 'preparing' || record.operationId !== context.operationId || record.installationId !== store.location.installationId
          || record.predecessorId !== inspected.snapshot.installation.activeReleaseId
          || canonicalJson(record.sourceOffer.delivery) !== canonicalJson(parseDevDelivery(inspected.snapshot.installation.delivery))) throw uncertain('Recovery lacks its original preparing source/checkpoint');
        if (record.schemaVersion === 2 && !versioned) throw uncertain('Timestamped preparation is not enabled for this control build');
        // Source-only proof also works after native publication moved the stage.
        // A failed attempt may retain edited source, so retry separately proves
        // its actor closure without granting cleanup/deletion of those edits.
        let result;
        try { result = await readClosedDevFailure(store.location.home, record); }
        catch (cause) {
          try {
            const prepared = await readVerifiedDevSourceResult(store.location.home, record);
            if (prepared.outcome !== 'prepared' || !['building', 'prepared'].includes(record.stage)) throw cause;
            return await finalStage(store, record, target, context);
          } catch (error) { throw uncertain('Retained preparation cannot be reconciled; keep its evidence and source', error); }
        }
        if (!['building', result.outcome].includes(record.stage)) throw uncertain('Recorded preparation stage contradicts its closed outcome');
        const failed: DevPreparationRecord = { ...record, stage: result.outcome };
        context.checkpoint(failed);
        context.signal?.throwIfAborted();
        return prepareCandidate(store, record.sourceOffer, context, failed);
      });
    },
    open: (location, releaseId, integrity) => openPreparedDev(location, releaseId, target, { integrity }),
    async verifyRetirement(candidate, location, signal) {
      const receipt = await readInstalledDevPayloadReceipt(location, candidate.releaseId, target, signal);
      const integrity = createIntegrityOperation(location, randomUUID(), () => signal.throwIfAborted(), signal);
      try { await verifyCandidateIntegrity(candidate, location, integrity); }
      finally { invalidateIntegrityOperation(integrity); }
      await ownedScope(inherited(), (run, scope) => inspectManagedDevCheckout(location, receipt, ownedDevGit(run, scope, signal), { retirement: true }));
    },
    async verify(candidate, location, integrity) {
      try {
        const verified = await openPreparedDev(location, candidate.releaseId, target, { integrity });
        if (canonicalJson(verified) !== canonicalJson(candidate)) throw new InstallerError('candidate-conflict', 'Dev candidate differs from its stored immutable receipt/payload');
        await readInstalledDevPayloadReceipt(location, candidate.releaseId, target);
        await verifyCandidateIntegrity(candidate, location, integrity);
      } catch (cause) { invalidateIntegrityOperation(integrity); throw cause; }
    },
  };
}

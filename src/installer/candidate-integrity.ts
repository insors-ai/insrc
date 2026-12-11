/** Private application authority. No field on a receipt/candidate/wire can mint it. */
import { lstat } from 'node:fs/promises';
import type { Stats } from 'node:fs';
import type { PreparedCandidate } from './bundle.js';
import type { InstallationLocation } from './contracts.js';
import { InstallerError } from './contracts.js';
import { assertToken } from './location.js';
import { canonicalJson } from './release-descriptor.js';
import type { PayloadInventory } from './release-descriptor.js';
import { assertVerifiedPayloadInventory, verifyPayloadInventory, verifyPublishedPayload } from './safe-zip.js';
import { resolveInstalledMetadata } from './installed-receipt.js';
import { resolveInstalledReleaseDirectory } from './controller-store.js';
import { assertVerifiedDevVersionInventory, verifyDevVersionInventory } from './dev-version-inventory.js';
import type { DevVersionInventory } from './dev-version-inventory.js';
import { closedRuntimeOperation } from './runtime-acquire.js';
import { operationTimeBudgets } from './operation-time-budgets.mjs';
import { assertIntegrityOperationCurrent, integrityOperationSignals, invalidateIntegrityOperation as invalidateCandidateIntegrity } from './operation-integrity.js';
import type { IntegrityOperation } from './operation-integrity.js';
export { createIntegrityOperation as createCandidateIntegrityOperation, bindIntegritySignal as bindCandidateIntegritySignal } from './operation-integrity.js';
export { invalidateCandidateIntegrity };
export type CandidateIntegrityOperation = IntegrityOperation;

type CandidateProofs = WeakMap<PreparedCandidate, { identity: string; root: Stats }>;
const operations = new WeakMap<CandidateIntegrityOperation, CandidateProofs>();
const conflict = (message: string) => new InstallerError('candidate-conflict', message);

function current(operation: CandidateIntegrityOperation | undefined, location: InstallationLocation): { signals: readonly AbortSignal[]; candidates: CandidateProofs } | undefined {
  if (!operation || !assertIntegrityOperationCurrent(operation, location)) return undefined;
  let candidates = operations.get(operation); if (!candidates) { candidates = new WeakMap(); operations.set(operation, candidates); }
  return { signals: integrityOperationSignals(operation, location), candidates };
}
function identity(candidate: PreparedCandidate, location: InstallationLocation): string {
  assertToken(candidate.releaseId);
  if (candidate.directory !== resolveInstalledReleaseDirectory(location, candidate.releaseId).directory) throw conflict('Application candidate is outside its immutable installation location');
  return canonicalJson(candidate);
}
async function metadata(candidate: PreparedCandidate, location: InstallationLocation, signal?: AbortSignal) {
  const actual = await resolveInstalledMetadata(location, candidate.releaseId, candidate.manifest.target, signal);
  if (canonicalJson(actual.candidate) !== canonicalJson(candidate)) throw conflict('Application candidate differs from its immutable receipt');
  return actual;
}
/** Transfer an actual closed full-check result across same-inode publication.
 * T7 can supply the inventory checked by its qualified parent finalizer. */
export async function rememberCandidateIntegrity(candidate: PreparedCandidate, location: InstallationLocation, inventory: PayloadInventory, operation?: CandidateIntegrityOperation, external?: AbortSignal): Promise<void> {
  try {
    const state = current(operation, location), deadline = AbortSignal.timeout(operationTimeBudgets().manager.fileMs);
    const signal = AbortSignal.any([deadline, ...(external ? [external] : []), ...(state?.signals ?? [])]);
    await closedRuntimeOperation((async () => {
      await assertVerifiedPayloadInventory(inventory, candidate.directory, operation);
      const actual = await metadata(candidate, location, signal);
      if (canonicalJson(inventory) !== canonicalJson(actual.inventory)) throw conflict('Verified application inventory differs from its published receipt');
      const root = await lstat(candidate.directory);
      await assertVerifiedPayloadInventory(inventory, candidate.directory, operation); current(operation, location); signal.throwIfAborted();
      if (state) state.candidates.set(candidate, { identity: identity(candidate, location), root });
    })(), signal);
  } catch (cause) { invalidateCandidateIntegrity(operation); throw cause; }
}

/** Promote the verified, durable in-place scan into the manager's live operation. */
export async function rememberDevVersionIntegrity(candidate: PreparedCandidate, location: InstallationLocation, inventory: DevVersionInventory,
  operation?: CandidateIntegrityOperation): Promise<void> {
  try {
    const state = current(operation, location);
    if (!state) return;
    const checkedIdentity = identity(candidate, location);
    await assertVerifiedDevVersionInventory(inventory, candidate.directory, candidate.inventorySha256);
    const root = await lstat(candidate.directory);
    await assertVerifiedDevVersionInventory(inventory, candidate.directory, candidate.inventorySha256);
    current(operation, location);
    state.candidates.set(candidate, { identity: checkedIdentity, root });
  } catch (cause) { invalidateCandidateIntegrity(operation); throw cause; }
}
/** Full activation/recovery check once per trusted live operation. Plain data or
 * missing context performs a fresh check; bounded control opening is separate. */
export async function verifyCandidateIntegrity(candidate: PreparedCandidate, location: InstallationLocation, operation?: CandidateIntegrityOperation): Promise<void> {
  try {
    const state = current(operation, location), cached = state?.candidates.get(candidate);
    if (cached) {
      if (cached.identity !== identity(candidate, location)) throw conflict('Verified application candidate identity changed');
      const root = await lstat(candidate.directory);
      if (!root.isDirectory() || root.isSymbolicLink() || root.dev !== cached.root.dev || root.ino !== cached.root.ino || root.uid !== cached.root.uid) throw conflict('Verified application root was replaced');
      current(operation, location); return;
    }
    const deadline = AbortSignal.timeout(operationTimeBudgets().manager.fileMs);
    const signal = state ? AbortSignal.any([deadline, ...state.signals]) : deadline;
    await closedRuntimeOperation((async () => {
      const actual = await metadata(candidate, location, signal);
      if (actual.installed.mode === 'dev' && actual.installed.receipt.schemaVersion === 3) {
        const inventory = await verifyDevVersionInventory(candidate.directory, actual.inventory, actual.installed.receipt, signal);
        signal.throwIfAborted();
        await rememberDevVersionIntegrity(candidate, location, inventory, operation);
        return;
      }
      let inventory: PayloadInventory;
      if (actual.installed.mode === 'bundle') inventory = await verifyPublishedPayload(candidate.directory, actual.installed.descriptor, signal, operation);
      else {
        if (actual.inventory.schemaVersion !== 1) throw conflict('Legacy candidate requires its original inventory format');
        inventory = actual.inventory;
        await verifyPayloadInventory(candidate.directory, inventory, { receipt: '.dev-release.json', signal, operation });
      }
      current(operation, location);
      await rememberCandidateIntegrity(candidate, location, inventory, operation, signal);
    })(), signal);
  } catch (cause) { invalidateCandidateIntegrity(operation); throw cause; }
}

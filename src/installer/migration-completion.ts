/** Manager-owned reference to the original validated migration evidence. */
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import type { PreparedCandidate } from './bundle.js';
import { InstallerError } from './contracts.js';
import type { InstallationLocation } from './contracts.js';
import type { ControllerStore } from './controller-store.js';
import { parseLaunchAdmission } from './lifecycle-evidence.js';
import { assertPrivateLifecycleRoot } from './lifecycle-root.js';
import { assertRelativeFile, assertToken } from './location.js';
import { privateRecord, privateRecordIfPresent } from './migration-journal.js';
import { controlBinding } from './native.js';
import type { LaunchAdmission } from './peer-contracts.js';
import { canonicalJson } from './release-descriptor.js';

type CompletionIdentity = {
  schemaVersion: 1;
  installationId: string;
  operationId: string;
  candidateReleaseId: string;
  candidateInventorySha256: string;
};
export type MigrationCompletion = CompletionIdentity & (
  { kind: 'first-install' } |
  { kind: 'upgrade'; fromReleaseId: string; admission: LaunchAdmission; journalSha256: string; outcome: 'migrated' | 'no-migration' }
);

const invalid = () => new InstallerError('migration-completion-invalid', 'Migration completion does not bind the exact installation, release and original operation');

function parseCompletion(location: InstallationLocation, candidate: PreparedCandidate, input: unknown): MigrationCompletion {
  if (!input || typeof input !== 'object') throw invalid();
  const kind = (input as { kind?: unknown }).kind;
  if (kind !== 'first-install' && kind !== 'upgrade') throw invalid();
  const keys = ['schemaVersion', 'kind', 'installationId', 'operationId', 'candidateReleaseId', 'candidateInventorySha256'];
  const value = privateRecord(input, kind === 'upgrade' ? [...keys, 'fromReleaseId', 'admission', 'journalSha256', 'outcome'] : keys);
  const operationId = value['operationId'];
  if (value['schemaVersion'] !== 1 || value['installationId'] !== location.installationId || typeof operationId !== 'string'
    || value['candidateReleaseId'] !== candidate.releaseId || value['candidateInventorySha256'] !== candidate.inventorySha256
    || !/^[a-f0-9]{64}$/.test(candidate.inventorySha256)) throw invalid();
  assertToken(operationId); assertRelativeFile(operationId);
  const identity: CompletionIdentity = { schemaVersion: 1, installationId: location.installationId, operationId,
    candidateReleaseId: candidate.releaseId, candidateInventorySha256: candidate.inventorySha256 };
  if (kind === 'first-install') return { ...identity, kind };
  const fromReleaseId = value['fromReleaseId'], journalSha256 = value['journalSha256'], outcome = value['outcome'];
  if (typeof fromReleaseId !== 'string' || fromReleaseId === candidate.releaseId
    || !candidate.manifest.compatiblePredecessors.includes(fromReleaseId)
    || (outcome !== 'migrated' && outcome !== 'no-migration')
    || typeof journalSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(journalSha256)) throw invalid();
  assertToken(fromReleaseId); assertRelativeFile(fromReleaseId);
  const admission = parseLaunchAdmission(value['admission'], location, value['admission'] as LaunchAdmission);
  if (admission.purpose !== 'migration' || admission.operationId !== operationId
    || admission.candidateReleaseId !== candidate.releaseId || admission.candidateInventorySha256 !== candidate.inventorySha256) throw invalid();
  return { ...identity, kind, fromReleaseId, admission, journalSha256, outcome };
}

export function readMigrationCompletion(location: InstallationLocation, candidate: PreparedCandidate): MigrationCompletion | undefined {
  assertPrivateLifecycleRoot(location);
  assertToken(candidate.releaseId); assertRelativeFile(candidate.releaseId);
  const directory = join(location.home, 'install', 'migration-completions');
  try { lstatSync(directory); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error; }
  if (!controlBinding().safePath(directory, true, true)) throw invalid();
  const value = privateRecordIfPresent(join(directory, `${candidate.releaseId}.json`));
  return value === undefined ? undefined : parseCompletion(location, candidate, value);
}

export function retainMigrationCompletion(store: ControllerStore, candidate: PreparedCandidate, input: MigrationCompletion): void {
  store.assertHeld();
  const parsed = parseCompletion(store.location, candidate, input);
  const current = store.inspect();
  if (current.kind !== 'present' || current.snapshot.operation?.operationId !== parsed.operationId
    || current.snapshot.operation.candidateId !== parsed.candidateReleaseId) throw invalid();
  const predecessor = parsed.kind === 'upgrade' ? parsed.fromReleaseId : undefined;
  if (current.snapshot.operation.predecessorId !== predecessor || current.snapshot.installation.activeReleaseId !== predecessor) throw invalid();
  const prior = readMigrationCompletion(store.location, candidate);
  if (prior) {
    if (canonicalJson(prior) !== canonicalJson(parsed)) throw invalid();
    return;
  }
  store.writeMigrationCompletion(candidate.releaseId, parsed);
}

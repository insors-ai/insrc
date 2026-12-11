/** Private candidate-owned migration evidence. The manager only reads it. */
import { randomUUID } from 'node:crypto';
import { constants, fsyncSync, lstatSync, openSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PreparedCandidate } from './bundle.js';
import { InstallerError } from './contracts.js';
import type { HookReference, InstallationLocation } from './contracts.js';
import { inspectController, readPrivateControlRecord, resolveInstalledReleaseDirectory } from './controller-store.js';
import type { DaemonDataLease } from './daemon-data-lease.js';
import { flushDirectory } from './durability.js';
import { parseLaunchAdmission } from './lifecycle-evidence.js';
import { assertPrivateLifecycleRoot } from './lifecycle-root.js';
import { readMigrationExit } from './lifetime-receipts.js';
import { assertRelativeFile, assertToken } from './location.js';
import { controlBinding } from './native.js';
import { closeOwnedDescriptor } from './owned-file.js';
import type { LaunchAdmission } from './peer-contracts.js';
import { BUNDLE_LIMITS, canonicalJson, digest, parseApplicationInventory } from './release-descriptor.js';
import { parseReleaseManifest } from './schemas.js';

const maxJournalBytes = 512 * 1024;
const maxDetailBytes = 2048;
const invalid = () => new InstallerError('migration-journal-invalid', 'The protected migration journal is invalid or differs from the admitted operation');
const isDigest = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

interface HookIdentity extends HookReference { moduleDigest: string }
export interface MigrationJournalScope {
  location: InstallationLocation;
  fromReleaseId: string;
  admission: LaunchAdmission;
  hooks: readonly HookIdentity[];
}
export type HookStage = 'pending' | 'check' | 'run' | 'test' | 'skipped' | 'passed';
export interface JournalHook {
  index: number;
  id: string;
  version: string;
  moduleDigest: string;
  stage: HookStage;
  runStarted: boolean;
  testPassed: boolean;
}
export interface MigrationJournal {
  schemaVersion: 1;
  admission: LaunchAdmission;
  fromReleaseId: string;
  revision: number;
  status: 'running' | 'blocked' | 'closure-uncertain' | 'validated';
  hooks: JournalHook[];
  detail: string;
}

export function privateRecord(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || Object.keys(input).length !== keys.length || keys.some(key => !Object.hasOwn(input, key))) throw invalid();
  return input as Record<string, unknown>;
}

export function privateRecordIfPresent(path: string, limit?: number): unknown | undefined {
  try { lstatSync(path); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error; }
  if (!controlBinding().safePath(path, false, true)) throw invalid();
  return readPrivateControlRecord(path, limit);
}

/** Bind the actual inventory encoding from either installed delivery mode. */
export function migrationJournalScope(location: InstallationLocation, candidate: PreparedCandidate, inventoryBytes: Buffer,
  admission: LaunchAdmission, fromReleaseId: string): MigrationJournalScope {
  const parsed = parseLaunchAdmission(admission, location, admission);
  assertToken(fromReleaseId); assertRelativeFile(fromReleaseId);
  const { directory, binding } = resolveInstalledReleaseDirectory(location, candidate.releaseId);
  if (parsed.purpose !== 'migration' || candidate.releaseId !== parsed.candidateReleaseId
    || candidate.directory !== directory
    || candidate.inventorySha256 !== parsed.candidateInventorySha256 || fromReleaseId === candidate.releaseId
    || (binding && (binding.descriptorSha256 !== candidate.descriptorSha256 || binding.inventorySha256 !== candidate.inventorySha256))
    || inventoryBytes.length > BUNDLE_LIMITS.inventoryBytes || digest(inventoryBytes) !== candidate.inventorySha256) throw invalid();
  const input = JSON.parse(inventoryBytes.toString('utf8')) as unknown;
  const inventory = parseApplicationInventory(binding ? { schemaVersion: 1, files: privateRecord(input, ['schemaVersion', 'files', 'workspaceLinks'])['files'] } : input);
  const manifest = parseReleaseManifest(candidate.manifest, { target: candidate.manifest.target, predecessorId: fromReleaseId });
  if (manifest.releaseId !== candidate.releaseId) throw invalid();
  const digests = new Map(inventory.files.map(file => [file.path, file.sha256]));
  const hooks = manifest.migrations.map(hook => {
    const moduleDigest = digests.get(hook.module);
    if (!isDigest(moduleDigest)) throw invalid();
    return { ...hook, moduleDigest };
  });
  return { location, admission: parsed, fromReleaseId, hooks };
}

function operationDirectory(location: InstallationLocation, operationId: string): string {
  assertToken(operationId); assertRelativeFile(operationId);
  assertPrivateLifecycleRoot(location);
  const operations = join(location.home, 'install', 'operations');
  const directory = join(operations, operationId), binding = controlBinding();
  if (!binding.safePath(operations, true, true) || !binding.safePath(directory, true, true)) throw invalid();
  return directory;
}

function parseJournal(input: unknown, scope: MigrationJournalScope): MigrationJournal {
  const value = privateRecord(input, ['schemaVersion', 'admission', 'fromReleaseId', 'revision', 'status', 'hooks', 'detail']);
  parseLaunchAdmission(value['admission'], scope.location, scope.admission);
  const revision = value['revision'], status = value['status'], rows = value['hooks'], detail = value['detail'];
  if (value['schemaVersion'] !== 1 || value['fromReleaseId'] !== scope.fromReleaseId
    || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0
    || (status !== 'running' && status !== 'blocked' && status !== 'closure-uncertain' && status !== 'validated')
    || typeof detail !== 'string' || Buffer.byteLength(detail) > maxDetailBytes || (status === 'blocked' || status === 'closure-uncertain') !== (detail !== '')
    || !Array.isArray(rows) || rows.length !== scope.hooks.length) throw invalid();
  let pending = false;
  const hooks = scope.hooks.map((hook, index): JournalHook => {
    const item = privateRecord(rows[index], ['index', 'id', 'version', 'moduleDigest', 'stage', 'runStarted', 'testPassed']);
    const stage = item['stage'], runStarted = item['runStarted'], testPassed = item['testPassed'];
    if (item['index'] !== index || item['id'] !== hook.id || item['version'] !== hook.version || item['moduleDigest'] !== hook.moduleDigest
      || (stage !== 'pending' && stage !== 'check' && stage !== 'run' && stage !== 'test' && stage !== 'skipped' && stage !== 'passed')
      || typeof runStarted !== 'boolean' || testPassed !== (stage === 'passed')
      || ((stage === 'run' || stage === 'test' || stage === 'passed') && !runStarted)
      || ((stage === 'pending' || stage === 'skipped') && runStarted)
      || (pending && stage !== 'pending')) throw invalid();
    if (stage !== 'passed' && stage !== 'skipped') pending = true;
    return { index, id: hook.id, version: hook.version, moduleDigest: hook.moduleDigest, stage, runStarted, testPassed };
  });
  if (status === 'validated' && pending) throw invalid();
  return { schemaVersion: 1, admission: scope.admission, fromReleaseId: scope.fromReleaseId, revision, status, hooks, detail };
}

function journalRecord(scope: MigrationJournalScope): unknown | undefined {
  const directory = operationDirectory(scope.location, scope.admission.operationId);
  return privateRecordIfPresent(join(directory, 'migration-journal.json'), maxJournalBytes);
}

export function readMigrationJournal(scope: MigrationJournalScope): MigrationJournal | undefined {
  const value = journalRecord(scope);
  return value === undefined ? undefined : parseJournal(value, scope);
}

/** A retry can briefly expose the prior validated journal before the new actor rebinds it. */
export function observeMigrationJournal(scope: MigrationJournalScope): MigrationJournal | undefined {
  const value = journalRecord(scope);
  if (value === undefined) return undefined;
  const raw = (value as { admission?: unknown } | null)?.admission;
  const observed = parseLaunchAdmission(raw, scope.location, raw as LaunchAdmission);
  assertSameOperation(scope.admission, observed);
  if (observed.sessionId === scope.admission.sessionId) return parseJournal(value, scope);
  if (observed.controllerRevision >= scope.admission.controllerRevision) throw invalid();
  return parseJournal(value, { ...scope, admission: observed });
}

export function readPriorMigrationJournal(scope: MigrationJournalScope): MigrationJournal | undefined {
  const observed = observeMigrationJournal(scope);
  if (observed?.admission.sessionId === scope.admission.sessionId) throw invalid();
  return observed;
}

export function readMigrationOperationData(location: InstallationLocation, operationId: string, name: 'intent' | 'candidate' | 'admission' | 'interruption'): unknown {
  return privateRecordIfPresent(join(operationDirectory(location, operationId), `${name}.json`));
}

function assertSameOperation(current: LaunchAdmission, prior: LaunchAdmission): void {
  if (prior.purpose !== 'migration' || prior.installationId !== current.installationId
    || prior.operationId !== current.operationId || prior.candidateReleaseId !== current.candidateReleaseId
    || prior.candidateInventorySha256 !== current.candidateInventorySha256) throw invalid();
}

export function initialMigrationJournal(scope: MigrationJournalScope): MigrationJournal {
  const hooks = scope.hooks.map(({ id, version, moduleDigest }, index): JournalHook =>
    ({ index, id, version, moduleDigest, stage: 'pending', runStarted: false, testPassed: false }));
  return { schemaVersion: 1, admission: scope.admission, fromReleaseId: scope.fromReleaseId, revision: 0, status: 'running', hooks, detail: '' };
}

export function resumedMigrationJournal(scope: MigrationJournalScope, previous: MigrationJournal): MigrationJournal {
  if (previous.status === 'closure-uncertain') throw new InstallerError('data-lease-release-uncertain',
    'Previous hook resource closure is unconfirmed. Recover the affected data before retrying.');
  const hooks = previous.hooks.map(hook => hook.stage === 'run' || hook.stage === 'test'
    ? { ...hook, stage: 'check' as const } : hook);
  return { ...previous, admission: scope.admission, revision: previous.revision + 1, status: 'running', detail: '', hooks };
}

const forward: Readonly<Record<HookStage, readonly HookStage[]>> = {
  pending: ['check'], check: ['skipped', 'run', 'test'], run: ['test'], test: ['passed'], skipped: [], passed: [],
};

function assertAdvance(scope: MigrationJournalScope, previous: MigrationJournal | undefined, next: MigrationJournal): void {
  if (!previous) {
    if (canonicalJson(next) !== canonicalJson(initialMigrationJournal(scope))) throw invalid();
    return;
  }
  if (next.revision !== previous.revision + 1) throw invalid();
  if (previous.admission.sessionId !== next.admission.sessionId) {
    if (previous.admission.controllerRevision >= next.admission.controllerRevision
      || previous.admission.childInstanceId === next.admission.childInstanceId
      || canonicalJson(next) !== canonicalJson(resumedMigrationJournal(scope, previous))) throw invalid();
    readMigrationExit(scope.location, previous.admission);
    return;
  }
  if (previous.status !== 'running' || canonicalJson(previous.admission) !== canonicalJson(next.admission)) throw invalid();
  let changes = 0;
  for (const [index, old] of previous.hooks.entries()) {
    const hook = next.hooks[index]!;
    if (hook.stage === old.stage && hook.runStarted === old.runStarted) continue;
    if (++changes > 1 || next.status !== 'running' || !forward[old.stage].includes(hook.stage)
      || hook.runStarted !== (old.runStarted || hook.stage === 'run')) throw invalid();
  }
  if (changes === 0 && next.status === 'running') throw invalid();
}

function assertCurrent(scope: MigrationJournalScope, directory: string, lease: DaemonDataLease): void {
  lease.assertHeldFor(scope.location);
  const controller = inspectController(scope.location);
  if (controller.kind !== 'present') throw invalid();
  const { operation, revision, installation } = controller.snapshot, { admission, fromReleaseId } = scope;
  if (!operation || operation.operationId !== admission.operationId || operation.candidateId !== admission.candidateReleaseId
    || operation.predecessorId !== fromReleaseId || installation.activeReleaseId !== fromReleaseId
    || (operation.phase !== 'migrating' && operation.phase !== 'blocked') || revision < admission.controllerRevision) throw invalid();
  parseLaunchAdmission(privateRecordIfPresent(join(directory, 'admission.json')), scope.location, admission);
}

/** Replace only the exact observed revision. A recovered session must retain the previous prefix and pending test. */
export function writeMigrationJournal(scope: MigrationJournalScope, lease: DaemonDataLease, next: MigrationJournal,
  previous?: MigrationJournal, checkpoint?: (point: 'file-flushed' | 'replaced') => void): MigrationJournal {
  const directory = operationDirectory(scope.location, scope.admission.operationId);
  assertCurrent(scope, directory, lease);
  if (previous) assertSameOperation(scope.admission, previous.admission);
  const oldScope = previous ? { ...scope, admission: previous.admission } : scope;
  const actual = readMigrationJournal(oldScope);
  if (canonicalJson(actual ?? null) !== canonicalJson(previous ?? null)) throw invalid();
  const parsed = parseJournal(next, scope);
  assertAdvance(scope, actual, parsed);
  const bytes = canonicalJson(parsed);
  if (Buffer.byteLength(bytes) > maxJournalBytes) throw invalid();
  const stagedName = `.migration-${randomUUID()}.tmp`, staged = join(directory, stagedName);
  const fd = openSync(staged, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
  try {
    try { writeFileSync(fd, bytes); fsyncSync(fd); }
    finally { closeOwnedDescriptor(fd); }
    checkpoint?.('file-flushed');
    assertCurrent(scope, directory, lease);
    lease.replaceMigrationJournal(scope.admission.operationId, stagedName);
    checkpoint?.('replaced');
    flushDirectory(directory);
  } finally {
    try { unlinkSync(staged); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
  return parsed;
}

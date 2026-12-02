import assert from 'node:assert/strict';
import { once } from 'node:events';
import { symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { spawnFixture } from '../../daemon/tools/__tests__/_proc.js';
import { ControllerStore } from '../controller-store.js';
import { migrationReceiptPath } from '../lifecycle-evidence.js';
import { publishMigrationExit } from '../lifetime-receipts.js';
import { readMigrationCompletion, retainMigrationCompletion } from '../migration-completion.js';
import { migrationJournalScope, readMigrationJournal } from '../migration-journal.js';
import type { MigrationJournal, MigrationJournalScope } from '../migration-journal.js';
import type { LaunchAdmission } from '../peer-contracts.js';
import { canonicalJson, digest } from '../release-descriptor.js';
import type { PayloadInventory } from '../release-descriptor.js';
import { managerFixture } from './_manager-fixture.js';

async function setupJournal() {
  const f = await managerFixture();
  try {
    assert.ok(f.capture);
    const candidate = f.next, capture = f.capture;
    candidate.manifest.migrations = [
      { id: 'first', version: '1', module: 'out/daemon/first.js' },
      { id: 'second', version: '1', module: 'out/daemon/second.js' },
    ];
    const inventory: PayloadInventory = { schemaVersion: 1, files: candidate.manifest.migrations.map(hook =>
      ({ path: hook.module, bytes: 1, sha256: digest(hook.id), mode: 0o644 })) };
    const inventoryBytes = Buffer.from(canonicalJson(inventory));
    candidate.inventorySha256 = digest(inventoryBytes);
    function admit(sessionId: string): MigrationJournalScope {
      const store = ControllerStore.acquire(f.location);
      try {
        const inspected = store.inspect();
        assert.equal(inspected.kind, 'present');
        const snapshot = inspected.snapshot;
        const identity = { installationId: f.location.installationId, operationId: 'upgrade', candidateReleaseId: candidate.releaseId,
          candidateInventorySha256: candidate.inventorySha256, sessionId, childInstanceId: sessionId + '-child', completionNonce: digest(sessionId) };
        const admission: LaunchAdmission = { ...identity, schemaVersion: 1, purpose: 'migration', ownerNonce: digest(sessionId + '-owner'),
          controllerRevision: snapshot.revision + 1, receiptPath: migrationReceiptPath(f.location, identity) };
        store.writeOperationData(identity.operationId, 'admission', admission, snapshot.operation !== undefined);
        store.commit({ ...snapshot, revision: admission.controllerRevision,
          installation: { ...snapshot.installation, operationId: identity.operationId },
          operation: { operationId: identity.operationId, candidateId: candidate.releaseId, predecessorId: f.old.releaseId, phase: 'migrating' } }, snapshot.revision);
        return migrationJournalScope(f.location, candidate, inventoryBytes, admission, f.old.releaseId);
      } finally { store.close(); }
    }
    async function run(scope: MigrationJournalScope, scenario: string, previous?: MigrationJournal) {
      const file = fileURLToPath(new URL('./migration-journal-fixture.mjs', import.meta.url));
      const child = capture.trackChild(spawnFixture(process.execPath, [file, JSON.stringify({ scope, scenario, previous })],
        { env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' }, stdio: ['ignore', 'ignore', 'pipe'] }));
      let log = '';
      child.stderr?.on('data', data => { log = (log + String(data)).slice(-8192); });
      assert.deepEqual(await once(child, 'close'), [0, null], log);
    }
    return { ...f, candidate, inventory, inventoryBytes, admit, run };
  } catch (error) {
    await f.cleanup();
    throw error;
  }
}

test('Migration journal rejects malformed or mismatched operation, module and session evidence', async () => {
  const f = await setupJournal();
  try {
    const scope = f.admit('session');
    const altered = { ...f.inventory, files: f.inventory.files.map(file => ({ ...file, sha256: digest('altered-module') })) };
    assert.throws(() => migrationJournalScope(f.location, f.candidate, Buffer.from(canonicalJson(altered)), scope.admission, f.old.releaseId));
    const duplicated = Buffer.from(canonicalJson({ ...f.inventory, files: [...f.inventory.files, f.inventory.files[0]] }));
    const inventorySha256 = digest(duplicated);
    assert.throws(() => migrationJournalScope(f.location, { ...f.candidate, inventorySha256 }, duplicated,
      { ...scope.admission, candidateInventorySha256: inventorySha256 }, f.old.releaseId), { code: 'archive-unsafe' });
    await f.run(scope, 'initial');
    const original = readMigrationJournal(scope);
    assert.ok(original);
    const path = join(f.home, 'install', 'operations', 'upgrade', 'migration-journal.json');
    for (const corrupt of [
      { ...original, fromReleaseId: 'other' },
      { ...original, admission: { ...original.admission, operationId: 'other' } },
      { ...original, admission: { ...original.admission, sessionId: 'other' } },
      { ...original, admission: { ...original.admission, receiptPath: '../wrong' } },
      { ...original, hooks: original.hooks.toReversed() },
      { ...original, hooks: [original.hooks[0], original.hooks[0]] },
      { ...original, hooks: [{ ...original.hooks[0], moduleDigest: digest('other') }, original.hooks[1]] },
      { ...original, status: 'validated' },
    ]) {
      writeFileSync(path, JSON.stringify(corrupt));
      assert.throws(() => readMigrationJournal(scope));
    }
    for (const bytes of ['{"schemaVersion":1', ' '.repeat(512 * 1024 + 1)]) {
      writeFileSync(path, bytes);
      assert.throws(() => readMigrationJournal(scope));
    }
    unlinkSync(path);
    symlinkSync(join(f.home, 'install', 'controller.json'), path);
    try { assert.throws(() => readMigrationJournal(scope)); } finally { unlinkSync(path); }

    const store = ControllerStore.acquire(f.location);
    try {
      const completion = { schemaVersion: 1, kind: 'upgrade', installationId: f.location.installationId,
        operationId: scope.admission.operationId, candidateReleaseId: f.candidate.releaseId,
        candidateInventorySha256: f.candidate.inventorySha256, fromReleaseId: f.old.releaseId,
        admission: scope.admission, journalSha256: digest(canonicalJson(original)), outcome: 'no-migration' } as const;
      assert.throws(() => retainMigrationCompletion(store, f.candidate, { ...completion, operationId: 'other' }));
      retainMigrationCompletion(store, f.candidate, completion);
      assert.deepEqual(readMigrationCompletion(f.location, f.candidate), completion);
      assert.throws(() => readMigrationCompletion(f.location, { ...f.candidate, inventorySha256: digest('different') }));
      assert.throws(() => retainMigrationCompletion(store, f.candidate, { ...completion, journalSha256: digest('different') }));
    } finally { store.close(); }
  } finally { await f.cleanup(); }
});

test('Atomic journal replacement preserves the validated prefix and run-started marker', async () => {
  const f = await setupJournal();
  try {
    const scope = f.admit('prior-session');
    await f.run(scope, 'interrupt');
    const previous = readMigrationJournal(scope);
    assert.ok(previous);
    assert.deepEqual(previous.hooks.map(hook => [hook.stage, hook.runStarted, hook.testPassed]),
      [['passed', true, true], ['run', true, false]]);
    publishMigrationExit(f.location, scope.admission, { exitCode: 7, signal: null });
    const next = f.admit('new-session');
    await f.run(next, 'resume', previous);
    assert.throws(() => readMigrationJournal(scope));
  } finally { await f.cleanup(); }
});

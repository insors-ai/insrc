import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ControllerStore } from '../controller-store.js';
import { migrationReceiptPath } from '../lifecycle-evidence.js';
import { publishMigrationExit } from '../lifetime-receipts.js';
import { retainMigrationCompletion } from '../migration-completion.js';
import { initialMigrationJournal, migrationJournalScope } from '../migration-journal.js';
import type { MigrationJournal } from '../migration-journal.js';
import { migrationPort } from '../migration-port.js';
import { controlBinding } from '../native.js';
import type { LaunchAdmission } from '../peer-contracts.js';
import { canonicalJson, digest } from '../release-descriptor.js';
import { managerFixture } from './_manager-fixture.js';

async function setup() {
  const f = await managerFixture();
  try {
    const candidate = f.next;
    const module = 'out/daemon/hook.js';
    candidate.manifest.migrations = [{ id: 'migration-fixture', version: '1', module }];
    const inventory = Buffer.from(canonicalJson({ schemaVersion: 1, files: [{ path: module, bytes: 1, sha256: digest('a'), mode: 0o644 }] }));
    candidate.inventorySha256 = digest(inventory);
    writeFileSync(join(candidate.directory, 'inventory.json'), inventory);
    const store = ControllerStore.acquire(f.location);
    let admission: LaunchAdmission;
    try {
      const current = store.inspect();
      assert.equal(current.kind, 'present');
      const identity = { installationId: f.location.installationId, operationId: 'fixture-upgrade', candidateReleaseId: candidate.releaseId,
        candidateInventorySha256: candidate.inventorySha256, sessionId: 'session', childInstanceId: 'instance', completionNonce: digest('nonce') };
      admission = { ...identity, schemaVersion: 1, purpose: 'migration', ownerNonce: digest('owner'),
        controllerRevision: current.snapshot.revision + 1, receiptPath: migrationReceiptPath(f.location, identity) };
      store.writeOperationData(identity.operationId, 'admission', admission);
      store.commit({ ...current.snapshot, revision: admission.controllerRevision,
        installation: { ...current.snapshot.installation, operationId: admission.operationId },
        operation: { operationId: admission.operationId, candidateId: candidate.releaseId, predecessorId: f.old.releaseId, phase: 'migrating' } }, current.snapshot.revision);
    } finally { store.close(); }
    const scope = migrationJournalScope(f.location, candidate, inventory, admission, f.old.releaseId);
    const seed = initialMigrationJournal(scope);
    const journalPath = join(f.home, 'install', 'operations', admission.operationId, 'migration-journal.json');
    function writeJournal(journal: MigrationJournal) {
      writeFileSync(journalPath, canonicalJson(journal), { mode: 0o600 });
    }
    const binding = controlBinding(), lease = join(f.home, 'install', 'daemon-data.lock');
    const peer = migrationPort(f.location, 35);
    return { ...f, candidate, admission, peer, seed, journalPath, writeJournal,
      holdLease: () => binding.acquire(lease), releaseLease: (handle: object) => binding.close(handle) };
  } catch (error) {
    await f.cleanup();
    throw error;
  }
}

test('Migration peer bounds evidence reads and preserves the recorded failing hook and stage', async () => {
  const f = await setup();
  try {
    const journal: MigrationJournal = { ...f.seed, status: 'blocked', detail: 'data did not validate',
      hooks: f.seed.hooks.map(hook => ({ ...hook, stage: 'test', runStarted: true })) };
    f.writeJournal(journal);
    const timeout = { code: 'recovery-uncertain', hookId: 'migration-fixture', hookStage: 'test' };
    await assert.rejects(f.peer.waitForJournal(f.candidate, f.admission), timeout);
    await assert.rejects(f.peer.reconcileJournal(f.candidate, f.admission), timeout);
    writeFileSync(f.journalPath, ' '.repeat(512 * 1024 + 1));
    await assert.rejects(f.peer.waitForJournal(f.candidate, f.admission), /Control record exceeds bound/);
    f.writeJournal(journal);
    assert.equal(await f.peer.allowRetry(f.candidate, f.admission), false);
    f.releaseLease(f.holdLease());
    publishMigrationExit(f.location, f.admission, { exitCode: 7, signal: null });
    await assert.rejects(f.peer.waitForJournal(f.candidate, f.admission),
      { code: 'migration-hook-failed', message: journal.detail, hookId: 'migration-fixture', hookStage: 'test' });
    const before = readFileSync(f.journalPath);
    assert.equal((await f.peer.reconcileJournal(f.candidate, f.admission)).validated, false);
    assert.equal(await f.peer.allowRetry(f.candidate, f.admission), true);
    assert.deepEqual(readFileSync(f.journalPath), before);
    f.writeJournal({ ...journal, status: 'closure-uncertain' });
    assert.equal(await f.peer.allowRetry(f.candidate, f.admission), false);
  } finally { await f.cleanup(); }
});

test('Migration peer rejects stale journal, missing actual exit and held ownership', async () => {
  const f = await setup();
  try {
    const validated: MigrationJournal = { ...f.seed, status: 'validated',
      hooks: f.seed.hooks.map(hook => ({ ...hook, stage: 'passed', runStarted: true, testPassed: true })) };
    f.writeJournal(validated);
    f.releaseLease(f.holdLease());
    await assert.rejects(f.peer.waitForJournal(f.candidate, f.admission), { code: 'recovery-uncertain' });
    await assert.rejects(f.peer.reconcileJournal(f.candidate, { ...f.admission, completionNonce: digest('stale') }));
    publishMigrationExit(f.location, f.admission, { exitCode: 0, signal: null });
    const owner = f.holdLease();
    try {
      await assert.rejects(f.peer.reconcileJournal(f.candidate, f.admission), { code: 'recovery-uncertain' });
      assert.equal(await f.peer.allowRetry(f.candidate, f.admission), false);
    } finally { f.releaseLease(owner); }
    f.writeJournal({ ...validated, admission: { ...f.admission, ownerNonce: digest('wrong owner') } });
    await assert.rejects(f.peer.reconcileJournal(f.candidate, f.admission));
    f.writeJournal(validated);
    const evidence = await f.peer.waitForJournal(f.candidate, f.admission);
    assert.equal(evidence.validated, true);
    assert.equal(evidence.journalSha256, digest(canonicalJson(validated)));

    const store = ControllerStore.acquire(f.location);
    try {
      retainMigrationCompletion(store, f.candidate, { schemaVersion: 1, kind: 'upgrade', installationId: f.location.installationId,
        operationId: f.admission.operationId, candidateReleaseId: f.candidate.releaseId, candidateInventorySha256: f.candidate.inventorySha256,
        fromReleaseId: f.old.releaseId, admission: f.admission, journalSha256: evidence.journalSha256!, outcome: 'migrated' });
    } finally { store.close(); }
    const context = { installationId: f.location.installationId, operationId: 'new-start', fromReleaseId: f.candidate.releaseId,
      toReleaseId: f.candidate.releaseId, dataHome: f.home };
    assert.equal(await f.peer.verifyInstalled(f.candidate, context), true);
    f.writeJournal({ ...validated, revision: 1 });
    assert.equal(await f.peer.verifyInstalled(f.candidate, context), false);
  } finally { await f.cleanup(); }
});

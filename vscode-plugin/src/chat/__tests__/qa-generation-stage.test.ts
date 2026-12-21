import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { legacySnapshotFixture } from './qa-legacy-fixture.js';
import { captureQaLegacySnapshot } from '../qa-legacy-snapshot.js';
import { stageQaGeneration, listQaStagedRecovery, readQaStagedGeneration } from '../qa-generation-stage.js';
import { createQaGenerationDirectory, readQaCreatedGeneration } from '../qa-generation-ownership.js';
import { createQaStorageRegistration, readQaStorageCoverage } from '../qa-storage-inventory.js';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { qaPending, qaResolved, qaState } from './qa-session-fixture.js';
import { qaGenerationPaths } from '../qa-generation-paths.js';
const hash = (v: Uint8Array) => createHash('sha256').update(v).digest('hex');
const titles = ['genuine destination birth and schema4 cutover preserve source provenance', 'immutable decisions remain exact and unsupported records retain native recovery custody', 'changed snapshot leaves a fenced incomplete stage without publication'];
if (process.env['INSRC_QA_STAGE_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_STAGE_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const child = spawnSync('unshare', ['-Urpf','--mount-proc','--kill-child=SIGKILL',process.execPath,'--import','tsx','--test','--test-reporter=tap','--test-name-pattern='+title,fileURLToPath(import.meta.url)], { env, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(child.status, 0, child.stdout + child.stderr); assert.match(child.stdout, /# fail 0/);
  });
} else for (const title of titles) test(title, async () => {
  const f = legacySnapshotFixture();
  try {
    rmSync(join(f.sessions, 'orphan.rows.previous.ndjson')); rmSync(join(f.sessions, 'invalid.rows.ndjson'));
    const head = JSON.parse(readFileSync(f.head, 'utf8'));
    const record = qaResolved(qaPending({ repoKey: f.identity.repoKey, sessionId: 's' })); head.qaState = qaState([record]);
    writeFileSync(f.head, JSON.stringify(head, null, 2));
    const immutable = JSON.stringify({ role: 'qa', at: 'now', identity: record.identity, requestSnapshot: record.request, terminalSnapshot: record.terminal });
    writeFileSync(f.rows, immutable + '\n');
    const unknown = join(f.sessions, 'unknown.head.json'); writeFileSync(unknown, JSON.stringify({ v: 1, id: 'unknown', provider: 'codex', qaState: { version: 999 } }));
    const originalHead = readFileSync(f.head), originalRows = readFileSync(f.rows), originalQueue = hash(readFileSync(f.queue));
    const migrationId = randomUUID(), snapshot = await captureQaLegacySnapshot(f.scope, migrationId);
    if (title === titles[2]) {
      const chunk = JSON.parse(readFileSync(join(snapshot.archive, snapshot.manifest.chunks[0]!.name), 'utf8'));
      writeFileSync(join(snapshot.archive, chunk.items[0].destination), 'changed snapshot bytes');
      const id = randomUUID(), paths = qaGenerationPaths(f.scope, id);
      await assert.rejects(stageQaGeneration(f.scope, id, snapshot), /changed/);
      assert.equal(existsSync(paths.activePointer), false);
      assert.equal(hash(readFileSync(f.queue)), originalQueue);
      const incomplete = new DatabaseSync(paths.queuePath, { readOnly: true });
      try { assert.equal(incomplete.prepare("SELECT value FROM meta WHERE key='qa_migration_staged_receipt'").get(), undefined); }
      finally { incomplete.close(); }
      assert.throws(() => createQaGenerationDirectory(f.scope, id), /exist/i);
      return;
    }
    const stage = await stageQaGeneration(f.scope, randomUUID(), snapshot), { paths } = readQaCreatedGeneration(stage.generation);
    assert.equal(hash(readFileSync(f.queue)), originalQueue);
    assert.deepEqual(readFileSync(f.head), originalHead); assert.deepEqual(readFileSync(f.rows), originalRows);
    assert.equal(existsSync(paths.activePointer), false, 'staging does not publish routing');
    assert.throws(() => readQaStagedGeneration({ ...stage }));
    assert.throws(() => readQaCreatedGeneration({ ...stage.generation }));
    assert.throws(() => createQaGenerationDirectory(f.scope, readQaCreatedGeneration(stage.generation).generationId));
    const source = new DatabaseSync(f.queue, { readOnly: true }), destination = new DatabaseSync(paths.queuePath, { readOnly: true });
    try {
      assert.equal(source.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value'], '3');
      assert.equal(source.prepare("SELECT value FROM meta WHERE key='qa_storage_birth'").get(), undefined);
      assert.equal(destination.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value'], '4');
      const birth = JSON.parse(String(destination.prepare("SELECT value FROM meta WHERE key='qa_storage_birth'").get()?.['value'])); assert.equal(birth.queuePath, paths.queuePath);
      const coverage = readQaStorageCoverage(destination as unknown as SqliteDatabase, paths.queuePath);
      for (const root of coverage.roots) assert.ok(root.startsWith(paths.chatHome + '/'), 'no legacy roots adopted');
      assert.deepEqual(destination.prepare('SELECT seq,state,attempts FROM messages ORDER BY seq').all(), source.prepare('SELECT seq,state,attempts FROM messages ORDER BY seq').all());
      assert.equal(destination.prepare('SELECT COUNT(*) AS n FROM session_leases').get()?.['n'], 0);
      assert.equal(destination.prepare('SELECT COUNT(*) AS n FROM presence').get()?.['n'], 0);
      assert.equal(destination.prepare('SELECT state FROM qa_import_holds WHERE session_id=?').get('s')?.['state'], 'held');
      assert.equal(destination.prepare('SELECT COUNT(*) AS n FROM qa_import_queue').get()?.['n'], 2);
      assert.equal(destination.prepare('SELECT COUNT(*) AS n FROM qa_import_items').get()?.['n'], snapshot.manifest.items);
      assert.deepEqual(JSON.parse(readFileSync(join(paths.chatHome, 'migration', 'source-snapshot.json'), 'utf8')), JSON.parse(JSON.stringify(snapshot)));
      assert.deepEqual(readFileSync(join(paths.workspaceSessions, 's.head.json')), originalHead);
      assert.deepEqual(readFileSync(join(paths.workspaceSessions, 's.rows.ndjson')), originalRows);
      assert.equal(existsSync(join(paths.workspaceSessions, 'unknown.head.json')), false);
      const retainedUnknown = destination.prepare('SELECT retained FROM qa_import_items WHERE sha256=?').get(hash(readFileSync(unknown)))?.['retained'];
      assert.equal(typeof retainedUnknown, 'string'); assert.deepEqual(readFileSync(String(retainedUnknown)), readFileSync(unknown));
      const recovery = await listQaStagedRecovery(stage); assert.ok(recovery.some(i => i['sha256'] === hash(readFileSync(unknown))));
      const registration = createQaStorageRegistration({ ...f.input, generation: stage.generation });
      assert.throws(() => createQaStorageRegistration({ ...f.input, generation: { ...stage.generation } }), 'serialized generation cannot grant native registration');
      assert.throws(() => createQaStorageRegistration({ ...f.input, globalStorageRoot: f.input.insrcHome, generation: stage.generation }), 'native profile identity remains bound');
      assert.throws(() => createChatQueueStore({ path: paths.queuePath, mode: 'session-leases', qa: {}, storageRegistration: registration, pluginVersion: 'test', now: () => 1, openDatabase: p => new DatabaseSync(p) as unknown as SqliteDatabase }), /staging_writer/);
      assert.throws(() => destination.prepare('DELETE FROM messages').run(), /readonly|staging_writer/);
    } finally { source.close(); destination.close(); }
  } finally { f.done(); }
});

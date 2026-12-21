import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { legacySnapshotFixture } from './qa-legacy-fixture.js';
import { captureQaLegacySnapshot } from '../qa-legacy-snapshot.js';
import { stageQaGeneration } from '../qa-generation-stage.js';
import { readQaCreatedGeneration } from '../qa-generation-ownership.js';
import { prepareQaAttachmentAliases, readQaHistoricalAttachment } from '../qa-attachment-aliases.js';
import { createAttachmentStore } from '../attachment-store.js';
import type { AttachmentRef } from '../attachment-store.js';
import { QA_ATTACHMENT_ALIAS_DIRECTORY } from '../qa-attachment-alias-paths.js';
import { qaPending, qaResolved, qaState } from './qa-session-fixture.js';

const hash = (v: string | Uint8Array) => createHash('sha256').update(v).digest('hex');
const titles = ['generation attachment alias reads survive fixture source removal', 'alias hash tampering traversal and ownership conflicts are refused'];
if (process.env['INSRC_QA_ALIAS_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_ALIAS_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const child = spawnSync('unshare', ['-U','--map-current-user','-pf','--mount-proc','--kill-child=SIGKILL',process.execPath,'--import','tsx','--test','--test-reporter=tap','--test-name-pattern='+title,fileURLToPath(import.meta.url)], { env, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(child.status, 0, child.stdout + child.stderr); assert.match(child.stdout, /# fail 0/);
  });
} else for (const title of titles) test(title, async () => {
  const f = legacySnapshotFixture(), foreign = legacySnapshotFixture('foreign');
  try {
    const record = qaResolved(qaPending({ repoKey: f.identity.repoKey, sessionId: 's' })), header = JSON.parse(readFileSync(f.head, 'utf8'));
    header.qaState = qaState([record]); header.rows = 2; writeFileSync(f.head, JSON.stringify(header));
    const user = JSON.parse(readFileSync(f.rows, 'utf8')); user.at = '2026-12-07T00:00:00.000Z';
    writeFileSync(f.rows, JSON.stringify(user) + '\n' + JSON.stringify({ role: 'qa', at: '2026-12-07T00:00:00.000Z', identity: record.identity, requestSnapshot: record.request, terminalSnapshot: record.terminal }) + '\n');
    const head = readFileSync(f.head), rows = readFileSync(f.rows), asset = readFileSync(f.asset), queue = hash(readFileSync(f.queue));
    const ref = user.attachments[0] as AttachmentRef;
    const foreignRef = (JSON.parse(readFileSync(foreign.rows, 'utf8')) as { attachments: AttachmentRef[] }).attachments[0]!;
    writeFileSync(foreign.rows, JSON.stringify({ role: 'user', text: 'only the queue retains the asset reference', at: 'now' }) + '\n');
    // An unreferenced alternative must remain retained without adopting it.
    const alternative = join(f.input.insrcHome, 'chat-attachments', 's', 'alternative.bin'); writeFileSync(alternative, 'alternative retained');
    const snapshot = await captureQaLegacySnapshot(f.scope, randomUUID(), { sourceScopes: [f.scope, foreign.scope] });
    const stage = await stageQaGeneration(f.scope, randomUUID(), snapshot), { paths } = readQaCreatedGeneration(stage.generation);
    assert.deepEqual(readFileSync(join(paths.workspaceSessions, 's.head.json')), head);
    assert.deepEqual(readFileSync(join(paths.workspaceSessions, 's.rows.ndjson')), rows);
    const aliases = await prepareQaAttachmentAliases(stage);
    assert.deepEqual(readFileSync(join(paths.workspaceSessions, 's.head.json')), head);
    assert.deepEqual(readFileSync(join(paths.workspaceSessions, 's.rows.ndjson')), rows);
    assert.equal(aliases.count, 2, 'includes foreign queue-only references as well as local rows');
    assert.deepEqual(await readQaHistoricalAttachment(aliases, ref), asset);
    assert.deepEqual(await readQaHistoricalAttachment(aliases, foreignRef), readFileSync(foreign.asset));
    assert.deepEqual(readFileSync(f.head), head); assert.deepEqual(readFileSync(f.rows), rows);
    assert.equal(hash(readFileSync(f.queue)), queue); assert.equal(readFileSync(alternative, 'utf8'), 'alternative retained');
    const again = await prepareQaAttachmentAliases(stage); assert.equal(again.sha256, aliases.sha256, 'matching preparation is idempotent');
    const key = hash(JSON.stringify({ id: ref.id, name: ref.name, kind: ref.kind, size: ref.size, path: ref.path }));
    const blob = join(paths.attachmentRoot, QA_ATTACHMENT_ALIAS_DIRECTORY, key, hash(asset));
    if (title === titles[0]) {
      rmSync(join(f.input.insrcHome, 'chat-attachments'), { recursive: true }); rmSync(f.sessions, { recursive: true }); rmSync(join(f.input.insrcHome, 'chat-migrations'), { recursive: true }); rmSync(f.queue);
      assert.deepEqual(await readQaHistoricalAttachment(aliases, ref), asset, 'reads destination custody after original and snapshot removal');
      assert.deepEqual(await readQaHistoricalAttachment(aliases, ref, { offset: 1, length: 2 }), asset.subarray(1, 3));
      const store = createAttachmentStore({ root: paths.attachmentRoot, now: () => Date.now() + 86400000 });
      await store.sweep({ olderThanMs: 0, keep: new Set() });
      assert.ok(existsSync(blob), 'ordinary sweeper never removes immutable alias custody');
      assert.deepEqual(await readQaHistoricalAttachment(aliases, ref), asset);
    } else {
      const otherSnapshot = await captureQaLegacySnapshot(foreign.scope, randomUUID()), otherStage = await stageQaGeneration(foreign.scope, randomUUID(), otherSnapshot), otherCatalog = await prepareQaAttachmentAliases(otherStage);
      await assert.rejects(readQaHistoricalAttachment(otherCatalog, ref), 'another native generation cannot resolve this reference');
      await assert.rejects(readQaHistoricalAttachment({ ...aliases }, ref));
      await assert.rejects(readQaHistoricalAttachment(aliases, { ...ref, path: join(f.root, 'outside', ref.id) }));
      await assert.rejects(readQaHistoricalAttachment(aliases, { ...ref, path: ref.path.replace('/s/', '/s/../s/') }));
      await assert.rejects(readQaHistoricalAttachment(aliases, { ...ref, id: '../'+ref.id }));
      await assert.rejects(readQaHistoricalAttachment(aliases, ref, { contentHash: '0'.repeat(64) }));
      await assert.rejects(readQaHistoricalAttachment(aliases, ref, { offset: 5 }));
      const raw = new DatabaseSync(paths.queuePath); raw.function('insrc_generation_staging_writer', () => 1);
      try {
        assert.throws(() => raw.prepare('UPDATE qa_attachment_aliases SET content_hash=? WHERE ref_hash=?').run('f'.repeat(64), key), /immutable/);
        assert.throws(() => raw.prepare('INSERT OR REPLACE INTO qa_attachment_aliases VALUES(?,?,?,?,?)').run(key, '{}', 'f'.repeat(64), 4, 'foreign'), /immutable/);
      } finally { raw.close(); }
      writeFileSync(blob, Buffer.from([5,6,7,8])); await assert.rejects(readQaHistoricalAttachment(aliases, ref), /custody changed/);
      rmSync(blob); await assert.rejects(readQaHistoricalAttachment(aliases, ref));
      symlinkSync(f.asset, blob); await assert.rejects(readQaHistoricalAttachment(aliases, ref));
    }
  } finally { f.done(); foreign.done(); }
});

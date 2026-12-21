import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { legacySnapshotFixture } from './qa-legacy-fixture.js';
import { DatabaseSync } from 'node:sqlite';
import { captureQaGenerationScope } from '../qa-generation-paths.js';
import { captureQaLegacySnapshot, assertQaLegacySnapshotUnambiguous, QaLegacySnapshotRefused } from '../qa-legacy-snapshot.js';
import { readQaMigrationManifest } from '../qa-migration-metadata.js';
const hash = (b: string | Uint8Array) => createHash('sha256').update(b).digest('hex');

test('non-repairing schema3 snapshots preserve raw sources and reference custody', async () => {
  const f = legacySnapshotFixture();
  try {
    const original = new Map([f.queue, f.head, f.rows, f.asset, join(f.output, 's.ndjson'), join(f.output, 's.pinned.3.ndjson')].map(p => [p, hash(readFileSync(p))]));
    const snapshot = await captureQaLegacySnapshot(f.scope, randomUUID());
    for (const [path, digest] of original) assert.equal(hash(readFileSync(path)), digest, 'no source repair or data rewrite');
    const q = snapshot.queues[0]!; assert.equal(q.schemaVersion, 3); assert.equal(q.rowCounts['messages'], 2);
    const db = new DatabaseSync(q.snapshot, { readOnly: true });
    try {
      assert.deepEqual(db.prepare('SELECT seq,state,attempts FROM messages ORDER BY seq').all().map(r => [r['seq'], r['state'], r['attempts']]), [[2,'queued',0],[7,'retrying',2]]);
      assert.equal(db.prepare("SELECT value FROM meta WHERE key='qa_storage_birth'").get(), undefined);
      assert.equal(db.prepare('SELECT epoch FROM session_leases').get()?.['epoch'], 'old-epoch');
    } finally { db.close(); }
    const items = [];
    for await (const part of readQaMigrationManifest(snapshot.manifest, async c => readFileSync(join(snapshot.archive, c.name), 'utf8'))) items.push(...part);
    assert.ok(items.some(i => i.sha256 === original.get(f.asset)));
    assert.ok(items.some(i => i.sha256 === hash(readFileSync(join(f.sessions, 'orphan.rows.previous.ndjson')))));
    assert.ok(items.some(i => i.sha256 === hash(readFileSync(join(f.input.insrcHome, 'chat-known-ids.txt')))));
    assert.ok(snapshot.unresolvedSources.includes(join(f.sessions, 'invalid.rows.ndjson')));
    assert.ok(snapshot.unresolvedSources.includes(join(f.sessions, 'orphan.rows.previous.ndjson')), 'unknown reference closure retained, not silently certified');
    for (const i of items) assert.equal(hash(readFileSync(join(snapshot.archive, i.destination))), i.sha256, 'archive bytes match every manifest entry');
    assert.throws(() => assertQaLegacySnapshotUnambiguous(snapshot), QaLegacySnapshotRefused);
  } finally { f.done(); }
});
test('foreign native repository and profile sources remain read-only without primary-scope substitution', async () => {
  const f = legacySnapshotFixture(), foreign = legacySnapshotFixture();
  try {
    const profile = join(f.root, 'other-profile'); mkdirSync(profile);
    const otherProfile = captureQaGenerationScope({ ...f.input, globalStorageRoot: profile });
    const sessions = join(profile, 'chat-sessions', f.identity.workspaceKey); mkdirSync(sessions, { recursive: true });
    writeFileSync(join(sessions, 'profile.head.json'), JSON.stringify({ id: 's', provider: 'codex', draft: 'other profile draft' }));
    const snapshot = await captureQaLegacySnapshot(f.scope, randomUUID(), { sourceScopes: [f.scope, otherProfile, foreign.scope] });
    assert.equal(snapshot.queues.length, 2);
    assert.equal(snapshot.queues.find(q => q.repoKey === foreign.identity.repoKey)?.disposition, 'read-only');
    assert.equal(snapshot.queues.find(q => q.repoKey === f.identity.repoKey)?.disposition, 'read-only');
    assert.equal(snapshot.roots.find(r => r.path === foreign.sessions)?.disposition, 'read-only');
    assert.equal(snapshot.roots.find(r => r.path === sessions)?.disposition, 'read-only');
    assert.equal(snapshot.roots.find(r => r.path === f.sessions)?.disposition, 'read-only');
    const reversed = await captureQaLegacySnapshot(f.scope, randomUUID(), { sourceScopes: [otherProfile, f.scope, foreign.scope] });
    assert.equal(reversed.roots.find(r => r.path === f.sessions)?.disposition, 'read-only', 'source order cannot assign shared custody');
    assert.equal(reversed.queues.find(q => q.repoKey === f.identity.repoKey)?.disposition, 'read-only');
    for await (const chunk of readQaMigrationManifest(snapshot.manifest, async c => readFileSync(join(snapshot.archive, c.name), 'utf8'))) {
      for (const item of chunk.filter(i => i.source.startsWith(hash(f.queue) + '/'))) assert.equal(item.disposition, 'read-only', 'shared queue manifest cannot inherit primary execution custody');
    }
    assert.deepEqual(snapshot.ambiguousSessions, ['s']);
    assert.throws(() => assertQaLegacySnapshotUnambiguous(snapshot), /ambiguous-owner/);
    await assert.rejects(captureQaLegacySnapshot(f.scope, randomUUID(), { sourceScopes: [foreign.scope] }), /primary-source-missing/);
    rmSync(f.head);
    await assert.rejects(captureQaLegacySnapshot(f.scope, randomUUID(), { sourceScopes: [f.scope, foreign.scope] }), QaLegacySnapshotRefused, 'same-ID foreign session cannot satisfy the primary queue reference');
    assert.ok(readFileSync(join(sessions, 'profile.head.json'), 'utf8').includes('other profile draft'));
  } finally { f.done(); foreign.done(); }
});
test('retained current previous and pinned output generations verify without source readers', async () => {
  const f = legacySnapshotFixture();
  try {
    rmSync(join(f.sessions, 'orphan.rows.previous.ndjson')); rmSync(join(f.sessions, 'invalid.rows.ndjson'));
    const current = await captureQaLegacySnapshot(f.scope, randomUUID());
    assertQaLegacySnapshotUnambiguous(current);
    const h = JSON.parse(readFileSync(f.head, 'utf8')); h.liveTurn.cursor = { turnId: 'old', generation: 4, offset: 0 }; writeFileSync(f.head, JSON.stringify(h));
    const previous = await captureQaLegacySnapshot(f.scope, randomUUID());
    assertQaLegacySnapshotUnambiguous(previous);
    assert.equal(previous.unresolvedSources.length, 0);
  } finally { f.done(); }
});
test('drift, missing assets, ambiguous owners and links refuse safe publication', async () => {
  for (const fault of ['drift','missing','link','unreadable','new-root','ambiguous','missing-session','missing-rows','temporary-reference','temporary-unknown','live-output','observer-output','wrong-generation','wrong-turn','invalid-offset'] as const) {
    const f = legacySnapshotFixture();
    try {
      if (fault === 'missing') rmSync(f.asset);
      if (fault === 'link') { rmSync(f.asset); symlinkSync(join(f.root, 'absent'), f.asset); }
      if (fault === 'unreadable') chmodSync(f.asset, 0);
      if (fault === 'missing-session') rmSync(f.head);
      if (fault === 'missing-rows') rmSync(f.rows);
      if (fault === 'live-output') rmSync(join(f.output, 's.ndjson'));
      if (fault === 'observer-output') rmSync(join(f.output, 's.pinned.3.ndjson'));
      if (fault === 'wrong-generation') writeFileSync(join(f.output, 's.ndjson'), JSON.stringify({ 'insrc.marker': 'file', sessionId: 's', generation: 6 }) + '\n');
      if (fault === 'wrong-turn') writeFileSync(join(f.output, 's.ndjson'), JSON.stringify({ 'insrc.marker': 'file', sessionId: 's', generation: 5 }) + '\n');
      if (fault === 'invalid-offset') { const h = JSON.parse(readFileSync(f.head, 'utf8')); h.liveTurn.cursor.offset = 100000; writeFileSync(f.head, JSON.stringify(h)); }
      if (fault === 'temporary-reference') writeFileSync(join(f.sessions, 's.head.json.123.tmp'), JSON.stringify({ id: 's', provider: 'codex', attachments: [{ id: 'missing', size: 1, path: join(f.root, 'missing') }] }));
      if (fault === 'temporary-unknown') writeFileSync(join(f.sessions, 'unrecognized.tmp'), 'unknown recovery bytes');
      if (fault === 'ambiguous') {
        const global = join(f.input.insrcHome, 'chat-sessions'); mkdirSync(global);
        writeFileSync(join(global, 's.head.json'), JSON.stringify({ id: 's', provider: 'codex', title: 'foreign/shared copy' }));
      }
      const work = captureQaLegacySnapshot(f.scope, randomUUID(), { checkpoint: event => {
        if (event !== 'before-final-verification') return;
        if (fault === 'drift') writeFileSync(f.head, 'changed independently');
        if (fault === 'new-root') { const p = join(f.input.insrcHome, 'chat-locks'); mkdirSync(p); writeFileSync(join(p, 'new'), 'new'); }
      } });
      if (fault === 'temporary-unknown') {
        const snapshot = await work;
        assert.ok(snapshot.unresolvedSources.includes(join(f.sessions, 'unrecognized.tmp')));
        assert.throws(() => assertQaLegacySnapshotUnambiguous(snapshot), QaLegacySnapshotRefused);
      } else if (fault === 'ambiguous') {
        const snapshot = await work;
        assert.deepEqual(snapshot.ambiguousSessions, ['s']);
        assert.ok(snapshot.readOnlyRoots.includes(join(f.input.insrcHome, 'chat-sessions')));
        assert.throws(() => assertQaLegacySnapshotUnambiguous(snapshot), /ambiguous-owner/);
        assert.throws(() => assertQaLegacySnapshotUnambiguous({ ...snapshot, ambiguousSessions: [] }), QaLegacySnapshotRefused, 'structural copy cannot grant snapshot identity');
      } else await assert.rejects(work, (e: unknown) => e instanceof QaLegacySnapshotRefused && existsSync(e.archive));
      const source = new DatabaseSync(f.queue, { readOnly: true });
      try { assert.equal(source.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value'], '3'); }
      finally { source.close(); }
    } finally { if (existsSync(f.asset)) chmodSync(f.asset, 0o600); f.done(); }
  }
});

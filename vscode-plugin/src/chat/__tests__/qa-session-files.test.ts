import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publishQaHead, syncQaHead, QaPublicationUncertain, QaStorageRefused } from '../qa-session-files.js';
import type { SessionFilesFs } from '../session-file-store.js';
import { fakeSessionFs } from './fake-session-fs.js';

const path = '/sessions/test.head.json', tmp = `${path}.${process.pid}.tmp`, rows = '/sessions/test.rows.ndjson';
function fixture() {
  const fake = fakeSessionFs(), events: string[] = [];
  let fail: ((event: string) => boolean) | undefined;
  const event = (e: string) => { events.push(e); if (fail?.(e)) throw new Error('Injected storage failure'); };
  fake.files.set(path, 'before'); fake.files.set(rows, 'row\n');
  const fs: SessionFilesFs = { ...fake.fs,
    writeExclusive(p, data) { event('exclusive:' + p); if (fake.files.has(p)) throw new Error('EEXIST'); fake.fs.writeText(p, data); },
    syncFile(p) { event('sync-file:' + p); if (!fake.files.has(p)) throw new Error('ENOENT'); },
    syncDirectory(p) { event('sync-dir:' + p); },
    rename(from, to) { event('rename-before'); fake.fs.rename(from, to); event('rename-after'); },
  };
  return { fake, fs, events, fail: (predicate?: (event: string) => boolean) => { fail = predicate; } };
}

test('Q&A acknowledgement follows durable publication and directory synchronization', () => {
  const f = fixture();
  publishQaHead(f.fs, path, 'before', 'after', { rows: [rows], owns: () => { assert.equal(f.fake.files.get(path), 'before'); return true; } });
  assert.equal(f.fake.files.get(path), 'after');
  assert.deepEqual(f.events, ['sync-file:' + path, 'sync-dir:/sessions', 'sync-dir:/', 'sync-file:' + rows, 'exclusive:' + tmp, 'sync-file:' + tmp, 'rename-before', 'rename-after', 'sync-file:' + path, 'sync-dir:/sessions', 'sync-dir:/']);
  assert.equal(f.fake.files.has(tmp), false);
  const replacementOps = f.fake.ops('writeText', 'appendText', 'rename', 'truncate', 'remove');
  assert.equal(replacementOps.filter(c => c.path === path && c.op !== 'rename').length, 0, 'never overwrite/truncate canonical bytes in place');
  const before = [...f.events]; syncQaHead(f.fs, path, 'after');
  assert.deepEqual(f.events.slice(before.length), ['sync-file:' + path, 'sync-dir:/sessions', 'sync-dir:/']);
  assert.equal(f.fake.ops('rename').length, 1, 'settling durability never republishes');
});

test('publication-stage failures distinguish definite refusal from uncertainty', () => {
  for (const point of ['sync-file:' + path, 'sync-dir:/sessions', 'sync-dir:/', 'sync-file:' + rows, 'exclusive:' + tmp, 'sync-file:' + tmp]) {
    const f = fixture(); f.fail(event => event === point);
    assert.throws(() => publishQaHead(f.fs, path, 'before', 'after', { rows: [rows] }), QaStorageRefused);
    assert.equal(f.fake.files.get(path), 'before'); assert.equal(f.fake.files.has(tmp), false);
    assert.equal(f.fake.ops('rename').length, 0);
  }
  for (const point of ['rename-before', 'rename-after', 'sync-file:' + path, 'sync-dir:/sessions', 'sync-dir:/']) {
    const f = fixture(); f.fail(event => event === point && (point.startsWith('rename') || f.events.includes('rename-after')));
    assert.throws(() => publishQaHead(f.fs, path, 'before', 'after'), QaPublicationUncertain);
    assert.equal(f.fake.files.get(path), point === 'rename-before' ? 'before' : 'after');
    assert.equal(f.fake.ops('rename').length, point === 'rename-before' ? 0 : 1, 'no rollback or second publish');
    f.fail(); syncQaHead(f.fs, path, f.fake.files.get(path)!);
  }
  const orphan = fixture(); orphan.fake.files.set(tmp, 'old orphan');
  assert.throws(() => publishQaHead(orphan.fs, path, 'before', 'after'), QaStorageRefused);
  assert.equal(orphan.fake.files.get(tmp), 'old orphan', 'an EEXIST temp is not owned by this call');
  assert.equal(orphan.fake.files.get(path), 'before');
  const unowned = fixture();
  assert.throws(() => publishQaHead(unowned.fs, path, 'before', 'after', { owns: () => false }), e => e instanceof QaStorageRefused && e.reason === 'not-owner');
  assert.equal(unowned.fake.files.get(path), 'before'); assert.equal(unowned.fake.files.has(tmp), false);
  const unavailable = fixture(), fs = { ...unavailable.fs }; delete fs.syncDirectory;
  assert.throws(() => publishQaHead(fs, path, 'before', 'after'), e => e instanceof QaStorageRefused && e.reason === 'unsupported');
  assert.deepEqual(unavailable.events, []);
  const changed = fixture(); changed.fake.files.set(path, 'external');
  assert.throws(() => syncQaHead(changed.fs, path, 'before'), QaPublicationUncertain);
  assert.equal(changed.fake.files.get(path), 'external'); assert.deepEqual(changed.events, []);
});

/**
 * Story E20261211a21e8a34:S001 t5 — a session with Q&A state keeps its protections when its
 * history is read in chunks, and holds no row but the Q&A ones while the save checks run.
 *
 *   npx tsx --test --test-force-exit src/chat/__tests__/qa-session-chunked.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createFileChatSessionStore, sessionPaths } from '../session-file-store.js';
import type { SessionFilesFs } from '../session-file-store.js';
import { ROW_READ_CHUNK } from '../session-row-reader.js';
import { QaSessionWriteRefused } from '../qa-session-guards.js';
import type { ChatSession, TranscriptEntry } from '../session-store.js';
import { boundLog, releaseRows } from '../session-index.js';
import type { SegmentedLog } from '../segmented-log.js';
import { fakeSessionFs } from './fake-session-fs.js';
import { qaPending, qaScope, qaState } from './qa-session-fixture.js';

test('a session with Q&A state keeps its protections when rows are read in chunks', () => {
  const locks = mkdtempSync(join(tmpdir(), 'insrc-qa-chunked-'));
  try {
    const root = '/sessions';
    const fake = fakeSessionFs();
    const reads: { path: string; length: number }[] = [];
    const fs: SessionFilesFs = {
      ...fake.fs,
      writeExclusive(path, data) { if (fake.files.has(path)) throw new Error('EEXIST'); fake.fs.writeText(path, data); },
      syncFile() {}, syncDirectory() {},
      readBytes(path, offset, length) { reads.push({ path, length }); return fake.fs.readBytes(path, offset, length); },
    };
    const make = () => createFileChatSessionStore({ root, lockRoot: locks, fs, repoKey: qaScope.repoKey, genId: () => qaScope.sessionId });
    const first = make();
    const held = first.create('codex');
    // About 2.5 MB of history, longer than one chunk of reading.
    const filler = (n: number): TranscriptEntry[] => Array.from({ length: n }, (_, i) => ({ role: 'user', text: `row ${i} ${'x'.repeat(1000)}`, at: held.createdAt }));
    held.transcript.push(...filler(2500));
    first.save(held);
    const paths = sessionPaths(root, held.id);
    // The Q&A reference row committed in the middle of the history, as the host writes it.
    const record = qaPending();
    const anchor = { role: 'qa', at: '2026-12-07T00:00:00.000Z', identity: record.identity, requestSnapshot: record.request };
    const lines = fake.files.get(paths.rows)!.split('\n');
    lines.splice(700, 0, JSON.stringify(anchor));
    fake.files.set(paths.rows, lines.join('\n'));
    const head = JSON.parse(fake.files.get(paths.head)!) as Record<string, unknown>;
    head['rows'] = 2501;
    delete head['checkpoint'];
    head['qaState'] = qaState([record]);
    fake.files.set(paths.head, JSON.stringify(head));
    assert.ok(fake.files.get(paths.rows)!.length > 2 * ROW_READ_CHUNK, 'the history spans several chunks');

    const store = make();
    const loaded = store.get(held.id)!;
    assert.equal(loaded.transcript.length, 2501);

    // A stale ordinary snapshot that predates the anchor: the committed anchor is restored, in its place in the file.
    const stale: ChatSession = { ...structuredClone({ ...loaded, transcript: [] }), transcript: filler(2500) };
    stale.title = 'changed from an old view';
    fake.clear(); reads.length = 0;
    store.save(stale);
    assert.equal(fake.ops('readText').filter((c) => c.path === paths.rows).length, 0, 'the history was never read as one text');
    assert.ok(reads.filter((r) => r.path === paths.rows).every((r) => r.length <= ROW_READ_CHUNK), 'every read of the history is at most one chunk');
    assert.ok(reads.filter((r) => r.path === paths.rows).length >= 3, 'the history was read in several chunks');
    const kept = store.get(held.id)!;
    assert.equal(kept.transcript.filter((r) => r.role === 'qa').length, 1);
    assert.equal(kept.transcript.findIndex((r) => r.role === 'qa'), 700, 'the anchor kept its place');
    assert.equal(kept.title, 'changed from an old view');

    // A write that adds an anchor the history does not hold is refused, and changes nothing.
    const forged: ChatSession = { ...structuredClone({ ...kept, transcript: [] }), transcript: [...kept.transcript, { ...anchor, identity: { ...anchor.identity, originTurnId: 'forged-turn' } } as unknown as TranscriptEntry] };
    const before = fake.files.get(paths.rows);
    fake.clear();
    assert.throws(() => store.save(forged), QaSessionWriteRefused);
    assert.equal(fake.files.get(paths.rows), before);
    assert.deepEqual(fake.ops('writeText', 'appendText', 'rename', 'truncate', 'remove'), []);

    // A replay cut that would drop the committed anchor is refused as before.
    const cutThrough: ChatSession = { ...structuredClone({ ...kept, transcript: [] }), transcript: filler(10) };
    assert.throws(() => store.save(cutThrough, { replaceFrom: 5 }), QaSessionWriteRefused);
    assert.equal(fake.files.get(paths.rows), before);
  } finally {
    rmSync(locks, { recursive: true, force: true });
  }
});

test('a session with Q&A state read by segment keeps its view through a save and holds at most four older segments', () => {
  const locks = mkdtempSync(join(tmpdir(), 'insrc-qa-segmented-'));
  try {
    const root = '/sessions';
    const fake = fakeSessionFs();
    const fs: SessionFilesFs = {
      ...fake.fs,
      writeExclusive(path, data) { if (fake.files.has(path)) throw new Error('EEXIST'); fake.fs.writeText(path, data); },
      syncFile() {}, syncDirectory() {},
    };
    const make = () => createFileChatSessionStore({ root, lockRoot: locks, fs, repoKey: qaScope.repoKey, genId: () => qaScope.sessionId });
    const first = make();
    const held = first.create('codex');
    const filler = (n: number, from = 0): TranscriptEntry[] => Array.from({ length: n }, (_, i) => ({ role: 'user', text: `row ${from + i}`, at: held.createdAt }));
    held.transcript.push(...filler(300));
    first.save(held);
    const paths = sessionPaths(root, held.id);
    const record = qaPending();
    const anchor = { role: 'qa', at: '2026-12-07T00:00:00.000Z', identity: record.identity, requestSnapshot: record.request };
    const lines = fake.files.get(paths.rows)!.split('\n');
    lines.splice(50, 0, JSON.stringify(anchor));
    fake.files.set(paths.rows, lines.join('\n'));
    const head = JSON.parse(fake.files.get(paths.head)!) as Record<string, unknown>;
    head['rows'] = 301;
    delete head['checkpoint'];
    head['qaState'] = qaState([record]);
    fake.files.set(paths.head, JSON.stringify(head));

    const store = make();
    const loaded = store.get(held.id)!;
    const view = boundLog(loaded.transcript) as SegmentedLog;
    assert.ok(view !== undefined, 'a long Q&A session is read by segment');
    // Rows appended without a save: unsaved segments pile up, and the session asks to be saved before passing four.
    let most = 0;
    for (let i = 0; i < 700; i++) { loaded.transcript.push(...filler(1, 1000 + i)); most = Math.max(most, view.heldSegments().filter((s) => s !== view.segmentCount - 1).length); }
    assert.ok(most <= 4, `at most four older segments were held (saw ${most})`);
    assert.ok(boundLog(loaded.transcript) !== undefined, 'the view survived the saves');
    assert.equal(loaded.transcript.length, 1001);
    assert.equal(loaded.transcript.filter((r) => r.role === 'qa').length, 1);
    // A hidden session keeps only its current buffer once saved.
    releaseRows(loaded.transcript);
    store.save(loaded);
    assert.ok(boundLog(loaded.transcript) !== undefined, 'a save of a Q&A session keeps the view');
    assert.deepEqual(view.heldSegments().filter((s) => s !== view.segmentCount - 1), []);
  } finally {
    rmSync(locks, { recursive: true, force: true });
  }
});

test('a hidden short Q&A session that grows past one buffer during a save keeps only its current buffer', () => {
  const locks = mkdtempSync(join(tmpdir(), 'insrc-qa-hidden-'));
  try {
    const root = '/sessions';
    const fake = fakeSessionFs();
    const fs: SessionFilesFs = {
      ...fake.fs,
      writeExclusive(path, data) { if (fake.files.has(path)) throw new Error('EEXIST'); fake.fs.writeText(path, data); },
      syncFile() {}, syncDirectory() {},
    };
    const make = () => createFileChatSessionStore({ root, lockRoot: locks, fs, repoKey: qaScope.repoKey, genId: () => qaScope.sessionId });
    const first = make();
    const held = first.create('codex');
    const filler = (n: number, from = 0): TranscriptEntry[] => Array.from({ length: n }, (_, i) => ({ role: 'user', text: `row ${from + i}`, at: held.createdAt }));
    held.transcript.push(...filler(50));
    first.save(held);
    const paths = sessionPaths(root, held.id);
    const head = JSON.parse(fake.files.get(paths.head)!) as Record<string, unknown>;
    delete head['checkpoint'];
    head['qaState'] = qaState([qaPending()]);
    fake.files.set(paths.head, JSON.stringify(head));

    const store = make();
    const loaded = store.get(held.id)!;
    assert.equal(boundLog(loaded.transcript), undefined, 'short: an array');
    releaseRows(loaded.transcript);
    loaded.transcript.push(...filler(200, 50));
    store.save(loaded);
    const view = boundLog(loaded.transcript) as SegmentedLog;
    assert.ok(view !== undefined, 'the grown session is read by segment');
    assert.deepEqual(view.heldSegments(), [view.segmentCount - 1], 'and still keeps only its current buffer');
  } finally {
    rmSync(locks, { recursive: true, force: true });
  }
});

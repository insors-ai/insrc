/**
 * Story E20261211a21e8a34:S001 t4 — saving against a checkpoint, on real files.
 *
 *   npx tsx --test --test-force-exit src/chat/__tests__/session-checkpoint.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileChatSessionStore, HEAD_SUFFIX, nodeSessionFilesFs, REPLAY_BACKUP_SUFFIX, ROWS_SUFFIX, type SessionFilesFs } from '../session-file-store.js';
import { activateRows } from '../session-index.js';
import { rowHash } from '../session-checkpoint.js';
import { sessionFileName } from '../session-output.js';
import type { ChatSession, TranscriptEntry } from '../session-store.js';

const say = (text: string): TranscriptEntry => ({ role: 'user', text, at: '2026-12-01T00:00:00.000Z' });
const many = (n: number, tag = 'row'): TranscriptEntry[] => Array.from({ length: n }, (_, i) => say(`${tag} ${i} ${'x'.repeat(40)}`));
const line = (row: TranscriptEntry): string => `${JSON.stringify(row)}\n`;
const lines = (rows: readonly TranscriptEntry[]): string => rows.map(line).join('');

interface Call { readonly op: string; readonly path: string; readonly offset?: number; readonly length?: number; readonly to?: string; readonly got?: number }

/** The real file system, recording what is done to it and able to fail one call. */
function recording(): { fs: SessionFilesFs; calls: Call[]; failOn: ((call: Call) => Error | undefined) | undefined; clear(): void } {
  const calls: Call[] = [];
  const control = { fs: undefined as unknown as SessionFilesFs, calls, failOn: undefined as ((call: Call) => Error | undefined) | undefined, clear: () => { calls.length = 0; } };
  const note = (call: Call): void => { calls.push(call); const error = control.failOn?.(call); if (error !== undefined) throw error; };
  control.fs = {
    ...nodeSessionFilesFs,
    readText: (path) => { note({ op: 'readText', path }); return nodeSessionFilesFs.readText(path); },
    readBytes: (path, offset, length) => {
      const bytes = nodeSessionFilesFs.readBytes(path, offset, length);
      note({ op: 'readBytes', path, offset, length, got: bytes?.length ?? 0 });
      return bytes;
    },
    writeText: (path, data) => { note({ op: 'writeText', path }); nodeSessionFilesFs.writeText(path, data); },
    appendText: (path, data) => { note({ op: 'appendText', path }); nodeSessionFilesFs.appendText(path, data); },
    copyRange: (source, dest, from, to) => { note({ op: 'copyRange', path: source, to: dest }); return nodeSessionFilesFs.copyRange(source, dest, from, to); },
    rename: (from, to) => { note({ op: 'rename', path: from, to }); nodeSessionFilesFs.rename(from, to); },
    truncate: (path, bytes) => { note({ op: 'truncate', path }); nodeSessionFilesFs.truncate(path, bytes); },
  };
  return control;
}

function withRoot<T>(body: (root: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-checkpoint-'));
  try { return body(join(dir, 'sessions')); } finally { rmSync(dir, { recursive: true, force: true }); }
}

const filesOf = (root: string, s: ChatSession): { rows: string; head: string; backup: string } => {
  const base = join(root, sessionFileName(s.id));
  return { rows: `${base}${ROWS_SUFFIX}`, head: `${base}${HEAD_SUFFIX}`, backup: `${base}${REPLAY_BACKUP_SUFFIX}` };
};
const headOn = (path: string): { rows: number; checkpoint?: { rows: number; bytes: number; lastRowHash: string } } => JSON.parse(readFileSync(path, 'utf8')) as never;
const bytesReadFrom = (calls: readonly Call[], path: string): number => calls.filter((c) => c.op === 'readBytes' && c.path === path).reduce((n, c) => n + (c.got ?? 0), 0);

test('an ordinary save appends only rows after the checkpoint without any earlier row in memory', () => {
  withRoot((root) => {
    const rec = recording();
    const store = createFileChatSessionStore({ root, fs: rec.fs });
    const s = store.draft('claude');
    const stored = many(500);
    s.transcript.push(...stored);
    store.save(s);
    const f = filesOf(root, s);
    const before = readFileSync(f.rows, 'utf8');
    assert.equal(before, lines(stored));
    assert.deepEqual(headOn(f.head).checkpoint, { rows: 500, bytes: Buffer.byteLength(before), lastRowHash: rowHash(JSON.stringify(stored[499])) });

    // Nothing earlier is in memory any more: reading any of the first 500 rows fails.
    for (let i = 0; i < 500; i++) Object.defineProperty(s.transcript, i, { get() { throw new Error(`row ${i} was read`); }, configurable: true });
    const fresh = [say('new 1'), say('new 2')];
    s.transcript.push(...fresh);
    rec.clear();
    store.save(s);

    assert.equal(readFileSync(f.rows, 'utf8'), before + lines(fresh), 'the file is what it was, then only the new rows');
    assert.deepEqual(rec.calls.filter((c) => c.path === f.rows).map((c) => c.op), ['appendText'], 'the rows file is only appended to: not read, not rewritten, not copied');
    assert.equal(rec.calls.filter((c) => c.op === 'copyRange' || c.op === 'truncate').length, 0);
    const after = readFileSync(f.rows, 'utf8');
    assert.deepEqual(headOn(f.head).checkpoint, { rows: 502, bytes: Buffer.byteLength(after), lastRowHash: rowHash(JSON.stringify(fresh[1])) }, 'the checkpoint moved past the new rows');
    assert.equal(headOn(f.head).rows, 502);
    assert.equal(statSync(f.rows).size, Buffer.byteLength(after));
  });
});

test('a failed save keeps the checkpoint and the pending rows', () => {
  withRoot((root) => {
    const rec = recording();
    const store = createFileChatSessionStore({ root, fs: rec.fs });
    const s = store.draft('claude');
    s.transcript.push(...many(3));
    store.save(s);
    const f = filesOf(root, s);
    const headBefore = readFileSync(f.head, 'utf8');
    const rowsBefore = readFileSync(f.rows, 'utf8');

    const pending = [say('pending 1'), say('pending 2')];
    s.transcript.push(...pending);
    rec.failOn = (call) => (call.op === 'appendText' && call.path === f.rows ? new Error('disk full') : undefined);
    assert.throws(() => store.save(s), /disk full/);
    rec.failOn = undefined;
    assert.equal(readFileSync(f.head, 'utf8'), headBefore, 'the checkpoint in the head did not move');
    assert.equal(readFileSync(f.rows, 'utf8'), rowsBefore, 'no row was written');
    assert.deepEqual(s.transcript.slice(3), pending, 'the pending rows are still held in full');

    // A head that cannot be written after the rows were: the rows are on disk once, and are not appended again.
    rec.failOn = (call) => (call.op === 'rename' && call.to === f.head ? new Error('head refused') : undefined);
    assert.throws(() => store.save(s), /head refused/);
    rec.failOn = undefined;
    assert.equal(readFileSync(f.rows, 'utf8'), rowsBefore + lines(pending));
    s.transcript.push(say('later'));
    store.save(s);
    assert.equal(readFileSync(f.rows, 'utf8'), rowsBefore + lines([...pending, say('later')]), 'every row once: none lost, none repeated');
    const checkpoint = headOn(f.head).checkpoint!;
    assert.deepEqual([checkpoint.rows, checkpoint.bytes], [6, statSync(f.rows).size]);
    assert.equal(createFileChatSessionStore({ root }).get(s.id)!.transcript.length, 6);
  });
});

test('a half-written last row is not counted and is cut before the next append', () => {
  withRoot((root) => {
    for (const reader of ['the same store instance', 'a new store instance'] as const) {
      const rec = recording();
      const store = createFileChatSessionStore({ root: join(root, reader.replace(/ /g, '-')), fs: rec.fs });
      const s = store.draft('claude');
      s.transcript.push(...many(3));
      store.save(s);
      const f = filesOf(join(root, reader.replace(/ /g, '-')), s);
      const whole = readFileSync(f.rows, 'utf8');
      // A process stopped while appending a row: the file ends in half of a line.
      appendFileSync(f.rows, '{"role":"user","text":"half of a ro');
      const warns: string[] = [];

      const writer = reader === 'the same store instance' ? store : createFileChatSessionStore({ root: join(root, reader.replace(/ /g, '-')), fs: rec.fs, logger: { warn: (m) => warns.push(m) } });
      const held = reader === 'the same store instance' ? s : writer.get(s.id)!;
      assert.equal(held.transcript.length, 3, 'the half row is not a row');
      assert.equal(headOn(f.head).rows, 3, 'and is not counted in the head');
      held.transcript.push(say('after the stop'));
      writer.save(held);
      assert.equal(readFileSync(f.rows, 'utf8'), whole + line(say('after the stop')), `${reader}: the half row was cut and the new row appended on a clean line`);
      assert.deepEqual(headOn(f.head).checkpoint, { rows: 4, bytes: statSync(f.rows).size, lastRowHash: rowHash(JSON.stringify(say('after the stop'))) });
      assert.equal(createFileChatSessionStore({ root: join(root, reader.replace(/ /g, '-')) }).get(s.id)!.transcript.length, 4);
    }
  });
});

test('rows appended by another store instance are neither lost nor duplicated', () => {
  withRoot((root) => {
    const recA = recording();
    const a = createFileChatSessionStore({ root, fs: recA.fs });
    const b = createFileChatSessionStore({ root });
    const mine = a.draft('claude');
    mine.transcript.push(...many(400));
    a.save(mine);
    const f = filesOf(root, mine);
    const theirs = b.get(mine.id)!;
    assert.equal(theirs.transcript.length, 400);

    // The other instance appends two rows, and a row both instances will try to write.
    const shared = say('written by both');
    theirs.transcript.push(say('other 1'), say('other 2'), shared);
    b.save(theirs);
    // This instance adds its own rows, including the shared one.
    mine.transcript.push(say('mine 1'), shared);
    recA.clear();
    a.save(mine);
    const expected = [...many(400), say('other 1'), say('other 2'), shared, say('mine 1')];
    assert.equal(readFileSync(f.rows, 'utf8'), lines(expected), 'every row exactly once, in the order it reached the file');
    assert.equal(headOn(f.head).rows, 404);
    // It read only what follows its checkpoint (and the one row the checkpoint ends on), not the file.
    const size = statSync(f.rows).size;
    assert.ok(bytesReadFrom(recA.calls, f.rows) < size / 5, `read ${bytesReadFrom(recA.calls, f.rows)} of ${size} bytes`);
    assert.ok(recA.calls.every((c) => c.op !== 'writeText' || c.path !== f.rows), 'the file was not rewritten');

    // The same instance goes on: the rows it lacks are not lost on its next save either.
    mine.transcript.push(say('mine 2'));
    a.save(mine);
    assert.equal(readFileSync(f.rows, 'utf8'), lines([...expected, say('mine 2')]));
    assert.equal(createFileChatSessionStore({ root }).get(mine.id)!.transcript.length, 405);
    assert.equal(headOn(f.head).rows, 405);
  });
});

test('a replay cut in an older segment yields the same file a full rewrite would', () => {
  withRoot((root) => {
    const original = many(300);
    const replacement = [say('replayed 1'), say('replayed 2'), say('replayed 3')];
    const cut = 120;
    const expected = lines([...original.slice(0, cut), ...replacement]);

    for (const variant of ['rows as the file holds them', 'earlier rows altered in memory'] as const) {
      const dir = join(root, variant.replace(/ /g, '-'));
      const rec = recording();
      const store = createFileChatSessionStore({ root: dir, fs: rec.fs });
      const s = store.draft('claude');
      s.transcript.push(...original);
      store.save(s);
      const f = filesOf(dir, s);
      // The cut: rows from `cut` on are replaced.
      s.transcript.length = cut;
      s.transcript.push(...replacement);
      // A copy of the rows in memory that no longer matches the file before the boundary row: the file's own bytes must be the source.
      if (variant === 'earlier rows altered in memory') { s.transcript = [...s.transcript]; for (let i = 0; i < cut - 1; i++) s.transcript[i] = say(`altered ${i}`); }
      rec.clear();
      store.save(s, { replaceFrom: cut });

      assert.equal(readFileSync(f.rows, 'utf8'), expected, `${variant}: the file is the one a full rewrite makes`);
      const ops = rec.calls.filter((c) => c.op === 'copyRange').map((c) => c.path);
      assert.ok(ops.includes(f.rows), 'the kept rows were copied from the old file by bytes');
      const head = headOn(f.head);
      assert.equal(head.rows, cut + replacement.length);
      assert.deepEqual(head.checkpoint, { rows: cut + replacement.length, bytes: Buffer.byteLength(expected), lastRowHash: rowHash(JSON.stringify(replacement[2])) });
      assert.equal(createFileChatSessionStore({ root: dir }).get(s.id)!.transcript.length, cut + replacement.length);
      assert.throws(() => readFileSync(f.backup), /ENOENT/, 'the backup is gone once the head is published');
    }

    // A cut whose boundary row the file does not hold is not trusted: every row is written from memory.
    const dir = join(root, 'boundary-differs');
    const store = createFileChatSessionStore({ root: dir });
    const s = store.draft('claude');
    s.transcript.push(...original);
    store.save(s);
    s.transcript = [...s.transcript];
    s.transcript.length = cut;
    s.transcript[cut - 1] = say('a row the file does not hold');
    s.transcript.push(...replacement);
    store.save(s, { replaceFrom: cut });
    assert.equal(readFileSync(filesOf(dir, s).rows, 'utf8'), lines(s.transcript));
  });
});

test('a file rewritten by another writer is detected and re-indexed', () => {
  withRoot((root) => {
    const rec = recording();
    const store = createFileChatSessionStore({ root, fs: rec.fs });
    const s = store.draft('claude');
    const stored = many(300);
    s.transcript.push(...stored);
    store.save(s);
    activateRows(s.transcript); // a chat on screen still holds the segment before its current one
    const f = filesOf(root, s);

    // Another writer replaces the rows file: the last row is different, and another row follows it.
    const rewritten = [...stored.slice(0, 299), say('rewritten last row ' + 'y'.repeat(80)), say('added by the other writer')];
    writeFileSync(f.rows, lines(rewritten));
    s.transcript.push(say('mine'));
    rec.clear();
    store.save(s);

    // The row at the checkpoint no longer has the recorded hash: the file was read afresh, from its start.
    assert.ok(rec.calls.some((c) => c.op === 'readBytes' && c.path === f.rows && c.offset === 0), 'read from the start of the file');
    assert.ok(bytesReadFrom(rec.calls, f.rows) >= statSync(f.rows).size - 200, 'the whole file was read');
    // Nothing the other writer wrote is lost, and what only this instance held is appended once.
    assert.equal(readFileSync(f.rows, 'utf8'), lines([...rewritten, stored[299]!, say('mine')]));
    const reread = createFileChatSessionStore({ root }).get(s.id)!;
    assert.equal(reread.transcript.length, 303);
    assert.deepEqual(headOn(f.head).checkpoint, { rows: 303, bytes: statSync(f.rows).size, lastRowHash: rowHash(JSON.stringify(say('mine'))) });
  });
});

test('rows appended by another store instance are neither lost nor duplicated when it rewrote the file shorter', () => {
  withRoot((root) => {
    const a = createFileChatSessionStore({ root });
    const b = createFileChatSessionStore({ root });
    const mine = a.draft('claude');
    mine.transcript.push(...many(50), say('a long row ' + 'z'.repeat(2000)));
    a.save(mine);
    const sizeBefore = statSync(filesOf(root, mine).rows).size;
    const theirs = b.get(mine.id)!;
    // The other instance cuts the long row away and writes a short one in its place.
    theirs.transcript.length = 50;
    theirs.transcript.push(say('short'));
    b.save(theirs, { replaceFrom: 50 });
    const f = filesOf(root, mine);
    assert.ok(statSync(f.rows).size < sizeBefore - 1500, 'the file is shorter than this instance left it');
    mine.transcript.push(say('mine after'));
    a.save(mine);
    const text = readFileSync(f.rows, 'utf8');
    assert.ok(text.includes(JSON.stringify(say('short'))), "the other writer's row is still in the file");
    assert.equal(text.split(JSON.stringify(say('mine after'))).length - 1, 1, 'and this one is written once');
    assert.equal(createFileChatSessionStore({ root }).get(mine.id)!.transcript.filter((r) => r.text === 'short').length, 1);
  });
});

test('an interrupted replay cut restores from the backup', () => {
  withRoot((root) => {
    const rec = recording();
    const store = createFileChatSessionStore({ root, fs: rec.fs });
    const s = store.draft('claude');
    const original = many(200);
    s.transcript.push(...original);
    store.save(s);
    const f = filesOf(root, s);
    const rowsBefore = readFileSync(f.rows, 'utf8');
    const headBefore = readFileSync(f.head, 'utf8');

    // A replay cut whose head never publishes: the new rows file is in place, the backup holds the old one.
    s.transcript.length = 80;
    s.transcript.push(say('replayed'));
    rec.failOn = (call) => (call.op === 'rename' && call.to === f.head ? new Error('stopped before the head committed') : undefined);
    assert.throws(() => store.save(s, { replaceFrom: 80 }), /stopped before the head committed/);
    rec.failOn = undefined;
    assert.equal(readFileSync(f.rows, 'utf8'), lines([...original.slice(0, 80), say('replayed')]), 'the cut file is in place');
    assert.equal(readFileSync(f.head, 'utf8'), headBefore, 'the head still describes the old file');
    assert.ok(readFileSync(f.backup).length > rowsBefore.length, 'the backup holds the head digest and the old rows');

    // A reader that meets it sees what the head committed: the old rows, read from the backup.
    const reader = createFileChatSessionStore({ root, fs: rec.fs });
    const seen = reader.get(s.id)!;
    assert.equal(seen.transcript.length, 200);
    assert.deepEqual(seen.transcript, original);

    // The next save restores the rows file from the backup, then goes on from the restored rows.
    rec.clear();
    seen.transcript.push(say('after the restore'));
    reader.save(seen);
    assert.ok(rec.calls.some((c) => c.op === 'copyRange' && c.path === f.backup), 'restored by copying the backup\'s bytes');
    assert.equal(readFileSync(f.rows, 'utf8'), rowsBefore + line(say('after the restore')));
    assert.throws(() => readFileSync(f.backup), /ENOENT/);
    const checkpoint = headOn(f.head).checkpoint!;
    assert.deepEqual([checkpoint.rows, checkpoint.bytes], [201, statSync(f.rows).size]);
  });
});

test('an off-screen chat whose file another writer rewrote saves no hole, only the rows it still holds', () => {
  withRoot((root) => {
    const store = createFileChatSessionStore({ root });
    const s = store.draft('claude');
    const stored = many(300);
    s.transcript.push(...stored);
    store.save(s);
    const f = filesOf(root, s);
    const rewritten = [...stored.slice(0, 299), say('rewritten last row ' + 'y'.repeat(80)), say('added by the other writer')];
    writeFileSync(f.rows, lines(rewritten));
    s.transcript.push(say('mine'));
    store.save(s);
    assert.equal(readFileSync(f.rows, 'utf8'), lines([...rewritten, say('mine')]));
    assert.deepEqual([...s.transcript.slice(295)], [...rewritten, say('mine')].slice(295), 'the view reads the file as it is now');
    assert.equal(createFileChatSessionStore({ root }).get(s.id)!.transcript.length, 302);
  });
});

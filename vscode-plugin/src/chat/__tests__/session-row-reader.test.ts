/**
 * Story E20261211a21e8a34:S001 t3 — a history file read in chunks.
 *
 *   npx tsx --test --test-force-exit src/chat/__tests__/session-row-reader.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileChatSessionStore, HEAD_SUFFIX, nodeSessionFilesFs, parseRows, readRows, REPLAY_BACKUP_SUFFIX, ROWS_SUFFIX, type SessionFilesFs } from '../session-file-store.js';
import { BACKUP_ROWS_FROM, backupHeadHash, fileDigest, headDigest } from '../session-row-backup.js';
import { committedLines, inspectLines, ROW_READ_CHUNK, type RowPosition } from '../session-row-reader.js';
import { sessionFileName } from '../session-output.js';
import type { TranscriptEntry } from '../session-store.js';
import { fakeSessionFs } from './fake-session-fs.js';
import { history } from './transcript-fixtures.js';

const say = (text: string): TranscriptEntry => ({ role: 'user', text, at: 't' });
const line = (row: TranscriptEntry): string => `${JSON.stringify(row)}\n`;

function withDir<T>(body: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-row-reader-'));
  try { return body(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** What the store has always made of a file's text: the rule worked out line by line, with no chunks. */
function reference(text: string): { rows: TranscriptEntry[]; bytes: number; torn: boolean; skipped: number } {
  const lines = text.split('\n');
  const tail = lines.pop() ?? '';
  const rows: TranscriptEntry[] = [];
  let skipped = 0;
  let lastBad = false;
  lines.forEach((l, i) => {
    try { rows.push(JSON.parse(l) as TranscriptEntry); } catch { if (i === lines.length - 1) lastBad = true; else skipped++; }
  });
  let keep = text.length - tail.length;
  if (lastBad) keep -= (lines[lines.length - 1] ?? '').length + 1;
  return { rows, bytes: Buffer.byteLength(text.slice(0, keep), 'utf8'), torn: keep !== text.length, skipped };
}

const CHUNKS = [1, 2, 3, 7, 64, ROW_READ_CHUNK];

test('an existing history file opens unchanged and every row can be read back equal', () => {
  withDir((dir) => {
    for (const seed of [2, 9, 31]) {
      const root = join(dir, `s${seed}`);
      // A history written by the store as it is today: unicode, a row that holds a newline, a row longer than a chunk.
      const rows: TranscriptEntry[] = [
        ...history(seed, 150),
        say('ünïcödé ✓ 日本語 😀 and a\nnewline'),
        say('x'.repeat(5000)),
        ...history(seed + 100, 30),
      ];
      const writer = createFileChatSessionStore({ root });
      const draft = writer.draft('claude');
      draft.transcript.push(...rows);
      writer.save(draft);
      const file = join(root, `${sessionFileName(draft.id)}${ROWS_SUFFIX}`);
      const head = join(root, `${sessionFileName(draft.id)}${HEAD_SUFFIX}`);
      const before = [readFileSync(file), readFileSync(head), statSync(file).mtimeMs];

      // Opened by a new store: the same session, rows equal and in order.
      const opened = createFileChatSessionStore({ root }).get(draft.id)!;
      assert.deepEqual([...opened.transcript], rows);
      assert.deepEqual([readFileSync(file), readFileSync(head), statSync(file).mtimeMs], before, 'opening changes neither file');

      // Every row, read back alone from the position given for it, equals the row in the file.
      for (const chunkBytes of CHUNKS) {
        const seen: Array<[TranscriptEntry, RowPosition]> = [];
        const scan = parseRows(nodeSessionFilesFs, file, { fromByte: 0 }, (row, at) => { seen.push([row, at]); }, { chunkBytes });
        assert.deepEqual(seen.map(([row]) => row), rows, `chunk ${chunkBytes}: all rows, in order`);
        assert.deepEqual([scan.rows, scan.bytes, scan.torn], [rows.length, readFileSync(file).length, false]);
        for (const [row, at] of seen) {
          const bytes = nodeSessionFilesFs.readBytes(file, at.byte, at.length)!;
          assert.deepEqual(JSON.parse(Buffer.from(bytes).toString('utf8')), row, 'the row at its position');
        }
        // Positions tile the file: each line starts where the previous one's newline ended.
        let next = 0;
        for (const [, at] of seen) { assert.equal(at.byte, next); next = at.byte + at.length + 1; }
        assert.equal(next, readFileSync(file).length);
      }
    }
  });
});

test('torn and damaged lines are handled as before', () => {
  const a = line(say('a')), b = line(say('b')), c = line(say('c é'));
  const cases: Array<[string, string]> = [
    ['an empty file', ''],
    ['one row', a],
    ['two identical rows are two rows', a + a],
    ['a last line with no newline, though it is JSON', a + b.trimEnd()],
    ['a last line cut in half', a + b + c.slice(0, 9)],
    ['a last complete line that is not JSON', a + b + 'garbage\n'],
    ['a last complete line that is not JSON, then an incomplete one', a + 'garbage\n' + c.slice(0, 5)],
    ['a line in the middle that is not JSON', a + 'garbage\n' + b],
    ['a blank line in the middle', a + '\n' + b],
    ['a blank last line', a + b + '\n'],
    ['only a newline', '\n'],
    ['a row with multi-byte characters, then an incomplete one that ends in one', c + b + '{"role":"user","text":"é日'],
    ['two bad lines in a row, then a good one', a + 'x\ny\n' + b],
    ['two bad lines at the end', a + b + 'x\ny\n'],
  ];
  withDir((dir) => {
    cases.forEach(([name, text], n) => {
      const want = reference(text);
      for (const chunkBytes of CHUNKS) {
        const file = join(dir, `case${n}-${chunkBytes}.rows`);
        writeFileSync(file, text);
        const warns: string[] = [];
        const rows: TranscriptEntry[] = [];
        const scan = parseRows(nodeSessionFilesFs, file, { fromByte: 0 }, (row) => { rows.push(row); }, { chunkBytes, log: { warn: (m) => warns.push(m) } });
        assert.deepEqual(rows, want.rows, `${name} @${chunkBytes}: rows`);
        assert.deepEqual([scan.rows, scan.bytes, scan.torn], [want.rows.length, want.bytes, want.torn], `${name} @${chunkBytes}: count, size, torn`);
        assert.equal(warns.length, want.skipped, `${name} @${chunkBytes}: a skipped middle line is reported once`);
        assert.equal(readFileSync(file).length, Buffer.byteLength(text, 'utf8'), 'parseRows never changes the file');
      }
    });
    // readRows keeps its repair: a torn tail is cut back, a damaged middle line stays, a read-only view cuts nothing.
    const torn = a + 'garbage\n' + b + c.slice(0, 6);
    const repaired = join(dir, 'repaired.rows'), viewed = join(dir, 'viewed.rows');
    writeFileSync(repaired, torn); writeFileSync(viewed, torn);
    const warns: string[] = [];
    const fixed = readRows(nodeSessionFilesFs, repaired, { warn: (m) => warns.push(m) });
    assert.deepEqual(fixed.rows.map((r) => (r as { text: string }).text), ['a', 'b']);
    assert.equal(fixed.parsed, 2);
    assert.equal(readFileSync(repaired, 'utf8'), a + 'garbage\n' + b, 'cut back to the end of the last complete line');
    assert.ok(warns.some((w) => w.includes('an incomplete last line was dropped')) && warns.some((w) => w.includes('line 2 is not a transcript row')));
    const looked = readRows(nodeSessionFilesFs, viewed, undefined, false);
    assert.deepEqual(looked.rows, fixed.rows);
    assert.equal(readFileSync(viewed, 'utf8'), torn, 'repair off: the file is left as it is');
    const missing = readRows(nodeSessionFilesFs, join(dir, 'missing.rows'));
    assert.deepEqual([missing.rows, missing.bytes, missing.parsed, missing.last], [[], 0, 0, undefined]);
  });
});

test('no read builds the whole file as one string', () => {
  const fake = fakeSessionFs();
  const sizes: number[] = [];
  const realBytes = fake.fs.readBytes;
  const fs: SessionFilesFs = { ...fake.fs, readBytes: (path, offset, length) => { sizes.push(length); return realBytes(path, offset, length); } };
  const rows = history(5, 4000);
  const store = createFileChatSessionStore({ root: '/s', fs });
  const draft = store.draft('claude');
  draft.transcript.push(...rows);
  store.save(draft);
  const rowsPath = `/s/${sessionFileName(draft.id)}${ROWS_SUFFIX}`;
  const fileBytes = Buffer.byteLength(fake.files.get(rowsPath)!, 'utf8');
  assert.ok(fileBytes > 4 * 64 * 1024, 'the file is several chunks long at the chunk size used below');

  fake.clear();
  const reopened = createFileChatSessionStore({ root: '/s', fs }).get(draft.id)!;
  assert.equal(reopened.transcript.length, rows.length);
  assert.deepEqual(readRows(fs, rowsPath).rows, rows);
  assert.equal(fake.ops('readText').filter((c) => c.path === rowsPath).length, 0, 'the rows file is never read as text');
  assert.ok(fake.ops('readBytes').length >= 2, 'it is read through readBytes');
  assert.ok(sizes.every((n) => n <= ROW_READ_CHUNK), `every read asks for at most ${ROW_READ_CHUNK} bytes`);

  sizes.length = 0;
  parseRows(fs, rowsPath, { fromByte: 0 }, () => {}, { chunkBytes: 64 * 1024 });
  assert.ok(sizes.length > 4 && sizes.every((n) => n === 64 * 1024), 'a smaller chunk size is honoured');
  // A range reads only its part, from a line boundary.
  const [second] = (() => { const out: RowPosition[] = []; parseRows(fs, rowsPath, { fromByte: 0 }, (_r, at) => { out.push(at); }); return out.slice(1); })();
  const seen: TranscriptEntry[] = [];
  parseRows(fs, rowsPath, { fromByte: second!.byte, toByte: second!.byte + second!.length + 1 }, (row) => { seen.push(row); });
  assert.deepEqual(seen, [rows[1]]);
});

test('the file system seam reads a byte range and copies one without holding either file', () => {
  withDir((dir) => {
    const source = join(dir, 'source'), dest = join(dir, 'dest');
    writeFileSync(source, '0123456789abcdef');
    assert.equal(Buffer.from(nodeSessionFilesFs.readBytes(source, 4, 3)!).toString(), '456');
    assert.equal(Buffer.from(nodeSessionFilesFs.readBytes(source, 14, 10)!).toString(), 'ef', 'fewer bytes at the end of the file');
    assert.equal(nodeSessionFilesFs.readBytes(source, 99, 5)!.length, 0, 'none past the end');
    assert.equal(nodeSessionFilesFs.readBytes(join(dir, 'missing'), 0, 5), undefined);

    assert.equal(nodeSessionFilesFs.copyRange(source, dest, 2, 6), 4, 'the dest is created');
    assert.equal(readFileSync(dest, 'utf8'), '2345');
    assert.equal(nodeSessionFilesFs.copyRange(source, dest, 12), 4, 'to defaults to the end; added after what is there');
    assert.equal(readFileSync(dest, 'utf8'), '2345cdef');
    assert.equal(nodeSessionFilesFs.copyRange(source, dest, 5, 5), 0);
    assert.equal(nodeSessionFilesFs.copyRange(source, dest, 40), 0);
    assert.equal(readFileSync(dest, 'utf8'), '2345cdef');
    assert.throws(() => nodeSessionFilesFs.copyRange(join(dir, 'missing'), dest, 0), /ENOENT/);

    // A copy bigger than its own buffer is exact.
    const big = Buffer.alloc(3 * (1 << 20) + 17);
    for (let i = 0; i < big.length; i++) big[i] = i % 251;
    writeFileSync(source, big);
    const copy = join(dir, 'copy');
    assert.equal(nodeSessionFilesFs.copyRange(source, copy, 5, big.length - 9), big.length - 14);
    assert.ok(readFileSync(copy).equals(big.subarray(5, big.length - 9)));
  });
});

test('a replaced history keeps a backup and an interrupted replacement is restored from it, with the rows copied by bytes and never read as text', () => {
  const fake = fakeSessionFs();
  const textReads: string[] = [];
  const realText = fake.fs.readText;
  const fs: SessionFilesFs = { ...fake.fs, readText: (path) => { if (path.endsWith(ROWS_SUFFIX) || path.endsWith(REPLAY_BACKUP_SUFFIX)) textReads.push(path); return realText(path); } };
  const rows = history(8, 300);
  const store = createFileChatSessionStore({ root: '/s', fs });
  const draft = store.draft('claude');
  draft.transcript.push(...rows);
  store.save(draft);
  const name = sessionFileName(draft.id);
  const rowsPath = `/s/${name}${ROWS_SUFFIX}`, headPath = `/s/${name}${HEAD_SUFFIX}`, backupPath = `/s/${name}${REPLAY_BACKUP_SUFFIX}`;
  const original = fake.files.get(rowsPath)!;
  const headBefore = fake.files.get(headPath)!;

  // A whole replacement whose head never publishes: the backup is left holding the old rows.
  draft.transcript.length = 200;
  fake.failOn = (call) => (call.op === 'rename' && call.to === headPath ? new Error('crash before the head commits') : undefined);
  fake.clear();
  assert.throws(() => store.save(draft), /crash before the head commits/);
  fake.failOn = undefined;
  assert.deepEqual(fake.ops('copyRange').map((c) => c.path), [rowsPath], 'the old rows were copied by bytes');
  const backup = fake.files.get(backupPath)!;
  assert.equal(backup, `${headDigest(headBefore)}\n${original}`, 'the backup is the head digest, a newline and the old rows');
  assert.equal(backupHeadHash(fs, backupPath), headDigest(headBefore));
  assert.equal(BACKUP_ROWS_FROM, 65);
  assert.notEqual(fake.files.get(rowsPath), original, 'the rows file was already replaced');

  // A reader that meets it sees the committed rows, from the backup.
  const reader = createFileChatSessionStore({ root: '/s', fs });
  const seen = reader.get(draft.id)!;
  assert.deepEqual(seen.transcript, rows);

  // The next save restores the rows file from the backup, then goes on.
  fake.clear();
  seen.title = 'renamed after the interruption';
  reader.save(seen);
  assert.equal(fake.files.get(rowsPath), original, 'the rows file is the committed rows again');
  assert.equal(fake.files.has(backupPath), false, 'and the backup is gone');
  assert.ok(fake.ops('copyRange').some((c) => c.path === backupPath && c.to?.startsWith(rowsPath)), 'restored by copying the backup\'s bytes');
  assert.deepEqual(textReads, [], 'no rows file or backup was read as text');
  assert.deepEqual([...createFileChatSessionStore({ root: '/s', fs }).get(draft.id)!.transcript], rows);
});

test('committed-rows checks and line inspection read in chunks and agree with a scan of the text', () => {
  const a = line(say('a')), b = line(say('b'));
  const cases: string[] = ['', a, a + b, a + 'x\n' + b, a + b.trimEnd(), a + b + 'x\n', '\n', a + '\n' + b, a + b + '{"role"'];
  for (const text of cases) {
    const data = Buffer.from(text, 'utf8');
    for (const chunkBytes of [1, 3, 1 << 20]) {
      const read = (offset: number, length: number): Uint8Array | undefined => data.subarray(offset, offset + Math.min(length, chunkBytes));
      const lines = text.split('\n');
      const tail = lines.pop();
      const valid = lines.map((l) => { try { JSON.parse(l); return true; } catch { return false; } });
      assert.deepEqual(inspectLines(read, 0), { lines: lines.length, invalid: valid.includes(false), tail: tail !== '' }, JSON.stringify(text));
      for (let count = 0; count <= 4; count++) {
        const want = lines.length >= count && valid.slice(0, count).every(Boolean);
        assert.equal(committedLines(read, 0, count), want, `${JSON.stringify(text)} @${chunkBytes} count ${count}`);
      }
    }
  }
  assert.equal(committedLines(() => undefined, 0, 0), true);
  assert.equal(committedLines(() => undefined, 0, 1), false);
  assert.equal(committedLines(() => undefined, 0, -1), false);
  assert.equal(committedLines(() => undefined, 0, 1.5), false);
  // A file's content digest, read in chunks, is the digest of its text.
  withDir((dir) => {
    const file = join(dir, 'f');
    writeFileSync(file, 'héllo\n'.repeat(400000));
    assert.equal(fileDigest(nodeSessionFilesFs, file), headDigest('héllo\n'.repeat(400000)));
    assert.equal(fileDigest(nodeSessionFilesFs, join(dir, 'none')), undefined);
  });
});

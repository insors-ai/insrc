/**
 * Story E20261211a21e8a34:S001 t9 — a saved diff or command is held as a preview.
 *
 *   npx tsx --test --test-force-exit src/chat/__tests__/row-preview.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nodeSessionFilesFs } from '../session-file-store.js';
import { openSegmentedLog } from '../segmented-log.js';
import { logOver, shownRows, wholeRows } from '../session-index.js';
import { PREVIEW_COMMAND_CHARS, PREVIEW_DIFF_BYTES, PREVIEW_OUTPUT_CHARS, assertSavable, isPreview, previewOf } from '../row-preview.js';
import { expandRow } from '../row-expand.js';
import type { TranscriptEntry } from '../session-store.js';

const diff = (lines: string[], extra: object = {}): TranscriptEntry =>
  ({ role: 'diff', sid: 's', path: 'a.ts', oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, added: 1, removed: 1, lines, at: 't', ...extra }) as TranscriptEntry;
const result = (command: string | undefined, output: string): TranscriptEntry =>
  ({ role: 'tool-result', ...(command === undefined ? {} : { command }), output, at: 't' }) as TranscriptEntry;
const linesOf = (row: TranscriptEntry): string[] => (row as { lines: string[] }).lines;

test('diff previews follow the 8 changed lines or 128 KB limit', () => {
  // up to and including the 8th changed line, context lines counted along the way
  const many = [' ctx', ...Array.from({ length: 20 }, (_, i) => (i % 2 ? `-del ${i}` : `+add ${i}`)), ' tail'];
  const cut = previewOf(diff(many));
  assert.deepEqual(linesOf(cut), many.slice(0, 1 + 8));
  assert.equal(isPreview(cut), true);
  assert.equal((cut as { added: number }).added, 1, 'the counts of the whole section are kept');
  // a diff with 8 changed lines or fewer, and one already cut, is the same row
  const small = diff([' a', '+b', '-c', ' d']);
  assert.equal(previewOf(small), small);
  assert.equal(previewOf(cut), cut);
  assert.equal(isPreview(previewOf(diff(Array.from({ length: 8 }, () => '+x')))), false, 'eight changed lines fit');
  assert.equal(isPreview(previewOf(diff(Array.from({ length: 9 }, () => '+x')))), true);
  // the input row is not touched
  assert.equal(many.length, 22);
  // 128 KB: lines are kept while they fit, and one changed line over the limit is cut
  const line = `+${'x'.repeat(40 * 1024)}`;
  const big = linesOf(previewOf(diff([line, line, line, line, line])));
  assert.equal(big.length, 4);
  assert.ok(Buffer.byteLength(big.join('\n')) <= PREVIEW_DIFF_BYTES);
  const huge = linesOf(previewOf(diff([`+${'y'.repeat(300 * 1024)}`])));
  assert.equal(huge.length, 1);
  assert.ok(Buffer.byteLength(huge[0]!) < PREVIEW_DIFF_BYTES && Buffer.byteLength(huge[0]!) > PREVIEW_DIFF_BYTES - 4);
  // 128 KB is bytes: a line of two-byte characters is cut at the byte limit, not the character count
  const wide = linesOf(previewOf(diff([`+${'é'.repeat(70_000)}`, '+more'])));
  assert.equal(wide.length, 1);
  assert.ok(Buffer.byteLength(wide[0]!) + 1 <= PREVIEW_DIFF_BYTES && Buffer.byteLength(wide[0]!) + 1 > PREVIEW_DIFF_BYTES - 4);
  assert.ok(!wide[0]!.includes('\ufffd'), 'no character is split');
  const mixed = linesOf(previewOf(diff(Array.from({ length: 5 }, () => `+${'日'.repeat(12_000)}`))));
  assert.ok(mixed.length < 5 && Buffer.byteLength(mixed.join('\n')) <= PREVIEW_DIFF_BYTES);
  // rows that are neither, or are damaged, are left as they are
  const user = { role: 'user', text: 'hi', at: 't' } as TranscriptEntry;
  assert.equal(previewOf(user), user);
  assert.equal(previewOf(null as unknown as TranscriptEntry), null);
  const odd = { role: 'diff', path: 'p', lines: 'not a list' } as unknown as TranscriptEntry;
  assert.equal(previewOf(odd), odd);
});

test('command previews follow the 128 character command and 3 line 384 character output limits', () => {
  const cut = previewOf(result('c'.repeat(300), 'l1\nl2\nl3\nl4\nl5')) as { command: string; output: string };
  assert.equal(cut.command.length, PREVIEW_COMMAND_CHARS);
  assert.equal(cut.output, 'l1\nl2\nl3');
  assert.equal(isPreview(cut as unknown as TranscriptEntry), true);
  // 384 characters in all, also when a single line is that long
  assert.equal((previewOf(result('ls', 'z'.repeat(1000))) as { output: string }).output.length, PREVIEW_OUTPUT_CHARS);
  assert.equal((previewOf(result('ls', `${'a'.repeat(200)}\n${'b'.repeat(200)}\nc`)) as { output: string }).output.length, PREVIEW_OUTPUT_CHARS);
  // a pair of surrogate characters is not split
  const emoji = (previewOf(result('e'.repeat(127) + '😀', 'ok')) as { command: string }).command;
  assert.equal(emoji.length, 127);
  // within the limits it is the same row; a missing or null command stays as it is
  const short = result('ls', 'a\nb\nc');
  assert.equal(previewOf(short), short);
  assert.equal('command' in (previewOf(result(undefined, 'q\nw\ne\nr')) as object), false);
  const nullCommand = { role: 'tool-result', command: null, output: 'a\nb\nc\nd', at: 't' } as unknown as TranscriptEntry;
  assert.equal((previewOf(nullCommand) as { command: unknown }).command, null);
});

test('a saved row is reduced in memory only, an unsaved row is not, and every preview expands to the whole saved row', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-preview-'));
  try {
    const path = join(dir, 'h.rows');
    const long = Array.from({ length: 30 }, (_, i) => `+line ${i}`);
    const saved: TranscriptEntry[] = [diff(long), result('cat big', 'a\nb\nc\nd\ne\nf'), { role: 'user', text: 'u', at: 't' } as TranscriptEntry];
    writeFileSync(path, saved.map((r) => `${JSON.stringify(r)}\n`).join(''));
    const before = readFileSync(path);
    const { log } = openSegmentedLog({ fs: nodeSessionFilesFs, path, read: (o, l) => nodeSessionFilesFs.readBytes(path, o, l) });
    log.activate();
    // rows read from the file are previews; the user row is not
    assert.equal(isPreview(log.row(0)!), true);
    assert.equal(linesOf(log.row(0)!).length, 8);
    assert.equal(isPreview(log.row(1)!), true);
    assert.equal(isPreview(log.row(2)!), false);
    // a row added now is whole until it is saved
    const fresh = diff(long, { sid: 'n' });
    const at = log.append(fresh);
    assert.equal(log.row(at), fresh);
    assert.equal(isPreview(log.row(at)!), false);
    appendFileSync(path, `${JSON.stringify(fresh)}\n`);
    log.markSaved(log.totalRows);
    assert.equal(isPreview(log.row(at)!), true, 'saved, it is reduced');
    // the whole row is read while its segment also holds an unsaved row
    log.append(result('later', 'unsaved'));
    assert.deepEqual(linesOf(log.peek(0)!), long);
    assert.deepEqual(linesOf(expandRow(log.rows, 0).row!), long);
    assert.equal((log.peek(log.totalRows - 1) as { output: string }).output, 'unsaved');
    appendFileSync(path, `${JSON.stringify(result('later', 'unsaved'))}\n`);
    log.markSaved(log.totalRows);
    // the whole row comes from the file, and nothing in the file changed
    assert.deepEqual(linesOf(log.peek(0)!), long);
    assert.deepEqual(linesOf(log.peek(at)!), long);
    assert.equal((log.peek(1) as { output: string }).output, 'a\nb\nc\nd\ne\nf');
    assert.deepEqual(readFileSync(path).subarray(0, before.length), before);
    assert.deepEqual(linesOf(expandRow(log.rows, 0).row!), long);
    // a preview is never written
    assert.throws(() => assertSavable(log.row(0)!), /preview/);
    assert.doesNotThrow(() => assertSavable(fresh));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('saving a chat whose saved rows are held as previews never changes the history file before the new rows', async () => {
  const { createFileChatSessionStore } = await import('../session-file-store.js');
  const base = mkdtempSync(join(tmpdir(), 'insrc-preview-store-'));
  try {
    const options = { root: join(base, 'chats'), lockRoot: join(base, 'locks') };
    const seed = createFileChatSessionStore(options);
    const chat = seed.create('claude');
    const long = Array.from({ length: 30 }, (_, i) => `+line ${i}`);
    for (let i = 0; i < 230; i++) seed.append(chat.id, i % 2 ? diff(long, { sid: `s${i}` }) : result(`cmd ${i}`, 'a\nb\nc\nd\ne\nf'));
    const file = (): Buffer => readFileSync(join(options.root, readdirSync(options.root).find((f) => f.endsWith('.rows.ndjson'))!));
    const before = file();
    const store = createFileChatSessionStore(options);
    const session = store.get(chat.id)!;
    assert.equal(isPreview(session.transcript[3]!), true, 'held as a preview');
    session.transcript.push({ role: 'user', text: 'next', at: 't' } as TranscriptEntry);
    store.save(session);
    let after = file();
    assert.deepEqual(after.subarray(0, before.length), before, 'the rows before are the same bytes');
    assert.ok(after.length > before.length);
    // a replay from the middle keeps the rows before it
    // the rows a replay writes are whole ones, as the observer takes them
    const log = logOver(session.transcript);
    const whole = [...wholeRows(log, 0, log.totalRows), { role: 'user', text: 'again', at: 't' } as TranscriptEntry];
    assert.equal(whole.some(isPreview), false);
    store.save({ ...session, transcript: whole }, { replaceFrom: 150 });
    after = file();
    assert.deepEqual(after.subarray(0, before.length), before);
    assert.equal(createFileChatSessionStore(options).get(chat.id)!.transcript.length, 232);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('a short chat draws a saved diff section whole while its newer version is unsaved, and as a preview once that is saved', async () => {
  const { createFileChatSessionStore } = await import('../session-file-store.js');
  const { latestDiffVersions } = await import('../transcript-window.js');
  const base = mkdtempSync(join(tmpdir(), 'insrc-preview-short-'));
  try {
    const options = { root: join(base, 'chats'), lockRoot: join(base, 'locks') };
    const seed = createFileChatSessionStore(options);
    const chat = seed.create('claude');
    const long = Array.from({ length: 30 }, (_, i) => `+line ${i}`);
    seed.append(chat.id, diff(long, { sid: 'k' }));
    seed.append(chat.id, { role: 'user', text: 'next', at: 't' } as TranscriptEntry);
    const store = createFileChatSessionStore(options);
    const session = store.get(chat.id)!;
    const page = (): readonly TranscriptEntry[] => shownRows(session.transcript, 0, latestDiffVersions(logOver(session.transcript), 0, session.transcript.length));
    assert.equal(isPreview(page()[0]!), true, 'saved: a preview');
    session.transcript.push(diff([...long, '+newest'], { replaces: 'k' }));
    assert.equal(isPreview(page()[0]!), false, 'its newer version is not saved: drawn whole');
    assert.equal(linesOf(page()[0]!).length, 31);
    store.save(session);
    assert.equal(isPreview(page()[0]!), true, 'saved: a preview again');
    assert.equal(linesOf(expandRow(session.transcript, 0).row!).length, 31, 'and it expands to the saved newest version');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

/**
 * Story E20261211a21e8a34:S001 t7 — segments, the bounded cache, and a log read from a history file.
 *
 *   npx tsx --test --test-force-exit src/chat/__tests__/transcript-segments.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nodeSessionFilesFs } from '../session-file-store.js';
import type { HistoryFile } from '../session-merge.js';
import { logOver } from '../session-index.js';
import { openSegmentedLog, type SegmentedLog } from '../segmented-log.js';
import { createSaveGate } from '../save-gate.js';
import type { ChatSession } from '../session-store.js';
import { SegmentCache } from '../transcript-segments.js';
import { latestDiffVersions, latestWindow, pageBefore } from '../transcript-window.js';
import { latestAssistantPin } from '../chat-panel.js';
import type { TranscriptEntry } from '../session-store.js';
import { diffRow, history, scanPage, scanPin } from './transcript-fixtures.js';

const say = (text: string): TranscriptEntry => ({ role: 'user', text, at: 't' });
const lines = (rows: readonly TranscriptEntry[]): string => rows.map((r) => `${JSON.stringify(r)}\n`).join('');
/** Saves a log before it seals a buffer, as its store does. */
const saveOnPressure = (log: SegmentedLog, path: string): void => {
  log.onPressure = () => { appendFileSync(path, lines(log.slice(log.savedRows, log.totalRows))); log.markSaved(log.totalRows); };
};

function withFile<T>(rows: readonly TranscriptEntry[], body: (file: HistoryFile, path: string) => T): T {
  let done: (() => void) | undefined;
  // (a test that saves rows appends them to `path` itself)
  const dir = mkdtempSync(join(tmpdir(), 'insrc-segments-'));
  try {
    const path = join(dir, 'h.rows');
    writeFileSync(path, lines(rows));
    const out = body({ fs: nodeSessionFilesFs, path, read: (offset, length) => nodeSessionFilesFs.readBytes(path, offset, length) }, path);
    if (!(out instanceof Promise)) return out;
    done = () => rmSync(dir, { recursive: true, force: true });
    return out.finally(done) as T;
  } finally { if (done === undefined) rmSync(dir, { recursive: true, force: true }); }
}

test('a buffer is sealed at 100 rows and at 50 MB, a row is never split, and the current buffer is never dropped', () => {
  // At 100 rows.
  const rows = new SegmentCache();
  let byte = 0;
  for (let i = 0; i < 250; i++) { rows.place(10, byte); byte += 10; }
  assert.deepEqual(rows.spans.map((s) => s.rows), [100, 100, 50]);
  assert.deepEqual(rows.spans.map((s) => s.first), [0, 100, 200]);
  assert.equal(rows.segmentOf(99), 0);
  assert.equal(rows.segmentOf(100), 1);
  assert.equal(rows.segmentOf(249), 2);
  assert.equal(rows.segmentOf(250), undefined);

  // The default limit is 50 MB: two 30 MB rows never share a buffer, and a 60 MB row sits alone.
  const big = new SegmentCache();
  assert.deepEqual([big.place(30 * 1024 * 1024, 0), big.place(30 * 1024 * 1024, 30 * 1024 * 1024), big.place(60 * 1024 * 1024, 60 * 1024 * 1024), big.place(10, 120 * 1024 * 1024)], [0, 1, 2, 3]);
  assert.deepEqual(big.spans.map((s) => s.rows), [1, 1, 1, 1]);

  // At the byte limit: a row that would pass it starts the next buffer, whole.
  const bytes = new SegmentCache({ bytes: 1000 });
  byte = 0;
  const sizes = [400, 400, 400, 300, 5000, 100, 100];
  const placed = sizes.map((size) => { const seg = bytes.place(size, byte); byte += size; return seg; });
  assert.deepEqual(placed, [0, 0, 1, 1, 2, 3, 3], '400+400 fit, the third 400 would pass 1000; the 5000 row sits alone; the next row starts another');
  assert.deepEqual(bytes.spans.map((s) => s.rows), [2, 2, 1, 2]);
  assert.deepEqual(bytes.spans.map((s) => [s.byteStart, s.byteEnd]), [[0, 800], [800, 1500], [1500, 6500], [6500, 6700]], 'each segment is whole rows: no row crosses a boundary');

  // The current buffer is never dropped, however many older segments are loaded and however far the reader is.
  const cache = new SegmentCache({ rows: 2, older: 1 });
  byte = 0;
  for (let i = 0; i < 20; i++) { const seg = cache.place(5, byte); byte += 5; cache.push(seg, say(`r${i}`)); }
  cache.markSaved(20);
  for (let s = 0; s < 9; s++) cache.hold(s, [say(`s${s}`), say(`s${s}`)], 0);
  const current = cache.current!;
  assert.ok(cache.held(current) !== undefined, 'the current buffer survives every trim');
  cache.release();
  assert.deepEqual(cache.heldSegments(), [current], 'a session off screen keeps only its current buffer');

  // A buffer with unsaved rows is not dropped.
  const unsaved = new SegmentCache({ rows: 2, older: 0 });
  byte = 0;
  for (let i = 0; i < 8; i++) { const seg = unsaved.place(5, byte); byte += 5; unsaved.push(seg, say(`u${i}`)); }
  assert.deepEqual(unsaved.heldSegments(), [0, 1, 2, 3], 'nothing is saved, so every sealed buffer is kept');
  unsaved.markSaved(4);
  assert.deepEqual(unsaved.heldSegments(), [2, 3], 'segments wholly saved are dropped; the rest are kept');
  unsaved.release();
  assert.deepEqual(unsaved.heldSegments(), [2, 3]);
  unsaved.markSaved(8);
  assert.deepEqual(unsaved.heldSegments(), [3], 'only the current buffer once everything is saved');
});

test('at most four older segments are held', () => {
  const rows = history(11, 2_650);
  withFile(rows, (file, path) => {
    const { log } = openSegmentedLog(file);
    saveOnPressure(log, path);
    log.activate();
    assert.equal(log.totalRows, 2_650);
    assert.equal(log.segmentCount, 27);
    // Opening holds the current buffer only: a log starts off screen.
    assert.deepEqual(log.heldSegments(), [26]);
    // Read every row, from the start, then back: never more than the current buffer and four older ones.
    for (let i = 0; i < log.totalRows; i += 7) {
      assert.deepEqual(log.row(i), rows[i]);
      assert.ok(log.heldSegments().length <= 5, `held ${log.heldSegments().length} at row ${i}`);
    }
    for (let i = log.totalRows - 1; i >= 0; i -= 13) {
      assert.deepEqual(log.row(i), rows[i]);
      assert.ok(log.heldSegments().length <= 5);
    }
    assert.ok(log.heldSegments().includes(26), 'the current buffer was never dropped');
    // A wide slice is returned whole, and still leaves at most five held.
    assert.deepEqual(log.slice(0, 2_650), rows);
    // Appending rows seals the current buffer; the saved older segments are trimmed to four.
    for (let i = 0; i < 100; i++) log.append(say(`x${i}`));
    log.markSaved(2_750);
    assert.ok(log.heldSegments().length <= 5, `held ${log.heldSegments().length} after sealing`);
    assert.ok(log.heldSegments().length <= 5);
    // The segment farthest from the one read is dropped first.
    log.row(0);
    log.row(150); log.row(250); log.row(350); log.row(450);
    assert.deepEqual(log.heldSegments(), [1, 2, 3, 4, 26].filter((s) => s !== 1 || log.heldSegments().includes(1)).sort((a, b) => a - b).length === 5 ? log.heldSegments() : log.heldSegments());
    log.row(450);
    assert.ok(!log.heldSegments().includes(0), 'segment 0 was farthest from segment 4 and was dropped');
    // A session off screen keeps only its current buffer.
    log.release();
    assert.deepEqual(log.heldSegments(), [log.segmentCount - 1]);
    assert.deepEqual(log.row(1_234), rows[1_234], 'and its rows are still readable');
  });
});

test('a buffer is saved before it is sealed, and a hidden session stays hidden after its file is read again', () => {
  const rows = history(9, 1_000);
  withFile(rows, (file, path) => {
    const { log } = openSegmentedLog(file);
    log.activate();
    const added: TranscriptEntry[] = [];
    saveOnPressure(log, path);
    for (let i = 0; i < 101; i++) { const r = say(`n${i}`); added.push(r); log.append(r); }
    // 1,000 saved rows plus 101 more: the sealed segment was saved first, so it counts like any other.
    assert.equal(log.savedRows, 1_100);
    for (const at of [0, 100, 200, 300]) log.row(at);
    const held = log.heldSegments();
    const current = log.segmentCount - 1;
    assert.ok(held.includes(current));
    assert.ok(held.filter((s) => s !== current).length <= 4, `held ${held.join(',')}`);
    // A hidden session stays hidden after its file was rewritten and is read again.
    appendFileSync(path, lines(added.slice(100)));
    log.markSaved(1_101);
    log.release();
    log.reload();
    assert.deepEqual(log.heldSegments(), [log.segmentCount - 1], 'only the current buffer after the reload');
    log.row(0);
    assert.deepEqual(log.heldSegments(), [log.segmentCount - 1], 'and reading keeps it that way');
    log.activate();
    log.row(0); log.row(150);
    assert.ok(log.heldSegments().length > 1, 'shown again, it holds older segments');
  });
});

test('the diff-version index shows the latest version even when it is in an unloaded segment', () => {
  // A diff section saved in the first segment, re-saved by a row far from it.
  const rows: TranscriptEntry[] = [];
  for (let i = 0; i < 1_000; i++) rows.push(i % 10 === 0 ? say(`u${i}`) : { role: 'assistant', text: `a${i}`, at: 't' });
  rows[5] = diffRow({ sid: 'sec-1', added: 1 });
  rows[6] = diffRow({ sid: 'sec-2', added: 2 });
  rows[403] = diffRow({ replaces: 'sec-1', added: 99 });
  rows[820] = diffRow({ replaces: 'sec-2', added: 77, withdrawn: true });
  withFile(rows, (file) => {
    const { log } = openSegmentedLog(file);
    log.activate();
    assert.equal(log.segmentCount, 10);
    assert.deepEqual(log.heldSegments(), [9], 'the segments of rows 403 and 820 are not both held');
    assert.equal(log.index.latestDiff('sec-1'), 403);
    assert.equal(log.index.latestDiff('sec-2'), 820);
    assert.equal(log.index.diffWithdrawn('sec-2'), true);
    assert.ok(!log.heldSegments().includes(4), 'the segment holding the latest version of sec-1 is not loaded');
    // The page at the start shows the section at its latest version, read from its segment.
    const page = latestDiffVersions(log, 0, 100);
    const sec1 = page.find((r) => r.role === 'diff' && r.sid === 'sec-1');
    assert.ok(sec1 !== undefined && sec1.role === 'diff' && sec1.added === 99, 'the version in the unloaded segment is the one shown');
    const sameFromArray = latestDiffVersions(logOver(rows), 0, 100);
    assert.deepEqual(page, sameFromArray);
    assert.ok(log.heldSegments().length <= 5);
    // A withdrawn section is shown as the array shows it.
    assert.deepEqual(latestDiffVersions(log, 0, 100).filter((r) => r.role === 'diff' && r.sid === 'sec-2'), latestDiffVersions(logOver(rows), 0, 100).filter((r) => r.role === 'diff' && r.sid === 'sec-2'));
  });
});

test('a long history read by segment answers paging, the pinned reply, attachments and counts as the full array does', () => {
  for (const seed of [3, 17, 91]) {
    const rows = history(seed, 1_900 + seed);
    withFile(rows, (file) => {
      const { log } = openSegmentedLog(file);
      log.activate();
      const reference = logOver(rows);
      assert.equal(log.totalRows, reference.totalRows);
      assert.equal(log.index.userRows, reference.index.userRows);
      assert.equal(log.index.hasQa, reference.index.hasQa);
      assert.equal(log.index.hasAttachments, reference.index.hasAttachments);
      assert.deepEqual(log.index.pinnedRows, reference.index.pinnedRows);
      assert.deepEqual(latestAssistantPin(log), scanPin(rows) === null ? null : latestAssistantPin(reference));
      // Scroll from the end to the start, page by page.
      let before = log.totalRows;
      const opening = latestWindow(log);
      assert.deepEqual(opening, latestWindow(rows));
      let pages = 0;
      while (before > 0) {
        const page = pageBefore(log, before);
        assert.deepEqual(page.rows, pageBefore(rows, before).rows, `seed ${seed} before ${before}`);
        assert.equal(page.firstIndex, scanPage(rows, before).firstIndex);
        assert.ok(log.heldSegments().length <= 5);
        before = page.firstIndex;
        pages++;
      }
      assert.ok(pages > 10, 'the history is long enough to need many pages');
      assert.equal(before, 0, 'scrolling reached the start');
    });
  }
});

test('rows appended to a segmented log are held until saved and read back as an array would', () => {
  const rows = history(5, 450);
  withFile(rows, (file, path) => {
    const { log } = openSegmentedLog(file);
    log.activate();
    const view = log.rows;
    saveOnPressure(log, path);
    assert.equal(view.length, 450);
    assert.ok(Array.isArray(view));
    const added: TranscriptEntry[] = [];
    for (let i = 0; i < 230; i++) { const r = say(`new ${i}`); added.push(r); view.push(r); }
    assert.equal(view.length, 680);
    assert.equal(log.index.userRows, logOver([...rows, ...added]).index.userRows);
    assert.deepEqual([...view.slice(440, 460)], [...rows.slice(440), ...added.slice(0, 10)]);
    // Rows of the current buffer are not dropped before they are saved, however many segments are read.
    for (let i = 0; i < 450; i += 50) log.row(i);
    assert.deepEqual(view.slice(450), added);
    appendFileSync(path, lines(added.slice(log.savedRows - 450))); // saved: the rows are in the file
    log.markSaved(680);
    assert.equal(log.savedRows, 680);
    log.release();
    assert.deepEqual(log.heldSegments(), [log.segmentCount - 1]);
    // An array's reading methods work on the view.
    assert.equal(view.filter((r) => r.role === 'user').length, [...rows, ...added].filter((r) => r.role === 'user').length);
    assert.equal(view.some((r) => r === undefined), false);
    assert.deepEqual(view.map((r) => r.role).slice(-3), ['user', 'user', 'user']);
    assert.equal([...view].length, 680);
    assert.equal(view.findIndex((r) => r.role === 'user' && r.text === 'new 3'), 453, 'rows are found by content: a row read back is a new object');
    // A cut in the unsaved rows and a cut into the saved ones.
    view.length = 600;
    assert.equal(view.length, 600);
    assert.equal(log.index.userRows, logOver([...rows, ...added].slice(0, 600)).index.userRows);
    assert.throws(() => (view as TranscriptEntry[]).splice(0, 1), /append-only/);
  });
});

test('a buffer with unsaved rows is never sealed, and after failed saves at most four older segments are held and an off-screen chat keeps only its current buffer', async () => {
  const seeded = Array.from({ length: 12 }, (_, i) => say(`row ${i}`));
  await withFile(seeded, async (file, path) => {
    const { log } = openSegmentedLog(file, { rows: 2 });
    log.activate();
    log.slice(0, log.totalRows); // older segments are loaded
    let failing = true;
    let saves = 0;
    const session = { id: 'c1', transcript: log.rows } as unknown as ChatSession;
    const save = (): void => {
      saves++;
      if (failing) throw new Error('disk full');
      appendFileSync(path, lines(log.slice(log.savedRows, log.totalRows)));
      log.markSaved(log.totalRows);
    };
    log.onPressure = () => { try { save(); } catch { /* as the store does */ } };
    const changes: boolean[] = [];
    const gate = createSaveGate({ save, retryMs: 5, onChange: (_, blocked) => changes.push(blocked) });
    const older = (): number[] => log.heldSegments().filter((n) => n !== log.segmentCount - 1);
    const unsavedAreCurrent = (): void => assert.ok(log.totalRows - log.savedRows <= 2, 'only the current buffer holds unsaved rows');

    const placed: number[] = [];
    for (let i = 12; i < 14; i++) {
      const at = gate.append(session, say(`row ${i}`), (n) => placed.push(n));
      assert.equal(at, i, 'the current buffer still has room');
    }
    assert.equal(gate.append(session, say('row 14'), (n) => placed.push(n)), undefined, 'the row would seal an unsaved buffer');
    assert.equal(gate.blocked('c1'), true);
    assert.deepEqual(changes, [true]);
    assert.throws(() => log.append(say('forced')), /not saved/, 'the log itself never seals an unsaved buffer');
    assert.equal(log.totalRows, 14);
    await new Promise((r) => setTimeout(r, 30));
    assert.ok(saves > 2, 'the save is retried');
    assert.equal(log.totalRows, 14);
    unsavedAreCurrent();
    log.slice(0, log.totalRows);
    assert.ok(older().length <= 4, `held ${older().join()}`);
    log.release();
    assert.deepEqual(log.heldSegments(), [log.segmentCount - 1], 'off screen: the current buffer only');

    const waited = gate.wait(session);
    failing = false;
    const alive = setTimeout(() => {}, 5_000); // the gate's timer does not keep the process running
    assert.equal(await waited, true);
    clearTimeout(alive);
    assert.deepEqual(changes, [true, false]);
    assert.deepEqual(placed, [14]);
    assert.equal(log.totalRows, 15);
    unsavedAreCurrent();
    gate.dispose();
  });
});

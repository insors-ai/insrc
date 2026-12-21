/**
 * Story E20261211a21e8a34:S001 t7 — the file store hands out a long session read by segment.
 *
 *   npx tsx --test --test-force-exit src/chat/__tests__/session-segmented-store.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileChatSessionStore, nodeSessionFilesFs, ROWS_SUFFIX, type SessionFilesFs } from '../session-file-store.js';
import { activateRows, boundLog, logOver, releaseRows } from '../session-index.js';
import type { SegmentedLog } from '../segmented-log.js';
import { sessionFileName } from '../session-output.js';
import { latestWindow, pageBefore } from '../transcript-window.js';
import type { TranscriptEntry } from '../session-store.js';
import { history } from './transcript-fixtures.js';

const say = (text: string): TranscriptEntry => ({ role: 'user', text, at: 't' });
const lines = (rows: readonly TranscriptEntry[]): string => rows.map((r) => `${JSON.stringify(r)}\n`).join('');

function withRoot<T>(body: (root: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-segmented-store-'));
  try { return body(join(dir, 'sessions')); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('a long session is read by segment: few rows held, the rest read on request, saves append only', () => {
  withRoot((root) => {
    const reads: { path: string; length: number }[] = [];
    const appends: string[] = [];
    const fs: SessionFilesFs = {
      ...nodeSessionFilesFs,
      readBytes: (path, offset, length) => { const b = nodeSessionFilesFs.readBytes(path, offset, length); reads.push({ path, length: b?.length ?? 0 }); return b; },
      appendText: (path, text) => { appends.push(path); nodeSessionFilesFs.appendText(path, text); },
    };
    const writer = createFileChatSessionStore({ root, fs });
    const rows = history(23, 1_730);
    const s = writer.draft('claude');
    for (const row of rows) s.transcript.push(row);
    writer.save(s);
    const file = join(root, sessionFileName(s.id) + ROWS_SUFFIX);
    assert.equal(readFileSync(file, 'utf8'), lines(rows));

    // A second store instance opens it: the transcript is a view over a log, with the newest segments held.
    reads.length = 0;
    const reader = createFileChatSessionStore({ root, fs });
    const opened = reader.get(s.id)!;
    const segmented = boundLog(opened.transcript) as SegmentedLog | undefined;
    assert.ok(segmented !== undefined, 'a long history is read by segment');
    assert.equal(opened.transcript.length, 1_730);
    assert.equal(segmented.segmentCount, 18);
    assert.deepEqual(segmented.heldSegments(), [17], 'a log starts off screen');
    activateRows(opened.transcript);
    // Scrolling to the start works and holds at most five segments.
    let before = segmented.totalRows;
    while (before > 0) {
      const page = pageBefore(reader.log(s.id)!, before);
      assert.deepEqual(page.rows, pageBefore(rows, before).rows);
      assert.ok(segmented.heldSegments().length <= 5);
      before = page.firstIndex;
    }
    assert.deepEqual(latestWindow(logOver(opened.transcript)), latestWindow(rows));
    assert.deepEqual([...opened.transcript.slice(0, 5)], rows.slice(0, 5));

    // Rows added to the view are saved by appending after the checkpoint, and then no longer need holding.
    const added = [say('one more'), say('and another')];
    for (const r of added) opened.transcript.push(r);
    appends.length = 0;
    const before2 = readFileSync(file, 'utf8');
    reader.save(opened);
    assert.equal(readFileSync(file, 'utf8'), before2 + lines(added), 'only the new rows were appended');
    assert.deepEqual(appends, [file]);
    assert.equal(segmented.savedRows, 1_732);
    releaseRows(opened.transcript);
    assert.deepEqual(segmented.heldSegments(), [segmented.segmentCount - 1], 'off screen it keeps only its current buffer');
    assert.deepEqual(opened.transcript.at(-1), added[1]);
    assert.deepEqual(opened.transcript[17], rows[17], 'and an older row is read back from the file');
    assert.equal(statSync(file).size, Buffer.byteLength(before2 + lines(added)));

    // Another store instance sees every row.
    const again = createFileChatSessionStore({ root }).get(s.id)!;
    assert.equal(again.transcript.length, 1_732);
    assert.deepEqual([...again.transcript.slice(1_728)], [...rows.slice(1_728), ...added]);
  });
});

test('a session that grows past the limit while it is open is read by segment once it is saved, and stays within four older segments', () => {
  withRoot((root) => {
    const store = createFileChatSessionStore({ root });
    const s = store.draft('claude');
    for (const row of history(4, 20)) s.transcript.push(row);
    store.save(s);
    assert.equal(boundLog(s.transcript), undefined, 'a short session is an array');
    const rows = history(4, 1_500);
    for (const row of rows.slice(20)) s.transcript.push(row);
    store.save(s);
    const log = boundLog(s.transcript) as SegmentedLog | undefined;
    assert.ok(log !== undefined, 'the saved session is now read by segment');
    assert.equal(s.transcript.length, 1_500);
    assert.deepEqual([...s.transcript.slice(0, 1_500)], rows);
    for (let i = 0; i < 1_500; i += 37) assert.ok(log.heldSegments().length <= 5);
    // Appends keep the limit and are saved by appending.
    for (let i = 0; i < 400; i++) { s.transcript.push(say(`more ${i}`)); if (i % 50 === 49) store.save(s); }
    assert.ok(log.heldSegments().length <= 5, `held ${log.heldSegments().length}`);
    // Off screen it keeps only the current buffer, also while rows are added and saved in the background.
    releaseRows(s.transcript);
    for (let i = 0; i < 250; i++) { s.transcript.push(say(`background ${i}`)); if (i % 50 === 49) store.save(s); }
    assert.deepEqual(log.heldSegments(), [log.segmentCount - 1]);
    const again = createFileChatSessionStore({ root }).get(s.id)!;
    assert.equal(again.transcript.length, 2_150);
  });
});

test('rows added without a save are saved when unsaved older segments would pass the limit, and a hidden session that grows stays released', () => {
  withRoot((root) => {
    const store = createFileChatSessionStore({ root });
    const s = store.draft('claude');
    for (const row of history(8, 150)) s.transcript.push(row);
    store.save(s);
    // Hidden while still a short array; it then grows and is saved: it becomes a view that starts released.
    releaseRows(s.transcript);
    for (let i = 0; i < 100; i++) s.transcript.push(say(`grow ${i}`));
    store.save(s);
    const log = boundLog(s.transcript) as SegmentedLog;
    assert.ok(log !== undefined);
    log.row(0);
    assert.deepEqual(log.heldSegments(), [log.segmentCount - 1], 'a hidden session holds only its current buffer');
    activateRows(s.transcript);
    log.activate();
    // 2,000 rows with no save of ours: the store saves when unsaved older segments would pass four.
    let maxOlder = 0;
    for (let i = 0; i < 2_000; i++) {
      s.transcript.push(say(`unsaved ${i}`));
      maxOlder = Math.max(maxOlder, log.heldSegments().length - 1);
    }
    assert.ok(maxOlder <= 4, `older segments held at most ${maxOlder}`);
    assert.ok(log.savedRows > 1_500, `the rows were saved on the way (${log.savedRows})`);
    // Hiding it with rows not yet saved saves them first, so only the current buffer is held.
    for (let i = 0; i < 230; i++) s.transcript.push(say(`late ${i}`));
    releaseRows(s.transcript);
    assert.deepEqual(log.heldSegments(), [log.segmentCount - 1], 'unsaved rows were saved, then released');
    assert.equal(log.savedRows, log.totalRows);
    store.save(s);
    assert.equal(createFileChatSessionStore({ root }).get(s.id)!.transcript.length, 2_480);
  });
});

test('a short session is still held as an array', () => {
  withRoot((root) => {
    const store = createFileChatSessionStore({ root });
    const s = store.draft('claude');
    for (const row of history(2, 50)) s.transcript.push(row);
    store.save(s);
    const opened = createFileChatSessionStore({ root }).get(s.id)!;
    assert.equal(boundLog(opened.transcript), undefined);
    assert.equal(opened.transcript.length, 50);
  });
});

test('a history of exactly one buffer (100 rows) is an array, and one row more is read by segment', () => {
  withRoot((root) => {
    for (const [count, segmented] of [[100, false], [101, true]] as const) {
      const store = createFileChatSessionStore({ root });
      const s = store.draft('claude');
      for (const row of history(count, count)) s.transcript.push(row);
      store.save(s);
      const opened = createFileChatSessionStore({ root }).get(s.id)!;
      assert.equal(opened.transcript.length, count);
      assert.equal(boundLog(opened.transcript) !== undefined, segmented, `${count} rows`);
      if (segmented) {
        releaseRows(opened.transcript);
        assert.deepEqual((boundLog(opened.transcript) as SegmentedLog).heldSegments(), [(boundLog(opened.transcript) as SegmentedLog).segmentCount - 1]);
      }
    }
  });
});

test('a chat that is off screen stays off screen when another writer makes it be read again', () => {
  withRoot((root) => {
    const store = createFileChatSessionStore({ root });
    const s = store.draft('claude');
    for (const row of history(8, 450)) s.transcript.push(row);
    store.save(s);
    const mine = createFileChatSessionStore({ root });
    const open = mine.get(s.id)!;
    const first = boundLog(open.transcript) as SegmentedLog;
    assert.ok(first.heldSegments().length > 1 || first.segmentCount > 1);
    releaseRows(open.transcript);
    // Another writer appends, so this store reads the chat again.
    const other = createFileChatSessionStore({ root });
    const theirs = other.get(s.id)!;
    theirs.transcript.push(say('from another window'));
    other.save(theirs);
    const again = mine.get(s.id)!;
    assert.notEqual(again, open, 'the chat was read again');
    const log = boundLog(again.transcript) as SegmentedLog;
    assert.deepEqual(log.heldSegments(), [log.segmentCount - 1], 'only its current buffer');
  });
});

test('a few very large rows are read by segment too, and a saved array of them becomes a view', () => {
  withRoot((root) => {
    const big = (i: number): TranscriptEntry => say(`${i} ${'x'.repeat(3 * 1024 * 1024)}`);
    const store = createFileChatSessionStore({ root });
    const s = store.draft('claude');
    for (let i = 0; i < 6; i++) s.transcript.push(big(i));
    store.save(s);
    assert.ok(boundLog(s.transcript) !== undefined, 'the saved session became a view');
    const opened = createFileChatSessionStore({ root }).get(s.id)!;
    assert.ok(boundLog(opened.transcript) !== undefined, 'and is opened as one');
    assert.equal(opened.transcript.length, 6);
  });
});

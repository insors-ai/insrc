/**
 * Story E20261211a21e8a34:S001 t11 — memory stays bounded while a very large chat is loaded and scrolled.
 *
 *   npx tsx --test --test-force-exit src/chat/__tests__/heap-bounded.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeSync, mkdtempSync, openSync, readdirSync, rmSync, statSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createChatPanelHost, type ChatPanelChannel } from '../chat-panel.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import type { TranscriptEntry } from '../session-store.js';

type Posted = { type: string; [key: string]: unknown };

const MB = 1024 * 1024;
const OUTPUT_BYTES = 100 * 1024; // 3400 rows, most of 100 KB: a history over 300 MB

/** Peak resident memory of this process so far, in bytes. */
const peakRss = (): number => process.resourceUsage().maxRSS * 1024;

/**
 * Five segments of 50 MB are held at most (four older ones and the current one). Peak resident memory also
 * holds the process itself, the parse of one page, and what the runtime has not yet given back, so the bound
 * is that plus 150 MB. A history three times the size must stay under the same bound: the memory does not
 * follow the size of the history (a 900 MB history held whole would pass 900 MB).
 */
const BOUND = 5 * 50 * MB + 150 * MB;
const START = peakRss();

async function loadAndScroll(ROWS: number, minBytes: number): Promise<void> {
  const base = mkdtempSync(join(tmpdir(), 'heap-bounded-'));
  try {
    const options = { root: join(base, 'chats'), lockRoot: join(base, 'locks') };
    const seed = createFileChatSessionStore(options);
    const chat = seed.create('claude');
    seed.append(chat.id, { role: 'user', text: 'start', at: 't' } as TranscriptEntry);
    const file = join(options.root, readdirSync(options.root).find((f) => f.endsWith('.rows.ndjson'))!);
    // the rest of the history is written straight to the file, a row at a time
    const fd = openSync(file, 'a');
    const filler = 'x'.repeat(OUTPUT_BYTES);
    for (let i = 0; i < ROWS; i++) {
      const row: TranscriptEntry = i % 10 === 0
        ? ({ role: 'user', text: `question ${i}`, at: 't' } as TranscriptEntry)
        : ({ role: 'tool-result', command: `cmd ${i}`, output: `${i} ${filler}`, at: 't' } as TranscriptEntry);
      writeSync(fd, `${JSON.stringify(row)}\n`);
    }
    closeSync(fd);
    assert.ok(statSync(file).size > minBytes, `the history is ${statSync(file).size} bytes`);

    const store = createFileChatSessionStore(options);
    const posted: Posted[] = [];
    let receive: (m: unknown) => void = () => {};
    const channel: ChatPanelChannel = {
      setHtml: () => {},
      postMessage: (m: unknown) => { posted.push((m as { payload: Posted }).payload); },
      onMessage: (listener: (m: unknown) => void) => { receive = listener; },
      onDidDispose: () => {}, reveal: () => {}, dispose: () => {},
    };
    const host = createChatPanelHost({
      createPanel: () => channel, providers: { available: ['claude'], get: () => ({ async *run() {}, cancel: () => {} }) as never },
      store, cwd: () => base, logger: { info: () => {}, warn: () => {}, error: () => {} },
    });
    host.open();
    receive({ v: 1, payload: { type: 'ready' } });
    receive({ v: 1, payload: { type: 'open-chat', chatId: chat.id } });
    const restored = posted.filter((m) => m.type === 'session-restored').pop()!;
    assert.equal(restored['total'], ROWS + 1, 'every row is counted');

    // scroll to the start, a page at a time, as the view does
    let firstIndex = restored['firstIndex'] as number;
    let largestPost = 0;
    let pages = 0;
    while (firstIndex > 0) {
      const sent = posted.length;
      receive({ v: 1, payload: { type: 'load-older', sessionId: chat.id, before: firstIndex } });
      const page = posted.slice(sent).find((m) => m.type === 'transcript-page');
      assert.ok(page, 'a page answers each request');
      assert.ok((page['firstIndex'] as number) < firstIndex, 'each page reaches further back');
      firstIndex = page['firstIndex'] as number;
      largestPost = Math.max(largestPost, JSON.stringify(page).length);
      pages++;
      posted.length = sent; // the view keeps what it shows; the test need not
    }
    assert.ok(pages > 5, `${pages} pages`);
    // expand one row at the start, and one in the middle
    for (const rowIndex of [1, 1500]) {
      const sent = posted.length;
      receive({ v: 1, payload: { type: 'expand-row', sessionId: chat.id, rowIndex } });
      assert.ok(posted.slice(sent).some((m) => m.type === 'row-expanded'), `row ${rowIndex} expands`);
      posted.length = sent;
    }
    const grown = peakRss() - START;
    assert.ok(grown < BOUND, `peak memory grew by ${Math.round(grown / MB)} MB while a ${Math.round(statSync(file).size / MB)} MB history was loaded and scrolled`);
    assert.ok(largestPost < 64 * MB, `the largest page sent is ${Math.round(largestPost / MB)} MB`);
    host.dispose();
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

test('heap stays bounded while loading and scrolling a generated 300 MB history', { timeout: 600_000 }, async () => {
  await loadAndScroll(3400, 300_000_000);
});

test('and it stays as bounded for a history three times as large', { timeout: 600_000 }, async () => {
  await loadAndScroll(10200, 900_000_000);
});

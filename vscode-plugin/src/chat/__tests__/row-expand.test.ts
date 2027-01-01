import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createChatPanelHost, type ChatPanelChannel } from '../chat-panel.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { EXPANDED_OUTPUT_BYTES, expandRow, rowExpandWebviewSource } from '../row-expand.js';
import { boundLog, logOver, wholeRows } from '../session-index.js';
import { parsePatch } from '../diff-sections.js';
import { blobText, openBlobDiff } from '../blob-diff.js';
import { HAS_GIT, baselineFor, git } from './real-git.js';
import type { SegmentedLog } from '../segmented-log.js';
import type { ChatSession, TranscriptEntry } from '../session-store.js';

type Posted = { type: string; [key: string]: unknown };

const output = (i: number): TranscriptEntry => ({ role: 'tool-result', command: `cmd ${i}`, output: `out ${i}`, at: 't' });

/** A saved chat of `rows`, opened in a panel. */
function panel(rows: readonly TranscriptEntry[], governance?: Partial<NonNullable<Parameters<typeof createChatPanelHost>[0]['editGovernance']>>) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'row-expand-'));
  const options = { root: path.join(base, 'chats'), lockRoot: path.join(base, 'locks') };
  const seed = createFileChatSessionStore(options);
  const chat: ChatSession = { ...seed.create('claude'), title: 'long', transcript: [...rows] };
  seed.save(chat);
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
    ...(governance !== undefined ? { editGovernance: { baseline: {} as never, fs: {} as never, relPath: (p: string) => p, editorDiff: async () => {}, diffView: () => 'chat' as const, ...governance } } : {}),
  });
  host.open();
  receive({ v: 1, payload: { type: 'ready' } });
  receive({ v: 1, payload: { type: 'open-chat', chatId: chat.id } });
  return {
    chat, store, posted,
    send: (type: string, payload: object) => receive({ v: 1, payload: { type, ...payload } }),
    close: () => { host.dispose(); fs.rmSync(base, { recursive: true, force: true }); },
  };
}

/** The part of the DOM the expansion uses. */
class Node_ {
  children: Node_[] = [];
  parentNode: Node_ | null = null;
  className = '';
  textContent = '';
  private handlers: Array<() => void> = [];
  setAttribute(): void {}
  addEventListener(_: string, h: () => void): void { this.handlers.push(h); }
  click(): void { this.handlers.forEach((h) => h()); }
  appendChild(n: Node_): Node_ { n.parentNode = this; this.children.push(n); return n; }
  get nextSibling(): Node_ | null { const p = this.parentNode; return p ? (p.children[p.children.indexOf(this) + 1] ?? null) : null; }
  insertBefore(n: Node_, ref: Node_ | null): Node_ { n.parentNode = this; this.children.splice(ref ? this.children.indexOf(ref) : this.children.length, 0, n); return n; }
  removeChild(n: Node_): Node_ { this.children.splice(this.children.indexOf(n), 1); n.parentNode = null; return n; }
  text(): string { return this.textContent + this.children.map((c) => c.text()).join('|'); }
}

function view(): { host: Node_; show: (m: unknown) => void } {
  const document = { createElement: () => new Node_() };
  const host = new Node_();
  const make = new Function('document', `return (${rowExpandWebviewSource()});`)(document) as (h: Node_) => { show: (m: unknown) => void };
  return { host, show: make(host).show };
}

test('opening a second expansion removes the first', () => {
  const w = panel(Array.from({ length: 450 }, (_, i) => output(i)));
  try {
    const log = boundLog(w.store.get(w.chat.id)!.transcript) as SegmentedLog;
    assert.ok(log !== undefined, 'held by segment');
    const held = log.heldSegments();
    w.send('expand-row', { sessionId: w.chat.id, rowIndex: 3 });
    w.send('expand-row', { sessionId: w.chat.id, rowIndex: 120 });
    w.send('expand-row', { sessionId: w.chat.id, rowIndex: 9999 });
    w.send('expand-row', { sessionId: 'another', rowIndex: 3 });
    const answers = w.posted.filter((m) => m.type === 'row-expanded');
    assert.deepEqual(answers.map((m) => (m['row'] as { output?: string } | undefined)?.output), ['out 3', 'out 120', undefined]);
    assert.deepEqual(log.heldSegments(), held, 'the host keeps no copy');

    const v = view();
    v.show(answers[0]);
    v.show(answers[1]);
    assert.equal(v.host.children.length, 1);
    assert.match(v.host.text(), /out 120/);
    assert.doesNotMatch(v.host.text(), /out 3(?!\d)/);
    v.show(answers[2]);
    assert.equal(v.host.children.length, 1);
    assert.match(v.host.text(), /no longer available/);
  } finally {
    w.close();
  }
});

test('expanded command output over 16 MB is cut with a note', () => {
  const long = 'é'.repeat(EXPANDED_OUTPUT_BYTES / 2 + 10);
  const w = panel([{ role: 'tool-result', command: 'cat big', output: `a${long}`, at: 't' }, output(1)]);
  try {
    w.send('expand-row', { sessionId: w.chat.id, rowIndex: 0 });
    w.send('expand-row', { sessionId: w.chat.id, rowIndex: 1 });
    const [big, small] = w.posted.filter((m) => m.type === 'row-expanded');
    const shown = (big!['row'] as { output: string }).output;
    assert.ok(Buffer.byteLength(shown) <= EXPANDED_OUTPUT_BYTES && Buffer.byteLength(shown) > EXPANDED_OUTPUT_BYTES - 4);
    assert.ok(`a${long}`.startsWith(shown), 'no character is split');
    assert.match(String(big!['note']), /first 16 MB/);
    assert.equal(small!['note'], undefined);
    const kept = w.store.get(w.chat.id)!.transcript;
    assert.equal((wholeRows(logOver(kept), 0, 1)[0] as { output: string }).output.length, long.length + 1, 'the history file keeps all of it');
  } finally {
    w.close();
  }
});

test('a tool result with an empty (null) command expands as it is, with no note', () => {
  const row = { role: 'tool-result', command: null, output: 'ok', at: 't' } as unknown as TranscriptEntry;
  const expanded = expandRow([row], 0);
  assert.deepEqual(expanded.row, row);
  assert.equal(expanded.note, undefined);
});

test('a diff expands to its latest version and is cut at the expansion limit', () => {
  const diff = (extra: object, lines: string[]): TranscriptEntry =>
    ({ role: 'diff', path: 'a.ts', oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, added: 1, removed: 0, lines, at: 't', ...extra }) as TranscriptEntry;
  const rows = [diff({ sid: 's1' }, ['+old']), output(1), diff({ replaces: 's1' }, ['+new', '+more'])];
  assert.deepEqual((expandRow(rows, 0).row as { lines: string[] }).lines, ['+new', '+more']);
  const latest = expandRow(rows, 0).row as { lines: string[] };
  const limit = JSON.stringify({ row: { ...latest, lines: [] }, note: 'The rest of this diff is too large to show here.' }).length + 1024 + 10;
  const cut = expandRow(rows, 0, limit);
  assert.deepEqual((cut.row as { lines: string[] }).lines, ['+new']);
  assert.match(String(cut.note), /too large/);
  assert.ok(Buffer.byteLength(JSON.stringify(cut)) + 1024 <= limit);
  // A row whose other fields alone are over the limit is not sent at all.
  const huge = expandRow([diff({ sid: 's2', path: 'p'.repeat(4096) }, ['+x'])], 0, 2048);
  assert.equal(huge.row, undefined);
  assert.match(String(huge.note), /too large/);
  assert.deepEqual(expandRow([...rows, diff({ replaces: 's1', withdrawn: true }, [])], 0), {});
  assert.deepEqual(expandRow([{ role: 'user', text: 'hi', at: 't' }], 0), {});
});

test('a saved command longer than 1 MB expands whole, and is cut only when the answer would pass the limit', () => {
  const command = `echo ${'x'.repeat(3 * 1024 * 1024)}`;
  const rows: TranscriptEntry[] = [{ role: 'tool-result', command, output: 'done', at: 't' }];
  const whole = expandRow(rows, 0);
  assert.equal((whole.row as { command: string }).command, command);
  assert.equal(whole.note, undefined);
  const cut = expandRow(rows, 0, 2 * 1024 * 1024);
  assert.equal((cut.row as { command: string }).command.length, 1024 * 1024);
  assert.match(String(cut.note), /1 MB of the command/);
  assert.equal(expandRow(rows, 0, 1024).row, undefined);
});

test('a short chat shows its saved diff and command as previews and expands each to the whole row', () => {
  const long = Array.from({ length: 30 }, (_, i) => `+line ${i}`);
  const diff = { role: 'diff', sid: 's', path: 'a.ts', oldStart: 1, oldLines: 1, newStart: 1, newLines: 30, added: 30, removed: 0, lines: long, at: 't' } as TranscriptEntry;
  const w = panel([diff, { role: 'tool-result', command: 'ls', output: 'a\nb\nc\nd\ne', at: 't' }, { role: 'user', text: 'hi', at: 't' } as TranscriptEntry]);
  try {
    const restored = w.posted.filter((m) => m.type === 'session-restored').pop()!;
    const rows = restored['transcript'] as Array<{ role: string; preview?: boolean; lines?: string[]; output?: string }>;
    assert.equal(rows[0]!.preview, true);
    assert.equal(rows[0]!.lines!.length, 8);
    assert.equal(rows[1]!.preview, true);
    assert.equal(rows[1]!.output, 'a\nb\nc');
    assert.equal(rows[2]!.preview, undefined);
    w.send('expand-row', { sessionId: w.chat.id, rowIndex: 0 });
    w.send('expand-row', { sessionId: w.chat.id, rowIndex: 1 });
    const [d, c] = w.posted.filter((m) => m.type === 'row-expanded');
    assert.deepEqual((d!['row'] as { lines: string[] }).lines, long);
    assert.equal((c!['row'] as { output: string }).output, 'a\nb\nc\nd\ne');
    // the page answering 'load-older' is cut the same way
    w.send('load-older', { sessionId: w.chat.id, before: 3 });
    const page = w.posted.filter((m) => m.type === 'transcript-page').pop()!;
    assert.equal((page['rows'] as Array<{ preview?: boolean }>)[0]!.preview, true);
    assert.equal(w.store.get(w.chat.id)!.transcript.some((r) => (r as { preview?: boolean }).preview === true), false, 'the chat itself stays whole');
  } finally {
    w.close();
  }
});

test('a diff of a file with a patch over 16 MB opens the diff view', { skip: !HAS_GIT }, async () => {
  // a real repository, and a real change whose patch is over 16 MB
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'big-diff-'));
  const lineOf = (tag: string, i: number): string => `${tag} ${String(i).padStart(7, '0')} ${'x'.repeat(16)}\n`;
  const make = (tag: string): string => Array.from({ length: 300_000 }, (_, i) => lineOf(tag, i)).join('');
  git(repo, 'init', '-q');
  fs.writeFileSync(path.join(repo, 'big.txt'), make('before'));
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'init');
  const baseline = baselineFor(repo, repo);
  const handle = await baseline.snapshot(repo);
  fs.writeFileSync(path.join(repo, 'big.txt'), make('after'));
  const patch = (await baseline.changes(handle))!;
  await baseline.release(handle);
  const [section] = parsePatch(patch);
  assert.ok(section!.fileDiffBytes! > 16 * 1024 * 1024, `the patch is ${section!.fileDiffBytes} bytes`);
  assert.equal(section!.lines.length, 400, 'the saved section stays cut at 400 lines');
  // the two versions can be read from git, so the diff view can show them
  assert.equal(git(repo, 'cat-file', 'blob', section!.oldBlob!).slice(0, 12), 'before 00000');
  assert.equal(git(repo, 'cat-file', 'blob', section!.newBlob!).slice(0, 11), 'after 00000');
  // the production opener, over real git: it opens the two versions side by side, and the provider serves their text
  const shown: Array<[string, string, string]> = [];
  const readBlob = async (id: string): Promise<string | undefined> => { try { return git(repo, 'cat-file', 'blob', id); } catch { return undefined; } };
  const realOpen = (t: { path: string; oldBlob?: string | undefined; newBlob?: string | undefined }) => openBlobDiff(t, {
    hasBlob: async (id) => { try { git(repo, 'cat-file', '-e', `${id}^{blob}`); return true; } catch { return false; } },
    showDiff: async (l, r, title) => { shown.push([l, r, title]); },
  });
  assert.equal(await realOpen({ path: 'big.txt', oldBlob: section!.oldBlob, newBlob: section!.newBlob }), true);
  const [[left, right]] = shown as [[string, string, string]];
  const textOf = (u: string): Promise<string> => blobText(u.slice(u.indexOf(':') + 1), readBlob);
  assert.equal(await textOf(left), make('before'), 'the left side is the file before the turn');
  assert.equal(await textOf(right), make('after'), 'the right side is the file after it');
  assert.equal(await realOpen({ path: 'big.txt', oldBlob: 'f'.repeat(40), newBlob: section!.newBlob }), false, 'a version git does not have opens nothing');
  assert.equal(shown.length, 1);
  // a version that is gone after the diff was opened is an error the host can report, never an empty document
  await assert.rejects(blobText('/' + 'f'.repeat(40) + '/big.txt', readBlob), /no longer has this version/);
  assert.equal(await blobText('/empty', readBlob), '');
  const big = { role: 'diff', sid: 'b', ...section!, at: 't' } as TranscriptEntry;
  const legacy = { role: 'diff', sid: 'c', path: 'old.txt', oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, added: 1, removed: 1, lines: ['-a', '+b'], at: 't' } as TranscriptEntry;
  const opened: Array<{ path: string; oldBlob?: string | undefined; newBlob?: string | undefined }> = [];
  const notes: string[] = [];
  let available = true;
  const w = panel([big, legacy, { role: 'user', text: 'x', at: 't' } as TranscriptEntry], {
    openBlobDiff: async (t) => { if (available) opened.push(t); return available; },
    notify: (m) => { notes.push(m); },
  });
  try {
    const wait = () => new Promise((r) => setTimeout(r, 20));
    w.send('open-row-diff', { sessionId: w.chat.id, rowIndex: 0 });
    await wait();
    assert.deepEqual(opened, [{ path: 'big.txt', oldBlob: section!.oldBlob, newBlob: section!.newBlob }]);
    assert.equal(w.posted.some((m) => m.type === 'row-expanded'), false, 'nothing is expanded in the chat');
    assert.deepEqual(notes, []);
    // git no longer has a version: a message is shown, and the row stays as it is
    available = false;
    w.send('open-row-diff', { sessionId: w.chat.id, rowIndex: 0 });
    await wait();
    assert.equal(notes.length, 1);
    // a row saved before the ids were recorded has nothing to open: the same message, and it still expands its saved lines
    w.send('open-row-diff', { sessionId: w.chat.id, rowIndex: 1 });
    await wait();
    assert.equal(notes.length, 2);
    w.send('expand-row', { sessionId: w.chat.id, rowIndex: 1 });
    const expanded = w.posted.filter((m) => m.type === 'row-expanded').pop()!;
    assert.deepEqual((expanded['row'] as { lines: string[] }).lines, ['-a', '+b']);
    assert.equal(w.store.get(w.chat.id)!.transcript.length, 3);
  } finally {
    w.close();
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('an expansion is drawn by the chat, and the row\'s own button shows it is open and closes it', () => {
  const document = { createElement: () => new Node_() };
  const host = new Node_();
  // a row with its button, found by its place
  const row = new Node_();
  const button = new Node_();
  button.className = 'insrc-expand';
  button.textContent = '\u2922';
  row.appendChild(button);
  host.appendChild(row);
  const find = (n: Node_, sel: string): Node_ | null =>
    sel === '.insrc-expand' ? (n.children.find((c) => c.className === 'insrc-expand') ?? null) : (n === host ? row : null);
  (host as unknown as { querySelector: typeof find }).querySelector = (sel: string) => find(host, sel);
  (row as unknown as { querySelector: typeof find }).querySelector = (sel: string) => find(row, sel);
  const make = new Function('document', `return (${rowExpandWebviewSource()});`)(document) as (h: Node_, reg?: () => unknown) => { show: (m: unknown) => void; clear: () => void; isOpen: (i: number) => boolean };
  const themed = new Node_();
  themed.className = 'insrc-diffw';
  const view = make(host, () => ({ expanded: () => themed }));
  view.show({ rowIndex: 3, row: { role: 'diff', path: 'a.ts', lines: ['+x'] } });
  const box = host.children.find((c) => c.className.startsWith('insrc-expanded'))!;
  assert.equal(box.className, 'insrc-expanded insrc-expanded--drawn');
  assert.equal(box.children[0], themed, 'drawn by the chat\'s own renderer');
  assert.equal(box.children.some((c) => c.className === 'insrc-expanded__close'), false, 'no separate close control');
  assert.equal(view.isOpen(3), true);
  assert.equal(button.textContent, '\u2921', 'the row\'s own button shows it is open');
  view.clear();
  assert.equal(view.isOpen(3), false);
  assert.equal(host.children.some((c) => c.className.startsWith('insrc-expanded')), false, 'the expansion is gone');
  assert.equal(button.textContent, '\u2922', 'and the button is as before');
  // without a renderer the plain form is shown
  make(host).show({ rowIndex: 3, row: { role: 'tool-result', command: 'ls', output: 'a' } });
  assert.ok(host.children.some((c) => c.className === 'insrc-expanded'));
});

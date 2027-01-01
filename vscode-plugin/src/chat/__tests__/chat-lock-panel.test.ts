/**
 * ISSUE-f90ce6f9ae6ea9c2 — the chat panel holds the lock of the chat it shows.
 *
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts
 *
 * Two chat hosts stand for two windows over one chat directory and one lock directory.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createChatLocks } from '../chat-lock.js';
import { createChatPanelHost, OPEN_ELSEWHERE_NOTICE, type ChatPanelChannel, type ChatPanelHostDeps } from '../chat-panel.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { DatabaseSync } from 'node:sqlite';
import { createChatQueueStore, type SqliteDatabase } from '../chat-queue-store.js';
import { createChatQueueWorker, type QueuedTurnRunner } from '../chat-queue-worker.js';
import { WEBVIEW_TO_HOST_TYPES, type TranscriptEntry, type WebviewToHostType } from '../protocol.js';
import type { ProviderRegistry, StreamAdapter } from '../cli-adapter.js';
import { tick, waitFor } from './fixtures.js';

type Payload = { type: string; [k: string]: unknown };

function fakeChannel() {
  const posted: Payload[] = [];
  let message: ((m: unknown) => void) | undefined;
  let disposed: (() => void) | undefined;
  let visibility: ((v: boolean) => void) | undefined;
  return {
    posted,
    send: (type: string, extra: Record<string, unknown> = {}) => message?.({ v: 1, payload: { type, ...extra } }),
    close: () => disposed?.(),
    show: (v: boolean) => visibility?.(v),
    channel: {
      setHtml: () => {},
      postMessage: (m: unknown) => { posted.push((m as { payload: Payload }).payload); },
      onMessage: (l: (m: unknown) => void) => { message = l; },
      onDidDispose: (l: () => void) => { disposed = l; },
      onVisibility: (l: (v: boolean) => void) => { visibility = l; },
      reveal: () => {},
      dispose: () => {},
    } as ChatPanelChannel,
  };
}

const row = (n: number): TranscriptEntry => ({ role: 'user', text: `row ${n}`, at: new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString() } as TranscriptEntry);

const snapshot = (dir: string): Record<string, string> =>
  Object.fromEntries(fs.readdirSync(dir).filter((n) => !fs.statSync(join(dir, n)).isDirectory()).sort().map((n) => [n, fs.readFileSync(join(dir, n), 'utf8')]));

function twoWindows(rows = 3) {
  const base = fs.mkdtempSync(join(tmpdir(), 'chat-lock-panel-'));
  const chats = join(base, 'chats');
  let runs = 0;
  const gates: Array<() => void> = [];
  let gated = false;
  const adapter: StreamAdapter = {
    async *run() {
      const turnId = `t${++runs}`;
      if (gated) await new Promise<void>((r) => gates.push(r));
      yield { kind: 'done', turnId, ok: true } as const;
    },
    cancel: () => {}, decide: () => ({ delivered: true }), capabilities: { resume: true },
  };
  /** From now on a turn runs until finish() is called. */
  const hold = (): void => { gated = true; };
  const finish = (): void => { gated = false; for (const open of gates.splice(0)) open(); };
  const providers: ProviderRegistry = { available: ['claude'], get: () => adapter };
  const seed = createFileChatSessionStore({ root: chats, lockRoot: join(base, 'store-locks') });
  const chat = seed.create('claude');
  for (let i = 0; i < rows; i++) seed.append(chat.id, row(i));
  const queued = createChatQueueStore({ path: join(base, 'queue.sqlite'), openDatabase: (p) => new DatabaseSync(p) as unknown as SqliteDatabase, now: () => Date.now(), pluginVersion: 't' });
  const queue = (runner: QueuedTurnRunner) => createChatQueueWorker({ store: queued, claim: { windowKey: 'w-test', pid: process.pid }, runner, isAlive: () => false, now: () => Date.now() });
  const window = (pid: number, withQueue = false, extra: Partial<ChatPanelHostDeps> = {}) => {
    const locks = createChatLocks({ fs, lockDir: join(base, 'chat-locks'), hostPid: pid, isAlive: () => true });
    const store = createFileChatSessionStore({ root: chats, lockRoot: join(base, 'store-locks'), heldElsewhere: (id) => locks.heldElsewhere(id) });
    const fc = fakeChannel();
    const warnings: string[] = [];
    const host = createChatPanelHost({
      createPanel: () => fc.channel, providers, store, cwd: () => base, chatLocks: locks,
      ...(withQueue ? { queue } : {}),
      ...extra,
      logger: { info: () => {}, warn: (m: string) => warnings.push(m), error: (m: string) => warnings.push(m) },
    });
    host.open();
    if (withQueue) fc.send('ready'); // the queue runs a message once the page is ready
    const restored = (): Payload => fc.posted.filter((m) => m.type === 'session-restored').at(-1)!;
    return { fc, host, locks, warnings, restored };
  };
  return { base, chats, chat, window, queued, seed, hold, finish, runs: () => runs };
}

/** One plausible payload for every message that would change a chat. */
const CHANGING: Partial<Record<WebviewToHostType, Record<string, unknown>>> = {
  'submit-turn': { text: 'hello' },
  'outbox-cancel': { seq: 1 }, 'outbox-dismiss': { seq: 1 }, 'outbox-resend': { seq: 1 }, 'outbox-retry-now': { seq: 1 },
  'cancel-turn': {},
  'set-run-config': { model: 'opus', effort: 'high' },
  'set-edit-mode': { mode: 'auto' },
  'set-permission-mode': { mode: 'auto' },
  'edit-decision': { path: 'a.ts', accept: false },
  'permission-decision': { requestId: 'r1', decision: 'approve' },
  'selection-decision': { requestId: 'r1', selected: ['a'] },
  'attach-image': { mime: 'image/png', dataBase64: 'AAAA' },
  'pick-attachments': {},
  'remove-attachment': { attachmentId: 'x' },
  'qa-recover': {}, 'qa-source-recover': {}, 'qa-transfer': {}, 'qa-draft': {}, 'qa-resolve': {},
  'docs-decision': { artifactId: 'a', decision: 'approve', comments: [] },
  'open-companion': { artifactId: 'a', relPath: 'b' },
  'open-doc': { artifactId: 'a' }, 'docs-ask-chat': { artifactId: 'a' },
};

test('a second window shows a held chat read-only and every changing message is refused with both files unchanged', async () => {
  const w = twoWindows();
  const a = w.window(10);
  const b = w.window(20, true);
  a.fc.send('open-chat', { chatId: w.chat.id });
  assert.equal(a.restored()['sessionId'], w.chat.id);
  assert.equal(a.restored()['readOnly'], undefined);
  b.fc.send('open-chat', { chatId: w.chat.id });
  assert.equal(b.restored()['sessionId'], w.chat.id);
  assert.equal(b.restored()['readOnly'], OPEN_ELSEWHERE_NOTICE);

  const before = snapshot(w.chats);
  for (const [type, extra] of Object.entries(CHANGING)) {
    const warned = b.warnings.length;
    b.fc.send(type, extra);
    assert.ok(b.warnings.slice(warned).some((m) => m.includes(`${type} refused`)), type);
  }
  assert.deepEqual(b.host.submitExternal('from the review pane'), { kind: 'unavailable', note: OPEN_ELSEWHERE_NOTICE });
  await tick(20);
  assert.equal(w.runs(), 0);
  assert.deepEqual(snapshot(w.chats), before);
  assert.ok(b.fc.posted.some((m) => m.type === 'insert-into-input' && m['text'] === 'hello'), 'typed text is handed back');

  // What does not change the chat still answers.
  const warned = b.warnings.length;
  b.fc.send('load-older', { sessionId: w.chat.id, before: 2 });
  assert.ok(b.fc.posted.some((m) => m.type === 'transcript-page'));
  for (const type of ['ready', 'open-run-picker', 'open-attachment', 'open-link', 'open-code-ref'] as const) b.fc.send(type, { attachmentId: 'x', url: 'https://example.com', path: 'a.ts' });
  assert.ok(!b.warnings.slice(warned).some((m) => m.includes('refused:')));
  assert.equal(b.restored()['readOnly'], OPEN_ELSEWHERE_NOTICE, 'a reloaded page is told again');
  b.fc.send('new-chat', { provider: 'claude' });
  assert.notEqual(b.restored()['sessionId'], w.chat.id);
  assert.equal(b.restored()['readOnly'], undefined);
  a.host.dispose();
  b.host.dispose();
  w.queued.close();
  fs.rmSync(w.base, { recursive: true, force: true });
});

test('every webview message is either answered by a read-only chat or listed as changing it', () => {
  const answered = ['ready', 'open-run-picker', 'new-chat', 'open-chat', 'load-older', 'expand-row', 'open-row-diff', 'open-attachment', 'open-link', 'open-code-ref',
    'qa-transfer-query', 'qa-preserve-text', 'scratch-open-menu', 'scratch-new', 'scratch-browse', 'scratch-open', 'scratch-delete', 'send-to-chat',
    // Migration reads/copies and the independent fresh-chat escape do not edit
    // the locked source; other migration actions enforce their own native gate.
    'migration-query', 'migration-copy', 'migration-command', 'migration-action', 'migration-retained',
    // Story 2737080fb55fb7d5/s1: reads the locked chat and opens another; it writes nothing to it.
    'handover-start'];
  assert.deepEqual([...WEBVIEW_TO_HOST_TYPES].filter((t) => !answered.includes(t) && !(t in CHANGING)), []);
});

test('switching chats or closing the tab gives the shown chat up, hiding the tab does not', () => {
  const w = twoWindows();
  const a = w.window(10);
  const b = w.window(20);
  const open = (): unknown => { b.fc.send('open-chat', { chatId: w.chat.id }); return b.restored()['readOnly']; };
  a.fc.send('open-chat', { chatId: w.chat.id });
  a.fc.show(false);
  assert.equal(open(), OPEN_ELSEWHERE_NOTICE, 'a hidden tab still holds its chat');
  a.fc.show(true);
  a.fc.send('new-chat', { provider: 'claude' });
  assert.equal(open(), undefined, 'switching gives it up');
  // Now the second window has it, and the first one comes back to it read-only.
  a.fc.send('open-chat', { chatId: w.chat.id });
  assert.equal(a.restored()['readOnly'], OPEN_ELSEWHERE_NOTICE);
  b.fc.close();
  a.fc.send('open-chat', { chatId: w.chat.id });
  assert.equal(a.restored()['readOnly'], undefined, 'closing the tab gives it up');
  a.host.dispose();
  assert.deepEqual(fs.readdirSync(join(w.base, 'chat-locks')), []);
  b.host.dispose();
  fs.rmSync(w.base, { recursive: true, force: true });
});

test('a window that takes a chat over shows what the previous holder wrote', async () => {
  const w = twoWindows();
  const a = w.window(10);
  const b = w.window(20);
  a.fc.send('open-chat', { chatId: w.chat.id });
  a.fc.send('new-chat', { provider: 'claude' });
  b.fc.send('open-chat', { chatId: w.chat.id });
  b.fc.send('submit-turn', { text: 'written by the second window' });
  await waitFor(() => JSON.stringify(snapshot(w.chats)).includes('written by the second window'));
  b.fc.send('new-chat', { provider: 'claude' });
  await tick(20);
  a.fc.send('open-chat', { chatId: w.chat.id });
  assert.ok(JSON.stringify(a.restored()['transcript']).includes('written by the second window'));
  a.host.dispose();
  b.host.dispose();
  fs.rmSync(w.base, { recursive: true, force: true });
});

test('a reload that takes a read-only chat over re-reads it first', async () => {
  const w = twoWindows();
  const a = w.window(10);
  const b = w.window(20);
  a.fc.send('open-chat', { chatId: w.chat.id });
  b.fc.send('open-chat', { chatId: w.chat.id });
  a.fc.send('submit-turn', { text: 'written while the other window watched' });
  await waitFor(() => JSON.stringify(snapshot(w.chats)).includes('written while the other window watched'));
  await tick(20); // the turn ends before the tab is closed
  a.fc.close();
  b.fc.send('ready');
  assert.equal(b.restored()['readOnly'], undefined);
  assert.ok(JSON.stringify(b.restored()['transcript']).includes('written while the other window watched'));
  a.host.dispose();
  b.host.dispose();
  fs.rmSync(w.base, { recursive: true, force: true });
});

const held = (w: ReturnType<typeof twoWindows>, id: string): boolean => fs.existsSync(join(w.base, 'chat-locks', `${id}.chat.lock`));

test('switching away keeps the lock while a turn runs or a message is queued, then releases it', async () => {
  const w = twoWindows();
  const a = w.window(10, true);
  const b = w.window(20);
  const readOnly = (): unknown => { b.fc.send('open-chat', { chatId: w.chat.id }); const r = b.restored()['readOnly']; b.fc.send('new-chat', { provider: 'claude' }); return r; };
  a.fc.send('open-chat', { chatId: w.chat.id });
  w.hold();
  a.fc.send('submit-turn', { text: 'first' });
  a.fc.send('submit-turn', { text: 'second' });
  await waitFor(() => w.runs() === 1);
  a.fc.send('new-chat', { provider: 'claude' });
  assert.equal(readOnly(), OPEN_ELSEWHERE_NOTICE, 'one turn running and one message queued');
  w.finish();
  await waitFor(() => w.runs() === 2 && !held(w, w.chat.id));
  assert.equal(readOnly(), undefined, 'both finished');

  // A message cancelled or dismissed before it ran releases the chat too.
  a.fc.send('open-chat', { chatId: w.chat.id });
  const sent = w.queued.enqueue({ key: `${w.chat.id}::x`, sessionId: w.chat.id, turnId: 'x', windowKey: 'w-test', origin: 'typed', text: 'third', attachments: [] });
  assert.ok(sent.ok);
  w.queued.cancel(w.queued.list().at(-1)!.seq);
  a.fc.send('new-chat', { provider: 'claude' });
  await waitFor(() => !held(w, w.chat.id));
  a.host.dispose();
  b.host.dispose();
  w.queued.close();
  fs.rmSync(w.base, { recursive: true, force: true });
});

test('a reloaded window holds the chats of its pending messages again, and only those', async () => {
  const w = twoWindows();
  const other = w.seed.create('claude');
  w.seed.append(other.id, row(1));
  // A message of a window that is not this one, then this window's own.
  w.queued.presence({ windowKey: 'w-other', pid: process.pid });
  for (const [chat, windowKey] of [[other.id, 'w-other'], [w.chat.id, 'w-test']] as const) {
    assert.ok(w.queued.enqueue({ key: `${chat}::q`, sessionId: chat, turnId: 'q', windowKey, origin: 'typed', text: 'queued', attachments: [] }).ok);
  }
  const a = w.window(10, true);
  await waitFor(() => held(w, w.chat.id));
  assert.ok(!held(w, other.id));
  a.host.dispose();
  w.queued.close();
  fs.rmSync(w.base, { recursive: true, force: true });
});

test('the detached-turn observer and a queued run act only on a chat the window holds', async () => {
  const w = twoWindows();
  const a = w.window(10);
  const b = w.window(20, true);
  a.fc.send('open-chat', { chatId: w.chat.id });
  const before = snapshot(w.chats);
  const sent = w.queued.enqueue({ key: `${w.chat.id}::q`, sessionId: w.chat.id, turnId: 'q', windowKey: 'w-test', origin: 'typed', text: 'queued here', attachments: [] });
  assert.ok(sent.ok);
  await waitFor(() => w.queued.list().some((r) => r.state === 'failed'));
  assert.equal(w.runs(), 0);
  assert.equal(w.queued.list()[0]!.error, OPEN_ELSEWHERE_NOTICE);
  assert.deepEqual(snapshot(w.chats), before);
  b.host.dispose();

  // A turn whose window is gone, in a chat the first window still shows.
  w.seed.setStatus(w.chat.id, 'working');
  const saved = w.seed.get(w.chat.id)!;
  saved.liveTurn = { cursor: { turnId: 't9', generation: 1, offset: 0 }, ownerHostPid: 999, pid: 1234, startedAt: 1 };
  w.seed.save(saved);
  let resumed = 0;
  const resuming: StreamAdapter = {
    async *run() {}, cancel: () => {}, decide: () => ({ delivered: true }), capabilities: { resume: true },
    async *resume() { resumed++; yield { kind: 'done', turnId: 't9', ok: true } as const; },
  };
  const observing = snapshot(w.chats);
  const c = w.window(30, false, {
    providers: { available: ['claude'], get: () => resuming },
    sessionOutput: { registerCursor: () => {}, unregisterCursor: () => {}, oldestRetainedGeneration: async () => 1 } as never,
    observerTimerMs: 10, hostPid: 1, isAlive: () => false,
  });
  await tick(60);
  assert.equal(resumed, 0, 'held elsewhere: not observed');
  assert.deepEqual(snapshot(w.chats), observing);
  a.host.dispose();
  await waitFor(() => w.seed.get(w.chat.id)?.liveTurn === undefined);
  assert.equal(resumed, 1);
  await waitFor(() => !held(w, w.chat.id), 2000, 'the observer gives the chat back');
  c.host.dispose();
  w.queued.close();
  fs.rmSync(w.base, { recursive: true, force: true });
});

test('a followed turn keeps the chat held until its process exits, although following it fails', async () => {
  const w = twoWindows();
  w.seed.setStatus(w.chat.id, 'working');
  const saved = w.seed.get(w.chat.id)!;
  saved.liveTurn = { cursor: { turnId: 't9', generation: 1, offset: 0 }, ownerHostPid: 0, pid: 1234, startedAt: 1 };
  w.seed.save(saved);
  let running = true;
  let followed = 0;
  const unreadable: StreamAdapter = {
    async *run() {}, cancel: () => {}, decide: () => ({ delivered: true }), capabilities: { resume: true },
    async *resume() { followed++; yield { kind: 'error', turnId: 't9', message: 'unreadable', observationFailure: true } as const; },
  };
  const a = w.window(10, false, {
    providers: { available: ['claude'], get: () => unreadable },
    sessionOutput: { registerCursor: () => {}, unregisterCursor: () => {}, oldestRetainedGeneration: async () => 1 } as never,
    observerTimerMs: 60_000, hostPid: 1, isAlive: () => running,
  });
  const b = w.window(20);
  a.fc.send('open-chat', { chatId: w.chat.id });
  await waitFor(() => followed >= 1); // the follow, and possibly the observer as well
  a.fc.send('new-chat', { provider: 'claude' });
  await tick(600);
  assert.ok(held(w, w.chat.id), 'the process still runs');
  b.fc.send('open-chat', { chatId: w.chat.id });
  assert.equal(b.restored()['readOnly'], OPEN_ELSEWHERE_NOTICE);
  running = false;
  await waitFor(() => !held(w, w.chat.id));
  a.host.dispose();
  b.host.dispose();
  fs.rmSync(w.base, { recursive: true, force: true });
});

test('a queued message that fails releases the chat, and so does dismissing it', async () => {
  const w = twoWindows();
  let runs = 0;
  const failing: StreamAdapter = {
    async *run() { yield { kind: 'error', turnId: `f${++runs}`, message: 'bad request' } as const; },
    cancel: () => {}, decide: () => ({ delivered: true }), capabilities: { resume: true },
  };
  const a = w.window(10, true, { providers: { available: ['claude'], get: () => failing } });
  a.fc.send('open-chat', { chatId: w.chat.id });
  a.fc.send('submit-turn', { text: 'fails' });
  a.fc.send('new-chat', { provider: 'claude' });
  await waitFor(() => w.queued.list().some((r) => r.state === 'failed') && !held(w, w.chat.id));
  a.fc.send('open-chat', { chatId: w.chat.id });
  a.fc.send('outbox-dismiss', { seq: w.queued.list()[0]!.seq });
  a.fc.send('new-chat', { provider: 'claude' });
  await waitFor(() => w.queued.list().length === 0 && !held(w, w.chat.id));
  a.host.dispose();
  w.queued.close();
  fs.rmSync(w.base, { recursive: true, force: true });
});

test("a viewer follows the holder's new rows and becomes writable after the holder releases", async () => {
  const w = twoWindows();
  const a = w.window(10);
  const b = w.window(20, false, { viewerTimerMs: 10 });
  const c = w.window(30, false, { viewerTimerMs: 10 });
  const restores = (v: typeof b): number => v.fc.posted.filter((m) => m.type === 'session-restored').length;
  const shows = (v: typeof b, text: string): boolean => JSON.stringify(v.restored()['transcript']).includes(text);
  a.fc.send('open-chat', { chatId: w.chat.id });
  b.fc.send('open-chat', { chatId: w.chat.id });
  c.fc.send('open-chat', { chatId: w.chat.id });
  const still = restores(b);
  await tick(50);
  assert.equal(restores(b), still, 'nothing new: the view is left alone');

  a.fc.send('submit-turn', { text: 'written while they watch' });
  await waitFor(() => shows(b, 'written while they watch') && shows(c, 'written while they watch'));
  assert.equal(b.restored()['readOnly'], OPEN_ELSEWHERE_NOTICE);
  await tick(20);

  a.fc.send('new-chat', { provider: 'claude' });
  await waitFor(() => b.restored()['readOnly'] === undefined || c.restored()['readOnly'] === undefined);
  await tick(50);
  const [winner, other] = b.restored()['readOnly'] === undefined ? [b, c] : [c, b];
  assert.equal(other.restored()['readOnly'], OPEN_ELSEWHERE_NOTICE, 'only one viewer takes it');
  assert.ok(shows(winner, 'written while they watch'));

  // The timer is over for the window that now holds it, and for one that switches away or closes.
  const settled = restores(winner);
  w.seed.append(w.chat.id, row(50));
  await tick(50);
  assert.equal(restores(winner), settled, 'the holder is not refreshed');
  await waitFor(() => shows(other, 'row 50'));
  other.fc.send('new-chat', { provider: 'claude' });
  const switched = restores(other);
  winner.fc.send('new-chat', { provider: 'claude' });
  await tick(50);
  assert.equal(restores(other), switched, 'switched away: no more refreshes');
  other.fc.send('open-chat', { chatId: w.chat.id });
  a.fc.send('open-chat', { chatId: w.chat.id });
  assert.equal(a.restored()['readOnly'], OPEN_ELSEWHERE_NOTICE);
  a.host.dispose();
  b.host.dispose();
  c.host.dispose();
  const closed = a.fc.posted.length;
  await tick(50);
  assert.equal(a.fc.posted.length, closed, 'disposed: no more refreshes');
  assert.deepEqual(fs.readdirSync(join(w.base, 'chat-locks')), []);
  fs.rmSync(w.base, { recursive: true, force: true });
});

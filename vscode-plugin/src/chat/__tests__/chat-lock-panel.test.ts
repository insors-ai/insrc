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
import { createChatPanelHost, OPEN_ELSEWHERE_NOTICE, type ChatPanelChannel } from '../chat-panel.js';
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
  const adapter: StreamAdapter = {
    // eslint-disable-next-line require-yield
    async *run() { runs++; }, cancel: () => {}, decide: () => ({ delivered: true }), capabilities: { resume: true },
  };
  const providers: ProviderRegistry = { available: ['claude'], get: () => adapter };
  const seed = createFileChatSessionStore({ root: chats, lockRoot: join(base, 'store-locks') });
  const chat = seed.create('claude');
  for (let i = 0; i < rows; i++) seed.append(chat.id, row(i));
  const queued = createChatQueueStore({ path: join(base, 'queue.sqlite'), openDatabase: (p) => new DatabaseSync(p) as unknown as SqliteDatabase, now: () => Date.now(), pluginVersion: 't' });
  const queue = (runner: QueuedTurnRunner) => createChatQueueWorker({ store: queued, claim: { windowKey: 'w-test', pid: process.pid }, runner, isAlive: () => false, now: () => Date.now() });
  const window = (pid: number, withQueue = false) => {
    const locks = createChatLocks({ fs, lockDir: join(base, 'chat-locks'), hostPid: pid, isAlive: () => true });
    const store = createFileChatSessionStore({ root: chats, lockRoot: join(base, 'store-locks'), heldElsewhere: (id) => locks.heldElsewhere(id) });
    const fc = fakeChannel();
    const warnings: string[] = [];
    const host = createChatPanelHost({
      createPanel: () => fc.channel, providers, store, cwd: () => base, chatLocks: locks,
      ...(withQueue ? { queue } : {}),
      logger: { info: () => {}, warn: (m: string) => warnings.push(m), error: (m: string) => warnings.push(m) },
    });
    host.open();
    const restored = (): Payload => fc.posted.filter((m) => m.type === 'session-restored').at(-1)!;
    return { fc, host, locks, warnings, restored };
  };
  return { base, chats, chat, window, queued, runs: () => runs };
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
  'open-doc': { artifactId: 'a' },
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
  const answered = ['ready', 'open-run-picker', 'new-chat', 'open-chat', 'load-older', 'open-attachment', 'open-link', 'open-code-ref',
    'qa-transfer-query', 'qa-preserve-text', 'scratch-open-menu', 'scratch-new', 'scratch-browse', 'scratch-open', 'scratch-delete', 'send-to-chat'];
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
  a.fc.close();
  b.fc.send('ready');
  assert.equal(b.restored()['readOnly'], undefined);
  assert.ok(JSON.stringify(b.restored()['transcript']).includes('written while the other window watched'));
  a.host.dispose();
  b.host.dispose();
  fs.rmSync(w.base, { recursive: true, force: true });
});

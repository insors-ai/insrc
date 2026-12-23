/**
 * A chat kept from before the chat-storage upgrade is shown as a transcript that is never changed.
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createChatLocks } from '../chat-lock.js';
import { createChatPanelHost, RETAINED_NOTICE, type ChatPanelChannel } from '../chat-panel.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { retainedRow, RETAINED_ROW_PLACEHOLDER } from '../qa-retained-history.js';
import type { ChatSessionStore, TranscriptEntry } from '../session-store.js';
import type { ProviderRegistry, StreamAdapter } from '../cli-adapter.js';
import { tick } from './fixtures.js';

type Payload = { type: string; [k: string]: unknown };
const row = (n: number): TranscriptEntry => ({ role: 'user', text: `row ${n}`, at: new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString() } as TranscriptEntry);

function setup(opts: { locks: boolean; retained: boolean; viewerTimerMs?: number; wrap?: boolean }) {
  const base = fs.mkdtempSync(join(tmpdir(), 'chat-retained-panel-'));
  const chats = join(base, 'chats'), lockDir = join(base, 'chat-locks');
  let runs = 0;
  const adapter: StreamAdapter = { async *run() { runs++; yield { kind: 'done', turnId: 't', ok: true } as const; }, cancel: () => {}, decide: () => ({ delivered: true }), capabilities: { resume: true } };
  const providers: ProviderRegistry = { available: ['claude'], get: () => adapter };
  const seed = createFileChatSessionStore({ root: chats, lockRoot: join(base, 'store-locks') });
  const chat = seed.create('claude');
  for (let i = 0; i < 3; i++) seed.append(chat.id, row(i));
  seed.append(chat.id, { role: 'widget', at: '2026-01-01T00:01:00.000Z' } as never);
  const inner = createFileChatSessionStore({ root: chats, lockRoot: join(base, 'store-locks') });
  const store: ChatSessionStore = opts.wrap ? { ...inner, get: (id) => { const s = inner.get(id); return s && { ...s, transcript: s.transcript.map(retainedRow) }; } } : inner;
  const posted: Payload[] = [];
  let message: ((m: unknown) => void) | undefined;
  const channel = { setHtml: () => {}, postMessage: (m: unknown) => { posted.push((m as { payload: Payload }).payload); }, onMessage: (l: (m: unknown) => void) => { message = l; }, onDidDispose: () => {}, onVisibility: () => {}, reveal: () => {}, dispose: () => {} } as ChatPanelChannel;
  const locks = createChatLocks({ fs, lockDir, hostPid: 10, isAlive: () => true });
  const holds: string[] = [];
  const spy = { ...locks, hold: (...a: Parameters<typeof locks.hold>) => { holds.push(String(a[0])); return locks.hold(...a); } };
  const warnings: string[] = [];
  const host = createChatPanelHost({ createPanel: () => channel, providers, store, cwd: () => base,
    ...(opts.locks ? { chatLocks: spy } : {}), isRetainedChat: opts.retained ? (id) => id === chat.id : undefined,
    ...(opts.viewerTimerMs ? { viewerTimerMs: opts.viewerTimerMs } : {}),
    logger: { info: () => {}, warn: (m: string) => warnings.push(m), error: (m: string) => warnings.push(m) } });
  host.open();
  const send = (type: string, extra: Record<string, unknown> = {}) => message?.({ v: 1, payload: { type, ...extra } });
  const restored = () => posted.filter((m) => m.type === 'session-restored');
  const files = () => Object.fromEntries(fs.readdirSync(chats).map((n) => [n, fs.readFileSync(join(chats, n), 'utf8')]));
  return { base, chat, send, posted, restored, warnings, holds, host, files, runs: () => runs, done: () => { host.dispose(); fs.rmSync(base, { recursive: true, force: true }); } };
}

for (const locks of [true, false]) {
  test(`a retained chat is read-only with the retained notice and no lock, ${locks ? 'with' : 'without'} chatLocks`, async () => {
    const w = setup({ locks, retained: true });
    w.send('open-chat', { chatId: w.chat.id });
    assert.equal(w.restored().at(-1)!['readOnly'], RETAINED_NOTICE);
    assert.ok(!w.holds.includes(w.chat.id), 'no lock is taken for the retained chat');
    const before = w.files();
    w.send('submit-turn', { text: 'hello' });
    assert.ok(w.warnings.some((m) => m.includes('submit-turn refused')));
    assert.ok(w.posted.some((m) => m.type === 'insert-into-input' && m['text'] === 'hello'), 'typed text is handed back');
    await tick(20);
    assert.equal(w.runs(), 0, 'nothing is dispatched or continued');
    assert.deepEqual(w.files(), before);
    w.send('load-older', { sessionId: w.chat.id, before: 2 });
    assert.ok(w.posted.some((m) => m.type === 'transcript-page'), 'reading still works');
    w.done();
  });
}

test('no viewer timer runs for a retained chat, so it is not re-rendered or made writable', async () => {
  const w = setup({ locks: true, retained: true, viewerTimerMs: 10 });
  w.send('open-chat', { chatId: w.chat.id });
  const shown = w.restored().length;
  await tick(120);
  assert.equal(w.restored().length, shown);
  assert.equal(w.restored().at(-1)!['readOnly'], RETAINED_NOTICE);
  w.done();
});

test('a chat that is not retained, and a chat after a retained one, keep their ordinary behaviour', async () => {
  const w = setup({ locks: false, retained: true });
  w.send('open-chat', { chatId: w.chat.id });
  assert.equal(w.restored().at(-1)!['readOnly'], RETAINED_NOTICE);
  w.send('new-chat', { provider: 'claude' });
  assert.equal(w.restored().at(-1)!['readOnly'], undefined);
  w.done();
  const n = setup({ locks: true, retained: false });
  n.send('open-chat', { chatId: n.chat.id });
  assert.equal(n.restored().at(-1)!['readOnly'], undefined);
  n.done();
});

test('a retained row of an unsupported kind shows as a labelled marker and the chat still opens', () => {
  const w = setup({ locks: true, retained: true, wrap: true });
  w.send('open-chat', { chatId: w.chat.id });
  const rows = w.restored().at(-1)!['transcript'] as { role: string; text?: string }[];
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.at(-1), { role: 'marker', text: RETAINED_ROW_PLACEHOLDER, at: '2026-01-01T00:01:00.000Z' });
  assert.equal(rows[0]!.text, 'row 0');
  w.done();
});

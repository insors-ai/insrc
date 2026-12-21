/**
 * Story E20261211a21e8a34:S001 t7 — the chat panel while a save it needs fails.
 *
 * Run: npx tsx --test --test-force-exit src/chat/__tests__/save-blocked-panel.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createChatPanelHost, type ChatPanelChannel } from '../chat-panel.js';
import { createFileChatSessionStore, nodeSessionFilesFs, type SessionFilesFs } from '../session-file-store.js';
import type { ProviderRegistry, StreamAdapter } from '../cli-adapter.js';
import type { TranscriptEntry } from '../session-store.js';
import { waitFor } from './fixtures.js';

type Payload = { type: string; [k: string]: unknown };

const REPLY = 150;

/** A window on a saved chat of 95 rows whose disk fills as soon as the reply starts. */
function pausingChat() {
  const base = fs.mkdtempSync(join(tmpdir(), 'save-blocked-'));
  let failing = false;
  const guard = <A extends unknown[], R>(op: (...args: A) => R) => (...args: A): R => {
    if (failing) throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' });
    return op(...args);
  };
  const real = nodeSessionFilesFs;
  const files: SessionFilesFs = {
    ...real,
    writeText: guard(real.writeText), appendText: guard(real.appendText), copyRange: guard(real.copyRange),
    truncate: guard(real.truncate), rename: guard(real.rename),
  };
  const options = { root: join(base, 'chats'), lockRoot: join(base, 'locks') };
  const seed = createFileChatSessionStore(options);
  const chat = seed.create('claude');
  for (let i = 0; i < 95; i++) seed.append(chat.id, { role: 'user', text: `row ${i}`, at: 't' } as TranscriptEntry);

  let pulled = 0;
  let runs = 0;
  const adapter: StreamAdapter = {
    async *run() {
      const turnId = `t${++runs}`;
      failing = true; // the disk fills while the reply arrives
      for (let i = 0; i < REPLY; i++) { pulled++; yield { kind: 'assistant-delta', turnId, text: `part ${i};` } as const; }
      yield { kind: 'done', turnId, ok: true } as const;
    },
    cancel: () => {}, decide: () => ({ delivered: true }), capabilities: { resume: true },
  };
  const providers: ProviderRegistry = { available: ['claude'], get: () => adapter };
  const posted: Payload[] = [];
  let message: ((m: unknown) => void) | undefined;
  const channel: ChatPanelChannel = {
    setHtml: () => {},
    postMessage: (m: unknown) => { posted.push((m as { payload: Payload }).payload); },
    onMessage: (l: (m: unknown) => void) => { message = l; },
    onDidDispose: () => {}, onVisibility: () => {}, reveal: () => {}, dispose: () => {},
  } as ChatPanelChannel;
  const send = (type: string, extra: Record<string, unknown> = {}): void => message?.({ v: 1, payload: { type, ...extra } });
  const store = createFileChatSessionStore({ ...options, fs: files });
  const host = createChatPanelHost({ createPanel: () => channel, providers, store, cwd: () => base, saveRetryMs: 10, logger: { info: () => {}, warn: () => {}, error: () => {} } });
  return { base, chat, options, host, send, posted, pulled: () => pulled, runs: () => runs, recover: () => { failing = false; } };
}

test('a failed save blocks the chat, holds the next reply event and refuses a new message, and a later successful save resumes with every row once', async () => {
  const w = pausingChat();
  const { base, chat, options, host, send, posted } = w;
  try {
    host.open();
    send('open-chat', { chatId: chat.id });
    send('submit-turn', { text: 'go' });

    await waitFor(() => posted.some((m) => m.type === 'save-blocked' && m['blocked'] === true), 10_000);
    const held = w.pulled();
    await new Promise((r) => setTimeout(r, 60)); // several retries
    assert.equal(w.pulled(), held, 'no further event is read');
    assert.ok(held <= 101, `at most one buffer of unsaved rows, read ${held}`);

    const before = posted.length;
    send('submit-turn', { text: 'another' });
    assert.ok(posted.slice(before).some((m) => m.type === 'insert-into-input' && m['text'] === 'another'), 'the typed text is handed back');
    assert.equal(w.runs(), 1);

    w.recover();
    await waitFor(() => posted.some((m) => m.type === 'save-blocked' && m['blocked'] === false), 10_000);
    await waitFor(() => w.pulled() === REPLY, 10_000);
    const rows = (): TranscriptEntry[] => createFileChatSessionStore(options).get(chat.id)!.transcript.slice();
    await waitFor(() => rows().filter((r) => r.role === 'assistant').length === REPLY, 10_000);
    const all = rows();
    assert.deepEqual(all.filter((r) => r.role === 'assistant').map((r) => (r as { text: string }).text), Array.from({ length: REPLY }, (_, i) => `part ${i};`));
    assert.deepEqual(all.filter((r) => r.role === 'user').map((r) => (r as { text: string }).text), [...Array.from({ length: 95 }, (_, i) => `row ${i}`), 'go']);
  } finally {
    host.dispose();
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('Stop while the chat is paused ends the turn and takes in no more of its output', async () => {
  const w = pausingChat();
  const { base, chat, options, host, send, posted } = w;
  try {
    host.open();
    send('open-chat', { chatId: chat.id });
    send('submit-turn', { text: 'go' });
    await waitFor(() => posted.some((m) => m.type === 'save-blocked' && m['blocked'] === true), 10_000);
    const held = w.pulled();
    send('cancel-turn');
    await new Promise((r) => setTimeout(r, 40));
    w.recover();
    await waitFor(() => posted.some((m) => m.type === 'save-blocked' && m['blocked'] === false), 10_000);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(w.pulled(), held, 'the unread output is not read');
    const replied = createFileChatSessionStore(options).get(chat.id)!.transcript.slice().filter((r) => r.role === 'assistant').length;
    assert.equal(replied, held - 1, 'the held event is not taken into the chat');
  } finally {
    host.dispose();
    fs.rmSync(base, { recursive: true, force: true });
  }
});

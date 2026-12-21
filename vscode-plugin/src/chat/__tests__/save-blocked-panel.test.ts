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
import { createSaveGate } from '../save-gate.js';
import { boundLog, releaseRows } from '../session-index.js';
import type { SegmentedLog } from '../segmented-log.js';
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
  return { base, chat, options, host, send, posted, pulled: () => pulled, runs: () => runs, recover: () => { failing = false; }, fail: () => { failing = true; }, channel, store };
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
    assert.ok(held <= 5, `at most one buffer of unsaved rows, read ${held}`);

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

test('a turn read in the background stops while a save fails, and goes on with every row once after it succeeds', async () => {
  const w = pausingChat();
  const { base, chat, options } = w;
  const seed = createFileChatSessionStore(options);
  const orphan = seed.get(chat.id)!;
  orphan.status = 'working';
  orphan.liveTurn = { cursor: { turnId: 't9', generation: 1, offset: 0 }, ownerHostPid: 0, pid: 1234, startedAt: 1 };
  seed.save(orphan);
  const offsets: number[] = [];
  const adapter: StreamAdapter = {
    async *run() {}, cancel: () => {}, decide: () => ({ delivered: true }), capabilities: { resume: true },
    async *resume({ cursor }, o) {
      offsets.push(cursor.offset);
      if (offsets.length === 1) w.fail();
      for (let i = cursor.offset; i < REPLY; i++) {
        if (o.signal?.aborted) return;
        o.onProgress?.({ ...cursor, offset: i + 1 });
        yield { kind: 'assistant-delta', turnId: 't9', text: `part ${i};` } as const;
      }
      yield { kind: 'done', turnId: 't9', ok: true } as const;
    },
  };
  const warnings: string[] = [];
  const host = createChatPanelHost({
    createPanel: () => w.channel, providers: { available: ['claude'], get: () => adapter }, store: w.store, cwd: () => base,
    sessionOutput: { registerCursor: () => {}, unregisterCursor: () => {}, oldestRetainedGeneration: async () => 1, recoverTurn: async () => undefined } as never,
    observerTimerMs: 15, observerTickBudgetMs: 5_000, saveRetryMs: 10, hostPid: 1, isAlive: () => false,
    logger: { info: () => {}, warn: (m: string) => warnings.push(m), error: () => {} },
  });
  try {
    host.open();
    await waitFor(() => warnings.some((m) => m.includes('it is paused')), 10_000);
    const reads = offsets.length;
    await new Promise((r) => setTimeout(r, 80)); // several observer ticks
    assert.equal(offsets.length, reads, 'nothing more is read while paused');
    assert.equal(createFileChatSessionStore(options).get(chat.id)!.observerCheckpoint, undefined, 'the checkpoint has not moved');
    w.recover();
    await waitFor(() => createFileChatSessionStore(options).get(chat.id)!.liveTurn === undefined, 10_000);
    const replied = createFileChatSessionStore(options).get(chat.id)!.transcript.slice().filter((r) => r.role === 'assistant').map((r) => (r as { text: string }).text);
    assert.deepEqual(replied, Array.from({ length: REPLY }, (_, i) => `part ${i};`));
  } finally {
    host.dispose();
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('a short chat whose saves fail holds no more than one buffer, on screen and off', () => {
  const w = pausingChat();
  const { base, chat, options, store } = w;
  const gate = createSaveGate({ save: (s, o) => store.save(s, o), retryMs: 60_000, onChange: () => {} });
  try {
    const session = store.get(chat.id)!;
    assert.equal(session.transcript.length, 95);
    w.fail();
    const say = (i: number): TranscriptEntry => ({ role: 'assistant', text: `part ${i}`, at: 't' } as TranscriptEntry);
    for (let i = 0; i < 20; i++) gate.append(session, say(i));
    assert.equal(gate.blocked(chat.id), true);
    assert.equal(session.transcript.length, 100, 'one buffer: the rest is held back');
    releaseRows(session.transcript);
    assert.equal(session.transcript.length, 100, 'off screen it is still the current buffer only');
    gate.dispose();

    // Once saving works, the chat is held by segment before it passes one buffer.
    w.recover();
    const again = createSaveGate({ save: (s, o) => store.save(s, o), retryMs: 60_000, onChange: () => {} });
    assert.equal(again.append(session, say(100)), 100);
    const log = boundLog(session.transcript) as SegmentedLog;
    assert.ok(log !== undefined, 'held by segment');
    releaseRows(session.transcript);
    assert.deepEqual(log.heldSegments(), [log.segmentCount - 1]);
    assert.equal(createFileChatSessionStore(options).get(chat.id)!.transcript.length, 101, 'leaving the screen saved the newest row');
    again.dispose();
  } finally {
    gate.dispose();
    fs.rmSync(base, { recursive: true, force: true });
  }
});

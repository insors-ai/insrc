/**
 * A chat kept from before the chat-storage upgrade is shown as a transcript that is never changed.
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createChatLocks } from '../chat-lock.js';
import { createChatQueueStore, type SqliteDatabase } from '../chat-queue-store.js';
import { createChatQueueWorker, type QueuedTurnRunner } from '../chat-queue-worker.js';
import { createQueueFactory } from '../chat-queue-setup.js';
import { createChatPanelHost, RETAINED_NOTICE, type ChatPanelChannel } from '../chat-panel.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { retainedSession, RETAINED_ROW_PLACEHOLDER } from '../qa-retained-history.js';
import type { ChatSessionStore, TranscriptEntry } from '../session-store.js';
import type { ProviderRegistry, StreamAdapter } from '../cli-adapter.js';
import { tick } from './fixtures.js';
import type { WebviewToHostType } from '../protocol.js';

type Payload = { type: string; [k: string]: unknown };
const row = (n: number): TranscriptEntry => ({ role: 'user', text: `row ${n}`, at: new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString() } as TranscriptEntry);

const CHANGING: Partial<Record<WebviewToHostType, Record<string, unknown>>> = {
  'submit-turn': { text: 'hello' },
  'outbox-cancel': { seq: 1 }, 'outbox-dismiss': { seq: 1 }, 'outbox-resend': { seq: 1 }, 'outbox-retry-now': { seq: 1 },
  'cancel-turn': {}, 'set-run-config': { model: 'opus', effort: 'high' }, 'set-edit-mode': { mode: 'auto' }, 'set-permission-mode': { mode: 'auto' },
  'edit-decision': { path: 'a.ts', accept: false }, 'permission-decision': { requestId: 'r1', decision: 'approve' }, 'selection-decision': { requestId: 'r1', selected: ['a'] },
  'attach-image': { mime: 'image/png', dataBase64: 'AAAA' }, 'pick-attachments': {}, 'remove-attachment': { attachmentId: 'x' },
  'qa-recover': {}, 'qa-source-recover': {}, 'qa-transfer': {}, 'qa-draft': {}, 'qa-resolve': {},
  'docs-decision': { artifactId: 'a', decision: 'approve', comments: [] }, 'open-companion': { artifactId: 'a', relPath: 'b' }, 'open-doc': { artifactId: 'a' }, 'docs-ask-chat': { artifactId: 'a' },
};

function setup(opts: { locks: boolean; retained: boolean; viewerTimerMs?: number; wrap?: boolean; native?: boolean; upgrade?: { verified: boolean }; handover?: (params: { repo: string; transcript: string }) => Promise<{ context: string; usedChars: number; model: string }>; installed?: boolean; rows?: number; chat?: { provider?: 'claude' | 'codex'; model?: string; effort?: string }; models?: readonly { id: string; aliases: string[]; efforts: string[] }[]; submit?: (text: string) => { ok: true } | { ok: false; note: string }; refuseSave?: () => boolean; cancelFails?: boolean; noMode?: boolean; queue?: (runner: QueuedTurnRunner) => ReturnType<typeof createChatQueueWorker> }) {
  const base = fs.mkdtempSync(join(tmpdir(), 'chat-retained-panel-'));
  const chats = join(base, 'chats'), lockDir = join(base, 'chat-locks');
  let runs = 0;
  const adapter: StreamAdapter = { async *run() { runs++; yield { kind: 'done', turnId: 't', ok: true } as const; }, cancel: () => {}, decide: () => ({ delivered: true }), capabilities: { resume: true } };
  const providers: ProviderRegistry = { available: opts.installed === false ? [] : ['claude'], get: () => adapter };
  const seed = createFileChatSessionStore({ root: chats, lockRoot: join(base, 'store-locks') });
  const chat = seed.create(opts.chat?.provider ?? 'claude', opts.chat);
  for (let i = 0; i < (opts.rows ?? 3); i++) seed.append(chat.id, row(i));
  seed.append(chat.id, { role: 'widget', at: '2026-01-01T00:01:00.000Z' } as never);
  if (opts.handover) { const s = seed.get(chat.id)!; s.title = 'Fix the cache'; if (opts.noMode) delete s.mode; else s.mode = 'manual'; seed.save(s); }
  if (opts.native) { const s = seed.get(chat.id)!; s.nativeSessionId = 'native-1'; seed.save(s); }
  const inner = createFileChatSessionStore({ root: chats, lockRoot: join(base, 'store-locks') });
  const flagRef = { gone: false };
  const store: ChatSessionStore = { ...(opts.wrap ? { ...inner, get: (id: string) => retainedSession(inner.get(id), 'repo-key') } : inner), get: (id: string) => flagRef.gone ? undefined : (opts.wrap ? retainedSession(inner.get(id), 'repo-key') : inner.get(id)),
    save: (...a: Parameters<ChatSessionStore['save']>) => { if (opts.refuseSave?.()) throw new Error('disk full'); inner.save(...a); } };
  const posted: Payload[] = [];
  let message: ((m: unknown) => void) | undefined;
  const channel = { setHtml: () => {}, postMessage: (m: unknown) => { posted.push((m as { payload: Payload }).payload); }, onMessage: (l: (m: unknown) => void) => { message = l; }, onDidDispose: () => {}, onVisibility: () => {}, reveal: () => {}, dispose: () => {} } as ChatPanelChannel;
  const locks = createChatLocks({ fs, lockDir, hostPid: 10, isAlive: () => true });
  const holds: string[] = [];
  const spy = { ...locks, hold: (...a: Parameters<typeof locks.hold>) => { holds.push(String(a[0])); return locks.hold(...a); } };
  const warnings: string[] = [];
  const actions: string[] = [];
  const cancelled: number[] = [];
  const flag = { retained: true, gone: false };
  Object.defineProperty(flag, 'gone', { get: () => flagRef.gone, set: (v: boolean) => { flagRef.gone = v; } });
  const host = createChatPanelHost({ createPanel: () => channel, providers, store, cwd: () => base,
    ...(opts.handover ? { handover: opts.handover } : {}),
    ...(opts.models ? { definitions: async () => ({ version: 1, defaultFamily: 'cli-claude', families: [{ id: 'cli-claude', cliKind: 'claude', displayName: 'Claude CLI', models: opts.models, rejectedModels: [] }] }) as never } : {}),
    ...(opts.locks ? { chatLocks: spy } : {}), isRetainedChat: opts.retained ? (id) => id === chat.id && flag.retained : undefined,
    ...(opts.viewerTimerMs ? { viewerTimerMs: opts.viewerTimerMs } : {}),
    // The chat-storage upgrade as the panel sees it: a verified one gives a status projection for any chat, an unverified one none.
    ...(opts.upgrade ? {
      migrationMaintenance: { notice: 'Upgrade not verified.', command: async () => undefined },
      qaRepoKey: 'repo-key',
      queue: () => ({ windowKey: 'w', onChange: () => {}, dispose: () => {}, migrationProjection: () => opts.upgrade!.verified ? { retained: 1, rows: [] } : undefined,
        migrationAction: async (a: { action: string }) => { actions.push(a.action); return { kind: 'stale', message: 'stale' }; } }) as never,
    } : {}),
    // A queue that only answers whether it took a message; nothing is dispatched.
    ...(opts.submit ? { queue: () => ({ windowKey: 'w', onChange: () => ({ dispose: () => {} }), dispose: () => {}, liveSessionIds: () => new Set<string>(),
      submit: (m: { text: string }) => { const r = opts.submit!(m.text); return r.ok ? { ok: true, message: { seq: 7 } } : r; },
      act: (seq: number, action: string) => { if (action === 'cancel') cancelled.push(seq); return opts.cancelFails ? { ok: false, note: 'busy' } : { ok: true }; } }) as never } : {}),
    ...(opts.queue ? { queue: opts.queue } : {}),
    logger: { info: () => {}, warn: (m: string) => warnings.push(m), error: (m: string) => warnings.push(m) } });
  host.open();
  const send = (type: string, extra: Record<string, unknown> = {}) => message?.({ v: 1, payload: { type, ...extra } });
  const restored = () => posted.filter((m) => m.type === 'session-restored');
  const files = () => Object.fromEntries(fs.readdirSync(chats).map((n) => [n, fs.readFileSync(join(chats, n), 'utf8')]));
  return { flag, base, chat, send, posted, restored, warnings, actions, cancelled, holds, host, files, runs: () => runs, done: () => { host.dispose(); fs.rmSync(base, { recursive: true, force: true }); } };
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

test('every changing message is refused in a retained chat, including a chat with a native session, and nothing changes', async () => {
  for (const native of [false, true]) {
    const w = setup({ locks: true, retained: true, native });
    w.send('open-chat', { chatId: w.chat.id });
    const before = w.files();
    for (const [type, extra] of Object.entries(CHANGING)) {
      const warned = w.warnings.length;
      w.send(type, extra);
      assert.ok(w.warnings.slice(warned).some((m) => m.includes(`${type} refused`)), `${type} (native ${native})`);
    }
    assert.equal((w.host.submitExternal('from the review pane') as { kind: string }).kind, 'unavailable', 'a message from the review pane is not queued');
    await tick(20);
    assert.equal(w.runs(), 0, 'nothing is dispatched or continued natively');
    assert.deepEqual(w.files(), before);
    assert.ok(!w.holds.includes(w.chat.id));
    w.done();
  }
});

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

test('a retained chat stays read-only when its copy is damaged and the window reloads', async () => {
  const w = setup({ locks: true, retained: true });
  w.send('open-chat', { chatId: w.chat.id });
  assert.equal(w.restored().at(-1)!['readOnly'], RETAINED_NOTICE);
  // The copy is damaged: the store no longer claims the chat and cannot read it.
  w.flag.retained = false; w.flag.gone = true;
  w.holds.length = 0;
  w.send('ready');
  await tick(20);
  assert.equal(w.restored().at(-1)!['readOnly'], RETAINED_NOTICE, 'still the retained notice after the reload');
  assert.ok(!w.holds.includes(w.chat.id), 'no lock is taken on the stale transcript');
  w.send('submit-turn', { text: 'hello' });
  await tick(20);
  assert.equal(w.runs(), 0, 'nothing is sent');
  w.done();
});

test("Panel: a verified upgrade sends 'controls' to a writable chat and 'status' to a locked one, and no part when unverified", () => {
  for (const verified of [true, false]) {
    const w = setup({ locks: true, retained: true, upgrade: { verified } });
    const status = () => w.posted.filter((m) => m.type === 'migration-state').at(-1)!;
    const expect = (part: string) => assert.equal(status()['part'], verified ? part : undefined, `${part}, verified=${verified}`);
    w.send('open-chat', { chatId: w.chat.id });
    assert.equal(w.restored().at(-1)!['readOnly'], RETAINED_NOTICE);
    expect('status');
    assert.equal(status()['projection'] !== undefined, verified);
    w.send('new-chat', { provider: 'claude' });
    assert.equal(w.restored().at(-1)!['readOnly'], undefined);
    expect('controls');
    assert.equal(status()['message'], verified ? undefined : 'Upgrade not verified.');
    w.send('migration-query');
    expect('controls');
    w.send('open-chat', { chatId: w.chat.id });
    expect('status');
    w.done();
  }
});

test('Panel: a locked chat still refuses resume, skip and resend', async () => {
  const w = setup({ locks: true, retained: true, upgrade: { verified: true } });
  const act = (action: string) => {
    const status = w.posted.filter((m) => m.type === 'migration-state').at(-1)!;
    const target = { repoKey: 'repo-key', sessionId: status['sessionId'], generationId: randomUUID(), migrationId: randomUUID(), viewGeneration: status['viewGeneration'] };
    w.send('migration-action', { target, revision: 0, actionId: randomUUID(), action, selected: [{ seq: 1, hash: 'a'.repeat(64) }], ...(action === 'confirm-resend' ? { confirmation: randomUUID() } : {}) });
  };
  const all = ['resume', 'skip', 'review-resend', 'confirm-resend'];
  w.send('open-chat', { chatId: w.chat.id });
  const before = w.files();
  for (const action of all) act(action);
  await tick(20);
  assert.deepEqual(w.actions, [], 'nothing reaches the recovery work from a locked chat');
  assert.deepEqual(w.files(), before);
  w.send('new-chat', { provider: 'claude' });
  for (const action of all) act(action);
  await tick(20);
  assert.deepEqual(w.actions, all, 'the same messages are taken in a writable chat');
  w.done();
});

const states = (posted: readonly Payload[]): Payload[] => posted.filter((m) => m.type === 'handover-state');

test("Panel: pressing it opens a new chat with the old chat's provider and mode, sends the note and context as an ordinary message, titles it and leaves the old chat unchanged", async () => {
  for (const [usedAll, noMode] of [[true, false], [false, false], [true, true]] as const) {
    const asked: { repo: string; transcript: string }[] = [];
    const w = setup({ locks: true, retained: true, noMode, handover: async (p) => { asked.push(p); return { context: 'We were fixing the cache.', usedChars: usedAll ? p.transcript.length : 5, model: 'm' }; } });
    w.send('open-chat', { chatId: w.chat.id });
    const before = w.files();
    const readers = createFileChatSessionStore({ root: join(w.base, 'chats'), lockRoot: join(w.base, 'store-locks') });
    assert.equal(readers.get(w.chat.id)!.mode, noMode ? undefined : 'manual');
    w.send('handover-start');
    await tick(50);
    assert.deepEqual(asked, [{ repo: w.base, transcript: 'User: row 0\n\nUser: row 1\n\nUser: row 2' }]);
    const shown = w.restored().at(-1)!;
    assert.notEqual(shown['sessionId'], w.chat.id);
    assert.equal(shown['readOnly'], undefined);
    const sent = w.posted.filter((m) => m.type === 'user-row').at(-1)!;
    const text = sent['text'] as string;
    assert.match(text, /^This is a handover from an earlier chat\./);
    assert.match(text, /Do not run any command, change any file or take any other action until I ask\. Reply only by confirming what you understood\./);
    assert.ok(text.endsWith('<handover>\nWe were fixing the cache.\n</handover>'));
    assert.equal(text.includes('Only the newest part of the earlier chat was read'), !usedAll);
    assert.equal(w.runs(), 1, 'sent and run like any message');
    const after = w.files();
    for (const [name, content] of Object.entries(before)) assert.equal(after[name], content, `the old chat's ${name} is unchanged`);
    const saved = createFileChatSessionStore({ root: join(w.base, 'chats'), lockRoot: join(w.base, 'store-locks') }).get(shown['sessionId'] as string)!;
    assert.equal(saved.title, 'Handover: Fix the cache');
    assert.equal(saved.provider, 'claude');
    assert.equal(saved.mode, noMode ? undefined : 'manual', 'the old chat\'s mode, or none when it stores none');
    assert.equal(saved.model, undefined);
    assert.equal(saved.effort, undefined);
    w.done();
  }
});

test("Panel: the new chat takes the old chat's model and effort, and neither with another CLI, when the chat stores none, or for a model the CLI no longer lists", async () => {
  const models = [{ id: 'model-a', aliases: ['a'], efforts: ['low', 'high'] }];
  const cases: [string, { provider?: 'claude' | 'codex'; model?: string; effort?: string }, string | undefined, string | undefined][] = [
    ['both carried', { model: 'model-a', effort: 'high' }, 'model-a', 'high'],
    ['stored none', {}, undefined, undefined],
    ['another CLI, the old one not being installed', { provider: 'codex', model: 'model-a', effort: 'high' }, undefined, undefined],
    ['model no longer listed', { model: 'model-gone', effort: 'high' }, undefined, undefined],
    ['effort the model does not offer', { model: 'model-a', effort: 'max' }, 'model-a', undefined],
  ];
  for (const [name, chat, model, effort] of cases) {
    const w = setup({ locks: true, retained: true, chat, models, handover: async (p) => ({ context: 'c', usedChars: p.transcript.length, model: 'm' }) });
    await tick(20); // the model list is read when the panel opens
    w.send('open-chat', { chatId: w.chat.id });
    w.send('handover-start');
    await tick(50);
    const id = w.restored().at(-1)!['sessionId'] as string;
    assert.notEqual(id, w.chat.id, name);
    const saved = createFileChatSessionStore({ root: join(w.base, 'chats'), lockRoot: join(w.base, 'store-locks') }).get(id)!;
    assert.equal(saved.provider, 'claude', name);
    assert.equal(saved.model, model, name);
    assert.equal(saved.effort, effort, name);
    assert.equal(w.runs(), 1, name);
    w.done();
  }
});

test('Panel: showing a locked chat whose saved model is no longer listed changes none of its files', async () => {
  const models = [{ id: 'model-a', aliases: ['a'], efforts: ['low', 'high'] }];
  const w = setup({ locks: true, retained: true, chat: { model: 'model-gone', effort: 'high' }, models });
  const before = w.files();
  w.send('open-chat', { chatId: w.chat.id }); // shown before the model list is read, and again when it arrives
  await tick(20);
  w.send('ready');
  await tick(20);
  assert.equal(w.restored().at(-1)!['readOnly'], RETAINED_NOTICE);
  assert.deepEqual(w.files(), before);
  w.done();
});

test('Panel: a failure makes no chat and offers the button again; a second press while working does nothing; switching chats drops the result', async () => {
  const cases: readonly (readonly [string, RegExp])[] = [
    ['daemon is not running — start it with: insrc daemon start', /the daemon is not running/],
    ['unknown method: conversation.handover', /too old/],
    ['repo-not-registered: not registered', /not registered/],
    ['model-unavailable: quota', /could not write the handover/],
    ['daemon did not reply within 300000 ms (timeout)', /within five minutes/],
    ['empty-context: the model answered with no text', /wrote nothing/],
  ];
  for (const [error, sentence] of cases) {
    let calls = 0;
    const w = setup({ locks: true, retained: true, handover: async () => { calls++; throw new Error(error); } });
    w.send('open-chat', { chatId: w.chat.id });
    const before = w.files();
    w.send('handover-start');
    await tick(20);
    const last = states(w.posted).at(-1)!;
    assert.equal(last['state'], 'failed', error);
    assert.match(last['text'] as string, sentence);
    assert.equal(w.restored().at(-1)!['sessionId'], w.chat.id, 'no new chat');
    assert.deepEqual(w.files(), before);
    w.send('handover-start');
    await tick(20);
    assert.equal(calls, 2, 'it can be pressed again');
    w.done();
  }

  // the chat queue refuses the message: the locked chat stays, says why, and no chat is listed
  {
    let take = false;
    const sent: string[] = [];
    const w = setup({ locks: true, retained: true, handover: async () => ({ context: 'c', usedChars: 1, model: 'm' }),
      submit: (text) => { if (!take) return { ok: false, note: 'The chat queue is busy in another window; send the message again in a moment.' }; sent.push(text); return { ok: true }; } });
    w.send('open-chat', { chatId: w.chat.id });
    const listed = () => createFileChatSessionStore({ root: join(w.base, 'chats'), lockRoot: join(w.base, 'store-locks') }).list().filter((c) => c.title.startsWith('Handover:'));
    w.send('handover-start');
    await tick(50);
    assert.equal(w.restored().at(-1)!['sessionId'], w.chat.id, 'the locked chat stays on screen');
    assert.equal(states(w.posted).at(-1)!['state'], 'failed');
    assert.equal(states(w.posted).at(-1)!['text'], 'Could not start a new chat: The chat queue is busy in another window; send the message again in a moment.');
    assert.deepEqual(listed(), []);
    take = true;
    w.send('handover-start');
    await tick(50);
    assert.notEqual(w.restored().at(-1)!['sessionId'], w.chat.id);
    assert.equal(sent.length, 1);
    assert.match(sent[0]!, /^This is a handover from an earlier chat\./);
    assert.equal(listed().length, 1, 'the chat is saved once the queue has its message');
    w.done();
  }
  // the new chat cannot be saved, with a queue and without one, and whether or not the queued message can be
  // withdrawn: the locked chat stays
  for (const [queued, cancelFails] of [[true, false], [true, true], [false, false]] as const) {
    let broken = false;
    const w = setup({ locks: true, retained: true, handover: async () => ({ context: 'c', usedChars: 1, model: 'm' }),
      refuseSave: () => broken, cancelFails, ...(queued ? { submit: () => ({ ok: true }) as const } : {}) });
    w.send('open-chat', { chatId: w.chat.id });
    const before = w.files();
    broken = true;
    w.send('handover-start');
    await tick(50);
    assert.equal(w.restored().at(-1)!['sessionId'], w.chat.id, `the locked chat stays on screen, queued=${queued} cancelFails=${cancelFails}`);
    assert.equal(states(w.posted).at(-1)!['text'], 'Could not start a new chat: the new chat could not be saved.');
    assert.deepEqual(w.cancelled, queued ? [7] : []);
    assert.equal(w.runs(), 0);
    assert.deepEqual(w.files(), before);
    broken = false;
    w.send('handover-start');
    await tick(50);
    assert.notEqual(w.restored().at(-1)!['sessionId'], w.chat.id, 'pressed again, it works');
    w.done();
  }
  // no installed CLI, and a damaged copy: the daemon is not called
  for (const [opts, damage, sentence] of [[{ installed: false }, false, /no agent CLI/], [{}, true, /cannot be read/]] as const) {
    let calls = 0;
    const w = setup({ locks: true, retained: true, ...opts, handover: async () => { calls++; return { context: 'c', usedChars: 1, model: 'm' }; } });
    w.send('open-chat', { chatId: w.chat.id });
    if (damage) w.flag.gone = true;
    w.send('handover-start');
    await tick(20);
    assert.match(states(w.posted).at(-1)!['text'] as string, sentence);
    assert.equal(calls, 0);
    w.done();
  }

  // a second press while working, then a switch to another chat and back
  let calls = 0;
  let answer: () => void = () => {};
  const w = setup({ locks: true, retained: true, handover: () => new Promise((resolve) => { calls++; answer = () => resolve({ context: 'c', usedChars: 1, model: 'm' }); }) });
  w.send('open-chat', { chatId: w.chat.id });
  w.send('handover-start');
  w.send('handover-start');
  assert.equal(calls, 1);
  w.send('ready');
  assert.equal(states(w.posted).at(-1)!['state'], 'working', 'a reload shows it is still working');
  w.send('new-chat', { provider: 'claude' });
  w.send('open-chat', { chatId: w.chat.id });
  const restores = w.restored().length;
  answer();
  await tick(20);
  assert.equal(w.restored().length, restores, 'the result is dropped');
  assert.equal(w.runs(), 0);
  assert.ok(!w.posted.some((m) => m.type === 'user-row'));
  w.done();
});

test('Panel: a press while the model list is not loaded makes no chat and no model call when the new chat would take a saved model or effort, and goes ahead when it would not', async () => {
  for (const chat of [{ model: 'model-a' }, { effort: 'high' }]) {
    let calls = 0;
    const models = [{ id: 'model-a', aliases: ['a'], efforts: ['low', 'high'] }];
    const w = setup({ locks: true, retained: true, chat, models, handover: async () => { calls++; return { context: 'c', usedChars: 1, model: 'm' }; } });
    w.send('open-chat', { chatId: w.chat.id }); // before the model list has arrived
    const before = w.files();
    w.send('handover-start');
    assert.equal(states(w.posted).at(-1)!['text'], 'Could not start a new chat: the list of models has not loaded yet; try again in a moment.');
    assert.equal(calls, 0);
    assert.equal(w.restored().at(-1)!['sessionId'], w.chat.id);
    assert.deepEqual(w.files(), before);
    await tick(20); // now it has arrived
    w.send('handover-start');
    await tick(50);
    assert.notEqual(w.restored().at(-1)!['sessionId'], w.chat.id, 'pressed again, it works');
    assert.equal(w.runs(), 1);
    w.done();
  }
  // the window that holds the chat saves a model this one has not re-read: the saved chat decides
  {
    let calls = 0;
    const w = setup({ locks: true, retained: false, chat: {}, models: [{ id: 'model-a', aliases: ['a'], efforts: ['low'] }], handover: async () => { calls++; return { context: 'c', usedChars: 1, model: 'm' }; } });
    const otherWindow = createChatLocks({ fs, lockDir: join(w.base, 'chat-locks'), hostPid: 20, isAlive: () => true });
    assert.ok(otherWindow.hold(w.chat.id, 'shown'));
    w.send('open-chat', { chatId: w.chat.id });
    const theirs = createFileChatSessionStore({ root: join(w.base, 'chats'), lockRoot: join(w.base, 'store-locks') });
    const saved = theirs.get(w.chat.id)!;
    saved.model = 'model-a';
    theirs.save(saved);
    const before = w.files();
    w.send('handover-start');
    assert.equal(states(w.posted).at(-1)!['text'], 'Could not start a new chat: the list of models has not loaded yet; try again in a moment.');
    assert.equal(calls, 0);
    assert.deepEqual(w.files(), before);
    otherWindow.dropAll();
    w.done();
  }
  // nothing to carry over: a model list that never loads does not stand in the way
  for (const chat of [{}, { provider: 'codex', model: 'model-a', effort: 'high' }] as const) {
    const w = setup({ locks: true, retained: true, chat, handover: async () => ({ context: 'c', usedChars: 1, model: 'm' }) });
    w.send('open-chat', { chatId: w.chat.id });
    w.send('handover-start');
    await tick(50);
    assert.notEqual(w.restored().at(-1)!['sessionId'], w.chat.id);
    assert.equal(w.runs(), 1);
    w.done();
  }
});

test('Panel: a handover through the session-lease queue runs the message once and saves the new chat', async () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'chat-retained-leases-'));
  const factory = createQueueFactory({ mode: 'session-leases', path: join(dir, 'repo.sqlite'), openDatabase: (p) => new DatabaseSync(p) as unknown as SqliteDatabase,
    now: () => Date.now(), pluginVersion: 't', claim: { windowKey: 'w-test', pid: process.pid }, isAlive: () => true, log: { info: () => {}, warn: () => {}, error: () => {} }, notify: () => {} })!;
  const w = setup({ locks: true, retained: true, handover: async () => ({ context: 'c', usedChars: 1, model: 'm' }), queue: factory });
  w.send('ready');
  w.send('open-chat', { chatId: w.chat.id });
  w.send('handover-start');
  await tick(200);
  const id = w.restored().at(-1)!['sessionId'] as string;
  assert.notEqual(id, w.chat.id);
  assert.equal(w.runs(), 1);
  const saved = createFileChatSessionStore({ root: join(w.base, 'chats'), lockRoot: join(w.base, 'store-locks') }).get(id)!;
  assert.equal(saved.title, 'Handover: Fix the cache');
  assert.equal(saved.transcript.length, 2, 'the message and its reply');
  w.done();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Panel: a chat that becomes writable while the context is being made gets no new chat', async () => {
  let answer: () => void = () => {};
  const w = setup({ locks: true, retained: false, viewerTimerMs: 10, handover: () => new Promise((resolve) => { answer = () => resolve({ context: 'c', usedChars: 1, model: 'm' }); }) });
  const otherWindow = createChatLocks({ fs, lockDir: join(w.base, 'chat-locks'), hostPid: 20, isAlive: () => true });
  assert.ok(otherWindow.hold(w.chat.id, 'shown'));
  w.send('open-chat', { chatId: w.chat.id });
  assert.ok(w.restored().at(-1)!['readOnly'], 'locked while the other window has it');
  w.send('handover-start');
  otherWindow.dropAll();
  await tick(60);
  assert.equal(w.restored().at(-1)!['readOnly'], undefined, 'the other window let go');
  const restores = w.restored().length;
  answer();
  await tick(20);
  assert.equal(w.restored().length, restores, 'the result is dropped');
  assert.equal(w.runs(), 0);
  assert.ok(!w.posted.some((m) => m.type === 'user-row'));
  w.done();
});

test('Panel: a handover message that could not be withdrawn finds no chat in the real queue and fails without running', async () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'chat-retained-queue-'));
  const queueStore = createChatQueueStore({ path: join(dir, 'repo.sqlite'), openDatabase: (p) => new DatabaseSync(p) as unknown as SqliteDatabase, now: () => Date.now(), pluginVersion: 't' });
  let broken = false;
  let withdrawals = 0;
  const w = setup({ locks: true, retained: true, handover: async () => ({ context: 'c', usedChars: 1, model: 'm' }), refuseSave: () => broken,
    queue: (runner) => {
      const real = createChatQueueWorker({ store: queueStore, claim: { windowKey: 'w-test', pid: process.pid }, runner, isAlive: () => false, now: () => Date.now() });
      return { ...real, act: () => { withdrawals++; return { ok: false, note: 'busy' }; } };
    } });
  w.send('ready'); // the queue runs nothing until the window is ready
  w.send('open-chat', { chatId: w.chat.id });
  const before = w.files();
  broken = true;
  w.send('handover-start');
  await tick(200);
  assert.equal(withdrawals, 1);
  assert.equal(states(w.posted).at(-1)!['text'], 'Could not start a new chat: the new chat could not be saved.');
  assert.deepEqual(queueStore.list().map((r) => [r.state, r.error]), [['failed', 'the chat no longer exists']]);
  assert.equal(w.runs(), 0);
  assert.equal(w.restored().at(-1)!['sessionId'], w.chat.id);
  assert.deepEqual(w.files(), before);
  w.done();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Panel: a locked chat with nothing to hand over says so, and a writable chat ignores the message', async () => {
  let calls = 0;
  const w = setup({ locks: true, retained: true, rows: 0, handover: async () => { calls++; return { context: 'c', usedChars: 1, model: 'm' }; } });
  w.send('open-chat', { chatId: w.chat.id });
  w.send('handover-start');
  await tick(20);
  assert.match(states(w.posted).at(-1)!['text'] as string, /nothing in this chat to hand over/);
  w.send('new-chat', { provider: 'claude' });
  const posted = states(w.posted).length;
  w.send('handover-start');
  await tick(20);
  assert.equal(states(w.posted).length, posted);
  assert.equal(calls, 0);
  w.done();
});

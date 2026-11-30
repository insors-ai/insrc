import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createScratchStore } from '../scratch-store.js';
import { SCRATCHPAD_LIST_CAPABILITIES } from '../../../../src/shared/scratchpad-list.js';
import { fakeScratchList } from './fake-scratch-list.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createScratchHost, SCRATCH_INTENT_TYPES } from '../scratch-host.js';
import { createScratchChatTarget } from '../scratch-chat-target.js';
import type { ScratchChatSeam } from '../scratch-host.js';
import type { ScratchStore, ScratchEntry } from '../scratch-store.js';
import type { ScratchPanels } from '../../panels/scratch-panels.js';
import type { HostToWebview } from '../protocol.js';
const fakeStore = (): ScratchStore & { calls: string[] } => {
  const calls: string[] = []; const entry: ScratchEntry = { id: 'pad.md', name: 'pad', mtime: 1, size: 0 };
  return { calls, resolveScratch: async id => ({ ref: { repo: 'insrc:scratchpads:home', stableId: id }, filePath: `/scratch/${id}` }),
    listScratches: async () => { calls.push('list'); return [entry]; },
    createScratch: async title => { calls.push(`create:${title}`); return { ...entry, id: `${title}.md` }; },
    readScratch: async () => ({ entry, content: 'body' }), deleteScratch: async id => { calls.push(`delete:${id}`); }, updateScratch: async () => {}, };
};
const fakePanels = (): ScratchPanels & { calls: string[] } => {
  const calls: string[] = []; return { calls, invalidateBrowse: () => {}, openBrowse: async () => { calls.push('browse'); return undefined; }, openDocument: async id => { calls.push(`openDocument:${id}`); }, deleteDocument: async id => { calls.push(`deleteDocument:${id}`); return 'cancelled'; }, refreshBrowse: async () => { calls.push('refresh'); }, dispose: () => {} };
};
const fakeChat = (): ScratchChatSeam & { posted: HostToWebview[] } => { const posted: HostToWebview[] = []; return { posted, open: () => {}, ready: async () => {}, disposed: () => false, post: message => { posted.push(message); } }; };
const flush = async () => { for (let turn = 0; turn < 40; turn++) await Promise.resolve(); };
const makeHost = (store: ReturnType<typeof fakeStore>, panels: ReturnType<typeof fakePanels>, chat: ReturnType<typeof fakeChat>, warnings: string[]) => createScratchHost({ list: fakeScratchList(store), store, panels, chat, promptTitle: async () => undefined, logger: { warn: message => warnings.push(message) } });

test('recent host requests ten saved recents without panel search and preserves daemon order bounded Unicode titles and native identity', async () => {
  const store = fakeStore(), chat = fakeChat(), panels = fakePanels(), list = fakeScratchList(store), queries: unknown[] = [];
  const title = '😀'.repeat(127) + '…';
  const rows = Array.from({ length: 12 }, (_, i) => ({ id: `note-${String(i).padStart(2, '0')}.md`, name: i === 0 ? title : `Note ${i}`, mtime: 100 - Math.floor(i / 2), size: 1 }));
  store.listScratches = async limit => rows.slice(0, limit);
  const original = list.query; list.query = input => { queries.push(input); return original(input); };
  const host = createScratchHost({ store, list, panels, chat, promptTitle: async () => undefined });
  await host.refreshList(); const message = chat.posted[0]; assert.ok(message?.type === 'scratch-list');
  assert.equal(message.entries.length, 10); assert.deepEqual(message.entries.map(row => row.id), rows.slice(0, 10).map(row => row.id));
  assert.equal(message.entries[0]!.name, title); assert.equal(Array.from(message.entries[0]!.name).length, 128);
  const query = queries[0] as { protocolVersion: number; surface: string; limit: number; search?: string; requestId: string };
  assert.equal(query.protocolVersion, 1); assert.equal(query.surface, 'menu'); assert.equal(query.limit, 10); assert.equal('search' in query, false);
  host.onMessage({ type: 'scratch-open', id: message.entries[0]!.id }); await flush(); assert.ok(panels.calls.includes('openDocument:note-00.md'));
});

test('older menu success cannot overwrite a newer failure and Retry invokes reconciliation through the existing intent', async () => {
  const store = fakeStore(), chat = fakeChat(), list = fakeScratchList(store), original = list.query;
  const pending: { resolve(value: Awaited<ReturnType<typeof list.query>>): void; reject(error: Error): void }[] = [];
  list.query = () => new Promise((resolve, reject) => pending.push({ resolve, reject })); let retried = 0;
  const host = createScratchHost({ store, list, panels: fakePanels(), chat, promptTitle: async () => undefined, refresh: async () => { retried++; } });
  const older = host.refreshList(), newer = host.refreshList(); pending[1]!.reject(new Error('new unavailable')); await newer;
  pending[0]!.resolve(await original({ protocolVersion: 1, requestId: 'old', surface: 'menu', limit: 10 })); await older;
  assert.equal(chat.posted.length, 1); const message = chat.posted[0]; assert.ok(message?.type === 'scratch-list'); assert.match(message.error ?? '', /new unavailable/);
  host.onMessage({ type: 'scratch-open-menu', retry: true }); await flush(); assert.equal(retried, 1);
  assert.equal(pending.length, 2, 'Retry does not bypass the shared reconciliation boundary');
});

test('menu list ignores older rejection and a replaced chat target without affecting native open or explicit Send', async () => {
  const store = fakeStore(), chat = fakeChat(), panels = fakePanels(), list = fakeScratchList(store);
  const reads: { resolve(value: Awaited<ReturnType<typeof list.query>>): void; reject(error: Error): void }[] = [];
  const original = list.query; list.query = () => new Promise((resolve, reject) => { reads.push({ resolve, reject }); });
  let target = createScratchChatTarget(async () => true); target.markReady(); chat.capture = () => target;
  const host = createScratchHost({ list, store, panels, chat, promptTitle: async () => undefined });
  const older = host.refreshList(), newer = host.refreshList();
  reads[1]!.resolve(await original({ protocolVersion: 1, requestId: 'newer', surface: 'menu', limit: 10 })); await newer;
  reads[0]!.reject(new Error('old unavailable')); await older;
  assert.equal(chat.posted.length, 1); assert.equal(chat.posted[0]!.type, 'scratch-list');
  const closed = host.refreshList(); target.dispose(); target = createScratchChatTarget(async () => true);
  reads[2]!.resolve(await original({ protocolVersion: 1, requestId: 'closed', surface: 'menu', limit: 10 })); await closed;
  assert.equal(chat.posted.length, 1);
  host.onMessage({ type: 'scratch-open', id: 'pad.md' }); host.onMessage({ type: 'send-to-chat', text: 'Explicit selection' }); await flush();
  assert.ok(panels.calls.includes('openDocument:pad.md')); assert.ok(chat.posted.some(message => message.type === 'insert-into-input'));
  target.dispose();
});

test('menu refresh waits for the exact chat ready handshake and drops a closed unready lifetime', async () => {
  const store = fakeStore(), chat = fakeChat(); let target = createScratchChatTarget(async () => true);
  chat.capture = () => target;
  const host = makeHost(store, fakePanels(), chat, []), waiting = host.refreshList();
  await flush(); assert.equal(chat.posted.length, 0);
  target.markReady(); await waiting; assert.equal(chat.posted.length, 1);
  target = createScratchChatTarget(async () => true); const closing = host.refreshList(); await flush();
  target.dispose(); await closing; assert.equal(chat.posted.length, 1);
});

test('mutation invalidation fences a completed menu result still awaiting chat readiness before reconciliation refresh', async () => {
  const store = fakeStore(), chat = fakeChat(), target = createScratchChatTarget(async () => true); chat.capture = () => target;
  const host = makeHost(store, fakePanels(), chat, []), waiting = host.refreshList(); await flush();
  assert.equal(chat.posted.length, 0); host.invalidateList(); target.markReady(); await waiting;
  assert.equal(chat.posted.length, 0, 'A pre-mutation result cannot cross readiness while reconciliation is pending');
  await host.refreshList(); assert.equal(chat.posted.length, 1); target.dispose();
});

test('scratch checked selection route preserves paragraphs caps UTF-8 and only inserts after exact chat readiness', async () => {
  const chat = fakeChat(), posted: HostToWebview[] = []; let opens = 0, checks = 0;
  const target = createScratchChatTarget(async message => { posted.push(message); return true; });
  chat.open = () => { opens++; }; chat.capture = () => target;
  const host = makeHost(fakeStore(), fakePanels(), chat, []);
  const text = 'First paragraph.\n\n' + '😀é'.repeat(20_000);
  const sending = host.sendSelectionToChat(text, () => { checks++; });
  await flush(); assert.equal(opens, 1); assert.deepEqual(posted, []); assert.equal(checks, 0);
  target.markReady(); await sending;
  assert.equal(checks, 1); assert.equal(posted.length, 1);
  const message = posted[0]!; assert.equal(message.type, 'insert-into-input');
  if (message.type !== 'insert-into-input') throw new Error('Expected composer insertion');
  assert.ok(message.text.startsWith('First paragraph.\n\n')); assert.ok(message.text.endsWith('…'));
  assert.ok(Buffer.byteLength(message.text, 'utf8') <= 65_536);
  assert.doesNotMatch(message.text, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  target.dispose();
});

test('scratch checked selection route refuses disposed replacement stale source and rejected delivery', async () => {
  const chat = fakeChat(), posted: HostToWebview[] = [];
  let target = createScratchChatTarget(async message => { posted.push(message); return true; });
  chat.capture = () => target;
  const host = makeHost(fakeStore(), fakePanels(), chat, []);
  const pending = host.sendSelectionToChat('captured', () => {});
  const refused = assert.rejects(pending, /closed/);
  target.dispose(); target = createScratchChatTarget(async message => { posted.push(message); return true; }); target.markReady();
  await refused; assert.deepEqual(posted, []);
  await assert.rejects(host.sendSelectionToChat('captured', () => { throw new Error('stale source'); }), /stale source/);
  assert.deepEqual(posted, []); target.dispose();
  target = createScratchChatTarget(async () => false); target.markReady();
  await assert.rejects(host.sendSelectionToChat('captured', () => {}), /not confirmed/); target.dispose();
  target = createScratchChatTarget(async () => { throw new Error('transport'); }); target.markReady();
  await assert.rejects(host.sendSelectionToChat('captured', () => {}), /not confirmed/); target.dispose();
});

test('scratch checked selection readiness timeout is bounded and disposed targets cannot post', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let posted = false;
  const target = createScratchChatTarget(async () => { posted = true; return true; });
  const ready = target.ready(), refused = assert.rejects(ready, /did not become ready/);
  t.mock.timers.tick(10_001); await refused;
  target.dispose(); target.markReady();
  assert.equal(await target.post({ type: 'insert-into-input', text: 'captured' }), false);
  assert.equal(posted, false); await assert.rejects(target.ready(), /closed/);
});


test('scratch creation uses the shared refresh boundary without suppressing opening when refresh fails', async () => {
  const panels = fakePanels(), chat = fakeChat(), warnings: string[] = []; let refreshed = 0;
  const host = createScratchHost({ list: fakeScratchList(fakeStore()), store: fakeStore(), panels, chat, promptTitle: async () => 'New pad', refresh: async () => { refreshed++; throw new Error('refresh refused'); }, logger: { warn: message => warnings.push(message) } });
  host.onMessage({ type: 'scratch-new' }); await flush();
  assert.equal(refreshed, 1); assert.ok(panels.calls.includes('openDocument:New pad.md')); assert.ok(warnings.some(message => message.includes('refresh')));
});

test('create reconciles its exact home ref and retains created-but-open-failed reporting when the index is also unavailable', async () => {
  const store = fakeStore(), list = fakeScratchList(store), panels = fakePanels(), chat = fakeChat(), changes: unknown[] = [];
  list.query = async () => { throw new Error('index unavailable'); };
  panels.openDocument = async () => { throw new Error('renderer failed'); };
  const host = createScratchHost({ store, list, panels, chat, promptTitle: async () => 'New pad', refresh: async change => { changes.push(change); throw new Error('reconcile failed'); } });
  host.onMessage({ type: 'scratch-new' }); await flush();
  assert.deepEqual(changes, [{ ref: { repo: 'insrc:scratchpads:home', stableId: 'New pad.md' } }]);
  assert.ok(store.calls.includes('create:New pad'));
  const pushed = chat.posted.find(message => message.type === 'scratch-list');
  assert.ok(pushed?.type === 'scratch-list'); assert.match(pushed.error ?? '', /Created New pad.md, but it could not be opened/); assert.match(pushed.error ?? '', /listing is unavailable/);
});


test('scratch host distinguishes created but open failed from create failure and catches all intent boundaries', async () => {
  const store = fakeStore(), panels = fakePanels(), chat = fakeChat(), warnings: string[] = [];
  panels.openDocument = async () => { throw new Error('renderer failed'); };
  const host = createScratchHost({ list: fakeScratchList(store), store, panels, chat, promptTitle: async () => 'New', logger: { warn: message => warnings.push(message) } });
  host.onMessage({ type: 'scratch-new' }); await flush();
  assert.ok(store.calls.includes('create:New'));
  const created = chat.posted.find(message => message.type === 'scratch-list');
  assert.ok(created?.type === 'scratch-list'); assert.match(created.error ?? '', /Created New.md.*could not be opened/); assert.doesNotMatch(created.error ?? '', /create failed:/);
  chat.posted.length = 0; store.createScratch = async () => { throw new Error('disk full'); };
  host.onMessage({ type: 'scratch-new' }); await flush();
  assert.match((chat.posted[0] as { error: string }).error, /create failed:.*disk full/);
  panels.openBrowse = async () => { throw new Error('browse failed'); }; panels.deleteDocument = async () => { throw new Error('close refused'); };
  for (const message of [{ type: 'scratch-open', id: 'pad.md' }, { type: 'scratch-browse' }, { type: 'scratch-delete', id: 'pad.md' }] as const) host.onMessage(message);
  await flush(); assert.ok(warnings.some(message => message.includes('renderer failed'))); assert.ok(warnings.some(message => message.includes('browse failed'))); assert.ok(warnings.some(message => message.includes('close refused')));
  assert.deepEqual([...SCRATCH_INTENT_TYPES].sort(), ['scratch-browse', 'scratch-delete', 'scratch-new', 'scratch-open', 'scratch-open-menu', 'send-to-chat']);
  assert.equal(store.calls.some(call => call.startsWith('delete:')), false, 'host cannot bypass native guarded deletion');
});


test('New refuses oversized generated source before publication refresh or native open', async () => {
  const root = await mkdtemp(join(tmpdir(), 'insrc-new-bound-'));
  try {
    const store = createScratchStore({ root }), chat = fakeChat(), panels = fakePanels();
    let refreshed = 0;
    const host = createScratchHost({ store, panels, chat, list: fakeScratchList(store),
      promptTitle: async () => '😀'.repeat(SCRATCHPAD_LIST_CAPABILITIES.maxNoteBytes / 4), refresh: async () => { refreshed++; } });
    host.onMessage({ type: 'scratch-new' });
    const deadline = Date.now() + 5_000;
    while (!chat.posted.some(message => message.type === 'scratch-list' && message.error?.includes('create failed'))) {
      assert.ok(Date.now() < deadline, 'New must report refusal');
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    const response = chat.posted.find(message => message.type === 'scratch-list');
    assert.ok(response?.type === 'scratch-list' && response.error?.includes('1 MiB'));
    assert.deepEqual(await readdir(root), []); assert.deepEqual(panels.calls, []); assert.equal(refreshed, 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});

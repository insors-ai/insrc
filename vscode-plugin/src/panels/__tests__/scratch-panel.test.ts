/** Persistent browse lifecycle and closed bridge tests; native files remain S001-owned. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScratchPanels, capUtf8, SEND_TO_CHAT_CAP, SCRATCHPADS_VIEW_TYPE } from '../scratch-panels.js';
import { parseScratchListIntent } from '../scratch-list-protocol.js';
import { scratchListPresentation, renderScratchListCards } from '../scratch-list-view.js';
import type { PanelHandle } from '../types.js';
import { createScratchStore } from '../../chat/scratch-store.js';
import { fakeScratchFs } from '../../chat/__tests__/fake-scratch-fs.js';
import { fakeScratchList } from '../../chat/__tests__/fake-scratch-list.js';
import type { ScratchpadListResult } from '../../../../src/shared/scratchpad-list.js';
class Panel implements PanelHandle {
  html = ''; mounts = 0; reveals: (boolean | undefined)[] = []; messages: any[] = []; delivery = true;
  private listeners: ((message: unknown) => void)[] = []; private closed: (() => void)[] = [];
  setHtml(html: string) { this.html = html; this.mounts++; }
  reveal(preserve?: boolean) { this.reveals.push(preserve); }
  onMessage(listener: (message: unknown) => void) { this.listeners.push(listener); }
  onDidDispose(listener: () => void) { this.closed.push(listener); }
  postMessage = async (message: unknown) => { this.messages.push(message); return this.delivery; };
  dispose() { for (const listener of this.closed) listener(); }
  send(payload: object) { for (const listener of this.listeners) listener({ v: 1, payload }); }
  ready(sessionId = 'session_1') { this.send({ type: 'scratch-list-ready', sessionId }); }
  search(query: string, queryGeneration = 1, sessionId = 'session_1') { this.send({ type: 'scratch-search', sessionId, query, queryGeneration, requestId: `q_${queryGeneration}`, inputAt: 1 }); }
  action(type: 'scratch-open' | 'scratch-delete', id: string, queryGeneration = 1, sessionId = 'session_1') { this.send({ type, id, sessionId, queryGeneration, requestId: `q_${queryGeneration}` }); }
}
const tick = async () => { for (let turn = 0; turn < 50; turn++) await Promise.resolve(); };
function harness() {
  const fake = fakeScratchFs(), store = createScratchStore({ root: '/scratch', fs: fake.fs }), list = fakeScratchList(store);
  const panels: Panel[] = [], opened: string[] = [], deleted: string[] = [], warnings: string[] = [];
  let failOpen = false, failDelete = false, failFactory = false, cancelled = false;
  const controller = createScratchPanels({ list, store, panels: options => { assert.equal(options.viewType, SCRATCHPADS_VIEW_TYPE); if (failFactory) throw new Error('busy'); const panel = new Panel(); panels.push(panel); return panel; }, genNonce: () => 'N', logger: { warn: message => warnings.push(message) }, editor: {
    openDocument: async id => { if (failOpen) throw new Error('renderer failed'); opened.push(id); },
    deleteDocument: async id => { if (failDelete) throw new Error('close refused'); if (cancelled) return 'cancelled'; deleted.push(id); await store.deleteScratch(id); await controller.refreshBrowse(); return 'deleted'; },
  } });
  return { store, list, panels, controller, opened, deleted, warnings, cancelDelete: () => { cancelled = true; }, failOpen: () => { failOpen = true; }, failDelete: () => { failDelete = true; }, failFactory: () => { failFactory = true; } };
}
test('persistent browse mounts once waits for ready and preserves current search on data refresh without reopening closed UI', async () => {
  const h = harness(), entry = await h.store.createScratch('Note', 'body'), queries: unknown[] = [], original = h.list.query;
  h.list.query = input => { queries.push(input); return original(input); };
  await h.controller.openBrowse(); const panel = h.panels[0]!;
  assert.equal(queries.length, 0); assert.equal(panel.mounts, 1); assert.equal(panel.reveals[0], true); assert.match(panel.html, /Content-Security-Policy/); assert.match(panel.html, /Search scratchpads/);
  panel.ready(); panel.search('saved literal'); await tick();
  assert.ok(panel.messages.at(-1).payload.html.includes(entry.id)); assert.equal(panel.messages.at(-1).payload.query, 'saved literal');
  await h.controller.refreshBrowse(); assert.equal(panel.mounts, 1); assert.equal((queries.at(-1) as {search:string}).search, 'saved literal');
  await h.controller.openBrowse(); assert.equal(h.panels.length, 1); assert.equal(panel.mounts, 1);
  panel.dispose(); await h.controller.refreshBrowse(); assert.equal(h.panels.length, 1);
  await h.controller.openBrowse(); assert.equal(h.panels.length, 2); h.controller.dispose();
});

test('browse actions use exact native identity and cancelled deletion leaves query rows shell and focus-bearing nodes untouched', async () => {
  const h = harness(), entry = await h.store.createScratch('Keep', 'source'); await h.controller.openBrowse(); const panel = h.panels[0]!;
  panel.ready(); panel.search('keep'); await tick(); panel.action('scratch-open', entry.id); await tick(); assert.deepEqual(h.opened, [entry.id]);
  const before = panel.messages.filter(message => message.payload.type === 'scratch-result').length;
  h.cancelDelete(); panel.action('scratch-delete', entry.id); await tick();
  assert.equal((await h.store.readScratch(entry.id)).content, 'source'); assert.deepEqual(h.deleted, []);
  assert.equal(panel.messages.at(-1).payload.outcome, 'cancelled'); assert.match(panel.messages.at(-1).payload.message, /Deletion cancelled/);
  assert.equal(panel.messages.filter(message => message.payload.type === 'scratch-result').length, before); assert.equal(panel.mounts, 1); assert.equal(panel.messages.find(message => message.payload.type === 'scratch-result').payload.query, 'keep');
  h.controller.dispose();
});

test('closed browse bridge rejects traversal extra fields oversized queries stale sessions generations and invisible action ids', async () => {
  const h = harness(), entry = await h.store.createScratch('Safe', 'body'); await h.controller.openBrowse(); const panel = h.panels[0]!;
  panel.ready(); panel.search(''); await tick();
  for (const payload of [
    { type: 'scratch-open', id: '../file.md', sessionId: 'session_1', requestId: 'q_1', queryGeneration: 1 },
    { type: 'scratch-open', id: entry.id, sessionId: 'session_1', requestId: 'q_1', queryGeneration: 1, extra: true },
    { type: 'scratch-search', query: 'x'.repeat(513), sessionId: 'session_1', requestId: 'q_2', queryGeneration: 2, inputAt: 1 },
  ]) { assert.equal(parseScratchListIntent({ v: 1, payload }), undefined); panel.send(payload); }
  panel.action('scratch-open', 'invisible.md'); panel.action('scratch-open', entry.id, 1, 'old_session'); panel.action('scratch-open', entry.id, 2); await tick(); assert.deepEqual(h.opened, []);
  panel.ready('session_2'); panel.search('', 1, 'session_2'); await tick(); panel.action('scratch-open', entry.id, 1, 'session_1'); panel.action('scratch-open', entry.id, 1, 'session_2'); await tick(); assert.deepEqual(h.opened, [entry.id]);
  h.controller.dispose();
});

test('newer query clear and replaced browse lifetimes fence old responses and disposal cancels the owned reader', async () => {
  const h = harness(), pending: { input: any; resolve(value: ScratchpadListResult): void }[] = [], cancels: string[] = [], original = h.list.query;
  h.list.query = input => new Promise(resolve => pending.push({ input, resolve })); h.list.cancel = async input => { cancels.push(input.requestId); return { ...input, cancelled: true }; };
  await h.controller.openBrowse(); const panel = h.panels[0]!; panel.ready(); panel.search('older', 1); panel.search('', 2); await tick();
  pending[1]!.resolve(await original(pending[1]!.input)); await tick(); const count = panel.messages.length;
  pending[0]!.resolve(await original(pending[0]!.input)); await tick(); assert.equal(panel.messages.length, count); assert.equal(panel.messages.at(-1).payload.query, '');
  panel.search('closed', 3); await tick(); panel.dispose(); assert.deepEqual(cancels, [pending[2]!.input.requestId]);
  await h.controller.openBrowse(); pending[2]!.resolve(await original(pending[2]!.input)); await tick(); assert.equal(panel.messages.length, count); assert.equal(h.panels[1]!.messages.length, 0);
  h.controller.dispose();
});

test('browse errors remain explicit without empty success and action failures keep source while reporting inline', async () => {
  const h = harness(), entry = await h.store.createScratch('Failure', 'Keep'); await h.controller.openBrowse(); const panel = h.panels[0]!; panel.ready(); panel.search(''); await tick();
  h.failDelete(); panel.action('scratch-delete', entry.id); await tick(); assert.match(panel.messages.at(-1).payload.message, /could not be deleted/); assert.equal((await h.store.readScratch(entry.id)).content, 'Keep');
  h.list.query = async () => { throw new Error('<img src=x onerror=PRIVATE_NOTE>'); }; await h.controller.refreshBrowse();
  assert.equal(panel.messages.at(-1).payload.type, 'scratch-error'); assert.match(panel.messages.at(-1).payload.message, /unavailable/); assert.doesNotMatch(panel.messages.at(-1).payload.message, /PRIVATE_NOTE|<img/);
  h.controller.dispose(); const factory = harness(); factory.failFactory(); assert.equal(await factory.controller.openBrowse(), undefined); assert.ok(factory.warnings.length); factory.controller.dispose();
});

test('confirmed deletion completion cannot cancel or replace a newer current-query read', async () => {
  const h = harness(), removed = await h.store.createScratch('Removed', 'body'), kept = await h.store.createScratch('Kept', 'body');
  await h.controller.openBrowse(); const panel = h.panels[0]!; panel.ready(); panel.search(''); await tick();
  const original = h.list.query, reads: { input: Parameters<typeof original>[0]; resolve(value: ScratchpadListResult): void }[] = [], cancellations: string[] = [];
  h.list.query = input => new Promise(resolve => reads.push({ input, resolve }));
  h.list.cancel = async input => { cancellations.push(input.requestId); return { ...input, cancelled: true }; };
  panel.action('scratch-delete', removed.id); await tick(); assert.equal(reads.length, 1);
  panel.search('new current query', 2); await tick(); assert.equal(reads.length, 2);
  reads[0]!.resolve(await original(reads[0]!.input)); await tick();
  assert.equal(panel.messages.at(-1).payload.outcome, 'deleted'); assert.deepEqual(cancellations, []); assert.equal(reads.length, 2);
  reads[1]!.resolve(await original(reads[1]!.input)); await tick();
  const result = panel.messages.at(-1).payload; assert.equal(result.type, 'scratch-result'); assert.equal(result.query, 'new current query'); assert.ok(result.html.includes(kept.id)); assert.ok(!result.html.includes(removed.id));
  await assert.rejects(h.store.readScratch(removed.id)); h.controller.dispose();
});

test('list count presentation distinguishes complete saved no-notes no-matches partial and degraded states', async () => {
  const h = harness(), point = await h.list.query({ protocolVersion: 1, requestId: 'counts', surface: 'panel', limit: 20 });
  assert.equal(scratchListPresentation(point, '').state, 'empty');
  assert.equal(scratchListPresentation({ ...point, totalNotes: 7 }, 'missing').state, 'no-matches');
  assert.match(scratchListPresentation({ ...point, totalNotes: 37, totalMatches: 37 }, 'needle').label, /of 37 matches/);
  assert.match(scratchListPresentation({ ...point, status: 'indexing', complete: false }, '').label, /count incomplete/);
  assert.match(scratchListPresentation({ ...point, status: 'degraded', complete: false, unavailableCount: 2, totalNotes: 2 }, '').label, /2 notes unavailable.*incomplete/);
  assert.equal(renderScratchListCards([]), ''); h.controller.dispose();
});

test('twenty worst-case escaped card prefixes and maximum ids stay within the complete two MiB display envelope', async () => {
  for (const character of ['"', '\0']) {
    const h = harness();
    h.list.query = async input => ({ protocolVersion: 1, requestId: input.requestId, indexEpoch: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', generation: 1, status: 'ready', complete: true,
      entries: Array.from({ length: 20 }, (_, i) => ({ ref: { repo: 'insrc:scratchpads:home', stableId: 'n'.repeat(250) + String(i).padStart(2, '0') + '.md' }, titleDisplay: '"'.repeat(128), titleTruncated: false, previewText: character.repeat(16384), previewTruncated: true, mtime: 1, size: 1048576, sourceDigest: 'a'.repeat(64) })), totalMatches: 20, totalNotes: 20, unavailableCount: 0, reconciledAt: 1, issueCounts: {} });
    await h.controller.openBrowse(); const panel = h.panels[0]!; panel.ready(); panel.search(''); await tick();
    const message = panel.messages.at(-1); assert.equal(message.payload.type, 'scratch-result');
    const bytes = Buffer.byteLength(JSON.stringify(message)); assert.ok(bytes > 1900000); assert.ok(bytes <= 2097152, String(bytes)); h.controller.dispose();
  }
});

test('mutation invalidation cancels the owned read and fences a held response before current-query refresh', async () => {
  const h = harness(); await h.controller.openBrowse(); const panel = h.panels[0]!; panel.ready(); panel.search('kept query'); await tick();
  const original = h.list.query, pending: { input: Parameters<typeof original>[0]; resolve(value: ScratchpadListResult): void }[] = [];
  h.list.query = input => new Promise(resolve => pending.push({ input, resolve })); let cancelled = '';
  h.list.cancel = async input => { cancelled = input.requestId; return { ...input, cancelled: true }; };
  const held = h.controller.refreshBrowse(); h.controller.invalidateBrowse(); await tick(); const invalidated = panel.messages.at(-1).payload;
  assert.equal(cancelled, pending[0]!.input.requestId); assert.equal(invalidated.type, 'scratch-invalidated');
  pending[0]!.resolve(await original(pending[0]!.input)); await held; assert.equal(panel.messages.at(-1).payload, invalidated);
  const fresh = h.controller.refreshBrowse(); pending[1]!.resolve(await original(pending[1]!.input)); await fresh;
  assert.equal(panel.messages.at(-1).payload.query, 'kept query'); assert.ok(panel.messages.at(-1).payload.viewRevision > invalidated.viewRevision); assert.equal(panel.mounts, 1); h.controller.dispose();
});
test('scratch composer cap retains complete Unicode code points including the ellipsis budget', () => {
  const input = '😀é'.repeat(20_000), result = capUtf8(input);
  assert.ok(Buffer.byteLength(result, 'utf8') <= SEND_TO_CHAT_CAP); assert.ok(result.endsWith('…')); assert.equal(capUtf8('exact'), 'exact');
  assert.doesNotMatch(result, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
});

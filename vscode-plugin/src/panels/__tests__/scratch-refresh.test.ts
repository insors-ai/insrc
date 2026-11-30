import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScratchHost } from '../../chat/scratch-host.js';
import { createScratchChatTarget } from '../../chat/scratch-chat-target.js';
import { createScratchRefresh } from '../scratch-refresh.js';
import { createScratchListClient, createScratchListFence } from '../../chat/scratch-list-client.js';
import { SCRATCHPAD_LIST_CAPABILITIES, type ScratchpadListResult } from '../../../../src/shared/scratchpad-list.js';
// Menu delivery is best effort and settles independently of source refresh.
const settleConsumers = () => new Promise<void>(resolve => setImmediate(resolve));
const dependencies = () => ({ fence: createScratchListFence(), invalidate() {}, list: { reconcile: async (input: { requestId: string }) => ({ protocolVersion: 1 as const, requestId: input.requestId, indexEpoch: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', generation: 1, status: 'ready' as const }) } });
test('scratch refresh coalesces save bursts and independently catches browse and menu failures without opening UI', async () => {
  let browse = 0, menu = 0; const warnings: string[] = [];
  const refresh = createScratchRefresh({ ...dependencies(), browse: async () => { browse++; throw new Error('browse unavailable'); }, menu: async () => { menu++; throw new Error('menu unavailable'); }, warn: message => warnings.push(message) });
  await Promise.all([refresh.request(), refresh.request(), refresh.request()]); await settleConsumers();
  assert.equal(browse, 1); assert.equal(menu, 1); assert.equal(warnings.length, 2);
  refresh.dispose(); await refresh.request(); assert.equal(browse, 1); assert.equal(menu, 1);
});
test('scratch refresh retains a save arriving during refresh and disposal stops the next consumer', async () => {
  let release!: () => void, browse = 0, menu = 0;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const refresh = createScratchRefresh({ ...dependencies(), browse: async () => { browse++; if (browse === 1) await gate; }, menu: async () => { menu++; }, warn: () => {} });
  const first = refresh.request(); for (let i = 0; i < 20 && browse === 0; i++) await Promise.resolve(); assert.equal(browse, 1); void refresh.request(); release(); await first;
  assert.equal(browse, 2); assert.equal(menu, 2);
  let stop!: () => void;
  const ending = createScratchRefresh({ ...dependencies(), browse: async () => { stop(); }, menu: async () => { throw new Error('disposed menu must not be reached'); }, warn: () => { throw new Error('no warning expected'); } });
  stop = () => ending.dispose(); await ending.request();
});

test('changed refs coalesce before committed reconciliation and both consumers while failed deletion remains fenced until retry', async () => {
  const events: string[] = [], deps = dependencies(), requests: { refs?: readonly { stableId: string }[] | undefined }[] = [];
  let finish!: () => void, fail = false;
  const gate = new Promise<void>(resolve => { finish = resolve; });
  const list = { reconcile: async (input: Parameters<import('../../../../src/shared/scratchpad-list.js').ScratchpadListReadModel['reconcile']>[0]) => {
    requests.push(input); events.push('reconcile'); await gate; if (fail) throw new Error('index unavailable');
    return { protocolVersion: 1 as const, requestId: input.requestId, indexEpoch: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', generation: 7, status: 'ready' as const };
  } };
  const refresh = createScratchRefresh({ ...deps, list, invalidate: () => events.push('invalidate'), browse: async () => { events.push(deps.fence.capture() === undefined ? 'browse-unavailable' : 'browse'); }, menu: async () => { events.push(deps.fence.capture() === undefined ? 'menu-unavailable' : 'menu'); }, warn: () => {} });
  const ref = (stableId: string) => ({ repo: 'insrc:scratchpads:home', stableId });
  try {
    const first = refresh.request({ ref: ref('a.md') }), same = refresh.request({ ref: ref('a.md') }), second = refresh.request({ ref: ref('b.md') });
    assert.equal(deps.fence.capture(), undefined); for (let i = 0; i < 10; i++) await Promise.resolve();
    assert.equal(requests.length, 1); assert.deepEqual(requests[0]!.refs?.map(r => r.stableId), ['a.md', 'b.md']); assert.ok(!events.includes('browse'));
    finish(); await Promise.all([first, same, second]); assert.deepEqual(events.slice(-3), ['reconcile', 'browse', 'menu']);
    const old = deps.fence.capture(); fail = true;
    await assert.rejects(refresh.request({ ref: ref('a.md'), deleted: true }), /saved or deleted/);
    assert.equal(deps.fence.capture(), undefined); assert.deepEqual(events.slice(-2), ['browse-unavailable', 'menu-unavailable']);
    assert.equal(deps.fence.accepts(old, { indexEpoch: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', generation: 999 } as never), false);
    fail = false; await refresh.request({ ref: ref('b.md') });
    assert.deepEqual(requests.at(-1)!.refs?.map(r => r.stableId), ['a.md', 'b.md']);
    assert.notEqual(deps.fence.capture(), undefined); assert.deepEqual(events.slice(-2), ['browse', 'menu']);
  } finally { finish(); refresh.dispose(); }
});

test('save during reconciliation never opens an older fence and disposal prevents either consumer from reopening', async () => {
  const deps = dependencies(), completes: (() => void)[] = [], seen: string[][] = []; let browse = 0, menu = 0;
  const refresh = createScratchRefresh({ ...deps, list: { reconcile: async input => {
    seen.push(input.refs?.map(ref => ref.stableId) ?? []); await new Promise<void>(resolve => completes.push(resolve));
    return deps.list.reconcile(input);
  } }, browse: async () => { browse++; }, menu: async () => { menu++; }, warn: () => {} });
  const first = refresh.request({ ref: { repo: 'insrc:scratchpads:home', stableId: 'a.md' } });
  for (let i = 0; i < 10; i++) await Promise.resolve();
  const second = refresh.request({ ref: { repo: 'insrc:scratchpads:home', stableId: 'b.md' } }); completes[0]!();
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.deepEqual(seen, [['a.md'], ['b.md']]); assert.equal(deps.fence.capture(), undefined); assert.equal(browse, 0);
  refresh.dispose(); completes[1]!(); await Promise.all([first, second]); assert.equal(browse, 0); assert.equal(menu, 0);
});

test('committed degraded acknowledgement releases only its generation floor while indexing remains suppressed', async () => {
  const deps = dependencies(), token = deps.fence.begin(), point = await deps.list.reconcile({ requestId: 'confirmation' });
  assert.equal(deps.fence.commit(token, { ...point, status: 'indexing' }), false);
  assert.equal(deps.fence.capture(), undefined);
  assert.equal(deps.fence.commit(token, { ...point, status: 'degraded' }), true);
  assert.notEqual(deps.fence.capture(), undefined);
  const captured = deps.fence.capture();
  assert.equal(deps.fence.accepts(captured, { ...point, generation: point.generation - 1 } as never), false);
  assert.equal(deps.fence.accepts(captured, { ...point, status: 'degraded' } as never), true);
});


test('scratch refresh does not lose a request queued at completion of the prior pass', async () => {
  let menu = 0;
  const refresh = createScratchRefresh({ ...dependencies(), browse: async () => {}, menu: async () => {
    if (++menu === 1) queueMicrotask(() => queueMicrotask(() => { void refresh.request(); }));
  }, warn: () => {} });
  await refresh.request(); for (let turn = 0; turn < 20; turn++) await Promise.resolve();
  assert.equal(menu, 2); refresh.dispose();
});

test('save delete and Retry retain available-note results in a degraded corpus without resurrecting pre-delete generations', async () => {
  const fence = createScratchListFence(), epoch = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  let generation = 1, ids = ['healthy.md', 'deleted.md'];
  const result = (requestId: string): ScratchpadListResult => ({ protocolVersion: 1, requestId, indexEpoch: epoch, generation, status: 'degraded', complete: false,
    entries: ids.map(stableId => ({ ref: { repo: 'insrc:scratchpads:home', stableId }, titleDisplay: stableId, titleTruncated: false, previewText: '', previewTruncated: false, mtime: 1, size: 1, sourceDigest: 'a'.repeat(64) })),
    totalMatches: ids.length, totalNotes: ids.length + 1, unavailableCount: 1, reconciledAt: 1, issueCounts: { 'invalid-utf8': 1 } });
  const openLane = () => ({ isClosed: false, onClose: () => () => {}, dispose() { this.isClosed = true; }, async rpc<T>(method: string, params: any): Promise<T> {
    return (method.endsWith('.capabilities') ? SCRATCHPAD_LIST_CAPABILITIES : method.endsWith('.cancel') ? { ...params, cancelled: true } : result(params.requestId)) as T;
  } });
  const browse = createScratchListClient({ fence, openLane }), menu = createScratchListClient({ fence, openLane });
  const seen: ScratchpadListResult[] = [], warnings: string[] = [];
  const refresh = createScratchRefresh({ fence, invalidate() { browse.invalidate(); menu.invalidate(); }, list: { async reconcile(input) {
    return { protocolVersion: 1, requestId: input.requestId, indexEpoch: epoch, generation: ++generation, status: 'degraded' };
  } }, async browse() { seen.push(await browse.query({ protocolVersion: 1, requestId: 'browse_' + generation, surface: 'panel', limit: 20 })); }, async menu() {
    seen.push(await menu.query({ protocolVersion: 1, requestId: 'menu_' + generation, surface: 'menu', limit: 10 }));
  }, warn: message => warnings.push(message) });
  try {
    const oldToken = fence.capture(), beforeDelete = result('old');
    await refresh.request({ ref: { repo: 'insrc:scratchpads:home', stableId: 'healthy.md' } }); await settleConsumers();
    ids = ['healthy.md']; await refresh.request({ ref: { repo: 'insrc:scratchpads:home', stableId: 'deleted.md' }, deleted: true }); await settleConsumers();
    assert.equal(fence.accepts(oldToken, beforeDelete), false);
    assert.equal(fence.accepts(fence.capture(), beforeDelete), false);
    await refresh.request(); await settleConsumers();
    assert.equal(seen.length, 6); assert.deepEqual(warnings, []);
    assert.ok(seen.every(value => value.status === 'degraded' && !value.complete && value.unavailableCount === 1));
    assert.ok(seen.slice(2).every(value => value.entries.length === 1 && value.entries[0]!.ref.stableId === 'healthy.md'));
  } finally { refresh.dispose(); browse.dispose(); menu.dispose(); }
});


test('unready chat cannot delay mutation reconciliation or browse and only the latest menu crosses readiness', async () => {
  const deps = dependencies(), posted: unknown[] = [];
  const target = createScratchChatTarget(async () => true);
  let generation = 0, browsed = 0, completed = false;
  const drain = async () => { for (let turn = 0; turn < 100; turn++) await Promise.resolve(); };
  const host = createScratchHost({ store: {} as never, panels: {} as never, promptTitle: async () => undefined,
    chat: { capture: () => target, disposed: () => target.disposed(), ready: () => target.ready(), open() {}, post: message => { posted.push(message); } },
    list: { async query(input) {
      return { protocolVersion: 1, requestId: input.requestId, indexEpoch: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', generation, status: 'ready', complete: true,
        entries: [], totalMatches: 0, totalNotes: 0, unavailableCount: 0, reconciledAt: 1, issueCounts: {} };
    } } as Pick<import('../../../../src/shared/scratchpad-list.js').ScratchpadListReadModel, 'query'>,
  });
  const refresh = createScratchRefresh({ ...deps, invalidate: () => host.invalidateList(),
    list: { async reconcile(input) { return { ...await deps.list.reconcile(input), generation: ++generation }; } },
    browse: async () => { assert.notEqual(deps.fence.capture(), undefined); browsed++; }, menu: () => host.refreshList(), warn: () => {} });
  try {
    const first = refresh.request().then(() => { completed = true; }); await drain();
    assert.equal(completed, true, 'Source refresh must finish before chat readiness');
    await first; completed = false;
    const second = refresh.request({ ref: { repo: 'insrc:scratchpads:home', stableId: 'saved-b.md' } }).then(() => { completed = true; });
    await drain(); assert.equal(completed, true); assert.equal(generation, 2); assert.equal(browsed, 2);
    assert.notEqual(deps.fence.capture(), undefined); assert.deepEqual(posted, []);
    target.markReady(); await second; await drain();
    assert.equal(posted.length, 1, 'The pre-mutation menu must be dropped after readiness');
  } finally { target.dispose(); refresh.dispose(); await drain(); }
});

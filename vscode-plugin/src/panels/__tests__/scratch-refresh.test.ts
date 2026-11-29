import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScratchRefresh } from '../scratch-refresh.js';
import { createScratchListFence } from '../../chat/scratch-list-client.js';
const dependencies = () => ({ fence: createScratchListFence(), invalidate() {}, list: { reconcile: async (input: { requestId: string }) => ({ protocolVersion: 1 as const, requestId: input.requestId, indexEpoch: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', generation: 1, status: 'ready' as const }) } });
test('scratch refresh coalesces save bursts and independently catches browse and menu failures without opening UI', async () => {
  let browse = 0, menu = 0; const warnings: string[] = [];
  const refresh = createScratchRefresh({ ...dependencies(), browse: async () => { browse++; throw new Error('browse unavailable'); }, menu: async () => { menu++; throw new Error('menu unavailable'); }, warn: message => warnings.push(message) });
  await Promise.all([refresh.request(), refresh.request(), refresh.request()]);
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

test('degraded or indexing acknowledgement cannot release mutation suppression before authoritative ready confirmation', async () => {
  const deps = dependencies(), token = deps.fence.begin(), point = await deps.list.reconcile({ requestId: 'confirmation' });
  assert.equal(deps.fence.commit(token, { ...point, status: 'degraded' }), false);
  assert.equal(deps.fence.capture(), undefined);
  assert.equal(deps.fence.commit(token, { ...point, status: 'indexing' }), false);
  assert.equal(deps.fence.capture(), undefined);
  assert.equal(deps.fence.commit(token, point), true);
  assert.notEqual(deps.fence.capture(), undefined);
});


test('scratch refresh does not lose a request queued at completion of the prior pass', async () => {
  let menu = 0;
  const refresh = createScratchRefresh({ ...dependencies(), browse: async () => {}, menu: async () => {
    if (++menu === 1) queueMicrotask(() => queueMicrotask(() => { void refresh.request(); }));
  }, warn: () => {} });
  await refresh.request(); for (let turn = 0; turn < 20; turn++) await Promise.resolve();
  assert.equal(menu, 2); refresh.dispose();
});

import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ScratchpadQueryExecutor } from '../query-service.js';
import type { ScratchpadListQueryRequest, ScratchpadListResult } from '../../shared/scratchpad-list.js';
const home = mkdtempSync(join(tmpdir(), 'scratch-scheduler-home-')); process.env['HOME'] = home;
const { ScratchpadQueryService } = await import('../query-service.js');
test.after(() => rmSync(home, { recursive: true, force: true }));

interface Call { request: ScratchpadListQueryRequest; cancel: Int32Array; resolve: (value: ScratchpadListResult) => void; reject: (error: Error) => void }
class FakeExecutor implements ScratchpadQueryExecutor {
  readonly calls: Call[] = []; recycled = 0; closed = 0;
  run(request: ScratchpadListQueryRequest, cancel: SharedArrayBuffer): Promise<ScratchpadListResult> { return new Promise((resolve, reject) => { this.calls.push({ request, cancel: new Int32Array(cancel), resolve, reject }); }); }
  async recycle(): Promise<void> { this.recycled++; } // deliberately leaves old replies possible
  async close(): Promise<void> { this.closed++; }
}
const context = (id: string, signal?: AbortSignal) => ({ connectionIdentity: id, daemonEpoch: 'daemon', ...(signal ? { connectionSignal: signal } : {}) });
const request = (id: string) => ({ protocolVersion: 1, requestId: id, surface: 'panel', limit: 20 });
function result(call: Call): ScratchpadListResult { return { protocolVersion: 1, requestId: call.request.requestId, indexEpoch: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', generation: 1, status: 'ready', complete: true, entries: [], totalMatches: 0, totalNotes: 0, unavailableCount: 0, reconciledAt: 1, issueCounts: {} }; }
const observe = (work: Promise<ScratchpadListResult>) => work.then(value => ({ value, code: '' }), (error: { code: string }) => ({ value: undefined, code: error.code }));
async function flush() { for (let i = 0; i < 10; i++) await Promise.resolve(); }
function setup(t: TestContext) { t.mock.timers.enable({ apis: ['setTimeout'] }); const executors = [new FakeExecutor(), new FakeExecutor()] as const; return { executors, service: new ScratchpadQueryService(executors) }; }
async function close(t: TestContext, service: InstanceType<typeof ScratchpadQueryService>) { const stopped = service.close(); t.mock.timers.tick(500); await flush(); await stopped; }

test('scheduler enforces two active thirty-two queued jobs Busy and connection-owned cancellation without duplicate terminals', async t => {
  const { service, executors } = setup(t);
  try {
    const first = observe(service.query(context('a'), request('first'))), second = observe(service.query(context('b'), request('second')));
    const queued = Array.from({ length: 32 }, (_, i) => observe(service.query(context(`queued-${i}`), request('queued'))));
    await flush(); assert.equal(executors[0].calls.length, 1); assert.equal(executors[1].calls.length, 1);
    assert.equal((await observe(service.query(context('excess'), request('excess')))).code, 'Busy');
    assert.equal((await observe(service.query(context('a'), request('first')))).code, 'InvalidParams');
    assert.equal(service.cancel('b', 'first'), false); assert.equal(service.cancel('a', 'first'), true); assert.equal(service.cancel('a', 'first'), false);
    assert.equal((await first).code, 'QueryCancelled'); assert.equal(Atomics.load(executors[0].calls[0]!.cancel, 0), 1);
    executors[0].calls[0]!.resolve(result(executors[0].calls[0]!)); await flush();
    assert.equal(executors[0].calls.length, 2, 'An acknowledged cancellation releases exactly one executor');
    executors[1].calls[0]!.resolve(result(executors[1].calls[0]!)); await flush(); assert.equal((await second).code, '');
    await close(t, service); for (const work of queued) assert.equal((await work).code, 'QueryCancelled');
  } finally { await close(t, service); }
});

test('scheduler keeps one active and only the newest queued request per connection and refuses outstanding id reuse', async t => {
  const { service, executors } = setup(t);
  try {
    const first = observe(service.query(context('same'), request('first'))); await flush();
    const middle = observe(service.query(context('same'), request('middle')));
    const latest = observe(service.query(context('same'), request('latest'))); await flush();
    assert.equal((await first).code, 'QueryCancelled'); assert.equal((await middle).code, 'QueryCancelled');
    assert.equal((await observe(service.query(context('same'), request('first')))).code, 'InvalidParams');
    assert.equal(executors[0].calls.length, 1); assert.equal(executors[1].calls.length, 0, 'Same connection cannot overlap across executors');
    executors[0].calls[0]!.resolve(result(executors[0].calls[0]!)); await flush();
    assert.equal(executors[0].calls[1]!.request.requestId, 'latest'); executors[0].calls[1]!.resolve(result(executors[0].calls[1]!)); await flush();
    assert.equal((await latest).code, ''); assert.equal(service.cancel('same', 'latest'), false);
    const reused = observe(service.query(context('same'), request('first'))); await flush();
    const next = executors[0].calls[2]!; next.resolve(result(next)); await flush(); assert.equal((await reused).code, '', 'An ID may be reused after its job is fully drained');
  } finally { await close(t, service); }
});

test('five second admission deadline includes queue wait and recycles only nonresponsive read executors after five hundred millisecond grace', async t => {
  const { service, executors } = setup(t);
  try {
    const jobs = ['a', 'b', 'queued'].map(id => observe(service.query(context(id), request(id)))); await flush();
    t.mock.timers.tick(4999); await flush(); assert.equal(executors[0].recycled, 0);
    t.mock.timers.tick(1); await flush(); for (const work of jobs) assert.equal((await work).code, 'QueryTimedOut');
    assert.equal(executors[0].calls.length, 1); assert.equal(executors[1].calls.length, 1, 'Expired queued work must never dispatch');
    t.mock.timers.tick(499); await flush(); assert.equal(executors[0].recycled, 0);
    t.mock.timers.tick(1); await flush(); assert.equal(executors[0].recycled, 1); assert.equal(executors[1].recycled, 1);
    executors[0].calls[0]!.resolve(result(executors[0].calls[0]!)); await flush(); assert.equal((await jobs[0]!).code, 'QueryTimedOut');
    const next = observe(service.query(context('new'), request('new'))); await flush();
    const call = executors[0].calls.at(-1)!; call.resolve(result(call)); await flush(); assert.equal((await next).code, '');
  } finally { await close(t, service); }
});

test('disconnect cancellation and late replies isolate other clients and remove connection listeners on shutdown', async t => {
  const { service, executors } = setup(t), disconnected = new AbortController(), other = new AbortController();
  try {
    const cancelled = observe(service.query(context('disconnect', disconnected.signal), request('one')));
    const surviving = observe(service.query(context('other', other.signal), request('one'))); await flush();
    disconnected.abort(); assert.equal((await cancelled).code, 'QueryCancelled'); assert.equal(service.cancel('disconnect', 'one'), false);
    executors[0].calls[0]!.resolve(result(executors[0].calls[0]!)); executors[1].calls[0]!.resolve(result(executors[1].calls[0]!)); await flush();
    assert.equal((await surviving).code, ''); assert.equal((await cancelled).code, 'QueryCancelled');
    await close(t, service); assert.equal(getEventListeners(other.signal, 'abort').length, 0); assert.equal(getEventListeners(disconnected.signal, 'abort').length, 0);
    assert.equal(executors[0].closed, 1); assert.equal(executors[1].closed, 1);
    assert.equal((await observe(service.query(context('later'), request('later')))).code, 'IndexUnavailable');
  } finally { await close(t, service); }
});

test('result-before-cancel wins once while malformed replies and worker failures remain explicit errors', async t => {
  const { service, executors } = setup(t);
  try {
    const completed = observe(service.query(context('a'), request('first'))); await flush();
    const first = executors[0].calls[0]!; first.resolve(result(first)); await flush(); assert.equal((await completed).code, ''); assert.equal(service.cancel('a', 'first'), false);
    const malformed = observe(service.query(context('a'), request('malformed'))); await flush();
    const second = executors[0].calls[1]!; second.resolve({ ...result(second), requestId: 'wrong' }); await flush(); assert.equal((await malformed).code, 'IndexUnavailable');
    const failed = observe(service.query(context('a'), request('failed'))); await flush(); executors[0].calls[2]!.reject(new Error('worker failed')); await flush(); assert.equal((await failed).code, 'IndexUnavailable');
  } finally { await close(t, service); }
});

test('cancel-before-run does not dispatch a reader and queued cancellation releases capacity immediately', async t => {
  const { service, executors } = setup(t);
  try {
    const cancelled = observe(service.query(context('early'), request('early'))); assert.equal(service.cancel('early', 'early'), true);
    await flush(); assert.equal((await cancelled).code, 'QueryCancelled'); assert.equal(executors[0].calls.length + executors[1].calls.length, 0);
    const one = observe(service.query(context('one'), request('one'))), two = observe(service.query(context('two'), request('two'))); await flush();
    const queued = observe(service.query(context('queued'), request('queued'))); assert.equal(service.cancel('queued', 'queued'), true); assert.equal((await queued).code, 'QueryCancelled');
    assert.equal(executors[0].calls.length + executors[1].calls.length, 2);
    await close(t, service); assert.equal((await one).code, 'QueryCancelled'); assert.equal((await two).code, 'QueryCancelled');
  } finally { await close(t, service); }
});

test('freshness preparation shares the admission deadline and never starts or recycles a reader after timeout', async t => {
  const { service, executors } = setup(t);
  let finish!: () => void;
  const preparation = new Promise<void>(resolve => { finish = resolve; });
  try {
    const work = observe(service.query(context('freshness'), request('freshness'), () => preparation));
    await flush();
    assert.equal(executors[0].calls.length + executors[1].calls.length, 0);
    t.mock.timers.tick(5000); await flush();
    assert.equal((await work).code, 'QueryTimedOut');
    t.mock.timers.tick(500); await flush();
    assert.equal(executors[0].recycled + executors[1].recycled, 0);
    const next = observe(service.query(context('next'), request('next'))); await flush();
    const call = executors[0].calls[0]!; call.resolve(result(call)); await flush();
    assert.equal((await next).code, '');
    finish(); await flush();
    assert.equal(executors[0].calls.length + executors[1].calls.length, 1);
  } finally { finish(); await close(t, service); }
});

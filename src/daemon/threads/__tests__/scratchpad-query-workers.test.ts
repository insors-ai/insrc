import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { Worker } from 'node:worker_threads';

const home = mkdtempSync(join(tmpdir(), 'scratch-readers-home-')); process.env['HOME'] = home; process.env['INSRC_TEST_HOOKS'] = '1';
const { PATHS } = await import('../../../shared/paths.js');
const { declareLiveStoreOwner, closeGraphStore, resetLiveStoreDeclarationsForTests, getStoreHealth } = await import('../../../db/graph/store.js');
const { HOME_SCRATCHPAD_SCOPE } = await import('../../../shared/scratchpad-identity.js');
const { ThreadServices } = await import('../main-services.js');
const { Supervisor } = await import('../supervisor.js');
const { Router } = await import('../router.js');
const { startSavedScratchpadIndex } = await import('../scratchpad-index.js');
const { startSavedScratchpadQueries } = await import('../scratchpad-query-workers.js');
const { directDispatch } = await import('../../server.js');
const request = (id: string, search = '') => ({ protocolVersion: 1, requestId: id, surface: 'panel', limit: 20, search });
const context = (id: string) => ({ connectionIdentity: id, daemonEpoch: 'owned-daemon' });
function message(worker: Worker, op: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); reject(new Error(`No owned worker event: ${op}`)); }, 10000);
    const accept = (value: { op?: string }) => { if (value?.op === op) { cleanup(); resolve(); } };
    const failed = () => { cleanup(); reject(new Error('Owned worker exited before event')); };
    function cleanup() { clearTimeout(timer); worker.off('message', accept); worker.off('exit', failed); }
    worker.on('message', accept); worker.once('exit', failed);
  });
}
async function until(check: () => boolean) { const end = Date.now() + 10000; while (!check()) { assert.ok(Date.now() < end, 'Owned worker replacement did not become ready'); await delay(10); } }
const outcome = <T>(work: Promise<T>) => work.then(value => ({ value, code: '' }), (error: { code: string }) => ({ value: undefined, code: error.code }));

test('production read workers cancel and reclaim stalled startup and pinned scans without stopping ingestion or other clients', { timeout: 30000 }, async () => {
  assert.equal(PATHS.insrc, join(home, '.insrc')); declareLiveStoreOwner();
  const root = join(PATHS.insrc, 'scratches'); mkdirSync(root, { recursive: true });
  for (let i = 0; i < 4; i++) writeFileSync(join(root, `note-${i}.md`), '# Original\n\n' + 'body '.repeat(10000));
  const services = new ThreadServices(() => ({ startedAt: Date.now(), modelState: { status: 'ready' }, installedCommit: 'test' }));
  const router = new Router({ classOf: () => 'admin', registry: services.registry, routed: new Set(), local: directDispatch({}) });
  const fatal: string[] = [], supervisor = new Supervisor({ services, router, shutdown: reason => fatal.push(reason) });
  const start = supervisor.startOrReplace.bind(supervisor); let stallBeforeReady = true, firstCreated: Worker | undefined;
  supervisor.startOrReplace = spec => start({ ...spec,
    created: (worker, reclaimed) => { spec.created?.(worker, reclaimed); if (spec.name === 'saved-scratchpad-query-1' && !firstCreated) firstCreated = worker; },
    extra: () => {
      const extra = spec.extra?.();
      if (spec.name === 'saved-scratchpad-query-1' && stallBeforeReady) { stallBeforeReady = false; return { workerData: { ...extra?.workerData, testStallBeforeReady: true }, transferList: extra?.transferList ?? [] }; }
      return extra;
    },
  });
  const index = startSavedScratchpadIndex(supervisor);
  let pool: ReturnType<typeof startSavedScratchpadQueries> | undefined;
  try {
    const initial = await index.ensureFresh(), producerId = supervisor.current('saved-scratchpads')!.threadId;
    pool = startSavedScratchpadQueries(supervisor);
    const early = outcome(pool.service.query(context('early'), request('early'))); await until(() => !!firstCreated); const oldId = firstCreated!.threadId;
    assert.equal(pool.service.cancel('early', 'early'), true); assert.equal((await early).code, 'QueryCancelled');
    await pool.ready;
    assert.notEqual(supervisor.current('saved-scratchpad-query-1')!.threadId, oldId, 'Cancellation grace must terminate a worker that never became ready');
    assert.equal(supervisor.current('saved-scratchpads')!.threadId, producerId);
    const reader = supervisor.current('saved-scratchpad-query-1')!, otherReaderId = supervisor.current('saved-scratchpad-query-2')!.threadId;
    const armed = message(reader.worker, 'test.stall-armed'); reader.worker.postMessage({ op: 'test.stall-next-read' }); await armed;
    const opened = message(reader.worker, 'test.reader-opened'); const cancelled = outcome(pool.service.query(context('stalled'), request('stalled'))); await opened;
    const other = await pool.service.query(context('other'), request('other', 'original')); assert.equal(other.totalMatches, 4); assert.equal(other.indexEpoch, initial.indexEpoch);
    writeFileSync(join(root, 'note-0.md'), '# Updated\n\nnew saved content');
    const updated = await index.reconcile([{ repo: HOME_SCRATCHPAD_SCOPE, stableId: 'note-0.md' }]); assert.ok(updated.generation > initial.generation, 'Pinned read must not block accepted ingestion writes');
    assert.equal(pool.service.cancel('stalled', 'stalled'), true); assert.equal((await cancelled).code, 'QueryCancelled');
    await until(() => !!supervisor.current('saved-scratchpad-query-1') && supervisor.current('saved-scratchpad-query-1')!.threadId !== reader.threadId);
    const after = await pool.service.query(context('after'), request('after', 'updated')); assert.equal(after.totalMatches, 1); assert.equal(after.generation, updated.generation);
    assert.equal(supervisor.current('saved-scratchpads')!.threadId, producerId); assert.equal(supervisor.current('saved-scratchpad-query-2')!.threadId, otherReaderId);
    const crashing = supervisor.current('saved-scratchpad-query-1')!;
    const crashArmed = message(crashing.worker, 'test.stall-armed'); crashing.worker.postMessage({ op: 'test.stall-next-read' }); await crashArmed;
    const crashOpened = message(crashing.worker, 'test.reader-opened'), failed = outcome(pool.service.query(context('crash'), request('crash'))); await crashOpened;
    await crashing.worker.terminate(); assert.equal((await failed).code, 'IndexUnavailable');
    await until(() => !!supervisor.current('saved-scratchpad-query-1') && supervisor.current('saved-scratchpad-query-1')!.threadId !== crashing.threadId);
    const recovered = await pool.service.query(context('recovered'), request('recovered')); assert.equal(recovered.totalNotes, 4); assert.equal(recovered.indexEpoch, initial.indexEpoch);
    assert.equal(getStoreHealth().state, 'ok'); assert.deepEqual(fatal, []);
  } finally {
    supervisor.stop(); await pool?.service.close(); await index.stop().catch(() => {}); await supervisor.terminateAll(); await closeGraphStore(); resetLiveStoreDeclarationsForTests(); rmSync(home, { recursive: true, force: true });
  }
});

test('production cooperative cancel disconnect timeout and late success close real pinned readers before request drain without recycling healthy workers', { timeout: 30000 }, async () => {
  declareLiveStoreOwner();
  const root = join(PATHS.insrc, 'scratches'); mkdirSync(root, { recursive: true }); writeFileSync(join(root, 'note.md'), '# Record\n\ncomplete saved body');
  const services = new ThreadServices(() => ({ startedAt: Date.now(), modelState: { status: 'ready' }, installedCommit: 'test' }));
  const router = new Router({ classOf: () => 'admin', registry: services.registry, routed: new Set(), local: directDispatch({}) });
  const fatal: string[] = [], supervisor = new Supervisor({ services, router, shutdown: reason => fatal.push(reason) });
  const index = startSavedScratchpadIndex(supervisor); let pool: ReturnType<typeof startSavedScratchpadQueries> | undefined;
  try {
    await index.ensureFresh(); pool = startSavedScratchpadQueries(supervisor); await pool.ready;
    const reader = supervisor.current('saved-scratchpad-query-1')!, otherId = supervisor.current('saved-scratchpad-query-2')!.threadId;
    const producerId = supervisor.current('saved-scratchpads')!.threadId;
    const arm = async (op: string, acknowledgement: string) => { const armed = message(reader.worker, acknowledgement); reader.worker.postMessage({ op }); await armed; };
    for (const phase of ['cancel', 'disconnect', 'timeout']) {
      await arm('test.pause-next-read', 'test.pause-armed');
      const opened = message(reader.worker, 'test.reader-opened'), controller = new AbortController(), drains: Promise<unknown>[] = [];
      const work = outcome(pool.service.query({ ...context(phase), connectionSignal: controller.signal, registerDrain: pending => { drains.push(Promise.resolve(pending)); } }, request(phase)));
      await opened; assert.equal(drains.length, 1);
      const other = await pool.service.query(context(`other-${phase}`), request(`other-${phase}`)); assert.equal(other.totalNotes, 1);
      if (phase === 'cancel') assert.equal(pool.service.cancel(phase, phase), true);
      if (phase === 'disconnect') controller.abort();
      // timeout deliberately waits for the REAL five-second admission clock.
      assert.equal((await work).code, phase === 'timeout' ? 'QueryTimedOut' : 'QueryCancelled');
      let drained = false; void drains[0]!.then(() => { drained = true; }); await Promise.resolve(); assert.equal(drained, false, 'Terminal response must precede pinned-reader acknowledgement');
      const closed = message(reader.worker, 'test.reader-closed'); reader.worker.postMessage({ op: 'test.resume-read' }); await closed; await drains[0];
      assert.equal(drained, true); assert.equal(supervisor.current('saved-scratchpad-query-1')!.threadId, reader.threadId, 'Cooperative acknowledgement must not recycle a healthy reader');
      assert.equal(supervisor.current('saved-scratchpad-query-2')!.threadId, otherId); assert.equal(supervisor.current('saved-scratchpads')!.threadId, producerId);
    }
    await arm('test.delay-next-reply', 'test.reply-delay-armed');
    const closed = message(reader.worker, 'test.reader-closed'), lateDrains: Promise<unknown>[] = [];
    let terminals = 0;
    const late = outcome(pool.service.query({ ...context('late'), registerDrain: pending => { lateDrains.push(Promise.resolve(pending)); } }, request('late'))).then(value => { terminals++; return value; });
    await closed; // real scan has succeeded and closed its transaction; reply is held
    assert.equal(pool.service.cancel('late', 'late'), true); assert.equal((await late).code, 'QueryCancelled');
    reader.worker.postMessage({ op: 'test.resume-reply' }); await lateDrains[0]; assert.equal(terminals, 1); assert.equal((await late).code, 'QueryCancelled');
    const normalDrains: Promise<unknown>[] = [], normalClosed = message(reader.worker, 'test.reader-closed');
    const normal = await pool.service.query({ ...context('normal'), registerDrain: pending => { normalDrains.push(Promise.resolve(pending)); } }, request('normal'));
    await normalClosed; await normalDrains[0]; assert.equal(normal.totalNotes, 1); assert.equal(pool.service.cancel('normal', 'normal'), false);
    assert.equal(getStoreHealth().state, 'ok'); assert.deepEqual(fatal, []);
  } finally {
    supervisor.stop(); await pool?.service.close(); await index.stop().catch(() => {}); await supervisor.terminateAll(); await closeGraphStore(); resetLiveStoreDeclarationsForTests(); rmSync(home, { recursive: true, force: true });
  }
});

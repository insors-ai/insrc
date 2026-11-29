/** Test-owned daemon: compiled production routes, stores, index and readers. */
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [fixtureHome, readyFile, stopFile] = process.argv.slice(2);
assert.ok(fixtureHome && readyFile && stopFile);
assert.equal(process.env.HOME, fixtureHome);
assert.equal(JSON.parse(await readFile(join(fixtureHome, 'fixture-owner.json'), 'utf8')).kind, 'scratchpad-native-qualification');
const { PATHS } = await import('../../../../out/shared/paths.js');
assert.equal(PATHS.insrc, join(fixtureHome, '.insrc'));
const { declareLiveStoreOwner, closeGraphStore, getGraphStore, getGraphStorePath, getStoreHealth } = await import('../../../../out/db/graph/store.js');
const { listRepos } = await import('../../../../out/db/repos.js');
const { ThreadServices } = await import('../../../../out/daemon/threads/main-services.js');
const { Supervisor } = await import('../../../../out/daemon/threads/supervisor.js');
const { Router } = await import('../../../../out/daemon/threads/router.js');
const { methodClasses } = await import('../../../../out/daemon/threads/method-class.js');
const { IpcServer, directDispatch } = await import('../../../../out/daemon/server.js');
const { startSavedScratchpadIndex } = await import('../../../../out/daemon/threads/scratchpad-index.js');
const { startSavedScratchpadQueries } = await import('../../../../out/daemon/threads/scratchpad-query-workers.js');
const { buildHandlerRuntime } = await import('../../../../out/daemon/handler-runtime.js');
declareLiveStoreOwner(); await mkdir(PATHS.insrc, { recursive: true });
const services = new ThreadServices(() => ({ startedAt: Date.now(), modelState: { status: 'ready' }, installedCommit: 'qualification' }));
let dispatch;
const router = new Router({ classOf: methodClasses.classOf, registry: services.registry, routed: new Set(['session']), local: (request, deliver) => dispatch(request, deliver) });
const fatal = [], supervisor = new Supervisor({ services, router, shutdown: reason => { fatal.push(reason); } });
const index = startSavedScratchpadIndex(supervisor), queries = startSavedScratchpadQueries(supervisor);
const runtime = buildHandlerRuntime({ db: {}, configStore: {}, queue: {}, indexer: {}, startedAt: Date.now(), shutdown() {}, attachedClients: () => [], understandingService: () => undefined, scratchpadList: { index, queries: queries.service } });
if (process.env.INSRC_NATIVE_QUERY_TRACE === '1') {
  const query = queries.service.query.bind(queries.service);
  queries.service.query = async (owner, params, prepare) => {
    const started = performance.now(); let result, error;
    try { result = await query(owner, params, prepare); return result; }
    catch (failure) { error = failure; throw failure; }
    finally {
      // Entered after the production route validated params and authority. Both
      // boundaries use this daemon's monotonic clock. Includes admission,
      // admission, preparation, queue, full scan/count and response readiness.
      const elapsedMs = performance.now() - started;
      appendFileSync(readyFile + '.queries.jsonl', JSON.stringify({ requestId: params?.requestId, queryHash: createHash('sha256').update(params?.search ?? '').digest('hex'), started, elapsedMs, passed: !error, code: error?.code, status: result?.status, totalMatches: result?.totalMatches, totalNotes: result?.totalNotes, indexEpoch: result?.indexEpoch, generation: result?.generation }) + '\n');
    }
  };
}
runtime.rpcHandlers['fixture.saved-state'] = async () => {
  const graph = await getGraphStore();
  return { health: getStoreHealth(), graphPath: getGraphStorePath(), registry: (await listRepos(null)).length, entities: [...graph.entity.getRange()].length, threads: services.board.snapshot().threads.filter(thread => thread.role?.startsWith('scratchpad-')).map(thread => ({ threadId: thread.threadId, role: thread.role })) };
};
dispatch = directDispatch(runtime.rpcHandlers, runtime.streamHandlers);
const server = new IpcServer(router.forward, Date.now, PATHS.sockFile);
await server.listen();
await writeFile(readyFile + '.listening', JSON.stringify({ socket: PATHS.sockFile, source: join(PATHS.insrc, 'scratches') }));
// Observe metadata from the daemon owner; never warm the read workers by
// issuing startup queries before the first cold measurement.
let observing = process.env.INSRC_NATIVE_QUERY_TRACE === '1';
const bootClock = performance.now();
const progress = observing ? (async () => {
  const { openScratchpadSnapshot } = await import('../../../../out/scratchpads/store.js');
  const { scratchpadIndexStatus } = await import('../../../../out/scratchpads/query.js');
  while (observing) {
    let snapshot;
    try { snapshot = await openScratchpadSnapshot(); const meta=snapshot.meta;appendFileSync(readyFile+'.startup.jsonl',JSON.stringify({atMs:performance.now()-bootClock,status:scratchpadIndexStatus(meta),totalNotes:meta.totalNotes,authoritative:meta.authoritative,generation:meta.generation,indexEpoch:meta.indexEpoch})+'\n'); }
    catch { appendFileSync(readyFile+'.startup.jsonl',JSON.stringify({atMs:performance.now()-bootClock,status:'unavailable'})+'\n'); }
    finally { snapshot?.close(); }
    await new Promise(resolve=>setTimeout(resolve,20));
  }
})() : Promise.resolve();
await queries.ready; const initial = await index.ensureFresh(); observing=false;await progress;
if(process.env.INSRC_NATIVE_QUERY_TRACE==='1')appendFileSync(readyFile+'.startup.jsonl',JSON.stringify({atMs:performance.now()-bootClock,status:initial.rootUnavailable?'degraded':initial.authoritative?'ready':'indexing',totalNotes:initial.totalNotes,generation:initial.generation,indexEpoch:initial.indexEpoch})+'\n');
await writeFile(readyFile, JSON.stringify({ kind: 'scratchpad-native-qualification', pid: process.pid, node: process.version, socket: PATHS.sockFile, source: join(PATHS.insrc, 'scratches'), indexEpoch: initial.indexEpoch, generation: initial.generation, workerEntries: [resolve('out/daemon/threads/scratchpad-index-worker.js'), resolve('out/daemon/threads/scratchpad-query-worker.js')] }));
let stopping;
const stop = () => stopping ??= (async () => {
  clearInterval(checkStop); supervisor.stop(); await queries.service.close(); await index.stop(); await supervisor.terminateAll(); await server.close();
  const remaining = services.board.snapshot().threads.filter(thread => thread.role?.startsWith('scratchpad-'));
  await closeGraphStore(); await writeFile(readyFile + '.closed', JSON.stringify({ closed: remaining.length === 0 && fatal.length === 0, remaining, fatal }));
  if (remaining.length || fatal.length) process.exitCode = 1;
})();
const checkStop = setInterval(() => { void readFile(stopFile).then(stop, () => undefined); }, 30);
process.on('SIGTERM', () => { void stop().catch(() => { process.exitCode = 1; }); });

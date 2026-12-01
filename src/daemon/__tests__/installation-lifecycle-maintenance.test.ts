import assert from 'node:assert/strict';
import { once } from 'node:events';
import { connect } from 'node:net';
import { join } from 'node:path';
import { test } from 'node:test';
import { MessageChannel, Worker } from 'node:worker_threads';
import type { DaemonStatus } from '../../shared/types.js';
import { managerFixture } from '../../installer/__tests__/_manager-fixture.js';

process.env['INSRC_MODE'] = 'probe-worker';
const { adminWorkerHandlers } = await import('../admin-handlers.js');
const { IpcServer, directDispatch } = await import('../server.js');
const { MaintenanceController, DEFAULT_MAINTENANCE_CONFIG } = await import('../threads/maintenance.js');
const { ThreadServices } = await import('../threads/main-services.js');
const { Router } = await import('../threads/router.js');
const { methodClasses } = await import('../threads/method-class.js');
const { IndexQueue } = await import('../queue.js');

function rpc(path: string, method: string): Promise<{ result?: unknown; error?: string }> {
  return new Promise((resolve, reject) => {
    const socket = connect(path);
    const timeout = setTimeout(() => { socket.destroy(); reject(new Error('Fixture RPC timed out')); }, 3_000);
    let raw = '';
    socket.once('error', error => { clearTimeout(timeout); reject(error); });
    socket.once('connect', () => socket.write(JSON.stringify({ id: 1, method }) + '\n'));
    socket.setEncoding('utf8').on('data', value => {
      raw += value;
      if (!raw.includes('\n')) return;
      clearTimeout(timeout);
      socket.end();
      try { resolve(JSON.parse(raw)); } catch (error) { reject(error); }
    });
  });
}

test('the real maintenance lock and stalled worker do not block lifecycle RPC during drain or change legacy daemon.status', {
  timeout: 30_000,
}, async () => {
  const f = await managerFixture();
  const { port1, port2 } = new MessageChannel();
  const worker = new Worker(`
    const { parentPort, workerData } = require('node:worker_threads');
    workerData.once('message', ({ op, args }) => {
      if (op !== 'graph.close') throw new Error('unexpected worker operation');
      parentPort.postMessage('stalled');
      parentPort.once('message', () => { args.postMessage('closed'); args.close(); workerData.close(); });
    });
  `, { eval: true, workerData: port2, transferList: [port2] });
  const workerId = worker.threadId;
  const maintenance = new MaintenanceController({
    config: DEFAULT_MAINTENANCE_CONFIG, lanesIdle: () => true, healthy: () => true, reclaimable: () => undefined,
    workers: { live: () => [{ threadId: workerId, port: port1 }], created: () => 1 },
    ackMs: 15_000,
    compact: async ({ beforeRename }) => {
      assert.equal(await beforeRename(), true);
      return { beforeBytes: 2, afterBytes: 1, savedBytes: 1, elapsedMs: 0 };
    },
  });
  const legacyPayload = (): DaemonStatus => {
    const current = maintenance.status();
    return { uptime: 5, repos: [], queueDepth: 2, embeddingsPending: 3, ...(current ? { maintenance: current } : {}) };
  };
  const services = new ThreadServices(() => ({ startedAt: 0, modelState: { status: 'ready' } }));
  const admin = adminWorkerHandlers({ status: async () => legacyPayload(), clients: async () => [],
    repoList: async () => [], threads: async () => [] });
  const router = new Router({ classOf: methodClasses.classOf, registry: services.registry, routed: new Set(),
    local: directDispatch(admin) });
  let state: 'ready' | 'draining' = 'ready';
  let drained = false;
  const sock = join(f.home, 'daemon.sock');
  const server = new IpcServer(router.forward, Date.now, sock, async method => {
    if (method === 'daemon.lifecycleStatus') return {
      result: { protocolVersion: 1, installationId: 'fixture', instanceId: 'instance', releaseId: 'old', state },
    };
    return { result: { operationId: 'stop', instanceId: 'instance', accepted: true, mode: 'graceful' },
      afterWrite: async () => { state = 'draining'; await server.beginDrain(); await maintenance.stop(); drained = true; } };
  });
  const deferred = once(worker, 'message');
  const compacted = maintenance.runNow();
  void compacted.catch(() => {});
  try {
    await server.listen();
    assert.deepEqual(await deferred, ['stalled']);
    assert.equal(maintenance.status()?.state, 'compacting');
    const legacy = await rpc(sock, 'daemon.status');
    assert.deepEqual(legacy.result, legacyPayload());
    assert.equal((await rpc(sock, 'repo.reindex')).error?.includes('daemon busy'), true);
    assert.deepEqual((await rpc(sock, 'daemon.shutdown')).result, {
      operationId: 'stop', instanceId: 'instance', accepted: true, mode: 'graceful',
    });
    const lifecycle = await rpc(sock, 'daemon.lifecycleStatus');
    assert.equal((lifecycle.result as { state: string }).state, 'draining');
    assert.equal((await rpc(sock, 'repo.reindex')).error, 'daemon-draining');
    assert.equal(drained, false);
    assert.equal(maintenance.status()?.state, 'compacting');
    if (worker.threadId >= 0) worker.postMessage('resume');
    await compacted;
    await maintenance.stop();
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(drained, true);
  } finally {
    worker.postMessage('resume');
    await maintenance.stop();
    await worker.terminate();
    port1.close();
    server.disconnectClients();
    await server.close();
    await f.cleanup();
  }
});

test('an indexing queue graceful stop finishes accepted indexed and summary work including queued follow-ups', async () => {
  const queue = new IndexQueue();
  queue.enqueue({ kind: 'full', repoPath: '/queued-one' });
  queue.enqueue({ kind: 'full', repoPath: '/queued-two' });
  queue.enqueue({ kind: 'reembed', repoPath: '/backfill' });
  let release!: () => void, started!: () => void;
  const firstJob = new Promise<void>(resolve => { started = resolve; });
  const work = new Promise<void>(resolve => { release = resolve; });
  const completed: string[] = [];
  const drained = queue.start(async job => {
    if (job.kind === 'full' && job.repoPath === '/queued-one') { started(); await work; }
    if (job.kind === 'full' && job.repoPath === '/queued-two') queue.enqueue({ kind: 'doc-summarise-repo', repoPath: '/derived' });
    completed.push('repoPath' in job ? job.repoPath : job.kind);
  });
  await firstJob;
  queue.drainAndStop();
  assert.equal(queue.isStopping, false);
  assert.equal(completed.includes('/queued-two'), false);
  release();
  await drained;
  assert.ok(completed.indexOf('/queued-one') < completed.indexOf('/queued-two'));
  assert.ok(completed.indexOf('/queued-two') < completed.indexOf('/derived'));
  assert.deepEqual([...completed].sort(), ['/backfill', '/derived', '/queued-one', '/queued-two']);
  assert.equal(queue.isStopping, true);
});

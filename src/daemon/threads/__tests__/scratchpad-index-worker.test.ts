import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createConnection } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

const home = mkdtempSync(join(tmpdir(), 'scratch-supervised-home-'));
process.env['HOME'] = home;
process.env['INSRC_TEST_HOOKS'] = '1';
const { PATHS } = await import('../../../shared/paths.js');
const { declareLiveStoreOwner, closeGraphStore, resetLiveStoreDeclarationsForTests } = await import('../../../db/graph/store.js');
const { openScratchpadSnapshot } = await import('../../../scratchpads/store.js');
const { HOME_SCRATCHPAD_SCOPE } = await import('../../../shared/scratchpad-identity.js');
const { ThreadServices } = await import('../main-services.js');
const { Supervisor } = await import('../supervisor.js');
const { Router } = await import('../router.js');
const { startSavedScratchpadIndex } = await import('../scratchpad-index.js');
const { startSavedScratchpadQueries } = await import('../scratchpad-query-workers.js');
const { createScratchpadListRoutes } = await import('../../scratchpad-list-rpc.js');
const { createScratchListClient } = await import('../../../../vscode-plugin/src/chat/scratch-list-client.js');
const { openIpcLane } = await import('../../../shared/ipc-client.js');
const { IpcServer, directDispatch } = await import('../../server.js');

test('production supervised saved-note worker keeps IPC responsive during cold and changed full-bound corpora and restarts with a fresh epoch', async () => {
  assert.equal(PATHS.insrc, join(home, '.insrc')); declareLiveStoreOwner();
  const root = join(PATHS.insrc, 'scratches'); mkdirSync(root, { recursive: true });
  const text = (title: string) => `# ${title}\n\n` + 'saved text '.repeat(100000).slice(0, 1048576 - Buffer.byteLength(`# ${title}\n\n`));
  const ids = Array.from({ length: 20 }, (_, i) => `full-${i}.md`);
  for (const id of ids) writeFileSync(join(root, id), text('Initial'));
  const services = new ThreadServices(() => ({ startedAt: Date.now(), modelState: { status: 'ready' }, installedCommit: 'test' }));
  const router = new Router({ classOf: () => 'admin', registry: services.registry, routed: new Set(), local: directDispatch({}) });
  const fatal: string[] = [];
  const supervisor = new Supervisor({ services, router, shutdown: reason => fatal.push(reason) });
  const socketPath = join(home, 'daemon.sock');
  const index = startSavedScratchpadIndex(supervisor), pool = startSavedScratchpadQueries(supervisor);
  const server = new IpcServer(directDispatch({ ...createScratchpadListRoutes({ index, queries: pool.service }), 'daemon.test-ping': async () => 'pong' }), Date.now, socketPath);
  await server.listen();
  let connections = 0;
  const list = createScratchListClient({ openLane: options => { connections++; return openIpcLane({ ...options, connect: () => createConnection(socketPath) }); } });
  const control = createScratchListClient({ openLane: options => openIpcLane({ ...options, connect: () => createConnection(socketPath) }) });
  async function ping(): Promise<void> {
    const socket = createConnection(socketPath); let buffer = '';
    try {
      await new Promise<void>((resolve, reject) => {
        socket.once('error', reject); socket.once('connect', () => socket.write(JSON.stringify({ id: 1, method: 'daemon.test-ping', params: {} }) + '\n'));
        socket.on('data', bytes => { buffer += bytes; if (buffer.includes('\n')) { try { assert.equal(JSON.parse(buffer.trim()).result, 'pong'); resolve(); } catch (e) { reject(e); } } });
      });
    } finally { socket.destroy(); }
  }
  async function responsive<T>(operation: Promise<T>): Promise<T> {
    let finished = false, overlapped = 0;
    const running = operation.finally(() => { finished = true; });
    while (!finished) { const begin = performance.now(); await ping(); assert.ok(performance.now() - begin < 500); if (!finished) overlapped++; await delay(1); }
    const result = await running; assert.ok(overlapped > 0, 'Production IPC must answer while ingestion remains active'); return result;
  }
  try {
    await index.ready;
    const initial = await responsive(index.ensureFresh()); assert.equal(initial.totalNotes, 20); assert.equal(initial.authoritative, true);
    for (const id of ids) writeFileSync(join(root, id), text('Changed'));
    const changed = await responsive(index.reconcile(ids.map(stableId => ({ repo: HOME_SCRATCHPAD_SCOPE, stableId }))));
    assert.ok(changed.generation > initial.generation);
    const snapshot = await openScratchpadSnapshot();
    try { const rows = [...snapshot.rows()]; assert.equal(rows.length, 20); assert.ok(rows.every(row => row.status === 'ready' && row.title === 'Changed' && row.size === 1048576)); }
    finally { snapshot.close(); }
    await pool.ready;
    const query = (requestId: string) => list.query({ protocolVersion: 1, requestId, surface: 'panel', limit: 20, search: 'Changed' });
    assert.equal((await query('before_restart')).totalMatches, 20);
    await control.reconcile({ protocolVersion: 1, requestId: 'control_before' });
    const old = supervisor.current('saved-scratchpads')!; await old.worker.terminate();
    const end = Date.now() + 10000;
    while (!supervisor.current('saved-scratchpads') || supervisor.current('saved-scratchpads')!.threadId === old.threadId) { assert.ok(Date.now() < end); await delay(20); }
    const restarted = await index.ensureFresh(); assert.notEqual(restarted.indexEpoch, initial.indexEpoch); assert.equal(restarted.totalNotes, 20); assert.equal(restarted.authoritative, true);
    await assert.rejects(query('detect_restart'), error => (error as { code?: string }).code === 'Unavailable');
    const after = await query('retry_restart'); assert.equal(after.indexEpoch, restarted.indexEpoch); assert.equal(after.totalMatches, 20); assert.equal(connections, 2);
    await assert.rejects(control.reconcile({ protocolVersion: 1, requestId: 'control_detect' }), error => (error as { code?: string }).code === 'Unavailable');
    assert.equal((await control.reconcile({ protocolVersion: 1, requestId: 'control_retry' })).indexEpoch, restarted.indexEpoch);
    assert.deepEqual(fatal, []);
  } finally {
    list.dispose(); control.dispose(); await pool.service.close(); await index.stop().catch(() => {}); await supervisor.terminateAll(); await server.close(); await closeGraphStore(); resetLiveStoreDeclarationsForTests(); rmSync(home, { recursive: true, force: true });
  }
});

test('production saved-note control requests recover after initial initialization or publication failure without a worker restart', async () => {
  for (const mode of ['initialize', 'publication'] as const) {
    declareLiveStoreOwner();
    const root = join(PATHS.insrc, 'scratches'); mkdirSync(root, { recursive: true });
    const source = '# Preserved startup source\n\nhealthy saved content'; writeFileSync(join(root, 'recover.md'), source);
    const services = new ThreadServices(() => ({ startedAt: Date.now(), modelState: { status: 'ready' }, installedCommit: 'test' }));
    const router = new Router({ classOf: () => 'admin', registry: services.registry, routed: new Set(), local: directDispatch({}) });
    const fatal: string[] = [], supervisor = new Supervisor({ services, router, shutdown: reason => fatal.push(reason) });
    const start = supervisor.startOrReplace.bind(supervisor); let failures = 0;
    supervisor.startOrReplace = spec => start({ ...spec, created: (worker, reclaimed) => {
      spec.created?.(worker, reclaimed); worker.on('message', message => { if (message?.op === 'test.startup-failure-injected') failures++; });
    }, extra: () => {
      const extra = spec.extra?.();
      return { workerData: { ...extra?.workerData, testFailStartup: mode }, transferList: extra?.transferList ?? [] };
    } });
    const index = startSavedScratchpadIndex(supervisor);
    try {
      await index.ready;
      // The initial request can reach the worker before or after initial
      // failure. Either way a later Retry must recover on this same thread.
      await index.ensureFresh().catch(error => assert.match(String(error), /unavailable/));
      const worker = supervisor.current('saved-scratchpads')!;
      const results = await Promise.all([index.ensureFresh(), index.reconcile([{ repo: HOME_SCRATCHPAD_SCOPE, stableId: 'recover.md' }])]);
      assert.ok(results.every(result => result.authoritative && result.totalNotes === 1 && result.unavailableCount === 0));
      assert.equal(results[0]!.indexEpoch, results[1]!.indexEpoch, 'Concurrent retries must share one replacement owner');
      assert.equal(supervisor.current('saved-scratchpads')!.threadId, worker.threadId);
      assert.equal(failures, 1, 'Both failure modes must exercise an actual startup transaction failure');
      const snapshot = await openScratchpadSnapshot();
      try { const rows = [...snapshot.rows()]; assert.equal(rows.length, 1); assert.equal(rows[0]!.status, 'ready'); }
      finally { snapshot.close(); }
      assert.deepEqual(fatal, []);
      const { readFileSync } = await import('node:fs'); assert.equal(readFileSync(join(root, 'recover.md'), 'utf8'), source);
    } finally {
      await index.stop().catch(() => {}); await supervisor.terminateAll(); await closeGraphStore(); resetLiveStoreDeclarationsForTests(); rmSync(home, { recursive: true, force: true });
    }
  }
});

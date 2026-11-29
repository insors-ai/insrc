import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createConnection } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

const home = mkdtempSync(join(tmpdir(), 'scratch-supervised-home-'));
process.env['HOME'] = home;
const { PATHS } = await import('../../../shared/paths.js');
const { declareLiveStoreOwner, closeGraphStore, resetLiveStoreDeclarationsForTests } = await import('../../../db/graph/store.js');
const { openScratchpadSnapshot } = await import('../../../scratchpads/store.js');
const { HOME_SCRATCHPAD_SCOPE } = await import('../../../shared/scratchpad-identity.js');
const { ThreadServices } = await import('../main-services.js');
const { Supervisor } = await import('../supervisor.js');
const { Router } = await import('../router.js');
const { startSavedScratchpadIndex } = await import('../scratchpad-index.js');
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
  const server = new IpcServer(directDispatch({ 'daemon.test-ping': async () => 'pong' }), Date.now, socketPath);
  await server.listen();
  const index = startSavedScratchpadIndex(supervisor);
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
    const old = supervisor.current('saved-scratchpads')!; await old.worker.terminate();
    const end = Date.now() + 10000;
    while (!supervisor.current('saved-scratchpads') || supervisor.current('saved-scratchpads')!.threadId === old.threadId) { assert.ok(Date.now() < end); await delay(20); }
    const restarted = await index.ensureFresh(); assert.notEqual(restarted.indexEpoch, initial.indexEpoch); assert.equal(restarted.totalNotes, 20); assert.equal(restarted.authoritative, true);
    assert.deepEqual(fatal, []);
  } finally {
    await index.stop().catch(() => {}); await supervisor.terminateAll(); await server.close(); await closeGraphStore(); resetLiveStoreDeclarationsForTests(); rmSync(home, { recursive: true, force: true });
  }
});

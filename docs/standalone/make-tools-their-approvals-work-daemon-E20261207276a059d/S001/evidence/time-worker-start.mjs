import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const out = process.argv[2];
const HOME = mkdtempSync(join(tmpdir(), 'insrc-timing-home-'));
process.env.HOME = HOME;
const load = p => import(join(out, p));
const { getDb, initDb } = await load('db/client.js');
const { declareLiveStoreOwner, closeGraphStore } = await load('db/graph/store.js');
const { closeLanceConn } = await load('db/lance/conn.js');
const { ThreadServices } = await load('daemon/threads/main-services.js');
const { startWorker } = await load('daemon/threads/workers.js');
declareLiveStoreOwner();
await initDb(await getDb());
const services = new ThreadServices(() => ({ startedAt: 0, modelState: { status: 'ready' }, installedCommit: '' }));
const times = [];
for (let i = 0; i < 11; i++) {
  const t0 = performance.now();
  const w = await startWorker(services, 'session', 'session-worker');
  times.push(performance.now() - t0);
  await w.worker.terminate(); await w.reclaimed; w.disconnect();
}
const rest = times.slice(1).sort((a, b) => a - b);
console.log(JSON.stringify({ firstMs: Math.round(times[0]), medianMs: Math.round((rest[4] + rest[5]) / 2), minMs: Math.round(rest[0]), maxMs: Math.round(rest[9]) }));
await closeLanceConn(); await closeGraphStore();
rmSync(HOME, { recursive: true, force: true });
process.exit(0);

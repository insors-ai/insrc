import { parentPort, workerData, threadId } from 'node:worker_threads';
import { startDaemonWorker, type DaemonWorkerInit } from '../../../daemon/threads/worker-entry.js';
import { nodeScratchReadFs } from '../../../shared/scratchpad-files.js';
import { closeGraphStore } from '../../../db/graph/store.js';
import { createSavedScratchpadIndex } from '../../reconcile.js';

startDaemonWorker(workerData as DaemonWorkerInit);
const original = nodeScratchReadFs.open;
let opens = 0, active = 0, maxActive = 0;
nodeScratchReadFs.open = async path => {
  const handle = await original(path); opens++; active++; maxActive = Math.max(maxActive, active);
  parentPort!.postMessage({ op: 'read', opens });
  return { ...handle, close: async () => { try { await handle.close(); } finally { active--; } } };
};
const owner = createSavedScratchpadIndex();
try {
  const meta = await owner.start(), initialOpens = opens;
  await owner.reconcile();
  parentPort!.postMessage({ op: 'done', threadId, meta, initialOpens, finalOpens: opens, maxActive, active });
} catch (e) { parentPort!.postMessage({ op: 'error', message: String(e) }); }
finally {
  await owner.dispose(); await closeGraphStore();
  (workerData as DaemonWorkerInit).hubPort.close(); parentPort!.close();
}

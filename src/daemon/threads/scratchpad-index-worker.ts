/** Private saved-note ingestion owner. All source parsing and normalization is
 * kept here; the daemon main thread owns only its control port and read jobs. */
import { parentPort, workerData, threadId, type MessagePort } from 'node:worker_threads';
import { startDaemonWorker, type DaemonWorkerInit } from './worker-entry.js';
import { closeGraphStore } from '../../db/graph/store.js';
import { createSavedScratchpadIndex } from '../../scratchpads/reconcile.js';
import type { ScratchpadRef } from '../../shared/scratchpad-identity.js';
import { StatusBoardClient } from './status-board.js';

const init = workerData as DaemonWorkerInit & { readonly scratchpadPort: MessagePort };
const board = new StatusBoardClient(startDaemonWorker(init));
const index = createSavedScratchpadIndex((busy, queued) => board.publish({ threadId, cls: 'indexing', role: 'scratchpad-index', busy, queued, ...(busy ? { method: 'scratchpad.list.reconcile', since: Date.now() } : {}) }));
const initial = index.start();
void initial.catch(() => undefined); // failures are returned explicitly on control requests
init.scratchpadPort.on('message', (request: { id: string; op: 'reconcile' | 'fresh' | 'stop'; refs?: readonly ScratchpadRef[] }) => {
  void (async () => {
    try {
      if (request.op === 'stop') {
        await index.dispose(); await closeGraphStore();
        init.scratchpadPort.postMessage({ id: request.id, ok: true });
        init.scratchpadPort.close(); return;
      }
      await initial;
      const meta = request.op === 'fresh' ? await index.ensureFresh() : await index.reconcile(request.refs);
      init.scratchpadPort.postMessage({ id: request.id, ok: true, meta });
    } catch {
      // Deliberately omit source paths, note contents and raw filesystem errors.
      init.scratchpadPort.postMessage({ id: request.id, ok: false, error: 'Saved-note index unavailable; retry' });
    }
  })();
});
parentPort!.postMessage('worker-ready');

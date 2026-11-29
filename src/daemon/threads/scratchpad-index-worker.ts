/** Private saved-note ingestion owner. All source parsing and normalization is
 * kept here; the daemon main thread owns only its control port and read jobs. */
import { parentPort, workerData, threadId, type MessagePort } from 'node:worker_threads';
import { startDaemonWorker, type DaemonWorkerInit } from './worker-entry.js';
import { closeGraphStore, getGraphStore } from '../../db/graph/store.js';
import { createSavedScratchpadIndex } from '../../scratchpads/reconcile.js';
import type { ScratchpadRef } from '../../shared/scratchpad-identity.js';
import { StatusBoardClient } from './status-board.js';

const init = workerData as DaemonWorkerInit & { readonly scratchpadPort: MessagePort; readonly testFailStartup?: 'initialize' | 'publication' };
const board = new StatusBoardClient(startDaemonWorker(init));
const activity = (busy: boolean, queued: number) => board.publish({ threadId, cls: 'indexing', role: 'scratchpad-index', busy, queued, ...(busy ? { method: 'scratchpad.list.reconcile', since: Date.now() } : {}) });
let index = createSavedScratchpadIndex(activity), startupFailed = false, stopping = false;
let initial = (async () => {
  if (process.env['INSRC_TEST_HOOKS'] === '1' && init.testFailStartup) {
    const store = await getGraphStore(), db = init.testFailStartup === 'initialize' ? store.scratchpadListMeta : store.scratchpadListRow;
    const put = db.putSync;
    db.putSync = () => {
      db.putSync = put; parentPort!.postMessage({ op: 'test.startup-failure-injected' });
      throw Object.assign(new Error('Injected saved-note startup write failure'), { code: 'ENOSPC' });
    };
  }
  return index.start();
})();
const observeStartup = (): void => { void initial.catch(() => { startupFailed = true; }); };
observeStartup();
async function ensureStarted(): Promise<void> {
  if (stopping) throw new Error('Saved-note index is stopping');
  if (startupFailed) {
    // Retry only after disposing the failed owner's timer/watch/tail. Concurrent
    // requests join this one replacement attempt, including failed initialization
    // before the old owner had a meta record or periodic recovery timer.
    startupFailed = false;
    const previous = index;
    initial = (async () => {
      await previous.dispose();
      if (stopping) throw new Error('Saved-note index is stopping');
      index = createSavedScratchpadIndex(activity);
      return index.start();
    })();
    observeStartup();
  }
  await initial;
}
init.scratchpadPort.on('message', (request: { id: string; op: 'reconcile' | 'fresh' | 'stop'; refs?: readonly ScratchpadRef[] }) => {
  void (async () => {
    try {
      if (request.op === 'stop') {
        stopping = true;
        await index.dispose(); await initial.catch(() => undefined); await closeGraphStore();
        init.scratchpadPort.postMessage({ id: request.id, ok: true });
        init.scratchpadPort.close(); return;
      }
      await ensureStarted();
      const meta = request.op === 'fresh' ? await index.ensureFresh() : await index.reconcile(request.refs);
      init.scratchpadPort.postMessage({ id: request.id, ok: true, meta });
    } catch {
      // Deliberately omit source paths, note contents and raw filesystem errors.
      init.scratchpadPort.postMessage({ id: request.id, ok: false, error: 'Saved-note index unavailable; retry' });
    }
  })();
});
parentPort!.postMessage('worker-ready');

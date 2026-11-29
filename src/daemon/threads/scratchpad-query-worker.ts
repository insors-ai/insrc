/** A dedicated read executor: it cannot invoke ingestion or source mutations. */
import { parentPort, workerData, type MessagePort } from 'node:worker_threads';
import { startDaemonWorker, type DaemonWorkerInit } from './worker-entry.js';
import { withBackgroundHold } from '../../shared/locks/maintenance-lock.js';
import { queryScratchpads, ScratchpadQueryError } from '../../scratchpads/query.js';
import { openScratchpadSnapshot } from '../../scratchpads/store.js';

const init = workerData as DaemonWorkerInit & { readonly queryPort: MessagePort; readonly testStallBeforeReady?: boolean };
startDaemonWorker(init);
const testHooks = process.env['INSRC_TEST_HOOKS'] === '1';
let stallNextRead = false;
if (testHooks) parentPort!.on('message', message => {
  if (message?.op === 'test.stall-next-read') { stallNextRead = true; parentPort!.postMessage({ op: 'test.stall-armed' }); }
});
let busy = false;
init.queryPort.on('message', (request: { id: string; input: unknown; cancel: SharedArrayBuffer }) => {
  if (!request || typeof request.id !== 'string') return;
  void (async () => {
    if (busy) { init.queryPort.postMessage({ id: request.id, code: 'Busy' }); return; }
    busy = true;
    try {
      if (!(request.cancel instanceof SharedArrayBuffer) || request.cancel.byteLength !== 4) throw new ScratchpadQueryError('InvalidParams');
      const cancelled = new Int32Array(request.cancel);
      const result = await withBackgroundHold(() => queryScratchpads(request.input, {
        isCancelled: () => Atomics.load(cancelled, 0) !== 0,
        open: async () => {
          const snapshot = await openScratchpadSnapshot();
          if (testHooks) {
            parentPort!.postMessage({ op: 'test.reader-opened', id: request.id });
            if (stallNextRead) { stallNextRead = false; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); }
          }
          return snapshot;
        },
      }));
      // queryScratchpads has released its pinned iterator/transaction before ack.
      init.queryPort.postMessage({ id: request.id, result });
    } catch (error) {
      init.queryPort.postMessage({ id: request.id, code: error instanceof ScratchpadQueryError ? error.code : 'IndexUnavailable' });
    } finally { busy = false; }
  })();
});
if (testHooks && init.testStallBeforeReady) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
parentPort!.postMessage('worker-ready');

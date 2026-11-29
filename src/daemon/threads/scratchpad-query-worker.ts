/** A dedicated read executor: it cannot invoke ingestion or source mutations. */
import { parentPort, workerData, threadId, type MessagePort } from 'node:worker_threads';
import { startDaemonWorker, type DaemonWorkerInit } from './worker-entry.js';
import { withBackgroundHold } from '../../shared/locks/maintenance-lock.js';
import { queryScratchpads, ScratchpadQueryError } from '../../scratchpads/query.js';
import { openScratchpadSnapshot } from '../../scratchpads/store.js';
import { StatusBoardClient } from './status-board.js';

const init = workerData as DaemonWorkerInit & { readonly queryPort: MessagePort; readonly testStallBeforeReady?: boolean };
const board = new StatusBoardClient(startDaemonWorker(init));
const publish = (active: boolean) => board.publish({ threadId, cls: 'session', role: 'scratchpad-query', busy: active, queued: 0, ...(active ? { method: 'scratchpad.list.query', since: Date.now() } : {}) });
publish(false);
const testHooks = process.env['INSRC_TEST_HOOKS'] === '1';
let stallNextRead = false;
let pauseNextRead = false, pauseNextReply = false;
let resumeRead: (() => void) | undefined, resumeReply: (() => void) | undefined;
if (testHooks) parentPort!.on('message', message => {
  if (message?.op === 'test.stall-next-read') { stallNextRead = true; parentPort!.postMessage({ op: 'test.stall-armed' }); }
  if (message?.op === 'test.pause-next-read') { pauseNextRead = true; parentPort!.postMessage({ op: 'test.pause-armed' }); }
  if (message?.op === 'test.delay-next-reply') { pauseNextReply = true; parentPort!.postMessage({ op: 'test.reply-delay-armed' }); }
  if (message?.op === 'test.resume-read') { resumeRead?.(); resumeRead = undefined; }
  if (message?.op === 'test.resume-reply') { resumeReply?.(); resumeReply = undefined; }
});
let busy = false;
init.queryPort.on('message', (request: { id: string; input: unknown; cancel: SharedArrayBuffer }) => {
  if (!request || typeof request.id !== 'string') return;
  void (async () => {
    if (busy) { init.queryPort.postMessage({ id: request.id, code: 'Busy' }); return; }
    busy = true;
    publish(true);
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
            if (pauseNextRead) { pauseNextRead = false; await new Promise<void>(resolve => { resumeRead = resolve; }); }
          }
          return { ...snapshot, close: () => {
            snapshot.close();
            if (testHooks) parentPort!.postMessage({ op: 'test.reader-closed', id: request.id });
          } };
        },
      }));
      if (testHooks && pauseNextReply) { pauseNextReply = false; await new Promise<void>(resolve => { resumeReply = resolve; }); }
      // queryScratchpads has released its pinned iterator/transaction before ack.
      init.queryPort.postMessage({ id: request.id, result });
    } catch (error) {
      init.queryPort.postMessage({ id: request.id, code: error instanceof ScratchpadQueryError ? error.code : 'IndexUnavailable' });
    } finally { busy = false; publish(false); if (testHooks) parentPort!.postMessage({ op: 'test.reply-sent', id: request.id }); }
  })();
});
if (testHooks && init.testStallBeforeReady) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
parentPort!.postMessage('worker-ready');

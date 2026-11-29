/** Production read-worker control links, with Supervisor reclamation fences. */
import { MessageChannel, type MessagePort, type Worker } from 'node:worker_threads';
import type { ScratchpadListQueryRequest, ScratchpadListResult, ScratchpadListErrorCode } from '../../shared/scratchpad-list.js';
import { ScratchpadQueryService, type ScratchpadQueryExecutor } from '../../scratchpads/query-service.js';
import { ScratchpadQueryError } from '../../scratchpads/query.js';
import type { Supervisor } from './supervisor.js';
import type { StartedWorker, Reclaimed } from './workers.js';
interface Created { readonly worker: Worker; readonly reclaimed: Promise<Reclaimed> }

interface Pending {
  readonly id: string;
  readonly resolve: (result: ScratchpadListResult) => void;
  readonly reject: (error: ScratchpadQueryError) => void;
  worker?: StartedWorker | undefined;
  created?: Created | undefined;
}
function readExecutor(supervisor: Supervisor, name: string): { executor: ScratchpadQueryExecutor; ready: Promise<void> } {
  let port: MessagePort | undefined, active: Pending | undefined, sequence = 0, closed = false;
  let created: Created | undefined;
  let available!: (worker: StartedWorker | undefined) => void;
  let availability = new Promise<StartedWorker | undefined>(resolve => { available = resolve; });
  const lost = (): void => {
    const job = active; if (!job) return; active = undefined;
    // Exit alone is insufficient: do not reuse this slot until its locks and
    // reader/store permits have been reclaimed by the existing lifecycle.
    void (job.worker?.reclaimed ?? job.created?.reclaimed ?? Promise.resolve()).then(() => job.reject(new ScratchpadQueryError('IndexUnavailable')));
  };
  const ready = supervisor.startOrReplace({
    name, script: 'scratchpad-query-worker',
    created: (worker, reclaimed) => { created = { worker, reclaimed }; },
    extra: () => {
      lost(); port?.close(); available(undefined);
      availability = new Promise<StartedWorker | undefined>(resolve => { available = resolve; });
      const { port1, port2 } = new MessageChannel(); port = port1;
      port1.on('message', (reply: { id: string; result?: ScratchpadListResult; code?: ScratchpadListErrorCode }) => {
        if (port !== port1 || !active || reply?.id !== active.id) return;
        const job = active; active = undefined;
        if (reply.result) job.resolve(reply.result); else job.reject(new ScratchpadQueryError(reply.code ?? 'IndexUnavailable'));
      });
      port1.on('close', () => { if (port === port1) { port = undefined; lost(); } });
      return { workerData: { queryPort: port2 }, transferList: [port2] };
    },
    started: worker => available(worker), exited: lost,
  });
  void ready.catch(() => undefined);
  return { ready, executor: {
    run: (input: ScratchpadListQueryRequest, cancel: SharedArrayBuffer) => new Promise<ScratchpadListResult>((resolve, reject) => {
      if (closed || active) { reject(new ScratchpadQueryError('IndexUnavailable')); return; }
      const job: Pending = { id: String(++sequence), resolve, reject, created }; active = job;
      void availability.then(worker => {
        if (active !== job) return;
        if (!worker || !port || supervisor.current(name) !== worker) { active = undefined; reject(new ScratchpadQueryError('IndexUnavailable')); return; }
        job.worker = worker;
        if (Atomics.load(new Int32Array(cancel), 0) !== 0) { active = undefined; reject(new ScratchpadQueryError('QueryCancelled')); return; }
        try { port.postMessage({ id: job.id, input, cancel }); } catch { lost(); }
      });
    }),
    recycle: async () => {
      const job = active, worker = job?.worker ?? job?.created ?? created, oldPort = port;
      active = undefined; job?.reject(new ScratchpadQueryError('QueryCancelled'));
      available(undefined);
      if (worker) { await worker.worker.terminate(); await worker.reclaimed; }
      oldPort?.close();
    },
    close: async () => {
      closed = true;
      const job = active; active = undefined; job?.reject(new ScratchpadQueryError('QueryCancelled'));
      available(undefined);
      port?.close(); port = undefined;
    },
  } };
}

export function startSavedScratchpadQueries(supervisor: Supervisor): { readonly service: ScratchpadQueryService; readonly ready: Promise<void> } {
  const first = readExecutor(supervisor, 'saved-scratchpad-query-1');
  const second = readExecutor(supervisor, 'saved-scratchpad-query-2');
  return { service: new ScratchpadQueryService([first.executor, second.executor]), ready: (async () => { await first.ready; await second.ready; })() };
}

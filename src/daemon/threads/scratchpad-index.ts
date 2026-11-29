/** Main-thread control link to the supervised saved-note ingestion owner. */
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import type { ScratchpadRef } from '../../shared/scratchpad-identity.js';
import type { ScratchpadIndexMeta } from '../../scratchpads/store.js';
import type { Supervisor } from './supervisor.js';

export interface SavedScratchpadIndex {
  readonly ready: Promise<void>;
  reconcile(refs?: readonly ScratchpadRef[]): Promise<ScratchpadIndexMeta>;
  ensureFresh(): Promise<ScratchpadIndexMeta>;
  stop(): Promise<void>;
}
/** All parsing and writes stay in this supervised worker, even with ordinary
 * daemon request routing disabled. Every replacement receives a fresh port. */
export function startSavedScratchpadIndex(supervisor: Supervisor): SavedScratchpadIndex {
  let port: MessagePort | undefined, sequence = 0, stopping = false;
  const pending = new Map<string, { resolve: (meta: ScratchpadIndexMeta) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  const fail = (): void => {
    for (const job of pending.values()) { clearTimeout(job.timer); job.reject(new Error('Saved-note index unavailable; retry')); }
    pending.clear();
  };
  const ready = supervisor.startOrReplace({
    name: 'saved-scratchpads', script: 'scratchpad-index-worker',
    extra: () => {
      fail(); port?.close();
      const { port1, port2 } = new MessageChannel(); port = port1;
      port1.on('message', (reply: { id: string; ok: boolean; meta: ScratchpadIndexMeta }) => {
        if (port !== port1) return;
        const job = pending.get(reply?.id); if (!job) return;
        pending.delete(reply.id); clearTimeout(job.timer);
        if (reply.ok) job.resolve(reply.meta); else job.reject(new Error('Saved-note index unavailable; retry'));
      });
      port1.on('close', () => { if (port === port1) { port = undefined; fail(); } });
      return { workerData: { scratchpadPort: port2 }, transferList: [port2] };
    },
    exited: fail,
  });
  // Startup/restart failure remains observable via ready and each request.
  void ready.catch(() => undefined);
  const request = async (op: 'reconcile' | 'fresh' | 'stop', refs?: readonly ScratchpadRef[]): Promise<ScratchpadIndexMeta> => {
    await ready;
    if (!port || stopping && op !== 'stop') throw new Error('Saved-note index unavailable; retry');
    const id = String(++sequence), target = port;
    return new Promise<ScratchpadIndexMeta>((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('Saved-note reconciliation timed out; retry')); }, 30000);
      pending.set(id, { resolve, reject, timer });
      try { target.postMessage({ id, op, ...(refs ? { refs } : {}) }); }
      catch { pending.delete(id); clearTimeout(timer); reject(new Error('Saved-note index unavailable; retry')); }
    });
  };
  let stopped: Promise<void> | undefined;
  return {
    ready, reconcile: refs => request('reconcile', refs), ensureFresh: () => request('fresh'),
    stop: () => stopped ??= (async () => {
      stopping = true;
      try { await request('stop'); } finally { fail(); port?.close(); port = undefined; }
    })(),
  };
}

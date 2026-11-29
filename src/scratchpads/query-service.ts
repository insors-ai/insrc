/** Main-thread authority for connection-owned saved-note read jobs. */
import type { TrustedRpcContext } from '../daemon/request-context.js';
import { isMainThread } from 'node:worker_threads';
import { parseScratchpadListQuery, parseScratchpadListResult, type ScratchpadListQueryRequest, type ScratchpadListResult, type ScratchpadListErrorCode } from '../shared/scratchpad-list.js';
import { ScratchpadQueryError } from './query.js';

export const SCRATCHPAD_QUERY_DEADLINE_MS = 5000;
export const SCRATCHPAD_QUERY_CANCEL_GRACE_MS = 500;
export const SCRATCHPAD_QUERY_QUEUE_LIMIT = 32;
export interface ScratchpadQueryExecutor {
  run(request: ScratchpadListQueryRequest, cancel: SharedArrayBuffer): Promise<ScratchpadListResult>;
  /** Ends/reclaims only this read worker and starts its supervised replacement. */
  recycle(): Promise<void>;
  close(): Promise<void>;
}
type Connection = Pick<TrustedRpcContext, 'connectionIdentity' | 'daemonEpoch' | 'connectionSignal' | 'registerDrain'>;
interface Owner {
  readonly key: string;
  readonly signal: AbortSignal | undefined;
  readonly disconnected: () => void;
  active?: Job | undefined;
  queued?: Job | undefined;
}
interface Slot { readonly executor: ScratchpadQueryExecutor; job?: Job | undefined; broken?: boolean | undefined }
interface Job {
  readonly owner: Owner;
  readonly request: ScratchpadListQueryRequest;
  readonly cancel: Int32Array;
  readonly resolve: (result: ScratchpadListResult) => void;
  readonly reject: (error: ScratchpadQueryError) => void;
  readonly drained: Promise<void>;
  readonly releaseDrain: () => void;
  readonly expiresAt: number;
  readonly prepare: (() => Promise<void>) | undefined;
  readerStarted: boolean;
  deadline?: ReturnType<typeof setTimeout> | undefined;
  grace?: ReturnType<typeof setTimeout> | undefined;
  slot?: Slot | undefined;
  recycling?: Promise<void> | undefined;
  terminal: boolean;
  released: boolean;
}
export class ScratchpadQueryService {
  private readonly owners = new Map<string, Owner>();
  private readonly jobs = new Set<Job>();
  private readonly queue: Job[] = [];
  private readonly slots: readonly Slot[];
  private closing = false;
  private stopped: Promise<void> | undefined;
  constructor(executors: readonly [ScratchpadQueryExecutor, ScratchpadQueryExecutor]) {
    if (!isMainThread) throw new Error('Saved-note scheduling belongs to the main daemon thread');
    this.slots = executors.map(executor => ({ executor }));
  }

  query(connection: Connection, input: unknown, prepare?: (() => Promise<void>) | undefined): Promise<ScratchpadListResult> {
    const request = parseScratchpadListQuery(input);
    if (!request || !connection.connectionIdentity || !connection.daemonEpoch) return Promise.reject(new ScratchpadQueryError('InvalidParams'));
    if (this.closing) return Promise.reject(new ScratchpadQueryError('IndexUnavailable'));
    if (connection.connectionSignal?.aborted) return Promise.reject(new ScratchpadQueryError('QueryCancelled'));
    let owner = this.owners.get(connection.connectionIdentity);
    if (!owner) {
      const identity = connection.connectionIdentity;
      owner = { key: identity, signal: connection.connectionSignal, disconnected: () => this.disconnect(identity) };
      this.owners.set(owner.key, owner); owner.signal?.addEventListener('abort', owner.disconnected, { once: true });
    }
    // IDs are unique among outstanding jobs, including reader teardown. There
    // is no unbounded history of completed request IDs on a long-lived socket.
    if (owner.active?.request.requestId === request.requestId || owner.queued?.request.requestId === request.requestId) return Promise.reject(new ScratchpadQueryError('InvalidParams'));
    const immediate = !owner.active && !owner.queued && this.slots.some(slot => !slot.job && !slot.broken);
    if (!immediate && !owner.queued && this.queue.length >= SCRATCHPAD_QUERY_QUEUE_LIMIT) return Promise.reject(new ScratchpadQueryError('Busy'));
    if (owner.queued) this.cancelJob(owner.queued, 'QueryCancelled');
    if (owner.active) this.cancelJob(owner.active, 'QueryCancelled');
    const authority = owner;
    return new Promise<ScratchpadListResult>((resolve, reject) => {
      let releaseDrain!: () => void;
      const drained = new Promise<void>(done => { releaseDrain = done; });
      const job: Job = { owner: authority, request, cancel: new Int32Array(new SharedArrayBuffer(4)), resolve, reject, drained, releaseDrain, expiresAt: performance.now() + SCRATCHPAD_QUERY_DEADLINE_MS, prepare, readerStarted: false, terminal: false, released: false };
      job.deadline = setTimeout(() => this.cancelJob(job, 'QueryTimedOut'), SCRATCHPAD_QUERY_DEADLINE_MS);
      authority.queued = job; this.queue.push(job); this.jobs.add(job);
      try { connection.registerDrain?.(job.drained); }
      catch { this.cancelJob(job, 'QueryCancelled'); return; }
      this.pump();
    });
  }
  cancel(connectionIdentity: string, requestId: string): boolean {
    const owner = this.owners.get(connectionIdentity);
    const job = owner?.active?.request.requestId === requestId ? owner.active : owner?.queued?.request.requestId === requestId ? owner.queued : undefined;
    if (!job || job.terminal) return false;
    this.cancelJob(job, 'QueryCancelled'); return true;
  }
  disconnect(connectionIdentity: string): void {
    const owner = this.owners.get(connectionIdentity); if (!owner) return;
    this.owners.delete(connectionIdentity); owner.signal?.removeEventListener('abort', owner.disconnected);
    if (owner.queued) this.cancelJob(owner.queued, 'QueryCancelled');
    if (owner.active) this.cancelJob(owner.active, 'QueryCancelled');
  }
  private settle(job: Job, result?: ScratchpadListResult, error?: ScratchpadListErrorCode): void {
    if (job.terminal) return;
    job.terminal = true; clearTimeout(job.deadline);
    if (error) job.reject(new ScratchpadQueryError(error)); else job.resolve(result!);
  }
  private cancelJob(job: Job, code: ScratchpadListErrorCode): void {
    if (job.terminal) return;
    this.settle(job, undefined, code); Atomics.store(job.cancel, 0, 1);
    if (!job.slot || !job.readerStarted) { this.release(job); return; }
    job.grace = setTimeout(() => {
      if (job.released || !job.slot) return;
      const slot = job.slot;
      job.recycling = Promise.resolve().then(() => slot.executor.recycle()).catch(() => { slot.broken = true; });
      void job.recycling.then(() => this.release(job));
    }, SCRATCHPAD_QUERY_CANCEL_GRACE_MS);
  }
  private release(job: Job): void {
    if (job.released) return;
    job.released = true; clearTimeout(job.deadline); clearTimeout(job.grace);
    const index = this.queue.indexOf(job); if (index >= 0) this.queue.splice(index, 1);
    if (job.owner.active === job) job.owner.active = undefined;
    if (job.owner.queued === job) job.owner.queued = undefined;
    if (job.slot?.job === job) job.slot.job = undefined;
    this.jobs.delete(job); job.releaseDrain(); this.pump();
  }
  private pump(): void {
    if (this.closing) return;
    for (const slot of this.slots) {
      if (slot.job || slot.broken) continue;
      const index = this.queue.findIndex(job => !job.terminal && !job.owner.active);
      if (index < 0) return;
      const job = this.queue.splice(index, 1)[0]!;
      job.owner.queued = undefined; job.owner.active = job; job.slot = slot; slot.job = job;
      void Promise.resolve().then(async () => {
        if (job.terminal) throw new ScratchpadQueryError('QueryCancelled');
        if (job.prepare) await job.prepare();
        if (job.terminal) throw new ScratchpadQueryError('QueryCancelled');
        job.readerStarted = true;
        return slot.executor.run(job.request, job.cancel.buffer as SharedArrayBuffer);
      }).then(
        result => {
          if (job.terminal) return;
          const valid = parseScratchpadListResult(result, job.request);
          if (performance.now() >= job.expiresAt) this.cancelJob(job, 'QueryTimedOut');
          else if (!valid) this.settle(job, undefined, 'IndexUnavailable');
          else this.settle(job, result);
        },
        error => {
          if (performance.now() >= job.expiresAt) this.cancelJob(job, 'QueryTimedOut');
          else this.settle(job, undefined, error instanceof ScratchpadQueryError ? error.code : 'IndexUnavailable');
        },
      ).then(() => { if (!job.recycling) this.release(job); });
    }
  }
  close(): Promise<void> {
    return this.stopped ??= (async () => {
      this.closing = true;
      const draining = [...this.jobs].map(job => job.drained);
      for (const key of this.owners.keys()) this.disconnect(key);
      await Promise.all(draining);
      for (const slot of this.slots) await slot.executor.close();
    })();
  }
}

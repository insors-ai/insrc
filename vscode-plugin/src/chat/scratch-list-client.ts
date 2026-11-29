/** One consumer owns one persistent daemon connection. No local corpus fallback. */
import { randomUUID } from 'node:crypto';
import { openIpcLane, IpcLaneError, type IpcLaneOptions, type PersistentIpcLane } from '../../../src/shared/ipc-client.js';
import { SCRATCHPAD_LIST_METHODS as methods, parseScratchpadListCapabilities, parseScratchpadListQuery, parseScratchpadListResult, parseScratchpadListReconcile, parseScratchpadListReconcileResult, parseScratchpadListCancel, parseScratchpadListCancelResult, parseScratchpadListError, type ScratchpadListReadModel, type ScratchpadListErrorCode, type ScratchpadListResult, type ScratchpadListReconcileResult } from '../../../src/shared/scratchpad-list.js';
export type { ScratchpadListReadModel } from '../../../src/shared/scratchpad-list.js';

export class ScratchListError extends Error {
  constructor(readonly code: ScratchpadListErrorCode | 'UpdateRequired' | 'Unavailable' | 'Stale') {
    super(code === 'UpdateRequired' ? 'Saved-note listing needs an updated daemon. Update and retry.' : code === 'QueryCancelled' || code === 'Stale' ? 'Saved-note request was superseded or closed.' : 'Saved-note listing is unavailable. Retry.');
    this.name = 'ScratchListError';
  }
}
export const scratchListRequestId = (): string => randomUUID();
export interface ScratchListClient extends ScratchpadListReadModel { invalidate(): void; dispose(): void }
/** Shared by this window's consumers: no old saved generation may cross a
 * source mutation, including when its reconciliation fails. */
export function createScratchListFence() {
  let revision = 0, blocked = false, floor: ScratchpadListReconcileResult | undefined, retiredEpoch: string | undefined;
  return {
    begin() { blocked = true; return ++revision; },
    capture: (): number | undefined => blocked ? undefined : revision,
    commit(token: number, point: ScratchpadListReconcileResult): boolean {
      // A degraded generation can still commit a save/delete exactly. Corpus
      // health controls incomplete presentation, not mutation acknowledgement.
      if (token !== revision || point.status === 'indexing') return false;
      if (floor && floor.indexEpoch !== point.indexEpoch) retiredEpoch = floor.indexEpoch;
      floor = point; blocked = false; return true;
    },
    accepts(token: number | undefined, value: ScratchpadListResult): boolean {
      if (blocked || token !== revision) return false;
      if (!floor) return true;
      if (value.indexEpoch !== floor.indexEpoch) {
        // Completed inventory after restart is authoritative. Fence every
        // response captured before it, including the other consumer's reads.
        if (value.indexEpoch === retiredEpoch || !value.complete) return false;
        retiredEpoch = floor.indexEpoch; floor = value; revision++; return true;
      }
      return value.generation >= floor.generation;
    },
  };
}
export type ScratchListFence = ReturnType<typeof createScratchListFence>;
export function createScratchListClient(deps: { openLane?: ((options: IpcLaneOptions) => PersistentIpcLane) | undefined; fence?: ScratchListFence | undefined } = {}): ScratchListClient {
  let lane: PersistentIpcLane | undefined, lifetime = 0, revision = 0, stopped = false;
  let handshake: ReturnType<ScratchpadListReadModel['capabilities']> | undefined;
  let epoch: string | undefined, generation = -1;
  let active: { requestId: string; revision: number; lane: PersistentIpcLane } | undefined;
  const decode = (value: unknown): Error | undefined => {
    const error = parseScratchpadListError(value);
    if (error) return new ScratchListError(error.code);
    if (value && typeof value === 'object' && (value as { code?: unknown }).code === 'MethodNotFound') return new ScratchListError('UpdateRequired');
    return undefined;
  };
  const reset = () => { lifetime++; revision++; handshake = undefined; epoch = undefined; generation = -1; active = undefined; };
  const connection = (): PersistentIpcLane => {
    if (stopped) throw new ScratchListError('Stale');
    if (!lane || lane.isClosed) {
      reset(); const current = (deps.openLane ?? openIpcLane)({ remoteError: decode }); lane = current;
      current.onClose(() => { if (lane === current) { lane = undefined; reset(); } });
    }
    return lane;
  };
  const current = (socket: PersistentIpcLane, token: number) => {
    if (stopped || lane !== socket || lifetime !== token || socket.isClosed) throw new ScratchListError('Stale');
  };
  const unavailable = (error: unknown): never => { throw error instanceof ScratchListError ? error : new ScratchListError('Unavailable'); };
  const validateGeneration = (indexEpoch: string, value: number) => {
    if (epoch !== undefined && epoch !== indexEpoch) {
      // The ingestion owner can restart without closing daemon sockets. Reject
      // this reply and retire the entire lane so Retry negotiates a new lifetime.
      // Keep the shared mutation floor; reconnecting cannot revive stale rows.
      const old = lane; lane = undefined; reset(); old?.dispose();
      throw new ScratchListError('Unavailable');
    }
    if (value < generation) throw new ScratchListError('Unavailable');
    epoch = indexEpoch; generation = value;
  };
  const capabilities = (): ReturnType<ScratchpadListReadModel['capabilities']> => {
    let socket: PersistentIpcLane;
    try { socket = connection(); } catch (error) { return Promise.reject(error); }
    const token = lifetime;
    return handshake ??= socket.rpc(methods.capabilities, {}).then(value => {
      current(socket, token); const parsed = parseScratchpadListCapabilities(value);
      if (!parsed) throw new ScratchListError('UpdateRequired'); return parsed;
    }).catch(error => {
      if (lane === socket && lifetime === token) socket.dispose();
      if (error instanceof ScratchListError) throw error;
      // Missing capability is the compatibility boundary; no disk fallback.
      throw new ScratchListError(error instanceof IpcLaneError && error.code === 'remote-error' ? 'UpdateRequired' : 'Unavailable');
    });
  };
  const cancel: ScratchpadListReadModel['cancel'] = async input => {
    const parsed = parseScratchpadListCancel(input); if (!parsed) throw new ScratchListError('InvalidParams');
    const job = active;
    if (!job || job.requestId !== parsed.requestId || job.lane !== lane || job.lane.isClosed) return { ...parsed, cancelled: false };
    if (job.revision === revision) revision++;
    const token = lifetime;
    try {
      const value = await job.lane.rpc(methods.cancel, parsed), result = parseScratchpadListCancelResult(value, parsed);
      current(job.lane, token);
      if (!result) throw new ScratchListError('Unavailable'); return result;
    } catch (error) { return unavailable(error); }
  };
  return {
    capabilities, cancel,
    async query(input) {
      const request = parseScratchpadListQuery(input); if (!request) throw new ScratchListError('InvalidParams');
      const fenceToken = deps.fence?.capture();
      if (deps.fence && fenceToken === undefined) throw new ScratchListError('Unavailable');
      if (active?.requestId === request.requestId) throw new ScratchListError('InvalidParams');
      const previous = active; if (previous) void cancel({ protocolVersion: 1, requestId: previous.requestId }).catch(() => undefined);
      const socket = connection(), token = lifetime, own = ++revision;
      active = { requestId: request.requestId, revision: own, lane: socket };
      try {
        await capabilities(); current(socket, token); if (own !== revision) throw new ScratchListError('Stale');
        const value = await socket.rpc(methods.query, request); current(socket, token); if (own !== revision) throw new ScratchListError('Stale');
        const result = parseScratchpadListResult(value, request); if (!result) throw new ScratchListError('Unavailable');
        validateGeneration(result.indexEpoch, result.generation);
        if (deps.fence && !deps.fence.accepts(fenceToken, result)) throw new ScratchListError('Unavailable');
        return result;
      } catch (error) { return unavailable(error); }
      finally { if (active?.revision === own) active = undefined; }
    },
    async reconcile(input) {
      const request = parseScratchpadListReconcile(input); if (!request) throw new ScratchListError('InvalidParams');
      const socket = connection(), token = lifetime;
      try {
        await capabilities(); current(socket, token);
        const value = await socket.rpc(methods.reconcile, request); current(socket, token);
        const result = parseScratchpadListReconcileResult(value, request); if (!result) throw new ScratchListError('Unavailable');
        validateGeneration(result.indexEpoch, result.generation); return result;
      } catch (error) { return unavailable(error); }
    },
    invalidate() { const job = active; if (job) void cancel({ protocolVersion: 1, requestId: job.requestId }).catch(() => undefined); revision++; active = undefined; },
    dispose() { if (stopped) return; stopped = true; reset(); const old = lane; lane = undefined; old?.dispose(); },
  };
}

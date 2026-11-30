/** One committed-generation boundary for source mutations and both consumers. */
import { HOME_SCRATCHPAD_SCOPE, isScratchpadId, type ScratchpadRef } from '../../../src/shared/scratchpad-identity.js';
import { scratchListRequestId, type ScratchListFence } from '../chat/scratch-list-client.js';
import type { ScratchpadListReadModel } from '../../../src/shared/scratchpad-list.js';
export interface ScratchListMutation { readonly ref: ScratchpadRef; readonly deleted?: boolean | undefined }
export function createScratchRefresh(deps: {
  readonly list: Pick<ScratchpadListReadModel, 'reconcile'>;
  readonly fence: ScratchListFence;
  invalidate(): void;
  browse(): Promise<void>; menu(): Promise<void>; warn(message: string): void;
}): { request(change?: ScratchListMutation): Promise<void>; dispose(): void } {
  let requested = false, inventory = false, stopped = false, running: Promise<void> | undefined, token = 0;
  const refs = new Map<string, ScratchpadRef>();
  return {
    request: change => {
      if (stopped) return Promise.resolve();
      if (change && (change.ref.repo !== HOME_SCRATCHPAD_SCOPE || !isScratchpadId(change.ref.stableId))) return Promise.reject(new Error('Invalid scratchpad refresh identity.'));
      if (change) refs.set(change.ref.stableId, change.ref); else inventory = true;
      token = deps.fence.begin(); deps.invalidate(); requested = true;
      return running ??= Promise.resolve().then(async () => {
        let failure: Error | undefined;
        try {
          while (requested && !stopped) {
            requested = false;
            const batch = [...refs.values()], full = inventory || batch.length > 20, current = token;
            refs.clear(); inventory = false;
            try {
              const point = await deps.list.reconcile({ protocolVersion: 1, requestId: scratchListRequestId(), ...(!full && batch.length ? { refs: batch } : {}) });
              if (stopped) break;
              if (current !== token) continue;
              if (!deps.fence.commit(current, point)) throw new Error('Saved-note index is not ready; retry.');
              failure = undefined;
            } catch {
              for (const ref of batch) if (!refs.has(ref.stableId)) refs.set(ref.stableId, ref);
              inventory ||= full;
              failure = new Error('Scratchpad saved or deleted, but list reconciliation failed. Retry.');
              deps.warn(failure.message);
              if (current !== token) continue;
            }
            // Failed reconciliation keeps the fence closed; consumers show an
            // unavailable state instead of accepting a resurrected stale row.
            try { await deps.browse(); } catch { deps.warn('Scratchpad browse refresh failed.'); }
            if (stopped) break;
            // Menu delivery may await the chat's ready handshake. It is best
            // effort: a loading chat must not hold the source mutation queue or
            // delay opening a newly created note. The host guards stale menu
            // results across invalidation and chat replacement.
            void Promise.resolve().then(() => { if (!stopped) return deps.menu(); })
              .catch(() => { if (!stopped) deps.warn('Scratchpad menu refresh failed.'); });
          }
          if (failure && !stopped) throw failure;
        } finally { running = undefined; }
      });
    },
    dispose: () => { stopped = true; requested = false; refs.clear(); },
  };
}

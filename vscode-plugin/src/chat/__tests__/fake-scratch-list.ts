/** Test-only read-model double; production consumers never scan the local store. */
import type { ScratchStore } from '../scratch-store.js';
import { SCRATCHPAD_LIST_CAPABILITIES, type ScratchpadListReadModel } from '../../../../src/shared/scratchpad-list.js';
import { HOME_SCRATCHPAD_SCOPE } from '../scratch-identity.js';
export function fakeScratchList(store: Pick<ScratchStore, 'listScratches'>): ScratchpadListReadModel {
  const indexEpoch = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  return {
    capabilities: async () => SCRATCHPAD_LIST_CAPABILITIES,
    query: async input => {
      const rows = await store.listScratches(input.surface === 'menu' ? 10 : undefined);
      return { protocolVersion: 1, requestId: input.requestId, indexEpoch, generation: 1, status: 'ready', complete: true,
        entries: rows.slice(0, input.limit).map(row => ({ ref: { repo: HOME_SCRATCHPAD_SCOPE, stableId: row.id }, titleDisplay: row.name, titleTruncated: false, previewText: '', previewTruncated: false, mtime: row.mtime, size: row.size, sourceDigest: 'a'.repeat(64) })),
        totalMatches: rows.length, totalNotes: rows.length, unavailableCount: 0, reconciledAt: 1, issueCounts: {} };
    },
    reconcile: async input => ({ protocolVersion: 1, requestId: input.requestId, indexEpoch, generation: 1, status: 'ready' }),
    cancel: async input => ({ ...input, cancelled: false }),
  };
}

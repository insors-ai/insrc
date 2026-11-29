/** Saved-note browse shell. Native TextDocuments remain the only note editors. */
import { makeNonce } from './html.js';
import type { PanelFactory, PanelHandle } from './types.js';
import type { ScratchStore } from '../chat/scratch-store.js';
import { scratchListRequestId, ScratchListError, type ScratchpadListReadModel } from '../chat/scratch-list-client.js';
import { parseScratchListIntent, type ScratchListIntent } from './scratch-list-protocol.js';
import { scratchListShell, renderScratchListCards, scratchListPresentation } from './scratch-list-view.js';
export const SCRATCHPADS_VIEW_TYPE = 'insrc.scratchpads';
export type ScratchPanelHandle = PanelHandle;
export interface ScratchPanelsDeps {
  readonly panels: PanelFactory;
  readonly store: ScratchStore;
  readonly list: ScratchpadListReadModel;
  readonly editor: { openDocument(id: string): Promise<void>; deleteDocument(id: string): Promise<'deleted' | 'cancelled'> };
  readonly refresh?: (() => Promise<void>) | undefined;
  readonly logger?: { warn(message: string): void } | undefined;
  readonly genNonce?: (() => string) | undefined;
}
export interface ScratchPanels {
  invalidateBrowse(): void;
  openBrowse(): Promise<ScratchPanelHandle | undefined>;
  openDocument(id: string): Promise<void>;
  deleteDocument(id: string): Promise<'deleted' | 'cancelled'>;
  refreshBrowse(): Promise<void>;
  dispose(): void;
}
interface Browse {
  readonly handle: ScratchPanelHandle;
  sessionId?: string | undefined;
  requestId?: string | undefined;
  query: string;
  queryGeneration: number;
  inputAt: number;
  revision: number;
  viewRevision: number;
  pending?: string | undefined;
  visible: ReadonlySet<string>;
}
export function createScratchPanels(deps: ScratchPanelsDeps): ScratchPanels {
  const log = deps.logger ?? { warn: () => {} };
  let browse: Browse | undefined, stopped = false;
  const live = (state: Browse, revision?: number) => !stopped && browse === state && (revision === undefined || revision === state.revision);
  const cancel = (state: Browse) => {
    state.revision++; const requestId = state.pending; state.pending = undefined;
    if (requestId) void deps.list.cancel({ protocolVersion: 1, requestId }).catch(() => undefined);
  };
  async function post(state: Browse, payload: Record<string, unknown>, sessionId = state.sessionId): Promise<void> {
    if (!live(state) || !sessionId || state.sessionId !== sessionId) return;
    const message = { v: 1, payload: { ...payload, sessionId } };
    if (Buffer.byteLength(JSON.stringify(message), 'utf8') > 2097152) throw new Error('Saved-note response exceeds its display bound.');
    if (!await state.handle.postMessage(message) && live(state) && state.sessionId === sessionId) throw new Error('Saved-note display delivery was not confirmed.');
  }
  async function read(state: Browse): Promise<void> {
    if (!live(state) || !state.sessionId || !state.requestId) return;
    const revision = ++state.revision, sessionId = state.sessionId, requestId = state.requestId, query = state.query, queryGeneration = state.queryGeneration, inputAt = state.inputAt;
    const rpcId = scratchListRequestId(); state.pending = rpcId;
    try {
      const result = await deps.list.query({ protocolVersion: 1, requestId: rpcId, surface: 'panel', limit: 20, search: query });
      if (!live(state, revision) || state.sessionId !== sessionId) return;
      state.visible = new Set(result.entries.map(card => card.ref.stableId));
      await post(state, { type: 'scratch-result', requestId, query, queryGeneration, viewRevision: ++state.viewRevision, inputAt, ...scratchListPresentation(result, query), html: renderScratchListCards(result.entries), indexEpoch: result.indexEpoch, generation: result.generation }, sessionId);
    } catch (error) {
      if (!live(state, revision) || state.sessionId !== sessionId) return;
      state.visible = new Set();
      const message = error instanceof ScratchListError && error.code === 'UpdateRequired' ? error.message
        : error instanceof ScratchListError && error.code === 'QueryTimedOut' ? 'Saved-note search timed out. Retry.'
        : error instanceof ScratchListError && error.code === 'Busy' ? 'Saved-note search is busy. Retry.' : 'Saved-note index unavailable. Retry.';
      await post(state, { type: 'scratch-error', requestId, query, queryGeneration, viewRevision: ++state.viewRevision, message }, sessionId);
    } finally { if (state.pending === rpcId) state.pending = undefined; }
  }
  async function openDocument(id: string): Promise<void> {
    if (stopped) throw new Error('Scratchpad controller is disposed.');
    await deps.editor.openDocument(id);
  }
  async function deleteDocument(id: string): Promise<'deleted' | 'cancelled'> {
    if (stopped) throw new Error('Scratchpad controller is disposed.');
    return deps.editor.deleteDocument(id);
  }
  async function action(state: Browse, intent: Extract<ScratchListIntent, { type: 'scratch-open' | 'scratch-delete' }>): Promise<void> {
    const { sessionId, requestId, queryGeneration, id } = intent;
    try {
      if (intent.type === 'scratch-open') { await openDocument(id); return; }
      const outcome = await deleteDocument(id);
      if (outcome === 'deleted' && live(state) && state.sessionId === sessionId) state.visible = new Set([...state.visible].filter(visible => visible !== id));
      await post(state, { type: 'scratch-action', requestId, queryGeneration, viewRevision: ++state.viewRevision, id, outcome,
        message: outcome === 'deleted' ? 'Note deleted.' : 'Deletion cancelled. Save or revert this note and resolve pending or recovered drafts before retrying.' }, sessionId);
      // The native owner already reconciled and refreshed the current query.
      // A newer search remains independent of this action's completion.
    } catch {
      await post(state, { type: 'scratch-action', requestId, queryGeneration, id, outcome: 'error', message: intent.type === 'scratch-open' ? 'Note could not be opened. Retry.' : 'Note could not be deleted. Retry.' }, sessionId);
    }
  }
  function receive(state: Browse, raw: unknown): void {
    if (!live(state)) return;
    const intent = parseScratchListIntent(raw); if (!intent) return;
    if (intent.type === 'scratch-list-ready') {
      if (intent.sessionId === state.sessionId) return;
      cancel(state); state.sessionId = intent.sessionId; state.requestId = undefined; state.queryGeneration = 0; state.visible = new Set(); return;
    }
    if (intent.sessionId !== state.sessionId) return;
    if (intent.type === 'scratch-search') {
      if (intent.queryGeneration <= state.queryGeneration) return;
      state.queryGeneration = intent.queryGeneration; state.requestId = intent.requestId; state.query = intent.query; state.inputAt = intent.inputAt;
      void read(state).catch(() => log.warn('Scratchpad list response could not be delivered.')); return;
    }
    if (intent.requestId !== state.requestId || intent.queryGeneration !== state.queryGeneration) return;
    if (intent.type === 'scratch-retry') {
      void (deps.refresh ? deps.refresh() : read(state)).catch(() => log.warn('Scratchpad list retry failed.')); return;
    }
    if (!state.visible.has(intent.id)) return;
    void action(state, intent).catch(() => log.warn('Scratchpad action result could not be delivered.'));
  }
  return {
    invalidateBrowse() {
      const state = browse; if (!state || stopped) return; cancel(state); state.visible = new Set();
      if (state.sessionId && state.requestId) void post(state, { type: 'scratch-invalidated', requestId: state.requestId, queryGeneration: state.queryGeneration, viewRevision: ++state.viewRevision }).catch(() => log.warn('Scratchpad refresh state could not be delivered.'));
    },
    openDocument, deleteDocument,
    async openBrowse() {
      if (stopped) return undefined;
      const existing = browse;
      if (!browse) {
        try {
          const handle = deps.panels({ viewType: SCRATCHPADS_VIEW_TYPE, title: 'insrc scratchpads' });
          const state: Browse = { handle, query: '', queryGeneration: 0, inputAt: 0, revision: 0, viewRevision: 0, visible: new Set() }; browse = state;
          handle.onDidDispose(() => { if (browse === state) { cancel(state); browse = undefined; } });
          handle.onMessage(value => receive(state, value));
          handle.setHtml(scratchListShell(deps.genNonce?.() ?? makeNonce()));
        } catch (failure) { const failed = browse; browse = undefined; if (failed) { cancel(failed); try { failed.handle.dispose(); } catch {} } log.warn(`Scratchpad browse could not open: ${String(failure)}`); return undefined; }
      }
      const current = browse;
      if (!current) return undefined;
      if (existing && current.sessionId) await read(current);
      if (!live(current)) return undefined;
      current.handle.reveal(true); return current.handle;
    },
    refreshBrowse: async () => { if (browse && !stopped) await read(browse); },
    dispose() { stopped = true; if (browse) cancel(browse); browse = undefined; },
  };
}
export const SEND_TO_CHAT_CAP = 65_536;
const ELLIPSIS = '…';

/**
 * Multibyte-safe UTF-8 cap for send-to-chat text: the FINAL string, trailing
 * ellipsis included, stays within SEND_TO_CHAT_CAP bytes. A multibyte char
 * straddling the cut is dropped whole.
 */
export function capUtf8(s: string, cap: number = SEND_TO_CHAT_CAP): string {
  const bytes = Buffer.byteLength(s, 'utf8');
  if (bytes <= cap) return s;
  const ellipsisBytes = Buffer.byteLength(ELLIPSIS, 'utf8');
  let budget = cap - ellipsisBytes;
  let out = '';
  for (const ch of s) {
    const b = Buffer.byteLength(ch, 'utf8');
    if (b > budget) break;
    out += ch;
    budget -= b;
  }
  return out + ELLIPSIS;
}

/** Main-daemon sc3 adapter. Source and read-worker owners are constructed once
 * at startup, never per request, and source mutation remains with the IDE. */
import { StructuredIpcError } from '../shared/ipc-error.js';
import { SCRATCHPAD_LIST_CAPABILITIES, parseScratchpadListCapabilitiesRequest, parseScratchpadListQuery, parseScratchpadListReconcile, parseScratchpadListReconcileResult, parseScratchpadListCancel, type ScratchpadListErrorCode } from '../shared/scratchpad-list.js';
import { openScratchpadSnapshot } from '../scratchpads/store.js';
import { scratchpadIndexStatus, ScratchpadQueryError } from '../scratchpads/query.js';
import type { ScratchpadQueryService } from '../scratchpads/query-service.js';
import type { SavedScratchpadIndex } from './threads/scratchpad-index.js';
import type { RpcHandler, RpcHandlers } from './server.js';
import type { TrustedRpcContext } from './request-context.js';

export interface ScratchpadListServices { readonly index: SavedScratchpadIndex; readonly queries: ScratchpadQueryService }
const messages: Record<ScratchpadListErrorCode, string> = {
  InvalidParams: 'Invalid saved-note list request', UnsupportedVersion: 'Unsupported saved-note list protocol; update the client or daemon',
  IndexUnavailable: 'Saved-note index unavailable; retry', QueryTimedOut: 'Saved-note query timed out; retry', QueryCancelled: 'Saved-note query cancelled', Busy: 'Saved-note query queue is busy; retry',
};
const refuse = (code: ScratchpadListErrorCode): never => { throw new StructuredIpcError({ code, message: messages[code] }); };
function parse<T>(parser: (value: unknown) => T | undefined, value: unknown): T {
  const parsed = parser(value); if (parsed !== undefined) return parsed;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const fields = value as Record<string, unknown>;
    if (Number.isSafeInteger(fields.protocolVersion) && fields.protocolVersion !== 1 && parser({ ...fields, protocolVersion: 1 }) !== undefined) refuse('UnsupportedVersion');
  }
  return refuse('InvalidParams');
}
function trusted(context: TrustedRpcContext | undefined): TrustedRpcContext {
  if (!context?.connectionIdentity || !context.daemonEpoch || context.connectionSession || context.connectionExecution?.mode === 'session-memory') return refuse('InvalidParams');
  return context;
}
const route = (handler: RpcHandler): RpcHandler => async (params, context) => {
  try { return await handler(params, context); }
  catch (error) { if (error instanceof StructuredIpcError) throw error; return refuse(error instanceof ScratchpadQueryError ? error.code : 'IndexUnavailable'); }
};

export function createScratchpadListRoutes(services?: ScratchpadListServices): RpcHandlers {
  const required = (): ScratchpadListServices => services ?? refuse('IndexUnavailable');
  let refreshing: Promise<unknown> | undefined;
  const fresh = async (): Promise<void> => {
    const backend = required(), snapshot = await openScratchpadSnapshot();
    const meta = snapshot.meta; snapshot.close();
    // Cold partial generations remain queryable with indexing/incomplete status.
    if (!meta.authoritative && !meta.rootUnavailable) return;
    if (!meta.rootUnavailable && Date.now() - meta.reconciledAt < 10000) return;
    if (!refreshing) {
      const pending = backend.index.ensureFresh(); refreshing = pending;
      void pending.finally(() => { if (refreshing === pending) refreshing = undefined; }).catch(() => undefined);
    }
    await refreshing;
  };
  return {
    'scratchpad.list.capabilities': route(async params => { parse(parseScratchpadListCapabilitiesRequest, params); return SCRATCHPAD_LIST_CAPABILITIES; }),
    'scratchpad.list.query': route(async (params, context) => {
      const request = parse(parseScratchpadListQuery, params), owner = trusted(context);
      // Freshness is preparation INSIDE the connection-owned five-second job.
      // Cancelling it cannot cancel an independently accepted ingestion write.
      return required().queries.query(owner, request, fresh);
    }),
    'scratchpad.list.reconcile': route(async (params, context) => {
      const request = parse(parseScratchpadListReconcile, params); trusted(context);
      const meta = await required().index.reconcile(request.refs);
      const result = { protocolVersion: 1, requestId: request.requestId, indexEpoch: meta.indexEpoch, generation: meta.generation, status: scratchpadIndexStatus(meta) };
      return parseScratchpadListReconcileResult(result, request) ?? refuse('IndexUnavailable');
    }),
    'scratchpad.list.cancel': route(async (params, context) => {
      const request = parse(parseScratchpadListCancel, params), owner = trusted(context);
      return { protocolVersion: 1, requestId: request.requestId, cancelled: required().queries.cancel(owner.connectionIdentity, request.requestId) };
    }),
  };
}

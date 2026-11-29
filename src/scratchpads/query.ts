/** Exhaustive literal scan of one pinned private generation. No source I/O,
 * graph/entity search, embeddings or LLM work occurs in this path. */
import { setTimeout as yieldTurn } from 'node:timers/promises';
import { parseScratchpadListQuery, parseScratchpadListResult, type ScratchpadListResult, type ScratchpadListErrorCode } from '../shared/scratchpad-list.js';
import { foldScratchpadText, scratchpadCard, type ScratchpadProjection } from './projection.js';
import { openScratchpadSnapshot, SCRATCHPAD_ISSUES, type ScratchpadSnapshot, type ScratchpadIndexMeta } from './store.js';

export class ScratchpadQueryError extends Error {
  constructor(readonly code: ScratchpadListErrorCode) {
    super(code === 'QueryCancelled' ? 'Saved-note query cancelled' : code === 'QueryTimedOut' ? 'Saved-note query timed out; retry' : code === 'Busy' ? 'Saved-note query queue is busy; retry' : code === 'InvalidParams' ? 'Invalid saved-note query' : 'Saved-note index unavailable; retry');
    this.name = 'ScratchpadQueryError';
  }
}
export function scratchpadIndexStatus(meta: ScratchpadIndexMeta): 'ready' | 'indexing' | 'degraded' {
  return meta.rootUnavailable || meta.unavailableCount > 0 ? 'degraded' : meta.authoritative ? 'ready' : 'indexing';
}
interface QueryOptions {
  readonly signal?: AbortSignal | undefined;
  /** A read worker may use an atomic cancellation word independent of its inbox. */
  readonly isCancelled?: (() => boolean) | undefined;
  readonly open?: (() => Promise<ScratchpadSnapshot>) | undefined;
}
type CardSource = Pick<ScratchpadProjection, 'ref' | 'title' | 'previewLines' | 'mtime' | 'size' | 'sourceDigest'>;
interface Candidate { readonly tier: number; readonly source: CardSource }
function compare(a: Candidate, b: Candidate): number {
  return a.tier - b.tier || b.source.mtime - a.source.mtime
    || (a.source.ref.stableId < b.source.ref.stableId ? -1 : a.source.ref.stableId === b.source.ref.stableId ? 0 : 1);
}

export async function queryScratchpads(input: unknown, options: QueryOptions = {}): Promise<ScratchpadListResult> {
  const request = parseScratchpadListQuery(input);
  if (!request) throw new ScratchpadQueryError('InvalidParams');
  const cancelled = (): void => { if (options.signal?.aborted || options.isCancelled?.()) throw new ScratchpadQueryError('QueryCancelled'); };
  cancelled();
  let snapshot: ScratchpadSnapshot | undefined;
  try {
    snapshot = await (options.open ?? openScratchpadSnapshot)(); cancelled();
    const meta = snapshot.meta, top: Candidate[] = [];
    const terms = foldScratchpadText(request.surface === 'panel' ? request.search ?? '' : '').trim().split(/\s+/u).filter(Boolean);
    let totalMatches = 0, totalNotes = 0, unavailableCount = 0, batchRows = 0, batchBytes = 0;
    const issueCounts: Partial<Record<typeof SCRATCHPAD_ISSUES[number], number>> = {};
    // for-of closes the iterator on error/cancellation; snapshot closes in finally.
    for (const row of snapshot.rows()) {
      cancelled(); totalNotes++; batchRows++;
      if (row.status !== 'ready') { unavailableCount++; issueCounts[row.status] = (issueCounts[row.status] ?? 0) + 1; }
      else {
        batchBytes += row.size;
        const allTitle = terms.every(term => row.foldedTitle.includes(term));
        if (allTitle || terms.every(term => row.foldedTitle.includes(term) || row.foldedBody.includes(term))) {
          totalMatches++;
          // Retain only presentation sources for the best <=20 candidates. Never
          // keep folded corpus bodies, or clip text before determining matches.
          const candidate: Candidate = { tier: allTitle ? 0 : 1, source: { ref: row.ref, title: row.title, previewLines: row.previewLines, mtime: row.mtime, size: row.size, sourceDigest: row.sourceDigest } };
          if (top.length < request.limit || compare(candidate, top[top.length - 1]!) < 0) {
            top.push(candidate); top.sort(compare); if (top.length > request.limit) top.pop();
          }
        }
      }
      // A timer gives other processes actual CPU time; an immediate-only scan
      // can remain continuously runnable alongside full-document validation.
      // Keep the same complete pinned scan and cancellation boundaries.
      if (batchRows >= 16 || batchBytes >= 2097152) { await yieldTurn(2); cancelled(); batchRows = 0; batchBytes = 0; }
    }
    cancelled();
    if (totalNotes !== meta.totalNotes || unavailableCount !== meta.unavailableCount
      || SCRATCHPAD_ISSUES.some(key => (issueCounts[key] ?? 0) !== (meta.issueCounts[key] ?? 0))) throw new ScratchpadQueryError('IndexUnavailable');
    const status = scratchpadIndexStatus(meta);
    const result: ScratchpadListResult = {
      protocolVersion: 1, requestId: request.requestId, indexEpoch: meta.indexEpoch, generation: meta.generation,
      status, complete: status === 'ready', entries: top.map(candidate => scratchpadCard(candidate.source)),
      totalMatches, totalNotes, unavailableCount, reconciledAt: meta.reconciledAt, issueCounts,
    };
    if (!parseScratchpadListResult(result, request)) throw new ScratchpadQueryError('IndexUnavailable');
    cancelled();
    return result;
  } catch (e) {
    if (e instanceof ScratchpadQueryError) throw e;
    throw new ScratchpadQueryError('IndexUnavailable');
  } finally { snapshot?.close(); }
}

/** Pane-private Find data contracts. These messages never cross the native
 * document/validation/chat bridge. Live PM Doc identity is retained by the
 * owning client, not serialized to this unprivileged worker. */
import { scratchUtf8Bytes } from './scratch-editor-protocol.js';

export const SCRATCH_FIND = Object.freeze({
  channel: 'scratch-find-v1' as const,
  queryBytes: 4096, projectionBytes: 2 * 1024 * 1024,
  scanBytes: 4 * 1024 * 1024, indexBytes: 16 * 1024 * 1024,
  windowMatches: 1000, resultBytes: 32 * 1024,
  queryDelayMs: 75, documentDelayMs: 100, sliceMs: 4, timeoutMs: 2000,
});
export interface ScratchFindStamp {
  readonly session: string;
  readonly workerEpoch: number;
  readonly docGeneration: number;
  readonly queryGeneration: number;
}
interface Envelope extends ScratchFindStamp {
  readonly channel: typeof SCRATCH_FIND.channel;
  readonly requestId: number;
}
export interface ScratchFindRange { readonly from: number; readonly to: number }
export type ScratchFindRequest =
  | (Envelope & { readonly kind: 'scan'; readonly text: string; readonly query: string; readonly anchor: number })
  | (Envelope & { readonly kind: 'window'; readonly from: number; readonly to: number; readonly index: number });
export type ScratchFindReply =
  | (Envelope & { readonly kind: 'result'; readonly total: number; readonly index: number;
      readonly current: ScratchFindRange | null; readonly ranges: Uint32Array })
  | (Envelope & { readonly kind: 'error'; readonly message: string });
export type ScratchFindPhase = 'closed' | 'empty' | 'searching' | 'ready' | 'no-match' | 'unavailable';
/** Close retains only the query in its still-live pane; disposal clears it.
 * Only a current complete scan can enter ready/no-match from searching. */
export type ScratchFindState =
  | { readonly phase: 'closed' | 'empty' | 'searching'; readonly query: string }
  | { readonly phase: 'ready'; readonly query: string; readonly total: number; readonly index: number }
  | { readonly phase: 'no-match'; readonly query: string; readonly total: 0; readonly index: -1 }
  | { readonly phase: 'unavailable'; readonly query: string; readonly message: string };
const transitions: Record<ScratchFindPhase, readonly ScratchFindPhase[]> = {
  closed: ['closed', 'empty', 'searching'],
  empty: ['empty', 'closed', 'searching', 'unavailable'],
  searching: ['searching', 'closed', 'empty', 'ready', 'no-match', 'unavailable'],
  ready: ['ready', 'closed', 'empty', 'searching', 'unavailable'],
  'no-match': ['no-match', 'closed', 'empty', 'searching', 'unavailable'],
  unavailable: ['unavailable', 'closed', 'empty', 'searching'],
};
export const scratchFindTransitionAllowed = (from: ScratchFindPhase, to: ScratchFindPhase): boolean => transitions[from].includes(to);
export const sameScratchFindStamp = (a: ScratchFindStamp, b: ScratchFindStamp): boolean =>
  a.session === b.session && a.workerEpoch === b.workerEpoch && a.docGeneration === b.docGeneration && a.queryGeneration === b.queryGeneration;
const scalarText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max &&
  !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(v) && scratchUtf8Bytes(v) <= max;
export function scratchFindQueryError(query: string): string | undefined {
  if (/[\r\n\0]/.test(query)) return 'Find accepts a single-line query without NUL characters.';
  if (!scalarText(query, SCRATCH_FIND.queryBytes)) return 'Find query must be valid Unicode and at most 4096 UTF-8 bytes.';
  return undefined;
}
const integer = (v: unknown, max = SCRATCH_FIND.projectionBytes): v is number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= max;
const positive = (v: unknown): v is number => integer(v, Number.MAX_SAFE_INTEGER) && v > 0;
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v) &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const common = ['channel', 'kind', 'session', 'workerEpoch', 'docGeneration', 'queryGeneration', 'requestId'];
const keys = (m: Record<string, unknown>, extra: readonly string[]): boolean =>
  [...common, ...extra].every(k => Object.hasOwn(m, k)) && Object.keys(m).length === common.length + extra.length;
const envelope = (m: Record<string, unknown>): boolean => m['channel'] === SCRATCH_FIND.channel &&
  typeof m['session'] === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(m['session']) &&
  positive(m['workerEpoch']) && positive(m['docGeneration']) && positive(m['queryGeneration']) && positive(m['requestId']);
const range = (v: unknown): v is ScratchFindRange => record(v) && Object.keys(v).length === 2 &&
  Object.hasOwn(v, 'from') && Object.hasOwn(v, 'to') && integer(v['from']) && integer(v['to']) && v['to'] > v['from'];
export function parseScratchFindRequest(value: unknown): ScratchFindRequest | undefined {
  try {
    if (!record(value) || !envelope(value)) return undefined;
    if (value['kind'] === 'scan') {
      if (!keys(value, ['text', 'query', 'anchor']) || !scalarText(value['text'], SCRATCH_FIND.projectionBytes) ||
        typeof value['query'] !== 'string' || !value['query'] || scratchFindQueryError(value['query']) ||
        !integer(value['anchor']) || value['anchor'] > value['text'].length || scratchUtf8Bytes(JSON.stringify(value)) > SCRATCH_FIND.scanBytes) return undefined;
    } else if (value['kind'] === 'window') {
      if (!keys(value, ['from', 'to', 'index']) || !integer(value['from']) || !integer(value['to']) || value['to'] < value['from'] ||
        !(value['index'] === -1 || integer(value['index']))) return undefined;
    } else return undefined;
    return value as unknown as ScratchFindRequest;
  } catch { return undefined; }
}
export function parseScratchFindReply(value: unknown): ScratchFindReply | undefined {
  try {
    if (!record(value) || !envelope(value)) return undefined;
    if (value['kind'] === 'error') {
      if (!keys(value, ['message']) || !scalarText(value['message'], 2048) || !value['message']) return undefined;
    } else if (value['kind'] === 'result') {
      if (!keys(value, ['total', 'index', 'current', 'ranges']) || !integer(value['total']) ||
        !(value['ranges'] instanceof Uint32Array) || value['ranges'].length % 2 || value['ranges'].length > SCRATCH_FIND.windowMatches * 2 ||
        value['ranges'].length / 2 > value['total']) return undefined;
      if (value['total'] === 0) {
        if (value['index'] !== -1 || value['current'] !== null || value['ranges'].length) return undefined;
      } else if (!integer(value['index']) || value['index'] >= value['total'] || !range(value['current'])) return undefined;
      let end = 0;
      for (let i = 0; i < value['ranges'].length; i += 2) {
        const from = value['ranges'][i]!, to = value['ranges'][i + 1]!;
        if (from < end || to <= from || to > SCRATCH_FIND.projectionBytes) return undefined;
        end = to;
      }
      const { ranges, ...header } = value;
      if ((ranges as Uint32Array).byteLength + scratchUtf8Bytes(JSON.stringify(header)) > SCRATCH_FIND.resultBytes) return undefined;
    } else return undefined;
    return value as unknown as ScratchFindReply;
  } catch { return undefined; }
}

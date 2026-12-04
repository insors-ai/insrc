/** Pane-private Find data contracts. These messages never cross the native
 * document/validation/chat bridge. Live PM Doc identity is retained by the
 * owning client, not serialized to this unprivileged worker. */
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { scratchUtf8Bytes } from './scratch-editor-protocol.js';
import { currentScratchDateLabels, scratchDateLabelAt, type ScratchDateLabelProjection } from './scratch-date-labels.js';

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
  | (Envelope & { readonly kind: 'window'; readonly from: number; readonly to: number; readonly index: number; readonly windows?: readonly ScratchFindRange[] | undefined });
export type ScratchFindReply =
  | (Envelope & { readonly kind: 'result'; readonly total: number; readonly index: number;
      readonly current: ScratchFindRange | null; readonly ranges: Uint32Array })
  | (Envelope & { readonly kind: 'error'; readonly message: string });
export type ScratchFindPhase = 'closed' | 'empty' | 'searching' | 'ready' | 'no-match' | 'unavailable';
/** Close retains only the query in its still-live pane; disposal clears it.
 * Only a current complete scan can enter ready/no-match from searching. */
export type ScratchFindState =
  | { readonly phase: 'closed' | 'empty'; readonly query: string }
  | { readonly phase: 'searching'; readonly query: string; readonly previous?: { readonly total: number; readonly index: number } | undefined }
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
/** A rejected payload may receive a displayable error only after its closed
 * envelope has been admitted. Never echo rejected text or extra properties. */
export function scratchFindRequestIdentity(value: unknown): Envelope | undefined {
  try {
    if (!record(value) || !envelope(value) ||
      !(value['kind'] === 'scan' && keys(value, ['text', 'query', 'anchor']) ||
        value['kind'] === 'window' && keys(value, Object.hasOwn(value, 'windows') ? ['from', 'to', 'index', 'windows'] : ['from', 'to', 'index']))) return undefined;
    return { channel: SCRATCH_FIND.channel, session: value['session'] as string,
      workerEpoch: value['workerEpoch'] as number, docGeneration: value['docGeneration'] as number,
      queryGeneration: value['queryGeneration'] as number, requestId: value['requestId'] as number };
  } catch { return undefined; }
}
export function parseScratchFindRequest(value: unknown): ScratchFindRequest | undefined {
  try {
    if (!record(value) || !envelope(value)) return undefined;
    if (value['kind'] === 'scan') {
      if (!keys(value, ['text', 'query', 'anchor']) || !scalarText(value['text'], SCRATCH_FIND.projectionBytes) ||
        typeof value['query'] !== 'string' || !value['query'] || scratchFindQueryError(value['query']) ||
        !integer(value['anchor']) || value['anchor'] > value['text'].length || scratchUtf8Bytes(JSON.stringify(value)) > SCRATCH_FIND.scanBytes) return undefined;
    } else if (value['kind'] === 'window') {
      if (!keys(value, Object.hasOwn(value, 'windows') ? ['from', 'to', 'index', 'windows'] : ['from', 'to', 'index']) || !integer(value['from']) || !integer(value['to']) || value['to'] < value['from'] ||
        !(value['index'] === -1 || integer(value['index']))) return undefined;
      if (Object.hasOwn(value, 'windows')) {
        const windows = value['windows'];
        if (!Array.isArray(windows) || windows.length > SCRATCH_FIND.windowMatches) return undefined;
        let end = value['from'] as number;
        for (const window of windows) {
          if (!range(window) || window.from < end || window.to > (value['to'] as number)) return undefined;
          end = window.to;
        }
      }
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

/** Offsets are UTF-16, as used by PM, CM and RegExp indices. A NUL separates
 * unjoinable rendered runs; NUL is forbidden in a Find query. */
export interface ScratchFindSegment {
  readonly from: number; readonly to: number;
  readonly kind: 'text' | 'code' | 'caption' | 'date-label';
  /** Absolute PM text start, or the owning code/caption/date heading position. */
  readonly position: number;
  /** Code/caption/date-label-relative text offset. Zero for ordinary PM text. */
  readonly offset: number;
}
export interface ScratchFindProjection {
  readonly document: ProseNode; readonly text: string;
  readonly segments: readonly ScratchFindSegment[];
  readonly dateLabels?: ScratchDateLabelProjection | undefined;
}
export interface ScratchFindTargetRange extends ScratchFindRange {
  readonly kind: ScratchFindSegment['kind'];
  /** -1 for absolute PM text ranges; owning node position otherwise. */
  readonly nodePosition: number;
}
export class ScratchFindSuperseded extends Error {
  constructor() { super('Find projection superseded.'); this.name = 'ScratchFindSuperseded'; }
}
interface ProjectionFrame { node: ProseNode; position: number; index: number; offset: number; code: number | undefined; entered: boolean; textOffset: number }
/** Never parses or serializes Markdown, reads DOM/files, or touches host state.
 * Captured immutable nodes may be walked while the renderer moves on; only the
 * exact captured Doc may be published by the owning client. */
export async function projectScratchFind(document: ProseNode, options: {
  current(): boolean;
  now?: (() => number) | undefined;
  yieldWork?: (() => Promise<void>) | undefined;
  dateLabels?: ScratchDateLabelProjection | undefined;
}): Promise<ScratchFindProjection> {
  const now = options.now ?? (() => performance.now());
  const dateLabels = currentScratchDateLabels(document, options.dateLabels) ? options.dateLabels : undefined;
  // MessageChannel yields to input/layout without nested-timer clamping.
  // The ports are owned by this projection and closed on success or failure.
  let channel: MessageChannel | undefined, resume: (() => void) | undefined;
  const yieldWork = options.yieldWork ?? (() => new Promise<void>(resolve => {
    if (!channel) { channel = new MessageChannel(); channel.port1.onmessage = () => { const done = resume; resume = undefined; done?.(); }; }
    resume = resolve; channel.port2.postMessage(null);
  }));
  const segments: { from: number; to: number; kind: ScratchFindSegment['kind']; position: number; offset: number }[] = [];
  let projectionText = '', length = 0, bytes = 0, separated = true, began = now();
  const check = (): void => { if (!options.current()) throw new ScratchFindSuperseded(); };
  const append = (text: string): void => {
    bytes += scratchUtf8Bytes(text);
    if (bytes > SCRATCH_FIND.projectionBytes) throw new Error('Find projection exceeds its supported size.');
    // Incremental rope construction is inside the same checked slice; there
    // is no final unbounded join/copy over a fragmented document.
    projectionText += text; length += text.length;
  };
  const boundary = (): void => { if (!separated) { append('\0'); separated = true; } };
  const emit = (text: string, kind: ScratchFindSegment['kind'], position: number, offset: number): void => {
    const from = length; append(text); const previous = segments.at(-1);
    const adjacent = previous && previous.to === from && previous.kind === kind &&
      (kind === 'text' ? previous.position + (previous.to - previous.from) === position : previous.position === position && previous.offset + (previous.to - previous.from) === offset);
    if (adjacent) previous.to = length;
    else segments.push({ from, to: length, kind, position, offset });
    separated = false;
  };
  const stack: ProjectionFrame[] = [{ node: document, position: -1, index: 0, offset: 0, code: undefined, entered: false, textOffset: 0 }];
  try {
  check();
  while (stack.length) {
    check(); const frame = stack.at(-1)!, node = frame.node;
    if (!frame.entered) { frame.entered = true; if (node.isBlock) boundary(); if (node.type.spec.code) frame.code = frame.position + 1; }
    const caption = node.type.name === 'image' || node.type.name === 'image-block';
    const dateLabel = dateLabels && node.type.name === 'heading' ? scratchDateLabelAt(dateLabels, frame.position) : undefined;
    if (dateLabel?.nodePosition === frame.position) {
      emit(dateLabel.text, 'date-label', frame.position, 0); boundary(); stack.pop();
    } else if (node.isText || caption) {
      const value: unknown = node.isText ? node.text : node.attrs['caption'] ?? node.attrs['title'] ?? '';
      if (typeof value !== 'string') throw new Error('Find caption is not supported text.');
      if (caption && frame.textOffset === 0) boundary();
      if (frame.textOffset < value.length) {
        const from = frame.textOffset; let end = Math.min(value.length, from + 16384);
        // Do not turn a split surrogate pair into two replacement characters
        // while counting UTF-8 or introduce a false query boundary.
        if (end < value.length && /[\uD800-\uDBFF]/.test(value[end - 1]!)) end--;
        const piece = value.slice(from, end);
        const kind = caption ? 'caption' : frame.code === undefined ? 'text' : 'code';
        emit(piece, kind, kind === 'text' ? frame.position + from : caption ? frame.position : frame.code! - 1,
          kind === 'text' ? 0 : caption ? from : frame.position - frame.code! + from);
        frame.textOffset = end;
      } else { if (caption || node.isBlock) boundary(); stack.pop(); }
    } else if (node.isLeaf) { boundary(); stack.pop(); }
    else if (frame.index < node.childCount) {
      const child = node.child(frame.index++), position = frame.position + 1 + frame.offset; frame.offset += child.nodeSize;
      stack.push({ node: child, position, index: 0, offset: 0, code: frame.code, entered: false, textOffset: 0 });
    } else { if (node.isBlock) boundary(); stack.pop(); }
    // Reserve half the budget for the last bounded operation/GC bookkeeping.
    if (now() - began >= SCRATCH_FIND.sliceMs / 2) { await yieldWork(); check(); began = now(); }
  }
  check();
  // A terminal separator is harmless and prevents joining a later append to
  // an older run; it is not counted as searchable content by the worker.
  return { document, text: projectionText, segments, ...(dateLabels ? { dateLabels } : {}) };
  } finally { channel?.port1.close(); channel?.port2.close(); }
}
const scalarBoundary = (text: string, at: number): boolean => at === 0 || at === text.length ||
  !(/[\uDC00-\uDFFF]/.test(text[at]!) && /[\uD800-\uDBFF]/.test(text[at - 1]!));
/** Maps only exact searchable content: a forged range crossing a separator or
 * splitting a surrogate is refused, rather than highlighted in another node. */
export function mapScratchFindRange(projection: ScratchFindProjection, match: ScratchFindRange): readonly ScratchFindTargetRange[] | undefined {
  if (!range(match) || match.to > projection.text.length || !scalarBoundary(projection.text, match.from) || !scalarBoundary(projection.text, match.to)) return undefined;
  const all = projection.segments; let low = 0, high = all.length;
  while (low < high) { const mid = (low + high) >>> 1; if (all[mid]!.to <= match.from) low = mid + 1; else high = mid; }
  const mapped: ScratchFindTargetRange[] = []; let cursor = match.from;
  for (let i = low; i < all.length && cursor < match.to; i++) {
    const s = all[i]!; if (s.from > cursor || s.to <= cursor) return undefined;
    const end = Math.min(s.to, match.to), relative = cursor - s.from;
    const from = s.kind === 'text' ? s.position + relative : s.offset + relative;
    mapped.push({ kind: s.kind, nodePosition: s.kind === 'text' ? -1 : s.position, from, to: from + end - cursor }); cursor = end;
  }
  return cursor === match.to ? mapped : undefined;
}
/** Maps an existing PM caret/viewport position to the nearest following live
 * projected position. Captions and friendly dates use atomic source owners. */
export function scratchFindOffsetAtPosition(projection: ScratchFindProjection, position: number, side: 'start' | 'end' = 'start'): number {
  const all = projection.segments; let low = 0, high = all.length;
  const start = (s: ScratchFindSegment): number => s.kind === 'code' ? s.position + 1 + s.offset : s.position;
  const end = (s: ScratchFindSegment): number => s.kind === 'date-label' && projection.dateLabels
    ? (scratchDateLabelAt(projection.dateLabels, s.position)?.sourceTo ?? s.position) + 1
    : s.kind === 'caption' ? s.position + 1 : start(s) + s.to - s.from;
  while (low < high) { const mid = (low + high) >>> 1; if (end(all[mid]!) <= position) low = mid + 1; else high = mid; }
  const s = all[low]; if (!s) return projection.text.length;
  if (s.kind === 'date-label') return side === 'end' && position >= s.position ? s.to : s.from;
  return s.from + (s.kind === 'caption' ? 0 : Math.max(0, Math.min(s.to - s.from, position - start(s))));
}

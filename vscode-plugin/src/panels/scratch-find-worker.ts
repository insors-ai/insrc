/** Fixed, unprivileged literal matcher. It receives projection text, not code,
 * paths, URLs or an admission ticket. No native document authority lives here. */
import { SCRATCH_FIND, parseScratchFindRequest, scratchFindRequestIdentity, sameScratchFindStamp,
  type ScratchFindRange, type ScratchFindReply, type ScratchFindRequest, type ScratchFindStamp } from './scratch-find.js';

const PAGE_MATCHES = 4096;
/** Complete ordered offsets; viewport replies never transfer/detach these pages. */
export class ScratchFindIndex {
  readonly #pages: Uint32Array[] = [];
  #total = 0;
  readonly textLength: number;
  constructor(text: string, query: string) {
    this.textLength = text.length;
    // The request parser must have admitted text/query first. This additional
    // guard also makes the exported pure index safe in independent tests.
    const request = { channel: SCRATCH_FIND.channel, kind: 'scan', session: 'index', workerEpoch: 1, docGeneration: 1, queryGeneration: 1, requestId: 1, text, query, anchor: 0 };
    if (!parseScratchFindRequest(request)) throw new Error('Invalid Find scan.');
    const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matcher = new RegExp(literal, 'gu' + 'i');
    for (let match = matcher.exec(text); match; match = matcher.exec(text)) {
      const pageIndex = Math.floor(this.#total / PAGE_MATCHES), offset = (this.#total % PAGE_MATCHES) * 2;
      if (!this.#pages[pageIndex]) {
        if ((this.#pages.length + 1) * PAGE_MATCHES * 8 > SCRATCH_FIND.indexBytes) throw new Error('Find index exceeds its supported size.');
        this.#pages.push(new Uint32Array(PAGE_MATCHES * 2));
      }
      const page = this.#pages[pageIndex]!;
      page[offset] = match.index; page[offset + 1] = match.index + match[0].length; this.#total++;
    }
  }
  get total(): number { return this.#total; }
  get byteLength(): number { return this.#pages.length * PAGE_MATCHES * 8; }
  at(index: number): ScratchFindRange {
    if (!Number.isSafeInteger(index) || index < 0 || index >= this.#total) throw new Error('Invalid Find match index.');
    const page = this.#pages[Math.floor(index / PAGE_MATCHES)]!, offset = (index % PAGE_MATCHES) * 2;
    return { from: page[offset]!, to: page[offset + 1]! };
  }
  anchor(position: number): number {
    let low = 0, high = this.#total;
    while (low < high) { const mid = (low + high) >>> 1; if (this.at(mid).from < position) low = mid + 1; else high = mid; }
    return this.#total === 0 ? -1 : low === this.#total ? 0 : low;
  }
  window(from: number, to: number, desired: number, windows: readonly ScratchFindRange[] = from < to ? [{ from, to }] : []): { total: number; index: number; current: ScratchFindRange | null; ranges: Uint32Array } {
    if (![from,to,desired].every(Number.isSafeInteger) || from < 0 || to < from || to > this.textLength || desired < -1 || desired > SCRATCH_FIND.projectionBytes) throw new Error('Invalid Find window.');
    const index = this.#total === 0 ? -1 : ((desired % this.#total) + this.#total) % this.#total;
    if (windows.length > SCRATCH_FIND.windowMatches) throw new Error('Too many Find viewport ranges.');
    const selected: number[] = []; let previous = from, lastMatch = -1;
    for (const window of windows) {
      if (![window.from,window.to].every(Number.isSafeInteger) || window.from < previous || window.to <= window.from || window.to > to) throw new Error('Invalid Find viewport range.');
      previous = window.to;
      let low = 0, high = this.#total;
      while (low < high) { const mid = (low + high) >>> 1; if (this.at(mid).to <= window.from) low = mid + 1; else high = mid; }
      for (let i = low; i < this.#total && selected.length < SCRATCH_FIND.windowMatches * 2; i++) {
        const r = this.at(i); if (r.from >= window.to) break;
        if (i > lastMatch) { selected.push(r.from,r.to); lastMatch = i; }
      }
    }
    return { total: this.#total, index, current: index < 0 ? null : this.at(index), ranges: new Uint32Array(selected) };
  }
}
/** One instance per owned worker lifetime; a scan replaces, never accumulates,
 * the old full index. Host supplies one running plus latest desired request. */
export function scratchFindEngine(post: (message: ScratchFindReply) => void): (value: unknown) => void {
  let owner: Pick<ScratchFindStamp, 'session' | 'workerEpoch'> | undefined;
  let stamp: ScratchFindStamp | undefined, requestId = 0, index: ScratchFindIndex | undefined;
  return value => {
    const parsed = parseScratchFindRequest(value);
    const request = parsed ?? scratchFindRequestIdentity(value);
    if (!request) { index = undefined; throw new Error('Invalid private Find message.'); }
    if (owner && (request.session !== owner.session || request.workerEpoch !== owner.workerEpoch)) return;
    if (request.requestId <= requestId || stamp && (request.docGeneration < stamp.docGeneration || request.queryGeneration < stamp.queryGeneration)) return;
    owner ??= { session: request.session, workerEpoch: request.workerEpoch }; requestId = request.requestId;
    const identity = { channel: SCRATCH_FIND.channel, session: request.session, workerEpoch: request.workerEpoch, docGeneration: request.docGeneration, queryGeneration: request.queryGeneration, requestId: request.requestId };
    if (!parsed) {
      index = undefined;
      post({ ...identity, kind: 'error', message: 'Find request is invalid. Use a non-empty single-line Unicode query of at most 4096 UTF-8 bytes, without NUL characters, and retry.' });
      return;
    }
    try {
      if (parsed.kind === 'scan') {
        index = undefined; stamp = { session: request.session, workerEpoch: request.workerEpoch, docGeneration: request.docGeneration, queryGeneration: request.queryGeneration };
        index = new ScratchFindIndex(parsed.text, parsed.query);
        post({ ...identity, kind: 'result', ...index.window(0, parsed.text.length, index.anchor(parsed.anchor)) });
      } else {
        if (!index || !stamp || !sameScratchFindStamp(request, stamp)) throw new Error('Find index is not current; retry.');
        post({ ...identity, kind: 'result', ...index.window(parsed.from, parsed.to, parsed.index, parsed.windows) });
      }
    } catch {
      index = undefined;
      post({ ...identity, kind: 'error', message: 'Find could not complete this request. Retry Find.' });
    }
  };
}
// Importing the pure index in an owned Node test does not boot a worker or a
// browser view. The production entrypoint receives only this fixed endpoint.
const endpoint = globalThis as unknown as { postMessage?: (value: ScratchFindReply) => void; onmessage?: ((event: MessageEvent) => void) | null };
if (typeof document === 'undefined' && typeof endpoint.postMessage === 'function') {
  const receive = scratchFindEngine(message => endpoint.postMessage!(message));
  endpoint.onmessage = event => { receive(event.data); };
}

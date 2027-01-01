/**
 * Story E20261211a21e8a34:S001 t7 — a session's rows read from its history file by segment.
 *
 * Opening streams the file once and builds the segment table and the session index (diff versions,
 * pinned reply, Q&A flag, user rows, attachments) without keeping the rows; only the current buffer
 * and the segment before it are then held. Any other row is read from its segment when asked for,
 * through a cache that holds at most OLDER_SEGMENTS older segments. Rows appended since the last
 * save are held until they are saved.
 *
 * `rows` is an array-shaped view of the same rows, so code that indexes, slices, iterates or pushes
 * onto a transcript keeps working; it reads through the log and never holds a copy.
 *
 * A vscode-free module over positioned reads.
 */
import { rowHash } from './session-checkpoint.js';
import type { HistoryFile } from './session-merge.js';
import { bindLog, createIndex } from './session-index.js';
import type { TranscriptLog } from './session-index.js';
import { scanRows } from './session-row-reader.js';
import { SegmentCache } from './transcript-segments.js';
import type { SegmentLimits } from './transcript-segments.js';
import type { TranscriptEntry } from './session-store.js';

export interface SegmentedLog extends TranscriptLog {
  /**
   * Add a row after the last; it stays held until it is saved. Returns its absolute index. A buffer
   * is sealed only once saved: when this row would seal an unsaved one and the save does not
   * succeed, it throws. Callers ask `sealsNext` (through the save gate) first.
   */
  append(row: TranscriptEntry): number;
  /** Rows before `rows` are in the file; segments holding no other unsaved row may be dropped. */
  markSaved(rows: number): void;
  readonly savedRows: number;
  /** Whether a row of `bytes` would seal the current buffer. */
  sealsNext(bytes: number): boolean;
  /** A session off screen keeps only its current buffer, until it is shown again. */
  release(): void;
  /** One row by position, read from the file without its segment being held. */
  peek(index: number): TranscriptEntry | undefined;
  /** The rows from `from` up to `end` as they are in the file (no previews), without their segments being held. */
  sliceWhole(from: number, end: number): readonly TranscriptEntry[];
  /** The session is on screen again. */
  activate(): void;
  /** Called before a buffer holding unsaved rows would be sealed: the owner should save. */
  onPressure: (() => void) | undefined;
  /** The segments held now, by number. */
  heldSegments(): number[];
  /** How many segments there are. */
  readonly segmentCount: number;
  /** The file was rewritten to hold exactly these rows: read it again. */
  reload(): void;
  /** Forget every row from `rows` on; below the saved rows the file is read again. */
  truncate(rows: number): void;
  /** An array-shaped view of the rows. */
  readonly rows: TranscriptEntry[];
}

export interface OpenedLog {
  readonly log: SegmentedLog;
  /** What the file held when it was read. */
  readonly scan: { readonly rows: number; readonly bytes: number; readonly torn: boolean; readonly lastRowHash: string };
}

const lineBytes = (row: TranscriptEntry): number => Buffer.byteLength(JSON.stringify(row), 'utf8') + 1;

export function openSegmentedLog(file: HistoryFile, limits: SegmentLimits = {}): OpenedLog {
  let cache = new SegmentCache(limits);
  cache.release(); // off screen until shown: only the current buffer is held
  let index = createIndex();
  let endByte = 0;
  let fileScan = { rows: 0, bytes: 0, torn: false, lastRowHash: '' };

  /** Stream the file, building the table and the index; keep the rows of the last two segments. */
  const restream = (maxRows: number): void => {
    const visible = cache.visible;
    cache = new SegmentCache(limits);
    if (!visible) cache.release();
    index = createIndex();
    const tail = new Map<number, TranscriptEntry[]>();
    let n = 0;
    let lastAt: { byte: number; length: number } | undefined;
    let stopAt = 0;
    const read = (offset: number, length: number): Uint8Array | undefined => file.read(offset, length);
    const scan = scanRows(read, 0, (row, at) => {
      if (n >= maxRows) return;
      const seg = cache.place(at.length + 1, at.byte);
      index.add(row, n++);
      const rows = tail.get(seg);
      if (rows === undefined) tail.set(seg, [row]); else rows.push(row);
      for (const s of tail.keys()) if (s < seg - 1) tail.delete(s);
      lastAt = at;
      stopAt = at.byte + at.length + 1;
    });
    endByte = n >= maxRows && n < scan.rows ? stopAt : scan.bytes;
    let lastRowHash = '';
    if (lastAt !== undefined) {
      const bytes = file.read(lastAt.byte, lastAt.length);
      lastRowHash = bytes !== undefined && bytes.length === lastAt.length ? rowHash(bytes) : '?';
    }
    fileScan = { rows: n, bytes: endByte, torn: scan.torn, lastRowHash };
    cache.setSaved(n);
    for (const [seg, rows] of tail) cache.hold(seg, rows, seg);
  };

  const load = (segment: number, near: number): TranscriptEntry[] | undefined => {
    const held = cache.held(segment);
    if (held !== undefined) return held;
    const span = cache.spans[segment];
    if (span === undefined) return undefined;
    const rows: TranscriptEntry[] = [];
    scanRows((offset, length) => file.read(offset, length), span.byteStart, (row) => { rows.push(row); }, { toByte: span.byteEnd });
    // The file no longer holds what was indexed: nothing is read from it.
    if (rows.length !== span.rows) return undefined;
    cache.hold(segment, rows, near);
    return rows;
  };

  const rowAt = (i: number): TranscriptEntry | undefined => {
    const segment = cache.segmentOf(i);
    if (segment === undefined) return undefined;
    return load(segment, segment)?.[i - cache.spans[segment]!.first];
  };

  const log: SegmentedLog = {
    get totalRows() { return cache.totalRows; },
    get index() { return index; },
    get savedRows() { return cache.savedRows; },
    get segmentCount() { return cache.spans.length; },
    row: rowAt,
    peek(i) {
      const segment = cache.segmentOf(i);
      if (segment === undefined) return undefined;
      const span = cache.spans[segment]!;
      // A row in the file is read from the file: a held copy of it may be a preview.
      const held = cache.held(segment);
      if (held !== undefined && i >= cache.savedRows) return held[i - span.first];
      let n = span.first;
      let found: TranscriptEntry | undefined;
      scanRows((offset, length) => file.read(offset, length), span.byteStart, (row) => { if (n++ === i) found = row; }, { toByte: span.byteEnd });
      // the file holds the segment's saved rows only; its unsaved ones are in memory
      return n - span.first >= Math.min(span.rows, cache.savedRows - span.first) ? found : undefined;
    },
    slice(from, end) {
      const out: TranscriptEntry[] = [];
      const stop = Math.min(end, cache.totalRows);
      for (let i = Math.max(0, from); i < stop; ) {
        const segment = cache.segmentOf(i);
        if (segment === undefined) break;
        const span = cache.spans[segment]!;
        const rows = load(segment, segment);
        const last = Math.min(stop, span.first + span.rows);
        if (rows === undefined) { i = last; continue; }
        for (; i < last; i++) { const r = rows[i - span.first]; if (r !== undefined) out.push(r); }
      }
      return out;
    },
    sliceWhole(from, end) {
      const out: TranscriptEntry[] = [];
      const stop = Math.min(end, cache.totalRows);
      for (let i = Math.max(0, from); i < stop; ) {
        const segment = cache.segmentOf(i);
        if (segment === undefined) break;
        const span = cache.spans[segment]!;
        const last = Math.min(stop, span.first + span.rows);
        const held = cache.held(segment);
        let filed: TranscriptEntry[] | undefined;
        for (; i < last; i++) {
          if (i >= cache.savedRows && held !== undefined) { out.push(held[i - span.first]!); continue; }
          if (filed === undefined) {
            filed = [];
            scanRows((offset, length) => file.read(offset, length), span.byteStart, (row) => { filed!.push(row); }, { toByte: span.byteEnd });
          }
          const row = filed[i - span.first];
          if (row !== undefined) out.push(row);
        }
      }
      return out;
    },
    append(row) {
      const size = lineBytes(row);
      if (cache.wouldSeal(size) && cache.savedRows < cache.totalRows) {
        this.onPressure?.();
        if (cache.savedRows < cache.totalRows) throw new Error('a segmented transcript cannot seal a buffer whose rows are not saved');
      }
      const segment = cache.place(size, endByte);
      endByte += size;
      cache.push(segment, row);
      const at = cache.totalRows - 1;
      index.add(row, at);
      return at;
    },
    markSaved(rows) { cache.markSaved(rows); },
    sealsNext(bytes) { return cache.wouldSeal(bytes); },
    reload() { restream(Number.POSITIVE_INFINITY); },
    onPressure: undefined,
    release() { this.onPressure?.(); cache.release(); },
    activate() { cache.activate(); },
    heldSegments() { return cache.heldSegments(); },
    truncate(rows) {
      const keep = Math.max(0, Math.min(rows, cache.totalRows));
      if (keep >= cache.totalRows) return;
      // Rows not yet saved that stay are carried over; the saved ones are read from the file again.
      const saved = cache.savedRows;
      const unsaved = keep > saved ? this.slice(saved, keep) : [];
      restream(Math.min(keep, saved));
      for (const row of unsaved) this.append(row);
    },
    get rows() { return view; },
  };

  const view = makeView(log);
  restream(Number.POSITIVE_INFINITY);
  bindLog(view, log);
  return { log, scan: fileScan };
}

/** An array whose rows are read through the log. */
function makeView(log: SegmentedLog): TranscriptEntry[] {
  const isIndex = (p: string | symbol): boolean => typeof p === 'string' && /^(0|[1-9]\d*)$/.test(p) && Number(p) < 2 ** 32 - 1;
  const readOnly = (name: string) => (): never => { throw new Error(`a segmented transcript is append-only; ${name} needs a copy: use [...transcript]`); };
  const push = (...rows: TranscriptEntry[]): number => { for (const row of rows) log.append(row); return log.totalRows; };
  const pop = (): TranscriptEntry | undefined => {
    const last = log.totalRows === 0 ? undefined : log.row(log.totalRows - 1);
    if (last !== undefined) log.truncate(log.totalRows - 1);
    return last;
  };
  const own = {
    push, pop,
    slice: (from?: number, end?: number): TranscriptEntry[] => {
      const n = log.totalRows;
      const norm = (v: number | undefined, d: number): number => v === undefined ? d : v < 0 ? Math.max(0, n + Math.trunc(v)) : Math.min(n, Math.trunc(v));
      return [...log.slice(norm(from, 0), norm(end, n))];
    },
    splice: readOnly('splice'), shift: readOnly('shift'), unshift: readOnly('unshift'), reverse: readOnly('reverse'),
    sort: readOnly('sort'), fill: readOnly('fill'), copyWithin: readOnly('copyWithin'),
  } as const;
  return new Proxy([] as TranscriptEntry[], {
    get(_target, prop) {
      if (prop === 'length') return log.totalRows;
      if (isIndex(prop)) {
        const row = log.row(Number(prop));
        // A row the file no longer holds where it was indexed is never handed out as a hole: a writer would save it.
        if (row === undefined && Number(prop) < log.totalRows) throw new Error('a segmented transcript row can no longer be read from its file');
        return row;
      }
      if (typeof prop === 'string' && prop in own) return own[prop as keyof typeof own];
      return Reflect.get(Array.prototype, prop);
    },
    set(_target, prop, value: unknown) {
      if (prop === 'length') { log.truncate(Number(value)); return true; }
      if (isIndex(prop)) {
        const i = Number(prop);
        if (i === log.totalRows) { log.append(value as TranscriptEntry); return true; }
        throw new Error('a segmented transcript is append-only; a row cannot be replaced');
      }
      return false;
    },
    has(_target, prop) { return isIndex(prop) ? Number(prop) < log.totalRows : prop === 'length' || prop in Array.prototype; },
    ownKeys() { return [...Array.from({ length: log.totalRows }, (_, i) => String(i)), 'length']; },
    getOwnPropertyDescriptor(_target, prop) {
      if (prop === 'length') return { value: log.totalRows, writable: true, enumerable: false, configurable: false };
      if (isIndex(prop) && Number(prop) < log.totalRows) return { value: log.row(Number(prop)), writable: true, enumerable: true, configurable: true };
      return undefined;
    },
    deleteProperty() { throw new Error('a segmented transcript is append-only; a row cannot be deleted'); },
  });
}

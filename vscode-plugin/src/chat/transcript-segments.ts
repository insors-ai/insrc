/**
 * Story E20261211a21e8a34:S001 t7 — a session's rows in segments, with a bounded number held.
 *
 * Rows are cut into segments of at most SEGMENT_ROWS whole rows or SEGMENT_BYTES bytes: a row is
 * never split, a row that would take a segment past the byte limit starts the next one, and one
 * row over the limit sits alone. The last segment is the current buffer. Up to OLDER_SEGMENTS older
 * segments are held; the one farthest from the row being read is dropped first. The current buffer
 * is never dropped, and neither is a segment that holds a row not yet saved.
 *
 * A vscode-free module that knows nothing of files: the caller says how to read a segment.
 */
import { previewOf } from './row-preview.js';
import type { TranscriptEntry } from './session-store.js';

/** Whole rows in a segment. */
export const SEGMENT_ROWS = 100;
/** Bytes in a segment, before a row that would pass it starts the next. */
export const SEGMENT_BYTES = 50 * 1024 * 1024;
/** Older segments held besides the current buffer. */
export const OLDER_SEGMENTS = 4;

export interface SegmentLimits {
  readonly rows?: number;
  readonly bytes?: number;
  readonly older?: number;
}

/** Where a segment lies: its first row, how many rows, and the bytes of the file they take. */
export interface SegmentSpan {
  readonly first: number;
  rows: number;
  readonly byteStart: number;
  byteEnd: number;
}

export class SegmentCache {
  readonly spans: SegmentSpan[] = [];
  private readonly loaded = new Map<number, TranscriptEntry[]>();
  private saved = 0;
  private onScreen = true;
  private readonly rowLimit: number;
  private readonly byteLimit: number;
  private readonly olderLimit: number;

  constructor(limits: SegmentLimits = {}) {
    this.rowLimit = Math.max(1, limits.rows ?? SEGMENT_ROWS);
    this.byteLimit = Math.max(1, limits.bytes ?? SEGMENT_BYTES);
    this.olderLimit = Math.max(0, limits.older ?? OLDER_SEGMENTS);
  }

  get totalRows(): number {
    const last = this.spans[this.spans.length - 1];
    return last === undefined ? 0 : last.first + last.rows;
  }

  /** The rows saved to the history file; a segment that reaches past them is not dropped. */
  get savedRows(): number { return this.saved; }

  /** The segment holding absolute row `row`. */
  segmentOf(row: number): number | undefined {
    if (!(row >= 0) || row >= this.totalRows) return undefined;
    let low = 0, high = this.spans.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (this.spans[mid]!.first <= row) low = mid; else high = mid - 1;
    }
    return low;
  }

  /** Whether a row of `size` bytes would start a new segment. */
  wouldSeal(size: number): boolean {
    const last = this.spans[this.spans.length - 1];
    return last === undefined || last.rows >= this.rowLimit || (last.rows > 0 && last.byteEnd - last.byteStart + size > this.byteLimit);
  }

  /**
   * Place a row of `size` bytes at file position `byte` and return its segment. The segment it
   * joins is sealed first when it already holds SEGMENT_ROWS rows or the row would take it past
   * SEGMENT_BYTES; the row then starts the next one, so it is never split.
   */
  place(size: number, byte: number): number {
    const last = this.spans[this.spans.length - 1];
    const sealed = last === undefined || last.rows >= this.rowLimit || (last.rows > 0 && last.byteEnd - last.byteStart + size > this.byteLimit);
    if (sealed) this.spans.push({ first: this.totalRows, rows: 0, byteStart: byte, byteEnd: byte });
    const span = this.spans[this.spans.length - 1]!;
    span.rows++;
    span.byteEnd = byte + size;
    return this.spans.length - 1;
  }

  /** The current buffer: the last segment. */
  get current(): number | undefined { return this.spans.length === 0 ? undefined : this.spans.length - 1; }

  /** Rows of a loaded segment, or undefined when it is not held. */
  held(segment: number): TranscriptEntry[] | undefined { return this.loaded.get(segment); }

  /** The segments held: the current buffer, the older ones, and any with unsaved rows. */
  heldSegments(): number[] { return [...this.loaded.keys()].sort((a, b) => a - b); }

  /** Hold a segment's rows. `near` is the segment being read, so the farthest others are dropped first. */
  hold(segment: number, rows: TranscriptEntry[], near: number = segment): void {
    this.loaded.set(segment, rows);
    this.reduceSaved();
    this.trim(near);
  }

  /** Add a row to its segment's buffer; the segment is held and counts as unsaved until markSaved. */
  push(segment: number, row: TranscriptEntry): void {
    const rows = this.loaded.get(segment);
    if (rows === undefined) this.loaded.set(segment, [row]);
    else rows.push(row);
    // A new current buffer may leave more older segments than allowed; saved ones are dropped.
    this.trim(segment);
  }

  /** Rows up to `rows` are on disk. */
  markSaved(rows: number): void {
    this.saved = Math.min(Math.max(this.saved, rows), this.totalRows);
    this.reduceSaved();
    this.trim(this.current ?? 0);
  }

  /** Story E20261211a21e8a34:S001 t9: a held row that is in the file is kept as its preview; an unsaved one is not reduced. */
  private reduceSaved(): void {
    for (const [segment, rows] of this.loaded) {
      const span = this.spans[segment];
      if (span === undefined || span.first >= this.saved) continue;
      const end = Math.min(rows.length, this.saved - span.first);
      for (let j = 0; j < end; j++) {
        const row = rows[j]!;
        const short = previewOf(row);
        if (short !== row) rows[j] = short;
      }
    }
  }

  /** The file holds exactly `rows` rows. */
  setSaved(rows: number): void { this.saved = Math.min(Math.max(0, rows), this.totalRows); }

  private isUnsaved(segment: number): boolean {
    const span = this.spans[segment];
    return span !== undefined && span.first + span.rows > this.saved;
  }

  /** Drop older segments beyond the limit, farthest from `near` first; never the current one or an unsaved one. */
  private trim(near: number): void {
    const current = this.current;
    const droppable = (): number[] => [...this.loaded.keys()].filter((s) => s !== current && !this.isUnsaved(s));
    const limit = this.onScreen ? this.olderLimit : 0;
    // Unsaved older segments count toward the limit but cannot be dropped, so saved ones go first.
    const heldOlder = (): number => [...this.loaded.keys()].filter((s) => s !== current).length;
    for (let older = droppable(); older.length > 0 && heldOlder() > limit; older = droppable()) {
      let farthest = older[0]!;
      for (const s of older) {
        const d = Math.abs(s - near), best = Math.abs(farthest - near);
        if (d > best || (d === best && s < farthest)) farthest = s;
      }
      this.loaded.delete(farthest);
    }
  }

  /** The most older segments held (none when off screen). */
  get olderMax(): number { return this.onScreen ? this.olderLimit : 0; }

  /** Older segments that cannot be dropped yet because they hold unsaved rows. */
  unsavedOlder(): number {
    const current = this.current;
    return [...this.loaded.keys()].filter((s) => s !== current && this.isUnsaved(s)).length;
  }

  /** Whether the session is on screen. */
  get visible(): boolean { return this.onScreen; }

  /** The session is shown again: it may hold its older segments. */
  activate(): void { this.onScreen = true; }

  /** A session off screen keeps only its current buffer (and any rows not yet saved), until it is shown again. */
  release(): void {
    this.onScreen = false;
    const current = this.current;
    for (const s of [...this.loaded.keys()]) if (s !== current && !this.isUnsaved(s)) this.loaded.delete(s);
  }

  /** Forget every row from `rows` on: spans, held buffers. */
  truncate(rows: number): void {
    while (this.spans.length > 0 && this.spans[this.spans.length - 1]!.first >= rows) {
      this.loaded.delete(this.spans.length - 1);
      this.spans.pop();
    }
    const last = this.spans[this.spans.length - 1];
    if (last !== undefined && last.first + last.rows > rows) {
      const kept = rows - last.first;
      const held = this.loaded.get(this.spans.length - 1);
      if (held !== undefined) held.length = kept;
      last.rows = kept;
      // The byte end is unknown without the rows: the caller rebuilds the spans of a cut file.
    }
    this.saved = Math.min(this.saved, this.totalRows);
  }

  /** Forget everything. */
  clear(): void {
    this.spans.length = 0;
    this.loaded.clear();
    this.saved = 0;
  }
}

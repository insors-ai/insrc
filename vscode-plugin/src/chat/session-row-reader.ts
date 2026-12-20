/**
 * Story E20261211a21e8a34:S001 t3 — reading a history file in chunks.
 *
 * A vscode-free module. A history file holds one JSON row per line. The reader asks for the file in
 * fixed-size pieces and joins the pieces of a line that crosses a piece boundary, so the file is
 * never held as one string; only the line being parsed is. It reports where each row sits (the byte
 * the line starts at and its length), which is how a row is read back alone later.
 *
 * What counts as damage is the rule the store has always used:
 *  - a last line with no newline after it is incomplete (torn);
 *  - a last complete line that is not JSON is torn too, and so is everything after it;
 *  - a line in the middle that is not JSON is skipped and stays in the file.
 */
import type { TranscriptEntry } from './session-store.js';

/** Bytes asked for in one read. */
export const ROW_READ_CHUNK = 1 << 20;

/** Where a row sits in the file: the byte its line starts at and the line's length, newline not counted. */
export interface RowPosition {
  readonly byte: number;
  readonly length: number;
}

export interface RowScan {
  /** Rows delivered: complete lines that parsed, duplicates included. */
  readonly rows: number;
  /** The byte just after the last complete good line: the file's size once a torn tail is cut. */
  readonly bytes: number;
  /** An incomplete or damaged last line was left out. */
  readonly torn: boolean;
}

export interface RowScanOptions {
  /** Stop here instead of at the end of the file; a line boundary. */
  readonly toByte?: number | undefined;
  readonly chunkBytes?: number | undefined;
  /** A line in the middle that is not a row and was skipped; `lineNumber` counts from the first line read. */
  readonly onSkip?: ((at: RowPosition, lineNumber: number) => void) | undefined;
}

/**
 * Read rows through `read`, which returns up to `length` bytes at `offset` as a buffer the reader
 * may keep, fewer at the end of the data, and undefined when there is nothing to read. Reading
 * starts at `fromByte`, a line boundary.
 */
export function scanRows(
  read: (offset: number, length: number) => Uint8Array | undefined,
  fromByte: number,
  onRow: (row: TranscriptEntry, at: RowPosition) => void,
  options: RowScanOptions = {},
): RowScan {
  const chunk = Math.max(1, Math.trunc(options.chunkBytes ?? ROW_READ_CHUNK));
  const end = options.toByte ?? Number.POSITIVE_INFINITY;
  let offset = fromByte;
  let lineStart = fromByte; // where the line being read starts
  let pieces: Buffer[] = []; // the parts of that line read so far
  let pieceBytes = 0;
  let lineNumber = 0;
  let rows = 0;
  let bad: { at: RowPosition; lineNumber: number } | undefined; // the last complete line, when not JSON

  const line = (): Buffer => (pieces.length === 1 ? pieces[0]! : Buffer.concat(pieces, pieceBytes));
  const complete = (): void => {
    lineNumber++;
    const bytes = line();
    const at = { byte: lineStart, length: bytes.length };
    // A bad line is torn only when it is the last complete one; another line after it makes it a skipped middle line.
    if (bad !== undefined) { options.onSkip?.(bad.at, bad.lineNumber); bad = undefined; }
    let row: TranscriptEntry;
    try {
      row = JSON.parse(bytes.toString('utf8')) as TranscriptEntry;
    } catch {
      bad = { at, lineNumber };
      return;
    }
    // Multiplicity is kept: two identical rows are two rows, in file order.
    rows++;
    onRow(row, at);
  };

  for (;;) {
    const want = Math.min(chunk, end - offset);
    if (!(want > 0)) break;
    const bytes = read(offset, want);
    if (bytes === undefined || bytes.length === 0) break;
    const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length);
    let from = 0;
    for (;;) {
      const newline = buffer.indexOf(10, from);
      if (newline < 0) {
        if (from < buffer.length) { pieces.push(buffer.subarray(from)); pieceBytes += buffer.length - from; }
        break;
      }
      pieces.push(buffer.subarray(from, newline));
      pieceBytes += newline - from;
      complete();
      lineStart = offset + newline + 1;
      pieces = [];
      pieceBytes = 0;
      from = newline + 1;
    }
    offset += buffer.length;
  }
  const torn = bad !== undefined || pieceBytes > 0;
  return { rows, bytes: bad?.at.byte ?? lineStart, torn };
}

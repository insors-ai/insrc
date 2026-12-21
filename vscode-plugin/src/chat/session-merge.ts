/**
 * Story E20261211a21e8a34:S001 t6 — merging two copies of a session's history by their files.
 *
 * `createVerifiedStore` keeps a session in two roots. When one root lacks the session its history
 * file is copied byte for byte; when both have it, the rows the destination lacks are found by
 * reading both files in chunks and comparing a hash of each row's content, never by holding one
 * array against the other. The rule is the one `surplusRows` applies to arrays: a row is covered by
 * an equal row on the other side, one for one, so repeats keep their multiplicity and order is the
 * order of the source file.
 *
 * A vscode-free module over positioned reads.
 */
import { rowHash } from './session-checkpoint.js';
import { scanRows } from './session-row-reader.js';
import type { TranscriptEntry } from './session-store.js';

/** A history file a store can say where it is and read in chunks. */
export interface HistoryFile {
  /** The file seam it is read through; a destination copies bytes only from a file on its own seam. */
  readonly fs: unknown;
  readonly path: string;
  /** Up to `length` bytes at `offset`; fewer at the end, undefined when there is nothing. */
  read(offset: number, length: number): Uint8Array | undefined;
}

export interface HistoryScan {
  /** With rows to check against: the file holds exactly those rows, one for one, by content key. */
  readonly same?: boolean;
  /** Rows read. */
  readonly rows: number;
  /** Where the last complete row ends. */
  readonly bytes: number;
  /** Every line is a row and the file ends on a newline: its bytes are its rows. */
  readonly clean: boolean;
  /** The SHA-256 of the last row's line ('' with no rows). */
  readonly lastRowHash: string;
}

/**
 * Read a file's rows in chunks, handing each to `onRow` in file order. With `expected`, each row is
 * also compared with the row an in-memory copy holds at the same place, and the scan says whether
 * the file and the copy are the same rows: a store may hand out a copy changed since it was read.
 */
export function scanHistory(
  file: HistoryFile,
  onRow: (row: TranscriptEntry) => void = () => {},
  expected?: { readonly rows: readonly TranscriptEntry[]; readonly key: (row: TranscriptEntry) => string },
): HistoryScan {
  let skipped = 0;
  let at = 0;
  let same = expected !== undefined;
  const scan = scanRows((offset, length) => file.read(offset, length), 0, (row) => {
    if (expected !== undefined && same) {
      const held = expected.rows[at];
      if (held === undefined || expected.key(held) !== expected.key(row)) same = false;
    }
    at++;
    onRow(row);
  }, { onSkip: () => { skipped++; } });
  let lastRowHash = '';
  if (scan.last !== undefined) {
    const bytes = file.read(scan.last.byte, scan.last.length);
    if (bytes !== undefined && bytes.length === scan.last.length) lastRowHash = rowHash(bytes);
    else lastRowHash = '?';
  }
  return { rows: scan.rows, bytes: scan.bytes, clean: skipped === 0 && !scan.torn, lastRowHash, ...(expected !== undefined ? { same: same && at === expected.rows.length } : {}) };
}

/**
 * The rows of `source` that `destination` lacks, in source order, and what each file was found to
 * hold. `key` is a row's content key, the one `surplusRows` compares by.
 */
export function surplusInFile(
  destination: HistoryFile,
  source: HistoryFile,
  key: (row: TranscriptEntry) => string,
  expected?: { readonly destination: readonly TranscriptEntry[]; readonly source: readonly TranscriptEntry[] },
): { surplus: TranscriptEntry[]; destination: HistoryScan; source: HistoryScan } {
  const held = new Map<string, number>();
  const heldScan = scanHistory(destination, (row) => {
    const k = rowHash(key(row));
    held.set(k, (held.get(k) ?? 0) + 1);
  }, expected === undefined ? undefined : { rows: expected.destination, key });
  const surplus: TranscriptEntry[] = [];
  const sourceScan = scanHistory(source, (row) => {
    const k = rowHash(key(row));
    const left = held.get(k) ?? 0;
    if (left > 0) held.set(k, left - 1);
    else surplus.push(row);
  }, expected === undefined ? undefined : { rows: expected.source, key });
  return { surplus, destination: heldScan, source: sourceScan };
}

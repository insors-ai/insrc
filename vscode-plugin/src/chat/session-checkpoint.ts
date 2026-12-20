/**
 * Story E20261211a21e8a34:S001 t4 — how far a history file holds a session's rows.
 *
 * A checkpoint is { rows, bytes, lastRowHash }: the rows the file holds, the byte just after the last
 * complete row, and the SHA-256 of that row's line (no newline; '' with no rows). A save that finds
 * the file longer than its checkpoint reads only what follows it. A file whose row ending at the
 * checkpoint no longer matches the hash was rewritten by someone else, and is read afresh.
 *
 * A vscode-free module over the file seam's positioned reads; no file is held whole.
 */
import { createHash } from 'node:crypto';
import type { RowPosition } from './session-row-reader.js';

export interface Checkpoint {
  readonly rows: number;
  readonly bytes: number;
  readonly lastRowHash: string;
}

interface Files {
  readBytes(path: string, offset: number, length: number): Uint8Array | undefined;
  stat(path: string): { readonly size: number } | undefined;
}

// Rows are short: look back a few KB first, and double while the row's start is not yet in view.
const BACK_CHUNK = 4 * 1024;

/** The hash a checkpoint records for one row's line. */
export const rowHash = (line: string | Uint8Array): string => createHash('sha256').update(line).digest('hex');

/** The SHA-256 of `length` bytes of a file from `byte`, read in chunks; undefined when it cannot be read in full. */
export function hashRange(fs: Files, path: string, byte: number, length: number): string | undefined {
  const hash = createHash('sha256');
  for (let done = 0; done < length; ) {
    const bytes = fs.readBytes(path, byte + done, Math.min(1 << 20, length - done));
    if (bytes === undefined || bytes.length === 0) return undefined;
    hash.update(bytes);
    done += bytes.length;
  }
  return hash.digest('hex');
}

/** Where the line that ends just before `end` (a newline at `end - 1`) starts; undefined when `end` is not the end of a line. */
export function lastRowAt(fs: Files, path: string, end: number): RowPosition | undefined {
  if (end <= 0) return undefined;
  const newline = fs.readBytes(path, end - 1, 1);
  if (newline === undefined || newline.length !== 1 || newline[0] !== 10) return undefined;
  for (let high = end - 1, step = BACK_CHUNK; ; step *= 2) {
    if (high <= 0) return { byte: 0, length: end - 1 };
    const low = Math.max(0, high - step);
    const bytes = fs.readBytes(path, low, high - low);
    if (bytes === undefined || bytes.length !== high - low) return undefined;
    const at = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).lastIndexOf(10);
    if (at >= 0) return { byte: low + at + 1, length: end - 1 - (low + at + 1) };
    high = low;
  }
}

/** The hash of the last row of a file that ends at `end`; '' for an empty file; undefined when the file does not end on a row. */
export function lastRowHashOf(fs: Files, path: string, end: number): string | undefined {
  if (end <= 0) return '';
  const at = lastRowAt(fs, path, end);
  return at === undefined ? undefined : hashRange(fs, path, at.byte, at.length);
}

/** True when the file still begins with what the checkpoint recorded: it is long enough and the row ending at it has the recorded hash. */
export function checkpointHolds(fs: Files, path: string, checkpoint: Checkpoint): boolean {
  if (checkpoint.bytes === 0) return checkpoint.rows === 0;
  const size = fs.stat(path)?.size;
  if (size === undefined || size < checkpoint.bytes) return false;
  const at = lastRowAt(fs, path, checkpoint.bytes);
  return at !== undefined && hashRange(fs, path, at.byte, at.length) === checkpoint.lastRowHash;
}

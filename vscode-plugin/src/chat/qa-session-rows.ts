import { committedLines } from './session-row-reader.js';

/**
 * Head row counts commit a physical NDJSON prefix, including duplicate rows: the first `count` lines
 * of the file from `fromByte` are complete and JSON. An unterminated last line is never a committed
 * row, even when it parses. The file is read in chunks.
 */
export function hasQaCommittedRows(fs: { readBytes(path: string, offset: number, length: number): Uint8Array | undefined }, path: string, fromByte: number, count: number): boolean {
  return committedLines((offset, length) => fs.readBytes(path, offset, length), fromByte, count);
}

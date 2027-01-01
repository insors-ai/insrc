/**
 * Story E20261211a21e8a34:S001 t9 — a saved diff or command is held in memory as a preview.
 *
 * Only a row that is already in the history file is reduced, and only the copy in memory: the file
 * is never touched, and a preview is never written back (the writers refuse it). The whole row is
 * read from the file again when it is expanded.
 */

import type { TranscriptEntry } from './session-store.js';

/** A diff shows its first changed lines, or this many bytes, whichever comes first. */
export const PREVIEW_DIFF_LINES = 8;
export const PREVIEW_DIFF_BYTES = 128 * 1024;
/** A command shows this many characters of the command line, and of its output this many lines and characters. */
export const PREVIEW_COMMAND_CHARS = 128;
export const PREVIEW_OUTPUT_LINES = 3;
export const PREVIEW_OUTPUT_CHARS = 384;

export const isPreview = (row: TranscriptEntry): boolean => (row as { preview?: unknown }).preview === true;

/** The first `max` characters, never ending inside a surrogate pair. */
function head(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.charCodeAt(max - 1) >= 0xd800 && text.charCodeAt(max - 1) <= 0xdbff ? max - 1 : max;
  return text.slice(0, cut);
}

/** The first `max` bytes (UTF-8) of `text`, never ending inside a character. */
function byteHead(text: string, max: number): string {
  const bytes = Buffer.from(text, 'utf8');
  if (bytes.length <= max) return text;
  let end = max;
  while (end > 0 && (bytes[end]! & 0xc0) === 0x80) end--;
  return bytes.toString('utf8', 0, end);
}

/** The lines of a diff up to and including its 8th changed line, within 128 KB in all. */
function diffHead(lines: readonly string[]): readonly string[] {
  const out: string[] = [];
  let changed = 0;
  let bytes = 0;
  for (const line of lines) {
    if (typeof line !== 'string') break;
    const size = Buffer.byteLength(line, 'utf8') + 1;
    if (bytes + size > PREVIEW_DIFF_BYTES) {
      // a line that alone passes the limit is cut, so a preview is never empty of what changed
      if (out.length === 0 || (line.startsWith('+') || line.startsWith('-'))) {
        const room = PREVIEW_DIFF_BYTES - bytes;
        if (room > 1) out.push(byteHead(line, room - 1));
      }
      break;
    }
    out.push(line);
    bytes += size;
    if ((line.startsWith('+') || line.startsWith('-')) && ++changed >= PREVIEW_DIFF_LINES) break;
  }
  return out;
}

/**
 * The preview of a saved row: the row itself when it is not a diff or a command, or is already as
 * short as its preview.
 */
export function previewOf(row: TranscriptEntry): TranscriptEntry {
  if (row === null || typeof row !== 'object' || isPreview(row)) return row;
  if (row.role === 'diff' && Array.isArray(row.lines)) {
    const lines = diffHead(row.lines);
    if (lines.length === row.lines.length && lines.every((l, i) => l === row.lines[i])) return row;
    return { ...row, lines, preview: true } as TranscriptEntry; // `preview` is not a saved field, so the row type does not list it
  }
  if (row.role === 'tool-result' && typeof row.output === 'string') {
    const command = typeof row.command === 'string' ? head(row.command, PREVIEW_COMMAND_CHARS) : row.command;
    let output = row.output.split('\n').slice(0, PREVIEW_OUTPUT_LINES).join('\n');
    output = head(output, PREVIEW_OUTPUT_CHARS);
    if (output === row.output && command === row.command) return row;
    return { ...row, ...(command === undefined ? {} : { command }), output, preview: true } as TranscriptEntry;
  }
  return row;
}

/** A writer is given a preview: the file would lose what the row held. */
export function assertSavable(row: TranscriptEntry): void {
  if (row !== null && typeof row === 'object' && isPreview(row)) throw new Error('a preview row cannot be written to the history file');
}

/** Head row counts commit a physical NDJSON prefix, including duplicate rows. */
export function hasQaCommittedRows(text: string | undefined, count: number): boolean {
  if (!Number.isSafeInteger(count) || count < 0) return false;
  const lines = (text ?? '').split('\n');
  // An unterminated last line is never a committed row, even when it parses.
  if (lines.length - 1 < count) return false;
  for (let i = 0; i < count; i++) {
    try { JSON.parse(lines[i]!); } catch { return false; }
  }
  return true;
}

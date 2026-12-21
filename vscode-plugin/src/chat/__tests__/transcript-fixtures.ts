/**
 * Story E20261211a21e8a34:S001 — repeatable histories, and the answers about a history worked out
 * by scanning the whole array: the reference the session index and the log are checked against.
 * Nothing here uses session-index.
 */
import type { TranscriptEntry } from '../session-store.js';

export const diffRow = (extra: { sid?: string; replaces?: string; withdrawn?: true; added: number }): TranscriptEntry =>
  ({ role: 'diff', path: 'a.ts', oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, removed: 0, lines: [], at: 't', ...extra });

/** A repeatable history that mixes every kind of row the index looks at. */
export function history(seed: number, length: number): TranscriptEntry[] {
  let state = seed;
  const next = (n: number): number => (state = (state * 48271) % 2147483647) % n;
  const rows: TranscriptEntry[] = [];
  const sids: string[] = [];
  let attachments = 0;
  for (let i = 0; i < length; i++) {
    const kind = next(10);
    if (kind === 0) rows.push({ role: 'user', text: `u${i}`, at: 't' });
    else if (kind === 1) rows.push({ role: 'user', text: `u${i}`, at: 't', attachments: [{ id: `f${seed}-${attachments++}`, name: 'f', path: `/files/${seed}-${i}`, size: 1, kind: 'file' }] });
    else if (kind <= 3) rows.push({ role: 'assistant', text: `a${i}`, at: 't' });
    else if (kind <= 5) rows.push({ role: 'assistant', text: `a${i}`, at: 't', turnId: `turn${next(4)}` });
    else if (kind === 6) rows.push({ role: 'assistant', text: `n${i}`, at: 't', info: true });
    else if (kind === 7) { sids.push(`s${seed}-${i}`); rows.push(diffRow({ sid: `s${seed}-${i}`, added: i })); }
    else if (kind === 8 && sids.length > 0) rows.push(diffRow({ replaces: sids[next(sids.length)]!, added: i, ...(next(4) === 0 ? { withdrawn: true as const } : {}) }));
    else rows.push({ role: 'tool-result', output: `o${i}`, at: 't' });
  }
  return rows;
}

export interface ScannedPin { readonly text: string; readonly at: string; readonly turnId?: string; readonly lastRowIndex: number }

/** The pinned reply, found by walking the array. */
export function scanPin(transcript: readonly TranscriptEntry[]): ScannedPin | null {
  let last = -1;
  for (let i = transcript.length - 1; i >= 0; i--) {
    const row = transcript[i]!;
    if (row.role === 'assistant' && row.info !== true) { last = i; break; }
  }
  if (last < 0) return null;
  const lastRow = transcript[last]!;
  if (lastRow.role !== 'assistant') return null;
  if (lastRow.turnId === undefined) {
    let first = last;
    while (first > 0) {
      const prev = transcript[first - 1]!;
      if (prev.role !== 'assistant' || prev.info === true || prev.turnId !== undefined) break;
      first--;
    }
    const parts: string[] = [];
    for (let i = first; i <= last; i++) {
      const row = transcript[i]!;
      if (row.role === 'assistant' && row.info !== true) parts.push(row.text);
    }
    return { text: parts.join(''), at: lastRow.at, lastRowIndex: last };
  }
  const turnId = lastRow.turnId;
  const parts: string[] = [];
  for (let i = 0; i <= last; i++) {
    const row = transcript[i]!;
    if (row.role === 'assistant' && row.info !== true && row.turnId === turnId) parts.push(row.text);
  }
  return { text: parts.join(''), at: lastRow.at, turnId, lastRowIndex: last };
}

const PAGE = 100;

/** The page that ends just before `before`, by walking the array. */
export function scanPage(transcript: readonly TranscriptEntry[], before: number): { firstIndex: number; rows: TranscriptEntry[] } {
  const end = Math.min(Math.max(0, Math.trunc(before)), transcript.length);
  const plain = Math.max(0, end - PAGE);
  let firstIndex = plain;
  if (plain > 0) {
    for (let i = plain; i >= Math.max(0, plain - PAGE); i--) {
      if (transcript[i]?.role === 'user') { firstIndex = i; break; }
    }
  }
  const rows = transcript.slice(firstIndex, end).map((row): TranscriptEntry => {
    if (row.role !== 'diff' || row.sid === undefined || row.replaces !== undefined) return row;
    let newer: TranscriptEntry | undefined;
    for (const r of transcript) if (r.role === 'diff' && r.replaces === row.sid) newer = r;
    if (newer?.role !== 'diff') return row;
    const { replaces: _replaces, ...content } = newer;
    return { ...content, sid: row.sid };
  });
  return { firstIndex, rows };
}

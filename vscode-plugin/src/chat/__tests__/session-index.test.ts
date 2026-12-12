/**
 * Story E20261211a21e8a34:S001 t1 — the session index.
 *
 *   npx tsx --test src/chat/__tests__/session-index.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latestAssistantPin } from '../chat-panel.js';
import { logOver, sentAttachment, type TranscriptLog } from '../session-index.js';
import { latestDiffVersions } from '../transcript-window.js';
import type { TranscriptEntry } from '../session-store.js';

const diff = (extra: { sid?: string; replaces?: string; withdrawn?: true; added: number }): TranscriptEntry =>
  ({ role: 'diff', path: 'a.ts', oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, removed: 0, lines: [], at: 't', ...extra });

/** A repeatable history that mixes every kind of row the index looks at. */
function history(seed: number, length: number): TranscriptEntry[] {
  let state = seed;
  const next = (n: number): number => (state = (state * 48271) % 2147483647) % n;
  const rows: TranscriptEntry[] = [];
  const sids: string[] = [];
  let attachments = 0;
  for (let i = 0; i < length; i++) {
    const kind = next(10);
    if (kind === 0) rows.push({ role: 'user', text: `u${i}`, at: 't' });
    else if (kind === 1) rows.push({ role: 'user', text: `u${i}`, at: 't', attachments: [{ id: `f${seed}-${attachments++}`, name: 'f', path: '/f', size: 1, kind: 'file' }] });
    else if (kind <= 3) rows.push({ role: 'assistant', text: `a${i}`, at: 't' });
    else if (kind <= 5) rows.push({ role: 'assistant', text: `a${i}`, at: 't', turnId: `turn${next(4)}` });
    else if (kind === 6) rows.push({ role: 'assistant', text: `n${i}`, at: 't', info: true });
    else if (kind === 7) { sids.push(`s${seed}-${i}`); rows.push(diff({ sid: `s${seed}-${i}`, added: i })); }
    else if (kind === 8 && sids.length > 0) rows.push(diff({ replaces: sids[next(sids.length)]!, added: i, ...(next(4) === 0 ? { withdrawn: true as const } : {}) }));
    else rows.push({ role: 'tool-result', output: `o${i}`, at: 't' });
  }
  return rows;
}

/** Every answer of the index against the same answer from a scan of the array. */
function assertMatchesScan(log: TranscriptLog, rows: readonly TranscriptEntry[]): void {
  assert.equal(log.totalRows, rows.length);
  assert.equal(log.index.userRows, rows.filter((r) => r.role === 'user').length);
  assert.equal(log.index.hasQa, rows.some((r) => r.role === 'qa'));

  const pin = latestAssistantPin(rows);
  const pinned = log.index.pinnedRows;
  assert.equal(pinned.at(-1), pin?.lastRowIndex);
  assert.equal(pinned.map((i) => (log.row(i) as { text: string }).text).join(''), pin?.text ?? '');

  for (const row of rows) {
    if (row.role === 'user') for (const a of row.attachments ?? []) assert.equal(sentAttachment(log, a.id), a);
    if (row.role !== 'diff' || row.sid === undefined) continue;
    let last: number | undefined;
    rows.forEach((r, i) => { if (r.role === 'diff' && r.replaces === row.sid) last = i; });
    assert.equal(log.index.latestDiff(row.sid), last);
    const latest = (last === undefined ? row : rows[last]) as { added: number; withdrawn?: true };
    assert.equal(log.index.diffWithdrawn(row.sid), latest.withdrawn === true);
    const at = rows.indexOf(row);
    const [shown] = latestDiffVersions(log, at, at + 1);
    assert.equal((shown as { added: number }).added, latest.added);
    assert.equal((shown as { sid?: string }).sid, row.sid);
  }
  assert.equal(sentAttachment(log, 'no-such-id'), undefined);
}

test('index answers equal a scan of the array', () => {
  assertMatchesScan(logOver([]), []);
  const qa = [{ role: 'qa', at: 't' } as unknown as TranscriptEntry];
  assertMatchesScan(logOver(qa), qa);
  for (let seed = 1; seed <= 40; seed++) {
    const all = history(seed, 120);
    assertMatchesScan(logOver(all), all);
    // Kept up to date as rows arrive, and after the tail is cut and replaced.
    const live: TranscriptEntry[] = [];
    const log = logOver(live);
    for (const row of all) {
      live.push(row);
      assert.equal(log.index.pinnedRows.at(-1), latestAssistantPin(live)?.lastRowIndex);
    }
    assertMatchesScan(log, live);
    live.length = 30;
    assertMatchesScan(log, live);
    live.splice(20, 10, ...history(seed + 100, 25));
    assertMatchesScan(log, live);
  }
});

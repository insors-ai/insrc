/**
 * Story E20261211a21e8a34:S001 t1 — the session index.
 *
 *   npx tsx --test src/chat/__tests__/session-index.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { logOver, sentAttachment, type TranscriptLog } from '../session-index.js';
import { latestDiffVersions } from '../transcript-window.js';
import type { TranscriptEntry } from '../session-store.js';
import { history, scanPin } from './transcript-fixtures.js';

/** Every answer of the index against the same answer from a scan of the array. */
function assertMatchesScan(log: TranscriptLog, rows: readonly TranscriptEntry[]): void {
  assert.equal(log.totalRows, rows.length);
  assert.equal(log.index.userRows, rows.filter((r) => r.role === 'user').length);
  assert.equal(log.index.hasQa, rows.some((r) => r.role === 'qa'));

  const pin = scanPin(rows);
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
      assert.equal(log.index.pinnedRows.at(-1), scanPin(live)?.lastRowIndex);
    }
    assertMatchesScan(log, live);
    live.length = 30;
    assertMatchesScan(log, live);
    live.splice(20, 10, ...history(seed + 100, 25));
    assertMatchesScan(log, live);
  }
});

test('a line that is not a row object indexes as nothing and the rows around it index as before', () => {
  const sent = { id: 'a1' };
  const bad = [
    null, 7, 'text',
    { role: 'user', text: 'x', attachments: 'no' },
    { role: 'user', text: 'x', attachments: { id: 'a0' } },
    { role: 'user', text: 'y', attachments: [null, { id: 4 }, sent] },
  ] as unknown as TranscriptEntry[];
  const log = logOver(bad);
  assert.equal(log.index.userRows, 3);
  assert.equal(log.index.hasAttachments, true);
  assert.equal(log.index.attachmentRow('a0'), undefined);
  assert.equal(log.index.attachmentRow('a1'), 5);
  assert.equal(sentAttachment(log, 'a1'), sent);

  // An entry with a string id and another field of the wrong type is badly formed too: it claims no id.
  const good = { id: 'a2', name: 'n', kind: 'file', size: 1, path: '/p' };
  const badly = [{ ...good, name: 42 }, { ...good, kind: 'video' }, { ...good, size: '1' }, { ...good, path: 1 }];
  const later = logOver([
    { role: 'user', text: 'x', attachments: badly },
    { role: 'user', text: 'y', attachments: [{ id: 'a3', name: 7 }, good, { id: 'a3', name: 'kept' }] },
  ] as unknown as TranscriptEntry[]);
  assert.equal(later.index.attachmentRow('a2'), 1);
  assert.equal(sentAttachment(later, 'a2'), good);
  assert.deepEqual(sentAttachment(later, 'a3'), { id: 'a3', name: 'kept' }, 'the badly formed entry of the same row is passed over');
  assert.equal(logOver([{ role: 'user', text: 'x', attachments: badly }] as unknown as TranscriptEntry[]).index.hasAttachments, false);

  // A line that is no row ends the response before it, as a row of another role does.
  const reply = (text: string): TranscriptEntry => ({ role: 'assistant', text } as unknown as TranscriptEntry);
  const split = [reply('before'), null as unknown as TranscriptEntry, reply('after')];
  assert.deepEqual([...logOver(split).index.pinnedRows], [2]);
});

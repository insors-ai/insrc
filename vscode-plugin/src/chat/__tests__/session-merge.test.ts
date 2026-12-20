/**
 * Story E20261211a21e8a34:S001 t6 — merging the project and fallback stores by their history files.
 *
 *   npx tsx --test --test-force-exit src/chat/__tests__/session-merge.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileChatSessionStore, nodeSessionFilesFs, ROWS_SUFFIX, type SessionFilesFs } from '../session-file-store.js';
import { scanHistory, surplusInFile, type HistoryFile } from '../session-merge.js';
import { createVerifiedStore, stableContentKey, surplusRows, unionRows, type ChatSession, type TranscriptEntry } from '../session-store.js';
import { sessionFileName } from '../session-output.js';

const say = (text: string, at = '2026-12-01T00:00:00.000Z'): TranscriptEntry => ({ role: 'user', text, at });
const fileOf = (path: string): HistoryFile => ({ fs: nodeSessionFilesFs, path, read: (offset, length) => nodeSessionFilesFs.readBytes(path, offset, length) });
const lines = (rows: readonly TranscriptEntry[]): string => rows.map((r) => `${JSON.stringify(r)}\n`).join('');

/** A small seeded generator, so a failure repeats. */
function random(seed: number): () => number {
  let x = seed >>> 0;
  return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 2 ** 32; };
}

function withDir<T>(body: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-merge-'));
  try { return body(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('the rows one history file lacks equal the rows an array merge finds, with repeats and key order', () => {
  withDir((dir) => {
    const next = random(7);
    for (let round = 0; round < 40; round++) {
      const pool = Array.from({ length: 12 }, (_, i) => say(`row ${i}`, `2026-12-01T00:00:${String(i).padStart(2, '0')}.000Z`));
      const pick = (n: number): TranscriptEntry[] => Array.from({ length: n }, () => pool[Math.floor(next() * pool.length)]!);
      const destRows = pick(Math.floor(next() * 25));
      // The source holds the same content with its keys in another order.
      const srcRows = pick(Math.floor(next() * 25)).map((r) => ({ at: r.at, text: (r as { text: string }).text, role: r.role }) as TranscriptEntry);
      const dest = join(dir, `dest-${round}.rows`), src = join(dir, `src-${round}.rows`);
      writeFileSync(dest, lines(destRows));
      writeFileSync(src, lines(srcRows));
      const found = surplusInFile(fileOf(dest), fileOf(src), stableContentKey);
      assert.deepEqual(found.surplus, surplusRows(srcRows, destRows), `round ${round}`);
      assert.equal(found.destination.rows, destRows.length);
      assert.equal(found.source.rows, srcRows.length);
      assert.ok(found.destination.clean && found.source.clean);
    }
  });
});

test('a file with a damaged or torn line is not clean', () => {
  withDir((dir) => {
    const path = join(dir, 'x.rows');
    writeFileSync(path, lines([say('a')]) + 'not json\n' + lines([say('b')]));
    assert.equal(scanHistory(fileOf(path)).clean, false);
    writeFileSync(path, lines([say('a')]) + '{"role":"user","te');
    assert.equal(scanHistory(fileOf(path)).clean, false);
    writeFileSync(path, lines([say('a'), say('b')]));
    const scan = scanHistory(fileOf(path));
    assert.deepEqual([scan.rows, scan.clean], [2, true]);
  });
});

interface Fixture {
  readonly local: ReturnType<typeof createFileChatSessionStore>;
  readonly fallback: ReturnType<typeof createFileChatSessionStore>;
  readonly verified: ReturnType<typeof createVerifiedStore>;
  readonly localRows: string;
  readonly fallbackRows: string;
  readonly localCalls: { op: string; path: string }[];
  readonly id: string;
}

function fixture(dir: string): Fixture {
  const localCalls: { op: string; path: string }[] = [];
  const recording: SessionFilesFs = {
    ...nodeSessionFilesFs,
    writeText: (path, data) => { localCalls.push({ op: 'writeText', path }); nodeSessionFilesFs.writeText(path, data); },
    appendText: (path, data) => { localCalls.push({ op: 'appendText', path }); nodeSessionFilesFs.appendText(path, data); },
    copyRange: (source, to, from, end) => { localCalls.push({ op: 'copyRange', path: source }); return nodeSessionFilesFs.copyRange(source, to, from, end); },
  };
  // Both stores share one file seam, as the extension's do; only the local one's writes are recorded.
  const fallbackRoot = join(dir, 'fallback'), localRoot = join(dir, 'local');
  const fallback = createFileChatSessionStore({ root: fallbackRoot, fs: recording });
  const local = createFileChatSessionStore({ root: localRoot, fs: recording });
  const verified = createVerifiedStore({ local, fallback, isLocalSafe: () => true });
  const id = 'merge-session';
  const stem = sessionFileName(id);
  return { local, fallback, verified, localRows: join(localRoot, stem + ROWS_SUFFIX), fallbackRows: join(fallbackRoot, stem + ROWS_SUFFIX), localCalls, id };
}

function put(store: ReturnType<typeof createFileChatSessionStore>, id: string, rows: readonly TranscriptEntry[]): ChatSession {
  const s = store.draft('claude');
  (s as { id: string }).id = id;
  for (const row of rows) s.transcript.push(row);
  store.save(s);
  return s;
}

const rowsOf = (path: string): TranscriptEntry[] => readFileSync(path, 'utf8').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as TranscriptEntry);

test('merging the project and fallback stores gives the same rows as today\'s array merge', () => {
  withDir((root) => {
    const a = say('a'), b = say('b'), c = say('c'), d = say('d');
    const scenarios: { name: string; local: TranscriptEntry[] | undefined; fallback: TranscriptEntry[] }[] = [
      { name: 'the project side lacks the session', local: undefined, fallback: [a, b, b, c] },
      { name: 'the project side is behind the fallback', local: [a, b], fallback: [a, b, c, c] },
      { name: 'the two sides diverged, with repeats', local: [a, a, b], fallback: [a, b, b, c, d, d] },
      { name: 'the fallback holds the same rows', local: [a, b, c], fallback: [a, b, c] },
      { name: 'the fallback holds fewer repeats than the project side', local: [a, a, a, b], fallback: [a, b] },
      { name: 'only the project side has rows', local: [d, c], fallback: [] },
    ];
    let n = 0;
    for (const scenario of scenarios) {
      const dir = join(root, `case-${n++}`);
      const f = fixture(dir);
      const fallbackSession = put(f.fallback, f.id, scenario.fallback);
      if (scenario.local !== undefined) put(f.local, f.id, scenario.local);
      void fallbackSession;
      const expected = scenario.local === undefined ? [...scenario.fallback] : unionRows(scenario.local, scenario.fallback);
      f.localCalls.length = 0;
      const extra = say(`after the merge ${n}`);
      f.verified.append(f.id, extra);
      assert.deepEqual(rowsOf(f.localRows), [...expected, extra], scenario.name);
      assert.deepEqual(f.local.get(f.id)!.transcript, [...expected, extra], `${scenario.name}: read back`);
      if (scenario.local === undefined) {
        // The fallback's history file was copied byte for byte, rows not written again.
        assert.ok(f.localCalls.some((c) => c.op === 'copyRange' && c.path === f.fallbackRows), `${scenario.name}: copied by bytes`);
        assert.ok(readFileSync(f.localRows, 'utf8').startsWith(readFileSync(f.fallbackRows, 'utf8')), `${scenario.name}: the same bytes`);
      } else if (scenario.local.length > 0 && expected.length > scenario.local.length) {
        // Only the rows the project side lacked were added to its file.
        assert.ok(!f.localCalls.some((c) => c.op === 'writeText' && c.path === f.localRows), `${scenario.name}: the file was not rewritten`);
        assert.ok(readFileSync(f.localRows, 'utf8').startsWith(lines(scenario.local)), `${scenario.name}: its own rows stay as they were`);
      }
    }
  });
});

test('an interrupted replay cut leaves the committed rows to be merged, not the replacement that never committed', () => {
  withDir((dir) => {
    let failHead = false;
    const fsSeam: SessionFilesFs = { ...nodeSessionFilesFs, rename: (from, to) => { if (failHead && to.endsWith('.json')) throw new Error('stopped before the head committed'); nodeSessionFilesFs.rename(from, to); } };
    const fallback = createFileChatSessionStore({ root: join(dir, 'fallback'), fs: fsSeam });
    const local = createFileChatSessionStore({ root: join(dir, 'local'), fs: fsSeam });
    const verified = createVerifiedStore({ local, fallback, isLocalSafe: () => true });
    const id = 'interrupted';
    const a = say('a'), old = say('old row'), replacement = say('new row');
    // The fallback holds [a, old], committed. A replay cut then replaces `old` and stops before its head commits.
    const s = put(fallback, id, [a, old]);
    s.transcript.length = 1;
    s.transcript.push(replacement);
    failHead = true;
    assert.throws(() => fallback.save(s, { replaceFrom: 1 }), /stopped before the head committed/);
    failHead = false;
    // Equal length: the replacement file and the committed rows differ only in content.
    const extra = say('after');
    verified.append(id, extra);
    const rows = rowsOf(join(dir, 'local', sessionFileName(id) + ROWS_SUFFIX));
    assert.deepEqual(rows, [a, old, extra], 'the committed rows were seeded, not the uncommitted replacement');
  });
});

test('a long divergent history merges to the same rows as the array merge', () => {
  withDir((dir) => {
    const f = fixture(dir);
    const shared = Array.from({ length: 50 }, (_, i) => say(`shared ${i}`));
    // More rows than a call can take as arguments.
    const only = Array.from({ length: 150_000 }, (_, i) => say(`fallback ${i}`));
    put(f.local, f.id, shared);
    put(f.fallback, f.id, [...shared.slice(0, 20), ...only, ...shared.slice(20)]);
    const expected = unionRows(shared, [...shared.slice(0, 20), ...only, ...shared.slice(20)]);
    const extra = say('after');
    f.verified.append(f.id, extra);
    const rows = f.local.get(f.id)!.transcript;
    assert.equal(rows.length, expected.length + 1);
    assert.deepEqual(rows.slice(0, 60), expected.slice(0, 60));
    assert.deepEqual(rows.slice(-2), [expected[expected.length - 1], extra]);
    assert.deepEqual(rows.slice(0, -1), expected);
  });
});

test('a cross-writer retry of a row is merged once and a repeated row keeps its multiplicity, in real files', () => {
  withDir((dir) => {
    const f = fixture(dir);
    const r = say('same row'), tail = say('tail');
    put(f.local, f.id, [r, tail]);
    put(f.fallback, f.id, [r, r, tail]);
    f.verified.append(f.id, say('later'));
    assert.deepEqual(f.local.get(f.id)!.transcript, [...unionRows([r, tail], [r, r, tail]), say('later')]);
    assert.equal(f.local.get(f.id)!.transcript.filter((x) => x.role === 'user' && x.text === 'same row').length, 2);
    // Both writers wrote the same row (a retry): it is one row afterwards, not two.
    const g = fixture(join(dir, 'retry'));
    const retried = say('written by both writers');
    put(g.local, g.id, [retried]);
    put(g.fallback, g.id, [retried]);
    g.verified.append(g.id, say('then'));
    assert.deepEqual(g.local.get(g.id)!.transcript, [retried, say('then')]);
  });
});

test('a copy a store handed out and changed since it was read is merged as the copy, as the array merge does', () => {
  withDir((dir) => {
    for (const side of ['source', 'destination'] as const) {
      const f = fixture(join(dir, side));
      const a = say('a'), b = say('b'), c = say('c');
      put(f.local, f.id, [a]);
      put(f.fallback, f.id, [b]);
      // The store's cached copy no longer matches its file.
      if (side === 'source') f.fallback.get(f.id)!.transcript[0] = c;
      else f.local.get(f.id)!.transcript[0] = c;
      const expected = side === 'source' ? unionRows([a], [c]) : unionRows([c], [b]);
      f.verified.append(f.id, say('after'));
      assert.deepEqual(f.local.get(f.id)!.transcript.slice(0, expected.length), expected, side);
    }
  });
});

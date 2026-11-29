import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ScratchpadRow, ScratchpadSnapshot, ScratchpadIndexMeta } from '../store.js';

const home = mkdtempSync(join(tmpdir(), 'scratch-query-home-')); process.env['HOME'] = home;
const { closeGraphStore, setGraphStorePath } = await import('../../db/graph/store.js');
const { initializeScratchpadIndex, publishScratchpadRows, openScratchpadSnapshot } = await import('../store.js');
const { projectScratchpad } = await import('../projection.js');
const { queryScratchpads, ScratchpadQueryError } = await import('../query.js');
const { HOME_SCRATCHPAD_SCOPE } = await import('../../shared/scratchpad-identity.js');
let dir: string;
test.beforeEach(async () => { await closeGraphStore(); dir = mkdtempSync(join(home, 'case-')); setGraphStorePath(join(dir, 'graph.lmdb')); });
test.afterEach(async () => { await closeGraphStore(); rmSync(dir, { recursive: true, force: true }); });
test.after(() => rmSync(home, { recursive: true, force: true }));
function row(id: string, content: string, mtime = 1): ScratchpadRow {
  return { ...projectScratchpad({ ref: { repo: HOME_SCRATCHPAD_SCOPE, stableId: id }, filePath: join(dir, id), content, bytes: Buffer.from(content), sourceDigest: 'a'.repeat(64), stat: { isFile: true, size: Buffer.byteLength(content), mtimeMs: mtime, ino: 1, identity: { dev: '1', ino: '1', mtimeNs: '1', ctimeNs: '1' } } }), status: 'ready' };
}
async function seed(rows: readonly ScratchpadRow[], authoritative = true): Promise<ScratchpadIndexMeta> {
  const initial = await initializeScratchpadIndex();
  return publishScratchpadRows({ indexEpoch: initial.indexEpoch, changes: rows.map(row => ({ stableId: row.ref.stableId, row })), authoritative, reconciledAt: 100 });
}
const panel = (search = '') => ({ protocolVersion: 1, requestId: 'query', surface: 'panel', limit: 20, search });
const errorCode = (code: string) => (error: unknown) => error instanceof ScratchpadQueryError && error.code === code;

test('whole cached corpus matches before cap and ranks all-title matches then recency and ASCII stable ids', async () => {
  const rows = Array.from({ length: 80 }, (_, i) => row(`note-${String(i).padStart(2, '0')}.md`, '# Other\n\nalpha beta', 1000 - i));
  rows.push(row('late-title-b.md', '# Alpha Beta', 1), row('late-title-a.md', '# Alpha Beta', 1));
  await seed(rows);
  const result = await queryScratchpads(panel('ALPHA beta'));
  assert.equal(result.totalMatches, 82); assert.equal(result.totalNotes, 82); assert.equal(result.entries.length, 20);
  assert.deepEqual(result.entries.slice(0, 4).map(card => card.ref.stableId), ['late-title-a.md', 'late-title-b.md', 'note-00.md', 'note-01.md']);
  const recent = await queryScratchpads({ protocolVersion: 1, requestId: 'menu', surface: 'menu', limit: 10 });
  assert.equal(recent.entries.length, 10); assert.equal(recent.totalMatches, 82); assert.equal(recent.entries[0]!.ref.stableId, 'note-00.md');
  assert.equal((await queryScratchpads(panel('   '))).entries[0]!.ref.stableId, 'note-00.md');
  const last = await queryScratchpads(panel('unique-after-cap')); assert.equal(last.totalMatches, 0);
  const snapshot = await openScratchpadSnapshot(); const epoch = snapshot.meta.indexEpoch; snapshot.close();
  await publishScratchpadRows({ indexEpoch: epoch, changes: [{ stableId: 'z-rare.md', row: row('z-rare.md', '# Old\n\nunique-after-cap', 0) }] });
  const rare = await queryScratchpads(panel('unique-after-cap')); assert.equal(rare.totalMatches, 1); assert.equal(rare.entries[0]!.ref.stableId, 'z-rare.md');
});

test('query uses NFKC Unicode lowercase and literal all-term matching across title body without regex or substring loss', async () => {
  await seed([row('literal.md', '# ＣＡＦＥ́ Ω\n\nfoo.bar [x] .* bodyterm'), row('different.md', '# Cafe\n\nfooXbar other')]);
  for (const query of ['café ω', 'ＣＡＦＥ́ bodyterm', 'foo.bar', '[x]', '.*']) {
    const result = await queryScratchpads(panel(query)); assert.equal(result.totalMatches, 1, query); assert.equal(result.entries[0]!.ref.stableId, 'literal.md');
  }
  assert.equal((await queryScratchpads(panel('café absent'))).totalMatches, 0);
  let opened = false;
  for (const input of [panel('a '.repeat(17)), panel('🙂'.repeat(129)), { ...panel(), scope: 'workspace' }, { protocolVersion: 1, requestId: 'x', surface: 'menu', limit: 10, search: 'x' }]) {
    await assert.rejects(queryScratchpads(input, { open: async () => { opened = true; return openScratchpadSnapshot(); } }), errorCode('InvalidParams'));
  }
  assert.equal(opened, false, 'Invalid input must be rejected before acquiring any reader');
});

test('full one MiB tails and omitted title preview suffixes match with explicit indexing degraded and ready counts', async () => {
  const heading = '# ' + 't'.repeat(150) + ' hidden-title-suffix\n\n', tail = ' UNIQUE_TAIL';
  const content = heading + 'a'.repeat(1048576 - Buffer.byteLength(heading + tail)) + tail;
  const full = row('full.md', content), unavailable: ScratchpadRow = { schemaVersion: 1, ref: { repo: HOME_SCRATCHPAD_SCOPE, stableId: 'bad.md' }, status: 'invalid-utf8' };
  let meta = await seed([full], false);
  let result = await queryScratchpads(panel('unique_tail'));
  assert.equal(result.status, 'indexing'); assert.equal(result.complete, false); assert.equal(result.totalMatches, 1);
  assert.equal(result.entries[0]!.previewTruncated, true); assert.equal(Buffer.byteLength(result.entries[0]!.previewText), 16384);
  assert.ok(!result.entries[0]!.previewText.includes('UNIQUE_TAIL'));
  meta = await publishScratchpadRows({ indexEpoch: meta.indexEpoch, changes: [{ stableId: 'bad.md', row: unavailable }], authoritative: true });
  result = await queryScratchpads(panel('hidden-title-suffix')); assert.equal(result.status, 'degraded'); assert.equal(result.complete, false);
  assert.equal(result.totalNotes, 2); assert.equal(result.totalMatches, 1); assert.equal(result.unavailableCount, 1); assert.deepEqual(result.issueCounts, { 'invalid-utf8': 1 });
  assert.equal(result.entries[0]!.titleTruncated, true); assert.equal(Array.from(result.entries[0]!.titleDisplay).length, 128); assert.ok(!result.entries[0]!.titleDisplay.includes('hidden-title-suffix'));
  await publishScratchpadRows({ indexEpoch: meta.indexEpoch, changes: [{ stableId: 'bad.md', row: null }] });
  result = await queryScratchpads(panel('unique_tail')); assert.equal(result.status, 'ready'); assert.equal(result.complete, true); assert.equal(result.totalNotes, 1);
});

test('scan pins rows metadata and counts to one generation while a writer publishes replacements', async () => {
  const original = await seed(Array.from({ length: 40 }, (_, i) => row(`saved-${i}.md`, '# Original\n\nold corpus')));
  let publication: Promise<unknown> | undefined, closed = 0, iteratorClosed = false;
  const result = await queryScratchpads(panel('old corpus'), { open: async () => {
    const snapshot = await openScratchpadSnapshot();
    return { meta: snapshot.meta, close: () => { closed++; snapshot.close(); }, *rows() {
      try {
        let i = 0;
        for (const rowValue of snapshot.rows()) {
          if (i++ === 0) publication = publishScratchpadRows({ indexEpoch: original.indexEpoch, changes: [{ stableId: 'saved-0.md', row: row('saved-0.md', '# Replacement\n\nnew corpus') }] });
          yield rowValue;
        }
      } finally { iteratorClosed = true; }
    } };
  } });
  await publication; assert.equal(result.generation, original.generation); assert.equal(result.totalMatches, 40); assert.equal(result.entries.length, 20); assert.equal(closed, 1); assert.equal(iteratorClosed, true);
  const newer = await queryScratchpads(panel('old corpus')); assert.equal(newer.totalMatches, 39); assert.equal(newer.generation, original.generation + 1);
});

test('cancellation and iterator failures close readers and never silently return an incomplete successful scan', async () => {
  const meta = await seed([row('saved.md', '# Saved')]); let closed = 0, iteratorClosed = false;
  const controller = new AbortController();
  const open = async (): Promise<ScratchpadSnapshot> => ({ meta, close: () => { closed++; }, *rows() { try { controller.abort(); yield row('saved.md', '# Saved'); } finally { iteratorClosed = true; } } });
  await assert.rejects(queryScratchpads(panel(), { signal: controller.signal, open }), errorCode('QueryCancelled'));
  assert.equal(closed, 1); assert.equal(iteratorClosed, true);
  closed = 0;
  await assert.rejects(queryScratchpads(panel(), { open: async () => ({ meta, close: () => { closed++; }, *rows() { throw new Error('cache unavailable'); } }) }), errorCode('IndexUnavailable')); assert.equal(closed, 1);
  closed = 0;
  await assert.rejects(queryScratchpads(panel(), { open: async () => ({ meta, close: () => { closed++; }, *rows() {} }) }), errorCode('IndexUnavailable')); assert.equal(closed, 1);
  let opened = false;
  await assert.rejects(queryScratchpads(panel(), { signal: controller.signal, open: async () => { opened = true; return open(); } }), errorCode('QueryCancelled')); assert.equal(opened, false);
});

test('asynchronous cancellation is observed between bounded scan batches with the pinned iterator released', async () => {
  const meta = await seed([]), controller = new AbortController(); let visited = 0, closed = 0, iteratorClosed = false;
  const values = Array.from({ length: 100 }, (_, i) => row(`row-${i}.md`, '# Cached\n\nbody'));
  await assert.rejects(queryScratchpads(panel(), { signal: controller.signal, open: async () => ({
    meta: { ...meta, totalNotes: values.length }, close: () => { closed++; }, *rows() {
      try {
        setImmediate(() => controller.abort());
        for (const value of values) { visited++; yield value; }
      } finally { iteratorClosed = true; }
    },
  }) }), errorCode('QueryCancelled'));
  assert.equal(visited, 16, 'The scan must yield after its bounded row batch'); assert.equal(closed, 1); assert.equal(iteratorClosed, true);
});

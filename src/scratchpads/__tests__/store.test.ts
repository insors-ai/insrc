import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import type { ScratchpadIndexMeta, ScratchpadRow } from '../store.js';

// Establish HOME before importing any application module: PATHS and logging
// resolve it at module initialization. The crash child inherits this same HOME.
const privateHome = mkdtempSync(join(tmpdir(), 'scratch-cache-home-'));
const previousHome = process.env['HOME'];
process.env['HOME'] = privateHome;
const { PATHS } = await import('../../shared/paths.js');
const { closeGraphStore, setGraphStorePath, getGraphStore, withWriteTxn, backupGraphStore, compactGraphStore, MAX_DBS, getStoreHealth, recordStoreFailureIfLockError, resetStoreHealthForTests, LmdbStoreLocksLostError } = await import('../../db/graph/store.js');
const { initializeScratchpadIndex, publishScratchpadRows, openScratchpadSnapshot, ScratchpadCacheUnavailable } = await import('../store.js');
const { projectScratchpad } = await import('../projection.js');
const { HOME_SCRATCHPAD_SCOPE } = await import('../../shared/scratchpad-identity.js');
assert.equal(PATHS.insrc, join(privateHome, '.insrc'));

let dir: string, path: string;
test.beforeEach(async () => { await closeGraphStore(); dir = mkdtempSync(join(privateHome, 'cache-')); path = join(dir, 'graph.lmdb'); setGraphStorePath(path); });
test.afterEach(async () => { await closeGraphStore(); rmSync(dir, { recursive: true, force: true }); });
test.after(async () => { await closeGraphStore(); rmSync(privateHome, { recursive: true, force: true }); if (previousHome === undefined) delete process.env['HOME']; else process.env['HOME'] = previousHome; });
function row(text = '# Saved\n\nbody', id = 'saved.md'): ScratchpadRow {
  return { ...projectScratchpad({ ref: { repo: HOME_SCRATCHPAD_SCOPE, stableId: id }, filePath: join(dir, id), content: text, bytes: Buffer.from(text), sourceDigest: 'a'.repeat(64), stat: { isFile: true, ino: 1, size: Buffer.byteLength(text), mtimeMs: 1, identity: { dev: '1', ino: '1', mtimeNs: '1', ctimeNs: '1' } } }), status: 'ready' };
}
async function read(): Promise<{ meta: ScratchpadIndexMeta; rows: ScratchpadRow[] }> {
  const snapshot = await openScratchpadSnapshot();
  try { return { meta: snapshot.meta, rows: [...snapshot.rows()] }; } finally { snapshot.close(); }
}
async function seed(): Promise<ScratchpadIndexMeta> {
  const initial = await initializeScratchpadIndex();
  return publishScratchpadRows({ indexEpoch: initial.indexEpoch, changes: [{ stableId: 'saved.md', row: row() }], authoritative: true, reconciledAt: 100 });
}

test('private cache publishes rows counts health and generations atomically with pinned snapshot isolation and restart freshness', async () => {
  const original = await seed(), snapshot = await openScratchpadSnapshot();
  try {
    const invalidated = await publishScratchpadRows({ indexEpoch: original.indexEpoch, changes: [{ stableId: 'saved.md', row: { schemaVersion: 1, ref: row().ref, status: 'unreadable' } }], reconciledAt: 200 });
    assert.equal(invalidated.generation, 2); assert.equal(invalidated.totalNotes, 1); assert.equal(invalidated.unavailableCount, 1);
    assert.deepEqual(invalidated.issueCounts, { unreadable: 1 });
    assert.equal(snapshot.meta.generation, 1); assert.equal([...snapshot.rows()][0]!.status, 'ready');
    const current = await read(); assert.equal(current.meta.generation, 2); assert.equal(current.rows[0]!.status, 'unreadable');
  } finally { snapshot.close(); snapshot.close(); }
  await closeGraphStore(); setGraphStorePath(path);
  const retained = await read(); assert.equal(retained.meta.generation, 2);
  const restarted = await initializeScratchpadIndex();
  assert.notEqual(restarted.indexEpoch, original.indexEpoch); assert.equal(restarted.authoritative, false); assert.equal(restarted.reconciledAt, 0);
  assert.equal((await read()).rows[0]!.status, 'unreadable');
  await assert.rejects(publishScratchpadRows({ indexEpoch: original.indexEpoch, changes: [] }), ScratchpadCacheUnavailable);
  const deleted = await publishScratchpadRows({ indexEpoch: restarted.indexEpoch, changes: [{ stableId: 'saved.md', row: null }], authoritative: true, reconciledAt: 300 });
  assert.equal(deleted.totalNotes, 0); assert.equal(deleted.unavailableCount, 0); assert.deepEqual(deleted.issueCounts, {});
  const closed = await openScratchpadSnapshot(); closed.close(); assert.throws(() => [...closed.rows()], ScratchpadCacheUnavailable);
});

test('private cache injected ENOSPC after row writes aborts rows metadata and freshness together', async () => {
  const original = await seed(), s = await getGraphStore(), put = s.scratchpadListMeta.putSync;
  s.scratchpadListMeta.putSync = () => { throw Object.assign(new Error('injected ENOSPC'), { code: 'ENOSPC' }); };
  try {
    await assert.rejects(publishScratchpadRows({ indexEpoch: original.indexEpoch, changes: [{ stableId: 'saved.md', row: row('# Replacement') }, { stableId: 'other.md', row: row('other', 'other.md') }], reconciledAt: 999 }), /ENOSPC/);
  } finally { s.scratchpadListMeta.putSync = put; }
  const after = await read(); assert.deepEqual(after.meta, original); assert.equal(after.rows.length, 1); assert.equal(after.rows[0]!.status, 'ready');
  assert.equal((after.rows[0] as { title: string }).title, 'Saved');
  await closeGraphStore(); setGraphStorePath(path); assert.deepEqual((await read()).meta, original);
});

test('private cache survives SIGKILL in an uncommitted LMDB mutation without partial generation publication', async () => {
  const original = await seed(); await closeGraphStore();
  const marker = join(dir, 'crash-marker');
  const child = fork(fileURLToPath(new URL('./fixtures/crash-cache.ts', import.meta.url)), [path, marker, privateHome], { execArgv: ['--import', 'tsx/esm'], env: { ...process.env, HOME: privateHome }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const exited = once(child, 'exit');
  const timer = setTimeout(() => child.kill('SIGKILL'), 10000);
  try { const [code, signal] = await exited; assert.equal(code, null); assert.equal(signal, 'SIGKILL'); }
  finally { clearTimeout(timer); child.kill('SIGKILL'); }
  assert.equal(readFileSync(marker, 'utf8'), 'inside uncommitted transaction');
  setGraphStorePath(path); const after = await read(); assert.deepEqual(after.meta, original); assert.equal(after.rows.length, 1);
});

test('derived schema and corrupt row recovery clear only private namespaces and preserve source recovery and graph data', async () => {
  const bytes = Buffer.from('# Authoritative\r\n\r\nsource bytes\r\n'), source = join(dir, 'saved.md'), recovery = join(dir, 'draft.recovery');
  writeFileSync(source, bytes); writeFileSync(recovery, 'unsaved draft');
  const initialStore = await getGraphStore(), repoCount = initialStore.repo.getCount(), entityCount = initialStore.entity.getCount();
  await seed();
  await withWriteTxn(s => { s.meta.putSync('unrelated', { keep: true }); s.scratchpadListMeta.putSync('state', { schemaVersion: 999 }); });
  const recovered = await initializeScratchpadIndex(); assert.equal(recovered.totalNotes, 0); assert.equal(recovered.authoritative, false);
  assert.deepEqual((await read()).rows, []); assert.deepEqual((await getGraphStore()).meta.get('unrelated'), { keep: true });
  await publishScratchpadRows({ indexEpoch: recovered.indexEpoch, changes: [{ stableId: 'saved.md', row: row() }], authoritative: true });
  await withWriteTxn(s => { s.scratchpadListRow.putSync('saved.md', { schemaVersion: 1, status: 'ready', broken: true }); });
  const snapshot = await openScratchpadSnapshot();
  try { assert.throws(() => [...snapshot.rows()], ScratchpadCacheUnavailable); } finally { snapshot.close(); }
  const repaired = await initializeScratchpadIndex(); assert.equal(repaired.totalNotes, 0); assert.deepEqual((await read()).rows, []);
  assert.deepEqual(readFileSync(source), bytes); assert.equal(readFileSync(recovery, 'utf8'), 'unsaved draft');
  assert.deepEqual((await getGraphStore()).meta.get('unrelated'), { keep: true });
  assert.equal((await getGraphStore()).repo.getCount(), repoCount); assert.equal((await getGraphStore()).entity.getCount(), entityCount);
});

test('private namespaces participate in GraphStore capacity backup compaction health and close reopen lifecycle', async () => {
  const original = await seed(), backup = join(dir, 'backup.lmdb');
  await withWriteTxn(s => { s.meta.putSync('unrelated', 'keep'); });
  const s = await getGraphStore(); assert.ok(Object.keys(s).length - 1 <= MAX_DBS); assert.equal(getStoreHealth().state, 'ok');
  await backupGraphStore(backup);
  await compactGraphStore();
  assert.deepEqual((await read()).meta, original); assert.equal((await read()).rows.length, 1); assert.equal((await getGraphStore()).meta.get('unrelated'), 'keep');
  await closeGraphStore(); setGraphStorePath(backup);
  assert.deepEqual((await read()).meta, original); assert.equal((await read()).rows.length, 1); assert.equal((await getGraphStore()).meta.get('unrelated'), 'keep');
});

test('private cache refuses reads publication and rebuild after GraphStore reports lock loss', async () => {
  const original = await seed();
  recordStoreFailureIfLockError(Object.assign(new Error('MDB_LOCK_FAILURE'), { code: -30775 }), 'injected test read');
  try {
    await assert.rejects(openScratchpadSnapshot(), LmdbStoreLocksLostError);
    await assert.rejects(initializeScratchpadIndex(), LmdbStoreLocksLostError);
    await assert.rejects(publishScratchpadRows({ indexEpoch: original.indexEpoch, changes: [] }), LmdbStoreLocksLostError);
  } finally { resetStoreHealthForTests(); }
  assert.deepEqual((await read()).meta, original);
});

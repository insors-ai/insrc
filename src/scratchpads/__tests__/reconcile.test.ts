import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, unlinkSync, renameSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { ScratchpadWatch } from '../reconcile.js';

const home = mkdtempSync(join(tmpdir(), 'scratch-ingest-home-'));
process.env['HOME'] = home;
const { ScratchpadReconciler, createSavedScratchpadIndex } = await import('../reconcile.js');
const { projectScratchpad } = await import('../projection.js');
const { nodeScratchReadFs } = await import('../../shared/scratchpad-files.js');
const { openScratchpadSnapshot, initializeScratchpadIndex, publishScratchpadRows, ScratchpadPublicationSuperseded } = await import('../store.js');
const { closeGraphStore, setGraphStorePath, getGraphStore } = await import('../../db/graph/store.js');
const { HOME_SCRATCHPAD_SCOPE } = await import('../../shared/scratchpad-identity.js');
let dir: string, root: string;
const owners: InstanceType<typeof ScratchpadReconciler>[] = [];
test.beforeEach(async () => { await closeGraphStore(); dir = mkdtempSync(join(home, 'case-')); root = join(dir, 'scratches'); mkdirSync(root); setGraphStorePath(join(dir, 'graph.lmdb')); });
test.afterEach(async () => { for (const owner of owners.splice(0)) await owner.dispose(); await closeGraphStore(); rmSync(dir, { recursive: true, force: true }); });
test.after(() => rmSync(home, { recursive: true, force: true }));
function monitor() {
  let changed!: (id: string | undefined) => void, lost!: () => void, calls = 0, closes = 0;
  let fail = false;
  const watch: ScratchpadWatch = (_root, change, loss) => { calls++; if (fail) throw new Error('watch unavailable'); changed = change; lost = loss; return { close() { closes++; } }; };
  return { watch, changed: (id?: string) => changed(id), lost: () => lost(), fail: (value: boolean) => { fail = value; }, counts: () => ({ calls, closes }) };
}
async function saved() { const s = await openScratchpadSnapshot(); try { return { meta: s.meta, rows: [...s.rows()] }; } finally { s.close(); } }
async function until(check: () => boolean | Promise<boolean>, timeout = 3000) { const end = Date.now() + timeout; while (!await check()) { assert.ok(Date.now() < end, 'condition did not converge'); await delay(10); } }
const ref = (stableId: string) => ({ repo: HOME_SCRATCHPAD_SCOPE, stableId });

test('watch tokens debounce coalesce delete during parsing and disposal without resurrecting stale source', async () => {
  writeFileSync(join(root, 'race.md'), '# Old\n\nold text');
  const watch = monitor(); let release!: () => void, entered = false, projects = 0;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  const owner = new ScratchpadReconciler({ root, watch: watch.watch, project: async source => { projects++; assert.equal(watch.counts().calls, 1); entered = true; await blocked; return projectScratchpad(source); } }); owners.push(owner);
  const initial = owner.start(); await until(() => entered);
  unlinkSync(join(root, 'race.md')); for (let i = 0; i < 20; i++) watch.changed('race.md'); release();
  await initial; assert.equal((await saved()).rows.length, 0); assert.equal(owner.current().authoritative, true);
  writeFileSync(join(root, 'race.md'), '# New\n\nnew text'); watch.changed('race.md');
  await delay(50); assert.equal(projects, 1, '100ms debounce must not read early');
  await until(async () => (await saved()).rows.length === 1);
  const row = (await saved()).rows[0]!; assert.equal(row.status, 'ready'); if (row.status === 'ready') assert.equal(row.title, 'New');
  assert.equal(projects, 2);
  watch.changed('race.md'); const before = owner.current().generation; await owner.dispose(); await delay(120);
  assert.equal((await saved()).meta.generation, before); assert.ok(watch.counts().closes > 0);
});

test('cold authoritative inventory removes missing persisted rows and skips unchanged strong fingerprints', async () => {
  writeFileSync(join(root, 'saved.md'), '# Saved\n\nbody'); const watch = monitor(); let opens = 0;
  const fs = { ...nodeScratchReadFs, open: async (path: string) => { opens++; return nodeScratchReadFs.open(path); } };
  let owner = new ScratchpadReconciler({ root, fs, watch: watch.watch, project: async source => projectScratchpad(source) }); owners.push(owner);
  await owner.start(); assert.equal(opens, 1); await owner.reconcile(); assert.equal(opens, 1);
  await owner.reconcile([ref('saved.md')]); assert.equal(opens, 1, 'Unchanged explicit refs skip body reads');
  watch.changed('saved.md'); await delay(150); await owner.ensureFresh(); assert.equal(opens, 1, 'Unchanged watcher events skip body reads');
  await owner.dispose(); owners.splice(owners.indexOf(owner), 1); unlinkSync(join(root, 'saved.md'));
  owner = new ScratchpadReconciler({ root, fs, watch: watch.watch, project: async source => projectScratchpad(source) }); owners.push(owner);
  const ready = await owner.start(); assert.equal(ready.authoritative, true); assert.equal(ready.totalNotes, 0); assert.deepEqual((await saved()).rows, []);
  await assert.rejects(owner.reconcile([ref('../bad.md')]), /unavailable/);
  assert.throws(createSavedScratchpadIndex, /daemon worker/);
});

test('missed events converge on ten second inventory and expired query freshness without rereading unchanged bodies', async () => {
  writeFileSync(join(root, 'saved.md'), '# First'); let opens = 0;
  const owner = new ScratchpadReconciler({ root, watch: monitor().watch, fs: { ...nodeScratchReadFs, open: async path => { opens++; return nodeScratchReadFs.open(path); } }, project: async source => projectScratchpad(source) }); owners.push(owner);
  await owner.start(); writeFileSync(join(root, 'saved.md'), '# Missed');
  await until(async () => { const r = (await saved()).rows[0]; return r?.status === 'ready' && r.title === 'Missed'; }, 12000);
  assert.equal(opens, 2);
  const oldNow = Date.now; const future = oldNow() + 11000;
  try { Date.now = () => future; await owner.ensureFresh(); } finally { Date.now = oldNow; }
  assert.equal(opens, 2); assert.equal(owner.current().reconciledAt, future);
});

test('root replacement watcher loss unreadable unsafe UTF8 and oversize sources produce explicit degraded health and recover', async () => {
  writeFileSync(join(root, 'old.md'), '# Old'); const watch = monitor(); let denied = false;
  const fs = { ...nodeScratchReadFs, lstat: async (path: string) => { if (denied && path === root) throw Object.assign(new Error('denied'), { code: 'EACCES' }); return nodeScratchReadFs.lstat(path); } };
  const owner = new ScratchpadReconciler({ root, fs, watch: watch.watch, project: async source => projectScratchpad(source) }); owners.push(owner); await owner.start();
  renameSync(root, root + '-old'); mkdirSync(root); writeFileSync(join(root, 'new.md'), '# New');
  await owner.reconcile(); assert.ok(watch.counts().calls >= 2); assert.deepEqual((await saved()).rows.map(row => row.ref.stableId), ['new.md']);
  writeFileSync(join(root, 'bad.md'), Buffer.from([255])); writeFileSync(join(root, 'huge.md'), Buffer.alloc(1048577)); symlinkSync(join(root, 'new.md'), join(root, 'unsafe.md'));
  await owner.reconcile(); let state = await saved(); assert.equal(state.meta.unavailableCount, 3); assert.deepEqual(state.meta.issueCounts, { 'invalid-utf8': 1, oversized: 1, unsafe: 1 });
  assert.equal(state.rows.find(row => row.ref.stableId === 'new.md')!.status, 'ready');
  denied = true; await owner.reconcile(); state = await saved(); assert.equal(state.meta.rootUnavailable, true); assert.ok(state.rows.every(row => row.status !== 'ready'));
  denied = false; watch.fail(true); watch.lost(); await until(() => owner.current().rootUnavailable);
  await owner.reconcile(); assert.equal(owner.current().rootUnavailable, true);
  watch.fail(false); for (const name of ['bad.md', 'huge.md', 'unsafe.md']) unlinkSync(join(root, name));
  await owner.reconcile(); state = await saved(); assert.equal(state.meta.rootUnavailable, false); assert.equal(state.meta.unavailableCount, 0); assert.equal(state.rows[0]!.status, 'ready');
  rmSync(root, { recursive: true }); await owner.reconcile(); assert.equal(owner.current().totalNotes, 0); assert.equal(owner.current().rootUnavailable, false);
});

test('publication rechecks ingestion mutation token inside transaction before changing rows or generation', async () => {
  const meta = await initializeScratchpadIndex(); let current = true;
  const pending = publishScratchpadRows({ indexEpoch: meta.indexEpoch, changes: [{ stableId: 'missing.md', row: { schemaVersion: 1, ref: ref('missing.md'), status: 'unreadable' } }], isCurrent: () => current });
  current = false; await assert.rejects(pending, ScratchpadPublicationSuperseded);
  assert.deepEqual((await saved()).meta, meta); assert.deepEqual((await saved()).rows, []);
});

test('changed-ref reconcile awaits create save delete generations and refuses freshness after a failed write until recovery', async () => {
  const owner = new ScratchpadReconciler({ root, watch: monitor().watch, project: async source => projectScratchpad(source) }); owners.push(owner);
  const empty = await owner.start(); writeFileSync(join(root, 'saved.md'), '# Created');
  const created = await owner.reconcile([ref('saved.md')]); assert.ok(created.generation > empty.generation);
  assert.equal((await saved()).rows[0]!.status, 'ready');
  writeFileSync(join(root, 'saved.md'), '# Changed');
  const s = await getGraphStore(), put = s.scratchpadListRow.putSync;
  s.scratchpadListRow.putSync = () => { throw Object.assign(new Error('injected ENOSPC'), { code: 'ENOSPC' }); };
  try { await assert.rejects(owner.reconcile([ref('saved.md')]), /ENOSPC/); assert.throws(() => owner.current(), /unavailable/); }
  finally { s.scratchpadListRow.putSync = put; }
  assert.equal((await saved()).meta.generation, created.generation);
  await owner.ensureFresh(); const changed = (await saved()).rows[0]!; assert.equal(changed.status, 'ready'); if (changed.status === 'ready') assert.equal(changed.title, 'Changed');
  const generation = owner.current().generation; unlinkSync(join(root, 'saved.md'));
  const deleted = await owner.reconcile([ref('saved.md')]); assert.ok(deleted.generation > generation); assert.equal(deleted.totalNotes, 0); assert.deepEqual((await saved()).rows, []);
});

test('disposal cancels an active stale normalization before any publication and drains owned work', async () => {
  writeFileSync(join(root, 'active.md'), '# Never publish'); let entered = false, release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  const owner = new ScratchpadReconciler({ root, watch: monitor().watch, project: async source => { entered = true; await blocked; return projectScratchpad(source); } }); owners.push(owner);
  const started = owner.start(); const rejected = assert.rejects(started, /unavailable/);
  await until(() => entered); const stopped = owner.dispose(); release(); await stopped; await rejected;
  const state = await saved(); assert.equal(state.meta.generation, 0); assert.deepEqual(state.rows, []);
});

test('successful root and watcher replacement commit unavailable rows before rebuilding searchable content', async () => {
  writeFileSync(join(root, 'saved.md'), '# Old'); const watch = monitor(); let block = false, entered = false, release!: () => void;
  let blocked = Promise.resolve();
  const owner = new ScratchpadReconciler({ root, watch: watch.watch, project: async source => { if (block) { entered = true; await blocked; } return projectScratchpad(source); } }); owners.push(owner);
  await owner.start();
  for (const replaceRoot of [true, false]) {
    entered = false; blocked = new Promise<void>(resolve => { release = resolve; }); block = true;
    if (replaceRoot) { renameSync(root, root + '-previous'); mkdirSync(root); writeFileSync(join(root, 'saved.md'), '# New'); }
    else watch.lost();
    const replacing = owner.reconcile(); await until(() => entered);
    const during = await saved(); assert.equal(during.meta.rootUnavailable, true); assert.equal(during.meta.authoritative, false);
    assert.equal(during.rows[0]!.status, 'changed-during-read'); assert.equal(during.meta.unavailableCount, 1);
    release(); block = false; await replacing;
    const after = await saved(); assert.equal(after.meta.rootUnavailable, false); assert.equal(after.meta.unavailableCount, 0); assert.equal(after.rows[0]!.status, 'ready');
  }
});

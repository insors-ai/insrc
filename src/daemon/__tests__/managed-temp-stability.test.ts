import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { initializeManagedTempAuthority } from '../../shared/managed-temp-authority.js';
import { ManagedTempOwnership, currentManagedTempOwner } from '../../shared/managed-temp-ownership.js';
import { sampleManagedTempVolume } from '../managed-temp-policy.js';
import {
  completeManagedTempTraversalPage, forgetManagedTempStability, readManagedTempStability,
  readyManagedTempStabilityTargets, resumeManagedTempTraversal, rotateManagedTempScopes,
  scanManagedTempSubtree, trackManagedTempStability, writeManagedTempStability,
} from '../managed-temp-stability.js';

const day = 86_400_000;
const firstBoot = '11111111-2222-4333-8444-555555555555';
const secondBoot = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const clock = (ms: number, boot = firstBoot) => ({ boot, wallMs: ms, uptimeMs: ms });

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'insrc-sweep-stability-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const base = join(root, 'base');
  const checkout = join(root, 'checkout');
  await mkdir(base);
  await mkdir(checkout);
  const authority = await initializeManagedTempAuthority(base, join(root, 'state'));
  const scope = await authority.resolve(checkout);
  const storage = new ManagedTempOwnership(authority, { leaseMs: 1000 });
  await storage.allocate(scope, 'scratch', currentManagedTempOwner());
  const volume = await sampleManagedTempVolume(scope);
  const observe = async (target: string) => {
    const observation = await storage.observe(scope, target);
    assert.equal(observation.kind, 'proven-absent');
    return observation;
  };
  return { authority, scope, volume, storage, observe };
}

test('stability requires equivalent complete endpoints and a full comparable day', async t => {
  const f = await fixture(t);
  const key = f.scope.projectKey;
  const target = 'loose';
  await writeFile(join(f.scope.root, target), 'data');
  const observation = await f.observe(target);
  const state = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  const record = async (ms: number, boot = firstBoot) => trackManagedTempStability(
    state, key, target, await scanManagedTempSubtree(observation, f.volume, 8, () => clock(ms, boot)),
  );
  assert.equal((await record(10)).kind, 'waiting');
  assert.equal((await record(day + 9)).kind, 'waiting');
  const qualified = await record(day + 10);
  assert.equal(qualified.kind, 'ready');
  assert.equal(qualified.proof.entries.length, 1);
  assert.deepEqual(qualified.firstAt, clock(10));
  assert.equal((await record(day * 2, secondBoot)).kind, 'waiting');
  assert.equal(trackManagedTempStability(state, key, target, { kind: 'uncertain', reason: 'sampling interrupted' }).kind, 'protected');
  assert.equal(state.endpoints.length, 0);
});

test('a restarted checkpoint rotates scopes and a bounded tree exposes independently observed child progress', async t => {
  const f = await fixture(t);
  const key = f.scope.projectKey;
  const target = 'oversized';
  const dir = join(f.scope.root, target);
  await mkdir(dir);
  for (const name of ['a', 'b', 'c', 'd']) await writeFile(join(dir, name), name);
  const start = await f.observe(target);
  const state = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  state.cursor = key;
  const daemon = await f.authority.daemonScope();
  const daemonKey = daemon.scopeKey;
  const readyTargets = rotateManagedTempScopes([daemonKey, key], key);
  assert.equal(readyTargets[0], daemonKey);

  const bounded = await scanManagedTempSubtree(start, f.volume, 2, () => clock(100));
  assert.equal(bounded.kind, 'bounded');
  assert.match(bounded.reason, /budget/);
  assert.equal(trackManagedTempStability(state, key, target, bounded).kind, 'protected');
  const page = await resumeManagedTempTraversal(state, start, 1);
  assert.equal(page.status, 'partial');
  assert.equal(state.traversal[0]?.offset, 0);
  const child = page.targets[0];
  assert.ok(child);
  const leaf = await f.observe(child);
  const snapshot = await scanManagedTempSubtree(leaf, f.volume, 2, () => clock(100));
  assert.equal(snapshot.kind, 'complete');
  assert.equal(trackManagedTempStability(state, key, child, snapshot).kind, 'waiting');
  completeManagedTempTraversalPage(state, page);
  assert.equal(state.traversal[0]?.offset, 1);
  await writeManagedTempStability(f.authority.stateDirectory, state);
  const reopened = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  assert.deepEqual(reopened, state);
  assert.equal(rotateManagedTempScopes([daemonKey, key], reopened.cursor)[0], daemonKey);
  assert.deepEqual(readyManagedTempStabilityTargets(reopened, key, clock(day + 100)), [child]);
  await f.storage.allocate(daemon, 'scratch', currentManagedTempOwner());
  await mkdir(join(daemon.root, 'other-tree'));
  await writeFile(join(daemon.root, 'other-tree', 'other-child'), 'data');
  const daemonObservation = await f.storage.observe(daemon, 'other-tree');
  assert.equal(daemonObservation.kind, 'proven-absent');
  const daemonPage = await resumeManagedTempTraversal(reopened, daemonObservation, 1);
  assert.deepEqual(daemonPage.targets, ['other-tree/other-child']);
  assert.equal(rotateManagedTempScopes([daemonKey, key], reopened.cursor)[0], key);
  await writeFile(join(f.scope.root, child), 'changed descendant');
  const rootAfter = await f.observe(target);
  assert.deepEqual(rootAfter.identity, start.identity);
  const resumed = await resumeManagedTempTraversal(reopened, rootAfter, 2);
  assert.equal(resumed.status, 'partial');
  completeManagedTempTraversalPage(reopened, resumed);
  assert.equal(reopened.traversal.find(row => row.target === target)?.offset, 3);
  assert.ok(resumed.targets.every(name => name !== child));
  await writeManagedTempStability(f.authority.stateDirectory, reopened);
  const reloaded = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  const last = await resumeManagedTempTraversal(reloaded, await f.observe(target), 2);
  assert.equal(last.status, 'split');
  completeManagedTempTraversalPage(reloaded, last);
  assert.equal(new Set([...page.targets, ...resumed.targets, ...last.targets]).size, 4);
  assert.equal(reloaded.traversal.find(row => row.target === target)?.status, 'split');
  await writeManagedTempStability(f.authority.stateDirectory, reloaded);
  const durable = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  assert.match(durable.traversal.find(row => row.target === target)?.reason ?? '', /remains ineligible/);
  const after = await scanManagedTempSubtree(await f.observe(child), f.volume, 2, () => clock(day + 100));
  assert.equal(trackManagedTempStability(reopened, key, child, after).kind, 'waiting');
  await writeFile(join(dir, 'added'), 'new directory entry');
  const changedRoot = await f.observe(target);
  assert.notEqual(changedRoot.identity.changeNs, start.identity.changeNs);
  const reset = await resumeManagedTempTraversal(durable, changedRoot, 1);
  assert.equal(reset.status, 'partial');
  completeManagedTempTraversalPage(durable, reset);
  assert.equal(durable.traversal.find(row => row.target === target)?.offset, 1);
});

test('a full checkpoint preserves waiting endpoints until they mature under repeated overflow', async t => {
  const f = await fixture(t);
  const key = f.scope.projectKey;
  await writeFile(join(f.scope.root, 'new'), 'new');
  const state = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  const observation = await f.observe('new');
  const scan = await scanManagedTempSubtree(observation, f.volume, 2, () => clock(100));
  assert.equal(scan.kind, 'complete');
  for (let i = 0; i < 256; i++) {
    state.endpoints.push({ scopeKey: key, target: `pending-${i}`, fingerprint: scan.proof.fingerprint, completedAt: clock(100) });
  }
  for (let hour = 0; hour < 24; hour++) {
    const overflow = await scanManagedTempSubtree(observation, f.volume, 2, () => clock(100 + hour * 3_600_000));
    assert.deepEqual(trackManagedTempStability(state, key, 'new', overflow), {
      kind: 'protected', reason: 'Managed temp complete checkpoint budget exhausted',
    });
    assert.deepEqual(readyManagedTempStabilityTargets(state, key, clock(100 + hour * 3_600_000)), []);
  }
  assert.equal(readyManagedTempStabilityTargets(state, key, clock(day + 100)).length, 256);
});

test('a repeatedly changing endpoint yields its slot and stays protected across reopen', async t => {
  const f = await fixture(t);
  const key = f.scope.projectKey;
  const target = 'changing';
  const state = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  const scan = async (at: number) => scanManagedTempSubtree(await f.observe(target), f.volume, 2, () => clock(at));
  for (let change = 0; change < 3; change++) {
    await writeFile(join(f.scope.root, target), 'a'.repeat(change + 1));
    assert.equal(trackManagedTempStability(state, key, target, await scan(100 + change)).kind, 'waiting');
  }
  await writeFile(join(f.scope.root, target), 'changed again');
  const decision = trackManagedTempStability(state, key, target, await scan(103));
  assert.equal(decision.kind, 'protected');
  assert.match(decision.reason, /repeatedly changed/);
  assert.equal(state.endpoints.length, 0);
  await writeManagedTempStability(f.authority.stateDirectory, state);
  const reopened = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  assert.deepEqual(trackManagedTempStability(reopened, key, target, await scan(day + 102)), decision);
  assert.equal(trackManagedTempStability(reopened, key, target, await scan(day + 103)).kind, 'waiting');
});

test('a saturated resumed page is replayed after restart and advances once a child checkpoint fits', async t => {
  const f = await fixture(t);
  const key = f.scope.projectKey;
  const target = 'wide';
  await mkdir(join(f.scope.root, target));
  for (const name of ['first', 'second', 'third']) await writeFile(join(f.scope.root, target, name), 'data');
  const state = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  const start = await f.observe(target);
  const firstPage = await resumeManagedTempTraversal(state, start, 1);
  const first = firstPage.targets[0];
  assert.ok(first);
  const initial = await scanManagedTempSubtree(await f.observe(first), f.volume, 2, () => clock(100));
  assert.equal(trackManagedTempStability(state, key, first, initial).kind, 'waiting');
  completeManagedTempTraversalPage(state, firstPage);
  assert.equal(initial.kind, 'complete');
  for (let i = 0; i < 255; i++) state.endpoints.push({
    scopeKey: key, target: `backlog-${i}`, fingerprint: initial.proof.fingerprint, completedAt: clock(100),
  });
  const retry = await resumeManagedTempTraversal(state, start, 1);
  const pending = retry.targets[0];
  assert.ok(pending);
  const scan = await scanManagedTempSubtree(await f.observe(pending), f.volume, 2, () => clock(day + 100));
  assert.deepEqual(trackManagedTempStability(state, key, pending, scan), {
    kind: 'protected', reason: 'Managed temp complete checkpoint budget exhausted',
  });
  await writeManagedTempStability(f.authority.stateDirectory, state);
  const reopened = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  assert.equal(reopened.traversal[0]?.offset, 1);
  const replayed = await resumeManagedTempTraversal(reopened, start, 1);
  assert.deepEqual(replayed.targets, retry.targets);
  const matured = await scanManagedTempSubtree(await f.observe(first), f.volume, 2, () => clock(day + 100));
  assert.equal(trackManagedTempStability(reopened, key, first, matured).kind, 'ready');
  forgetManagedTempStability(reopened, key, first);
  const admitted = trackManagedTempStability(reopened, key, pending, scan);
  assert.equal(admitted.kind, 'waiting');
  assert.equal(reopened.endpoints.length, 256);
  completeManagedTempTraversalPage(reopened, replayed);
  assert.equal(reopened.traversal[0]?.offset, 2);
  assert.throws(() => completeManagedTempTraversalPage(reopened, replayed), /stale/);
});

test('unqualifiable traversal records report eviction and cannot starve later directories', async t => {
  const f = await fixture(t);
  const key = f.scope.projectKey;
  const state = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  for (let i = 0; i < 256; i++) state.traversal.push({
    scopeKey: key, target: `earlier-${i}`, generation: 'prior',
    offset: i === 0 ? 1 : 4096, status: i === 0 ? 'partial' : 'unqualifiable', reason: 'prior scan budget',
  });
  await writeManagedTempStability(f.authority.stateDirectory, state);
  const reopened = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  await mkdir(join(f.scope.root, 'later'));
  await writeFile(join(f.scope.root, 'later', 'candidate'), 'data');
  const page = await resumeManagedTempTraversal(reopened, await f.observe('later'), 1);
  assert.deepEqual(page.targets, ['later/candidate']);
  assert.deepEqual(page.evicted, { scopeKey: key, target: 'earlier-1', reason: 'prior scan budget' });
  const scan = await scanManagedTempSubtree(await f.observe('later/candidate'), f.volume, 2, () => clock(100));
  assert.equal(trackManagedTempStability(reopened, key, 'later/candidate', scan).kind, 'waiting');
  completeManagedTempTraversalPage(reopened, page);
  assert.equal(reopened.traversal.length, 256);
  assert.equal(reopened.traversal[0]?.target, 'earlier-0');
  assert.equal(reopened.traversal.at(-1)?.target, 'later');
});

test('a full active traversal backlog keeps existing progress until a slot completes', async t => {
  const f = await fixture(t);
  const key = f.scope.projectKey;
  const state = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  for (const target of ['admitted', 'waiting']) {
    await mkdir(join(f.scope.root, target));
    for (const name of ['first', 'second']) await writeFile(join(f.scope.root, target, name), 'data');
  }
  const admitted = await f.observe('admitted');
  const first = await resumeManagedTempTraversal(state, admitted, 1);
  const child = first.targets[0];
  assert.ok(child);
  const firstScan = await scanManagedTempSubtree(await f.observe(child), f.volume, 2, () => clock(100));
  assert.equal(trackManagedTempStability(state, key, child, firstScan).kind, 'waiting');
  completeManagedTempTraversalPage(state, first);
  for (let i = 0; i < 255; i++) state.traversal.push({
    scopeKey: key, target: `active-${i}`, generation: 'prior',
    offset: 1, status: 'partial', reason: 'prior cursor awaiting more work',
  });
  await writeManagedTempStability(f.authority.stateDirectory, state);
  const reopened = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  const waiting = await f.observe('waiting');
  const deferred = await resumeManagedTempTraversal(reopened, waiting, 1);
  assert.equal(deferred.status, 'deferred');
  assert.deepEqual(deferred.resumeFirst, { scopeKey: key, target: 'admitted' });
  await writeManagedTempStability(f.authority.stateDirectory, reopened);
  const nextPass = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  const remaining = await resumeManagedTempTraversal(nextPass, await f.observe(deferred.resumeFirst.target), 1);
  assert.equal(remaining.status, 'split');
  assert.equal(remaining.targets.length, 1);
  assert.ok(!remaining.targets.includes(child));
  const nextChild = remaining.targets[0];
  assert.ok(nextChild);
  const scan = await scanManagedTempSubtree(await f.observe(nextChild), f.volume, 2, () => clock(100));
  assert.equal(trackManagedTempStability(nextPass, key, nextChild, scan).kind, 'waiting');
  completeManagedTempTraversalPage(nextPass, remaining);
  const page = await resumeManagedTempTraversal(nextPass, waiting, 1);
  assert.equal(page.evicted?.target, 'admitted');
  assert.equal(page.targets.length, 1);
  assert.equal(nextPass.traversal.filter(row => row.status === 'partial').length, 256);
  assert.equal(reopened.traversal.length, 256);
});

test('repeatedly unacknowledged traversal becomes a persisted diagnostic', async t => {
  const f = await fixture(t);
  await mkdir(join(f.scope.root, 'stalled'));
  await writeFile(join(f.scope.root, 'stalled', 'child'), 'data');
  const observation = await f.observe('stalled');
  let state = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  for (let i = 0; i < 3; i++) {
    const page = await resumeManagedTempTraversal(state, observation, 1);
    assert.deepEqual(page.targets, ['stalled/child']);
    await writeManagedTempStability(f.authority.stateDirectory, state);
    state = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  }
  const exhausted = await resumeManagedTempTraversal(state, observation, 1);
  assert.equal(exhausted.status, 'unqualifiable');
  assert.equal(state.traversal[0]?.status, 'unqualifiable');
  assert.match(exhausted.reason, /no acknowledged traversal progress/);
});

test('a descendant change invalidates a complete checkpoint even when the subtree root identity is stable', async t => {
  const f = await fixture(t);
  const key = f.scope.projectKey;
  const target = 'tree';
  const dir = join(f.scope.root, target);
  await mkdir(dir);
  await writeFile(join(dir, 'child'), 'original');
  const start = await f.observe(target);
  const state = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  const initial = await scanManagedTempSubtree(start, f.volume, 10, () => clock(100));
  assert.equal(initial.kind, 'complete');
  assert.equal(trackManagedTempStability(state, key, target, initial).kind, 'waiting');
  await writeManagedTempStability(f.authority.stateDirectory, state);
  await writeFile(join(dir, 'child'), 'modified payload');
  const reopened = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  const current = await f.observe(target);
  assert.deepEqual(current.identity, start.identity);
  const changed = await scanManagedTempSubtree(current, f.volume, 10, () => clock(day + 100));
  assert.equal(changed.kind, 'complete');
  assert.notEqual(changed.proof.fingerprint, initial.proof.fingerprint);
  assert.equal(trackManagedTempStability(reopened, key, target, changed).kind, 'waiting');
});

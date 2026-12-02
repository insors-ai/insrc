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
  readManagedTempStability, readyManagedTempStabilityTargets, rotateManagedTempScopes,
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
  return { authority, scope, volume, observe };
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
  const daemonKey = (await f.authority.daemonScope()).scopeKey;
  const readyTargets = rotateManagedTempScopes([daemonKey, key], key);
  assert.equal(readyTargets[0], daemonKey);

  const bounded = await scanManagedTempSubtree(start, f.volume, 2, () => clock(100));
  assert.equal(bounded.kind, 'bounded');
  assert.match(bounded.reason, /budget/);
  assert.equal(trackManagedTempStability(state, key, target, bounded).kind, 'protected');
  const child = bounded.frontier[0];
  assert.ok(child);
  const leaf = await f.observe(child);
  const snapshot = await scanManagedTempSubtree(leaf, f.volume, 2, () => clock(100));
  assert.equal(snapshot.kind, 'complete');
  assert.equal(trackManagedTempStability(state, key, child, snapshot).kind, 'waiting');
  await writeManagedTempStability(f.authority.stateDirectory, state);
  const reopened = await readManagedTempStability(f.authority.stateDirectory, f.volume);
  assert.deepEqual(reopened, state);
  assert.equal(rotateManagedTempScopes([daemonKey, key], reopened.cursor)[0], daemonKey);
  assert.deepEqual(readyManagedTempStabilityTargets(reopened, key, clock(day + 100)), [child]);
  const later = await scanManagedTempSubtree(await f.observe(child), f.volume, 2, () => clock(day + 100));
  assert.equal(trackManagedTempStability(reopened, key, child, later).kind, 'ready');
  await writeFile(join(f.scope.root, child), 'changed descendant');
  const after = await scanManagedTempSubtree(await f.observe(child), f.volume, 2, () => clock(day * 2 + 100));
  assert.equal(trackManagedTempStability(reopened, key, child, after).kind, 'waiting');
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

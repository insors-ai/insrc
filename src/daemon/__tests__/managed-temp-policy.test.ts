import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { initializeManagedTempAuthority } from '../../shared/managed-temp-authority.js';
import { ManagedTempOwnership, currentManagedTempOwner } from '../../shared/managed-temp-ownership.js';
import {
  managedTempSweepEligibility, managedTempSweepPolicy, managedTempVolumeUsage,
  prepareManagedTempSweepScope, sameManagedTempVolume, sampleManagedTempVolume,
} from '../managed-temp-policy.js';

const firstBoot = '11111111-2222-3333-4444-555555555555';
const nextBoot = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const clock = (ms: number, boot = firstBoot) => ({ boot, wallMs: ms, uptimeMs: ms });

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'insrc-sweep-policy-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const base = join(root, 'payload');
  const checkout = join(root, 'checkout');
  await mkdir(base);
  await mkdir(checkout);
  const authority = await initializeManagedTempAuthority(base, join(root, 'state'));
  return { authority, scope: await authority.resolve(checkout) };
}

test('sweep defaults are configurable and exactly 85 percent is normal', () => {
  assert.deepEqual(managedTempSweepPolicy({}), {
    intervalMs: 3_600_000,
    retentionMs: { scratch: 3_600_000, cache: 86_400_000, evidence: 604_800_000 },
  });
  assert.deepEqual(managedTempSweepPolicy({
    INSRC_MANAGED_TEMP_SWEEP_INTERVAL_MS: '1000',
    INSRC_MANAGED_TEMP_SCRATCH_RETENTION_MS: '2',
    INSRC_MANAGED_TEMP_CACHE_RETENTION_MS: '3',
    INSRC_MANAGED_TEMP_EVIDENCE_RETENTION_MS: '4',
  }), { intervalMs: 1000, retentionMs: { scratch: 2, cache: 3, evidence: 4 } });
  for (const value of ['0', '-1', '1e3', '2147483648']) {
    assert.throws(() => managedTempSweepPolicy({ INSRC_MANAGED_TEMP_SWEEP_INTERVAL_MS: value }), RangeError);
  }
  assert.deepEqual(managedTempVolumeUsage({ blocks: 105n, bfree: 20n, bavail: 15n }), { mode: 'normal', usedPct: 85 });
  assert.equal(managedTempVolumeUsage({ blocks: 10_000n, bfree: 1499n, bavail: 1499n }).mode, 'pressure');
  assert.throws(() => managedTempVolumeUsage({ blocks: 5n, bfree: 5n, bavail: 0n }), RangeError);
});

test('a valid starting sample precedes inactivity refresh and normal mode only selects eligible registered entries', async t => {
  const { scope, authority } = await fixture(t);
  const actor = currentManagedTempOwner();
  let identity: string | undefined = actor.identity;
  let now = clock(100);
  const storage = new ManagedTempOwnership(authority, { leaseMs: 20, clock: () => now, readOwner: () => identity });
  const lease = await storage.allocate(scope, 'scratch', actor);
  const unknown = join(scope.root, 'loose');
  await mkdir(unknown);
  const policy = managedTempSweepPolicy({});
  identity = undefined;
  await assert.rejects(prepareManagedTempSweepScope(storage, scope, async () => {
    throw new Error('invalid starting sample');
  }), /invalid starting sample/);
  const active = await storage.observe(scope, lease.entry.id);
  assert.equal(active.kind, 'registered');
  assert.equal(active.inactiveAt, null);
  assert.equal(managedTempSweepEligibility(active, 'normal', now, policy), 'skip');
  const initial = await prepareManagedTempSweepScope(storage, scope);
  const after = await sampleManagedTempVolume(scope);
  assert.equal(sameManagedTempVolume(initial, after), true);
  assert.equal(sameManagedTempVolume(initial, { ...after, mount: 'other' }), false);
  const orphan = await storage.observe(scope, lease.entry.id);
  assert.equal(orphan.kind, 'registered');
  assert.deepEqual(orphan.inactiveAt, now);
  assert.equal(managedTempSweepEligibility(orphan, 'normal', clock(100 + policy.retentionMs.scratch - 1), policy), 'skip');
  assert.equal(managedTempSweepEligibility(orphan, 'normal', clock(100 + policy.retentionMs.scratch), policy), 'registered');
  const loose = await storage.observe(scope, 'loose');
  assert.equal(managedTempSweepEligibility(loose, 'normal', now, policy), 'skip');
  assert.equal(managedTempSweepEligibility(loose, 'pressure', now, policy), 'needs-stability');
});

test('released retention across a reboot starts a fresh proven interval while preserving completion evidence', async t => {
  const { scope, authority } = await fixture(t);
  const actor = currentManagedTempOwner();
  const completion = clock(100);
  let now = completion;
  const storage = new ManagedTempOwnership(authority, { leaseMs: 20, clock: () => now });
  const lease = await storage.allocate(scope, 'scratch', actor);
  await storage.release(lease.leaseId, actor);
  const policy = managedTempSweepPolicy({});
  now = clock(90_000_000, nextBoot);
  const fromPreviousBoot = await storage.observe(scope, lease.entry.id);
  assert.equal(managedTempSweepEligibility(fromPreviousBoot, 'pressure', now, policy), 'skip');
  await prepareManagedTempSweepScope(storage, scope);
  const refreshed = await storage.observe(scope, lease.entry.id);
  assert.equal(refreshed.kind, 'registered');
  assert.deepEqual(refreshed.inactiveAt, completion);
  assert.deepEqual(refreshed.retentionAnchor, now);
  assert.equal(managedTempSweepEligibility(refreshed, 'pressure', clock(now.wallMs + policy.retentionMs.scratch - 1, nextBoot), policy), 'skip');
  assert.equal(managedTempSweepEligibility(refreshed, 'pressure', clock(now.wallMs + policy.retentionMs.scratch, nextBoot), policy), 'registered');
});

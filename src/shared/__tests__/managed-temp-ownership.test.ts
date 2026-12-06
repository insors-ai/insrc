import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, readdir, rename, rm, stat, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { promisify } from 'node:util';
import { initializeManagedTempAuthority, openManagedTempAuthority } from '../managed-temp-authority.js';
import {
  currentManagedTempClock, currentManagedTempOwner, managedTempInactiveElapsed, ManagedTempOwnership, observeManagedTempOwner, TempBusyError, TempOwnershipError,
} from '../managed-temp-ownership.js';
import type { TempInactivityAnchor } from '../managed-temp-ownership.js';
import { readProcessIdentity } from '../daemon-process.js';

const execute = promisify(execFile);
const boot = '01234567-89ab-cdef-0123-456789abcdef';
const anchor = (ms: number): TempInactivityAnchor => ({ boot, wallMs: ms, uptimeMs: ms });

test('native ownership observations retain a boot-scoped process incarnation and comparable clock', () => {
  const before = currentManagedTempClock();
  const owner = currentManagedTempOwner();
  const after = currentManagedTempClock();
  assert.equal(owner.pid, process.pid);
  assert.ok(owner.identity.startsWith(`${process.platform}:${before.boot}:`));
  assert.deepEqual(currentManagedTempOwner(), owner);
  assert.equal(observeManagedTempOwner(owner), 'live');
  assert.equal(observeManagedTempOwner({ ...owner, identity: owner.identity + '-replaced' }), 'replaced');
  assert.equal(before.boot, after.boot);
  assert.ok(managedTempInactiveElapsed(before, after) !== undefined);
});

async function setup(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'insrc-temp-lease-test-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const checkout = join(root, 'checkout'), payload = join(root, 'payload'), state = join(root, 'state');
  await mkdir(checkout, { mode: 0o700 });
  await mkdir(payload, { mode: 0o700 });
  const authority = await initializeManagedTempAuthority(payload, state);
  const scope = await authority.resolve(checkout);
  const registryPath = join(state, 'scopes', scope.projectKey, 'entries.json');
  const registry = async () => JSON.parse(await readFile(registryPath, 'utf8')) as {
    version: number;
    revision: number;
    claims?: object[];
    entries: {
      id: string; state: string; retentionClass: string; inactiveAt: TempInactivityAnchor | null; pinned: boolean;
      launches?: { id: string; monitor: object | null; settled: boolean; protocol?: number; arm?: string | null }[];
    }[];
  };
  return { authority, scope, state, checkout, registry, registryPath };
}

function legacyRegistry(registry: Awaited<ReturnType<Awaited<ReturnType<typeof setup>>['registry']>>, version: 1 | 2) {
  return {
    ...registry, version,
    entries: registry.entries.map(entry => ({
      ...entry,
      launches: entry.launches?.map(({ id, monitor, settled }) => ({ id, monitor, settled })),
    })),
  };
}

test('expired and uncertain owners remain protected and PID reuse cannot renew a stale lease', async t => {
  const f = await setup(t);
  const owner = { pid: process.pid, identity: 'birth-original' };
  let observed: string | undefined | Error = owner.identity;
  let time = anchor(100);
  const readOwner = () => {
    if (observed instanceof Error) throw observed;
    return observed;
  };
  const storage = new ManagedTempOwnership(f.authority, { leaseMs: 20, readOwner, clock: () => time });
  const lease = await storage.allocate(f.scope, 'cache', owner);
  assert.equal(lease.expiresAt, 120);
  time = anchor(130);
  await storage.observeInactivity(f.scope);
  assert.equal((await f.registry()).entries[0]?.state, 'active');
  const renewed = await storage.renew(lease.leaseId, owner);
  assert.equal(renewed.expiresAt, 150);
  observed = new Error('identity probe unavailable');
  assert.equal(observeManagedTempOwner(owner, readOwner), 'unknown');
  await assert.rejects(storage.renew(lease.leaseId, owner), TempOwnershipError);
  await storage.observeInactivity(f.scope);
  assert.equal((await f.registry()).entries[0]?.inactiveAt, null);

  observed = 'birth-reused';
  assert.equal(observeManagedTempOwner(owner, readOwner), 'replaced');
  await assert.rejects(storage.renew(lease.leaseId, { ...owner, identity: observed }), TempOwnershipError);
  await storage.observeInactivity(f.scope);
  assert.deepEqual((await f.registry()).entries[0]?.inactiveAt, time);
  assert.equal((await f.registry()).entries[0]?.state, 'orphaned');
  const second = await storage.allocate(f.scope, 'scratch', { ...owner, identity: observed });
  observed = undefined;
  assert.equal(observeManagedTempOwner(owner, readOwner), 'absent');
  time = anchor(140);
  await storage.observeInactivity(f.scope);
  assert.deepEqual((await f.registry()).entries.find(e => e.id === second.entry.id)?.inactiveAt, time);
});

test('duplicate release keeps the first completion and retention class across reopens and clock rollback', async t => {
  const f = await setup(t);
  const owner = currentManagedTempOwner();
  let time = anchor(140);
  const options = { leaseMs: 20, clock: () => time };
  const first = new ManagedTempOwnership(f.authority, options);
  const lease = await first.allocate(f.scope, 'evidence', owner);
  await first.release(lease.leaseId, owner);
  const published = await f.registry();
  time = anchor(130);
  const reopened = new ManagedTempOwnership(await openManagedTempAuthority(f.state), options);
  await reopened.release(lease.leaseId, owner);
  assert.deepEqual(await f.registry(), published);
  assert.equal(published.entries[0]?.retentionClass, 'evidence');
  assert.deepEqual(published.entries[0]?.inactiveAt, anchor(140));
  assert.equal(managedTempInactiveElapsed(anchor(140), time), undefined);
  assert.equal(managedTempInactiveElapsed(anchor(140), { ...anchor(180), uptimeMs: 150 }), 10);
  assert.equal(managedTempInactiveElapsed(anchor(140), { ...anchor(180), boot: 'another boot' }), undefined);
});

test('released and orphaned entries wait a complete proven interval after a boot change', async t => {
  const f = await setup(t);
  const actor = currentManagedTempOwner();
  let identity: string | undefined = actor.identity;
  let time = anchor(100);
  const options = { leaseMs: 20, clock: () => time, readOwner: () => identity };
  const storage = new ManagedTempOwnership(f.authority, options);
  const released = await storage.allocate(f.scope, 'scratch', actor);
  await storage.release(released.leaseId, actor);
  const orphaned = await storage.allocate(f.scope, 'scratch', actor);
  identity = undefined;
  time = anchor(200);
  await storage.observeInactivity(f.scope);
  const first = await f.registry();
  assert.deepEqual(first.entries.map(entry => entry.state), ['released', 'orphaned']);
  time = { boot: '11111111-2222-3333-4444-555555555555', uptimeMs: 200, wallMs: 10_000_000 };
  const observedAt = time;
  const reopened = new ManagedTempOwnership(await openManagedTempAuthority(f.state), options);
  for (const lease of [released, orphaned]) {
    const observation = await reopened.observe(f.scope, lease.entry.id);
    assert.equal(observation.kind, 'registered');
    assert.ok(observation.retentionAnchor);
    assert.equal(managedTempInactiveElapsed(observation.retentionAnchor, time), undefined);
  }
  await reopened.observeInactivity(f.scope);
  const bootRevision = (await f.registry()).revision;
  const hour = 3_600_000;
  time = { ...time, uptimeMs: time.uptimeMs + hour - 1, wallMs: time.wallMs + hour - 1 };
  await reopened.observeInactivity(f.scope);
  assert.equal((await f.registry()).revision, bootRevision);
  const reopenedAgain = new ManagedTempOwnership(await openManagedTempAuthority(f.state), options);
  for (const lease of [released, orphaned]) {
    const observation = await reopenedAgain.observe(f.scope, lease.entry.id);
    assert.equal(observation.kind, 'registered');
    assert.deepEqual(observation.inactiveAt, first.entries.find(entry => entry.id === lease.entry.id)?.inactiveAt);
    assert.deepEqual(observation.retentionAnchor, observedAt);
    assert.equal(managedTempInactiveElapsed(observation.retentionAnchor, time), hour - 1);
    assert.equal(managedTempInactiveElapsed(observation.retentionAnchor,
      { ...time, uptimeMs: time.uptimeMs + 1, wallMs: time.wallMs + 1 }), hour);
  }
});

test('allocation failure after reservation returns no path and leaves a protected record', async t => {
  const f = await setup(t);
  const storage = new ManagedTempOwnership(f.authority, {
    leaseMs: 20,
    atAllocationBoundary(stage) {
      if (stage === 'reservation-durable') throw new Error('write interrupted');
    },
  });
  await assert.rejects(storage.allocate(f.scope, 'scratch', currentManagedTempOwner()), /write interrupted/);
  const { entries } = await f.registry();
  assert.equal(entries.length, 1);
  assert.equal(entries[0]?.state, 'allocating');
  await assert.rejects(stat(join(f.scope.root, entries[0]!.id)), { code: 'ENOENT' });
});

test('a process exit after creating the payload keeps the pending reservation through restart', async t => {
  const f = await setup(t);
  const authorityUrl = new URL('../managed-temp-authority.js', import.meta.url).href;
  const ownershipUrl = new URL('../managed-temp-ownership.js', import.meta.url).href;
  await assert.rejects(execute(process.execPath, [
    '--import', 'tsx', '--input-type=module', '--eval',
    `const { openManagedTempAuthority } = await import(process.argv[1]);
     const { ManagedTempOwnership, currentManagedTempOwner } = await import(process.argv[2]);
     const authority = await openManagedTempAuthority(process.argv[3]);
     const scope = await authority.resolve(process.argv[4]);
     const ownership = new ManagedTempOwnership(authority, {
       leaseMs: 10,
       atAllocationBoundary(stage) { if (stage === 'payload-created') process.exit(23); },
     });
     const lease = await ownership.allocate(scope, 'scratch', currentManagedTempOwner());
     process.stdout.write(lease.entry.path);`,
    authorityUrl, ownershipUrl, f.state, f.checkout,
  ]), { code: 23, stdout: '' });
  const before = await f.registry();
  assert.equal(before.entries[0]?.state, 'allocating');
  const interruptedId = before.entries[0]!.id;
  assert.ok((await stat(join(f.scope.root, interruptedId))).isDirectory());

  const recovered = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 20 });
  await recovered.observeInactivity(f.scope);
  assert.deepEqual(await f.registry(), before);
  const next = await recovered.allocate(f.scope, 'cache', currentManagedTempOwner());
  assert.notEqual(next.entry.id, interruptedId);
  const after = await f.registry();
  assert.equal(after.entries.find(e => e.id === interruptedId)?.inactiveAt, null);
  assert.equal(after.entries.find(e => e.id === interruptedId)?.state, 'allocating');
});

test('a missing scope registry does not adopt an existing payload directory', async t => {
  const f = await setup(t);
  const ownership = new ManagedTempOwnership(f.authority, { leaseMs: 100 });
  const owner = currentManagedTempOwner();
  const lease = await ownership.allocate(f.scope, 'scratch', owner);
  await unlink(f.registryPath);
  await assert.rejects(ownership.allocate(f.scope, 'cache', owner), /no verified registry/);
  assert.deepEqual(await readdir(f.scope.root), [lease.entry.id]);
});

test('omitted claim or launch metadata keeps both legacy and current scopes uncertain', async t => {
  const f = await setup(t);
  const storage = new ManagedTempOwnership(f.authority, { leaseMs: 100 });
  const owner = currentManagedTempOwner();
  const cache = await storage.allocate(f.scope, 'cache', owner);
  await storage.release(cache.leaseId, owner);
  const scratch = await storage.allocate(f.scope, 'scratch', owner);
  await storage.reserveLaunch(scratch.leaseId, owner);
  const observation = await storage.observe(f.scope, cache.entry.id);
  assert.equal(observation.kind, 'registered');
  assert.equal((await storage.compareAndClaim(observation)).kind, 'granted');
  const complete = await f.registry();

  for (const version of [1, 2, 3] as const) {
    for (const missing of ['claims', 'launches']) {
      const incomplete = structuredClone(version === 3 ? complete : legacyRegistry(complete, version));
      if (missing === 'claims') delete incomplete.claims;
      else {
        const entry = incomplete.entries.find(entry => entry.id === scratch.entry.id);
        assert.ok(entry?.launches?.length);
        delete entry.launches;
      }
      const serialized = JSON.stringify(incomplete);
      await writeFile(f.registryPath, serialized);
      assert.equal((await storage.observe(f.scope, cache.entry.id)).kind, 'uncertain');
      assert.equal((await storage.compareAndClaim(observation)).kind, 'blocked');
      await assert.rejects(storage.release(scratch.leaseId, owner));
      await assert.rejects(storage.allocate(f.scope, 'scratch', owner));
      assert.equal(await readFile(f.registryPath, 'utf8'), serialized);
    }
  }
});

test('a complete legacy scope migrates once with its claim and unresolved launch intact', async t => {
  const f = await setup(t);
  const storage = new ManagedTempOwnership(f.authority, { leaseMs: 100 });
  const owner = currentManagedTempOwner();
  const cache = await storage.allocate(f.scope, 'cache', owner);
  await storage.release(cache.leaseId, owner);
  const scratch = await storage.allocate(f.scope, 'scratch', owner);
  await storage.reserveLaunch(scratch.leaseId, owner);
  const before = await storage.observe(f.scope, cache.entry.id);
  assert.equal(before.kind, 'registered');
  assert.equal((await storage.compareAndClaim(before)).kind, 'granted');
  const legacy = legacyRegistry(await f.registry(), 1);
  await writeFile(f.registryPath, JSON.stringify(legacy));

  const reopened = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 100 });
  assert.equal((await f.registry()).version, 1);
  const current = await reopened.observe(f.scope, cache.entry.id);
  assert.equal(current.kind, 'registered');
  assert.deepEqual(await f.registry(), {
    ...legacy, version: 3, revision: legacy.revision + 1,
    entries: legacy.entries.map(entry => ({
      ...entry,
      launches: entry.launches?.map(launch => ({ ...launch, protocol: 1, arm: null })),
    })),
  });
  assert.equal((await reopened.compareAndClaim(current)).kind, 'protected');
  await assert.rejects(reopened.release(scratch.leaseId, owner), /launch remains protected/);
  assert.equal((await f.registry()).revision, legacy.revision + 1);
});

test('release preserves durable evidence holds and rejects a stale or unverified retirement', async t => {
  const f = await setup(t);
  const owner = currentManagedTempOwner();
  const storage = new ManagedTempOwnership(f.authority, { leaseMs: 50, clock: () => anchor(100) });
  const lease = await storage.allocate(f.scope, 'evidence', owner);
  const { id } = lease.entry;
  const first = await storage.pin(f.scope, id, owner);
  assert.deepEqual(await storage.pin(f.scope, id, owner), first);
  await storage.release(lease.leaseId, owner);
  const reopened = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 50, clock: () => anchor(180) });
  const held = (await f.registry()).entries[0];
  assert.ok(held);
  assert.equal(held.pinned, true);
  assert.equal(held.retentionClass, 'evidence');
  assert.deepEqual(held.inactiveAt, anchor(100));
  const other = spawn(process.execPath, ['-e', 'process.stdout.write("ready"); setInterval(() => {}, 1000)'], { stdio: ['ignore', 'pipe', 'ignore'] });
  const exited = once(other, 'exit');
  try {
    await once(other.stdout, 'data');
    assert.ok(other.pid);
    const identity = readProcessIdentity(other.pid);
    assert.ok(identity);
    const authenticatedActor = { pid: identity.pid, identity: identity.startedAt };
    await assert.rejects(reopened.pin(f.scope, id, authenticatedActor), /Only the existing evidence holder/);
    await assert.rejects(reopened.retirePin(f.scope, id,
      { ...first, retirementToken: 'f38ca538-7410-4ac7-a6fb-b54b52876188' }, 'published', authenticatedActor),
    /not authorized/);
  } finally {
    other.kill();
    await exited;
  }
  assert.equal((await f.registry()).entries[0]?.pinned, true);
  await reopened.retirePin(f.scope, id, first, 'published', owner);
  const ordinary = (await f.registry()).entries[0];
  assert.equal(ordinary?.pinned, false);
  assert.deepEqual(ordinary?.inactiveAt, held.inactiveAt);
  assert.ok(ordinary?.inactiveAt);
  assert.equal(managedTempInactiveElapsed(ordinary.inactiveAt, anchor(180)), 80);
  const next = await reopened.pin(f.scope, id, owner);
  assert.ok(next.generation > first.generation);
  await assert.rejects(reopened.retirePin(f.scope, id, first, 'published', owner), /generation changed/);
  assert.equal((await f.registry()).entries[0]?.pinned, true);
});

test('evidence holds share the guarded scope revision and reject overlapping cleanup fences', async t => {
  const f = await setup(t);
  const owner = currentManagedTempOwner();
  const storage = new ManagedTempOwnership(f.authority, { leaseMs: 50, clock: () => anchor(100) });
  const evidence = await storage.allocate(f.scope, 'evidence', owner);
  const scratch = await storage.allocate(f.scope, 'scratch', owner);
  const { id } = evidence.entry;
  await assert.rejects(storage.pin(f.scope, scratch.entry.id, owner), TempOwnershipError);
  await storage.release(evidence.leaseId, owner);
  const before = await f.registry();

  const target = id;
  const observation = await storage.observe(f.scope, target);
  assert.equal(observation.kind, 'registered');
  const peer = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 50 });
  const [pin, fence] = await Promise.allSettled([
    storage.pin(f.scope, id, owner),
    peer.compareAndClaim(observation),
  ]);
  const result = await f.registry();
  assert.equal(result.revision, before.revision + 1);
  if (pin.status === 'fulfilled') {
    assert.equal(result.entries[0]?.pinned, true);
    assert.ok(fence.status === 'fulfilled' && (fence.value.kind === 'stale' || fence.value.kind === 'blocked'));
    const pinnedObservation = await peer.observe(f.scope, target);
    assert.equal(pinnedObservation.kind, 'registered');
    assert.equal((await peer.compareAndClaim(pinnedObservation)).kind, 'protected');
    await storage.retirePin(f.scope, id, pin.value, 'no-longer-required', owner);
    assert.equal((await peer.compareAndClaim(pinnedObservation)).kind, 'stale');
    assert.deepEqual((await f.registry()).entries[0]?.inactiveAt, before.entries[0]?.inactiveAt);
  } else {
    assert.ok(pin.reason instanceof TempBusyError);
    assert.ok(fence.status === 'fulfilled' && fence.value.kind === 'granted');
    assert.equal(result.entries[0]?.pinned, false);
    await assert.rejects(storage.pin(f.scope, id, owner), TempBusyError);
  }
});

test('cleanup distinguishes registered and unregistered paths and rejects stale registration or renewal revisions', async t => {
  const f = await setup(t);
  const owner = currentManagedTempOwner();
  let time = anchor(100);
  const storage = new ManagedTempOwnership(f.authority, { leaseMs: 50, clock: () => time });
  assert.deepEqual(await f.authority.listScopes(), { scopes: [], faults: [] });
  const first = await storage.allocate(f.scope, 'scratch', owner);
  assert.deepEqual(await f.authority.listScopes(), { scopes: [f.scope], faults: [] });
  const live = await storage.observe(f.scope, first.entry.id);
  assert.equal(live.kind, 'registered');
  assert.equal((await storage.compareAndClaim(live)).kind, 'protected');
  time = anchor(120);
  await storage.renew(first.leaseId, owner);
  assert.equal((await storage.compareAndClaim(live)).kind, 'stale');
  const unknown = 'unregistered';
  await mkdir(join(f.scope.root, unknown), { mode: 0o700 });
  const absent = await storage.observe(f.scope, unknown);
  assert.equal(absent.kind, 'proven-absent');
  const daemon = await f.authority.daemonScope();
  await storage.allocate(daemon, 'scratch', owner);
  assert.equal((await f.authority.listScopes()).scopes.length, 2);
  await storage.allocate(f.scope, 'cache', owner);
  assert.equal((await storage.compareAndClaim(absent)).kind, 'stale');
  await unlink(f.registryPath);
  assert.equal((await storage.observe(f.scope, unknown)).kind, 'uncertain');
  assert.deepEqual(await f.authority.listScopes(), {
    scopes: [daemon],
    faults: [{ scopeKey: f.scope.projectKey, reason: 'Managed temp scope registry is incomplete' }],
  });
});

test('a corrupt scope is reported without hiding a healthy scope or weakening its own protection', async t => {
  const f = await setup(t);
  const owner = currentManagedTempOwner();
  const ownership = new ManagedTempOwnership(f.authority, { leaseMs: 50 });
  const healthy = await f.authority.daemonScope();
  const healthyLease = await ownership.allocate(healthy, 'scratch', owner);
  const corruptLease = await ownership.allocate(f.scope, 'scratch', owner);
  await ownership.release(healthyLease.leaseId, owner);
  await writeFile(f.registryPath, '{incomplete');
  const result = await f.authority.listScopes();
  assert.deepEqual(result.scopes, [healthy]);
  assert.equal(result.faults[0]?.scopeKey, f.scope.projectKey);
  assert.match(result.faults[0].reason, /unreadable or invalid/);
  assert.equal((await ownership.observe(f.scope, corruptLease.entry.id)).kind, 'uncertain');
  const observation = await ownership.observe(healthy, healthyLease.entry.id);
  assert.equal(observation.kind, 'registered');
  assert.equal((await ownership.compareAndClaim(observation)).kind, 'granted');

  await writeFile(join(f.state, 'binding.json'), '{incomplete');
  await assert.rejects(f.authority.listScopes());
});

test('registration and renewal compete with claims on the same managed target', async t => {
  const f = await setup(t);
  const owner = currentManagedTempOwner();
  let time = anchor(100);
  const writer = new ManagedTempOwnership(f.authority, { leaseMs: 50, clock: () => time });
  const sweeper = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 50 });
  const active = await writer.allocate(f.scope, 'scratch', owner);
  const renewable = await sweeper.observe(f.scope, active.entry.id);
  assert.equal(renewable.kind, 'registered');
  time = anchor(120);
  const [renewed, liveClaim] = await Promise.allSettled([
    writer.renew(active.leaseId, owner), sweeper.compareAndClaim(renewable),
  ]);
  assert.ok(liveClaim.status === 'fulfilled' && liveClaim.value.kind !== 'granted');
  if (renewed.status === 'rejected') {
    assert.ok(renewed.reason instanceof TempBusyError);
    assert.equal((await writer.renew(active.leaseId, owner)).expiresAt, 170);
  } else {
    assert.equal(renewed.value.expiresAt, 170);
  }
  assert.equal((await sweeper.compareAndClaim(renewable)).kind, 'stale');

  const stagedId = randomUUID();
  await mkdir(join(f.scope.root, stagedId), { mode: 0o700 });
  const absent = await sweeper.observe(f.scope, stagedId);
  assert.equal(absent.kind, 'proven-absent');
  const [registered, claim] = await Promise.allSettled([
    writer.registerExisting(f.scope, stagedId, 'cache', owner), sweeper.compareAndClaim(absent),
  ]);
  assert.equal(claim.status, 'fulfilled');
  if (registered.status === 'fulfilled') {
    assert.equal(registered.value.entry.id, stagedId);
    assert.notEqual(claim.value.kind, 'granted');
    const observed = await sweeper.observe(f.scope, stagedId);
    assert.equal(observed.kind, 'registered');
    assert.equal((await sweeper.compareAndClaim(observed)).kind, 'protected');
  } else {
    assert.ok(registered.reason instanceof TempBusyError);
    assert.equal(claim.value.kind, 'granted');
    await assert.rejects(writer.registerExisting(f.scope, stagedId, 'cache', owner), TempBusyError);
    assert.equal((await sweeper.observe(f.scope, stagedId)).kind, 'proven-absent');
  }
});

test('symlinks, recorded mount boundaries and replaced roots cannot grant deletion claims', async t => {
  const f = await setup(t);
  const owner = currentManagedTempOwner();
  const storage = new ManagedTempOwnership(f.authority, { leaseMs: 2000 });
  const lease = await storage.allocate(f.scope, 'scratch', owner);
  await storage.release(lease.leaseId, owner);
  await symlink(f.checkout, join(f.scope.root, 'alias'));
  assert.equal((await storage.observe(f.scope, 'alias')).kind, 'uncertain');
  assert.equal((await storage.observe(f.scope, '../outside')).kind, 'uncertain');
  const before = await storage.observe(f.scope, lease.entry.id);
  assert.equal(before.kind, 'registered');
  const mounted = new ManagedTempOwnership(f.authority, {
    leaseMs: 2000,
    readMounts: () => `41 40 0:1 / ${lease.entry.path}/nested rw - tmpfs tmpfs rw\n`,
  });
  assert.equal((await mounted.observe(f.scope, lease.entry.id)).kind, 'uncertain');
  assert.equal((await mounted.compareAndClaim(before)).kind, 'blocked');
  await rename(f.scope.root, `${f.scope.root}-moved`);
  await mkdir(f.scope.root, { mode: 0o700 });
  assert.equal((await storage.compareAndClaim(before)).kind, 'blocked');
});

test('authority exhaustion blocks a claim while exhausted payload writes leave metadata fencing available', async t => {
  const f = await setup(t);
  const owner = currentManagedTempOwner();
  const space = Object.assign(new Error('controlled ENOSPC'), { code: 'ENOSPC' });
  const storage = new ManagedTempOwnership(f.authority, { leaseMs: 2000 });
  const lease = await storage.allocate(f.scope, 'cache', owner);
  await storage.release(lease.leaseId, owner);
  const fullPayload = new ManagedTempOwnership(f.authority, {
    leaseMs: 2000,
    atAllocationBoundary(stage) { if (stage === 'reservation-durable') throw space; },
  });
  await assert.rejects(fullPayload.allocate(f.scope, 'scratch', owner), { code: 'ENOSPC' });
  const observation = await fullPayload.observe(f.scope, lease.entry.id);
  assert.equal(observation.kind, 'registered');
  const fullAuthority = new ManagedTempOwnership(f.authority, {
    leaseMs: 2000,
    beforeClaimCommit() { throw space; },
  });
  assert.deepEqual(await fullAuthority.compareAndClaim(observation),
    { kind: 'blocked', reason: 'Managed temp authority cannot persist claim: ENOSPC' });
  const granted = await fullPayload.compareAndClaim(observation);
  assert.equal(granted.kind, 'granted');
  await fullPayload.settleClaim(granted.claimId, 'unchanged');
  assert.equal((await fullPayload.observe(f.scope, lease.entry.id)).kind, 'registered');
});

test('a restarted worker discovers a claim after the original worker exits without reporting it', async t => {
  const f = await setup(t);
  const owner = currentManagedTempOwner();
  const storage = new ManagedTempOwnership(f.authority, { leaseMs: 2000 });
  const lease = await storage.allocate(f.scope, 'evidence', owner);
  await storage.release(lease.leaseId, owner);
  const authorityUrl = new URL('../managed-temp-authority.js', import.meta.url).href;
  const ownershipUrl = new URL('../managed-temp-ownership.js', import.meta.url).href;
  await assert.rejects(execute(process.execPath, [
    '--import', 'tsx', '--input-type=module', '--eval',
    `const { openManagedTempAuthority } = await import(process.argv[1]);
     const { ManagedTempOwnership } = await import(process.argv[2]);
     const authority = await openManagedTempAuthority(process.argv[3]);
     const storage = new ManagedTempOwnership(authority, { leaseMs: 2000 });
     const scope = await authority.resolve(process.argv[4]);
     const result = await storage.compareAndClaim(await storage.observe(scope, process.argv[5]));
     process.exit(result.kind === 'granted' ? 23 : 24);`,
    authorityUrl, ownershipUrl, f.state, f.checkout, lease.entry.id,
  ]), { code: 23, stdout: '' });
  const restarted = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 2000 });
  const [prior] = await restarted.listCleanupClaims(f.scope);
  assert.equal(prior?.target, lease.entry.id);
  assert.ok(prior.claimant);
  assert.notEqual(prior.claimant.pid, owner.pid);
  const observed = await restarted.observe(f.scope, lease.entry.id);
  assert.equal(observed.kind, 'registered');
  assert.equal((await restarted.compareAndClaim(observed)).kind, 'protected');
  await restarted.settleClaim(prior.claimId, 'unresolved');
  await assert.rejects(restarted.pin(f.scope, lease.entry.id, owner), TempBusyError);
  await restarted.settleClaim(prior.claimId, 'unchanged');
  assert.deepEqual(await restarted.listCleanupClaims(f.scope), []);
});

test('an interrupted quarantine retains the fence until exact verified removal', async t => {
  const f = await setup(t);
  const owner = currentManagedTempOwner();
  const storage = new ManagedTempOwnership(f.authority, { leaseMs: 2000 });
  const lease = await storage.allocate(f.scope, 'evidence', owner);
  await storage.release(lease.leaseId, owner);
  const observed = await storage.observe(f.scope, lease.entry.id);
  assert.equal(observed.kind, 'registered');
  const granted = await storage.compareAndClaim(observed);
  assert.equal(granted.kind, 'granted');
  const [claim] = await storage.listCleanupClaims(f.scope);
  assert.equal(claim?.claimId, granted.claimId);
  assert.equal(claim.quarantineTarget, granted.quarantineTarget);
  const quarantine = join(f.scope.root, claim.quarantineTarget);
  await rename(lease.entry.path, quarantine);
  assert.equal((await storage.observe(f.scope, claim.quarantineTarget)).kind, 'uncertain');

  const completion = { kind: 'removed' as const, receipt: 'fixture removal receipt' };
  await assert.rejects(storage.settleClaim(claim.claimId, completion), /no verified removal receipt/);
  await assert.rejects(storage.settleClaim(claim.claimId, 'unchanged'), /does not match/);
  const resumed = new ManagedTempOwnership(await openManagedTempAuthority(f.state), {
    leaseMs: 2000,
    async verifyRemovalReceipt(candidate, receipt) {
      assert.deepEqual(candidate, claim);
      return receipt === completion.receipt;
    },
  });
  await assert.rejects(resumed.settleClaim(claim.claimId, completion), /does not match/);
  assert.deepEqual(await resumed.listCleanupClaims(f.scope), [claim]);
  await rm(quarantine, { recursive: true });
  await assert.rejects(resumed.settleClaim(claim.claimId, { ...completion, receipt: 'another claim receipt' }), /no verified removal receipt/);
  await resumed.settleClaim(claim.claimId, completion);
  assert.deepEqual(await resumed.listCleanupClaims(f.scope), []);
  assert.equal((await f.registry()).entries.length, 0);
});

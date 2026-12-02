import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, readdir, rm, stat, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { promisify } from 'node:util';
import { initializeManagedTempAuthority, openManagedTempAuthority } from '../managed-temp-authority.js';
import {
  currentManagedTempOwner, managedTempInactiveElapsed, ManagedTempOwnership, observeManagedTempOwner, TempBusyError, TempOwnershipError,
} from '../managed-temp-ownership.js';
import type { TempInactivityAnchor } from '../managed-temp-ownership.js';
import { readProcessIdentity } from '../daemon-process.js';

const execute = promisify(execFile);
const boot = '01234567-89ab-cdef-0123-456789abcdef';
const anchor = (ms: number): TempInactivityAnchor => ({ boot, wallMs: ms, uptimeMs: ms });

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
    revision: number;
    entries: { id: string; state: string; retentionClass: string; inactiveAt: TempInactivityAnchor | null; pinned: boolean }[];
  };
  return { authority, scope, state, checkout, registry, registryPath };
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

  const target = `${id}/report.json`;
  const peer = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 50 });
  const [pin, fence] = await Promise.allSettled([
    storage.pin(f.scope, id, owner),
    peer.reserveCleanupFence(f.scope, target, before.revision),
  ]);
  const result = await f.registry();
  assert.equal(result.revision, before.revision + 1);
  if (pin.status === 'fulfilled') {
    assert.equal(result.entries[0]?.pinned, true);
    assert.ok(fence.status === 'rejected' ? fence.reason instanceof TempBusyError : fence.value === 'stale');
    assert.equal(await peer.reserveCleanupFence(f.scope, target, result.revision), 'protected');
    await storage.retirePin(f.scope, id, pin.value, 'no-longer-required', owner);
    assert.equal(await peer.reserveCleanupFence(f.scope, target, result.revision), 'stale');
    assert.deepEqual((await f.registry()).entries[0]?.inactiveAt, before.entries[0]?.inactiveAt);
  } else {
    assert.ok(pin.reason instanceof TempBusyError);
    assert.deepEqual(fence, { status: 'fulfilled', value: 'recorded' });
    assert.equal(result.entries[0]?.pinned, false);
    await assert.rejects(storage.pin(f.scope, id, owner), TempBusyError);
  }
});

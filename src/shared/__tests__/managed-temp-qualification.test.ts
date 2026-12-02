import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { initializeManagedTempAuthority, openManagedTempAuthority } from '../managed-temp-authority.js';
import { currentManagedTempOwner, ManagedTempOwnership, TempBusyError } from '../managed-temp-ownership.js';
import type { TempEvidenceHold, TempLease } from '../managed-temp-ownership.js';

const execute = promisify(execFile);
const authorityUrl = new URL('../managed-temp-authority.js', import.meta.url).href;
const ownershipUrl = new URL('../managed-temp-ownership.js', import.meta.url).href;
const repository = fileURLToPath(new URL('../../..', import.meta.url));
const fixtureCode = `
  const { openManagedTempAuthority } = await import(process.argv[1]);
  const { currentManagedTempOwner, ManagedTempOwnership } = await import(process.argv[2]);
  const authority = await openManagedTempAuthority(process.argv[3]);
  const scope = await authority.resolve(process.argv[4]);
  const storage = new ManagedTempOwnership(authority, { leaseMs: 1000 });
`;

async function setup(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'insrc-temp-consumers-')));
  const stateRoot = await mkdtemp(join(repository, '.insrc', 'managed-qualification-'));
  t.after(async () => {
    await rm(root, { recursive: true, force: true });
    await rm(stateRoot, { recursive: true, force: true });
  });
  const state = join(stateRoot, 'authority'), checkout = join(root, 'checkout'), payload = join(root, 'payload');
  await mkdir(checkout, { mode: 0o700 });
  await mkdir(payload, { mode: 0o700 });
  const authority = await initializeManagedTempAuthority(payload, state);
  const scope = await authority.resolve(checkout);
  const stateDevice = (await stat(state)).dev, payloadDevice = (await stat(payload)).dev;
  t.diagnostic(`managed-temp qualification devices: authority=${stateDevice}, payload=${payloadDevice}`);
  function child(code: string, ...args: string[]) {
    return ['--import', 'tsx', '--input-type=module', '--eval', fixtureCode + code, authorityUrl, ownershipUrl, state, checkout, ...args];
  }
  return { authority, scope, state, checkout, payload, child };
}

test('separate producer and sweeper processes preserve hold and claim order across restart', async t => {
  const f = await setup(t);
  const { stdout } = await execute(process.execPath, f.child(`
    const { writeFile } = await import('node:fs/promises');
    const { join } = await import('node:path');
    const owner = currentManagedTempOwner();
    const lease = await storage.allocate(scope, 'evidence', owner);
    await writeFile(join(lease.entry.path, 'evidence.txt'), 'producer result', { mode: 0o600 });
    const hold = await storage.pin(scope, lease.entry.id, owner);
    await storage.release(lease.leaseId, owner);
    process.stdout.write(JSON.stringify({ lease, hold }));
  `));
  const { lease, hold } = JSON.parse(stdout) as { lease: TempLease; hold: TempEvidenceHold };
  assert.deepEqual(await f.authority.listScopes(), { scopes: [f.scope], faults: [] });
  const storage = new ManagedTempOwnership(f.authority, { leaseMs: 1000 });
  const held = await storage.observe(f.scope, lease.entry.id);
  assert.equal(held.kind, 'registered');
  assert.equal(held.protectedEntry, true);
  assert.equal((await storage.compareAndClaim(held)).kind, 'protected');
  const current = currentManagedTempOwner();
  await storage.retirePin(f.scope, lease.entry.id, hold, 'published', current);
  const retired = await storage.observe(f.scope, lease.entry.id);
  assert.equal(retired.kind, 'registered');
  assert.deepEqual(retired.inactiveAt, held.inactiveAt);
  assert.equal((await storage.compareAndClaim(held)).kind, 'stale');

  const worker = spawn(process.execPath, f.child(`
    const result = await storage.compareAndClaim(await storage.observe(scope, process.argv[5]));
    if (result.kind !== 'granted') process.exit(24);
    process.stdout.write('granted');
    process.stdin.resume();
    await new Promise(resolve => process.stdin.once('end', resolve));
  `, lease.entry.id), { stdio: ['pipe', 'pipe', 'inherit'] });
  const exited = once(worker, 'exit');
  try {
    const [bytes] = await once(worker.stdout, 'data') as [Buffer];
    assert.equal(bytes.toString('utf8'), 'granted');
    const [liveClaim] = await storage.listCleanupClaims(f.scope);
    assert.ok(liveClaim);
    await assert.rejects(storage.settleClaim(liveClaim.claimId, 'unchanged'), /claimant state is live or uncertain/);
    await assert.rejects(storage.pin(f.scope, lease.entry.id, current), TempBusyError);
    worker.stdin.end();
    await exited;
    const reopened = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 1000 });
    const [claim] = await reopened.listCleanupClaims(f.scope);
    assert.equal(claim?.target, lease.entry.id);
    await reopened.settleClaim(claim.claimId, 'unresolved');
    const stillClaimed = await reopened.observe(f.scope, lease.entry.id);
    assert.equal(stillClaimed.kind, 'registered');
    assert.equal((await reopened.compareAndClaim(stillClaimed)).kind, 'protected');
    await reopened.settleClaim(claim.claimId, 'unchanged');
    assert.equal((await reopened.observe(f.scope, lease.entry.id)).kind, 'registered');
    assert.equal(await readFile(join(lease.entry.path, 'evidence.txt'), 'utf8'), 'producer result');
  } finally {
    if (!worker.stdin.writableEnded) worker.stdin.end();
    await exited;
  }
});

test('separate payload and authority exhaustion preserve the existing target and durable fences', async t => {
  const f = await setup(t);
  const noSpace = Object.assign(new Error('isolated storage exhaustion'), { code: 'ENOSPC' });
  const owner = currentManagedTempOwner();
  const storage = new ManagedTempOwnership(f.authority, { leaseMs: 1000 });
  const lease = await storage.allocate(f.scope, 'cache', owner);
  await storage.release(lease.leaseId, owner);
  const payloadFull = new ManagedTempOwnership(f.authority, {
    leaseMs: 1000,
    atAllocationBoundary(stage) { if (stage === 'reservation-durable') throw noSpace; },
  });
  await assert.rejects(payloadFull.allocate(f.scope, 'scratch', owner), { code: 'ENOSPC' });
  const eligible = await storage.observe(f.scope, lease.entry.id);
  assert.equal(eligible.kind, 'registered');
  const authorityFull = new ManagedTempOwnership(f.authority, {
    leaseMs: 1000,
    beforeClaimCommit() { throw noSpace; },
  });
  assert.deepEqual(await authorityFull.compareAndClaim(eligible), {
    kind: 'blocked', reason: 'Managed temp authority cannot persist claim: ENOSPC',
  });
  assert.deepEqual(await storage.listCleanupClaims(f.scope), []);
  const granted = await payloadFull.compareAndClaim(eligible);
  assert.equal(granted.kind, 'granted');
  const reopened = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 1000 });
  assert.equal((await reopened.listCleanupClaims(f.scope))[0]?.claimId, granted.claimId);
  assert.ok((await stat(lease.entry.path)).isDirectory());
});

test('separately opened consumers classify interrupted, corrupted and replaced scope state as uncertain', async t => {
  const f = await setup(t);
  await assert.rejects(execute(process.execPath, f.child(`
    const interrupted = new ManagedTempOwnership(authority, { leaseMs: 1000, atAllocationBoundary(stage) {
      if (stage === 'payload-created') process.exit(23);
    } });
    await interrupted.allocate(scope, 'scratch', currentManagedTempOwner());
  `)), { code: 23 });
  const path = join(f.state, 'scopes', f.scope.projectKey, 'entries.json');
  const good = await readFile(path);
  const fixture = JSON.parse(good.toString('utf8')) as { entries: { id: string }[] };
  const target = fixture.entries[0]?.id;
  assert.ok(target);
  const storage = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 1000 });
  assert.equal((await storage.observe(f.scope, target)).kind, 'uncertain');

  const unregistered = 'unregistered-entry';
  await mkdir(join(f.scope.root, unregistered), { mode: 0o700 });
  const baseline = await storage.observe(f.scope, unregistered);
  assert.equal(baseline.kind, 'proven-absent');
  try {
    await writeFile(path, '{truncated');
    assert.equal((await storage.observe(f.scope, unregistered)).kind, 'uncertain');
    assert.equal((await storage.compareAndClaim(baseline)).kind, 'blocked');
    const discovery = await f.authority.listScopes();
    assert.deepEqual(discovery.scopes, []);
    assert.equal(discovery.faults[0]?.scopeKey, f.scope.projectKey);
  } finally {
    await writeFile(path, good);
  }
  const displaced = `${f.scope.root}-displaced`;
  await rename(f.scope.root, displaced);
  await symlink(displaced, f.scope.root);
  assert.equal((await storage.observe(f.scope, unregistered)).kind, 'uncertain');
  assert.equal((await storage.compareAndClaim(baseline)).kind, 'blocked');
  assert.ok((await stat(join(displaced, target))).isDirectory());
});

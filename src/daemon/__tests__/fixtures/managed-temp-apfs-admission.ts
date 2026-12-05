import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { initializeManagedTempAuthority, openManagedTempAuthority } from '../../../shared/managed-temp-authority.js';
import { readManagedApfsScope } from '../../../shared/managed-temp-apfs.js';
import { currentManagedTempOwner, ManagedTempOwnership, TempBusyError } from '../../../shared/managed-temp-ownership.js';
import type { ManagedTempCleanupClaim } from '../../../shared/managed-temp-ownership.js';
import { ManagedTempRemoval } from '../../managed-temp-removal.js';
import { sampleManagedTempVolume } from '../../managed-temp-policy.js';
import { readManagedRootPage } from '../../managed-temp-discovery.js';

const fixture = process.argv[2], mode = process.argv[3];
assert.ok(fixture && mode);
const state = join(fixture, 'state');
const authority = mode === 'prepare'
  ? await initializeManagedTempAuthority(join(fixture, 'payload-base'), state)
  : await openManagedTempAuthority(state);
const scope = await authority.resolve(join(fixture, 'project'));
const storage = new ManagedTempOwnership(authority, { leaseMs: 60_000 });
if (mode === 'prepare') {
  process.stdout.write(scope.root + '\n');
} else if (mode === 'admit') {
  const view = await readManagedApfsScope(scope.root, state);
  assert.equal(view.sealed, false);
  assert.equal(view.mutationQualified, false);
  assert.equal(view.binding.quota, '64000000');
  await assert.rejects(storage.provisionDedicatedApfs(scope, { ...view.binding, quota: '64000001' }));
  await assert.rejects(storage.provisionDedicatedApfs(scope, { ...view.binding, containerUuid: randomUUID() }));
  await storage.provisionDedicatedApfs(scope, view.binding);
  await storage.provisionDedicatedApfs(scope, view.binding);
  const registry = JSON.parse(await readFile(join(state, 'scopes', scope.projectKey, 'entries.json'), 'utf8'));
  assert.equal(registry.version, 5);
  assert.deepEqual(registry.apfs, view.binding);
  const owner = currentManagedTempOwner();
  const lease = await storage.allocate(scope, 'cache', owner);
  await writeFile(join(lease.entry.path, 'data'), 'registered claim sentinel');
  for (let i = 0; i < 320; i++) await writeFile(join(lease.entry.path, `batch-${i}`), 'bounded batch payload');
  await storage.release(lease.leaseId, owner);
  const observation = await storage.observe(scope, lease.entry.id);
  assert.equal(observation.kind, 'registered');
  if (observation.kind !== 'registered') throw new Error('Missing APFS registered observation');
  assert.equal((await storage.compareAndClaim(observation)).kind, 'granted');
  const claims = await storage.listCleanupClaims(scope);
  assert.equal(claims.length, 1);
  await writeFile(join(state, 'admission-claim.json'), JSON.stringify(claims[0]), { mode: 0o600, flag: 'wx' });
  const registryPath = join(state, 'scopes', scope.projectKey, 'entries.json');
  const original = await readFile(registryPath);
  try {
    for (const replacement of [{ ...view.binding, quota: '64000001' }, { ...view.binding, containerUuid: randomUUID() },
      { ...view.binding, volumeUuid: randomUUID() }]) {
      const changed = JSON.parse(original.toString('utf8'));
      changed.apfs = replacement;
      await writeFile(registryPath, JSON.stringify(changed));
      await assert.rejects(storage.listCleanupClaims(scope));
      await assert.rejects(storage.allocate(scope, 'scratch', owner));
      assert.equal(JSON.parse(await readFile(registryPath, 'utf8')).claims.length, 1);
    }
  } finally { await writeFile(registryPath, original); }
  assert.deepEqual(await storage.listCleanupClaims(scope), claims);
  assert.equal((await storage.observe(scope, '.fseventsd')).kind, 'uncertain');
  const removal = new ManagedTempRemoval(authority);
  assert.equal(await removal.available(scope, view, view.mount), false);
  assert.equal(await removal.priorActorDrained(), false);
  assert.equal((await sampleManagedTempVolume(scope, view)).mode, 'normal');
  process.stdout.write('PASS: APFS v5 admission binds quota/container and preserves a durable claim without enabling removal\n');
} else if (mode === 'sealed' || mode === 'thawed') {
  const saved = JSON.parse(await readFile(join(state, 'admission-claim.json'), 'utf8')) as ManagedTempCleanupClaim;
  const view = await readManagedApfsScope(scope.root, state);
  assert.equal(view.sealed, mode === 'sealed');
  assert.equal(view.mutationQualified, false);
  assert.deepEqual(await storage.listCleanupClaims(scope), [saved]);
  const catalog = await authority.listScopes();
  assert.deepEqual(catalog.faults, []);
  assert.equal(catalog.dedicatedApfs?.[0]?.scopeKey, scope.projectKey);
  assert.equal(catalog.dedicatedExt4, undefined);
  const page = await readManagedRootPage(state, scope, view);
  assert.ok(page.names.includes(saved.target) || page.names.includes(saved.quarantineTarget));
  assert.equal((await sampleManagedTempVolume(scope, view)).mode, 'normal');
  if (mode === 'sealed') {
    await assert.rejects(storage.allocate(scope, 'scratch', currentManagedTempOwner()), TempBusyError);
  } else {
    assert.equal(await readFile(join(scope.root, saved.target, 'data'), 'utf8'), 'registered claim sentinel');
    const lease = await storage.allocate(scope, 'scratch', currentManagedTempOwner());
    await storage.release(lease.leaseId, currentManagedTempOwner());
  }
  process.stdout.write(`PASS: APFS ${mode} authority reopens the original claim and observes its verified volume\n`);
} else if (mode === 'recover') {
  const saved = JSON.parse(await readFile(join(state, 'admission-claim.json'), 'utf8')) as ManagedTempCleanupClaim;
  const removal = new ManagedTempRemoval(authority, { binary: join(fixture, 'out/bin/insrc-managed-temp-removal'), apfsFixture: true });
  assert.equal(await removal.priorActorDrained(), true);
  assert.equal((await removal.recover(saved, true)).kind, 'removed');
  assert.deepEqual(await removal.storage.listCleanupClaims(scope), []);
  assert.equal((await readManagedApfsScope(scope.root, state)).sealed, true, 'native success cannot reopen writers before durable settlement');
  const retirement = await removal.retireSettled();
  assert.deepEqual(retirement, { retired: 1, faults: [] });
  assert.equal((await readManagedApfsScope(scope.root, state)).sealed, false);
  for (const extension of ['json', 'progress', 'receipt']) {
    await assert.rejects(readFile(join(state, `sweep-removal-${saved.claimId}.${extension}`)), { code: 'ENOENT' });
  }
  const lease = await storage.allocate(scope, 'scratch', currentManagedTempOwner());
  await storage.release(lease.leaseId, currentManagedTempOwner());
  process.stdout.write('PASS: APFS receipt recovery settles the original claim before unsealing and exact record retirement\n');
} else {
  assert.equal(mode, 'unavailable');
  await assert.rejects(storage.listCleanupClaims(scope));
  await assert.rejects(storage.allocate(scope, 'scratch', currentManagedTempOwner()));
  assert.ok(await readFile(join(state, 'admission-claim.json'), 'utf8'));
  process.stdout.write('PASS: unavailable or substituted APFS authority retains its claim and refuses writers\n');
}

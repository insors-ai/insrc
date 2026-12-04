import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { open, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { initializeManagedTempAuthority, openManagedTempAuthority } from '../../../shared/managed-temp-authority.js';
import { currentManagedTempOwner, ManagedTempOwnership } from '../../../shared/managed-temp-ownership.js';
import { managedTempSweepPolicy, sampleManagedTempVolume } from '../../managed-temp-policy.js';
import { ManagedTempRemoval } from '../../managed-temp-removal.js';
import { runManagedTempSweep } from '../../managed-temp-sweep.js';
import { scanManagedTempSubtree } from '../../managed-temp-stability.js';

const stage = process.argv[2];
const state = '/state/authority';
const expected = '07ad1a2673e54fb0aab2a29e8a188ca9';
const replaced = '07ad1a2673e54fb0aab2a29e8a188caa';
const authority = stage === 'prepare'
  ? await initializeManagedTempAuthority('/payload', state)
  : await openManagedTempAuthority(state);
const scope = await authority.resolve('/projects/project');
const removal = new ManagedTempRemoval(authority);
const storage = new ManagedTempOwnership(authority, { leaseMs: 60_000 });
const registryPath = `${state}/scopes/${scope.projectKey}/entries.json`;

if (stage === 'prepare') {
  process.stdout.write(scope.root);
} else if (stage === 'provision') {
  const owner = currentManagedTempOwner();
  await assert.rejects(storage.allocate(scope, 'cache', owner), /filesystem boundary/);
  await assert.rejects(storage.provisionDedicatedExt4(scope, replaced), /bound ext4 volume/);
  const differentAuthority = await initializeManagedTempAuthority('/payload', '/state/unbound');
  const differentStorage = new ManagedTempOwnership(differentAuthority, { leaseMs: 60_000 });
  await assert.rejects(differentStorage.provisionDedicatedExt4(scope, expected), /bound ext4 volume/);
  await storage.provisionDedicatedExt4(scope, expected);
  await storage.provisionDedicatedExt4(scope, expected);
  const { dedicatedExt4 } = await authority.listScopes();
  assert.equal(dedicatedExt4?.[0]?.scopeKey, scope.projectKey);
  const sweep = await runManagedTempSweep({
    authority, removal, policy: managedTempSweepPolicy({}), admitted: async () => true,
    priorNativeDrained: async () => true, stopped: () => false,
    sample: async target => ({
      ...await sampleManagedTempVolume(target),
      ...(target.root === scope.root ? { mode: 'pressure' as const, usedPct: 95 } : { mode: 'normal' as const, usedPct: 20 }),
    }),
  });
  assert.equal(sweep.coverage, 'complete', JSON.stringify(sweep));
  assert.equal(sweep.report?.mode, 'normal');
  assert.equal(sweep.dedicatedExt4?.[0]?.pressurePersists, true);
  assert.equal(sweep.dedicatedExt4?.[0]?.scopeKey, scope.projectKey);
  const lease = await storage.allocate(scope, 'evidence', owner);
  await storage.pin(scope, lease.entry.id, owner);
  const other = await storage.allocate(scope, 'cache', owner);
  await storage.release(other.leaseId, owner);
  const observation = await storage.observe(scope, other.entry.id);
  assert.equal(observation.kind, 'registered');
  const grant = await storage.compareAndClaim(observation);
  assert.equal(grant.kind, 'granted');
  const [claim] = await storage.listCleanupClaims(scope);
  await writeFile('/work/baseline', JSON.stringify({ claim, lease, mount: dedicatedExt4?.[0]?.mount }));
  await writeFile('/work/registry', await readFile(registryPath));
  console.log('PASS: ext4 admission is explicit and policy uses its own filesystem pressure');
} else if (stage === 'clean') {
  const owner = currentManagedTempOwner();
  const entry = await storage.allocate(scope, 'cache', owner);
  const anchor = join(entry.entry.path, 'anchor');
  for (let i = 0; i < 240; i++) writeFileSync(join(entry.entry.path, String(i)), 'managed');
  await writeFile(anchor, 'original');
  await storage.release(entry.leaseId, owner);
  const observation = await removal.storage.observe(scope, entry.entry.id);
  assert.equal(observation.kind, 'registered');
  const volume = await sampleManagedTempVolume(scope);
  const scan = await scanManagedTempSubtree(observation, volume);
  assert.equal(scan.kind, 'complete');
  const writer = await open(anchor, 'r+');
  try {
    const busy = await removal.remove(observation, scan.proof);
    assert.equal(busy.kind, 'unresolved', JSON.stringify(busy));
    assert.match(busy.reason, /writer is busy/);
    assert.equal(await readFile(anchor, 'utf8'), 'original');
    const claim = (await storage.listCleanupClaims(scope)).find(candidate => candidate.claimId === busy.claimId);
    assert.ok(claim);
    await writer.close();
    const directory = await open(entry.entry.path);
    let denied = false;
    let substituted = false;
    const poll = setInterval(() => {
      const mount = readFileSync('/proc/self/mountinfo', 'utf8').split('\n').find(line => line.startsWith(volume.mount + ' '));
      if (mount?.split(' ')[5]?.split(',').includes('ro')) {
        try {
          mkdirSync(`/proc/self/fd/${directory.fd}/injected`);
          substituted = true;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'EROFS') denied = true;
        }
      }
    }, 1);
    try {
      assert.equal(await removal.priorActorDrained(), true);
      const recovered = await removal.recover(claim, true);
      assert.equal(recovered.kind, 'removed', JSON.stringify(recovered));
      assert.ok(denied && !substituted, 'writer mount must block a retained directory handle during native recovery');
      assert.ok(!(await storage.listCleanupClaims(scope)).some(candidate => candidate.claimId === claim.claimId));
      await assert.rejects(readFile(anchor), { code: 'ENOENT' });
    } finally {
      clearInterval(poll);
      await directory.close();
    }
  } finally {
    await writer.close();
  }
  await writeFile('/work/registry', await readFile(registryPath));
  console.log('PASS: deployed broker defers a busy claim and recovers under a kernel-sealed writer mount');
} else if (stage === 'prepare-foreign') {
  const owner = currentManagedTempOwner();
  const lease = await storage.allocate(scope, 'cache', owner);
  await writeFile(join(lease.entry.path, 'file'), 'original');
  await storage.release(lease.leaseId, owner);
  await writeFile('/work/foreign-target', lease.entry.id);
  process.stdout.write(lease.entry.id);
} else if (stage === 'refuse-foreign') {
  const target = await readFile('/work/foreign-target', 'utf8');
  const observation = await storage.observe(scope, target);
  assert.equal(observation.kind, 'registered');
  const scan = await scanManagedTempSubtree(observation, await sampleManagedTempVolume(scope));
  assert.equal(scan.kind, 'complete');
  const result = await removal.remove(observation, scan.proof);
  assert.equal(result.kind, 'unresolved', JSON.stringify(result));
  assert.equal(await readFile(join(scope.root, target, 'file'), 'utf8'), 'original');
  await writeFile('/work/foreign-claim', result.claimId);
} else if (stage === 'finish-foreign') {
  await storage.settleClaim(await readFile('/work/foreign-claim', 'utf8'), 'unchanged');
  await writeFile('/work/registry', await readFile(registryPath));
  console.log('PASS: deployed actor refuses a foreign mount on its private view');
} else {
  const { claim, lease, mount } = JSON.parse(await readFile('/work/baseline', 'utf8'));
  const discovery = await authority.listScopes();
  if (stage === 'reopen') {
    assert.deepEqual(discovery.scopes, [scope]);
    assert.notEqual(discovery.dedicatedExt4?.[0]?.mount, mount);
    assert.deepEqual(await storage.listCleanupClaims(scope), [claim]);
    const evidence = await storage.observe(scope, lease.entry.id);
    assert.equal(evidence.kind, 'registered');
    assert.equal(evidence.protectedEntry, true);
    console.log('PASS: verified ext4 binding, leases, and claims survive remount and authority restart');
  } else {
    assert.deepEqual(discovery.scopes, []);
    assert.equal(discovery.faults[0]?.scopeKey, scope.projectKey);
    await assert.rejects(storage.settleClaim(claim.claimId, 'unchanged'), /ext4 volume|filesystem boundary/);
    if (stage === 'missing') console.log('PASS: missing volume preserves the recorded claim');
    if (stage === 'alias') console.log('PASS: extra writable alias is refused');
    if (stage === 'substitute') console.log('PASS: a substituted ext4 volume cannot settle the original claim');
  }
  assert.deepEqual(await readFile(registryPath), await readFile('/work/registry'));
}

import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { initializeManagedTempAuthority, openManagedTempAuthority } from '../../../shared/managed-temp-authority.js';
import { currentManagedTempOwner, ManagedTempOwnership } from '../../../shared/managed-temp-ownership.js';
import { managedTempSweepPolicy, sampleManagedTempVolume } from '../../managed-temp-policy.js';
import { ManagedTempRemoval } from '../../managed-temp-removal.js';
import { runManagedTempSweep } from '../../managed-temp-sweep.js';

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
    assert.equal((await removal.recover(claim, true)).kind, 'blocked');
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

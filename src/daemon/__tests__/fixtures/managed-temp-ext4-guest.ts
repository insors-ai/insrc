import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { open, readFile, readdir, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { initializeManagedTempAuthority, openManagedTempAuthority } from '../../../shared/managed-temp-authority.js';
import { currentManagedTempOwner, ManagedTempOwnership } from '../../../shared/managed-temp-ownership.js';
import { acknowledgeManagedRootPage, readManagedRootPage } from '../../managed-temp-discovery.js';
import { managedTempSweepPolicy, sampleManagedTempVolume } from '../../managed-temp-policy.js';
import { ManagedTempRemoval } from '../../managed-temp-removal.js';
import { claimPaths } from '../../managed-temp-recovery-records.js';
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

async function largeEntry() {
  const owner = currentManagedTempOwner();
  const lease = await storage.allocate(scope, 'evidence', owner);
  for (let i = 0; i < 320; i++) writeFileSync(join(lease.entry.path, String(i)), 'registered');
  await storage.release(lease.leaseId, owner);
  return lease;
}

async function sweepLarge(pressure = false) {
  return runManagedTempSweep({
    authority, removal, policy: managedTempSweepPolicy({ INSRC_MANAGED_TEMP_EVIDENCE_RETENTION_MS: '1' }),
    admitted: async () => true, priorNativeDrained: () => removal.priorActorDrained(), stopped: () => false,
    sample: async target => {
      const sample = await sampleManagedTempVolume(target);
      return pressure && target.root === scope.root ? { ...sample, mode: 'pressure', usedPct: 95 } : sample;
    },
  });
}

const unregistered = join(scope.root, 'caller-created');

if (stage === 'prepare') {
  process.stdout.write(scope.root);
} else if (stage === 'discovery-first') {
  const candidates = Array.from({ length: 4100 }, () => randomUUID());
  for (const name of candidates) mkdirSync(join(scope.root, name), { mode: 0o700 });
  const volume = await sampleManagedTempVolume(scope);
  const first = await readManagedRootPage(state, scope, volume);
  assert.equal(first.names.length, 4096);
  assert.ok(first.next);
  const firstNames = new Set(first.names);
  const target = candidates.find(name => !firstNames.has(name));
  assert.ok(target);
  const owner = currentManagedTempOwner();
  const lease = await storage.registerExisting(scope, target, 'scratch', owner);
  await storage.release(lease.leaseId, owner);
  assert.equal(await acknowledgeManagedRootPage(state, scope, volume, first, undefined, true), true);
  await writeFile('/work/discovery-first', JSON.stringify(first.names));
  await writeFile('/work/discovery-target', target);
} else if (stage === 'discovery-resume') {
  const volume = await sampleManagedTempVolume(scope);
  const initial = new Set<string>(JSON.parse(await readFile('/work/discovery-first', 'utf8')));
  const last = await readManagedRootPage(state, scope, volume);
  assert.equal(last.complete, true);
  assert.equal(last.priorPartial, true);
  assert.ok(last.names.length > 0 && last.names.length < 16);
  assert.ok(last.names.every(name => !initial.has(name)));
  const directoryNames = await readdir(scope.root);
  assert.deepEqual([...initial, ...last.names].sort(), directoryNames.sort());
  const target = await readFile('/work/discovery-target', 'utf8');
  assert.ok(last.names.includes(target));
  const result = await runManagedTempSweep({
    authority, removal, policy: managedTempSweepPolicy({ INSRC_MANAGED_TEMP_SCRATCH_RETENTION_MS: '1' }),
    admitted: async () => true, priorNativeDrained: () => removal.priorActorDrained(), stopped: () => false,
    sample: async pass => ({ ...await sampleManagedTempVolume(pass), mode: 'normal' }),
  });
  assert.ok(result.faults.some(fault => /directory changed before discovery acknowledgement/.test(fault.reason)), JSON.stringify(result));
  await assert.rejects(readdir(join(scope.root, target)), { code: 'ENOENT' });
  assert.equal(await acknowledgeManagedRootPage(state, scope, volume, last), false);
  const reset = await readManagedRootPage(state, scope, volume);
  assert.equal(reset.discarded, true);
  assert.equal(reset.names.length, 4096);
  console.log('PASS: ext4 discovery seeks past 4096 names across restart and rejects a changed generation');
} else if (stage === 'large-prepare') {
  await storage.provisionDedicatedExt4(scope, expected);
  await writeFile(unregistered, 'unregistered');
  await utimes(unregistered, 0, 0);
  const lease = await largeEntry();
  const writer = await open(join(lease.entry.path, '0'), 'r+');
  try {
    const attempt = await sweepLarge();
    assert.ok(attempt.faults.some(fault => /writer is busy/.test(fault.reason)), JSON.stringify(attempt));
    assert.equal((await readdir(lease.entry.path)).length, 320);
    const claims = await storage.listCleanupClaims(scope);
    assert.equal(claims.length, 1);
    assert.equal(claims[0]?.target, lease.entry.id);
    await writeFile('/work/large', JSON.stringify(claims[0]));
  } finally {
    await writer.close();
  }
  console.log('PASS: a busy writer defers the large registered claim before quarantine');
} else if (stage === 'large-first') {
  const original = JSON.parse(await readFile('/work/large', 'utf8'));
  const attempt = await sweepLarge();
  assert.ok(attempt.faults.some(fault => /verified.*batch/i.test(fault.reason)), JSON.stringify(attempt));
  assert.deepEqual(await storage.listCleanupClaims(scope), [original]);
  assert.equal((await readdir(join(scope.root, original.quarantineTarget))).length, 192);
  await assert.rejects(storage.pin(scope, original.target, currentManagedTempOwner()), /cleanup claim holds/);
  const registry = await readFile(registryPath);
  await assert.rejects(storage.allocate(scope, 'cache', currentManagedTempOwner()), /cannot currently admit writers/);
  assert.deepEqual(await readFile(registryPath), registry);
  await assert.rejects(writeFile(unregistered, 'overwrite'), { code: 'EROFS' });
  await writeFile('/work/large-mount', (await sampleManagedTempVolume(scope)).mount);
  console.log('PASS: one verified batch preserves the claim and excludes pins and writers');
} else if (stage === 'large-substitute') {
  const original = JSON.parse(await readFile('/work/large', 'utf8'));
  const before = await readFile(registryPath);
  assert.equal((await removal.recover(original, true)).kind, 'unresolved');
  assert.deepEqual(await readFile(registryPath), before);
  console.log('PASS: a substitute volume cannot resume or settle a pending batch');
} else if (stage === 'large-resume') {
  const original = JSON.parse(await readFile('/work/large', 'utf8'));
  assert.notEqual((await sampleManagedTempVolume(scope)).mount, await readFile('/work/large-mount', 'utf8'));
  assert.deepEqual(await storage.listCleanupClaims(scope), [original]);
  await assert.rejects(writeFile(unregistered, 'overwrite'), { code: 'EROFS' });
  const pending = await sweepLarge(true);
  assert.equal(pending.dedicatedExt4?.[0]?.pressurePersists, true);
  assert.deepEqual(await storage.listCleanupClaims(scope), [original]);
  assert.equal((await readdir(join(scope.root, original.quarantineTarget))).length, 64);
  await sweepLarge(true);
  assert.deepEqual(await storage.listCleanupClaims(scope), []);
  await assert.rejects(readdir(join(scope.root, original.quarantineTarget)), { code: 'ENOENT' });
  await assert.rejects(readdir(join(scope.root, original.target)), { code: 'ENOENT' });
  const receipt = await readFile(`${state}/sweep-removal-${original.claimId}.receipt`, 'ascii');
  assert.match(receipt, /^REMOVED [a-f0-9]{64}\n$/);
  console.log('PASS: the original claim survives broker restart and settles after bounded batches');
  assert.equal(await readFile(unregistered, 'utf8'), 'unregistered');
  await writeFile(unregistered, 'unregistered');
  console.log('PASS: the pressure sweep preserves unregistered payloads during registered cleanup');
} else if (stage === 'interrupt-retirement') {
  const settled = JSON.parse(await readFile('/work/large', 'utf8'));
  const records = claimPaths(state, settled.claimId);
  const stopped = new ManagedTempRemoval(authority, {
    retirementBoundary(boundary, path) {
      if (boundary === 'unlink' && path.endsWith('.receipt')) throw new Error('interrupted retirement before receipt unlink');
    },
  });
  const attempt = await stopped.retireSettled();
  assert.equal(attempt.retired, 0);
  assert.match(attempt.faults[0]?.reason ?? '', /interrupted retirement/);
  await assert.rejects(readFile(records.progress), { code: 'ENOENT' });
  assert.match(await readFile(records.receipt, 'ascii'), /^REMOVED /);
} else if (stage === 'large-ambiguous') {
  const settled = JSON.parse(await readFile('/work/large', 'utf8'));
  assert.notEqual((await sampleManagedTempVolume(scope)).device, settled.rootIdentity.device);
  const retired = await removal.retireSettled();
  assert.ok(retired.retired >= 1, JSON.stringify(retired));
  const records = claimPaths(state, settled.claimId);
  for (const path of [records.progress, records.receipt, records.journal]) await assert.rejects(readFile(path), { code: 'ENOENT' });
  console.log('PASS: interrupted retirement resumes after the same ext4 volume is renumbered');
  const lease = await largeEntry();
  await sweepLarge();
  const claims = await storage.listCleanupClaims(scope);
  assert.equal(claims.length, 1);
  const claim = claims[0];
  assert.ok(claim);
  assert.equal(claim.target, lease.entry.id);
  const path = `${state}/sweep-removal-${claim.claimId}.progress`;
  const verified = await readFile(path, 'ascii');
  assert.match(verified, /^READY /);
  await writeFile(path, verified.replace('READY ', 'INTENT unlink '));
  const remaining = await readdir(join(scope.root, claim.quarantineTarget));
  const result = await removal.recover(claim, true);
  assert.equal(result.kind, 'unresolved');
  assert.deepEqual(await readdir(join(scope.root, claim.quarantineTarget)), remaining);
  assert.deepEqual(await storage.listCleanupClaims(scope), [claim]);
  await assert.rejects(writeFile(unregistered, 'overwrite'), { code: 'EROFS' });
  console.log('PASS: ambiguous intent preserves the quarantined tree, claim, and writer seal');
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

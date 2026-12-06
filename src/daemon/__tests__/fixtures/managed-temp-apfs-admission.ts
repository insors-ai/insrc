import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { initializeManagedTempAuthority, openManagedTempAuthority } from '../../../shared/managed-temp-authority.js';
import { readManagedApfsScope, readManagedApfsTarget, readManagedApfsTree, sampleManagedApfsCapacity } from '../../../shared/managed-temp-apfs.js';
import { currentManagedTempOwner, ManagedTempOwnership, TempBusyError } from '../../../shared/managed-temp-ownership.js';
import type { ManagedTempCleanupClaim, ProvenAbsentObservation, RegisteredObservation } from '../../../shared/managed-temp-ownership.js';
import { ManagedTempRemoval } from '../../managed-temp-removal.js';
import { sampleManagedTempVolume } from '../../managed-temp-policy.js';
import { readManagedRootPage } from '../../managed-temp-discovery.js';
import { runManagedTempSweep } from '../../managed-temp-sweep.js';
import { managedTempSweepPolicy } from '../../managed-temp-policy.js';
import { setTimeout as delay } from 'node:timers/promises';
import { scanManagedTempSubtree, trackManagedTempStability } from '../../managed-temp-stability.js';

const fixture = process.argv[2], mode = process.argv[3];
assert.ok(fixture && mode);
const state = join(fixture, 'state');
const production = process.env['INSRC_APFS_DEPLOYMENT'] === '1';
const removalOptions = production ? {} : { binary: join(fixture, 'out/bin/insrc-managed-temp-removal'), apfsFixture: true };
const authority = mode === 'prepare'
  ? await initializeManagedTempAuthority(join(fixture, 'payload-base'), state)
  : await openManagedTempAuthority(state);
const scope = await authority.resolve(join(fixture, 'project'));
const storage = new ManagedTempOwnership(authority, { leaseMs: 60_000 });
if (mode === 'prepare') {
  process.stdout.write(scope.root + '\n');
} else if (mode.startsWith('pressure-')) {
  assert.equal(production, true);
  const view = await readManagedApfsScope(scope.root, state);
  assert.equal(view.mutationQualified, true);
  const capacity = await sampleManagedApfsCapacity(scope.root, view);
  const sample = await sampleManagedTempVolume(scope, view);
  assert.equal(sample.mode, mode === 'pressure-normal' ? 'normal' : 'pressure');
  if (mode !== 'pressure-normal') assert.equal(capacity.pressureBasis, mode.slice('pressure-'.length));
  process.stdout.write(JSON.stringify({ phase: mode, sample, binding: view.binding, capacity },
    (_key, value: unknown) => typeof value === 'bigint' ? String(value) : value) + '\n');
} else if (mode.startsWith('fault-')) {
  const removal = new ManagedTempRemoval(authority, removalOptions);
  const proofProtocol = JSON.parse(await readFile(join(state, 'fault-protocol.json'), 'utf8')) === true;
  if (mode === 'fault-prepare') {
    const owner = currentManagedTempOwner();
    const lease = proofProtocol ? undefined : await storage.allocate(scope, 'cache', owner);
    const target = lease?.entry.id ?? `unregistered/fault-${randomUUID()}`;
    await mkdir(join(scope.root, target), { recursive: true, mode: 0o700 });
    for (let i = 0; i < 4; i++) await writeFile(join(scope.root, target, `survivor-${i}`), 'interrupted payload sentinel');
    if (lease) await storage.release(lease.leaseId, owner);
    const observation = await storage.observe(scope, target);
    assert.equal(observation.kind, proofProtocol ? 'proven-absent' : 'registered');
    await writeFile(join(state, 'fault-observation.json'), JSON.stringify(observation), { mode: 0o600, flag: 'wx' });
  } else if (mode === 'fault-start') {
    const observation = JSON.parse(await readFile(join(state, 'fault-observation.json'), 'utf8')) as RegisteredObservation | ProvenAbsentObservation;
    const view = await readManagedApfsScope(scope.root, state);
    const scan = proofProtocol ? await scanManagedTempSubtree(observation, view) : undefined;
    if (proofProtocol && scan?.kind !== 'complete') throw new Error('Incomplete interruption manifest');
    const result = scan?.kind === 'complete' ? await removal.remove(observation, scan.proof)
      : await removal.removeRegisteredBatch(observation as RegisteredObservation, view.mount);
    assert.equal(result.kind, 'unresolved');
    await writeFile(join(state, 'fault-result.json'), JSON.stringify(result), { mode: 0o600, flag: 'wx' });
  } else {
    assert.equal(mode, 'fault-recover');
    const claims = await storage.listCleanupClaims(scope);
    const claim = claims[0];
    assert.ok(claim);
    assert.equal(claims.length, 1);
    const stage = Number(await readFile(join(state, 'fault-stage.json'), 'utf8'));
    const view = await readManagedApfsScope(scope.root, state);
    assert.equal(view.sealed, true);
    const target = stage === 1 ? claim.target : claim.quarantineTarget;
    const before = stage <= 5 ? await readManagedApfsTree(scope.root, view, view.mount, target, 32) : undefined;
    if (before) assert.equal(before.entries.length, stage === 5 ? 4 : 5);
    else {
      assert.equal(await readManagedApfsTarget(scope.root, view, claim.target), undefined);
      assert.equal(await readManagedApfsTarget(scope.root, view, claim.quarantineTarget), undefined);
    }
    assert.equal(await removal.priorActorDrained(), true);
    const recoverable = stage === 3 || stage === 7;
    assert.equal((await removal.recover(claim, true)).kind, recoverable ? 'removed' : 'unresolved');
    if (recoverable) {
      assert.deepEqual(await storage.listCleanupClaims(scope), []);
      assert.equal((await readManagedApfsScope(scope.root, state)).sealed, true);
      assert.deepEqual(await removal.retireSettled(), { retired: 1, faults: [] });
      assert.equal((await readManagedApfsScope(scope.root, state)).sealed, false);
      process.stdout.write(`PASS: APFS actor phase ${stage} recovers durable progress or receipt before settlement and retirement\n`);
    } else {
      assert.deepEqual(await storage.listCleanupClaims(scope), claims);
      if (before) assert.deepEqual(await readManagedApfsTree(scope.root, view, view.mount, target, 32), before);
      await assert.rejects(storage.allocate(scope, 'scratch', currentManagedTempOwner()), TempBusyError);
      assert.deepEqual(await removal.retireSettled(), { retired: 0, faults: [] });
      process.stdout.write(`PASS: APFS actor phase ${stage} interruption preserves ambiguous intent, the same claim and every remaining file\n`);
    }
  }
} else if (mode === 'admit') {
  const view = await readManagedApfsScope(scope.root, state);
  assert.equal(view.sealed, false);
  assert.equal(view.mutationQualified, production);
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
  await writeFile(join(scope.root, 'unrelated-authority-probe'), 'other claim sentinel');
  const unrelated = await storage.observe(scope, 'unrelated-authority-probe');
  if (unrelated.kind !== 'proven-absent') throw new Error('Missing unrelated candidate');
  assert.equal((await storage.compareAndClaim(unrelated)).kind, 'protected');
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
  assert.equal(await removal.available(scope, view, view.mount), production);
  assert.equal(await removal.priorActorDrained(), production);
  assert.equal((await sampleManagedTempVolume(scope, view)).mode, 'normal');
  process.stdout.write(`PASS: APFS v5 admission binds quota/container and preserves a durable claim ${production ? 'for qualified default removal' : 'without enabling removal'}\n`);
} else if (mode === 'sealed' || mode === 'thawed') {
  const saved = JSON.parse(await readFile(join(state, 'admission-claim.json'), 'utf8')) as ManagedTempCleanupClaim;
  const view = await readManagedApfsScope(scope.root, state);
  assert.equal(view.sealed, mode === 'sealed');
  assert.equal(view.mutationQualified, production);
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
} else if (mode === 'unregistered') {
  const removal = new ManagedTempRemoval(authority, removalOptions);
  const target = 'unregistered/候補/é-directory';
  await mkdir(join(scope.root, target), { recursive: true, mode: 0o700 });
  const outside = join(scope.root, 'unregistered/候補/outside');
  await writeFile(outside, 'outside candidate sentinel');
  for (let i = 0; i < 512; i++) await writeFile(join(scope.root, target, `file-${i}`), 'complete proof payload');
  for (const name of ['\u{10000}', '\uE000']) await writeFile(join(scope.root, target, name), 'unicode ordering sentinel');
  const view = await readManagedApfsScope(scope.root, state);
  const observation = await storage.observe(scope, target);
  assert.equal(observation.kind, 'proven-absent');
  if (observation.kind !== 'proven-absent') throw new Error('Missing absence proof');
  const first = await scanManagedTempSubtree(observation, view, 1024);
  assert.equal(first.kind, 'complete');
  if (first.kind !== 'complete') throw new Error('Missing complete APFS endpoint');
  const checkpoint = { version: 2 as const, device: view.device, mount: view.mount, cursor: null, endpoints: [], traversal: [], endpointFaults: [] };
  // The retention interval is a controlled clock fixture, not a claim that
  // this native VM run waited 24 hours. All filesystem observations are real.
  assert.equal(trackManagedTempStability(checkpoint, scope.projectKey, target, first).kind, 'waiting');
  const later = { ...first.proof.completedAt, wallMs: first.proof.completedAt.wallMs + 86_400_001,
    uptimeMs: first.proof.completedAt.uptimeMs + 86_400_001 };
  const second = await scanManagedTempSubtree(observation, view, 1024, () => later);
  assert.equal(trackManagedTempStability(checkpoint, scope.projectKey, target, second).kind, 'ready');
  if (second.kind !== 'complete') throw new Error('Incomplete second APFS endpoint');
  assert.equal((await removal.remove(observation, second.proof)).kind, 'removed');
  assert.deepEqual(await storage.listCleanupClaims(scope), []);
  assert.equal((await readManagedApfsScope(scope.root, state)).sealed, true);
  assert.deepEqual(await removal.retireSettled(), { retired: 1, faults: [] });
  assert.equal(await readFile(outside, 'utf8'), 'outside candidate sentinel');
  await assert.rejects(readFile(join(scope.root, target, 'file-0')), { code: 'ENOENT' });
  const file = 'unregistered/候補/single-file';
  await writeFile(join(scope.root, file), 'single file proof');
  const candidate = await storage.observe(scope, file);
  assert.equal(candidate.kind, 'proven-absent');
  if (candidate.kind !== 'proven-absent') throw new Error('Missing file absence proof');
  const identity = await readManagedApfsScope(scope.root, state);
  const proof = await scanManagedTempSubtree(candidate, identity);
  if (proof.kind !== 'complete') throw new Error('Incomplete single-file proof');
  assert.equal((await removal.remove(candidate, proof.proof)).kind, 'removed');
  assert.deepEqual(await removal.retireSettled(), { retired: 1, faults: [] });
  await assert.rejects(readFile(join(scope.root, file)), { code: 'ENOENT' });
  assert.equal(await readFile(outside, 'utf8'), 'outside candidate sentinel');
  const stale = 'unregistered/候補/stale';
  await mkdir(join(scope.root, stale), { mode: 0o700 });
  await writeFile(join(scope.root, stale, 'changed'), 'old endpoint');
  const staleCandidate = await storage.observe(scope, stale);
  if (staleCandidate.kind !== 'proven-absent') throw new Error('Missing stale candidate');
  const staleView = await readManagedApfsScope(scope.root, state);
  const staleProof = await scanManagedTempSubtree(staleCandidate, staleView);
  if (staleProof.kind !== 'complete') throw new Error('Incomplete stale endpoint');
  await writeFile(join(scope.root, stale, 'changed'), 'new data must survive');
  assert.equal((await removal.remove(staleCandidate, staleProof.proof)).kind, 'unchanged');
  assert.deepEqual(await storage.listCleanupClaims(scope), []);
  assert.deepEqual(await removal.retireSettled(), { retired: 1, faults: [] });
  assert.equal(await readFile(join(scope.root, stale, 'changed'), 'utf8'), 'new data must survive');
  assert.equal((await readManagedApfsScope(scope.root, state)).sealed, false);
  process.stdout.write('PASS: complete APFS proofs remove nested Unicode trees and files while preserving their parent and siblings\n');
} else if (mode.startsWith('retirement-create-')) {
  const stage = mode.slice('retirement-create-'.length);
  assert.ok(['prepare', 'prepared', 'unlink', 'sync'].includes(stage));
  let hit = false;
  const removal = new ManagedTempRemoval(authority, { ...removalOptions,
    retirementBoundary: observed => { if (!hit && observed === stage) { hit = true; throw new Error(`native retirement interruption ${stage}`); } } });
  const owner = currentManagedTempOwner();
  const lease = await storage.allocate(scope, 'cache', owner);
  await writeFile(join(lease.entry.path, 'retirement'), 'retirement fault payload');
  await storage.release(lease.leaseId, owner);
  const observation = await storage.observe(scope, lease.entry.id);
  if (observation.kind !== 'registered') throw new Error('Missing retirement candidate');
  const view = await readManagedApfsScope(scope.root, state);
  const result = await removal.removeRegisteredBatch(observation, view.mount);
  assert.equal(result.kind, stage === 'prepare' || stage === 'prepared' ? 'unresolved' : 'removed');
  assert.equal((await readManagedApfsScope(scope.root, state)).sealed, true);
  const retired = await removal.retireSettled();
  assert.equal(retired.retired, 0);
  assert.equal(retired.faults.length, stage === 'prepare' || stage === 'prepared' ? 0 : 1);
  assert.equal(hit, true);
  await writeFile(join(state, `retirement-${stage}.json`), JSON.stringify(result), { mode: 0o600, flag: 'wx' });
} else if (mode === 'retirement-faults') {
  for (const stage of ['prepare', 'prepared', 'unlink', 'sync']) {
    const environment = { ...process.env };
    delete environment['NODE_OPTIONS']; delete environment['NODE_PATH'];
    const child = spawnSync(process.execPath, [process.argv[1]!, fixture, `retirement-create-${stage}`],
      { env: environment, encoding: 'utf8', timeout: 60_000, maxBuffer: 1024 * 1024 });
    assert.equal(child.status, 0, child.stdout + child.stderr);
    const removal = new ManagedTempRemoval(authority, removalOptions);
    const claims = await storage.listCleanupClaims(scope);
    if (stage === 'prepare' || stage === 'prepared') {
      assert.equal(claims.length, 1);
      assert.equal((await readManagedApfsScope(scope.root, state)).sealed, true);
      await assert.rejects(storage.allocate(scope, 'scratch', currentManagedTempOwner()), TempBusyError);
      assert.deepEqual(await removal.retireSettled(), { retired: 0, faults: [] });
      assert.equal(await removal.priorActorDrained(), true);
      assert.equal((await removal.recover(claims[0]!, true)).kind, 'removed');
    } else assert.equal(claims.length, 0);
    assert.deepEqual(await removal.retireSettled(), { retired: 1, faults: [] });
    assert.deepEqual(await storage.listCleanupClaims(scope), []);
    assert.equal((await readManagedApfsScope(scope.root, state)).sealed, false);
    process.stdout.write(`PASS: native APFS ${stage} retirement interruption recovers after worker exit\n`);
  }
} else if (mode === 'sweep') {
  const removal = new ManagedTempRemoval(authority, removalOptions);
  const owner = currentManagedTempOwner();
  const lease = await storage.allocate(scope, 'cache', owner);
  await writeFile(join(lease.entry.path, 'ordinary'), 'ordinary registered cache');
  await storage.release(lease.leaseId, owner);
  await delay(1100);
  const attempt = await runManagedTempSweep({ authority, removal, policy: managedTempSweepPolicy({ INSRC_MANAGED_TEMP_CACHE_RETENTION_MS: '1' }),
    admitted: async () => true, priorNativeDrained: () => removal.priorActorDrained(), stopped: () => false });
  assert.equal(attempt.blockedReason, undefined);
  await assert.rejects(readFile(join(lease.entry.path, 'ordinary')), { code: 'ENOENT' });
  assert.deepEqual(await storage.listCleanupClaims(scope), []);
  assert.equal((await readManagedApfsScope(scope.root, state)).sealed, false);
  assert.equal(attempt.dedicatedApfs?.[0]?.scopeKey, scope.projectKey);
  process.stdout.write('PASS: ordinary APFS sweep removes an expired registered cache and retires its seal in the same pass\n');
} else if (mode === 'recover') {
  const saved = JSON.parse(await readFile(join(state, 'admission-claim.json'), 'utf8')) as ManagedTempCleanupClaim;
  const removal = new ManagedTempRemoval(authority, removalOptions);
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
  if (production) {
    const removal = new ManagedTempRemoval(authority);
    assert.equal(await removal.priorActorDrained(), false);
    const saved = JSON.parse(await readFile(join(state, 'admission-claim.json'), 'utf8')) as ManagedTempCleanupClaim;
    assert.equal((await removal.recover(saved, true)).kind, 'unresolved');
  }
  process.stdout.write('PASS: unavailable or substituted APFS authority retains its claim and refuses writers\n');
}

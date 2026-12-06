import assert from 'node:assert/strict';
import { constants } from 'node:fs';
import { link, mkdir, open, readFile, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createConnection, createServer } from 'node:net';
import { managedTempSocketPeer } from '../../managed-temp-peer.js';
import { sampleManagedTempVolume, managedTempMountId } from '../../managed-temp-policy.js';
import { readRecoveryFile, unlinkRecoveryFile } from '../../managed-temp-recovery-records.js';
import { readManagedRootPage, acknowledgeManagedRootPage } from '../../managed-temp-discovery.js';
import { managedTempNativeAt } from '../../../shared/managed-temp-native.js';
import { readManagedApfsRoot, readManagedApfsTarget, sampleManagedApfsCapacity } from '../../../shared/managed-temp-apfs.js';
import { initializeManagedTempAuthority, openManagedTempAuthority } from '../../../shared/managed-temp-authority.js';
import { ManagedTempRemoval } from '../../managed-temp-removal.js';
import { completeManagedTempTraversalPage, readManagedTempStability, resumeManagedTempTraversal,
  scanManagedTempSubtree, trackManagedTempStability, writeManagedTempStability } from '../../managed-temp-stability.js';
import { currentManagedTempClock, currentManagedTempOwner, ManagedTempOwnership, observeManagedTempOwner, TempBusyError } from '../../../shared/managed-temp-ownership.js';

const root = process.argv[2];
assert.ok(root);
if (process.argv[3] === 'insensitive') {
  const identity = await readManagedApfsRoot(root, false);
  assert.equal(identity.caseSensitive, false);
  await writeFile(join(root, 'Case'), 'case alias sentinel', { mode: 0o600, flag: 'wx' });
  assert.equal(await readFile(join(root, 'case'), 'utf8'), 'case alias sentinel');
  await assert.rejects(readManagedApfsRoot(root));
  await assert.rejects(readManagedApfsTarget(root, identity, 'Case'));
  assert.equal(await readFile(join(root, 'Case'), 'utf8'), 'case alias sentinel');
  process.stdout.write('PASS: APFS case-insensitive roots remain observation-only\n');
  process.exit(0);
}
if (process.argv[3] === 'authority') {
  const external = process.argv[4];
  assert.ok(external);
  assert.equal((await readManagedApfsRoot(root)).caseSensitive, true);
  const payload = join(root, 'authority-payload'), state = join(external, 'authority-state');
  const checkout = join(external, 'authority-project');
  await mkdir(payload, { mode: 0o700 });
  await mkdir(checkout, { mode: 0o700 });
  const authority = await initializeManagedTempAuthority(payload, state);
  const scope = await authority.resolve(checkout);
  const storage = new ManagedTempOwnership(authority, { leaseMs: 60_000 });
  const owner = currentManagedTempOwner();
  let accepted!: (value: Awaited<ReturnType<typeof managedTempSocketPeer>>) => void;
  let failed!: (error: unknown) => void;
  const observedPeer = new Promise<Awaited<ReturnType<typeof managedTempSocketPeer>>>((resolve, reject) => {
    accepted = resolve; failed = reject;
  });
  const server = createServer(connection => {
    managedTempSocketPeer(connection).then(accepted, failed).finally(() => connection.end()).catch(failed);
  });
  const socketPath = join(external, 'authority-peer.sock');
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(socketPath, resolve); });
  const client = createConnection(socketPath);
  client.once('error', failed);
  try { assert.deepEqual(await observedPeer, owner); }
  finally {
    client.destroy();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
  const lease = await storage.allocate(scope, 'cache', owner);
  await writeFile(join(lease.entry.path, 'payload'), 'original payload sentinel', { mode: 0o600 });
  await storage.release(lease.leaseId, owner);
  let observation = await storage.observe(scope, lease.entry.id);
  assert.equal(observation.kind, 'registered');
  assert.ok(observation.kind === 'registered');
  assert.equal(observation.protectedEntry, false);
  const scopeInfo = await stat(scope.root, { bigint: true });
  const held = await open(scope.root, constants.O_RDONLY | constants.O_DIRECTORY);
  let observedMount: string;
  try { observedMount = await managedTempMountId(held.fd); } finally { await held.close(); }
  const volume = { device: String(scopeInfo.dev), mount: observedMount };
  const scan = await scanManagedTempSubtree(observation, volume);
  assert.ok(scan.kind === 'complete');
  assert.equal(scan.proof.entries.length, 2);
  assert.equal((await scanManagedTempSubtree(observation, volume, 1)).kind, 'bounded');
  await writeFile(join(lease.entry.path, 'payload'), 'changed child', { mode: 0o600 });
  const changed = await scanManagedTempSubtree(observation, volume);
  assert.ok(changed.kind === 'complete');
  assert.notEqual(changed.proof.fingerprint, scan.proof.fingerprint);
  await writeFile(join(lease.entry.path, 'payload'), 'original payload sentinel', { mode: 0o600 });
  await symlink(external, join(lease.entry.path, 'escape'));
  observation = await storage.observe(scope, lease.entry.id);
  assert.ok(observation.kind === 'registered');
  assert.equal((await scanManagedTempSubtree(observation, volume)).kind, 'uncertain');
  await rm(join(lease.entry.path, 'escape'));
  observation = await storage.observe(scope, lease.entry.id);
  assert.ok(observation.kind === 'registered');
  const grant = await storage.compareAndClaim(observation);
  assert.equal(grant.kind, 'granted');
  assert.ok(grant.kind === 'granted');
  await assert.rejects(storage.renew(lease.leaseId, owner), TempBusyError);
  const reopened = new ManagedTempOwnership(await openManagedTempAuthority(state), { leaseMs: 60_000 });
  assert.equal((await reopened.listCleanupClaims(scope))[0]?.claimId, grant.claimId);
  await rename(scope.root, scope.root + '.held');
  await mkdir(scope.root, { mode: 0o700 });
  await writeFile(join(scope.root, 'substitute'), 'substitute sentinel', { mode: 0o600 });
  assert.equal((await reopened.observe(scope, lease.entry.id)).kind, 'uncertain');
  await assert.rejects(reopened.settleClaim(grant.claimId, 'unchanged'));
  const registry = JSON.parse(await readFile(join(state, 'scopes', scope.projectKey, 'entries.json'), 'utf8'));
  assert.equal(registry.claims.length, 1);
  assert.equal(await readFile(join(scope.root, 'substitute'), 'utf8'), 'substitute sentinel');
  assert.equal(await readFile(join(scope.root + '.held', lease.entry.id, 'payload'), 'utf8'), 'original payload sentinel');
  await rm(scope.root, { recursive: true }); // Only the exact substitute created by this fixture.
  await rename(scope.root + '.held', scope.root);
  await reopened.settleClaim(grant.claimId, 'unchanged');

  const decomposed = 'Cafe\u0301', canonical = decomposed.normalize('NFC');
  await mkdir(join(scope.root, decomposed), { mode: 0o700 });
  const alias = await reopened.observe(scope, decomposed);
  assert.equal(alias.kind, 'proven-absent');
  assert.ok(alias.kind === 'proven-absent');
  assert.equal(alias.target, canonical);
  const aliasGrant = await reopened.compareAndClaim(alias);
  assert.ok(aliasGrant.kind === 'granted');
  const sameAlias = await reopened.observe(scope, canonical);
  assert.ok(sameAlias.kind === 'proven-absent');
  assert.equal((await reopened.compareAndClaim(sameAlias)).kind, 'protected');
  assert.equal((await reopened.listCleanupClaims(scope)).length, 1);
  await reopened.settleClaim(aliasGrant.claimId, 'unchanged');
  for (const name of ['Case', 'case']) await writeFile(join(scope.root, name), name, { mode: 0o600 });
  const upper = await reopened.observe(scope, 'Case'), lower = await reopened.observe(scope, 'case');
  assert.ok(upper.kind === 'proven-absent' && lower.kind === 'proven-absent');
  assert.notEqual(upper.identity.inode, lower.identity.inode);
  await symlink(external, join(scope.root, 'escape'));
  assert.equal((await reopened.observe(scope, 'escape')).kind, 'uncertain');
  await link(join(scope.root, 'Case'), join(scope.root, 'hard-link'));
  assert.equal((await reopened.observe(scope, 'hard-link')).kind, 'uncertain');
  const evidence = await reopened.allocate(scope, 'evidence', owner);
  await reopened.pin(scope, evidence.entry.id, owner);
  await reopened.release(evidence.leaseId, owner);
  const pinned = await reopened.observe(scope, evidence.entry.id);
  assert.ok(pinned.kind === 'registered');
  assert.equal((await reopened.compareAndClaim(pinned)).kind, 'protected');
  await mkdir(join(scope.root, 'oversized'), { mode: 0o700 });
  for (let index = 0; index < 70; ++index) {
    await writeFile(join(scope.root, 'oversized', `child-${index}`), '', { mode: 0o600 });
  }
  const oversized = await reopened.observe(scope, 'oversized');
  assert.ok(oversized.kind === 'proven-absent');
  const limited = await scanManagedTempSubtree(oversized, volume, 10);
  assert.equal(limited.kind, 'bounded');
  let checkpoint = await readManagedTempStability(state, volume);
  assert.equal(trackManagedTempStability(checkpoint, scope.projectKey, oversized.target, limited).kind, 'protected');
  assert.equal(checkpoint.endpoints.length, 0);
  const children: string[] = [];
  for (const size of [32, 32, 6]) {
    const page = await resumeManagedTempTraversal(checkpoint, oversized);
    assert.equal(page.targets.length, size);
    children.push(...page.targets);
    completeManagedTempTraversalPage(checkpoint, page);
    await writeManagedTempStability(state, checkpoint);
    checkpoint = await readManagedTempStability(state, volume);
  }
  assert.equal(new Set(children).size, 70);
  assert.equal(checkpoint.endpoints.length, 0);
  assert.equal(checkpoint.traversal[0]?.status, 'split');
  process.stdout.write('PASS: native APFS subtree bounds and child pages preserve independent stability eligibility\n');
  const scopeIdentity = await stat(scope.root, { bigint: true });
  const directory = await open(scope.root, constants.O_RDONLY | constants.O_DIRECTORY);
  let mount: string;
  try { mount = await managedTempMountId(directory.fd); } finally { await directory.close(); }
  const remover = new ManagedTempRemoval(authority);
  assert.equal(await remover.available(scope, { device: String(scopeIdentity.dev), inode: String(scopeIdentity.ino) }, mount), false);
  assert.equal(await remover.priorActorDrained(), false);
  process.stdout.write('PASS: native APFS authority preserves aliases, claims, pins and replacement fences\n');
  process.exit(0);
}
if (process.argv[3]?.startsWith('discovery-')) {
  const state = process.argv[4];
  assert.ok(state);
  const wide = join(root, 'wide');
  const firstPass = process.argv[3] === 'discovery-first';
  const scope = { kind: 'daemon' as const, installationId: '01234567-89ab-cdef-0123-456789abcdef',
    scopeKey: 'daemon-01234567-89ab-cdef-0123-456789abcdef', root: wide };
  if (firstPass) {
    await mkdir(state, { mode: 0o700 });
    await mkdir(wide, { mode: 0o700 });
    for (let i = 0; i < 5000; i++) {
      const name = i === 4999 ? 'é'.repeat(200) : `entry-${String(i).padStart(5, '0')}`;
      await writeFile(join(wide, name), '', { mode: 0o600, flag: 'wx' });
    }
  }
  const directory = await open(wide, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  let mount: string;
  try { mount = await managedTempMountId(directory.fd); }
  finally { await directory.close(); }
  const volume = { device: String((await stat(wide, { bigint: true })).dev), mount };
  const page = await readManagedRootPage(state, scope, volume);
  if (firstPass) {
    assert.equal(page.names.length, 4096);
    assert.equal(page.complete, false);
    assert.ok(page.next);
    assert.equal(await acknowledgeManagedRootPage(state, scope, volume, page), true);
    await writeFile(join(state, 'first.json'), JSON.stringify(page.names), { mode: 0o600 });
  } else {
    assert.equal(page.names.length, 904);
    assert.equal(page.complete, true);
    const first: unknown = JSON.parse(await readFile(join(state, 'first.json'), 'utf8'));
    assert.ok(Array.isArray(first) && first.every(name => typeof name === 'string'));
    assert.equal(new Set([...first, ...page.names]).size, 5000);
    assert.ok([...first, ...page.names].some(name => typeof name === 'string' && name.normalize('NFC') === 'é'.repeat(200)));
    assert.equal(await acknowledgeManagedRootPage(state, scope, volume, page), true);
    await writeFile(join(state, `sweep-discovery-${scope.scopeKey}.json`), '{corrupt', { mode: 0o600 });
    const restarted = await readManagedRootPage(state, scope, volume);
    assert.equal(restarted.discarded, true);
    assert.equal(restarted.names.length, 4096);
    await writeFile(join(wide, 'changed-after-observation'), '', { mode: 0o600 });
    assert.equal(await acknowledgeManagedRootPage(state, scope, volume, restarted), false);
  }
  process.stdout.write(`PASS: APFS ${process.argv[3]} validates bounded cursor progress in process ${process.pid}\n`);
  process.exit(0);
}
if (process.argv[3] === 'control') {
  const state = join(root, 'state');
  await mkdir(state, { mode: 0o700 });
  const directory = await open(state, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  const name = 'sweep-removal-' + 'a'.repeat(64) + '.' + randomUUID() + '.json';
  const anchored = `/dev/fd/${directory.fd}/${name}`;
  try {
    assert.match(await managedTempMountId(directory.fd), /^[1-9]\d*$/);
    await managedTempNativeAt(['control-publish', name, '.settlement-' + randomUUID()], directory.fd, 'original');
    const original = await readRecoveryFile(anchored);
    assert.ok(original);
    assert.equal(original.contents.toString(), 'original');
    await assert.rejects(managedTempNativeAt(['control-publish', name, '.settlement-' + randomUUID()], directory.fd, 'substitute'));
    assert.equal((await readRecoveryFile(anchored))?.contents.toString(), 'original');
    await writeFile(join(root, 'foreign'), 'outside sentinel', { mode: 0o600 });
    await symlink(join(root, 'foreign'), join(state, 'link'));
    await assert.rejects(managedTempNativeAt(['control-read', 'link', '128'], directory.fd));
    await writeFile(join(state, name), 'changed');
    await assert.rejects(unlinkRecoveryFile(anchored, original.identity));
    const changed = await readRecoveryFile(anchored);
    assert.ok(changed);
    assert.equal(changed.contents.toString(), 'changed');
    assert.match((await managedTempNativeAt(['control-queue'], directory.fd)).toString(), /^DIRECTORY \d+ \d+\n$/);
    await rename(state, state + '.held');
    await mkdir(state, { mode: 0o700 });
    await writeFile(join(state, name), 'substitute sentinel', { mode: 0o600 });
    await unlinkRecoveryFile(anchored, changed.identity);
    await assert.rejects(readFile(join(state + '.held', name)), { code: 'ENOENT' });
    assert.equal(await readFile(join(state, name), 'utf8'), 'substitute sentinel');
    assert.equal(await readFile(join(root, 'foreign'), 'utf8'), 'outside sentinel');
    await directory.sync();
  } finally { await directory.close(); }
  process.stdout.write('PASS: descriptor-relative recovery records preserve substituted files and namespace boundaries\n');
  process.exit(0);
}
const identity = await readManagedApfsRoot(root);
const capacity = await sampleManagedApfsCapacity(root, identity);
const policy = await sampleManagedTempVolume({
  kind: 'daemon', installationId: '01234567-89ab-cdef-0123-456789abcdef',
  scopeKey: 'daemon-01234567-89ab-cdef-0123-456789abcdef', root,
}, identity);
const clock = currentManagedTempClock();
const owner = currentManagedTempOwner();
assert.equal(observeManagedTempOwner(owner), 'live');
assert.ok(owner.identity.startsWith(`darwin:${clock.boot}:`));
process.stdout.write(JSON.stringify({ identity, capacity, policy, owner, clock },
  (_key, value: unknown) => typeof value === 'bigint' ? String(value) : value) + '\n');

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { initializeManagedTempAuthority, openManagedTempAuthority } from '../../shared/managed-temp-authority.js';
import { currentManagedTempOwner } from '../../shared/managed-temp-ownership.js';
import { sampleManagedTempVolume } from '../managed-temp-policy.js';
import { ManagedTempRemoval } from '../managed-temp-removal.js';
import { scanManagedTempSubtree } from '../managed-temp-stability.js';

const execute = promisify(execFile);
const source = fileURLToPath(new URL('../../native/managed-temp-removal/main.c', import.meta.url));
const linux = { skip: process.platform !== 'linux' };

async function fixture(t: TestContext, parent = tmpdir()) {
  const root = await mkdtemp(join(parent, 'insrc-native-removal-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const checkout = join(root, 'checkout');
  const payload = join(root, 'payload');
  const state = join(root, 'state');
  const binary = join(root, 'native');
  await mkdir(checkout);
  await mkdir(payload);
  await execute(process.env['CC'] ?? 'cc', ['-std=c11', '-O2', '-Wall', '-Wextra', '-Werror', source, '-o', binary]);
  const authority = await initializeManagedTempAuthority(payload, state);
  const scope = await authority.resolve(checkout);
  const removal = new ManagedTempRemoval(authority, { qualified: true, binary });
  const owner = currentManagedTempOwner();
  const lease = await removal.storage.allocate(scope, 'evidence', owner);
  const target = lease.entry.id;
  const child = join(lease.entry.path, 'original');
  await writeFile(child, 'protected data');
  await removal.storage.release(lease.leaseId, owner);
  const volume = await sampleManagedTempVolume(scope);
  const observe = async () => {
    const observation = await removal.storage.observe(scope, target);
    assert.equal(observation.kind, 'registered');
    const scan = await scanManagedTempSubtree(observation, volume);
    assert.equal(scan.kind, 'complete');
    return { observation, proof: scan.proof };
  };
  const reopen = async (helper = binary) => new ManagedTempRemoval(
    await openManagedTempAuthority(state), { qualified: true, binary: helper },
  );
  return { root, scope, state, binary, removal, owner, target, child, observe, reopen, lease };
}

test('a new evidence pin prevents native removal of the older observation', linux, async t => {
  const f = await fixture(t);
  const stale = await f.observe();
  await f.removal.storage.pin(f.scope, f.target, f.owner);
  const helper = join(f.root, 'unexpected-start');
  await writeFile(helper, '#!/bin/sh\n: > "$0.started"\nexit 23\n', { mode: 0o700 });
  const removal = await f.reopen(helper);
  assert.equal((await removal.remove(stale.observation, stale.proof)).kind, 'stale');
  await assert.rejects(lstat(helper + '.started'), { code: 'ENOENT' });
  assert.equal(await readFile(f.child, 'utf8'), 'protected data');
  assert.deepEqual(await removal.storage.listCleanupClaims(f.scope), []);
});

test('the native handoff rejects descendant mutation and scope replacement', linux, async t => {
  const f = await fixture(t);
  const { observation, proof } = await f.observe();
  await writeFile(f.child, 'descendant changed');
  assert.deepEqual((await f.observe()).observation.identity, observation.identity);
  const result = await f.removal.remove(observation, proof);
  assert.equal(result.kind, 'unresolved');
  const [claim] = await f.removal.storage.listCleanupClaims(f.scope);
  assert.ok(claim);
  assert.equal(await readFile(f.child, 'utf8'), 'descendant changed');
  await assert.rejects(lstat(join(f.scope.root, claim.quarantineTarget)), { code: 'ENOENT' });
  const manifest = join(f.state, `sweep-removal-${claim.claimId}.manifest`);
  const replacement = join(f.root, 'replacement');
  await mkdir(replacement, { mode: 0o700 });
  await assert.rejects(execute(f.binary, [
    'check', replacement, claim.rootIdentity.device, claim.rootIdentity.inode, proof.mount,
    claim.target, claim.quarantineTarget, manifest,
  ]), { code: 3 });
});

test('native removal rejects a same-device bind mount with its own mount identity', linux, async t => {
  const f = await fixture(t);
  const { observation, proof } = await f.observe();
  const script = join(f.root, 'stage-stop');
  await writeFile(script, '#!/bin/sh\nexit 23\n', { mode: 0o700 });
  const removal = await f.reopen(script);
  assert.equal((await removal.remove(observation, proof)).kind, 'unresolved');
  const [claim] = await removal.storage.listCleanupClaims(f.scope);
  assert.ok(claim);
  const manifest = join(f.state, `sweep-removal-${claim.claimId}.manifest`);
  const independent = join(f.root, 'independent');
  await writeFile(independent, 'separate data');
  const command = [
    'mount_id=$(findmnt --noheadings --output ID --target "$2") || exit 10',
    'child_id=$(findmnt --noheadings --output ID --target "$8") || exit 11',
    'root_dev=$(stat -c %d "$2") || exit 12',
    'child_dev=$(stat -c %d "$8") || exit 13',
    'test "$root_dev" = "$child_dev" || exit 14',
    'if [ "$9" = bind ]; then test "$mount_id" != "$child_id" || exit 15; fi',
    'exec "$1" check "$2" "$3" "$4" "$mount_id" "$5" "$6" "$7"',
  ].join('\n');
  const invoke = (bind: boolean) => execute('bwrap', [
    '--unshare-user', '--uid', '0', '--gid', '0', '--ro-bind', '/', '/',
    ...(bind ? ['--ro-bind', independent, f.child] : []),
    '--', '/bin/sh', '-c', command, 'probe', f.binary, f.scope.root, claim.rootIdentity.device,
    claim.rootIdentity.inode, claim.target, claim.quarantineTarget, manifest, f.child, bind ? 'bind' : 'control',
  ]);
  await invoke(false);
  await assert.rejects(invoke(true), { code: 4 });
  assert.equal(await readFile(f.child, 'utf8'), 'protected data');
  assert.equal(await readFile(independent, 'utf8'), 'separate data');
});

test('restart recovers a staged claim with an exact durable receipt and preserves partial quarantine', linux, async t => {
  for (const partial of [false, true]) {
    const f = await fixture(t);
    const { observation, proof } = await f.observe();
    const script = join(f.root, 'stage-stop');
    await writeFile(script, '#!/bin/sh\n"$0.native" stage "$2" "$3" "$4" "$5" "$6" "$7" "$8" || exit 24\nexit 23\n', { mode: 0o700 });
    await copyFile(f.binary, script + '.native');
    const interrupted = await f.reopen(script);
    assert.equal((await interrupted.remove(observation, proof)).kind, 'unresolved');
    const [claim] = await interrupted.storage.listCleanupClaims(f.scope);
    assert.ok(claim);
    const quarantined = join(f.scope.root, claim.quarantineTarget, 'original');
    assert.equal(await readFile(quarantined, 'utf8'), 'protected data');
    await assert.rejects(lstat(f.lease.entry.path), { code: 'ENOENT' });
    const restarted = await f.reopen();
    assert.equal((await restarted.recover(claim, false)).kind, 'unresolved');
    if (partial) await rm(quarantined);
    const recovered = await restarted.recover(claim, true);
    if (partial) {
      assert.equal(recovered.kind, 'unresolved');
      assert.deepEqual(await restarted.storage.listCleanupClaims(f.scope), [claim]);
      assert.deepEqual(await readdir(join(f.scope.root, claim.quarantineTarget)), []);
      await assert.rejects(lstat(join(f.state, `sweep-removal-${claim.claimId}.receipt`)), { code: 'ENOENT' });
    } else {
      assert.equal(recovered.kind, 'removed');
      assert.deepEqual(await restarted.storage.listCleanupClaims(f.scope), []);
      await assert.rejects(lstat(join(f.scope.root, claim.quarantineTarget)), { code: 'ENOENT' });
      assert.match(await readFile(join(f.state, `sweep-removal-${claim.claimId}.receipt`), 'utf8'), /^REMOVED [a-f0-9]{64}\n$/);
    }
  }
});

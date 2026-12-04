import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, lstat, mkdir, mkdtemp, open, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { release, tmpdir } from 'node:os';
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
const linux = {
  skip: process.platform === 'linux' && process.arch === 'x64' && release() === '7.0.0-44-generic'
    ? false : 'requires the qualified Linux kernel and architecture',
};

async function fixture(t: TestContext, parent = tmpdir(), variant: 'legacy' | 'guarded' | 'release' = 'legacy') {
  const root = await mkdtemp(join(parent, 'insrc-native-removal-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const checkout = join(root, 'checkout');
  const payload = join(root, 'payload');
  const state = join(root, 'state');
  const binary = join(root, 'native');
  await mkdir(checkout);
  await mkdir(payload);
  await execute(process.env['CC'] ?? 'cc', [
    '-std=c11', '-O2', '-Wall', '-Wextra', '-Werror',
    ...(variant === 'legacy' ? ['-DINSRC_MANAGED_TEMP_LEGACY_FIXTURE=1'] : []),
    ...(variant === 'guarded' ? ['-DINSRC_MANAGED_TEMP_GUARD_FIXTURE=1'] : []), source, '-o', binary,
  ]);
  const legacyFixture = variant === 'legacy';
  const authority = await initializeManagedTempAuthority(payload, state);
  const scope = await authority.resolve(checkout);
  const removal = new ManagedTempRemoval(authority, { binary, legacyFixture });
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
    await openManagedTempAuthority(state), { binary: helper, legacyFixture },
  );
  return { root, scope, state, binary, removal, owner, target, child, observe, reopen, lease };
}

async function actor(f: Awaited<ReturnType<typeof fixture>>, script: string, body: string) {
  await copyFile(f.binary, script + '.native');
  await writeFile(script, '#!/bin/sh\nif [ "$1" = probe ]; then exec "$0.native" "$@"; fi\n' + body, { mode: 0o700 });
}

test('a new evidence pin prevents native removal of the older observation', linux, async t => {
  const f = await fixture(t);
  const stale = await f.observe();
  await f.removal.storage.pin(f.scope, f.target, f.owner);
  const helper = join(f.root, 'unexpected-start');
  await actor(f, helper, ': > "$0.started"\nexit 23\n');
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

test('an unqualified runtime is disabled before a claim or recovery starts', linux, async t => {
  const f = await fixture(t);
  const { observation, proof } = await f.observe();
  const script = join(f.root, 'unsupported');
  await writeFile(script, '#!/bin/sh\nif [ "$1" = probe ]; then printf "insrc-managed-temp-removal-v1 Linux x86_64 unknown tmpfs\\n"; else : > "$0.started"; fi\n', { mode: 0o700 });
  const unsupported = await f.reopen(script);
  assert.equal((await unsupported.remove(observation, proof)).kind, 'blocked');
  assert.deepEqual(await f.removal.storage.listCleanupClaims(f.scope), []);
  assert.equal((await f.removal.storage.compareAndClaim(observation)).kind, 'granted');
  const [claim] = await f.removal.storage.listCleanupClaims(f.scope);
  assert.ok(claim);
  assert.equal((await unsupported.recover(claim, true)).kind, 'blocked');
  assert.deepEqual(await f.removal.storage.listCleanupClaims(f.scope), [claim]);
  await assert.rejects(lstat(script + '.started'), { code: 'ENOENT' });
});

test('the release actor preserves a durable claim and refuses mutation before and after a namespace move', linux, async t => {
  const f = await fixture(t, tmpdir(), 'release');
  const { observation, proof } = await f.observe();
  const args = [f.scope.root, observation.rootIdentity.device, observation.rootIdentity.inode, proof.mount];
  const probe = await execute(f.binary, ['probe', ...args]);
  assert.match(probe.stdout, /^insrc-managed-temp-removal-v2 observe-only Linux /);
  await assert.rejects(execute(f.binary, [
    'seal-writer', f.scope.root, proof.mount, f.scope.root, proof.mount,
  ]), { code: 7 });
  assert.equal((await f.removal.remove(observation, proof)).kind, 'blocked');
  assert.deepEqual(await f.removal.storage.listCleanupClaims(f.scope), []);
  assert.equal((await f.removal.storage.compareAndClaim(observation)).kind, 'granted');
  const [claim] = await f.removal.storage.listCleanupClaims(f.scope);
  assert.ok(claim);
  const manifest = join(f.state, 'fixture.manifest');
  await writeFile(manifest, proof.entries.map(row => [
    row.device, row.inode, row.changeNs, row.modifiedNs, row.size, row.mode, row.links,
    row.path === '' ? '-' : Buffer.from(row.path).toString('hex'),
  ].join(' ')).join('\n') + '\n', { mode: 0o600 });
  const candidate = [...args, claim.target, claim.quarantineTarget, manifest];
  const receipt = join(f.state, 'fixture.receipt');
  await execute(f.binary, ['check', ...candidate]);
  await assert.rejects(execute(f.binary, ['stage', ...candidate]), { code: 7 });
  await assert.rejects(execute(f.binary, [
    'remove-guarded', ...candidate, receipt, '0'.repeat(64), join(f.state, 'unqualified.sock'),
  ]), { code: 7 });
  const retained = await open(f.lease.entry.path);
  try {
    const moved = join(f.root, 'moved');
    await rename(f.lease.entry.path, moved);
    await mkdir(f.lease.entry.path);
    await writeFile(f.child, 'replacement');
    assert.equal((await retained.stat()).ino, (await lstat(moved)).ino);
    await assert.rejects(execute(f.binary, ['remove', ...candidate, receipt, '0'.repeat(64)]), { code: 7 });
    assert.equal((await f.removal.recover(claim, true)).kind, 'blocked');
    assert.deepEqual(await f.removal.storage.listCleanupClaims(f.scope), [claim]);
    assert.equal(await readFile(join(moved, 'original'), 'utf8'), 'protected data');
    assert.equal(await readFile(f.child, 'utf8'), 'replacement');
    await assert.rejects(lstat(receipt), { code: 'ENOENT' });
  } finally {
    await retained.close();
  }
});

test('an isolated filesystem rejects held-handle moves and writes through a read-only client mount', linux, async t => {
  const root = await mkdtemp(join(tmpdir(), 'insrc-mutation-boundary-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const volume = join(root, 'volume'), outside = join(root, 'outside'), client = join(root, 'client');
  const clientSource = join(root, 'client-source', 'owned');
  await mkdir(volume);
  await mkdir(outside);
  await mkdir(client);
  await mkdir(clientSource, { recursive: true });
  await writeFile(join(clientSource, 'data'), 'retained client data');
  await execute('bwrap', [
    '--unshare-user', '--uid', '0', '--gid', '0', '--ro-bind', '/', '/',
    '--tmpfs', volume, '--tmpfs', outside, '--ro-bind', clientSource, client,
    '--', process.execPath, '--input-type=module', '--eval', `
      import assert from 'node:assert/strict';
      import { mkdir, open, rename, writeFile, readFile, stat } from 'node:fs/promises';
      import { join } from 'node:path';
      const [volume, outside, client] = process.argv.slice(1);
      const owned = join(volume, 'owned');
      await mkdir(owned);
      await writeFile(join(owned, 'data'), 'retained');
      assert.notEqual((await stat(volume)).dev, (await stat(outside)).dev);
      const held = await open(owned);
      const readOnly = await open(client);
      try {
        await assert.rejects(rename(
          '/proc/self/fd/' + held.fd + '/data', join(outside, 'data'),
        ), { code: 'EXDEV' });
        await assert.rejects(writeFile(
          '/proc/self/fd/' + readOnly.fd + '/data', 'substitution',
        ), { code: 'EROFS' });
        assert.equal(await readFile(join(owned, 'data'), 'utf8'), 'retained');
        assert.equal(await readFile(join(client, 'data'), 'utf8'), 'retained client data');
      } finally {
        await readOnly.close();
        await held.close();
      }
    `, volume, outside, client,
  ]);
});

test('the guarded fixture exercises a dedicated mount and rejects denied or revoked grants', linux, async t => {
  const f = await fixture(t, tmpdir(), 'guarded');
  const volume = join(f.root, 'isolated-volume');
  const control = join(f.root, 'isolated-control');
  await mkdir(volume);
  await mkdir(control);
  await execute('bwrap', [
    '--unshare-user', '--uid', '0', '--gid', '0', '--ro-bind', '/', '/',
    '--tmpfs', volume, '--tmpfs', control,
    '--', process.execPath, '--input-type=module', '--eval', `
      import assert from 'node:assert/strict';
      import { execFile } from 'node:child_process';
      import { createServer } from 'node:net';
      import { chmod, lstat, mkdir, open, readFile, writeFile } from 'node:fs/promises';
      import { join } from 'node:path';
      import { promisify } from 'node:util';
      const exec = promisify(execFile);
      const [binary, root, control] = process.argv.slice(1);
      await chmod(root, 0o700);
      await chmod(control, 0o700);
      const entry = join(root, 'entry');
      const child = join(entry, 'file');
      await mkdir(entry);
      await writeFile(child, 'qualified fixture');
      const handle = await open(root);
      const identity = await handle.stat({ bigint: true });
      const fdinfo = await readFile('/proc/self/fdinfo/' + handle.fd, 'utf8');
      const mount = /^mnt_id:\\s*(\\d+)$/m.exec(fdinfo)[1];
      await handle.close();
      async function row(path, name) {
        const s = await lstat(path, { bigint: true });
        return [s.dev, s.ino, s.ctimeNs, s.mtimeNs, s.size, s.mode, s.nlink, name].join(' ');
      }
      const manifest = join(control, 'manifest');
      await writeFile(manifest, await row(entry, '-') + '\\n' + await row(child, '66696c65') + '\\n', { mode: 0o600 });
      const quarantine = '.insrc-quarantine-00000000-0000-4000-8000-000000000001';
      const receipt = join(control, 'receipt');
      const digest = 'a'.repeat(64);
      const socket = join(control, 'guard');
      const command = ['remove-guarded', root, String(identity.dev), String(identity.ino), mount,
        'entry', quarantine, manifest, receipt, digest, socket];
      let decision = 'deny';
      const connections = new Set();
      const guard = createServer(peer => {
        connections.add(peer);
        peer.once('close', () => connections.delete(peer));
        peer.on('error', error => {
          if (error.code !== 'ECONNRESET') throw error;
        });
        peer.once('data', request => {
          assert.equal(request.toString(),
            ['INSRC-MUTATION-1', identity.dev, identity.ino, mount, 'entry', quarantine, digest].join('\\t') + '\\n');
          if (decision === 'allow') peer.write('GRANTED\\n');
          else if (decision === 'revoke') peer.end('GRANTED\\nREVOKED\\n');
          else peer.end();
        });
      });
      await new Promise((resolve, reject) => guard.once('error', reject).listen(socket, resolve));
      try {
        await assert.rejects(exec(binary, command), { code: 7 });
        assert.equal(await readFile(child, 'utf8'), 'qualified fixture');
        await assert.rejects(lstat(receipt), { code: 'ENOENT' });
        decision = 'revoke';
        await assert.rejects(exec(binary, command), { code: 7 });
        assert.equal(await readFile(child, 'utf8'), 'qualified fixture');
        await assert.rejects(lstat(receipt), { code: 'ENOENT' });
        decision = 'allow';
        await exec(binary, command);
        await assert.rejects(lstat(entry), { code: 'ENOENT' });
        await assert.rejects(lstat(join(root, quarantine)), { code: 'ENOENT' });
        assert.equal(await readFile(receipt, 'utf8'), 'REMOVED ' + digest + '\\n');
      } finally {
        for (const peer of connections) peer.destroy();
        guard.close();
      }
    `, f.binary, volume, control,
  ]);
});

test('native removal rejects a same-device bind mount with its own mount identity', linux, async t => {
  const f = await fixture(t);
  const { observation, proof } = await f.observe();
  const script = join(f.root, 'stage-stop');
  await actor(f, script, 'exit 23\n');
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
    if (partial) {
      const interposer = join(f.root, 'interrupt.c');
      await writeFile(interposer, `
#define _GNU_SOURCE
#include <dlfcn.h>
#include <unistd.h>
int unlinkat(int parent, const char *name, int flags) {
  int (*actual)(int, const char *, int) = dlsym(RTLD_NEXT, "unlinkat");
  int result = actual(parent, name, flags);
  if (result == 0) _exit(91);
  return result;
}
`);
      await execute(process.env['CC'] ?? 'cc', ['-shared', '-fPIC', interposer, '-o', script + '.so', '-ldl']);
    }
    await actor(f, script, partial
      ? 'LD_PRELOAD="$0.so" exec "$0.native" "$@"\n'
      : '"$0.native" stage "$2" "$3" "$4" "$5" "$6" "$7" "$8" || exit 24\nexit 23\n');
    const interrupted = await f.reopen(script);
    const attempt = await interrupted.remove(observation, proof);
    assert.equal(attempt.kind, 'unresolved');
    const [claim] = await interrupted.storage.listCleanupClaims(f.scope);
    assert.ok(claim);
    const quarantined = join(f.scope.root, claim.quarantineTarget, 'original');
    if (partial) await assert.rejects(lstat(quarantined), { code: 'ENOENT' });
    else assert.equal(await readFile(quarantined, 'utf8'), 'protected data');
    await assert.rejects(lstat(f.lease.entry.path), { code: 'ENOENT' });
    const restarted = await f.reopen();
    assert.equal((await restarted.recover(claim, false)).kind, 'unresolved');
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

test('a receipt with a changed high bit cannot retire a native removal fence', linux, async t => {
  const f = await fixture(t);
  const { observation, proof } = await f.observe();
  const script = join(f.root, 'corrupt-receipt');
  await actor(f, script, '"$0.native" "$@" || exit 24\nprintf "\\322" | dd of="$9" bs=1 count=1 conv=notrunc status=none\n');
  const removal = await f.reopen(script);
  const result = await removal.remove(observation, proof);
  assert.equal(result.kind, 'unresolved');
  const [claim] = await removal.storage.listCleanupClaims(f.scope);
  assert.ok(claim);
  assert.equal((await f.removal.recover(claim, true)).kind, 'unresolved');
  assert.deepEqual(await removal.storage.listCleanupClaims(f.scope), [claim]);
  const path = join(f.state, `sweep-removal-${claim.claimId}.receipt`);
  const altered = await readFile(path);
  assert.equal(altered[0], 0xd2);
  altered[0] = 0x52;
  await writeFile(path, altered);
  assert.equal((await f.removal.recover(claim, true)).kind, 'removed');
});

test('recovery rejects a retired journaled claim before native execution after a new pin', linux, async t => {
  const f = await fixture(t);
  const { observation, proof } = await f.observe();
  const interrupted = join(f.root, 'stop-before-stage');
  await actor(f, interrupted, 'exit 23\n');
  assert.equal((await (await f.reopen(interrupted)).remove(observation, proof)).kind, 'unresolved');
  const [claim] = await f.removal.storage.listCleanupClaims(f.scope);
  assert.ok(claim);
  await f.removal.storage.settleClaim(claim.claimId, 'unchanged');
  await f.removal.storage.pin(f.scope, f.target, f.owner);
  const unexpected = join(f.root, 'unexpected-recovery');
  await actor(f, unexpected, ': > "$0.started"\nexec "$0.native" "$@"\n');
  const recovery = await (await f.reopen(unexpected)).recover(claim, true);
  assert.equal(recovery.kind, 'unresolved');
  await assert.rejects(lstat(unexpected + '.started'), { code: 'ENOENT' });
  assert.equal(await readFile(f.child, 'utf8'), 'protected data');
  assert.deepEqual(await f.removal.storage.listCleanupClaims(f.scope), []);
});

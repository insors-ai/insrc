import assert from 'node:assert/strict';
import { constants } from 'node:fs';
import { mkdir, open, readFile, rename, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { sampleManagedTempVolume, managedTempMountId } from '../../managed-temp-policy.js';
import { readRecoveryFile, unlinkRecoveryFile } from '../../managed-temp-recovery-records.js';
import { readManagedRootPage, acknowledgeManagedRootPage } from '../../managed-temp-discovery.js';
import { managedTempNativeAt } from '../../../shared/managed-temp-native.js';
import { readManagedApfsRoot, sampleManagedApfsCapacity } from '../../../shared/managed-temp-apfs.js';
import { currentManagedTempClock, currentManagedTempOwner, observeManagedTempOwner } from '../../../shared/managed-temp-ownership.js';

const root = process.argv[2];
assert.ok(root);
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

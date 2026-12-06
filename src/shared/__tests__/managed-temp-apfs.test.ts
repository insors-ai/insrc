import assert from 'node:assert/strict';
import { test } from 'node:test';
import { managedApfsBindingSchema, managedApfsCapacity, parseManagedApfsRoot, parseManagedApfsScope, parseManagedApfsTree } from '../managed-temp-apfs.js';
import { managedTempVolumeUsage } from '../../daemon/managed-temp-policy.js';

const volumeUuid = '81f8eed5-5243-41da-93b0-448a0243d450';
const containerUuid = '1a6cb6f0-7399-4ddf-8286-2cd9e323d74a';
const wire = `APFS2 ${volumeUuid} 16777236 2 16777236 26 0 4096 1000 900 900 1\n/dev/disk6s1\0/private/scope\0`;
const root = parseManagedApfsRoot(wire);

test('APFS broker frames distinguish sealed observations from destructive qualification', () => {
  const path = '/private/temp/' + 'a'.repeat(64);
  const publicWire = wire.replace('/private/scope', path);
  assert.equal(parseManagedApfsScope('SCOPE1 0 0\n' + publicWire, path, 501).mutationQualified, false);
  assert.equal(parseManagedApfsScope('SCOPE1 1 0\n' + publicWire, path, 501).sealed, true);
  assert.equal(parseManagedApfsScope('SCOPE1 0 1\n' + publicWire, path, 501).mutationQualified, true);
  const privateWire = wire.replace('/private/scope', '/private/var/run/insrc/private/501-' + 'a'.repeat(64));
  assert.equal(parseManagedApfsScope('SCOPE1 1 0\n' + privateWire, path, 501).sealed, true);
  assert.equal(parseManagedApfsScope('SCOPE1 1 1\n' + privateWire, path, 501).mutationQualified, true);
  for (const frame of ['SCOPE1 0 0\n' + privateWire, 'SCOPE1 2 0\n' + publicWire,
    'SCOPE1 1 0\n' + wire, 'SCOPE1 1 0\n' + privateWire.replace('/501-', '/502-')]) {
    assert.throws(() => parseManagedApfsScope(frame, path, 501));
  }
  assert.throws(() => parseManagedApfsScope('SCOPE1 1 0\n' + privateWire.replace('900 900 1\n', '900 900 0\n'), path, 501));
});

test('APFS persistent bindings require exact UUIDs and a positive safe quota', () => {
  assert.deepEqual(managedApfsBindingSchema.parse({ volumeUuid, containerUuid, quota: '64000000' }),
    { volumeUuid, containerUuid, quota: '64000000' });
  for (const quota of ['0', '-1', '1.5', '9007199254740992', '01']) {
    assert.equal(managedApfsBindingSchema.safeParse({ volumeUuid, containerUuid, quota }).success, false);
  }
  assert.equal(managedApfsBindingSchema.safeParse({ volumeUuid: 'substitute', containerUuid, quota: '1' }).success, false);
});
function catalog(used = 10, quota = 100, free = 900) {
  return { Containers: [{ APFSContainerUUID: containerUuid, CapacityCeiling: 1000, CapacityFree: free, Volumes: [
    { APFSVolumeUUID: volumeUuid, DeviceIdentifier: 'disk6s1', CapacityInUse: used, CapacityQuota: quota, CapacityReserve: 0 },
  ] }] };
}

function members(telemetry: ReturnType<typeof catalog>) {
  const container = telemetry.Containers[0];
  assert.ok(container);
  const volume = container.Volumes[0];
  assert.ok(volume);
  return { container, volume };
}

test('APFS capacity binds quota and shared-container headroom to the native volume identity', () => {
  const quotaLimited = managedApfsCapacity(root, catalog(90, 100), root);
  assert.equal(quotaLimited.available, 10n);
  assert.equal(quotaLimited.containerFree, 900n);
  assert.equal(quotaLimited.containerUuid, containerUuid);
  const containerLimited = managedApfsCapacity(root, catalog(90, 1000, 10), root);
  assert.equal(containerLimited.available, 10n);
  assert.equal(containerLimited.quota, 1000n);
  for (const sample of [quotaLimited, containerLimited]) {
    assert.equal(managedTempVolumeUsage({ blocks: sample.pressureCapacity,
      bfree: sample.pressureCapacity - sample.pressureUsed, bavail: sample.pressureCapacity - sample.pressureUsed }).mode, 'pressure');
  }
});

test('APFS scope pressure keeps exactly 85 percent normal for quota and container constraints', () => {
  for (const telemetry of [catalog(85, 100), catalog(10, 1000, 150)]) {
    const sample = managedApfsCapacity(root, telemetry, root);
    assert.deepEqual(managedTempVolumeUsage({ blocks: sample.pressureCapacity,
      bfree: sample.pressureCapacity - sample.pressureUsed, bavail: sample.pressureCapacity - sample.pressureUsed }), { mode: 'normal', usedPct: 85 });
  }
});

test('APFS container pressure remains visible for a small scope with ample quota', () => {
  const sample = managedApfsCapacity(root, catalog(1, 100, 10), root);
  assert.equal(sample.available, 10n);
  assert.equal(sample.pressureBasis, 'container');
  assert.equal(sample.pressureUsed, 990n);
  assert.equal(sample.pressureCapacity, 1000n);
});

test('APFS unavailable or invalid telemetry never becomes a normal sample', () => {
  for (const telemetry of [undefined, {}, catalog(-1), catalog(10, 100, 1001), catalog(10.5), catalog(NaN), catalog(10, -1)]) {
    assert.throws(() => managedApfsCapacity(root, telemetry, root));
  }
  const missing = catalog();
  delete (members(missing).volume as Partial<{ CapacityQuota: number }>).CapacityQuota;
  assert.throws(() => managedApfsCapacity(root, missing, root));
});

test('APFS sampling isolates malformed telemetry on an unrelated container', () => {
  const telemetry: { Containers: unknown[] } = catalog();
  telemetry.Containers.push({ unrelated: 'unavailable' });
  assert.equal(managedApfsCapacity(root, telemetry, root).containerUuid, containerUuid);
});

test('APFS sampling rejects root, mount, source and volume substitution', () => {
  for (const changed of [{ inode: '3' }, { device: '5' }, { mount: '6' }, { mountpoint: '/substitute' },
    { source: '/dev/disk7s1' }, { volumeUuid: containerUuid }]) {
    assert.throws(() => managedApfsCapacity(root, catalog(), { ...root, ...changed }), /identity changed/);
  }
  const replaced = catalog();
  members(replaced).volume.DeviceIdentifier = 'disk7s1';
  assert.throws(() => managedApfsCapacity(root, replaced, root), /substituted/);
  const duplicate = catalog();
  duplicate.Containers.push(structuredClone(members(duplicate).container));
  assert.throws(() => managedApfsCapacity(root, duplicate, root), /exactly one/);
  const missing = catalog();
  members(missing).container.Volumes = [];
  assert.throws(() => managedApfsCapacity(root, missing, root), /exactly one/);
});

test('APFS capacity preserves sibling reserves and handles exhausted quota or shared capacity', () => {
  const reserved = catalog(10, 100, 50);
  members(reserved).container.Volumes.push({ APFSVolumeUUID: containerUuid, DeviceIdentifier: 'disk6s2',
    CapacityInUse: 10, CapacityQuota: 100, CapacityReserve: 50 });
  assert.equal(managedApfsCapacity(root, reserved, root).available, 10n);
  for (const telemetry of [catalog(100, 100), catalog(10, 100, 0), catalog(0, 100, 0)]) {
    assert.equal(managedApfsCapacity(root, telemetry, root).available, 0n);
  }
  assert.equal(managedApfsCapacity(root, catalog(10, 0, 100), root).available, 100n);
});

test('APFS native observations reject malformed counters, snapshots and trailing data', () => {
  assert.equal(root.device, '16777236');
  assert.equal(root.readOnly, false);
  assert.equal(root.caseSensitive, true);
  assert.equal(parseManagedApfsRoot(wire.replace('900 900 1\n', '900 900 0\n')).caseSensitive, false);
  for (const changed of [wire + 'extra', wire.replace('APFS2', 'APFS1'), wire.replace('1000 900 900', '1000 900 901'),
    wire.replace('900 900 1\n', '900 900 2\n'),
    wire.replace('16777236 26 0', '4294967296 26 0'), wire.replace('/dev/disk6s1', 'snapshot@/dev/disk6s1')]) {
    assert.throws(() => parseManagedApfsRoot(changed));
  }
});

const treeRoot = `12 2 1000 2000 64 8 2 ${0o040700} directory -\n`;
const treeFile = `12 3 1001 2001 7 8 1 ${0o100600} file 66696c65\n`;

test('APFS tree frames distinguish complete observations from bounded prefixes', () => {
  const complete = parseManagedApfsTree(`TREE1\n${treeRoot}${treeFile}END\n`, 2);
  assert.equal(complete.complete, true);
  assert.deepEqual(complete.entries.map(item => item.path), ['', 'file']);
  assert.equal(complete.entries[1]?.blocks, '8');
  const bounded = parseManagedApfsTree(`TREE1\n${treeRoot}BOUND 66696c65\n`, 1);
  assert.equal(bounded.complete, false);
  assert.equal(bounded.hint, 'file');
  assert.throws(() => parseManagedApfsTree(`TREE1\n${treeRoot}${treeFile}END\n`, 1));
});

test('APFS tree frames refuse ambiguous paths, missing parents and invalid metadata', () => {
  const valid = `TREE1\n${treeRoot}${treeFile}END\n`;
  for (const malformed of [valid.slice(0, -1), valid + 'extra', valid.replace('TREE1', 'TREE2'),
    `TREE1\n${treeRoot}${treeFile}${treeFile}END\n`, valid.replace('66696c65', '612f62'),
    valid.replace('66696c65', 'ff'), valid.replace('66696c65', '2e2e'),
    valid.replace('1001 2001', '9223372036854775808 2001'), valid.replace('7 8 1', '7 8 2'),
    valid.replace(`file 66696c65`, 'directory 66696c65')]) {
    assert.throws(() => parseManagedApfsTree(malformed, 4096));
  }
  assert.throws(() => parseManagedApfsTree(valid, 0));
  assert.throws(() => parseManagedApfsTree(valid, 4097));
});

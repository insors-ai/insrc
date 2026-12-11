import assert from 'node:assert/strict';
import { chmodSync, linkSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { assertOwnedDevVersionDirectory, ControllerStore } from '../controller-store.js';
import { assertDevVersionBinding, createDevSourceOffer, devPreparationPaths, parseDevPreparation, parseDevReleaseReceipt } from '../dev.js';
import type { DevReleaseReceipt, DevVersionBinding, DevVersionDirectory } from '../dev.js';
import { parseDevVersionInventory, verifyDevVersionInventory } from '../dev-version-inventory.js';
import type { DevVersionInventory } from '../dev-version-inventory.js';
import { devWorkerPaths, requireClosedDevAttempt } from '../dev-worker.js';
import { readInstalledReceipt } from '../installed-receipt.js';
import { resolveInstallationLocation } from '../location.js';
import { canonicalJson, digest } from '../release-descriptor.js';
import { runtimeArchive } from '../runtime-policy.js';

const versionName = 'daemon-202612110102';
const now = new Date('2026-12-11T01:02:03Z');
const linux = { os: 'linux', arch: 'arm64', baseline: 'ubuntu-24.04' } as const;
const delivery = { mode: 'dev', repository: 'https://github.com/insors-ai/insrc.git', branch: 'installer' } as const;
const sourceOffer = createDevSourceOffer({ kind: 'dev-source', delivery, sourceCommit: 'a'.repeat(40), target: linux,
  recipeVersion: 'dev-v2-app-only', runtime: { target: linux, version: '22.22.1', sha256: runtimeArchive(linux).sha256, relativeExecutable: 'bin/node' } });

function root() {
  return mkdtempSync(join(realpathSync(process.platform === 'linux' ? '/var/tmp' : '/tmp'), 'insrc-version-'));
}

function receiptFor(version: DevVersionDirectory, inventorySha256: string): Extract<DevReleaseReceipt, { schemaVersion: 3 }> {
  return { schemaVersion: 3, mode: 'dev', sourceOffer, inventorySha256, checkoutRelativePath: version.versionName, ...version,
    manifest: { schemaVersion: 1, releaseId: sourceOffer.releaseId, sourceCommit: sourceOffer.sourceCommit, target: sourceOffer.target,
      runtime: sourceOffer.runtime, payloadSha256: inventorySha256, daemonEntry: 'out/daemon/index.js', managerEntry: 'manager.mjs',
      tuiEntry: 'out/cli/index.js', protocolVersion: 1, compatiblePredecessors: [], migrations: [] } };
}

test('timestamp allocation and receipt binding reject occupied names, foreign roots and owner mismatch', { skip: process.platform === 'win32' }, () => {
  const home = root();
  try {
    const location = resolveInstallationLocation('home', { home }), store = ControllerStore.acquire(location);
    try {
      store.commit({ schemaVersion: 1, revision: 0, installation: { schemaVersion: 1, installationId: location.installationId, dataHome: home, delivery, operationId: 'op' },
        operation: { operationId: 'op', phase: 'preparing' } }, null);
      assert.throws(() => store.reserveDevVersion('foreign', now), { code: 'phase-conflict' });
      const version = store.reserveDevVersion('op', now), directory = join(home, versionName);
      assert.equal(version.versionName, versionName);
      assert.equal(assertOwnedDevVersionDirectory(location, version), directory);
      assert.throws(() => store.reserveDevVersion('op', now), { code: 'version-minute-busy' });
      assert.throws(() => assertOwnedDevVersionDirectory(location, { ...version, versionName: 'daemon-202602300000' }), { code: 'path-invalid' });
      assert.throws(() => assertOwnedDevVersionDirectory(location, { ...version, directoryIdentity: { ...version.directoryIdentity, inode: '1' } }), { code: 'candidate-conflict' });
      const foreignHome = join(home, 'another-installation');
      mkdirSync(join(foreignHome, versionName), { recursive: true, mode: 0o700 });
      assert.throws(() => assertOwnedDevVersionDirectory(resolveInstallationLocation('another', { home: foreignHome }), version), { code: 'candidate-conflict' });
      chmodSync(foreignHome, 0o777);
      assert.throws(() => assertOwnedDevVersionDirectory(resolveInstallationLocation('another', { home: foreignHome }), version), { code: 'permissions-invalid' });
      const linked = { ...version, versionName: 'daemon-202612110103' };
      symlinkSync(directory, join(home, linked.versionName));
      assert.throws(() => store.reserveDevVersion('op', new Date('2026-12-11T01:03:00Z')), { code: 'version-minute-busy' });
      assert.throws(() => assertOwnedDevVersionDirectory(location, linked), { code: 'candidate-conflict' });
      chmodSync(directory, 0o755);
      assert.throws(() => assertOwnedDevVersionDirectory(location, version), { code: 'candidate-conflict' });
      const receipt = receiptFor(version, 'e'.repeat(64));
      assert.deepEqual(parseDevReleaseReceipt(receipt), receipt);
      assert.throws(() => parseDevReleaseReceipt({ ...receipt, checkoutRelativePath: 'dev/checkouts/old' }), { code: 'path-invalid' });
      const binding: DevVersionBinding = { schemaVersion: 1, installationId: 'home', operationId: 'op', releaseId: sourceOffer.releaseId, ...version,
        descriptorSha256: digest(canonicalJson(receipt)), inventorySha256: receipt.inventorySha256 };
      assert.deepEqual(assertDevVersionBinding(binding, location, receipt), binding);
      for (const mismatch of [{ installationId: 'another' }, { releaseId: `dev-${'0'.repeat(48)}` },
        { inventorySha256: '0'.repeat(64) }, { descriptorSha256: '0'.repeat(64) }, { versionName: linked.versionName }]) {
        assert.throws(() => assertDevVersionBinding({ ...binding, ...mismatch }, location, receipt), { code: 'candidate-conflict' });
      }
    } finally { store.close(); }
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('new dev inventory validates contained npm workspace links and rejects out-of-tree or ambiguous runtime files', { skip: process.platform === 'win32' }, async () => {
  const home = root(), directory = join(home, versionName);
  try {
    mkdirSync(directory, { mode: 0o700 });
    const target = 'packages/project-memory', path = 'node_modules/@insrc/project-memory';
    const lockfile = { packages: { '': { workspaces: [target] }, [target]: { name: '@insrc/project-memory' }, [path]: { link: true, resolved: target } } };
    const files: DevVersionInventory['files'] = [];
    function write(relative: string, bytes: string) {
      const file = join(directory, relative);
      mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, bytes, { mode: 0o644 });
      files.push({ path: relative, bytes: Buffer.byteLength(bytes), mode: 0o644, sha256: digest(bytes) });
    }
    write('package-lock.json', JSON.stringify(lockfile));
    for (const file of ['package.json', 'bootstrap.mjs', 'manager.mjs', 'native/control.node', 'out/daemon/index.js', 'out/cli/index.js', `${target}/index.js`]) write(file, file);
    mkdirSync(join(directory, 'node_modules/@insrc'), { recursive: true });
    const workspace = join(directory, path), link = '../../packages/project-memory';
    symlinkSync(link, workspace);
    const stat = lstatSync(directory, { bigint: true }), inventory = { schemaVersion: 2 as const, files, workspaceLinks: [{ path, target }] };
    const receipt = receiptFor({ versionName, directoryIdentity: { device: String(stat.dev), inode: String(stat.ino) } }, digest(canonicalJson(inventory)));
    assert.deepEqual(await verifyDevVersionInventory(directory, inventory, receipt), inventory);
    for (const alternate of ['src/index.ts', 'out/DAEMON/other.js', `${path}/index.js`]) {
      assert.throws(() => parseDevVersionInventory({ ...inventory, files: [...files, { ...files[0]!, path: alternate }] }, lockfile), { code: 'archive-unsafe' });
    }
    assert.throws(() => parseDevVersionInventory({ ...inventory, workspaceLinks: [{ path, target: '../project-memory' }] }, lockfile), { code: 'archive-unsafe' });
    unlinkSync(workspace); symlinkSync(home, workspace);
    await assert.rejects(verifyDevVersionInventory(directory, inventory, receipt), { code: 'archive-unsafe' });
    unlinkSync(workspace); symlinkSync(link, workspace);
    const hardLink = join(home, 'outside');
    linkSync(join(directory, 'out/daemon/index.js'), hardLink);
    await assert.rejects(verifyDevVersionInventory(directory, inventory, receipt), { code: 'archive-unsafe' });
    unlinkSync(hardLink);
    writeFileSync(join(directory, 'package-lock.json'), JSON.stringify({ ...lockfile, changed: true }));
    await assert.rejects(verifyDevVersionInventory(directory, inventory, receipt), { code: 'archive-unsafe' });
    writeFileSync(join(directory, 'package-lock.json'), JSON.stringify(lockfile));
    for (const path of ['out/extra.js', 'unsealed-root.mjs']) {
      writeFileSync(join(directory, path), 'extra');
      await assert.rejects(verifyDevVersionInventory(directory, inventory, receipt), { code: 'archive-unsafe' });
      unlinkSync(join(directory, path));
    }
    mkdirSync(join(directory, 'src'));
    assert.deepEqual(await verifyDevVersionInventory(directory, inventory, receipt), inventory);
    rmSync(join(directory, 'src'), { recursive: true });
    symlinkSync(home, join(directory, 'src'));
    await assert.rejects(verifyDevVersionInventory(directory, inventory, receipt), { code: 'archive-unsafe' });
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('legacy dev preparation records and bundle receipts retain their established paths', { skip: process.platform === 'win32' }, async () => {
  const record = { schemaVersion: 1, installationId: 'home', operationId: 'op', attemptId: 'attempt', sourceOffer,
    workerNonce: 'a'.repeat(32), stage: 'building', coordinatorRunId: '00000000-0000-4000-8000-000000000001', ...devPreparationPaths('op', 'attempt') };
  const legacy = parseDevPreparation(record);
  assert.deepEqual(legacy, record);
  assert.equal(legacy.checkoutRelativePath, 'dev/checkouts/attempt');
  assert.equal(legacy.stageRelativePath, 'install/staging/op-attempt');
  const version = parseDevPreparation({ ...record, schemaVersion: 2, ...devPreparationPaths('op', 'attempt', versionName),
    versionName, directoryIdentity: { device: '1', inode: '2' } });
  assert.equal(version.checkoutRelativePath, versionName);
  assert.equal(version.stageRelativePath, versionName);
  const home = root();
  try {
    const retained = devWorkerPaths(home, legacy);
    assert.equal(retained.checkout, join(home, 'dev/checkouts/attempt'));
    assert.equal(retained.stage, join(home, 'install/staging/op-attempt'));
    mkdirSync(retained.privateRoot, { recursive: true, mode: 0o700 });
    writeFileSync(retained.identity, canonicalJson({ operationId: record.operationId }), { mode: 0o600 });
    await assert.rejects(requireClosedDevAttempt(home, legacy, 'retry'), { code: 'preparation-uncertain' });
    assert.equal(lstatSync(retained.identity).isFile(), true);
    const devDirectory = join(home, 'releases', sourceOffer.releaseId), bundleDirectory = join(home, 'releases', 'bundle-release');
    mkdirSync(devDirectory, { recursive: true, mode: 0o700 }); mkdirSync(bundleDirectory, { mode: 0o700 });
    const inventorySha256 = digest('fixture inventory');
    const { manifest } = receiptFor(version, inventorySha256);
    const devReceipt: DevReleaseReceipt = { schemaVersion: 2, mode: 'dev', sourceOffer, manifest, inventorySha256,
      checkoutRelativePath: legacy.checkoutRelativePath };
    const asset = (name: string) => ({ url: `https://fixture.invalid/${name}`, bytes: 1, sha256: digest(name) });
    const payload = asset('payload.zip'), bundleManifest = { ...manifest, releaseId: 'bundle-release', payloadSha256: payload.sha256 };
    const bundleReceipt = { schemaVersion: 2, publication: 'qualified', manifest: bundleManifest, inventorySha256, payload,
      bootstrap: asset('bootstrap.mjs'), native: asset('control.node') };
    writeFileSync(join(devDirectory, '.dev-release.json'), canonicalJson(devReceipt), { mode: 0o600 });
    writeFileSync(join(bundleDirectory, '.release.json'), canonicalJson(bundleReceipt), { mode: 0o600 });
    assert.deepEqual(await readInstalledReceipt(devDirectory, linux), { mode: 'dev', manifest, receipt: devReceipt });
    assert.deepEqual(await readInstalledReceipt(bundleDirectory, linux), { mode: 'bundle', manifest: bundleManifest, descriptor: bundleReceipt });
  } finally { rmSync(home, { recursive: true, force: true }); }
});

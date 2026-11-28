import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync, readFileSync, renameSync, lstatSync } from 'node:fs';
import { dirname, join } from 'node:path';
import io from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import type { Target, ReleaseManifest } from '../contracts.js';
import { devRuntimeFixture } from './_dev-runtime-fixture.js';
import { createDevSourceOffer } from '../dev.js';
import { devDelivery, openPreparedDev } from '../dev-delivery.js';
import { openPreparedBundle } from '../bundle.js';
import { verifyDevToolchain } from '../dev-toolchain.js';
import { ControllerStore } from '../controller-store.js';
import { canonicalJson, digest } from '../release-descriptor.js';
import { runtimeStorePaths } from '../runtime-policy.js';
import { verifyDevPayload } from '../dev-payload.js';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
import { createIntegrityOperation, invalidateIntegrityOperation } from '../operation-integrity.js';
import { rememberCandidateIntegrity } from '../candidate-integrity.js';
import { resolveOperationRuntime } from '../runtime-binding.js';

test('dev candidate opening reuses the bundle runtime read-only and rejects missing runtime or foreign process', async t => {
  const capture = await ownedRuntimeHome('idr-'), home = capture.root;
  const target: Target = { os: process.platform as Target['os'], arch: process.arch as Target['arch'], baseline: 'read-only-fixture' };
  try {
    const { location, identity, runtime } = await devRuntimeFixture(home, target, 'fixture', capture);
    const root = runtimeStorePaths(home, identity).root, inode = lstatSync(root).ino;
    const offer = createDevSourceOffer({ kind: 'dev-source', delivery: { mode: 'dev', repository: join(home, 'unavailable-source'), branch: 'installer' },
      sourceCommit: 'a'.repeat(40), target, runtime: identity, recipeVersion: 'dev-v2-app-only' });
    // Controlled app bytes exercise receipt/inventory boundaries, not native app execution.
    const names = ['bootstrap.mjs', 'manager.mjs', 'native/control.node', 'package.json', 'out/installer/native/control.node',
      'out/installer/terminal-entry.js', 'out/installer/manager-entry.js', 'out/bin/insrc-mcp.js', 'out/daemon/index.js', 'out/cli/index.js', 'out/assets/model.dat', 'out/features/non-control.js', 'node_modules/fixture-native/addon.node'];
    const data = Buffer.from('controlled app fixture');
    const inventory = { schemaVersion: 1, files: names.map(path => ({ path, bytes: data.length, sha256: digest(data), mode: 0o644 })) };
    const inventoryBytes = canonicalJson(inventory), inventorySha256 = digest(inventoryBytes);
    const manifest: ReleaseManifest = { schemaVersion: 1, releaseId: offer.releaseId, sourceCommit: offer.sourceCommit, target, runtime: identity,
      payloadSha256: inventorySha256, daemonEntry: 'out/daemon/index.js', managerEntry: 'manager.mjs', tuiEntry: 'out/cli/index.js',
      protocolVersion: 1, compatiblePredecessors: [], migrations: [] };
    function writeApp(releaseId: string, receiptName: string, receipt: unknown): void {
      const directory = join(home, 'releases', releaseId);
      for (const name of names) { const file = join(directory, name); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, data); }
      writeFileSync(join(directory, 'inventory.json'), inventoryBytes);
      writeFileSync(join(directory, receiptName), canonicalJson(receipt), { mode: 0o600 });
    }
    writeApp(offer.releaseId, '.dev-release.json', { schemaVersion: 2, mode: 'dev', sourceOffer: offer, manifest, inventorySha256,
      checkoutRelativePath: 'dev/checkouts/never-built-here' });
    const asset = { url: 'https://example.invalid/app', bytes: data.length, sha256: digest(data) };
    writeApp('bundle-fixture', '.release.json', { schemaVersion: 2, publication: 'qualified', manifest: { ...manifest, releaseId: 'bundle-fixture' },
      inventorySha256, payload: { ...asset, sha256: inventorySha256 }, bootstrap: asset, native: asset });
    t.mock.method(ControllerStore.prototype, 'ensureRuntime', async () => assert.fail('Read-only opening attempted runtime acquisition'));
    const receiptBefore = readFileSync(join(home, 'releases', offer.releaseId, '.dev-release.json'));
    const dev = await openPreparedDev(location, offer.releaseId, target);
    const bundle = await openPreparedBundle(location, 'bundle-fixture', target);
    assert.deepEqual(dev.manifest.runtime, bundle.manifest.runtime);
    const tools = await verifyDevToolchain(location, identity, { requireCurrentProcess: false });
    assert.equal(tools.node, runtime.node); assert.equal(tools.npmCli, runtime.npmCli); assert.equal(tools.headers, runtime.headers);
    assert.equal(tools.nodeLib, runtime.nodeLib);
    await assert.rejects(verifyDevToolchain(location, identity), { code: 'runtime-invalid' });
    const devRoot = join(home, 'releases', offer.releaseId), bundleRoot = join(home, 'releases/bundle-fixture');
    let held = true;
    const operation = createIntegrityOperation(location, 'preparation', () => assert.equal(held, true));
    const delivery = devDelivery(target, { workerEntrypoint: join(home, 'no-worker') });
    const originalOpen = io.open, reads = new Map<string, number>();
    const tracked = [runtime.node, join(devRoot, 'out/features/non-control.js'), join(devRoot, 'node_modules/fixture-native/addon.node')];
    t.mock.method(io, 'open', async (...args: Parameters<typeof originalOpen>) => {
      if (typeof args[1] === 'number' && tracked.includes(String(args[0]))) reads.set(String(args[0]), (reads.get(String(args[0])) ?? 0) + 1);
      return originalOpen(...args);
    }); syncBuiltinESMExports();
    try {
      const prepared = await verifyDevPayload(devRoot, target, location, { integrity: operation });
      await rememberCandidateIntegrity(dev, location, prepared.inventory, operation);
      const first = await resolveOperationRuntime(location, identity, operation);
      assert.equal(await resolveOperationRuntime(location, identity, operation), first);
      await delivery.verify(dev, location, operation); await delivery.verify(dev, location, operation);
      await openPreparedDev(location, offer.releaseId, target, { integrity: operation });
      assert.deepEqual(tracked.map(path => reads.get(path)), [1, 1, 1], 'one parent full check and one canonical runtime verification per live operation');
      await delivery.verify(structuredClone(dev), location, operation);
      assert.deepEqual(tracked.map(path => reads.get(path)), [1, 2, 2], 'cloned candidate cannot reuse app proof');
      const serialized = JSON.parse(JSON.stringify(operation)) as typeof operation;
      await delivery.verify(dev, location, serialized); await delivery.verify(dev, location, serialized);
      assert.deepEqual(tracked.map(path => reads.get(path)), [3, 4, 4], 'serialized context never mints a cache capability');
      await assert.rejects(rememberCandidateIntegrity(dev, location, structuredClone(prepared.inventory), operation), /original operation-bound full verification/);
      await assert.rejects(delivery.verify(dev, location, operation), { code: 'candidate-conflict' });
    } finally { io.open = originalOpen; syncBuiltinESMExports(); }
    for (const [index, path] of tracked.slice(1).entries()) {
      const original = readFileSync(path), recovery = createIntegrityOperation(location, `recovery-${index}`, () => assert.equal(held, true));
      await delivery.verify(dev, location, recovery); // Positive baseline before each distinct corruption.
      writeFileSync(path, original.subarray(0, 1));
      const reopened = await openPreparedDev(location, offer.releaseId, target);
      const fresh = createIntegrityOperation(location, `fresh-${index}`, () => assert.equal(held, true));
      await assert.rejects(delivery.verify(reopened, location, fresh), { code: 'archive-unsafe', message: 'Immutable payload membership differs' });
      writeFileSync(path, original);
      await assert.rejects(delivery.verify(reopened, location, fresh), { code: 'candidate-conflict' });
      await delivery.verify(reopened, location, createIntegrityOperation(location, `restored-${index}`, () => assert.equal(held, true)));
      invalidateIntegrityOperation(recovery);
    }
    const cancellation = new AbortController(), cancelled = createIntegrityOperation(location, 'cancelled', () => assert.equal(held, true), cancellation.signal);
    await delivery.verify(dev, location, cancelled); cancellation.abort();
    await assert.rejects(delivery.verify(dev, location, cancelled), { name: 'AbortError' });
    await assert.rejects(delivery.verify(dev, location, cancelled), { code: 'candidate-conflict' });
    held = false;
    writeFileSync(join(devRoot, 'out/assets/model.dat'), Buffer.alloc(data.length, 120));
    const readdir = io.readdir, open = io.open;
    t.mock.method(io, 'readdir', ((path: unknown, ...args: unknown[]) => {
      assert.ok(![devRoot, bundleRoot].some(root => String(path).startsWith(root)), 'Installed opening must not walk the app tree');
      return Reflect.apply(readdir, io, [path, ...args]);
    }) as typeof io.readdir);
    t.mock.method(io, 'open', ((path: unknown, ...args: unknown[]) => {
      assert.ok(!String(path).replaceAll('\\', '/').endsWith('/out/assets/model.dat'), 'Installed opening must not hash app data');
      return Reflect.apply(open, io, [path, ...args]);
    }) as typeof io.open);
    syncBuiltinESMExports();
    try { await openPreparedDev(location, offer.releaseId, target); await openPreparedBundle(location, 'bundle-fixture', target); }
    finally { io.readdir = readdir; io.open = open; syncBuiltinESMExports(); }
    await assert.rejects(verifyDevPayload(devRoot, target, location), { code: 'archive-unsafe', message: 'Immutable payload digest or identity differs' });
    assert.equal(lstatSync(root).ino, inode);
    renameSync(root, `${root}.held`);
    try {
      await assert.rejects(openPreparedDev(location, offer.releaseId, target), { code: 'runtime-invalid' });
      assert.equal(lstatSync(`${root}.held`).ino, inode);
    } finally { renameSync(`${root}.held`, root); }
    assert.deepEqual(readFileSync(join(home, 'releases', offer.releaseId, '.dev-release.json')), receiptBefore);
    assert.equal(existsSync(join(home, 'dev/checkouts')), false);
    assert.equal(existsSync(join(home, 'install/controller.json')), false);
  } finally { t.mock.restoreAll(); syncBuiltinESMExports(); await capture.cleanup(); }
});

import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { assembleFixtureRelease } from '../../../scripts/package-installer.mjs';
import type { PreparedCandidate } from '../bundle.js';
import type { Delivery, ReleaseManifest } from '../contracts.js';
import { createDevSourceOffer } from '../dev.js';
import { assembleDevReleaseMetadata } from '../dev-payload.js';
import { resolveInstalledControl } from '../installed-receipt.js';
import { migrationControlEntry, migrationHookEntry } from '../migration-control.js';
import { preflightMigration } from '../migration-preflight.js';
import { canonicalJson, digest } from '../release-descriptor.js';
import type { PayloadInventory, ReleaseDescriptor } from '../release-descriptor.js';
import { extractSafeZip } from '../safe-zip.js';
import { devRuntimeFixture } from './_dev-runtime-fixture.js';
import { managerFixture } from './_manager-fixture.js';

const ordered = [
  { id: 'z-first', version: '1', module: 'out/daemon/first.js' },
  { id: 'a-second', version: '1', module: 'out/daemon/second.js' },
];
const marker = readFileSync(new URL('../migration-control.json', import.meta.url));
const script = Buffer.from("throw Error('Preflight must not execute a module');\n");

test('Migration upgrade capability can be checked without running a candidate module', async t => {
  const f = await managerFixture();
  try {
    const { identity, runtime } = await devRuntimeFixture(f.home, f.target, f.location.installationId, f.capture);
    const bundle: Delivery = { mode: 'bundle', repository: 'insors-ai/insrc', channel: 'stable' };
    const dev: Delivery = { mode: 'dev', repository: join(f.home, 'source'), branch: 'installer' };
    async function publish(delivery: Delivery, id: string, from?: string, missing = '') {
      const sourceCommit = (id === 'old' ? 'a' : 'b').repeat(40);
      const sourceOffer = delivery.mode === 'dev'
        ? createDevSourceOffer({ kind: 'dev-source', delivery, sourceCommit, target: f.target, runtime: identity, recipeVersion: 'dev-v2-app-only' }) : undefined;
      const releaseId = sourceOffer?.releaseId ?? id, directory = join(f.home, 'releases', releaseId);
      const files = new Map([
        ['bootstrap.mjs', script], ['manager.mjs', script], ['native/control.node', script],
        ['out/installer/lifetime-entry.js', script], ['out/daemon/managed-boot.js', script],
        ['out/daemon/index.js', script], ['out/cli/index.js', script], [migrationHookEntry, script], [migrationControlEntry, marker],
        ['package.json', Buffer.from('{"type":"module"}')], ['out/installer/native/control.node', script],
        ['out/installer/manager-entry.js', script], ['out/installer/terminal-entry.js', script], ['out/bin/insrc-mcp.js', script],
        ...ordered.map(hook => [hook.module, script] as const),
      ]);
      if (missing) files.delete(missing);
      for (const [path, bytes] of files) {
        const file = join(directory, path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, bytes, { mode: 0o644 });
      }
      const inventory: PayloadInventory = { schemaVersion: 1, files: [...files].map(([path, bytes]) =>
        ({ path, bytes: bytes.length, sha256: digest(bytes), mode: 0o644 })) };
      let inventoryBytes = delivery.mode === 'dev' ? canonicalJson(inventory) : JSON.stringify(inventory);
      const inventorySha256 = digest(inventoryBytes);
      const manifest: ReleaseManifest = { schemaVersion: 1, releaseId, sourceCommit, target: f.target, runtime: identity,
        payloadSha256: inventorySha256, daemonEntry: 'out/daemon/index.js', managerEntry: 'manager.mjs', tuiEntry: 'out/cli/index.js',
        protocolVersion: 1, compatiblePredecessors: from ? [from] : [], migrations: ordered };
      const asset = { url: 'https://fixture.invalid/artifact', bytes: script.length, sha256: digest(script) };
      const payload = new Map([...files].map(([name, bytes]) => [name, { bytes, mode: 0o644 }]));
      let receipt: unknown;
      if (sourceOffer) {
        const incomplete = new Map(payload);
        incomplete.delete(migrationHookEntry);
        assert.throws(() => assembleDevReleaseMetadata(incomplete, inventory, sourceOffer, 'dev/checkouts/fixture',
          { compatiblePredecessors: [], migrations: [] }), { code: 'migration-unavailable' });
        const built = assembleDevReleaseMetadata(payload, inventory, sourceOffer, 'dev/checkouts/fixture', manifest);
        inventoryBytes = built.inventoryBytes;
        receipt = JSON.parse(built.receiptBytes);
      } else if (!missing) {
        const published = join(f.home, `bundle-assembled-${id}`);
        const descriptor = await assembleFixtureRelease({ files: payload, directory: published, manifest,
          baseUrl: 'https://fixture.invalid', bootstrap: script, native: script }) as ReleaseDescriptor;
        const extracted = join(f.home, `bundle-extracted-${id}`);
        await extractSafeZip(join(published, 'payload.zip'), extracted, descriptor);
        inventoryBytes = readFileSync(join(extracted, 'inventory.json'), 'utf8');
        receipt = { ...descriptor, publication: 'qualified' };
      } else {
        // Control metadata for an older or damaged install, which the new publisher rejects.
        receipt = { schemaVersion: 2, publication: 'qualified', manifest, inventorySha256,
          payload: { ...asset, sha256: manifest.payloadSha256 }, bootstrap: asset, native: asset };
      }
      writeFileSync(join(directory, sourceOffer ? '.dev-release.json' : '.release.json'), canonicalJson(receipt), { mode: 0o600 });
      writeFileSync(join(directory, 'inventory.json'), inventoryBytes);
      return (await resolveInstalledControl(f.location, releaseId, f.target)).candidate;
    }
    const old = await publish(bundle, 'old');
    const candidate = await publish(bundle, 'next', old.releaseId);
    await t.test('Bundle and dev inventory the same migration runner and use the private Node runtime', async () => {
      const devOld = await publish(dev, 'old');
      const devCandidate = await publish(dev, 'next', devOld.releaseId);
      const selected = [];
      for (const [mode, predecessor, prepared] of [[bundle, old, candidate], [dev, devOld, devCandidate]] as const) {
        await preflightMigration(f.location, f.target, prepared, predecessor.releaseId, mode);
        const control = await resolveInstalledControl(f.location, prepared.releaseId, f.target);
        assert.equal(control.runtime.node, runtime.node);
        assert.ok(!control.runtime.node.startsWith(prepared.directory));
        assert.deepEqual(control.candidate.manifest.migrations, ordered);
        assert.ok(control.inventory.files.some(file => file.path === migrationHookEntry));
        selected.push(control.inventory.files.find(file => file.path === migrationHookEntry)?.sha256);
      }
      assert.deepEqual(selected, [digest(script), digest(script)]);
      await assert.rejects(preflightMigration(f.location, f.target, devCandidate, devOld.releaseId, { ...dev, branch: 'wrong' }),
        { code: 'source-incompatible' });
    });
    await t.test('Preflight rejects an unsupported predecessor or missing runner before shutdown', async () => {
      f.peers.preflightUpgrade = (prepared, predecessor, mode, integrity) => preflightMigration(f.location, f.target, prepared, predecessor, mode, integrity);
      const manager = f.manager();
      async function rejectBeforeShutdown(prepared: PreparedCandidate, op: string, code: string) {
        Object.assign(f.next, prepared);
        const offer = await manager.checkUpgrade();
        const result = await manager.execute({ protocolVersion: 1, action: 'upgrade', operationId: op,
          acceptedOfferId: offer?.offerId, installationId: f.location.installationId });
        assert.equal(result.state.errorCode, code);
        assert.deepEqual(f.state.shutdowns, []);
        assert.deepEqual(f.state.migrations, []);
      }
      delete f.peers.preflightUpgrade;
      await rejectBeforeShutdown(candidate, 'missing-preflight', 'capability-unavailable');
      f.peers.preflightUpgrade = (prepared, predecessor, mode, integrity) => preflightMigration(f.location, f.target, prepared, predecessor, mode, integrity);
      const noRunner = await publish(bundle, 'no-runner', old.releaseId, migrationHookEntry);
      // The existing fixture delivery verifies an immutable root marker.
      writeFileSync(join(noRunner.directory, 'marker'), noRunner.releaseId);
      await rejectBeforeShutdown(noRunner, 'missing-runner', 'migration-unavailable');
      writeFileSync(join(candidate.directory, ordered[0]!.module), 'tampered');
      await rejectBeforeShutdown(candidate, 'tampered-module', 'candidate-conflict');
      writeFileSync(join(candidate.directory, ordered[0]!.module), script);
      rmSync(join(old.directory, migrationControlEntry));
      await publish(bundle, 'old', undefined, migrationControlEntry);
      await rejectBeforeShutdown(candidate, 'unsupported-predecessor', 'migration-unavailable');
    });
  } finally { await f.cleanup(); }
});

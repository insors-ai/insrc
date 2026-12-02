import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { buildSync } from 'esbuild';
import type { ControllerSnapshot, Delivery } from '../contracts.js';
import { ControllerStore } from '../controller-store.js';
import { createDevSourceOffer } from '../dev.js';
import { migrationReceiptPath } from '../lifecycle-evidence.js';
import { observeInstallation } from '../manager-observation.js';
import { controlBinding } from '../native.js';
import type { LaunchAdmission } from '../peer-contracts.js';
import { canonicalJson, digest } from '../release-descriptor.js';
import { installedControlFixture } from './_installed-control-fixture.js';
import { managerFixture } from './_manager-fixture.js';

type Fixture = Awaited<ReturnType<typeof managerFixture>>;

function commit(f: Fixture, edit: (snapshot: ControllerSnapshot) => ControllerSnapshot): void {
  const store = ControllerStore.acquire(f.location);
  try {
    const prior = store.inspect();
    assert.equal(prior.kind, 'present');
    store.commit({ ...edit(prior.snapshot), revision: prior.snapshot.revision + 1 }, prior.snapshot.revision);
  } finally { store.close(); }
}

test('managed bundle and dev selection use verified control and reject changed state', async t => {
  const f = await managerFixture();
  try {
    const runtime = await installedControlFixture(f.location, f.target, f.old, f.capture);
    const bundle = await observeInstallation(f.manager());
    assert.equal(bundle.status, 'uncertain', 'a selected receipt alone does not prove daemon exit');
    assert.deepEqual(bundle.selected, {
      mode: 'bundle', releaseId: 'old', node: runtime.node, managerEntry: join(f.old.directory, 'manager.mjs'),
      endpoint: f.location.daemonEndpoint,
    });

    const delivery: Delivery = { mode: 'dev', repository: join(f.home, 'unavailable-source'), branch: 'installer' };
    const sourceOffer = createDevSourceOffer({
      kind: 'dev-source', delivery, sourceCommit: f.old.manifest.sourceCommit, target: f.target,
      runtime: runtime.identity, recipeVersion: 'dev-v2-app-only',
    });
    const dev = { ...f.next, releaseId: sourceOffer.releaseId, directory: join(f.home, 'releases', sourceOffer.releaseId) };
    dev.manifest = { ...dev.manifest, releaseId: dev.releaseId, runtime: runtime.identity };
    await installedControlFixture(f.location, f.target, dev, f.capture);
    const descriptorPath = join(dev.directory, '.release.json');
    const descriptor = readFileSync(descriptorPath);
    unlinkSync(descriptorPath);
    writeFileSync(join(dev.directory, '.dev-release.json'), canonicalJson({
      schemaVersion: 2, mode: 'dev', sourceOffer, manifest: { ...dev.manifest, payloadSha256: dev.inventorySha256 },
      inventorySha256: dev.inventorySha256, checkoutRelativePath: 'dev/checkouts/fixture',
    }), { mode: 0o600 });
    commit(f, snapshot => ({ ...snapshot, installation: { ...snapshot.installation, delivery, activeReleaseId: dev.releaseId } }));
    const observed = await observeInstallation(f.manager());
    assert.equal(observed.selected?.mode, 'dev');
    assert.equal(observed.selected?.releaseId, dev.releaseId);
    assert.equal(observed.selected?.node, runtime.node);
    writeFileSync(descriptorPath, descriptor, { mode: 0o600 });
    assert.equal((await observeInstallation(f.manager())).selected, undefined);
    unlinkSync(descriptorPath);

    const manager = f.manager();
    const inspect = manager.inspect.bind(manager);
    t.mock.method(manager, 'inspect', () => {
      const previous = inspect();
      commit(f, snapshot => snapshot);
      return previous;
    });
    assert.deepEqual(await observeInstallation(manager), {
      schemaVersion: 1, installationId: f.location.installationId, target: f.target, status: 'uncertain', code: 'inspection-uncertain',
    });
    const absentLock = join(f.home, 'install', 'daemon-data.lock');
    assert.equal(existsSync(absentLock), false);
    assert.throws(() => controlBinding().acquireExisting!(absentLock), { code: 'lock-invalid' });
    assert.equal(existsSync(absentLock), false);
  } finally { await f.cleanup(); }
});

test('installed manager emits typed inspection separately from the legacy NDJSON wire', async () => {
  const f = await managerFixture();
  try {
    const managerPath = join(f.old.directory, f.old.manifest.managerEntry);
    buildSync({
      entryPoints: [fileURLToPath(new URL('../manager-entry.ts', import.meta.url))], outfile: managerPath,
      bundle: true, platform: 'node', format: 'esm', target: 'node22',
      define: { __INSRC_INSTALLER_TARGET__: JSON.stringify(f.target) },
      banner: { js: 'import {createRequire as __insrcCreateRequire} from "node:module"; const require=__insrcCreateRequire(import.meta.url);' },
    });
    const runtime = await installedControlFixture(f.location, f.target, f.old, f.capture);
    const args = ['--home', f.home, '--installation-id', f.location.installationId];
    const launch = (mode: string[], input?: string) => {
      const run = spawnSync(runtime.node, [managerPath, ...mode, ...args], { input, encoding: 'utf8', timeout: 45_000 });
      assert.ifError(run.error);
      assert.equal(run.status, 0, run.stderr);
      assert.equal(run.stdout.trimEnd().split('\n').length, 1);
      return JSON.parse(run.stdout);
    };
    const controllerPath = join(f.home, 'install', 'controller.json');
    const before = readFileSync(controllerPath);
    const typed = launch(['--inspect-v1']);
    assert.equal(typed.schemaVersion, 1);
    assert.equal(typed.selected.releaseId, 'old');
    assert.equal(typed.selected.managerEntry, managerPath);
    assert.equal(typed.status, 'uncertain');
    assert.deepEqual(launch([], JSON.stringify({ protocolVersion: 1, operationId: 'legacy-client', action: 'inspect',
      installationId: f.location.installationId }) + '\n'), {
      protocolVersion: 1, kind: 'result', operationId: 'legacy-client',
      state: { operationId: 'legacy-client', phase: 'ready',
        message: canonicalJson({ activeReleaseId: 'old', installationId: f.location.installationId, revision: 0 }) },
      retryable: false,
    });
    assert.deepEqual(readFileSync(controllerPath), before);
  } finally { await f.cleanup(); }
});

test('blocked upgrade reports exact retry and projects only verified hook diagnostics', async () => {
  const f = await managerFixture();
  try {
    await installedControlFixture(f.location, f.target, f.old, f.capture);
    const hook = { id: 'schema', version: '3', module: 'out/hook.js' };
    f.next.manifest = { ...f.next.manifest, migrations: [hook] };
    const hookBytes = 'export const hook = {};';
    mkdirSync(join(f.next.directory, 'out'), { recursive: true });
    writeFileSync(join(f.next.directory, hook.module), hookBytes);
    await installedControlFixture(f.location, f.target, f.next, f.capture);
    const operationId = 'failed-upgrade';
    const directory = join(f.home, 'install', 'operations', operationId);
    mkdirSync(directory, { mode: 0o700, recursive: true });
    const privateWrite = (name: string, value: unknown) =>
      writeFileSync(join(directory, name + '.json'), canonicalJson(value), { mode: 0o600 });
    const secret = 'c'.repeat(64);
    const receiptIdentity = {
      installationId: f.location.installationId, operationId, candidateReleaseId: f.next.releaseId,
      candidateInventorySha256: f.next.inventorySha256, sessionId: 'migration-session', childInstanceId: 'migration-instance',
      completionNonce: secret,
    };
    const admission: LaunchAdmission = {
      ...receiptIdentity, schemaVersion: 1, purpose: 'migration', ownerNonce: 'd'.repeat(64),
      controllerRevision: 1, receiptPath: migrationReceiptPath(f.location, receiptIdentity),
    };
    const { releaseId, descriptorSha256, payloadSha256, inventorySha256 } = f.next;
    privateWrite('candidate', { releaseId, descriptorSha256, payloadSha256, inventorySha256 });
    privateWrite('admission', admission);
    privateWrite('interruption', { phase: 'migrating' });
    privateWrite('intent', { protocolVersion: 1, operationId, installationId: f.location.installationId, action: 'upgrade', acceptedOfferId: 'e'.repeat(64) });
    const journal = { schemaVersion: 1, admission, fromReleaseId: f.old.releaseId, revision: 1, status: 'blocked', detail: secret,
      hooks: [{ index: 0, id: hook.id, version: hook.version, stage: 'run', runStarted: true, testPassed: false, moduleDigest: digest(hookBytes) }] };
    privateWrite('migration-journal', journal);
    commit(f, snapshot => ({ ...snapshot, installation: { ...snapshot.installation, operationId }, operation: { operationId,
      phase: 'blocked', candidateId: releaseId, predecessorId: f.old.releaseId, hookId: hook.id, hookStage: 'run', errorCode: 'migration-hook-failed', message: secret } }));

    const projected = await observeInstallation(f.manager());
    assert.equal(projected.status, 'blocked');
    assert.deepEqual(projected.retry, { kind: 'upgrade', operationId });
    assert.deepEqual(projected.active, { operationId, phase: 'blocked', errorCode: 'migration-hook-failed',
      hook: { id: 'schema', version: '3', stage: 'run' } });
    assert.equal(projected.last?.operationId, 'previous');
    assert.doesNotMatch(JSON.stringify(projected), /cccccccccccc|dddddddddddd|eeeeeeeeeeee|moduleDigest|migration-journal/);

    privateWrite('migration-journal', { ...journal, admission: { ...admission, sessionId: 'foreign-session' } });
    assert.equal((await observeInstallation(f.manager())).active?.hook, undefined);
    privateWrite('interruption', { phase: 'blocked' });
    assert.equal((await observeInstallation(f.manager())).retry, undefined);
    privateWrite('interruption', { phase: 'migrating' });
    privateWrite('intent', { protocolVersion: 1, operationId: 'another-operation', installationId: f.location.installationId,
      action: 'upgrade', acceptedOfferId: 'e'.repeat(64) });
    assert.equal((await observeInstallation(f.manager())).retry, undefined);
  } finally { await f.cleanup(); }
});

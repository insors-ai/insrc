import { register } from 'tsx/esm/api';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, lstatSync, readFileSync, readdirSync, readlinkSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRun } from '../../../scripts/test-harness/context.mjs';
import { withRun } from '../../../scripts/test-harness/process.mjs';
import { createDevPayloadRepository } from './dev-source-fixture.mjs';

register();
const root = process.argv[2], runtimeDirectory = process.argv[3];
const home = join(root, 'h'), repository = join(root, 'r'), adapter = join(root, 'control.cjs');
const binding = join(root, 'control.node');
const base = createRun(root, { mode: 'build' });
const run = { ...base, environment: () => ({ ...base.environment(), INSRC_BUILD_CONFIRM_CLOSURE: '1' }) };
await withRun(run, async scope => {
  const compiler = await scope.start('cc', ['-std=c11', '-Wall', '-Wextra', '-Werror', '-shared', '-fPIC',
    ...(process.platform === 'darwin' ? ['-undefined', 'dynamic_lookup'] : ['-D_GNU_SOURCE']), '-I', join(runtimeDirectory, 'include/node'),
    fileURLToPath(new URL('../native/control.c', import.meta.url)), '-o', binding]);
  assert.equal(compiler.code, 0, readFileSync(compiler.log, 'utf8'));
  writeFileSync(adapter, `const native = require(${JSON.stringify(binding)}); module.exports = Object.create(native, {
    devFilesystemBarrier: { value(fd) { native.devFilesystemBarrier(process.env.INSRC_TEST_DEV_BARRIER_FAILURE === '1' ? -1 : fd); } }
  });`);
  const hook = registerHooks({ resolve(specifier, context, next) {
    return next(specifier === '../../out/installer/native/control.node' ? adapter : specifier, context);
  } });
  try {
    const { ControllerStore, resolveInstalledReleaseDirectory } = await import('../controller-store.ts');
    const { devDelivery } = await import('../dev-delivery.ts');
    const { devWorkerPaths, readVerifiedDevBuildResult } = await import('../dev-worker.ts');
    const { runtimeArchive } = await import('../runtime-policy.ts');
    const { devRuntimeFixture } = await import('./_dev-runtime-fixture.ts');
    const { controlBinding } = await import('../native.ts');
    assert.equal(typeof controlBinding().devFilesystemBarrier, 'function');
    const target = { os: process.platform, arch: process.arch, baseline: 'fixture' };
    const runtime = { version: '22.22.1', target, sha256: runtimeArchive(target).sha256, relativeExecutable: 'bin/node' };
    const { git, delivery } = await createDevPayloadRepository(run, scope, repository, target, runtime);
    appendFileSync(join(repository, 'scripts/npm-probe.cjs'), `\nfs.writeFileSync('.insrc/tmp/dev-preparation/npm-ran', '', { flag: 'wx' });\n`);
    const bundledTool = `node_modules/@esbuild/${target.os}-${target.arch}/bin/esbuild`, toolShim = 'node_modules/esbuild/bin/esbuild';
    appendFileSync(join(repository, 'scripts/build-fixture.mjs'), `
const { linkSync } = await import('node:fs');
const bundledTool = ${JSON.stringify(bundledTool)}, toolShim = ${JSON.stringify(toolShim)};
mkdirSync(dirname(bundledTool), { recursive: true }); mkdirSync(dirname(toolShim), { recursive: true });
writeFileSync(bundledTool, 'fixture build binary', { mode: 0o755 }); linkSync(bundledTool, toolShim);
writeFileSync('.insrc/tmp/dev-preparation/build-ran', '', { flag: 'wx' });
`);
    await git(['add', 'scripts'], repository); await git(['commit', '-m', 'record one npm and compile invocation'], repository);
    const { location, runtime: verifiedRuntime } = await devRuntimeFixture(home, target);
    const workerEntrypoint = fileURLToPath(new URL('./dev-manager-fixture.mjs', import.meta.url));
    const port = devDelivery(target, { workerEntrypoint, versionedPreparation: true, environment: () => process.env });
    const offer = await port.resolve(delivery);
    let owner = ControllerStore.acquire(location), snapshot, minute = 0;
    const alias = join(home, 'daemon');
    try {
      function begin(operationId, incumbent) {
        const revision = snapshot ? snapshot.revision + 1 : 0;
        const next = { schemaVersion: 1, revision, installation: { schemaVersion: 1, installationId: location.installationId,
          dataHome: home, delivery, operationId, activeReleaseId: incumbent }, operation: { operationId, phase: 'preparing', predecessorId: incumbent } };
        owner.commit(next, snapshot?.revision ?? null); snapshot = next;
        const allocateAt = new Date(Date.UTC(2026, 11, 11, 0, ++minute));
        return { operationId, readCheckpoint: () => owner.readOperationData(operationId, 'dev-preparation'),
          checkpoint(record) { owner.writeOperationData(operationId, 'dev-preparation', record, this.readCheckpoint() !== undefined); },
          reserveVersion: () => owner.reserveDevVersion(operationId, allocateAt), bindVersion: value => owner.writeDevVersionBinding(value) };
      }
      const lease = { location, assertHeld: () => owner.assertHeld(), inspect: () => owner.inspect(),
        ensureRuntime: (...args) => owner.ensureRuntime(...args), publishCandidate() { assert.fail('version duplicated into legacy publication'); } };
      const first = begin('first');
      const candidate = await port.prepare(lease, offer, first);
      const record = first.readCheckpoint(), paths = devWorkerPaths(home, record);
      assert.equal(record.schemaVersion, 2); assert.equal(record.stage, 'prepared');
      assert.equal(candidate.directory, paths.checkout); assert.equal(paths.stage, paths.checkout);
      assert.equal(existsSync(join(home, 'releases')), false); assert.equal(existsSync(join(home, 'dev')), false);
      assert.deepEqual(readdirSync(home).filter(name => name.startsWith('daemon-')), [record.versionName]);
      const npm = JSON.parse(readFileSync(join(paths.privateRoot, 'profile-observation.json'), 'utf8'));
      assert.equal(npm.node, verifiedRuntime.node);
      assert.equal(npm.npm, join(paths.workspace, 'writable-sdk/lib/node_modules/npm/bin/npm-cli.js'));
      assert.deepEqual(readFileSync(npm.npm), readFileSync(verifiedRuntime.npmCli));
      const journal = readFileSync(join(paths.workspace, 'child-admissions.jsonl'), 'utf8');
      assert.equal(existsSync(join(paths.privateRoot, 'npm-ran')), true);
      assert.equal(existsSync(join(paths.privateRoot, 'build-ran')), true);
      assert.equal(readlinkSync(join(paths.checkout, 'node_modules/@insrc/fixture')), '../../packages/fixture');
      const installedTool = lstatSync(join(paths.checkout, bundledTool)), installedShim = lstatSync(join(paths.checkout, toolShim));
      assert.equal(installedTool.nlink, 1); assert.equal(installedShim.nlink, 1); assert.notEqual(installedTool.ino, installedShim.ino);
      assert.equal((await readVerifiedDevBuildResult(home, record)).outcome, 'prepared');
      owner.close(); owner = ControllerStore.acquire(location);
      assert.deepEqual(await port.resumePreparation(lease, first), candidate);
      assert.equal(readFileSync(join(paths.workspace, 'child-admissions.jsonl'), 'utf8'), journal);
      process.stdout.write('build sealed\n');
      symlinkSync(record.versionName, alias);

      async function nextOffer(value) {
        writeFileSync(join(repository, 'src/main.ts'), `export const source = ${value};`);
        await git(['add', 'src/main.ts'], repository); await git(['commit', '-m', `fixture generation ${value}`], repository);
        return port.resolve(delivery);
      }
      const second = begin('barrier', candidate.releaseId), successor = await nextOffer(2);
      process.env.INSRC_TEST_DEV_BARRIER_FAILURE = '1';
      try {
        await assert.rejects(port.prepare(lease, successor, second), error =>
          error.code === 'preparation-uncertain' && error.cause?.code === 'durability-invalid');
      }
      finally { delete process.env.INSRC_TEST_DEV_BARRIER_FAILURE; }
      const closed = second.readCheckpoint(), closedPaths = devWorkerPaths(home, closed);
      const closedJournal = readFileSync(join(closedPaths.workspace, 'child-admissions.jsonl'), 'utf8');
      assert.equal(resolveInstalledReleaseDirectory(location, successor.releaseId).binding, undefined);
      assert.equal(owner.inspect().snapshot.installation.activeReleaseId, candidate.releaseId);
      assert.equal(readlinkSync(alias), record.versionName);
      owner.close(); owner = ControllerStore.acquire(location);
      assert.equal((await port.resumePreparation(lease, second)).directory, closedPaths.checkout);
      assert.equal(readFileSync(join(closedPaths.workspace, 'child-admissions.jsonl'), 'utf8'), closedJournal);
      assert.equal(owner.inspect().snapshot.installation.activeReleaseId, candidate.releaseId);

      const third = begin('probe', candidate.releaseId), bad = await nextOffer(3);
      const failingProbe = devDelivery(target, { workerEntrypoint, versionedPreparation: true,
        environment: () => ({ ...process.env, INSRC_DEV_PAYLOAD_CASE: 'probe' }) });
      await assert.rejects(failingProbe.prepare(lease, bad, third), { code: 'source-build-failed' });
      assert.equal(third.readCheckpoint().stage, 'failed');
      assert.equal(owner.inspect().snapshot.installation.activeReleaseId, candidate.releaseId);
      assert.equal(readlinkSync(alias), record.versionName);
      assert.equal(resolveInstalledReleaseDirectory(location, bad.releaseId).binding, undefined);
      process.stdout.write('failures contained\n');
    } finally {
      owner.close();
      if (existsSync(alias)) unlinkSync(alias);
    }
  } finally { hook.deregister(); }
});

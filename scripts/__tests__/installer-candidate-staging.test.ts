import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { test, type TestContext } from 'node:test';
import { ZipFile } from 'yazl';
import { privateRuntimeIdentity } from '../../src/installer/runtime-policy.js';
import { digest, parseReleaseDescriptor } from '../../src/installer/release-descriptor.js';
import { migrationPublicationEntries } from '../../src/installer/migration-control.js';
import type { Target } from '../../src/installer/contracts.js';
import { readQualifiedInstallerAssets, stageVsCodeInstallerAssets, verifyVsCodeInstallerVsix } from '../../vscode-plugin/scripts/installer-package.js';
import { stageJetBrainsInstallerAssets, verifyJetBrainsInstallerZip } from '../../jetbrains-plugin/scripts/installer-package.js';
import { readInstallerAssets, installerAssetNames, isInstallerTarget } from '../../vscode-plugin/src/installer-assets.js';
import { createRun } from '../test-harness/context.mjs';
import { assemblePrivateInstallerContent, collectProductionPayload } from '../package-installer.mjs';
import { commitPrivateStage } from '../stage-installer-candidate.mjs';

async function zip(path: string, files: Record<string, Buffer>) {
  const archive = new ZipFile();
  for (const [name, content] of Object.entries(files)) archive.addBuffer(content, name);
  const closed = pipeline(archive.outputStream, createWriteStream(path));
  archive.end();
  await closed;
}

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'insrc-private-stage-'));
  const run = createRun(root, { mode: 'build' });
  t.after(async () => {
    try {
      run.transition('draining');
      run.release({ confirmedClosed: true });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  const host = process.platform + '-' + process.arch;
  if (!isInstallerTarget(host)) throw new Error('Staging fixture needs a supported native target');
  const target = { os: process.platform, arch: process.arch, baseline: 'test-native' } as Target;
  const releaseId = 'private-stage', manifest = {
    schemaVersion: 1, releaseId, sourceCommit: 'a'.repeat(40), target, runtime: privateRuntimeIdentity(target),
    daemonEntry: 'out/daemon/index.js', tuiEntry: 'out/cli/index.js', managerEntry: 'manager.mjs',
    protocolVersion: 1, compatiblePredecessors: ['private-old'], migrations: [],
  };
  const required = new Set(['out/daemon/index.js', 'out/cli/index.js', 'out/installer/manager-entry.js',
    'out/installer/terminal-entry.js', ...migrationPublicationEntries]);
  for (const name of required) {
    const output = join(root, name);
    await mkdir(dirname(output), { recursive: true });
    await copyFile(name, output);
  }
  await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'private-candidate-fixture', type: 'module', version: '1.0.0' }));
  const bootstrap = Buffer.from('export {};');
  const native = await readFile('out/installer/native/control.node');
  const bootstrapInput = join(root, 'bootstrap.mjs'), nativeInput = join(root, 'control.node');
  await writeFile(bootstrapInput, bootstrap);
  await writeFile(nativeInput, native);
  const files = collectProductionPayload(root);
  files.set('manager.mjs', { bytes: bootstrap, mode: 0o644, source: bootstrapInput });
  files.set('bootstrap.mjs', { bytes: bootstrap, mode: 0o644, source: bootstrapInput });
  files.set('native/control.node', { bytes: native, mode: 0o755, source: nativeInput });
  const release = join(root, 'candidate');
  const content = await assemblePrivateInstallerContent(run, {
    files, directory: release, manifest, baseUrl: 'https://example.invalid/insrc',
    bootstrap, native, generatedInputs: [bootstrapInput, nativeInput],
  });
  return { root, run, release, content, files, host, target };
}

test('private-native-stage-uses-production-artifacts-without-publication-output', async t => {
  const { root, run, release, content, host, target } = await fixture(t);
  assert.equal(content.kind, 'installer-release-content');
  assert.equal(content.schemaVersion, 3);
  assert.equal(Object.hasOwn(content, 'publication'), false);
  assert.equal(content.payload.sha256, digest(await readFile(join(release, 'payload.zip'))));
  assert.equal(content.bootstrap.sha256, digest(await readFile(join(release, 'bootstrap.mjs'))));
  assert.equal(content.native.sha256, digest(await readFile(join(release, 'control.node'))));
  assert.deepEqual((await readdir(release)).sort(), ['bootstrap.mjs', 'control.node', 'install.sh', 'installer-assets.json', 'payload.zip', 'release.json']);
  assert.throws(() => parseReleaseDescriptor(content, { target }), /unqualified/);
  assert.throws(() => readQualifiedInstallerAssets(release, host), /qualified release/);
  const final = join(root, 'private-stage');
  await commitPrivateStage(run, release, final);
  await assert.rejects(commitPrivateStage(run, release, final), /already exists/);
  assert.equal(content.payload.sha256, digest(await readFile(join(final, 'payload.zip'))));
});

test('private-staging-uses-canonical-script-and-ide-package-bytes', async t => {
  const { root, run, release, host } = await fixture(t);
  const files = readInstallerAssets(release);
  const env = Object.fromEntries(['INSRC_TEST_ROOT', 'INSRC_TEST_RUN_ID'].map(key => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env['INSRC_TEST_ROOT'] = run.root;
  process.env['INSRC_TEST_RUN_ID'] = run.runId;
  await writeFile(join(run.workspace, 'private-installer-assets.json'), JSON.stringify({
    schemaVersion: 1, runId: run.runId, directory: release, target: host,
    sha256: Object.fromEntries(installerAssetNames.map(name => [name, digest(files[name])])),
  }), { flag: 'wx', mode: 0o600 });

  const extensionRoot = join(root, 'vscode-plugin'), resources = join(root, 'jetbrains-resources');
  stageVsCodeInstallerAssets(extensionRoot, release, host, true);
  stageJetBrainsInstallerAssets(resources, release, host, true);
  const vsixEntries: Record<string, Buffer> = {
    'extension.vsixmanifest': Buffer.from('<PackageManifest><Metadata><Identity Id="insrc-vscode" TargetPlatform="' + host + '" /></Metadata></PackageManifest>'),
  };
  const jarEntries: Record<string, Buffer> = {};
  for (const name of installerAssetNames) {
    const vsixAsset = await readFile(join(extensionRoot, 'assets/installer', name));
    const jetbrainsAsset = await readFile(join(resources, 'installer', name));
    assert.deepEqual(vsixAsset, files[name]);
    assert.deepEqual(jetbrainsAsset, files[name]);
    vsixEntries['extension/assets/installer/' + name] = vsixAsset;
    jarEntries['insrc/installer/' + name] = jetbrainsAsset;
  }
  const vsix = join(root, 'extension.vsix'), jar = join(root, 'insrc-jetbrains.jar'), plugin = join(root, 'plugin.zip');
  await zip(vsix, vsixEntries);
  await zip(jar, jarEntries);
  await zip(plugin, { 'insrc-jetbrains/lib/insrc-jetbrains.jar': await readFile(jar) });
  await verifyVsCodeInstallerVsix(vsix, release, host, true);
  await verifyJetBrainsInstallerZip(plugin, release, host, true);
  await assert.rejects(verifyVsCodeInstallerVsix(vsix, release, host), /qualified release/);
  await assert.rejects(verifyJetBrainsInstallerZip(plugin, release, host), /qualified release/);
  await writeFile(join(release, 'install.sh'), 'other launcher');
  assert.throws(() => stageVsCodeInstallerAssets(extensionRoot, release, host, true), /writer admission/);
});

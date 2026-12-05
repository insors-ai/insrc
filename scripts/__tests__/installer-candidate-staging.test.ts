import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { chmod, copyFile, mkdir, mkdtemp, readdir, readFile, realpath, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { test, type TestContext } from 'node:test';
import { ZipFile } from 'yazl';
import { privateRuntimeIdentity, runtimePolicy } from '../../src/installer/runtime-policy.js';
import { digest, parseReleaseDescriptor } from '../../src/installer/release-descriptor.js';
import { migrationPublicationEntries } from '../../src/installer/migration-control.js';
import { extractSafeZip } from '../../src/installer/safe-zip.js';
import type { Target } from '../../src/installer/contracts.js';
import { readQualifiedInstallerAssets, stageVsCodeInstallerAssets, verifyVsCodeInstallerVsix } from '../../vscode-plugin/scripts/installer-package.js';
import { stageJetBrainsInstallerAssets, verifyJetBrainsInstallerZip } from '../../jetbrains-plugin/scripts/installer-package.js';
import { readInstallerAssets, installerAssetNames, isInstallerTarget } from '../../vscode-plugin/src/installer-assets.js';
import { createRun } from '../test-harness/context.mjs';
import { processScope } from '../test-harness/process.mjs';
import { assemblePrivateInstallerContent, bundleControlEntrypoint, collectProductionPayload } from '../package-installer.mjs';
import { commitPrivateStage, finishPrivateCandidate, stageCandidateIdePackages } from '../stage-installer-candidate.mjs';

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
  const scope = processScope(run);
  t.after(async () => {
    run.transition('draining');
    run.release({ confirmedClosed: await scope.drain() });
    await rm(root, { recursive: true, force: true });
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
  const native = await readFile('out/installer/native/control.node');
  const esbuild = 'node_modules/@esbuild/' + host + '/bin/esbuild';
  await mkdir(dirname(join(root, esbuild)), { recursive: true });
  await copyFile(esbuild, join(root, esbuild));
  const bootstrapInput = join(root, 'bootstrap.mjs'), managerInput = join(root, 'manager.mjs');
  const nativeInput = join(root, 'control.node');
  await bundleControlEntrypoint(run, scope, resolve('out/installer/terminal-entry.js'), bootstrapInput, target);
  await bundleControlEntrypoint(run, scope, resolve('out/installer/manager-entry.js'), managerInput, target);
  const bootstrap = await readFile(bootstrapInput);
  await writeFile(nativeInput, native);
  const files = collectProductionPayload(root);
  files.set('manager.mjs', { bytes: await readFile(managerInput), mode: 0o644, source: managerInput });
  files.set('bootstrap.mjs', { bytes: bootstrap, mode: 0o644, source: bootstrapInput });
  files.set('native/control.node', { bytes: native, mode: 0o755, source: nativeInput });
  const release = join(root, 'candidate');
  const content = await assemblePrivateInstallerContent(run, {
    files, directory: release, manifest, baseUrl: 'https://example.invalid/insrc',
    bootstrap, native, generatedInputs: [bootstrapInput, managerInput, nativeInput],
  });
  return { root, run, release, content, files, host, target };
}

test('private-native-stage-uses-production-artifacts-without-publication-output', async t => {
  const { root, run, release, content, files, host, target } = await fixture(t);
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
  await chmod(root, 0o755);
  await assert.rejects(commitPrivateStage(run, release, final), /owned and accessible only/);
  await chmod(root, 0o700);
  await mkdir(final, { mode: 0o700 });
  await assert.rejects(commitPrivateStage(run, release, final), { code: 'candidate-exists' });
  assert.deepEqual(await readdir(final), []);
  await rmdir(final);
  await commitPrivateStage(run, release, final);
  const payload = join(final, 'payload.zip');
  assert.equal(content.payload.sha256, digest(await readFile(payload)));
  const extraction = join(root, 'consumer-extraction');
  await mkdir(extraction);
  assert.equal((await extractSafeZip(payload, extraction, content)).files.length, files.size);
});

test('private-staging-uses-canonical-script-and-ide-package-bytes', async t => {
  const { root, run, release, content, host, target } = await fixture(t);
  const files = readInstallerAssets(release);
  const saved = Object.fromEntries(['INSRC_TEST_ROOT', 'INSRC_TEST_RUN_ID'].map(key => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const extension = join(root, 'vscode-plugin'), jetbrains = join(root, 'jetbrains-plugin');
  const version = '0.5.0';
  await mkdir(extension);
  await mkdir(join(jetbrains, 'build/distributions'), { recursive: true });
  const pkg = JSON.stringify({ name: 'insrc-vscode', publisher: 'insors', version });
  await writeFile(join(extension, 'package.json'), pkg);
  await writeFile(join(jetbrains, 'gradle.properties'), 'pluginVersion = ' + version + '\n');
  const vsix = join(release, 'insrc.vsix');
  const jetbrainsZip = join(jetbrains, 'build/distributions', 'insrc-jetbrains-' + version + '.zip');
  const log = join(run.workspace, 'packaging.log');
  const calls: string[] = [];
  // Substitute archive production at the external build-tool boundary. The
  // publisher's real staging, lease checks and both archive readers still run.
  const packageTool = {
    async start(command: string, args: string[], options: { env: NodeJS.ProcessEnv; cwd: string }) {
      const commandRole = args[1] === '--version' ? 'npm-version' : args[2];
      assert.equal(options.env['INSRC_INSTALLER_CANDIDATE'], '1');
      assert.equal(options.env['INSRC_INSTALLER_ASSETS'], release);
      assert.equal(options.env['INSRC_INSTALLER_TARGET'], host);
      process.env['INSRC_TEST_ROOT'] = options.env['INSRC_TEST_ROOT'];
      process.env['INSRC_TEST_RUN_ID'] = options.env['INSRC_TEST_RUN_ID'];
      if (commandRole === 'npm-version') {
        calls.push(commandRole);
        await writeFile(log, runtimePolicy.npmVersion + '\n');
      } else if (commandRole === 'package') {
        calls.push('vsce-package');
        assert.equal(options.cwd, extension);
        assert.deepEqual(args.slice(3), ['--', '--target', host, '--out', vsix]);
        stageVsCodeInstallerAssets(extension, release, host, true);
        const packaged: Record<string, Buffer> = {
          'extension.vsixmanifest': Buffer.from('<PackageManifest><Metadata><Identity Id="insrc-vscode" Publisher="insors" Version="' + version + '" TargetPlatform="' + host + '" /></Metadata></PackageManifest>'),
          'extension/package.json': Buffer.from(pkg),
        };
        for (const name of installerAssetNames) packaged['extension/assets/installer/' + name] = await readFile(join(extension, 'assets/installer', name));
        await zip(vsix, packaged);
      } else if (commandRole === 'verify-installer-vsix') {
        calls.push('verify-vsix');
        await verifyVsCodeInstallerVsix(vsix, release, host, true);
      } else {
        calls.push('build-plugin');
        assert.equal(command, join(jetbrains, 'gradlew'));
        assert.deepEqual(args, ['--no-daemon', 'buildPlugin']);
        const resources = join(root, 'jetbrains-resources');
        stageJetBrainsInstallerAssets(resources, release, host, true);
        const entries: Record<string, Buffer> = {
          'META-INF/plugin.xml': Buffer.from('<idea-plugin><id>ai.insors.insrc</id><version>' + version + '</version></idea-plugin>'),
        };
        for (const name of installerAssetNames) entries['insrc/installer/' + name] = await readFile(join(resources, 'installer', name));
        const jar = join(root, 'insrc-jetbrains.jar');
        await zip(jar, entries);
        await zip(jetbrainsZip, { ['insrc-jetbrains/lib/insrc-jetbrains-' + version + '.jar']: await readFile(jar) });
        await verifyJetBrainsInstallerZip(jetbrainsZip, release, host, true);
      }
      return { code: 0, log };
    },
  };
  const versions = await stageCandidateIdePackages(run, packageTool, release, target);
  assert.deepEqual(calls, ['npm-version', 'vsce-package', 'verify-vsix', 'build-plugin']);
  assert.deepEqual(versions, { vscode: version, jetbrains: version });
  const { component } = await finishPrivateCandidate(run, release, { stage: 'predecessor' }, content, versions, process.execPath);
  assert.ok(component);
  assert.equal(component.vscode.sha256, digest(await readFile(vsix)));
  assert.equal(component.jetbrains.sha256, digest(await readFile(jetbrainsZip)));
  assert.deepEqual(await readFile(join(release, 'install.sh')), files['install.sh']);
  await assert.rejects(verifyVsCodeInstallerVsix(vsix, release, host), /qualified release/);
  await assert.rejects(verifyJetBrainsInstallerZip(jetbrainsZip, release, host), /qualified release/);
  await writeFile(join(release, 'install.sh'), 'other launcher');
  assert.throws(() => stageVsCodeInstallerAssets(extension, release, host, true), /writer admission/);
});

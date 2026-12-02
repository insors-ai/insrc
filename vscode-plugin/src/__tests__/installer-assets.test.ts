import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';
import { renderInstallerBootstrap } from '../../../scripts/render-installer-bootstrap.mjs';
import { privateRuntimeIdentity } from '../../../src/installer/runtime-policy.js';
import type { Target } from '../../../src/installer/contracts.js';
import { stageVsCodeInstallerAssets, verifyVsCodeInstallerVsix } from '../../scripts/installer-package.js';
import { installerAssetNames, resolveInstallerAsset } from '../installer-assets.js';
import type { InstallerAssetBytes, InstallerTarget } from '../installer-assets.js';

const darwin: Target = { os: 'darwin', arch: 'arm64', baseline: '13' };
const linux: Target = { os: 'linux', arch: 'x64', baseline: 'ubuntu-22.04' };
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const json = (value: unknown) => Buffer.from(JSON.stringify(value));

/** Synthetic publisher-format metadata for the packaging gate, not native qualification evidence. */
function fixtureAssets(target: Target, publication = 'qualified'): InstallerAssetBytes {
  const sourceCommit = '1'.repeat(40);
  const releaseId = 'release-id';
  const asset = (name: string, digit: string) => ({ url: `https://example.invalid/${name}`, bytes: 42, sha256: digit.repeat(64) });
  const payload = asset('payload', '2');
  const bootstrap = asset('bootstrap', '3');
  const native = asset('native', '4');
  const manifest = { schemaVersion: 1, releaseId, sourceCommit, target, runtime: privateRuntimeIdentity(target),
    payloadSha256: payload.sha256, daemonEntry: 'out/daemon/index.js', managerEntry: 'manager.mjs',
    tuiEntry: 'out/cli/index.js', protocolVersion: 1, compatiblePredecessors: [], migrations: [] };
  const script = Buffer.from(renderInstallerBootstrap('posix', {
    [`${target.os}-${target.arch}`]: { target, bootstrap, native },
  }));
  return {
    'release.json': json({ schemaVersion: 2, publication, manifest, inventorySha256: '5'.repeat(64), payload, bootstrap, native }),
    'install.sh': script,
    'installer-assets.json': json({ schemaVersion: 1, publication, scriptVersion: releaseId, sourceCommit,
      assets: { 'install.sh': { sha256: sha256(script), bytes: script.length } } }),
  };
}

async function writeAssets(directory: string, files: Partial<InstallerAssetBytes>) {
  await mkdir(directory, { recursive: true });
  for (const [name, bytes] of Object.entries(files)) await writeFile(join(directory, name), bytes);
}

async function writeVsix(path: string, target: string, files: Partial<InstallerAssetBytes>, extra?: string) {
  const zip = new ZipFile();
  zip.addBuffer(Buffer.from(`<PackageManifest><Metadata><Identity Id="test" TargetPlatform="${target}" /></Metadata></PackageManifest>`), 'extension.vsixmanifest');
  for (const [name, bytes] of Object.entries(files)) zip.addBuffer(bytes, 'extension/assets/installer/' + name);
  if (extra) zip.addBuffer(Buffer.from('unapproved asset'), 'extension/assets/' + extra);
  const output = pipeline(zip.outputStream, createWriteStream(path));
  zip.end();
  await output;
}

test('qualified-target-vsix-and-host-mismatch', async () => {
  const root = await mkdtemp(join(tmpdir(), 'insrc-vsix-assets-'));
  try {
    for (const [platform, target] of [[darwin, 'darwin-arm64'], [linux, 'linux-x64']] as const) {
      const source = join(root, 'source-' + target);
      const extension = join(root, target);
      const files = fixtureAssets(platform);
      await writeAssets(source, files);
      stageVsCodeInstallerAssets(extension, source, target);
      const staged = join(extension, 'assets', 'installer');
      for (const name of installerAssetNames) assert.deepEqual(await readFile(join(staged, name)), files[name]);
      const vsix = join(root, target + '.vsix');
      await writeVsix(vsix, target, files);
      await verifyVsCodeInstallerVsix(vsix, source, target);
      const asset = resolveInstallerAsset(extension, target, target);
      assert.equal(asset.kind, 'available');
      if (asset.kind === 'available') {
        assert.equal(asset.scriptSha256, sha256(files['install.sh']));
        assert.equal(asset.scriptVersion, 'release-id');
        assert.equal(asset.scriptPath, join(staged, 'install.sh'));
      }
      const other = target === 'darwin-arm64' ? 'linux-x64' : 'darwin-arm64';
      assert.equal(resolveInstallerAsset(extension, target, other).kind, 'unavailable');
      assert.equal(resolveInstallerAsset(extension, other, other).kind, 'unavailable');
      stageVsCodeInstallerAssets(extension);
      assert.equal(resolveInstallerAsset(extension, target, target).kind, 'unavailable');
    }
  } finally { await rm(root, { force: true, recursive: true }); }
});

test('vsix-rejects-missing-fixture-corrupt-and-wrong-target-assets', async () => {
  const root = await mkdtemp(join(tmpdir(), 'insrc-vsix-assets-'));
  const target: InstallerTarget = 'darwin-arm64';
  try {
    const source = join(root, 'source');
    const extension = join(root, 'extension');
    const paths = fixtureAssets(darwin);
    const other = fixtureAssets(linux);
    const corrupt = { ...paths, 'install.sh': Buffer.from('corrupt') };
    const swapped = { ...other, 'release.json': paths['release.json'] };
    for (const [files, expected] of [
      [{ 'release.json': paths['release.json'] }, /ENOENT/],
      [fixtureAssets(darwin, 'fixture'), /qualified release/],
      [corrupt, /digest or byte count/],
      [other, /release target differs/],
      [swapped, /script targets differ/],
    ] as const) {
      await rm(source, { force: true, recursive: true });
      await writeAssets(source, files);
      assert.throws(() => stageVsCodeInstallerAssets(extension, source, target), expected);
      assert.equal(resolveInstallerAsset(extension, target, target).kind, 'unavailable');
    }
    await writeAssets(source, paths);
    for (const [declared, files, extra, expected] of [
      ['linux-x64', paths, undefined, /VSIX target differs/],
      [target, { 'release.json': paths['release.json'] }, undefined, /asset differs/],
      [target, corrupt, undefined, /asset differs/],
      [target, paths, 'insrc-daemon-install.sh', /Unexpected VSIX asset/],
      [target, paths, 'installer/runtime/node', /Unexpected VSIX asset/],
    ] as const) {
      const vsix = join(root, 'bad.vsix');
      await writeVsix(vsix, declared, files, extra);
      await assert.rejects(verifyVsCodeInstallerVsix(vsix, source, target), expected);
    }
  } finally { await rm(root, { force: true, recursive: true }); }
});

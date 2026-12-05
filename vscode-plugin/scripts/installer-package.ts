import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import yauzl from 'yauzl';
import { BUNDLE_LIMITS, httpsUrl, parseReleaseDescriptor } from '../../src/installer/release-descriptor.js';
import { privateRuntimeIdentity, runtimePolicy } from '../../src/installer/runtime-policy.js';
import { parseReleaseManifest } from '../../src/installer/schemas.js';
import type { Target } from '../../src/installer/contracts.js';
import { syncClientRuntimeAssets } from '../../scripts/sync-client-runtime-assets.mjs';
import { participantContext } from '../../scripts/test-harness/context.mjs';
import { installerAssetLimit, installerAssetNames, isInstallerTarget, readInstallerAssets, verifyInstallerAssets, verifyInstallerContentAssets } from '../src/installer-assets.js';
import type { InstallerTarget } from '../src/installer-assets.js';

const extensionRoot = fileURLToPath(new URL('../', import.meta.url));
const packagePrefix = 'extension/assets/installer/';
const vsixManifest = 'extension.vsixmanifest';

export function readQualifiedInstallerAssets(directory: string, target: InstallerTarget) {
  const files = readInstallerAssets(directory);
  const verification = verifyInstallerAssets(files, target);
  const descriptor = JSON.parse(files['release.json'].toString('utf8')) as { manifest: { target: Target } };
  parseReleaseDescriptor(descriptor, { target: descriptor.manifest.target });
  return { files, verification };
}

export function readPrivateInstallerAssets(directory: string, target: InstallerTarget) {
  const owner = participantContext();
  if (owner.phase !== 'mutating' && owner.phase !== 'preparing') throw new Error('Private installer assets require a native writer');
  const proof = JSON.parse(readFileSync(join(owner.workspace, 'private-installer-assets.json'), 'utf8')) as {
    schemaVersion?: unknown; runId?: unknown; directory?: unknown; target?: unknown; sha256?: Record<string, string>;
  };
  if (proof.schemaVersion !== 1 || proof.runId !== owner.runId || realpathSync(directory) !== proof.directory
    || proof.target !== target || process.versions.node !== runtimePolicy.nodeVersion || `${process.platform}-${process.arch}` !== target) {
    throw new Error('Private installer assets differ from the native writer admission');
  }
  const files = readInstallerAssets(directory);
  for (const name of installerAssetNames) {
    if (createHash('sha256').update(files[name]).digest('hex') !== proof.sha256?.[name]) {
      throw new Error(`Private installer asset differs from its writer admission: ${name}`);
    }
  }
  const verification = verifyInstallerContentAssets(files, target);
  const descriptor = JSON.parse(files['release.json'].toString('utf8')) as {
    manifest: unknown; inventorySha256: string; payload: { bytes: number; sha256: string; url: string };
    bootstrap: { bytes: number; sha256: string; url: string }; native: { bytes: number; sha256: string; url: string };
  };
  const manifest = parseReleaseManifest(descriptor.manifest);
  if (!/^[a-f0-9]{64}$/.test(descriptor.inventorySha256) || descriptor.payload?.sha256 !== manifest.payloadSha256
    || manifest.runtime.sha256 !== privateRuntimeIdentity(manifest.target).sha256) throw new Error('Private content metadata has mismatched payload identities');
  for (const asset of [descriptor.payload, descriptor.bootstrap, descriptor.native]) {
    if (!asset || !Number.isSafeInteger(asset.bytes) || asset.bytes <= 0 || asset.bytes > BUNDLE_LIMITS.compressed
      || !/^[a-f0-9]{64}$/.test(asset.sha256)) throw new Error('Private content metadata has an invalid asset');
    httpsUrl(asset.url);
  }
  return { files, verification };
}

export function stageVsCodeInstallerAssets(extension: string, source?: string, target?: string, candidate = false) {
  if (candidate && (!source || !target)) throw new Error('Private VSIX packaging requires its admitted source and target');
  if (!source && !target) {
    rmSync(join(extension, 'assets', 'installer'), { force: true, recursive: true });
    return;
  }
  if (!source || !target || !isInstallerTarget(target)) throw new Error('A qualified installer directory and its supported VSIX target are required');
  const { files } = (candidate ? readPrivateInstallerAssets : readQualifiedInstallerAssets)(source, target);
  const destination = join(extension, 'assets', 'installer');
  rmSync(destination, { force: true, recursive: true });
  mkdirSync(destination, { recursive: true });
  for (const name of installerAssetNames) {
    writeFileSync(join(destination, name), files[name], { mode: name === 'install.sh' ? 0o755 : 0o644 });
  }
}

async function readVsixAssets(path: string): Promise<Map<string, Buffer>> {
  const archive = await new Promise<yauzl.ZipFile>((resolve, reject) => {
    yauzl.open(path, { lazyEntries: true, strictFileNames: true, validateEntrySizes: true }, (error, zip) => {
      if (error) reject(error);
      else resolve(zip);
    });
  });
  const paths = new Set([vsixManifest, ...installerAssetNames.map(name => packagePrefix + name)]);
  return new Promise((resolve, reject) => {
    const files = new Map<string, Buffer>();
    const fail = (error: unknown) => { archive.close(); reject(error); };
    archive.on('error', fail);
    archive.on('entry', (entry: yauzl.Entry) => {
      const name = entry.fileName;
      const normalized = name.toLowerCase();
      if (normalized.startsWith('extension/assets/') && !paths.has(name)
        && name !== 'extension/assets/steering-block.md' && name !== packagePrefix && name !== 'extension/assets/') {
        fail(new Error('Unexpected VSIX asset: ' + name));
        return;
      }
      if (!paths.has(name)) { archive.readEntry(); return; }
      if (files.has(name) || entry.uncompressedSize > installerAssetLimit) {
        fail(new Error('Duplicate or oversized VSIX entry: ' + name));
        return;
      }
      archive.openReadStream(entry, (error, stream) => {
        if (error) { fail(error); return; }
        const chunks: Buffer[] = [];
        stream.on('data', (chunk: Buffer) => chunks.push(chunk));
        stream.on('error', fail);
        stream.on('end', () => {
          files.set(name, Buffer.concat(chunks));
          archive.readEntry();
        });
      });
    });
    archive.on('end', () => resolve(files));
    archive.readEntry();
  });
}

export async function verifyVsCodeInstallerVsix(path: string, source: string, target: InstallerTarget, candidate = false): Promise<void> {
  const { files: expected } = (candidate ? readPrivateInstallerAssets : readQualifiedInstallerAssets)(source, target);
  const packaged = await readVsixAssets(path);
  const manifest = packaged.get(vsixManifest)?.toString('utf8') ?? '';
  const identity = /<Identity\b[^>]*\bTargetPlatform="([^"]+)"[^>]*\/>/.exec(manifest)?.[1];
  if (identity !== target) throw new Error('Packaged VSIX target differs from the installer target');
  for (const name of installerAssetNames) {
    if (!packaged.get(packagePrefix + name)?.equals(expected[name])) throw new Error('Packaged installer asset differs from the qualified release: ' + name);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const source = process.env['INSRC_INSTALLER_ASSETS'];
  const target = process.env['INSRC_INSTALLER_TARGET'];
  const candidate = process.env['INSRC_INSTALLER_CANDIDATE'] === '1';
  if (process.argv[2] === 'stage') {
    stageVsCodeInstallerAssets(extensionRoot, source, target, candidate);
    syncClientRuntimeAssets('vscode', undefined);
  } else if (process.argv[2] === 'verify' && process.argv[3] && source && target && isInstallerTarget(target)) {
    await verifyVsCodeInstallerVsix(process.argv[3], source, target, candidate);
  } else {
    throw new Error('Expected stage, or verify with a VSIX path and qualified installer inputs');
  }
}

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import yauzl from 'yauzl';
import { parseReleaseDescriptor } from '../../src/installer/release-descriptor.js';
import type { Target } from '../../src/installer/contracts.js';
import { syncClientRuntimeAssets } from '../../scripts/sync-client-runtime-assets.mjs';
import { installerAssetLimit, installerAssetNames, isInstallerTarget, readInstallerAssets, verifyInstallerAssets } from '../src/installer-assets.js';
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

export function stageVsCodeInstallerAssets(extension: string, source?: string, target?: string) {
  if (!source && !target) {
    rmSync(join(extension, 'assets', 'installer'), { force: true, recursive: true });
    return;
  }
  if (!source || !target || !isInstallerTarget(target)) throw new Error('A qualified installer directory and its supported VSIX target are required');
  const { files } = readQualifiedInstallerAssets(source, target);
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

export async function verifyVsCodeInstallerVsix(path: string, source: string, target: InstallerTarget): Promise<void> {
  const { files: expected } = readQualifiedInstallerAssets(source, target);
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
  if (process.argv[2] === 'stage') {
    stageVsCodeInstallerAssets(extensionRoot, source, target);
    syncClientRuntimeAssets('vscode', undefined);
  } else if (process.argv[2] === 'verify' && process.argv[3] && source && target && isInstallerTarget(target)) {
    await verifyVsCodeInstallerVsix(process.argv[3], source, target);
  } else {
    throw new Error('Expected stage, or verify with a VSIX path and qualified installer inputs');
  }
}

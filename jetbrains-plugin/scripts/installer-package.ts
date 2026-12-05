import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import yauzl from 'yauzl';
import type { Entry, ZipFile } from 'yauzl';
import { syncClientRuntimeAssets } from '../../scripts/sync-client-runtime-assets.mjs';
import { readPrivateInstallerAssets, readQualifiedInstallerAssets } from '../../vscode-plugin/scripts/installer-package.js';
import { installerAssetLimit, installerAssetNames, isInstallerTarget } from '../../vscode-plugin/src/installer-assets.js';
import type { InstallerAssetBytes, InstallerTarget } from '../../vscode-plugin/src/installer-assets.js';

const resourcePrefix = 'insrc/installer/';
const legacyResources = new Set(['install.sh', 'install.ps1', 'installer-assets.json', 'release.json', 'insrc-daemon-install.sh', 'node-runtime-policy.json'].map(name => `insrc/${name}`));

function readJetBrainsInstallerAssets(source: string, target: InstallerTarget, candidate: boolean): InstallerAssetBytes {
  const { files, verification } = (candidate ? readPrivateInstallerAssets : readQualifiedInstallerAssets)(source, target);
  if (!verification.supportsExpectedOffer) throw new Error('The JetBrains installer script must support exact upgrade offers');
  return files;
}

export function stageJetBrainsInstallerAssets(destination: string, source: string, target: string, candidate = false): void {
  if (!isInstallerTarget(target)) throw new Error('A supported JetBrains installer target is required');
  const files = readJetBrainsInstallerAssets(source, target, candidate);
  syncClientRuntimeAssets('jetbrains', undefined, destination);
  const directory = join(destination, 'installer');
  mkdirSync(directory);
  for (const name of installerAssetNames) writeFileSync(join(directory, name), files[name]);
}

async function scanZip(input: string | Buffer, visit: (zip: ZipFile, entry: Entry) => Promise<void>): Promise<void> {
  const options = { lazyEntries: true, strictFileNames: true, validateEntrySizes: true };
  const zip = await (typeof input === 'string' ? yauzl.openPromise(input, options) : yauzl.fromBufferPromise(input, options));
  try {
    for await (const entry of zip.eachEntry()) await visit(zip, entry);
  } finally {
    zip.close();
  }
}

async function readEntry(zip: ZipFile, entry: Entry, limit: number): Promise<Buffer> {
  if (entry.uncompressedSize > limit) throw new Error(`Oversized plugin archive entry: ${entry.fileName}`);
  const stream = await zip.openReadStreamPromise(entry);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks, entry.uncompressedSize);
}

export async function verifyJetBrainsInstallerZip(path: string, source?: string, target?: string, candidate = false): Promise<void> {
  let expected: InstallerAssetBytes | undefined;
  if (source || target) {
    if (!source || !target || !isInstallerTarget(target)) throw new Error('A qualified installer directory and its supported JetBrains target are required');
    expected = readJetBrainsInstallerAssets(source, target, candidate);
  }
  const seen = new Set<string>();
  const jars = new Set<string>();
  let installerJar: string | undefined;
  await scanZip(path, async (zip, entry) => {
    if (!/^[^/]+\/lib\/[^/]+\.jar$/i.test(entry.fileName)) return;
    const jarKey = entry.fileName.toLowerCase();
    if (jars.has(jarKey)) throw new Error(`Duplicate plugin library: ${entry.fileName}`);
    jars.add(jarKey);
    // Read one plugin library at a time. An installer resource is much smaller than its containing JAR.
    const bytes = await readEntry(zip, entry, 128 * 1024 * 1024);
    await scanZip(bytes, async (jar, resource) => {
      const name = resource.fileName;
      const normalized = name.toLowerCase();
      if (legacyResources.has(normalized)) throw new Error(`Stale installer resource: ${name}`);
      if (!normalized.startsWith(resourcePrefix) || name === resourcePrefix) return;
      const asset = installerAssetNames.find(value => `${resourcePrefix}${value}` === name);
      if (!expected || !asset) throw new Error(`Unexpected installer resource: ${name}`);
      if (seen.has(asset) || (installerJar && installerJar !== entry.fileName)) throw new Error(`Duplicate or split installer resource: ${name}`);
      installerJar = entry.fileName;
      if (!(await readEntry(jar, resource, installerAssetLimit)).equals(expected[asset])) throw new Error(`Packaged installer resource differs: ${name}`);
      seen.add(asset);
    });
  });
  if (!jars.size) throw new Error('Plugin archive has no library');
  if (expected && seen.size !== installerAssetNames.length) throw new Error('Plugin archive is missing installer resources');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [mode, path] = process.argv.slice(2);
  const source = process.env['INSRC_INSTALLER_ASSETS'];
  const target = process.env['INSRC_INSTALLER_TARGET'];
  const candidate = process.env['INSRC_INSTALLER_CANDIDATE'] === '1';
  if (mode === 'stage' && path && source && target) stageJetBrainsInstallerAssets(path, source, target, candidate);
  else if (mode === 'verify' && path) await verifyJetBrainsInstallerZip(path, source, target, candidate);
  else throw new Error('Expected stage with qualified installer inputs, or verify with a plugin ZIP path');
}

import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import type { Stats } from 'node:fs';
import { copyFile, lstat, readdir, readlink, realpath, rename, rmdir, unlink } from 'node:fs/promises';
import { basename, dirname, join, posix } from 'node:path';
import { InstallerError } from './contracts.js';
import type { DevReleaseReceipt, DevVersionDirectory } from './dev.js';
import { assertRelativeFile } from './location.js';
import { BUNDLE_LIMITS, canonicalJson, digest, parseApplicationInventory } from './release-descriptor.js';
import type { InventoryFile } from './release-descriptor.js';
import { hashInventoryFile, readBoundedFile, verifyInventoryFile } from './safe-zip.js';

export interface DevVersionInventory {
  schemaVersion: 2;
  files: InventoryFile[];
  workspaceLinks: { path: string; target: string }[];
}

export const devRuntimeTrees = ['out', 'native', 'node_modules', 'packages'] as const;
export const devRuntimeRootFiles = ['bootstrap.mjs', 'manager.mjs', 'package.json', 'package-lock.json'] as const;
// The accepted checkout remains in this same directory. These are its build
// inputs and source-only trees, alongside separately bound private evidence.
export const devSourceRootFiles = ['.gitattributes', '.gitignore', '.npmrc', '.nvmrc', 'AGENTS.md', 'CLAUDE.md', 'LICENSE',
  'README.md', 'THIRD_PARTY_NOTICES.md', 'copy-assets.mjs', 'tsconfig.json', 'tsconfig.typecheck.json'] as const;
const devSourceTrees = new Set(['.git', '.github', '.insrc', '.vibe', '.vscode', 'camon', 'design', 'docs',
  'jetbrains-plugin', 'mocks', 'plans', 'scripts', 'site', 'src', 'test-fixtures', 'vscode-plugin']);
const devEvidenceFiles = new Set(['.dev-release.json', 'inventory.json']);
const devRootFiles = new Set<string>([...devRuntimeRootFiles, ...devSourceRootFiles]);
const unsafe = (message: string) => new InstallerError('archive-unsafe', message);
const verifiedInventories = new WeakMap<DevVersionInventory, { directory: string; version: DevVersionDirectory; sha256: string }>();

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw unsafe('Expected a dev inventory or workspace record');
  return value as Record<string, unknown>;
}

/** Only explicit, directed links to real workspaces declared by the accepted lockfile. */
function workspaceLinks(lockfile: unknown): Map<string, string> {
  const packages = object(object(lockfile)['packages']), root = object(packages['']);
  const workspaces = root['workspaces'] ?? [];
  if (!Array.isArray(workspaces) || workspaces.length > 512) throw unsafe('Unsupported dev workspace declarations');
  const result = new Map<string, string>();
  for (const target of workspaces) {
    if (typeof target !== 'string' || !/^packages\/[^/]+$/.test(target)) throw unsafe('Expected an explicit in-root dev workspace');
    assertRelativeFile(target);
    const name = object(packages[target])['name'];
    if (typeof name !== 'string' || !/^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/.test(name)) throw unsafe('Invalid dev workspace package name');
    const path = 'node_modules/' + name;
    assertRelativeFile(path);
    const entry = object(packages[path]);
    if (entry['link'] !== true || entry['resolved'] !== target || result.has(path)) throw unsafe('Dev workspace link differs from its lockfile');
    result.set(path, target);
  }
  return result;
}

export function parseDevVersionInventory(input: unknown, lockfile: unknown): DevVersionInventory {
  const record = object(input);
  if (record['schemaVersion'] !== 2 || Object.keys(record).length !== 3
      || !Array.isArray(record['files']) || !Array.isArray(record['workspaceLinks']) || record['workspaceLinks'].length > 512) {
    throw unsafe('Invalid dev version inventory');
  }
  const { files } = parseApplicationInventory({ schemaVersion: 1, files: record['files'] });
  const approved = workspaceLinks(lockfile), links: DevVersionInventory['workspaceLinks'] = [];
  const entries = new Map<string, { path: string; directory: boolean }>();
  function recordEntry(path: string): void {
    const parts = path.split('/');
    if (parts.length > 64) throw unsafe('Dev runtime path depth exceeds its bound');
    for (let index = 0; index < parts.length; index++) {
      const prefix = parts.slice(0, index + 1).join('/');
      const key = prefix.normalize('NFC').toLowerCase(), directory = index < parts.length - 1;
      const existing = entries.get(key);
      if (existing && (!directory || !existing.directory || existing.path !== prefix)) throw unsafe('Dev runtime paths collide or alias');
      entries.set(key, { path: prefix, directory });
      if (entries.size > BUNDLE_LIMITS.entries * 2) throw unsafe('Dev version inventory exceeds its bounds');
    }
  }
  let bytes = 0;
  for (const file of files) {
    if (!devRootFiles.has(file.path) && !devRuntimeTrees.some(name => file.path.startsWith(name + '/'))) {
      throw unsafe('Dev inventory entry is outside the admitted runtime roots');
    }
    bytes += file.bytes;
    recordEntry(file.path);
  }
  for (const value of record['workspaceLinks']) {
    const link = object(value), path = link['path'], target = link['target'];
    if (Object.keys(link).length !== 2 || typeof path !== 'string' || typeof target !== 'string' || approved.get(path) !== target) {
      throw unsafe('Unexpected or unbound dev workspace link');
    }
    const entry = entries.get(target.normalize('NFC').toLowerCase());
    if (!entry?.directory || entry.path !== target) throw unsafe('Dev workspace target differs from the runtime tree');
    recordEntry(path);
    links.push({ path, target });
  }
  const inventory: DevVersionInventory = { schemaVersion: 2, files: structuredClone(files), workspaceLinks: links };
  const encoded = Buffer.byteLength(canonicalJson(inventory));
  if (encoded > BUNDLE_LIMITS.inventoryBytes || bytes + encoded > BUNDLE_LIMITS.expanded
      || files.length + links.length >= BUNDLE_LIMITS.entries) throw unsafe('Dev version inventory exceeds its bounds');
  return inventory;
}

/** Bounded metadata and workspace declarations. Ordinary starts do not scan dependencies. */
export async function readDevVersionInventory(directory: string, input: unknown, expectedSha256: string): Promise<DevVersionInventory> {
  const lockfile = await readBoundedFile(join(directory, 'package-lock.json'), BUNDLE_LIMITS.descriptorBytes);
  const inventory = parseDevVersionInventory(input, JSON.parse(lockfile.toString('utf8')) as unknown);
  if (digest(canonicalJson(inventory)) !== expectedSha256) throw unsafe('Dev inventory differs from its receipt');
  if (inventory.files.find(file => file.path === 'package-lock.json')?.sha256 !== digest(lockfile)) throw unsafe('Dev workspace lockfile differs from its inventory');
  return inventory;
}

async function verifyWorkspaceLink(directory: string, path: string, target: string): Promise<void> {
  const link = join(directory, path), resolved = join(directory, target), stat = await lstat(link);
  if (!stat.isSymbolicLink() || stat.uid !== process.getuid?.() || await readlink(link) !== posix.relative(posix.dirname(path), target)
    || await realpath(link) !== resolved || !(await lstat(resolved)).isDirectory()) throw unsafe('Dev workspace link target differs');
}

export async function verifyDevVersionWorkspaceLinks(directory: string, inventory: DevVersionInventory): Promise<void> {
  for (const link of inventory.workspaceLinks) await verifyWorkspaceLink(directory, link.path, link.target);
}

interface DevInventoryVisitor {
  file(path: string, relative: string, stat: Stats): Promise<void>;
  link(relative: string): Promise<void>;
  discardBuildBins?: boolean;
}

async function visitDevVersion(directory: string, version: DevVersionDirectory, visitor: DevInventoryVisitor, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  const root = await lstat(directory, { bigint: true });
  const { device, inode } = version.directoryIdentity;
  if (basename(directory) !== version.versionName || !root.isDirectory() || root.uid !== BigInt(process.getuid?.() ?? -1) || (root.mode & 0o077n) !== 0n
      || String(root.dev) !== device || String(root.ino) !== inode || await realpath(directory) !== directory) throw unsafe('Unsafe dev version root');
  const pathComponents = new Set<string>();
  let entries = 0;
  async function visit(path: string, relative: string, depth: number): Promise<void> {
    signal?.throwIfAborted();
    if (++entries > BUNDLE_LIMITS.entries * 2 || depth > 64) throw unsafe('Dev runtime tree exceeds its bounds');
    assertRelativeFile(relative);
    const key = relative.normalize('NFC').toLowerCase();
    if (pathComponents.has(key)) throw unsafe('Dev runtime paths collide or alias');
    pathComponents.add(key);
    const stat = await lstat(path);
    if (stat.uid !== Number(root.uid) || BigInt(stat.dev) !== root.dev) throw unsafe('Dev runtime entry belongs to another owner or filesystem');
    if (stat.isSymbolicLink()) {
      await visitor.link(relative);
      return;
    }
    if ((stat.mode & 0o7022) !== 0) throw unsafe('Dev runtime entry permissions are unsafe');
    if (stat.isDirectory()) {
      if (visitor.discardBuildBins && posix.basename(relative) === '.bin' && posix.basename(posix.dirname(relative)) === 'node_modules') {
        for (const name of await readdir(path)) {
          signal?.throwIfAborted();
          const child = join(path, name), entry = await lstat(child);
          if (!entry.isSymbolicLink() || entry.uid !== stat.uid || entry.dev !== stat.dev) throw unsafe('npm build shim is not an owned symlink');
          await unlink(child);
        }
        await rmdir(path);
        return;
      }
      for (const name of (await readdir(path)).sort()) await visit(join(path, name), relative + '/' + name, depth + 1);
      return;
    }
    await visitor.file(path, relative, stat);
  }
  for (const name of (await readdir(directory)).sort()) {
    const path = join(directory, name);
    if (devRuntimeTrees.some(rootName => rootName === name) || devRootFiles.has(name)) {
      await visit(path, name, 1);
      continue;
    }
    if (!devSourceTrees.has(name) && !devEvidenceFiles.has(name)) throw unsafe('Unrecognized top-level entry in the dev version');
    const entry = await lstat(path, { bigint: true });
    if (entry.uid !== root.uid || entry.dev !== root.dev || (entry.mode & 0o7022n) !== 0n
      || (devSourceTrees.has(name) ? !entry.isDirectory() : (!entry.isFile() || entry.nlink !== 1n))) {
      throw unsafe('Dev source or evidence root is not an owned real entry');
    }
  }
  signal?.throwIfAborted();
  const current = await lstat(directory, { bigint: true });
  if (!current.isDirectory() || current.dev !== root.dev || current.ino !== root.ino || current.mode !== root.mode || current.uid !== root.uid) {
    throw unsafe('Dev version root changed');
  }
}

/** Detach the two aliases produced by npm/esbuild or node-gyp in an owned install. */
async function detachBuildHardlink(directory: string, path: string, relative: string, stat: Stats): Promise<Stats> {
  const esbuild = `@esbuild/${process.platform}-${process.arch}/bin/esbuild`;
  const alias = 'esbuild/bin/esbuild';
  const nested = relative.lastIndexOf('/node_modules/');
  const npm = nested >= 0 ? nested + '/node_modules/'.length : relative.startsWith('node_modules/') ? 'node_modules/'.length : 0;
  const suffix = relative.slice(npm);
  let sibling: string | undefined;
  if (npm > 0 && (suffix === alias || suffix === esbuild)) sibling = relative.slice(0, npm) + (suffix === alias ? esbuild : alias);
  const gyp = /^(.*\/node_modules\/[^/].*|node_modules\/[^/].*)\/build\/Release\/(obj\.target\/)?([^/]+\.(?:node|a))$/.exec(relative);
  if (gyp) sibling = `${gyp[1]}/build/Release/${gyp[2] ? '' : 'obj.target/'}${gyp[3]}`;
  if (!sibling || stat.nlink !== 2) throw unsafe('Unexpected dev runtime hard link');
  const peer = join(directory, sibling), other = await lstat(peer);
  if (!other.isFile() || other.dev !== stat.dev || other.ino !== stat.ino || other.nlink !== 2 || await realpath(peer) !== peer) {
    throw unsafe('Dev runtime hard link has an unaccounted alias');
  }
  const temp = join(dirname(path), `.insrc-link-${randomUUID()}`);
  await copyFile(path, temp, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
  try {
    const before = await lstat(path), copied = await lstat(temp);
    if (!before.isFile() || before.ino !== stat.ino || before.dev !== stat.dev || before.nlink !== 2 || before.ctimeMs !== stat.ctimeMs
      || !copied.isFile() || copied.nlink !== 1 || copied.uid !== stat.uid || copied.dev !== stat.dev || copied.size !== stat.size || copied.mode !== stat.mode) {
      throw unsafe('Dev runtime link changed during detachment');
    }
    await rename(temp, path);
    return lstat(path);
  } finally { await unlink(temp).catch(error => { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }); }
}

/** Seal the files that the existing Git/npm/build steps left in the version. */
export async function collectDevVersionInventory(directory: string, version: DevVersionDirectory, signal?: AbortSignal): Promise<DevVersionInventory> {
  const lockfileBytes = await readBoundedFile(join(directory, 'package-lock.json'), BUNDLE_LIMITS.descriptorBytes);
  const lockfile: unknown = JSON.parse(lockfileBytes.toString('utf8'));
  const approved = workspaceLinks(lockfile), files: InventoryFile[] = [], links: DevVersionInventory['workspaceLinks'] = [];
  let bytes = 0;
  await visitDevVersion(directory, version, {
    discardBuildBins: true,
    async file(path, relative, stat) {
      if (stat.isFile() && stat.nlink !== 1) stat = await detachBuildHardlink(directory, path, relative, stat);
      if (files.length >= BUNDLE_LIMITS.entries - 1 || (bytes += stat.size) > BUNDLE_LIMITS.expanded) throw unsafe('Dev runtime exceeds inventory bounds');
      const sha256 = await hashInventoryFile(path, stat, signal);
      if (relative === 'package-lock.json' && sha256 !== digest(lockfileBytes)) throw unsafe('Dev lockfile changed during inventory capture');
      files.push({ path: relative, sha256, bytes: stat.size, mode: (stat.mode & 0o111) ? 0o755 : 0o644 });
    },
    async link(path) {
      const target = approved.get(path);
      if (!target) throw unsafe('Unexpected dev workspace link');
      await verifyWorkspaceLink(directory, path, target);
      links.push({ path, target });
    },
  }, signal);
  return parseDevVersionInventory({ schemaVersion: 2, files, workspaceLinks: links }, lockfile);
}

/** Verify the physical tree a new dev daemon can load. Keep bundle verification strict and separate. */
export async function verifyDevVersionInventory(directory: string, input: unknown,
  receipt: Extract<DevReleaseReceipt, { schemaVersion: 3 }>, signal?: AbortSignal): Promise<DevVersionInventory> {
  const inventory = await readDevVersionInventory(directory, input, receipt.inventorySha256);
  const expectedFiles = new Map(inventory.files.map(file => [file.path, file]));
  for (const entry of ['package.json', 'package-lock.json', 'bootstrap.mjs', 'native/control.node', receipt.manifest.daemonEntry,
    receipt.manifest.managerEntry, receipt.manifest.tuiEntry, ...receipt.manifest.migrations.map(hook => hook.module)]) {
    if (!expectedFiles.has(entry)) throw unsafe('Dev inventory lacks a required runtime file');
  }
  const expectedLinks = new Map(inventory.workspaceLinks.map(link => [link.path, link.target]));
  await visitDevVersion(directory, receipt, {
    async file(path, relative, stat) {
      const record = expectedFiles.get(relative);
      if (!record) throw unsafe('Dev runtime membership differs');
      await verifyInventoryFile(path, record, stat, signal);
      expectedFiles.delete(relative);
    },
    async link(path) {
      const target = expectedLinks.get(path);
      if (!target) throw unsafe('Unexpected dev workspace link');
      await verifyWorkspaceLink(directory, path, target);
      expectedLinks.delete(path);
    },
  }, signal);
  if (expectedFiles.size || expectedLinks.size) throw unsafe('Dev runtime entry is missing');
  verifiedInventories.set(inventory, { directory, version: { versionName: receipt.versionName, directoryIdentity: { ...receipt.directoryIdentity } },
    sha256: receipt.inventorySha256 });
  return inventory;
}

export async function assertVerifiedDevVersionInventory(inventory: DevVersionInventory, directory: string, expectedSha256: string): Promise<void> {
  const proof = verifiedInventories.get(inventory);
  if (!proof || proof.directory !== directory || proof.sha256 !== expectedSha256 || digest(canonicalJson(inventory)) !== proof.sha256) {
    throw unsafe('Dev version inventory has no matching physical verification');
  }
  const stat = await lstat(directory, { bigint: true });
  if (!stat.isDirectory() || stat.uid !== BigInt(process.getuid?.() ?? -1) || (stat.mode & 0o077n) !== 0n
    || String(stat.dev) !== proof.version.directoryIdentity.device || String(stat.ino) !== proof.version.directoryIdentity.inode) {
    throw unsafe('Verified dev version directory changed');
  }
}

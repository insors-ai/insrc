import { lstat, readdir, readlink, realpath } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { InstallerError } from './contracts.js';
import type { DevReleaseReceipt } from './dev.js';
import { assertRelativeFile } from './location.js';
import { BUNDLE_LIMITS, canonicalJson, digest, parseApplicationInventory } from './release-descriptor.js';
import type { InventoryFile } from './release-descriptor.js';
import { readBoundedFile, verifyInventoryFile } from './safe-zip.js';

export interface DevVersionInventory {
  schemaVersion: 2;
  files: InventoryFile[];
  workspaceLinks: { path: string; target: string }[];
}

export const devRuntimeTrees = ['out', 'native', 'node_modules', 'packages'] as const;
export const devRuntimeRootFiles = ['bootstrap.mjs', 'manager.mjs', 'package.json', 'package-lock.json'] as const;
// The accepted checkout remains in this same directory. These are its build
// inputs and source-only trees, alongside separately bound private evidence.
export const devSourceRootFiles = ['.gitattributes', '.gitignore', '.npmrc', 'AGENTS.md', 'CLAUDE.md', 'LICENSE',
  'README.md', 'THIRD_PARTY_NOTICES.md', 'copy-assets.mjs', 'tsconfig.json', 'tsconfig.typecheck.json'] as const;
const devSourceTrees = new Set(['.git', '.github', '.insrc', '.vibe', '.vscode', 'camon', 'design', 'docs',
  'jetbrains-plugin', 'mocks', 'plans', 'scripts', 'site', 'src', 'test-fixtures', 'vscode-plugin']);
const devEvidenceFiles = new Set(['.dev-release.json', 'inventory.json']);
const devRootFiles = new Set<string>([...devRuntimeRootFiles, ...devSourceRootFiles]);
const unsafe = (message: string) => new InstallerError('archive-unsafe', message);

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

/** Verify the physical tree a new dev daemon can load. Keep bundle verification strict and separate. */
export async function verifyDevVersionInventory(directory: string, input: unknown,
  receipt: Extract<DevReleaseReceipt, { schemaVersion: 3 }>, signal?: AbortSignal): Promise<DevVersionInventory> {
  signal?.throwIfAborted();
  const root = await lstat(directory, { bigint: true });
  const { device, inode } = receipt.directoryIdentity;
  if (!root.isDirectory() || root.uid !== BigInt(process.getuid?.() ?? -1) || (root.mode & 0o077n) !== 0n
      || String(root.dev) !== device || String(root.ino) !== inode || await realpath(directory) !== directory) throw unsafe('Unsafe dev version root');
  const inventory = await readDevVersionInventory(directory, input, receipt.inventorySha256);
  const expectedFiles = new Map(inventory.files.map(file => [file.path, file]));
  for (const entry of ['package.json', 'package-lock.json', 'bootstrap.mjs', 'native/control.node', receipt.manifest.daemonEntry,
    receipt.manifest.managerEntry, receipt.manifest.tuiEntry, ...receipt.manifest.migrations.map(hook => hook.module)]) {
    if (!expectedFiles.has(entry)) throw unsafe('Dev inventory lacks a required runtime file');
  }
  const expectedLinks = new Map(inventory.workspaceLinks.map(link => [link.path, link.target]));
  const pathComponents = new Set<string>();
  let entries = 0;
  async function verify(path: string, relative: string, depth: number): Promise<void> {
    signal?.throwIfAborted();
    if (++entries > BUNDLE_LIMITS.entries * 2 || depth > 64) throw unsafe('Dev runtime tree exceeds its bounds');
    assertRelativeFile(relative);
    const key = relative.normalize('NFC').toLowerCase();
    if (pathComponents.has(key)) throw unsafe('Dev runtime paths collide or alias');
    pathComponents.add(key);
    const stat = await lstat(path);
    if (stat.uid !== Number(root.uid) || BigInt(stat.dev) !== root.dev) throw unsafe('Dev runtime entry belongs to another owner or filesystem');
    if (stat.isSymbolicLink()) {
      const target = expectedLinks.get(relative);
      if (!target) throw unsafe('Unexpected dev workspace link');
      await verifyWorkspaceLink(directory, relative, target);
      expectedLinks.delete(relative);
      return;
    }
    if ((stat.mode & 0o7022) !== 0) throw unsafe('Dev runtime entry permissions are unsafe');
    if (stat.isDirectory()) {
      for (const name of await readdir(path)) await verify(join(path, name), relative + '/' + name, depth + 1);
      return;
    }
    const record = expectedFiles.get(relative);
    if (!record) throw unsafe('Dev runtime membership differs');
    await verifyInventoryFile(path, record, stat, signal);
    expectedFiles.delete(relative);
  }
  for (const name of await readdir(directory)) {
    const path = join(directory, name);
    if (devRuntimeTrees.some(rootName => rootName === name) || devRootFiles.has(name)) {
      await verify(path, name, 1);
      continue;
    }
    if (!devSourceTrees.has(name) && !devEvidenceFiles.has(name)) throw unsafe('Unrecognized top-level entry in the dev version');
    const entry = await lstat(path, { bigint: true });
    if (entry.uid !== root.uid || entry.dev !== root.dev || (entry.mode & 0o7022n) !== 0n
      || (devSourceTrees.has(name) ? !entry.isDirectory() : (!entry.isFile() || entry.nlink !== 1n))) {
      throw unsafe('Dev source or evidence root is not an owned real entry');
    }
  }
  if (expectedFiles.size || expectedLinks.size) throw unsafe('Dev runtime entry is missing');
  signal?.throwIfAborted();
  const current = await lstat(directory, { bigint: true });
  if (!current.isDirectory() || current.dev !== root.dev || current.ino !== root.ino || current.mode !== root.mode || current.uid !== root.uid) {
    throw unsafe('Dev version root changed');
  }
  return inventory;
}

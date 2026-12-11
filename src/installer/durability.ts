/** Filesystem durability only; no controller or application capabilities. */
import { constants, fstatSync, fsyncSync, openSync } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { InstallerError } from './contracts.js';
import { closeOwnedDescriptor } from './owned-file.js';
import { controlBinding } from './native.js';
import type { DevVersionInventory } from './dev-version-inventory.js';
import { assertRelativeFile } from './location.js';

export function flushFile(file: string): void {
  const fd = openSync(file, constants.O_RDWR | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1) throw new InstallerError('path-invalid', 'Durability requires a regular private file');
    fsyncSync(fd);
  } finally { closeOwnedDescriptor(fd); }
}
export function flushDirectory(directory: string): void {
  // Windows namespace durability belongs to native write-through replacement.
  if (process.platform === 'win32') return;
  const fd = openSync(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try { fsyncSync(fd); } finally { closeOwnedDescriptor(fd); }
}
export function flushParents(directory: string, boundary: string): void {
  const part = relative(boundary, directory);
  if (isAbsolute(part) || part === '..' || part.startsWith(`..${sep}`)) throw new InstallerError('path-invalid', 'Durability path escapes its owner');
  for (let current = directory; ; current = dirname(current)) {
    flushDirectory(current); if (relative(boundary, current) === '') return;
  }
}
/** Flush newly created directory entries bottom-up after file data is durable. */
export async function flushDirectoryTree(directory: string, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  if (process.platform === 'win32') return;
  for (const name of await readdir(directory)) {
    signal?.throwIfAborted();
    const path = join(directory, name), stat = await lstat(path);
    if (stat.isSymbolicLink()) throw new InstallerError('path-invalid', 'Durability tree must not contain links');
    if (stat.isDirectory()) await flushDirectoryTree(path, signal);
  }
  flushDirectory(directory);
}

/** Flush a sealed dev version on its own filesystem after the worker has closed. */
export async function flushDevVersion(directory: string, inventory: DevVersionInventory, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  const barrier = controlBinding().devFilesystemBarrier;
  if (typeof barrier !== 'function' || (process.platform !== 'darwin' && process.platform !== 'linux')) {
    throw new InstallerError('durability-unavailable', 'Dev preparation requires its target-native filesystem barrier');
  }
  const root = await lstat(directory, { bigint: true });
  const parent = await lstat(dirname(directory), { bigint: true });
  if (!root.isDirectory() || !parent.isDirectory() || root.dev !== parent.dev || root.uid !== BigInt(process.getuid?.() ?? -1)) {
    throw new InstallerError('durability-invalid', 'Dev version durability requires the owned installation filesystem');
  }
  if (process.platform === 'darwin') {
    const directories = new Set([directory]);
    for (const path of [...inventory.files, ...inventory.workspaceLinks].map(entry => entry.path)) {
      assertRelativeFile(path);
      for (let parent = dirname(join(directory, path)); !directories.has(parent); parent = dirname(parent)) directories.add(parent);
    }
    const files = ['.dev-release.json', 'inventory.json', ...inventory.files.map(entry => entry.path)];
    for (const path of files) {
      signal?.throwIfAborted();
      const file = join(directory, path), expected = await lstat(file, { bigint: true });
      const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const stat = fstatSync(fd, { bigint: true });
        if (stat.dev !== root.dev || stat.uid !== root.uid || stat.nlink !== 1n || !stat.isFile()
          || stat.dev !== expected.dev || stat.ino !== expected.ino) throw new InstallerError('durability-invalid', 'Dev file is outside the version filesystem');
        fsyncSync(fd);
      } finally { closeOwnedDescriptor(fd); }
    }
    for (const dir of [...directories].sort((left, right) => right.length - left.length)) {
      signal?.throwIfAborted();
      const stat = await lstat(dir, { bigint: true });
      if (stat.dev !== root.dev || !stat.isDirectory()) throw new InstallerError('durability-invalid', 'Dev directory is outside the version filesystem');
      flushDirectory(dir);
    }
  }
  const fd = openSync(join(directory, 'inventory.json'), constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const anchor = fstatSync(fd, { bigint: true });
    if (anchor.dev !== root.dev || anchor.uid !== root.uid || anchor.nlink !== 1n || !anchor.isFile()) {
      throw new InstallerError('durability-invalid', 'Dev barrier anchor is not an owned file on the version filesystem');
    }
    flushDirectory(dirname(directory));
    signal?.throwIfAborted(); barrier(fd); signal?.throwIfAborted();
  } finally { closeOwnedDescriptor(fd); }
}

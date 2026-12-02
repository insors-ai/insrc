/** Explicit link policy for closed dev fixtures. Never follows/chmods targets. */
import { lstat, readdir, readlink } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import type { ownedRuntimeHome } from './_owned-runtime-home.js';

export async function allowDevFixtureLinks(capture: Awaited<ReturnType<typeof ownedRuntimeHome>>): Promise<void> {
  await capture.assertOwned(); let entries = 0;
  async function visit(path: string, depth: number): Promise<void> {
    if (++entries > 200_000 || depth > 64) throw new Error('Dev fixture link bound exceeded');
    const before = await lstat(path);
    if (before.isSymbolicLink()) {
      const name = relative(capture.root, path).replaceAll('\\', '/');
      const target = resolve(dirname(path), await readlink(path)), part = relative(capture.root, target);
      const expected = /(?:^|\/)node_modules\/(?:\.bin\/[^/]+|@[^/]+\/[^/]+|[^/]+)$/.test(name)
        || /\/install\/staging\/[^/]+\/out\/assets\/runtime\.json$/.test(name)
        || /\/dev\/checkouts\/[^/]+$/.test(name) && target === path + '-preserved';
      const after = await lstat(path);
      if (!expected || !part || isAbsolute(part) || part === '..' || part.startsWith('../') || part.startsWith('..\\')
        || before.dev !== after.dev || before.ino !== after.ino || before.uid !== after.uid || !after.isSymbolicLink()) throw new Error('Unexpected or changed dev fixture link; retain original home');
      capture.allowFixtureSymlink(path);
    } else if (process.platform !== 'win32' && before.isFile() && before.nlink > 1
      && /(?:^|\/)node_modules\/esbuild\/bin\/esbuild$/.test(relative(capture.root, path).replaceAll('\\', '/'))) {
      // POSIX esbuild postinstall links its shim to this exact platform binary.
      // Declare both names only; common cleanup still waits for original actors
      // and rejects an absent/replaced member or any third/external alias.
      capture.allowFixtureHardlinkPair(path, join(dirname(dirname(dirname(path))), '@esbuild', `${process.platform}-${process.arch}`, 'bin', 'esbuild'));
    } else if (process.platform !== 'win32' && before.isFile() && before.nlink > 1
      && /(?:^|\/)node_modules\/(?:@[^/]+\/)?[^/]+\/build\/Release\/[^/]+\.(?:node|a)$/.test(relative(capture.root, path).replaceAll('\\', '/'))) {
      // Closed node-gyp fixtures can retain a Release/obj.target output pair.
      // The existing declaration verifies both captured names, one inode and
      // exactly two links; no third/external alias or inode chmod is permitted.
      capture.allowFixtureHardlinkPair(path, join(dirname(path), 'obj.target', basename(path)));
    } else if (before.isDirectory()) {
      for (const name of await readdir(path)) await visit(join(path, name), depth + 1);
    }
  }
  await visit(capture.root, 0); await capture.assertOwned();
}

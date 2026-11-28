/**
 * Shared test fakes for the S003 host suites — an in-memory HostFileSystem + a
 * scripted HostEnv, so the writers/detection/adapters are exercised off a real fs
 * and off VS Code.
 */
import type { VibeConfigFs } from '../../../../src/shared/vibe-config-access.js';
import type { HostFileSystem } from '../fs.js';
import type { HostEnv } from '../types.js';

export interface FakeFs extends HostFileSystem {
  files: Map<string, string>;
  /** When set, the NEXT write to any path in this set throws (permission/EROFS sim). */
  failWrites: Set<string>;
}

/** An in-memory HostFileSystem; `seed` pre-populates path→content. */
export function fakeFs(seed: Record<string, string> = {}): FakeFs {
  const files = new Map<string, string>(Object.entries(seed));
  const failWrites = new Set<string>();
  return {
    files,
    failWrites,
    read(path: string): string | undefined {
      return files.get(path);
    },
    write(path: string, content: string): void {
      if (failWrites.has(path)) {
        const e = new Error(`EACCES: permission denied, open '${path}'`) as NodeJS.ErrnoException;
        e.code = 'EACCES';
        throw e;
      }
      files.set(path, content);
    },
    exists(path: string): boolean {
      return files.has(path);
    },
  };
}

export interface FakeVibeConfigFs extends VibeConfigFs {
  files: Map<string, string>;
}

/** An in-memory VibeConfigFs (the IO VibeConfigAccess itself needs); `seed`
 *  pre-populates path→content, mirroring fakeFs for the toml-mcp-writer
 *  tests that inject a fixture distinct from HostFileSystem. */
export function fakeVibeConfigFs(seed: Record<string, string> = {}): FakeVibeConfigFs {
  const files = new Map<string, string>(Object.entries(seed));
  return {
    files,
    read(path) { return files.get(path); },
    createExclusive(path, content) {
      if (files.has(path)) return 'exists';
      files.set(path, content);
      return 'created';
    },
    remove(path) { files.delete(path); },
    write(path, content) { files.set(path, content); },
    rename(from, to) { files.set(to, files.get(from)!); files.delete(from); },
    isRegularFile(path) { return files.has(path); },
    exists(path) { return files.has(path); },
  };
}

/** A scripted HostEnv: `extensions` is the installed-extension id set; `homePaths` the present home-relative paths. */
export function fakeEnv(opts: { extensions?: string[]; appName?: string; uriScheme?: string; homePaths?: string[] } = {}): HostEnv {
  const installed = new Set(opts.extensions ?? []);
  const homePaths = new Set(opts.homePaths ?? []);
  return {
    getExtension: (id) => installed.has(id),
    appName: opts.appName ?? 'Visual Studio Code',
    uriScheme: opts.uriScheme ?? 'vscode',
    homePathExists: (relPath) => homePaths.has(relPath),
  };
}

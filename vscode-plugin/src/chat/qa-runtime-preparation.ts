/** Native launch preparation. No workspace settings, version-only admission or
 * persistent cache. Full filesystem reads and the owned version child are async. */
import { constants, lstatSync, realpathSync, watch } from 'node:fs';
import type { FSWatcher, Stats } from 'node:fs';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { createHash } from 'node:crypto';
import { runInProcessGroup } from '../../../src/shared/process-group.js';
import type { QaInstalledTuple } from './qa-authoring-readiness.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
import { qaMetadataHash, qaMetadataJson } from './qa-origin-binding.js';

export const QA_RUNTIME_PREPARATION_MS = 5000;
const INJECTION_ENV = ['NODE_OPTIONS', 'NODE_PATH', 'PYTHONPATH', 'PYTHONHOME', 'PYTHONSTARTUP', 'PYTHONUSERBASE',
  'LD_PRELOAD', 'LD_LIBRARY_PATH', 'LD_AUDIT', 'DYLD_INSERT_LIBRARIES', 'DYLD_LIBRARY_PATH', 'BASH_ENV', 'ENV'] as const;
const cleanRuntimeEnvironment = (): boolean => INJECTION_ENV.every(k => !process.env[k]);
export interface QaRuntimeArtifact { readonly path: string; readonly kind: 'file' | 'tree' }
/** Constructed only by the native provider resolver using a trusted catalog.
 * Keys must exactly match the tuple hashes; interpreter/dependency roots cannot
 * be substituted by a --version string. Actual invocation must use these same
 * pinned command/prefix paths (wired by the production composition in T13). */
export interface QaRuntimeSpec {
  readonly tuple: QaInstalledTuple;
  readonly artifacts: Readonly<Record<string, QaRuntimeArtifact>>;
  readonly commandArtifact: string;
  readonly argsPrefix: readonly string[];
}
interface Observed { path: string; canonical: string; stat: Stats; kind: 'file' | 'tree' }
interface Prepared {
  tuple: QaInstalledTuple; scope: string; at: number; observed: Observed[]; watchers: FSWatcher[];
  invalid: boolean; consumed: boolean; command: string; argsPrefix: readonly string[];
  expiry?: ReturnType<typeof setTimeout>;
}
const same = (a: Stats, b: Stats): boolean => a.dev === b.dev && a.ino === b.ino && a.uid === b.uid && a.mode === b.mode &&
  a.size === b.size && a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs && a.nlink === b.nlink;
const safe = (s: Stats): boolean => (s.uid === 0 || s.uid === process.getuid?.()) && (s.mode & 0o022) === 0;
const close = (p: Prepared): void => { p.invalid = true; if (p.expiry) clearTimeout(p.expiry); for (const w of p.watchers) w.close(); p.watchers.length = 0; };
const scopeHash = (scope: unknown, intent: QaProducerIntent): string => qaMetadataHash({ scope, intent });
/** Tree identity includes every relative filename and byte hash, including
 * executable caches. No node_modules/__pycache__ or extension exclusions. */
export async function qaRuntimeArtifactHash(path: string, kind: 'file' | 'tree'): Promise<string> {
  const base = await realpath(path); let total = 0, count = 0;
  const manifest = createHash('sha256'); let fileHash = '';
  async function walk(abs: string, name: string, depth: number): Promise<void> {
    if (depth > 48 || ++count > 65536) throw Error('Runtime inventory exceeds bound');
    const before = await lstat(abs);
    if (!safe(before) || before.isSymbolicLink()) throw Error('Unsafe runtime artifact');
    if (before.isDirectory()) {
      if (kind !== 'tree') throw Error('Runtime artifact kind changed');
      manifest.update(qaMetadataJson({ path: name, kind: 'directory', mode: before.mode & 0o777 }) + '\n');
      for (const child of (await readdir(abs)).sort()) await walk(join(abs, child), name ? `${name}/${child}` : child, depth + 1);
    } else {
      if (!before.isFile() || before.nlink !== 1 || before.size > 512 * 1024 * 1024 || (total += before.size) > 2 * 1024 * 1024 * 1024) throw Error('Runtime inventory exceeds bound');
      const fd = await open(abs, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        if (!same(before, await fd.stat())) throw Error('Runtime artifact changed');
        const hash = createHash('sha256'), block = Buffer.alloc(128 * 1024); let size = 0, n: number;
        do { n = (await fd.read(block, 0, block.length, null)).bytesRead; size += n; if (size > before.size) throw Error('Runtime artifact changed'); hash.update(block.subarray(0, n)); } while (n);
        if (size !== before.size || !same(before, await fd.stat())) throw Error('Runtime artifact changed');
        const sha256 = hash.digest('hex'); fileHash = sha256;
        manifest.update(qaMetadataJson({ path: name, bytes: size, sha256, mode: before.mode & 0o777 }) + '\n');
      } finally { await fd.close(); }
    }
    if (!same(before, await lstat(abs))) throw Error('Runtime artifact changed');
  }
  const s = await lstat(base);
  if (kind === 'tree' ? !s.isDirectory() : !s.isFile()) throw Error('Runtime artifact kind changed');
  await walk(base, '', 0);
  if (await realpath(path) !== base) throw Error('Runtime path changed');
  // File hashes remain ordinary SHA256 bytes, matching native qualification
  // receipts. Directory hashes bind the complete sorted filename/byte/mode set.
  return kind === 'file' ? fileHash : manifest.digest('hex');
}
function current(p: Prepared): boolean {
  if (p.invalid || p.consumed || !cleanRuntimeEnvironment() || performance.now() - p.at > QA_RUNTIME_PREPARATION_MS) { close(p); return false; }
  try { return p.observed.every(o => realpathSync(o.path) === o.canonical && same(o.stat, lstatSync(o.canonical))); }
  catch { close(p); return false; }
}
/** Owns all version children, filesystem watchers and serial full-hash work.
 * Watch notifications plus bounded top-level stat/path checks are invalidation,
 * not an atomic guarantee against external mutation between check and exec. */
export function createQaRuntimePreparer() {
  let disposed = false, tail: Promise<unknown> = Promise.resolve(), serial = 0;
  const prepared = new Map<string, Prepared>(), probes = new Set<AbortController>();
  const generations = new Map<string, number>(), active = new Map<string, AbortController>();
  const key = (scope: unknown, intent: QaProducerIntent) => scopeHash(scope, intent);
  const invalidate = (id: string) => { const p = prepared.get(id); if (p) close(p); prepared.delete(id); };
  return Object.freeze({
    prepare(scope: unknown, intent: QaProducerIntent, spec: QaRuntimeSpec): Promise<boolean> {
      const id = key(scope, intent), generation = ++serial; generations.set(id, generation); invalidate(id); active.get(id)?.abort();
      // Freeze native inputs before queuing; mutating the caller's object cannot
      // swap a path/hash/command while an asynchronous preparation is in flight.
      spec = structuredClone(spec); intent = structuredClone(intent);
      const operation = async (): Promise<boolean> => {
        if (disposed || generations.get(id) !== generation) return false;
        invalidate(id);
        const p: Prepared = { tuple: structuredClone(spec.tuple), scope: id, at: performance.now(), observed: [], watchers: [], invalid: false, consumed: false, command: '', argsPrefix: [...spec.argsPrefix] };
        const abort = new AbortController(); probes.add(abort); active.set(id, abort);
        try {
          const names = Object.keys(spec.artifacts).sort();
          if (!cleanRuntimeEnvironment() || names.length < 2 || names.length > 32 || !names.includes('launcher') || !names.includes('executable') ||
              names.join(',') !== Object.keys(spec.tuple.artifactHashes).sort().join(',') || spec.commandArtifact !== 'executable' ||
              spec.tuple.provider !== intent.provider || spec.tuple.permissionMode !== intent.permissionMode ||
              qaMetadataHash(spec.tuple.runConfig) !== qaMetadataHash(intent.runConfig) || spec.argsPrefix.length > 8 ||
              spec.argsPrefix.some(a => typeof a !== 'string' || a.length > 4096 || a.includes('\0'))) throw Error('Runtime scope mismatch');
          for (const name of names) {
            const artifact = spec.artifacts[name]!;
            if (!isAbsolute(artifact.path)) throw Error('Runtime path is not native absolute');
            const canonical = await realpath(artifact.path), stat = await lstat(canonical);
            if (!safe(stat) || (artifact.kind === 'tree' ? !stat.isDirectory() : !stat.isFile())) throw Error('Unsafe runtime artifact');
            p.observed.push({ path: artifact.path, canonical, stat, kind: artifact.kind });
            const watcher = watch(canonical, { recursive: artifact.kind === 'tree', persistent: false }, () => { p.invalid = true; });
            watcher.on('error', () => { p.invalid = true; }); p.watchers.push(watcher);
            if (await qaRuntimeArtifactHash(artifact.path, artifact.kind) !== spec.tuple.artifactHashes[name] || p.invalid || disposed || generations.get(id) !== generation) throw Error('Runtime hash mismatch');
            if (name === 'launcher' && canonical !== spec.tuple.binaryPath) throw Error('Runtime launcher changed');
            if (name === spec.commandArtifact) { if (!stat.isFile() || (stat.mode & 0o111) === 0) throw Error('Runtime command is not executable'); p.command = canonical; }
          }
          if (p.command === spec.tuple.binaryPath ? p.argsPrefix.length !== 0 :
              p.argsPrefix.length !== 1 || p.argsPrefix[0] !== spec.tuple.binaryPath) throw Error('Runtime invocation is not pinned to its launcher');
          // Start freshness after full hashes, then run only the already qualified
          // command. Unknown/tampered code is never executed just to ask its version.
          p.at = performance.now(); if (!current(p)) throw Error('Runtime preparation invalidated');
          const env: NodeJS.ProcessEnv = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }; delete env['NODE_OPTIONS']; delete env['NODE_PATH'];
          let output = ''; const timer = setTimeout(() => abort.abort(), QA_RUNTIME_PREPARATION_MS);
          try {
            const result = await runInProcessGroup(p.command, [...p.argsPrefix, '--version'], { mode: 'activity', signal: abort.signal, env,
              async onStdoutChunk(chunk) { if (Buffer.byteLength(output) + chunk.length > 8192) throw Error('Runtime version exceeds bound'); output += chunk.toString('utf8'); } });
            if (result.exitCode !== 0 || result.aborted || result.spawnError || output.trim() !== spec.tuple.version) throw Error('Runtime version mismatch');
          } finally { clearTimeout(timer); }
          if (!current(p) || disposed || generations.get(id) !== generation) throw Error('Runtime preparation invalidated');
          for (const [oldId, old] of prepared) if (!current(old)) { close(old); prepared.delete(oldId); }
          if (prepared.size >= 128) throw Error('Runtime preparation capacity reached');
          p.at = performance.now(); prepared.set(id, p);
          p.expiry = setTimeout(() => { if (prepared.get(id) === p) invalidate(id); }, QA_RUNTIME_PREPARATION_MS); p.expiry.unref(); return true;
        } catch { close(p); return false; }
        finally { probes.delete(abort); if (active.get(id) === abort) active.delete(id); if (generations.get(id) === generation) generations.delete(id); }
      };
      // Every call rehashes. No cross-launch/version-only cache; queued work is
      // serial even when callers reserve independent producers concurrently.
      const flight = tail.then(operation, operation); tail = flight; return flight;
    },
    installed(scope: unknown, intent: QaProducerIntent): QaInstalledTuple | undefined {
      const p = prepared.get(key(scope, intent)); return p && current(p) ? structuredClone(p.tuple) : undefined;
    },
    claimLaunch(scope: unknown, intent: QaProducerIntent): { command: string; argsPrefix: readonly string[] } | undefined {
      const id = key(scope, intent), p = prepared.get(id); if (!p || !current(p)) { invalidate(id); return undefined; }
      const invocation = Object.freeze({ command: p.command, argsPrefix: Object.freeze([...p.argsPrefix]) });
      p.consumed = true; invalidate(id); return invocation;
    },
    invalidate(scope: unknown, intent: QaProducerIntent): void { invalidate(key(scope, intent)); },
    dispose(): void { disposed = true; for (const abort of probes) abort.abort(); for (const p of prepared.values()) close(p); prepared.clear(); generations.clear(); },
    async settled(): Promise<void> { await tail; },
  });
}

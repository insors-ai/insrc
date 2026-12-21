/** Offline/native release I/O. Never run these full hashes from a typing handler. */
import { constants } from 'node:fs';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isAbsolute, join, relative } from 'node:path';
import { qaMetadataHash, qaMetadataJson } from './qa-origin-binding.js';
import { QA_RELEASE_APPROVAL, QA_RELEASE_CANDIDATE, qaReleasePath, readQaReleaseCandidate } from './qa-release-catalog.js';
import type { QaReleaseCandidate, QaReleaseFile, QaReleaseProof, QaReleaseQualification } from './qa-release-catalog.js';
import { QA_RELEASE_BUILD, readQaReleaseTrial } from './qa-release-catalog.js';
import type { QaReleaseTrial } from './qa-release-catalog.js';

const MAX_FILE = 128 * 1024 * 1024, MAX_TREE = 1024 * 1024 * 1024;
const unchanged = (a: Awaited<ReturnType<typeof lstat>>, b: Awaited<ReturnType<typeof lstat>>): boolean =>
  a.dev === b.dev && a.ino === b.ino && a.uid === b.uid && a.size === b.size && a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs && a.nlink === b.nlink;
async function directory(path: string) {
  const s = await lstat(path);
  if (!s.isDirectory() || s.isSymbolicLink() || s.uid !== process.getuid?.() || await realpath(path) !== path) throw Error('Unsafe release directory');
  return s;
}
/** VS Code injects only non-executable installation accounting. Bind ALL other
 * package properties. Unknown metadata keys refuse, rather than ignoring a subtree. */
function packageBytes(bytes: Buffer): string {
  const v: unknown = JSON.parse(bytes.toString('utf8'));
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('Invalid extension manifest');
  const p = v as Record<string, unknown>, m = p['__metadata'];
  if (m !== undefined) {
    if (!m || typeof m !== 'object' || Array.isArray(m) || Object.entries(m).some(([k, val]) => {
      if (k === 'installedTimestamp' || k === 'size') return !Number.isSafeInteger(val) || (val as number) < 0;
      if (k === 'targetPlatform') return typeof val !== 'string' || val.length > 128;
      return true;
    })) throw Error('Unknown installation metadata');
    delete p['__metadata'];
  }
  return qaMetadataJson(p);
}
async function hashFile(root: string, path: string, normalizedPackage = false): Promise<QaReleaseFile> {
  if (!qaReleasePath(path)) throw Error('Invalid release path');
  const name = join(root, path);
  // Every parent must be an actual owned directory, never a symlink escape.
  let parent = root;
  const parents: { path: string; stat: Awaited<ReturnType<typeof lstat>> }[] = [{ path: root, stat: await directory(root) }];
  for (const p of path.split('/').slice(0, -1)) { parent = join(parent, p); parents.push({ path: parent, stat: await directory(parent) }); }
  const before = await lstat(name);
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1 || before.uid !== process.getuid?.() || before.size > MAX_FILE) throw Error('Unsafe release file');
  const fd = await open(name, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    if (!unchanged(before, await fd.stat())) throw Error('Release file changed');
    const hash = createHash('sha256'); let size = 0;
    if (normalizedPackage) {
      if (before.size > 4 * 1024 * 1024) throw Error('Extension manifest exceeds bound');
      const bytes = packageBytes(await fd.readFile()); size = Buffer.byteLength(bytes); hash.update(bytes);
    } else {
      const block = Buffer.alloc(128 * 1024); let n: number;
      do { n = (await fd.read(block, 0, block.length, null)).bytesRead; size += n; if (size > MAX_FILE) throw Error('Release file exceeds bound'); hash.update(block.subarray(0, n)); } while (n);
      if (size !== before.size) throw Error('Release file changed');
    }
    if (!unchanged(before, await fd.stat()) || !unchanged(before, await lstat(name))) throw Error('Release file changed');
    for (const p of parents) if (!unchanged(p.stat, await directory(p.path))) throw Error('Release parent changed');
    return { path, bytes: size, sha256: hash.digest('hex') };
  } finally { await fd.close(); }
}
/** Whole extracted VSIX/install tree. The ONLY exclusions are two exact inert
 * envelope files. Generated JS/workers/fonts/installers and unexpected extras
 * are included. .vsixmanifest is included: qualify an extracted package first. */
export async function qaReleasePayload(root: string): Promise<readonly QaReleaseFile[]> {
  if (!isAbsolute(root)) throw Error('Release root must be native absolute path');
  const initial = await directory(root), result: QaReleaseFile[] = []; let total = 0, entries = 0;
  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 32) throw Error('Release depth exceeds bound');
    const before = await directory(dir), names = (await readdir(dir)).sort();
    for (const name of names) {
      if (++entries > 16384) throw Error('Release inventory exceeds bound');
      const abs = join(dir, name), path = relative(root, abs).split('\\').join('/'), s = await lstat(abs);
      if (!qaReleasePath(path) || s.isSymbolicLink()) throw Error('Unsafe release entry');
      if (s.isDirectory()) { await walk(abs, depth + 1); continue; }
      if ([QA_RELEASE_CANDIDATE, QA_RELEASE_APPROVAL].includes(path)) {
        if (!s.isFile() || s.nlink !== 1 || s.uid !== process.getuid?.() || s.size > 4 * 1024 * 1024) throw Error('Unsafe release envelope');
        continue;
      }
      const f = await hashFile(root, path, path === 'package.json'); total += f.bytes;
      if (total > MAX_TREE || result.length >= 8192) throw Error('Release inventory exceeds bound'); result.push(f);
    }
    if (!unchanged(before, await lstat(dir))) throw Error('Release directory changed');
  }
  await walk(root, 0);
  if (!unchanged(initial, await lstat(root))) throw Error('Release root changed');
  return result.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
/** Explicit, complete product/build input list from the release packager. No
 * prefix exclusions: changed generator, dependency lock or generated inputs
 * change the source digest as well. T19 freezes and audits this list. */
export async function qaReleaseSources(root: string, paths: readonly string[]): Promise<readonly QaReleaseFile[]> {
  await directory(root);
  if (!paths.length || paths.length > 8192 || new Set(paths).size !== paths.length) throw Error('Invalid source inventory');
  const files: QaReleaseFile[] = []; let bytes = 0;
  for (const path of [...paths].sort()) {
    const f = await hashFile(root, path); bytes += f.bytes; if (bytes > MAX_TREE) throw Error('Source inventory exceeds bound'); files.push(f);
  }
  return files;
}
/** Hash private evidence without returning or logging a chat/answer body. No
 * automatic deletion/age eviction exists; retirement requires explicit recovery
 * disposition. Callers retain the original owner-managed evidence directory. */
export async function qaReleaseProofs(root: string, entries: readonly Pick<QaReleaseProof, 'path' | 'kind'>[]): Promise<readonly QaReleaseProof[]> {
  if (((await directory(root)).mode & 0o077) !== 0) throw Error('Evidence root is not private');
  if (!entries.length || entries.length > 512 || new Set(entries.map(e => e.path)).size !== entries.length) throw Error('Invalid evidence inventory');
  const proofs: QaReleaseProof[] = []; let total = 0;
  for (const entry of [...entries].sort((a, b) => a.path < b.path ? -1 : 1)) {
    if (!qaReleasePath(entry.path)) throw Error('Invalid evidence path');
    let parent = root;
    for (const name of entry.path.split('/').slice(0, -1)) {
      parent = join(parent, name); if (((await directory(parent)).mode & 0o077) !== 0) throw Error('Evidence directory is not private');
    }
    if (((await lstat(join(root, entry.path))).mode & 0o077) !== 0) throw Error('Evidence file is not private');
    const f = await hashFile(root, entry.path); total += f.bytes;
    if (total > MAX_TREE) throw Error('Evidence inventory exceeds bound'); proofs.push({ ...f, kind: entry.kind });
  }
  return proofs;
}
/** Candidate verification is deliberately approval-free; callers may qualify
 * an isolated VSIX candidate before a final BUILD exists. */
export async function verifyQaReleaseCandidate(candidate: QaReleaseCandidate, roots: { payload: string; sources?: string; evidence?: string }): Promise<boolean> {
  try {
    const c = readQaReleaseCandidate(candidate); if (!c || qaMetadataHash(c.payload) !== qaMetadataHash(await qaReleasePayload(roots.payload))) return false;
    if (roots.sources && qaMetadataHash(c.sources) !== qaMetadataHash(await qaReleaseProductSources(roots.sources))) return false;
    if (roots.evidence && qaMetadataHash(c.proofs) !== qaMetadataHash(await qaReleaseProofs(roots.evidence, c.proofs))) return false;
    return true;
  } catch { return false; }
}
/** Deterministic envelope bytes. Only callers with a current native approval
 * may generate the final overlay; this function does no approval operation. */
export const qaReleaseEnvelopeBytes = (value: unknown): string => `${qaMetadataJson(value)}\n`;

/** Full authored input domains, including tests and the generator itself.
 * Generated installed assets are additionally covered by the payload manifest.
 * No source file is excluded to hide the approval overlay's self reference. */
export const QA_RELEASE_SOURCE_TREES = ['src', 'scripts', 'packages/project-memory/src', 'vscode-plugin/src', 'vscode-plugin/scripts',
  'vscode-plugin/vendor', 'vscode-plugin/assets', 'vscode-plugin/media'] as const;
export const QA_RELEASE_SOURCE_FILES = ['package.json', 'package-lock.json', '.npmrc', 'tsconfig.json', 'tsconfig.typecheck.json',
  'copy-assets.mjs', 'build-process-broker.mjs', 'build-shutdown-watchdog.mjs',
  'packages/project-memory/package.json', 'packages/project-memory/tsconfig.json',
  'vscode-plugin/package.json', 'vscode-plugin/package-lock.json', 'vscode-plugin/.vscodeignore',
  'vscode-plugin/esbuild.mjs', 'vscode-plugin/gen-webview-libs.mjs', 'vscode-plugin/tsconfig.json',
  'vscode-plugin/tsconfig.webview.json', 'vscode-plugin/tsconfig.delivery-contract.json'] as const;
export async function qaReleaseProductSources(root: string): Promise<readonly QaReleaseFile[]> {
  const initial = await directory(root); const paths: string[] = [...QA_RELEASE_SOURCE_FILES]; let entries = 0;
  async function walk(path: string, depth: number): Promise<void> {
    if (depth > 32 || ++entries > 16384) throw Error('Product source inventory exceeds bound');
    const abs = join(root, path), stat = await lstat(abs);
    if (stat.isDirectory()) {
      await directory(abs); for (const name of (await readdir(abs)).sort()) await walk(`${path}/${name}`, depth + 1);
      if (!unchanged(stat, await lstat(abs))) throw Error('Product source directory changed');
    } else { if (!stat.isFile() || stat.isSymbolicLink()) throw Error('Unsafe source entry'); paths.push(path); }
  }
  for (const path of QA_RELEASE_SOURCE_TREES) await walk(path, 0);
  const files = await qaReleaseSources(root, paths);
  if (!unchanged(initial, await lstat(root))) throw Error('Product source root changed');
  return files;
}
export async function createQaReleaseCandidate(roots: { product: string; payload: string; evidence: string },
  proofs: readonly Pick<QaReleaseProof, 'path' | 'kind'>[], qualifications: readonly QaReleaseQualification[]): Promise<QaReleaseCandidate> {
  // Serial and bounded; this does not invoke a model or manufacture approval.
  const sources = await qaReleaseProductSources(roots.product), payload = await qaReleasePayload(roots.payload), evidence = await qaReleaseProofs(roots.evidence, proofs);
  const candidate = readQaReleaseCandidate({ version: 1, buildId: QA_RELEASE_BUILD, authorityRepo: await realpath(roots.product), sources, payload, proofs: evidence, qualifications,
    retention: { maxFiles: 512, maxBytes: 1073741824, retirement: 'explicit-after-recovery' } });
  if (!candidate) throw Error('Release candidate is invalid'); return candidate;
}
export const qaReleaseEvidenceRoot = (candidate: QaReleaseCandidate): string => join(candidate.authorityRepo, '.insrc', 'qa-release-evidence', qaMetadataHash(candidate));
export async function createQaReleaseTrial(productRoot: string, payloadRoot: string, runtimes: QaReleaseTrial['runtimes']): Promise<QaReleaseTrial> {
  const trial = readQaReleaseTrial({ version: 1, kind: 'candidate-trial', sources: await qaReleaseProductSources(productRoot), payload: await qaReleasePayload(payloadRoot), runtimes });
  if (!trial) throw Error('Candidate trial is invalid'); return trial;
}

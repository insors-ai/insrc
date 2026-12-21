/** Test candidate authority is born in fresh directories. It cannot adopt a
 * parsed descriptor, an installed user profile or an existing storage home. */
import { lstatSync, mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { readQaCreatedGeneration } from './qa-generation-ownership.js';
import type { QaCreatedGeneration } from './qa-generation-ownership.js';
import { readQaVerifiedGeneration } from './qa-generation-selection.js';
import type { QaVerifiedGeneration } from './qa-generation-selection.js';
import { nativeQaQueuePath, nativeQaQueueRepoKey } from './chat-queue-store.js';
import type { SessionQueueStore } from './chat-queue-store.js';
import type { QaInstalledTuple } from './qa-authoring-readiness.js';
import { qaMetadataHash } from './qa-origin-binding.js';

export interface QaCandidateDomain { readonly kind: 'native-qa-candidate-domain' }
interface Root { readonly path: string; readonly dev: number; readonly ino: number }
const domains = new WeakMap<QaCandidateDomain, { root: Root; roots: readonly Root[] }>();
const trials = new WeakMap<object, { domain: QaCandidateDomain; generation: QaCreatedGeneration; publication: QaVerifiedGeneration; tuples: readonly string[] }>();
/** Native qualification caller supplies its owned disk-backed parent. No old
 * directory is relabelled as a creation and no cleanup/deletion is performed. */
export function createQaCandidateDomain(parent: string): QaCandidateDomain {
  const directory = realpathSync(parent), initial = lstatSync(directory);
  if (!initial.isDirectory() || initial.isSymbolicLink() || initial.uid !== process.getuid?.() || initial.mode & 0o077) throw Error('Candidate parent is not private native storage');
  const root = mkdtempSync(join(directory, 'qa-candidate-')), rootStat = lstatSync(root), roots: Root[] = [];
  for (const name of ['home', 'workspace', 'profile', 'payload', 'evidence']) {
    const path = join(root, name); mkdirSync(path, { mode: 0o700 }); const stat = lstatSync(path); roots.push({ path, dev: stat.dev, ino: stat.ino });
  }
  // A trial must not inherit the enclosing real repository's Git/workspace
  // closure when its private directories happen to live under that checkout.
  execFileSync('git', ['init', '--quiet', join(root, 'workspace')], { stdio: 'ignore', timeout: 10000 });
  const token: QaCandidateDomain = Object.freeze({ kind: 'native-qa-candidate-domain' });
  domains.set(token, { root: { path: root, dev: rootStat.dev, ino: rootStat.ino }, roots }); return token;
}
export function readQaCandidateDomain(token: QaCandidateDomain) {
  const value = domains.get(token); if (!value) throw Error('Candidate has no native creation authority');
  for (const root of [value.root, ...value.roots]) {
    const stat = lstatSync(root.path);
    if (realpathSync(root.path) !== root.path || !stat.isDirectory() || stat.isSymbolicLink() || stat.dev !== root.dev || stat.ino !== root.ino ||
        stat.uid !== process.getuid?.() || stat.mode & 0o077) throw Error('Candidate directory identity changed');
  }
  return { root: value.root.path, insrcHome: join(value.root.path, 'home'), workspaceRoot: join(value.root.path, 'workspace'),
    globalStorageRoot: join(value.root.path, 'profile'), payloadRoot: join(value.root.path, 'payload'), evidenceRoot: join(value.root.path, 'evidence') };
}
export function readQaCandidateGeneration(domain: QaCandidateDomain, generation: QaCreatedGeneration) {
  const paths = readQaCandidateDomain(domain), native = readQaCreatedGeneration(generation);
  if (native.identity.insrcHome !== paths.insrcHome || native.identity.workspaceRoot !== paths.workspaceRoot || native.identity.globalStorageRoot !== paths.globalStorageRoot)
    throw Error('Candidate generation belongs to a different native domain');
  return native;
}
/** Trial authority intentionally carries no 'human approval' or passing proof
 * label. It is usable only in this genuinely new, isolated physical queue. */
export function bindQaCandidateTrial(policy: object, domain: QaCandidateDomain, generation: QaCreatedGeneration,
  publication: QaVerifiedGeneration, tuples: readonly QaInstalledTuple[]): void {
  const native = readQaCandidateGeneration(domain, generation), published = readQaVerifiedGeneration(publication);
  if (published.paths.queuePath !== native.paths.queuePath || published.generationId !== native.generationId ||
      !tuples.length || tuples.length > 64) throw Error('Candidate publication scope mismatch');
  trials.set(policy, { domain, generation, publication, tuples: tuples.map(t => qaMetadataHash(t)) });
}
export function qaCandidateTrialAllows(policy: object, store: SessionQueueStore, tuple: QaInstalledTuple): boolean {
  const trial = trials.get(policy); if (!trial) return false;
  try {
    const native = readQaCandidateGeneration(trial.domain, trial.generation), published = readQaVerifiedGeneration(trial.publication);
    return published.paths.queuePath === native.paths.queuePath && nativeQaQueuePath(store) === native.paths.queuePath &&
      nativeQaQueueRepoKey(store) === native.identity.repoKey && trial.tuples.includes(qaMetadataHash(tuple));
  } catch { return false; }
}

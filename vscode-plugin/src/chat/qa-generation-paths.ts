/** Native-only generation layout. A parsed packet cannot mint a native scope.
 * This module creates no files, adopts no queue and enables no authoring. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { repoKeyOf, queuePathOf } from './chat-queue-identity.js';
import { qaCanonicalRoot } from './qa-session-routing.js';

export class QaGenerationRefused extends Error {
  constructor() { super('Chat generation metadata or native scope is unavailable; retain data and resume verified maintenance'); }
}
export const qaGenerationId = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const key = (v: string) => createHash('sha256').update(v).digest('hex').slice(0, 16);
export interface QaGenerationScope { readonly kind: 'native-chat-generation-scope' }
export interface QaNativeGenerationIdentity {
  readonly insrcHome: string; readonly workspaceRoot: string; readonly globalStorageRoot: string;
  readonly repoKey: string; readonly workspaceKey: string; readonly profileKey: string;
}
interface Root { input: string; canonical: string; dev: number; ino: number }
const scopes = new WeakMap<QaGenerationScope, { identity: QaNativeGenerationIdentity; roots: readonly Root[] }>();

/** Capture only activation/offline-host paths. Never call from a webview handler. */
export function captureQaGenerationScope(input: { insrcHome: string; workspaceRoot: string; globalStorageRoot: string }): QaGenerationScope {
  if (!input || Object.keys(input).sort().join(',') !== 'globalStorageRoot,insrcHome,workspaceRoot') throw new QaGenerationRefused();
  const roots = [input.insrcHome, input.workspaceRoot, input.globalStorageRoot].map(path => {
    if (typeof path !== 'string' || !isAbsolute(path) || path.includes('\0')) throw new QaGenerationRefused();
    const canonical = realpathSync(path), stat = statSync(canonical);
    if (!stat.isDirectory()) throw new QaGenerationRefused();
    return { input: resolve(path), canonical, dev: stat.dev, ino: stat.ino };
  });
  const insrcHome = roots[0]!.canonical, workspaceRoot = roots[1]!.canonical, globalStorageRoot = roots[2]!.canonical;
  const repoKey = repoKeyOf(workspaceRoot, {
    gitTopLevel: cwd => execFileSync('git', ['-C', cwd, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }),
    realpath: realpathSync,
  });
  const token: QaGenerationScope = Object.freeze({ kind: 'native-chat-generation-scope' });
  scopes.set(token, { identity: Object.freeze({ insrcHome, workspaceRoot, globalStorageRoot, repoKey, workspaceKey: key(workspaceRoot), profileKey: key(globalStorageRoot) }), roots });
  return token;
}
export function readQaGenerationScope(token: QaGenerationScope): QaNativeGenerationIdentity {
  const scope = scopes.get(token); if (!scope) throw new QaGenerationRefused();
  for (const root of scope.roots) {
    const stat = statSync(root.canonical);
    if (qaCanonicalRoot(root.input) !== root.canonical || !stat.isDirectory() || stat.dev !== root.dev || stat.ino !== root.ino) throw new QaGenerationRefused();
  }
  return scope.identity;
}

/** Derivation is not verification of queue birth, migration publication or release approval. */
export function qaGenerationPaths(scope: QaGenerationScope, generationId: string) {
  const n = readQaGenerationScope(scope); if (!qaGenerationId(generationId)) throw new QaGenerationRefused();
  const chatHome = join(n.insrcHome, 'chat-generations', n.repoKey, generationId);
  const paths = {
    chatHome, queuePath: queuePathOf(chatHome, n.repoKey),
    globalSessions: join(chatHome, 'chat-sessions', 'global'),
    workspaceSessions: join(chatHome, 'chat-sessions', 'workspaces', n.workspaceKey),
    profileSessions: join(chatHome, 'chat-sessions', 'profiles', n.profileKey, n.workspaceKey),
    attachmentRoot: join(chatHome, 'chat-attachments'), sessionLocks: join(chatHome, 'chat-locks'), fileLocks: join(chatHome, 'chat-file-locks'),
    activePointer: join(n.insrcHome, 'chat-queue', `${n.repoKey}.active.json`),
  };
  for (const path of Object.values(paths)) if (qaCanonicalRoot(path) !== path) throw new QaGenerationRefused();
  return Object.freeze(paths);
}

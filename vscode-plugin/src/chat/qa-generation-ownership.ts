/** Actual exclusive directory creation, never a parsed generation descriptor. */
import { constants, closeSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync } from 'node:fs';
import { dirname } from 'node:path';
import { qaGenerationPaths, readQaGenerationScope, QaGenerationRefused } from './qa-generation-paths.js';
import type { QaGenerationScope } from './qa-generation-paths.js';
import { readQaVerifiedGeneration } from './qa-generation-selection.js';
import type { QaVerifiedGeneration } from './qa-generation-selection.js';
import { QaNativeFiles } from './qa-migration-files.js';
import type { SqliteDatabase } from './chat-queue-store.js';

export interface QaCreatedGeneration { readonly kind: 'native-created-chat-generation' }
const created = new WeakMap<QaCreatedGeneration, { scope: QaGenerationScope; id: string; dev: bigint; ino: bigint }>();
/** Private maintenance writers still need actual native generation ownership. */
export function registerQaGenerationStagingWriter(db: SqliteDatabase, token: QaCreatedGeneration): void {
  readQaCreatedGeneration(token);
  if (!db.function) throw new QaGenerationRefused();
  db.function('insrc_generation_staging_writer', () => { readQaCreatedGeneration(token); return 1; });
}
export function createQaGenerationDirectory(scope: QaGenerationScope, id: string,
  options: { readonly fileCheckpoint?: import('./qa-migration-files.js').QaMigrationIoCheckpoint | undefined } = {}): QaCreatedGeneration {
  const paths = qaGenerationPaths(scope, id), fs = new QaNativeFiles(undefined, options.fileCheckpoint);
  try {
    fs.directory(dirname(paths.chatHome), true);
    // EEXIST is a refusal, including abandoned/partial staging. Resume must
    // independently verify its durable journal, never pretend it was born now.
    fs.observe({ operation: 'generation', path: paths.chatHome, point: 'before' });
    mkdirSync(fs.path(paths.chatHome), { mode: 0o700 }); fs.observe({ operation: 'generation', path: paths.chatHome, point: 'created' });
    fsyncSync(fs.directory(dirname(paths.chatHome))); fs.observe({ operation: 'generation', path: paths.chatHome, point: 'directory-synced' });
    const stat = fstatSync(fs.directory(paths.chatHome), { bigint: true });
    if (!process.getuid || stat.uid !== BigInt(process.getuid()) || stat.mode & 0o077n) throw new QaGenerationRefused();
    const token: QaCreatedGeneration = Object.freeze({ kind: 'native-created-chat-generation' });
    created.set(token, { scope, id, dev: stat.dev, ino: stat.ino }); return token;
  } finally { fs.close(); }
}
export function readQaCreatedGeneration(token: QaCreatedGeneration) {
  const value = created.get(token); if (!value) throw new QaGenerationRefused();
  const identity = readQaGenerationScope(value.scope), paths = qaGenerationPaths(value.scope, value.id);
  const fd = openSync(paths.chatHome, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const stat = fstatSync(fd, { bigint: true }), named = lstatSync(paths.chatHome, { bigint: true });
    if (!process.getuid || stat.dev !== value.dev || stat.ino !== value.ino || named.ino !== stat.ino || named.dev !== stat.dev || stat.uid !== BigInt(process.getuid()) || stat.mode & 0o077n) throw new QaGenerationRefused();
  } finally { closeSync(fd); }
  return { scope: value.scope, identity, paths, generationId: value.id };
}
/** Another actual native profile shares the same owned repository generation.
 * This appends host scope, never invents a second birth or caller-selected root. */
export function bindQaGenerationProfile(token: QaCreatedGeneration, scope: QaGenerationScope): QaCreatedGeneration {
  const owner = readQaCreatedGeneration(token), identity = readQaGenerationScope(scope);
  if (owner.identity.insrcHome !== identity.insrcHome || owner.identity.repoKey !== identity.repoKey) throw new QaGenerationRefused();
  const record = created.get(token)!;
  const next: QaCreatedGeneration = Object.freeze({ kind: 'native-created-chat-generation' });
  created.set(next, { ...record, scope }); readQaCreatedGeneration(next); return next;
}

/** Existing verified publication is ownership, never a new creation event. */
export type QaOwnedGeneration = QaCreatedGeneration | QaVerifiedGeneration;
export function readQaOwnedGeneration(token: QaOwnedGeneration) {
  return created.has(token as QaCreatedGeneration) ? readQaCreatedGeneration(token as QaCreatedGeneration) : readQaVerifiedGeneration(token as QaVerifiedGeneration);
}

/**
 * One tracked queue owns 1..N immutable native host footprints in its existing meta table.
 * A footprint names the native workspace and VS Code globalStorage; the existing layout
 * derives its local/fallback roots, plus the shared legacy root. Registrations survive
 * window exit. New native configurations append before any producer can use the queue.
 *
 * Coverage starts only at genuine queue-file creation. Connection-local SQL admission
 * fences pre-feature writers from that point, so a lost presence row cannot erase a
 * writer's root history. Birth/footprint rows cannot be updated/deleted. An existing
 * untracked schema3 queue keeps ordinary chat and cannot be certified retrospectively
 * by opening it from today's one window. Its Q&A cutover remains unavailable until
 * independently qualified maintenance is provided; neither an empty registry nor a
 * caller-selected root subset can substitute for that proof. No authoring is enabled here.
 */
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import type { SqliteDatabase } from './chat-queue-store.js';
import { queuePathOf, repoKeyOf } from './chat-queue-identity.js';
import { projectChatSessionsRoot } from './project-local-store.js';
import { qaCanonicalRoot } from './qa-session-routing.js';
import { nativeQaDomain, verifyQaCensusDomain } from './qa-native-domain.js';
import { qaHostWritesAllowed } from './qa-host-admission.js';
import { readQaCreatedGeneration } from './qa-generation-ownership.js';
import type { QaCreatedGeneration } from './qa-generation-ownership.js';
import { captureQaGenerationScope, qaGenerationId, qaGenerationPaths } from './qa-generation-paths.js';

export interface QaStorageRegistration { readonly kind: 'native-storage-registration'; readonly queuePath: string }
interface Footprint { readonly workspaceRoot: string; readonly globalStorageRoot: string; readonly version?: 2; readonly generationId?: string; readonly insrcHome?: string }
const registrations = new WeakMap<QaStorageRegistration, { path: string; footprint: Footprint; generation?: QaCreatedGeneration | undefined }>();
const prefix = 'qa_storage_host/';
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const fail = (): never => { throw Error('Q&A storage inventory coverage is unavailable or incomplete; retain ordinary schema3 and use qualified maintenance'); };

/** Only activation's native paths enter here, never a browser/model roots array or completeness bit. */
export function createQaStorageRegistration(input: { insrcHome: string; workspaceRoot: string; globalStorageRoot: string; generation?: QaCreatedGeneration | undefined }): QaStorageRegistration {
  const home = qaCanonicalRoot(input.insrcHome);
  if (!input.generation && basename(dirname(dirname(home))) === 'chat-generations' && /^[a-f0-9]{16}$/.test(basename(dirname(home))) && qaGenerationId(basename(home))) return fail();
  let footprint: Footprint = { workspaceRoot: qaCanonicalRoot(input.workspaceRoot), globalStorageRoot: qaCanonicalRoot(input.globalStorageRoot) };
  const repo = repoKeyOf(footprint.workspaceRoot, {
    gitTopLevel: cwd => execFileSync('git', ['-C', cwd, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
    realpath: realpathSync,
  });
  let path = queuePathOf(qaCanonicalRoot(input.insrcHome), repo);
  if (input.generation) {
    const native = readQaCreatedGeneration(input.generation);
    if (native.identity.workspaceRoot !== footprint.workspaceRoot || native.identity.globalStorageRoot !== footprint.globalStorageRoot || native.identity.insrcHome !== qaCanonicalRoot(input.insrcHome) || native.identity.repoKey !== repo) return fail();
    footprint = { ...footprint, version: 2, generationId: native.generationId, insrcHome: native.identity.insrcHome }; path = native.paths.queuePath;
  }
  const token: QaStorageRegistration = Object.freeze({ kind: 'native-storage-registration', queuePath: path });
  registrations.set(token, { path, footprint, generation: input.generation });
  return token;
}
function nativeRegistration(token: QaStorageRegistration, path: string) {
  const value = registrations.get(token);
  if (!value || value.path !== resolve(path)) return fail();
  const f = value.footprint;
  if (value.generation && readQaCreatedGeneration(value.generation).paths.queuePath !== value.path) return fail();
  if (qaCanonicalRoot(f.workspaceRoot) !== f.workspaceRoot || qaCanonicalRoot(f.globalStorageRoot) !== f.globalStorageRoot) return fail();
  return value;
}
/** Captured activation paths for recovery preparation; browser-supplied roots
 * and structural copies of a registration do not grant native path authority. */
export function nativeQaStoragePaths(token: QaStorageRegistration, path: string) {
  const { footprint, generation } = nativeRegistration(token, path), home = dirname(dirname(resolve(path)));
  if (generation) {
    const { paths } = readQaCreatedGeneration(generation);
    return { sessionRoot: paths.profileSessions, attachmentRoot: paths.attachmentRoot, lockRoot: paths.fileLocks };
  }
  // Recovery starts in the registered private fallback, including workspaces
  // where project-local Git-ignore verification cannot hold. Normal merged
  // session routing can subsequently promote it under its existing guards.
  return { sessionRoot: qaCanonicalRoot(join(footprint.globalStorageRoot, 'chat-sessions', hash(footprint.workspaceRoot).slice(0, 16))), attachmentRoot: qaCanonicalRoot(join(home, 'chat-attachments')), lockRoot: join(home, 'chat-file-locks') };
}
const tables = ['messages', 'presence', 'meta', 'session_leases'];
const trigger = (table: string, op: string) => `CREATE TRIGGER queue_roots_${table}_${op.toLowerCase()} BEFORE ${op.toUpperCase()} ON ${table} BEGIN SELECT insrc_queue_inventory_writer(); END`;
const normalize = (sql: string) => sql.trim().replace(/\s+/g, ' ');
const immutable = [
  "CREATE TRIGGER queue_roots_immutable_insert BEFORE INSERT ON meta WHEN (NEW.key='qa_storage_birth' OR NEW.key GLOB 'qa_storage_host/*') AND EXISTS (SELECT 1 FROM meta WHERE key=NEW.key AND value<>NEW.value) BEGIN SELECT RAISE(ABORT,'immutable storage inventory'); END",
  "CREATE TRIGGER queue_roots_immutable_delete BEFORE DELETE ON meta WHEN OLD.key='qa_storage_birth' OR OLD.key GLOB 'qa_storage_host/*' BEGIN SELECT RAISE(ABORT,'immutable storage inventory'); END",
  "CREATE TRIGGER queue_roots_immutable_update BEFORE UPDATE ON meta WHEN (OLD.key='qa_storage_birth' OR OLD.key GLOB 'qa_storage_host/*' OR NEW.key='qa_storage_birth' OR NEW.key GLOB 'qa_storage_host/*') AND (NEW.key<>OLD.key OR NEW.value<>OLD.value) BEGIN SELECT RAISE(ABORT,'immutable storage inventory'); END",
];
export function installQaStorageFences(db: SqliteDatabase): void {
  for (const table of tables) for (const op of ['INSERT', 'UPDATE', 'DELETE']) {
    const name = `queue_roots_${table}_${op.toLowerCase()}`;
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='trigger' AND name=?").get(name)) db.exec(trigger(table, op));
  }
  for (const sql of immutable) if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='trigger' AND name=?").get(sql.split(' ')[2]!)) db.exec(sql);
}
export function registerQaStorageFunction(db: SqliteDatabase, path: string, token: QaStorageRegistration): void {
  nativeRegistration(token, path);
  if (!db.function) return fail();
  // Host admission must survive a power loss independently of later fsynced heads.
  // NORMAL could lose the registration after physical session files survive.
  db.exec('PRAGMA synchronous=FULL');
  db.function('insrc_queue_inventory_writer', () => { nativeRegistration(token, path); return 1; });
}
/** Called inside the queue's creation/write transaction, before any producer can enter it. */
export function recordQaStorageHost(db: SqliteDatabase, path: string, token: QaStorageRegistration, creating: boolean): void {
  const { footprint } = nativeRegistration(token, path), text = JSON.stringify(footprint), key = prefix + hash(text);
  if (!qaHostWritesAllowed(join(dirname(dirname(path)), 'chat-file-locks'))) return fail();
  const birth = db.prepare("SELECT value FROM meta WHERE key='qa_storage_birth'").get()?.['value'];
  if (!creating && birth === undefined) { if (footprint.version === 2) return fail(); return; } // Never certify pre-feature history from today's one window.
  if (creating && nativeQaDomain() === 'unavailable') return; // Ordinary chat on other platforms is unchanged.
  if (creating) db.prepare('INSERT INTO meta(key,value) VALUES (?,?)').run('qa_storage_birth', JSON.stringify({ version: 1, epoch: randomUUID(), origin: key, domain: nativeQaDomain(), queuePath: resolve(path) }));
  else readQaStorageCoverage(db, path);
  db.prepare('INSERT OR IGNORE INTO meta(key,value) VALUES (?,?)').run(key, text);
  if (db.prepare('SELECT value FROM meta WHERE key=?').get(key)?.['value'] !== text) return fail();
  installQaStorageFences(db);
}
export function hasQaStorageCoverage(db: SqliteDatabase): boolean {
  return db.prepare("SELECT value FROM meta WHERE key='qa_storage_birth'").get() !== undefined;
}
/** Native birth + mandatory writer admission make the persistent, append-only catalogue closed. */
export function readQaStorageCoverage(db: SqliteDatabase, path: string): { roots: readonly string[]; evidence: unknown } {
  const birthText = db.prepare("SELECT value FROM meta WHERE key='qa_storage_birth'").get()?.['value'];
  if (typeof birthText !== 'string') return fail();
  let birth: Record<string, unknown>;
  try { birth = JSON.parse(birthText) as Record<string, unknown>; } catch { return fail(); }
  if (!birth || Object.keys(birth).sort().join(',') !== 'domain,epoch,origin,queuePath,version' || birth['version'] !== 1 || birth['queuePath'] !== resolve(path) ||
      typeof birth['epoch'] !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(birth['epoch']) || typeof birth['origin'] !== 'string') return fail();
  verifyQaCensusDomain(birth['domain']);
  for (const table of tables) for (const op of ['INSERT', 'UPDATE', 'DELETE']) {
    const row = db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=? AND tbl_name=?").get(`queue_roots_${table}_${op.toLowerCase()}`, table);
    if (typeof row?.['sql'] !== 'string' || normalize(row['sql']) !== normalize(trigger(table, op))) return fail();
  }
  for (const sql of immutable) {
    const actual = db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=? AND tbl_name='meta'").get(sql.split(' ')[2]!)?.['sql'];
    if (typeof actual !== 'string' || normalize(actual) !== normalize(sql)) return fail();
  }
  const rows = db.prepare("SELECT key,value FROM meta WHERE key GLOB 'qa_storage_host/*' ORDER BY key").all();
  if (!rows.length || rows.length > 10000 || !rows.some(row => row['key'] === birth['origin'])) return fail();
  const roots = new Set([join(dirname(dirname(path)), 'chat-sessions')]);
  for (const row of rows) {
    if (typeof row['key'] !== 'string' || typeof row['value'] !== 'string' || row['key'] !== prefix + hash(row['value'])) return fail();
    let f: Footprint;
    try { f = JSON.parse(row['value']) as Footprint; } catch { return fail(); }
    const keys = f?.version === 2 ? 'generationId,globalStorageRoot,insrcHome,version,workspaceRoot' : 'globalStorageRoot,workspaceRoot';
    if (!f || Object.keys(f).sort().join(',') !== keys ||
        typeof f.workspaceRoot !== 'string' || typeof f.globalStorageRoot !== 'string' ||
        qaCanonicalRoot(f.workspaceRoot) !== f.workspaceRoot || qaCanonicalRoot(f.globalStorageRoot) !== f.globalStorageRoot) return fail();
    if (f.version === 2) {
      if (typeof f.insrcHome !== 'string' || typeof f.generationId !== 'string') return fail();
      const scope = captureQaGenerationScope({ insrcHome: f.insrcHome, workspaceRoot: f.workspaceRoot, globalStorageRoot: f.globalStorageRoot });
      const paths = qaGenerationPaths(scope, f.generationId);
      if (paths.queuePath !== resolve(path)) return fail();
      roots.add(paths.globalSessions); roots.add(paths.workspaceSessions); roots.add(paths.profileSessions);
    } else {
      // Old footprint encodings remain valid only on their original layout.
      const original = createQaStorageRegistration({ insrcHome: dirname(dirname(path)), workspaceRoot: f.workspaceRoot, globalStorageRoot: f.globalStorageRoot });
      if (original.queuePath !== resolve(path)) return fail();
      roots.add(projectChatSessionsRoot(f.workspaceRoot));
      roots.add(join(f.globalStorageRoot, 'chat-sessions', hash(f.workspaceRoot).slice(0, 16)));
    }
  }
  return { roots: [...roots].sort(), evidence: { birth: birthText, hosts: rows } };
}
/** Read-only native SQLite observation; callers cannot substitute a root subset. */
export function captureQaStorageCoverage(path: string): ReturnType<typeof readQaStorageCoverage> {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (path: string, options: { readOnly: boolean }) => SqliteDatabase };
  const db = new DatabaseSync(path, { readOnly: true });
  try { return readQaStorageCoverage(db, path); } finally { db.close(); }
}

/** Private staging only. No active pointer, source mutation or provider launch. */
import { createHash } from 'node:crypto';
import { closeSync, constants, fsyncSync, openSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { createChatQueueStore } from './chat-queue-store.js';
import type { SqliteDatabase } from './chat-queue-store.js';
import { queuePathOf } from './chat-queue-identity.js';
import { createQaColdStartAuthority } from './qa-cutover-census.js';
import { createQaStorageRegistration, registerQaStorageFunction, readQaStorageCoverage } from './qa-storage-inventory.js';
import { createQaGenerationDirectory, readQaCreatedGeneration } from './qa-generation-ownership.js';
import type { QaCreatedGeneration } from './qa-generation-ownership.js';
import { readQaGenerationScope } from './qa-generation-paths.js';
import type { QaGenerationScope } from './qa-generation-paths.js';
import { readQaCapturedSnapshot } from './qa-legacy-snapshot.js';
import type { QaLegacySnapshot } from './qa-legacy-snapshot.js';
import { QA_MIGRATION_LIMITS, readQaMigrationManifest } from './qa-migration-metadata.js';
import type { QaMigrationItem } from './qa-migration-metadata.js';
import { QaNativeFiles } from './qa-migration-files.js';
import { inspectQaSession, readQaTranscriptRef } from './qa-session-state.js';
import { parseQaProtectedHead } from './qa-session-guards.js';
import { sessionFileName } from './session-output.js';

const hash = (v: string | Uint8Array) => createHash('sha256').update(v).digest('hex');
const quote = (name: string) => '"' + name.replaceAll('"', '""') + '"';
/** Exact typed original values, shared by import and subsequent custody checks. */
export const qaImportOriginalJson = (row: Record<string, unknown>) => JSON.stringify(Object.fromEntries(Object.entries(row).map(([k,v]) => [k, typeof v === 'bigint' ? { integer: String(v) } : v instanceof Uint8Array ? { blob: Buffer.from(v).toString('base64') } : v])));
export interface QaStagedGeneration {
  readonly kind: 'unpublished-chat-generation'; readonly migrationId: string;
  readonly generation: QaCreatedGeneration; readonly itemCount: number; readonly queueRows: number;
  readonly recoveryItems: number; readonly ledgerHash: string;
  readonly publicationReady: false; readonly recoveryVisibility: 'unverified';
}
const stages = new WeakSet<QaStagedGeneration>();
export function readQaStagedGeneration(stage: QaStagedGeneration): QaStagedGeneration {
  if (!stages.has(stage)) throw Error('Native unpublished generation required');
  readQaCreatedGeneration(stage.generation); return stage;
}

export async function stageQaGeneration(scope: QaGenerationScope, generationId: string, captured: QaLegacySnapshot,
  options: { readonly fileCheckpoint?: import('./qa-migration-files.js').QaMigrationIoCheckpoint | undefined } = {}): Promise<QaStagedGeneration> {
  const snapshot = readQaCapturedSnapshot(captured), native = readQaGenerationScope(scope);
  const sourceQueue = snapshot.queues.find(q => q.source === queuePathOf(native.insrcHome, native.repoKey));
  if (!sourceQueue || !snapshot.archive.startsWith(join(native.insrcHome, 'chat-migrations', native.repoKey, snapshot.migrationId, 'snapshots') + '/')) throw Error('Snapshot belongs to another native scope');
  const generation = createQaGenerationDirectory(scope, generationId, options), { paths } = readQaCreatedGeneration(generation), fs = new QaNativeFiles(undefined, options.fileCheckpoint);
  const registration = createQaStorageRegistration({ insrcHome: native.insrcHome, workspaceRoot: native.workspaceRoot, globalStorageRoot: native.globalStorageRoot, generation });
  let db: DatabaseSync | undefined;
  try {
    for (const p of [dirname(paths.queuePath), paths.globalSessions, paths.workspaceSessions, paths.profileSessions, paths.attachmentRoot, paths.sessionLocks, paths.fileLocks, join(paths.chatHome, 'migration', 'retained')]) fs.directory(p, true);
    const provenance = fs.copyExclusive(join(snapshot.archive, 'snapshot.json'), join(paths.chatHome, 'migration', 'source-snapshot.json'));
    if (provenance.hash !== hash(JSON.stringify(snapshot))) throw Error('Snapshot provenance changed');
    fs.directory(join(paths.chatHome, 'migration', 'source-manifest'), true);
    for (const chunk of snapshot.manifest.chunks) {
      const copied = fs.copyExclusive(join(snapshot.archive, chunk.name), join(paths.chatHome, 'migration', 'source-manifest', chunk.name));
      if (copied.hash !== chunk.sha256 || copied.bytes !== chunk.bytes) throw Error('Manifest custody changed');
    }
    const { DatabaseSync: Database } = await import('node:sqlite');
    const deps = { path: paths.queuePath, mode: 'session-leases' as const, pluginVersion: 'generation-stage', now: () => Date.now(), protectLegacyWriters: true, storageRegistration: registration, openDatabase: (path: string) => new Database(path) as unknown as SqliteDatabase };
    // These are genuine empty destination creation and existing native cutover.
    // The source and its old host/CLI receipts never enter either writer API.
    fs.observe({ operation: 'stage-queue', path: paths.queuePath, point: 'before' });
    createChatQueueStore(deps).close(); fs.observe({ operation: 'stage-queue', path: paths.queuePath, point: 'created' });
    createChatQueueStore({ ...deps, qa: { authority: createQaColdStartAuthority({ queuePath: paths.queuePath }) } }).close();
    fs.observe({ operation: 'stage-queue', path: paths.queuePath, point: 'cutover' });
    db = new Database(paths.queuePath);
    db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL');
    db.function('insrc_queue_v3_writer', () => 1); db.function('insrc_queue_v4_writer', () => 1);
    registerQaStorageFunction(db as unknown as SqliteDatabase, paths.queuePath, registration);
    db.function('insrc_generation_staging_writer', () => { readQaCreatedGeneration(generation); return 1; });
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE qa_import_items (key TEXT PRIMARY KEY, source TEXT NOT NULL, retained TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL, disposition TEXT NOT NULL, active_path TEXT);
      CREATE TABLE qa_import_holds (session_id TEXT PRIMARY KEY, migration_id TEXT NOT NULL, state TEXT NOT NULL CHECK(state='held'));
      CREATE TABLE qa_import_queue (seq INTEGER PRIMARY KEY, original_json TEXT NOT NULL, disposition TEXT NOT NULL);
      INSERT INTO meta(key,value) VALUES('qa_migration_stage','staging');`);
    // Installed before imported data: ordinary queue connections never register
    // this private function and cannot enter a staged generation even directly.
    for (const table of ['messages','presence','meta','session_leases','qa_gates','qa_continuations','qa_attempts','qa_controls','qa_transfers','qa_import_items','qa_import_holds','qa_import_queue']) for (const op of ['INSERT','UPDATE','DELETE']) db.exec(`CREATE TRIGGER qa_stage_${table}_${op.toLowerCase()} BEFORE ${op} ON ${table} BEGIN SELECT insrc_generation_staging_writer(); END`);
    db.exec('COMMIT');
    fs.observe({ operation: 'stage-queue', path: paths.queuePath, point: 'guards-committed' });
    const items: QaMigrationItem[] = [], seen = new Set<string>();
    for await (const chunk of readQaMigrationManifest(snapshot.manifest, async c => new TextDecoder('utf-8', { fatal: true }).decode(fs.read(join(snapshot.archive, c.name), QA_MIGRATION_LIMITS.chunkBytes)))) {
      for (const item of chunk) {
        if (seen.has(item.key)) throw Error('Duplicate import item'); seen.add(item.key);
        const from = join(snapshot.archive, item.destination), retained = join(paths.chatHome, 'migration', 'retained', item.key);
        const copied = fs.copyExclusive(from, retained);
        if (copied.hash !== item.sha256 || copied.bytes !== item.bytes) throw Error('Snapshot item changed');
        db.prepare('INSERT INTO qa_import_items VALUES(?,?,?,?,?,?,NULL)').run(item.key, item.source, retained, item.sha256, item.bytes, 'read-only');
        fs.observe({ operation: 'stage-queue', path: paths.queuePath, source: retained, point: 'item-recorded' });
        items.push(item);
      }
    }
    if (items.length !== snapshot.manifest.items) throw Error('Incomplete source import');
    const active = new Map<string, string>();
    for (const item of items) {
      const [rootId, ...parts] = item.source.split('/'), root = snapshot.roots.find(r => r.id === rootId);
      if (!root || root.disposition !== 'held' || !['workspace','profile'].includes(root.kind)) continue;
      const relative = parts.map(decodeURIComponent).join('/');
      if (!relative.endsWith('.head.json') || relative.includes('/')) continue;
      const original = join(root.path, relative);
      if (snapshot.unresolvedSources.some(p => p.startsWith(original.slice(0, -'.head.json'.length) + '.'))) continue;
      if (item.bytes > 16 * 1024 * 1024) continue;
      let head: Record<string, unknown>;
      try {
        const parsed: unknown = parseQaProtectedHead(new TextDecoder('utf-8', { fatal: true }).decode(fs.read(join(paths.chatHome, 'migration', 'retained', item.key), 16 * 1024 * 1024)));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
        head = parsed as Record<string, unknown>;
      } catch { continue; }
      if (head['v'] !== 1 || typeof head['id'] !== 'string' || !head['id'] || typeof head['provider'] !== 'string' || !['claude','codex','vibe'].includes(head['provider']) || snapshot.ambiguousSessions.includes(head['id'])) continue;
      if (inspectQaSession(head, { repoKey: native.repoKey, sessionId: head['id'] }, 2).kind === 'unsupported') continue;
      const destination = root.kind === 'workspace' ? paths.workspaceSessions : paths.profileSessions;
      const stem = relative.slice(0, -'.head.json'.length);
      if (stem !== sessionFileName(head['id'])) continue;
      let supportedRows = true;
      for (const rows of items.filter(i => i.source === root.id + '/' + encodeURIComponent(stem + '.rows.ndjson') || i.source === root.id + '/' + encodeURIComponent(stem + '.rows.previous.ndjson'))) {
        try {
          for (const line of fs.lines(join(paths.chatHome, 'migration', 'retained', rows.key))) {
            const row: unknown = JSON.parse(line);
            if (!row || typeof row !== 'object' || Array.isArray(row)) { supportedRows = false; break; }
            const r = row as Record<string, unknown>;
            // Conservatively leave non-text legacy widgets in exact read-only
            // recovery until their own renderer/type contract is qualified.
            if (r['role'] === 'qa') { if (!readQaTranscriptRef(row, { repoKey: native.repoKey, sessionId: head['id'] })) supportedRows = false; }
            else if (!['user','assistant','marker'].includes(String(r['role'])) || typeof r['role'] !== 'string' || typeof r['text'] !== 'string' || typeof r['at'] !== 'string') supportedRows = false;
            if (!supportedRows) break;
          }
        } catch { supportedRows = false; }
      }
      if (!supportedRows) continue;
      active.set(root.id + '/' + stem, destination);
      db.prepare('INSERT OR IGNORE INTO qa_import_holds VALUES(?,?,?)').run(head['id'], snapshot.migrationId, 'held');
    }
    for (const item of items) {
      const [rootId, ...parts] = item.source.split('/'), relative = parts.map(decodeURIComponent).join('/');
      const stem = relative.replace(/\.(?:head\.json|rows\.ndjson|rows\.previous\.ndjson)$/, '');
      const destination = active.get(rootId + '/' + stem);
      if (!destination || stem === relative) continue;
      const to = join(destination, relative), copied = fs.copyExclusive(join(paths.chatHome, 'migration', 'retained', item.key), to);
      if (copied.hash !== item.sha256 || copied.bytes !== item.bytes) throw Error('Active representation changed');
      db.prepare("UPDATE qa_import_items SET disposition='held',active_path=? WHERE key=?").run(to, item.key);
    }
    let queueRows = 0;
    const source = new Database(sourceQueue.snapshot, { readOnly: true });
    try {
      // Queue backup is also a manifest item; compare it against copied custody
      // before importing. No source PID/lease/presence/control is imported live.
      const raw = fs.hash(sourceQueue.snapshot);
      if (!items.some(i => i.sha256 === raw.hash && i.bytes === raw.bytes && i.source.endsWith('/snapshot.sqlite'))) throw Error('Unverified queue backup');
      const columns = db.prepare('PRAGMA table_info(messages)').all().map(c => String(c['name']));
      const sourceColumns = source.prepare('PRAGMA table_info(messages)').all().map(c => c['name']);
      const supportedColumns = JSON.stringify(columns) === JSON.stringify(sourceColumns);
      const insert = db.prepare(`INSERT INTO messages(${columns.map(quote).join(',')}) VALUES(${columns.map(() => '?').join(',')})`);
      const rows = source.prepare('SELECT * FROM messages ORDER BY seq'); rows.setReadBigInts(true);
      for (const row of rows.iterate()) {
        const original = qaImportOriginalJson(row);
        const canImport = supportedColumns && sourceQueue.schemaVersion === 3 && sourceQueue.disposition === 'held' && typeof row['session_id'] === 'string' && db.prepare('SELECT 1 FROM qa_import_holds WHERE session_id=?').get(row['session_id']) !== undefined;
        db.prepare('INSERT INTO qa_import_queue VALUES(?,?,?)').run(row['seq'] as bigint, original, canImport ? 'held' : 'read-only');
        if (canImport) insert.run(...columns.map(c => row[c] ?? null));
        queueRows++;
      }
    } finally { source.close(); }
    if (queueRows !== sourceQueue.rowCounts['messages']) throw Error('Incomplete queue import');
    readQaStorageCoverage(db as unknown as SqliteDatabase, paths.queuePath);
    const ledgerHash = hash(JSON.stringify(db.prepare('SELECT * FROM qa_import_items ORDER BY key').all()));
    const recoveryItems = Number(db.prepare("SELECT COUNT(*) AS n FROM qa_import_items WHERE disposition='read-only'").get()?.['n']);
    db.prepare("INSERT INTO meta(key,value) VALUES('qa_migration_staged_receipt',?)").run(JSON.stringify({ migrationId: snapshot.migrationId, generationId, ledgerHash, items: items.length, queueRows, recoveryItems, sourceLogicalHash: sourceQueue.logicalHash, sourceSnapshotHash: provenance.hash, publicationReady: false, recoveryVisibility: 'unverified' }));
    fs.observe({ operation: 'stage-queue', path: paths.queuePath, point: 'import-committed' });
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close(); db = undefined;
    const fd = openSync(fs.path(paths.queuePath), constants.O_RDONLY | constants.O_NOFOLLOW); try { fsyncSync(fd); fs.observe({ operation: 'stage-queue', path: paths.queuePath, point: 'file-synced' }); } finally { closeSync(fd); }
    fsyncSync(fs.directory(dirname(paths.queuePath))); fs.observe({ operation: 'stage-queue', path: paths.queuePath, point: 'directory-synced' });
    const result: QaStagedGeneration = Object.freeze({ kind: 'unpublished-chat-generation', migrationId: snapshot.migrationId, generation, itemCount: items.length, queueRows, recoveryItems, ledgerHash, publicationReady: false, recoveryVisibility: 'unverified' });
    stages.add(result); return result;
  } finally { db?.close(); fs.close(); } // Every partial stage remains owned evidence.
}

/** Native recovery projection. Even unsupported records have concrete retained
 * custody entries; neither filenames nor executable permissions come from UI. */
export async function listQaStagedRecovery(stage: QaStagedGeneration, offset = 0) {
  readQaStagedGeneration(stage);
  if (!Number.isSafeInteger(offset) || offset < 0) throw Error('Invalid recovery page');
  const { paths } = readQaCreatedGeneration(stage.generation), { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(paths.queuePath, { readOnly: true });
  try {
    if (hash(JSON.stringify(db.prepare('SELECT * FROM qa_import_items ORDER BY key').all())) !== stage.ledgerHash) throw Error('Staged custody ledger changed');
    return db.prepare("SELECT key,source,sha256,bytes,disposition FROM qa_import_items WHERE disposition='read-only' ORDER BY key LIMIT 256 OFFSET ?").all(offset);
  } finally { db.close(); }
}

/** Content export uses only a native retained item key, never a UI file path. */
export async function readQaStagedRecoveryContent(stage: QaStagedGeneration, key: string, offset = 0, length = 256 * 1024): Promise<Buffer> {
  readQaStagedGeneration(stage);
  if (!/^[a-f0-9]{64}$/.test(key) || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > 256 * 1024) throw Error('Invalid recovery read');
  const { paths } = readQaCreatedGeneration(stage.generation), { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(paths.queuePath, { readOnly: true }), fs = new QaNativeFiles();
  try {
    if (hash(JSON.stringify(db.prepare('SELECT * FROM qa_import_items ORDER BY key').all())) !== stage.ledgerHash) throw Error('Staged custody ledger changed');
    const item = db.prepare('SELECT sha256,bytes FROM qa_import_items WHERE key=?').get(key);
    if (!item || typeof item['sha256'] !== 'string' || typeof item['bytes'] !== 'number') throw Error('Unknown retained item');
    return fs.verifiedRange(join(paths.chatHome, 'migration', 'retained', key), item['sha256'], item['bytes'], offset, length);
  } finally { db.close(); fs.close(); }
}

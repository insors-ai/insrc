/** Migration execution checks shared by SQL claims and native host admission.
 * Existing ordinary queues have no migration metadata and retain their contract. */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { lstatSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import type { SqliteDatabase } from './chat-queue-store.js';
import { readQaCreatedGeneration, readQaOwnedGeneration, registerQaGenerationStagingWriter } from './qa-generation-ownership.js';
import type { QaOwnedGeneration } from './qa-generation-ownership.js';
import { readQaStagedGeneration, qaImportOriginalJson } from './qa-generation-stage.js';
import type { QaStagedGeneration } from './qa-generation-stage.js';
import { createQaStorageRegistration, registerQaStorageFunction } from './qa-storage-inventory.js';
import { QaNativeFiles } from './qa-migration-files.js';
import { qaMessageClaimKey } from './qa-transfer-ledger.js';
import { queuePathOf } from './chat-queue-identity.js';
import { verifyQaQueueV4 } from './qa-queue-schema.js';
import { parseQaGenerationPointer, QA_MIGRATION_LIMITS } from './qa-migration-metadata.js';

const hash = (s: string | Uint8Array) => createHash('sha256').update(s).digest('hex');
const normalized = (s: string) => s.trim().replace(/\s+/g, ' ');
const sessionSchema = "CREATE TABLE qa_import_sessions(session_id TEXT PRIMARY KEY,migration_id TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('held','read-only','released')),revision INTEGER NOT NULL DEFAULT 0,context_verified INTEGER NOT NULL DEFAULT 0 CHECK(context_verified IN (0,1)))";
const rowSchema = "CREATE TABLE qa_import_rows(seq INTEGER PRIMARY KEY,session_id TEXT NOT NULL,class TEXT NOT NULL CHECK(class IN ('never-started','attempted','unknown')),state TEXT NOT NULL CHECK(state IN ('held','read-only','released','skipped')),original_state TEXT NOT NULL,original_attempts_json TEXT NOT NULL,original_turn_id TEXT)";
const held = "(EXISTS(SELECT 1 FROM qa_import_sessions WHERE session_id=NEW.session_id AND (state<>'released' OR context_verified<>1)) OR EXISTS(SELECT 1 FROM qa_import_rows WHERE session_id=NEW.session_id AND state NOT IN ('released','skipped')))";
const guards: string[] = [];
for (const table of ['qa_import_items','qa_import_queue','qa_import_holds']) for (const op of ['UPDATE','DELETE']) guards.push(`CREATE TRIGGER qa_import_original_${table}_${op.toLowerCase()} BEFORE ${op} ON ${table} BEGIN SELECT RAISE(ABORT,'immutable import receipt'); END`);
for (const table of ['session_leases','qa_gates','qa_continuations','qa_controls']) for (const op of ['INSERT','UPDATE']) guards.push(`CREATE TRIGGER qa_import_${table}_${op.toLowerCase()} BEFORE ${op} ON ${table} WHEN ${held} BEGIN SELECT RAISE(ABORT,'imported execution held'); END`);
guards.push(`CREATE TRIGGER qa_import_processing BEFORE UPDATE ON messages WHEN NEW.state='processing' AND ${held} BEGIN SELECT RAISE(ABORT,'imported execution held'); END`);
for (const table of ['qa_import_sessions','qa_import_rows']) guards.push(`CREATE TRIGGER qa_import_${table}_insert BEFORE INSERT ON ${table} BEGIN SELECT insrc_generation_staging_writer(); END`);
guards.push("CREATE TRIGGER qa_import_sessions_update BEFORE UPDATE ON qa_import_sessions BEGIN SELECT insrc_generation_import_action_writer(); END");
guards.push("CREATE TRIGGER qa_import_sessions_delete BEFORE DELETE ON qa_import_sessions BEGIN SELECT RAISE(ABORT,'immutable import custody'); END");
guards.push("CREATE TRIGGER qa_import_rows_update BEFORE UPDATE ON qa_import_rows BEGIN SELECT insrc_generation_import_action_writer(); END");
guards.push("CREATE TRIGGER qa_import_rows_delete BEFORE DELETE ON qa_import_rows BEGIN SELECT RAISE(ABORT,'immutable import custody'); END");
guards.push("CREATE TRIGGER qa_import_sessions_replace BEFORE INSERT ON qa_import_sessions WHEN EXISTS(SELECT 1 FROM qa_import_sessions WHERE session_id=NEW.session_id) BEGIN SELECT RAISE(ABORT,'immutable import custody'); END");
guards.push("CREATE TRIGGER qa_import_rows_replace BEFORE INSERT ON qa_import_rows WHEN EXISTS(SELECT 1 FROM qa_import_rows WHERE seq=NEW.seq) BEGIN SELECT RAISE(ABORT,'immutable import custody'); END");
export const QA_IMPORT_GUARD_VERSION = '1';
function has(db: SqliteDatabase, table: string): boolean { return !!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table); }
export function verifyQaImportGuards(db: SqliteDatabase): boolean {
  try {
    if (!has(db, 'qa_import_sessions') || !has(db, 'qa_import_rows') || db.prepare("SELECT value FROM meta WHERE key='qa_import_guard_version'").get()?.['value'] !== QA_IMPORT_GUARD_VERSION) return false;
    for (const [name,sql] of [['qa_import_sessions',sessionSchema],['qa_import_rows',rowSchema]] as const) {
      const actual = db.prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND name=?").get(name)?.['sql'];
      if (typeof actual !== 'string' || normalized(actual) !== normalized(sql)) return false;
    }
    if (db.prepare("SELECT 1 FROM qa_import_holds h LEFT JOIN qa_import_sessions s ON s.session_id=h.session_id WHERE s.session_id IS NULL LIMIT 1").get() ||
        db.prepare("SELECT 1 FROM qa_import_queue q LEFT JOIN qa_import_rows r ON r.seq=q.seq LEFT JOIN qa_import_sessions s ON s.session_id=json_extract(q.original_json,'$.session_id') WHERE r.seq IS NULL OR s.session_id IS NULL OR r.session_id<>s.session_id LIMIT 1").get() ||
        db.prepare('SELECT 1 FROM qa_import_rows r LEFT JOIN qa_import_queue q ON q.seq=r.seq WHERE q.seq IS NULL LIMIT 1').get()) return false;
    for (const sql of guards) {
      const name = sql.split(' ')[2]!, actual = db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?").get(name)?.['sql'];
      if (typeof actual !== 'string' || normalized(actual) !== normalized(sql)) return false;
    }
    return true;
  } catch { return false; }
}
/** Called within existing BEGIN IMMEDIATE for every execution claim/retry. */
export function qaImportedExecutionHeld(db: SqliteDatabase, sessionId: string): boolean {
  try {
    if (!has(db, 'meta')) return has(db, 'qa_import_sessions');
    const marker = db.prepare("SELECT value FROM meta WHERE key='qa_migration_stage'").get()?.['value'];
    if (marker === undefined) return has(db, 'qa_import_sessions') || has(db, 'qa_import_holds');
    if (typeof marker !== 'string' || !['staging','published','verified'].includes(marker) || !verifyQaImportGuards(db)) return true;
    const row = db.prepare('SELECT state,context_verified FROM qa_import_sessions WHERE session_id=?').get(sessionId);
    return row !== undefined && (row['state'] !== 'released' || row['context_verified'] !== 1) || !!db.prepare("SELECT 1 FROM qa_import_rows WHERE session_id=? AND state NOT IN ('released','skipped') LIMIT 1").get(sessionId);
  } catch { return true; }
}

/** No execution is performed here. Immutable original receipts classify rows;
 * current ownership and release actions are separate native operations. */
export async function installQaImportedExecutionGuards(stage: QaStagedGeneration): Promise<void> {
  readQaStagedGeneration(stage); const native = readQaCreatedGeneration(stage.generation), { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(native.paths.queuePath), fs = new QaNativeFiles();
  try {
    if (db.prepare("SELECT value FROM meta WHERE key='qa_migration_stage'").get()?.['value'] !== 'staging' || hash(JSON.stringify(db.prepare('SELECT * FROM qa_import_items ORDER BY key').all())) !== stage.ledgerHash) throw Error('Unverified import staging');
    db.function('insrc_queue_v3_writer', () => 1); db.function('insrc_queue_v4_writer', () => 1);
    registerQaStorageFunction(db as unknown as SqliteDatabase, native.paths.queuePath, createQaStorageRegistration({ insrcHome: native.identity.insrcHome, workspaceRoot: native.identity.workspaceRoot, globalStorageRoot: native.identity.globalStorageRoot, generation: stage.generation }));
    registerQaGenerationStagingWriter(db as unknown as SqliteDatabase, stage.generation);
    if (db.prepare("SELECT value FROM meta WHERE key='qa_import_guard_version'").get()) { if (!verifyQaImportGuards(db as unknown as SqliteDatabase)) throw Error('Import guards changed'); return; }
    const observed = new Map<string, Set<string>>();
    for (const item of db.prepare("SELECT key,sha256,bytes FROM qa_import_items WHERE source LIKE '%.head.json'").all()) {
      const file = join(native.paths.chatHome, 'migration', 'retained', String(item['key'])), size = Number(item['bytes']);
      if (size > 16 * 1024 * 1024) { const actual = fs.hash(file); if (actual.hash !== item['sha256'] || actual.bytes !== size) throw Error('Retained head changed'); continue; }
      const bytes = fs.verifiedRange(file, String(item['sha256']), size, 0, size);
      try {
        const head = JSON.parse(bytes.toString('utf8')) as Record<string, unknown>;
        if (typeof head['id'] !== 'string') continue;
        const turns = observed.get(head['id']) ?? new Set<string>();
        for (const value of [head['liveTurn'] && typeof head['liveTurn'] === 'object' ? (head['liveTurn'] as { cursor?: unknown }).cursor : undefined, head['observerCheckpoint']]) if (value && typeof value === 'object' && typeof (value as {turnId?:unknown}).turnId === 'string') turns.add((value as {turnId:string}).turnId);
        observed.set(head['id'], turns);
      } catch { /* Unknown heads stay read-only; no native context is restored. */ }
    }
    const integer = (v: unknown): number | undefined => {
      if (typeof v === 'number' && Number.isSafeInteger(v)) return v;
      if (v && typeof v === 'object' && Object.keys(v).join(',') === 'integer' && typeof (v as {integer?:unknown}).integer === 'string') { const n = Number((v as {integer:string}).integer); if (Number.isSafeInteger(n)) return n; }
      return undefined;
    };
    const metadata = fs.read(join(native.paths.chatHome, 'migration', 'source-snapshot.json'), 1024 * 1024);
    const stageReceipt = JSON.parse(String(db.prepare("SELECT value FROM meta WHERE key='qa_migration_staged_receipt'").get()?.['value'])) as Record<string, unknown>;
    if (hash(metadata) !== stageReceipt['sourceSnapshotHash'] || stageReceipt['migrationId'] !== stage.migrationId) throw Error('Source provenance changed');
    const sourceMeta = JSON.parse(metadata.toString('utf8')) as { queues: Array<{source:string; snapshot:string}> };
    const snapshot = sourceMeta.queues.find(q => q.source === queuePathOf(native.identity.insrcHome, native.identity.repoKey));
    if (!snapshot) throw Error('Source provenance is unavailable');
    const sourceKey = hash(snapshot.snapshot), item = db.prepare('SELECT sha256,bytes FROM qa_import_items WHERE key=?').get(sourceKey);
    if (!item) throw Error('Source custody is unavailable');
    const sourceFile = join(native.paths.chatHome, 'migration', 'retained', sourceKey), before = fs.hash(sourceFile);
    if (before.hash !== item['sha256'] || before.bytes !== item['bytes']) throw Error('Source custody changed');
    const priorClaims = new Set<string>(), leased = new Set<number>(), originals = new Map<string, string>(), sourceDb = new DatabaseSync(fs.path(sourceFile), { readOnly: true });
    try {
      for (const row of sourceDb.prepare("SELECT key FROM meta WHERE key GLOB 'qa_message_claim/*'").all()) priorClaims.add(String(row['key']));
      for (const table of ['lease','session_leases']) if (sourceDb.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table)) for (const row of sourceDb.prepare(`SELECT seq FROM ${table}`).all()) if (typeof row['seq'] === 'number') leased.add(row['seq']);
      const rows = sourceDb.prepare('SELECT * FROM messages ORDER BY seq'); rows.setReadBigInts(true);
      for (const row of rows.iterate()) originals.set(String(row['seq']), qaImportOriginalJson(row));
    } finally { sourceDb.close(); }
    const after = fs.hash(sourceFile); if (after.hash !== before.hash || after.bytes !== before.bytes) throw Error('Source custody changed');
    db.exec('BEGIN IMMEDIATE'); db.exec(sessionSchema); db.exec(rowSchema);
    db.exec("INSERT INTO qa_import_sessions(session_id,migration_id,state) SELECT session_id,migration_id,'held' FROM qa_import_holds");
    for (const row of db.prepare('SELECT seq,original_json,disposition FROM qa_import_queue ORDER BY seq').all()) {
      if (originals.get(String(row['seq'])) !== row['original_json']) throw Error('Original queue receipt changed');
      const original = JSON.parse(String(row['original_json'])) as Record<string, unknown>, id = original['session_id'];
      if (typeof id !== 'string' || !id) throw Error('Invalid imported session receipt');
      const attempts = integer(original['attempts']), state = original['state'], turn = original['turn_id'];
      const seq = Number(row['seq']);
      if (!Number.isSafeInteger(seq) || seq <= 0) throw Error('Imported sequence is unsupported');
      const classification = row['disposition'] === 'held' && attempts !== undefined && attempts >= 0 && state === 'queued' && attempts === 0 && typeof turn === 'string' && !observed.get(id)?.has(turn) && !leased.has(seq) && !priorClaims.has(qaMessageClaimKey(seq, String(original['key']))) ? 'never-started' : attempts !== undefined && attempts > 0 || state === 'processing' || state === 'retrying' ? 'attempted' : 'unknown';
      const disposition = row['disposition'] === 'held' ? 'held' : 'read-only';
      db.prepare('INSERT OR IGNORE INTO qa_import_sessions(session_id,migration_id,state) VALUES(?,?,?)').run(id, stage.migrationId, disposition);
      db.prepare('INSERT INTO qa_import_rows VALUES(?,?,?,?,?,?,?)').run(row['seq']!, id, classification, disposition, typeof state === 'string' ? state : 'unknown', JSON.stringify(original['attempts'] ?? null), typeof turn === 'string' ? turn : null);
    }
    if (Number(db.prepare('SELECT COUNT(*) AS n FROM qa_import_rows').get()?.['n']) !== originals.size) throw Error('Missing original queue receipt');
    for (const sql of guards) db.exec(sql);
    db.prepare("INSERT INTO meta(key,value) VALUES('qa_import_guard_version',?)").run(QA_IMPORT_GUARD_VERSION);
    if (!verifyQaImportGuards(db as unknown as SqliteDatabase)) throw Error('Import guards failed verification');
    db.exec('COMMIT');
  } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
  finally { db.close(); fs.close(); }
}

export interface QaGenerationImportAdmission { readonly kind: 'native-generation-import-admission' }
const admissions = new WeakMap<QaGenerationImportAdmission, { generation: QaOwnedGeneration; dev: bigint; ino: bigint } | null>();
export function createQaGenerationImportAdmission(generation: QaOwnedGeneration | null): QaGenerationImportAdmission {
  let scope: { generation: QaOwnedGeneration; dev: bigint; ino: bigint } | null = null;
  if (generation) {
    const { paths } = readQaOwnedGeneration(generation);
    try { const s = lstatSync(paths.queuePath,{bigint:true}); if (s.isFile() && s.nlink===1n && process.getuid && s.uid===BigInt(process.getuid())) scope={generation,dev:s.dev,ino:s.ino}; } catch { /* An unavailable queue mints only an inert refusal token. */ }
  }
  const token: QaGenerationImportAdmission = Object.freeze({ kind: 'native-generation-import-admission' }); admissions.set(token, scope); return token;
}
export function inspectQaGenerationImportAdmission(token: QaGenerationImportAdmission, sessionId: string): { imported: boolean; allowed: boolean; reason: 'held' | 'unpublished' | 'allowed' } | undefined {
  const binding = admissions.get(token); if (!binding) return undefined;
  let db: DatabaseSync | undefined;
  try {
    const { scope,paths,generationId,identity } = readQaOwnedGeneration(binding.generation), { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: typeof import('node:sqlite').DatabaseSync };
    const before=lstatSync(paths.queuePath,{bigint:true}); if (!before.isFile() || before.dev!==binding.dev || before.ino!==binding.ino || before.nlink!==1n) return undefined;
    db = new DatabaseSync(paths.queuePath, { readOnly: true });
    verifyQaQueueV4(db as unknown as SqliteDatabase,paths.queuePath);
    const registered=db.prepare("SELECT value FROM meta WHERE key GLOB 'qa_storage_host/*'").all().some(row=>{
      const f=JSON.parse(String(row['value'])) as Record<string,unknown>;
      return f['version']===2 && f['generationId']===generationId && f['workspaceRoot']===identity.workspaceRoot && f['globalStorageRoot']===identity.globalStorageRoot;
    });
    if(!registered) return undefined;
    const staged=JSON.parse(String(db.prepare("SELECT value FROM meta WHERE key='qa_migration_staged_receipt'").get()?.['value'])) as Record<string,unknown>;
    if(staged['generationId']!==generationId) return undefined;
    if (!verifyQaImportGuards(db as unknown as SqliteDatabase)) return undefined;
    const imported = !!db.prepare('SELECT 1 FROM qa_import_sessions WHERE session_id=?').get(sessionId), phase = db.prepare("SELECT value FROM meta WHERE key='qa_migration_stage'").get()?.['value'];
    const after=lstatSync(paths.queuePath,{bigint:true}); if(!after.isFile() || after.dev!==before.dev || after.ino!==before.ino) return undefined;
    if (qaImportedExecutionHeld(db as unknown as SqliteDatabase, sessionId)) return { imported, allowed: false, reason: 'held' };
    if (phase !== 'published' && phase !== 'verified') return { imported, allowed: false, reason: 'unpublished' };
    // A remembered generation and a published SQL flag cannot outlive pointer
    // withdrawal/replacement. T7 stamps the exact durable publication journal.
    const files = new QaNativeFiles();
    try {
      const pointer = parseQaGenerationPointer(files.read(paths.activePointer, QA_MIGRATION_LIMITS.metadataBytes).toString('utf8'), scope);
      const journalHash = db.prepare("SELECT value FROM meta WHERE key='qa_migration_journal_hash'").get()?.['value'];
      if (pointer.generationId !== generationId || pointer.migrationId !== staged['migrationId'] || pointer.journalHash !== journalHash) return { imported, allowed: false, reason: 'unpublished' };
    } finally { files.close(); }
    return { imported, allowed: true, reason: 'allowed' };
  } catch { return undefined; } finally { db?.close(); }
}
export function qaGenerationMayExecute(token: QaGenerationImportAdmission | undefined, sessionId: string, queueAvailable: boolean): boolean {
  if (token === undefined) return true;
  return queueAvailable && inspectQaGenerationImportAdmission(token, sessionId)?.allowed === true;
}
/** Historic grants/handles/checkpoints never become a restored native context. */
export function qaGenerationMayRestoreContext(token: QaGenerationImportAdmission | undefined, sessionId: string): boolean {
  if (token === undefined) return true;
  const state = inspectQaGenerationImportAdmission(token, sessionId); return state?.allowed === true && !state.imported;
}

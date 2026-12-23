/** Protected v3 -> v4 cutover. No provider calls, process signals or automatic enablement. */
import { openSync, closeSync, fsyncSync, readFileSync, realpathSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import type { SqliteDatabase } from './chat-queue-store.js';
import { acquireSessionFileLock } from './session-file-lock.js';
import { observeProcess, processDeparted, type ProcessObservation } from './session-lock.js';
import { isNativeQaCutoverAuthority, verifyQaCensusDomain, nativeQaDomain } from './qa-cutover-census.js';
import { readQaStorageCoverage, installQaStorageFences } from './qa-storage-inventory.js';

export const QA_QUEUE_SCHEMA_VERSION = 4;
export interface QaLegacyWriter {
  readonly kind: 'host' | 'cli' | 'session-lock' | 'head-writer';
  readonly reference: string; readonly pid: number; readonly startedAt?: number | undefined;
}
export interface QaCutoverInventory {
  readonly queuePath: string;
  readonly generation: string;
  readonly mode: 'registered-inventory' | 'controlled-cold-start';
  readonly hostRegistryProof: string;
  readonly sessionLockProof: string;
  readonly headWriterProof: string;
  readonly writers: readonly QaLegacyWriter[];
}
/** Host-owned inventory/maintenance lease. Never sourced from browser, model or settings JSON. */
export interface QaCutoverAuthority {
  capture(queuePath: string, cliGroups?: readonly number[], recordedPids?: readonly number[]): QaCutoverInventory;
  /** Verify the same complete inventory generation remains exclusively held. */
  holds(inventory: QaCutoverInventory): boolean;
  /** A bounded reason with no private command arguments or chat content. */
  refusalReason?(): string | undefined;
  release?(): void;
}
export interface QaQueueCutover {
  readonly authority?: QaCutoverAuthority | undefined;
}
export class QaQueueCutoverRefused extends Error {}
const fail = (message: string): never => { throw new QaQueueCutoverRefused(message); };
const id = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 4096 && /\S/.test(value);
const inventoryRefusal = (message: string, authority: QaCutoverAuthority): never => {
  const reason = authority.refusalReason?.();
  return fail(reason ? `${message}: ${reason}` : message);
};
const tables = ['messages', 'presence', 'meta', 'session_leases', 'qa_gates', 'qa_continuations', 'qa_attempts', 'qa_controls', 'qa_transfers'] as const;

const schema = [
  `CREATE TABLE qa_gates (session_id TEXT PRIMARY KEY, origin_turn_id TEXT NOT NULL, producer_epoch TEXT,
    provider_binding_hash TEXT, stage TEXT NOT NULL CHECK(stage IN ('producer','pending','delivery','needs-attention','recovering')),
    control_epoch TEXT, producer_proof_json TEXT, producer_terminal_json TEXT, producer_issue TEXT, origin_intent_json TEXT, origin_binding_json TEXT, identity_json TEXT, candidate_json TEXT, candidate_hash TEXT, resolution_id TEXT, updated_at INTEGER NOT NULL,
    CHECK(stage='needs-attention' OR (producer_epoch IS NOT NULL AND provider_binding_hash IS NOT NULL)))`,
  `CREATE TABLE qa_continuations (key TEXT PRIMARY KEY, session_id TEXT NOT NULL, resolution_id TEXT NOT NULL,
    identity_json TEXT NOT NULL, origin_binding_json TEXT NOT NULL, response_hash TEXT NOT NULL, attempt_id TEXT,
    continuation_turn_id TEXT, claim_epoch TEXT, head_revision INTEGER NOT NULL, head_hash TEXT NOT NULL, launch_stage TEXT NOT NULL CHECK(launch_stage IN ('ready','reserved','launch-intent','running','completed','blocked','skipped','unknown')), process_receipt_json TEXT, completion_receipt_json TEXT,
    UNIQUE(session_id,resolution_id))`,
  `CREATE TABLE qa_attempts (outcome_key TEXT NOT NULL, attempt_id TEXT NOT NULL, recovery_id TEXT,
    binding_hash TEXT NOT NULL, binding_json TEXT, closure_proof_json TEXT, state TEXT NOT NULL CHECK(state IN ('reserved','spawned','completed','failed','unknown','skipped')),
    dispatch_receipt_json TEXT, native_receipts_json TEXT, next_candidate_json TEXT, chain_terminal_json TEXT, process_receipt_json TEXT, result_receipt_json TEXT, PRIMARY KEY(outcome_key,attempt_id), UNIQUE(outcome_key,recovery_id))`,
  `CREATE TABLE qa_controls (session_id TEXT NOT NULL, current_session_id TEXT UNIQUE, recovery_id TEXT PRIMARY KEY, owner_epoch TEXT NOT NULL,
    command_json TEXT NOT NULL, owner_json TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('claimed','checking','stopping','saving','settled','failed','unknown')), process_proof_json TEXT, operation_json TEXT, binding_json TEXT, restart_selection_json TEXT, restart_preparation_json TEXT, result_json TEXT, CHECK(current_session_id IS NULL OR current_session_id=session_id))`,
  `CREATE TABLE qa_transfers (recovery_id TEXT PRIMARY KEY, from_session_id TEXT NOT NULL, to_session_id TEXT NOT NULL UNIQUE,
    selection_json TEXT NOT NULL, preparation_json TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('prepared','committed','aborted')), receipt_json TEXT)`,
  `ALTER TABLE session_leases RENAME TO session_leases_v3`,
  `CREATE TABLE session_leases (session_id TEXT PRIMARY KEY, seq INTEGER UNIQUE, continuation_key TEXT UNIQUE,
    epoch TEXT NOT NULL UNIQUE, window_key TEXT NOT NULL, pid INTEGER NOT NULL, pid_started_at INTEGER, cli_pid INTEGER,
    cli_started_at INTEGER, heartbeat_at INTEGER NOT NULL, process_scope_json TEXT,
    CHECK ((seq IS NOT NULL AND continuation_key IS NULL) OR (seq IS NULL AND continuation_key IS NOT NULL)))`,
  `INSERT INTO session_leases (session_id,seq,epoch,window_key,pid,pid_started_at,cli_pid,cli_started_at,heartbeat_at)
    SELECT session_id,seq,epoch,window_key,pid,pid_started_at,cli_pid,cli_started_at,heartbeat_at FROM session_leases_v3`,
  `DROP TABLE session_leases_v3`,
];
function sync(path: string): void {
  const descriptor = openSync(path, 'r');
  try { fsyncSync(descriptor); } finally { closeSync(descriptor); }
}
function syncAncestry(path: string): void {
  sync(path);
  for (let directory = dirname(path);;) {
    sync(directory); const parent = dirname(directory); if (parent === directory) break; directory = parent;
  }
}
function verifyInventory(db: SqliteDatabase, queuePath: string, inventory: QaCutoverInventory,
  authority: QaCutoverAuthority, observe: (pid: number) => ProcessObservation): void {
  verifyQaCensusDomain(db.prepare("SELECT value FROM meta WHERE key='qa_native_domain'").get()?.['value']);
  readQaStorageCoverage(db, queuePath);
  if (!inventory || resolve(inventory.queuePath) !== resolve(queuePath) || !id(inventory.generation) ||
      !['registered-inventory', 'controlled-cold-start'].includes(inventory.mode) || !id(inventory.hostRegistryProof) ||
      !id(inventory.sessionLockProof) || !id(inventory.headWriterProof) || !Array.isArray(inventory.writers) ||
      !authority.holds(inventory)) inventoryRefusal('Q&A cutover requires a complete current host/session-lock/head-writer inventory or controlled cold-start proof', authority);
  const departed = (pid: unknown, start: unknown): void => {
    if (typeof pid !== 'number' || !Number.isSafeInteger(pid) || pid <= 0 ||
        start != null && (typeof start !== 'number' || !Number.isSafeInteger(start) || start < 0) ||
        !processDeparted(observe(pid), start as number | undefined)) fail('Q&A cutover requires positive exit proof for every legacy host and CLI');
  };
  for (const writer of inventory.writers) {
    if (!['host', 'cli', 'session-lock', 'head-writer'].includes(writer.kind) || !id(writer.reference)) fail('invalid physical writer inventory');
    departed(writer.pid, writer.startedAt);
  }
  for (const row of db.prepare('SELECT pid,pid_started_at FROM presence').all()) departed(row['pid'], row['pid_started_at']);
  for (const row of db.prepare('SELECT * FROM session_leases').all()) {
    departed(row['pid'], row['pid_started_at']);
    if (row['cli_pid'] != null) departed(row['cli_pid'], row['cli_started_at']);
    else fail('legacy lease has no complete CLI lifetime proof; references cannot prove no child');
  }
  if (!authority.holds(inventory)) inventoryRefusal('Q&A cutover inventory ownership changed', authority);
}

export interface QaPreparedCutover {
  readonly backupPath: string; readonly generation: string;
  apply(): void;
  finish(): void;
  release(): void;
}
/** Acquire OS ownership before SQLite transactions; backup/fsync never run inside BEGIN. */
export function prepareQaQueueCutover(db: SqliteDatabase, path: string, options: QaQueueCutover,
  observe: (pid: number) => ProcessObservation = observeProcess): QaPreparedCutover {
  if (!options.authority) return fail('Q&A cutover inventory unavailable; ordinary schema3 chat remains available');
  if (!isNativeQaCutoverAuthority(options.authority)) return fail('Q&A cutover requires verified native census authority, not caller proof labels');
  verifyQaCensusDomain(db.prepare("SELECT value FROM meta WHERE key='qa_native_domain'").get()?.['value']);
  if (realpathSync(path) !== resolve(path)) return fail('Q&A cutover requires an unambiguous canonical queue path');
  const release = acquireSessionFileLock(joinCutoverRoot(path), resolve(path), 'schema4', 0);
  if (!release) return fail('another Q&A queue cutover owns this repository');
  try {
    const cliGroups = db.prepare('SELECT cli_pid FROM session_leases WHERE cli_pid IS NOT NULL').all().map(row => Number(row['cli_pid']));
    const recordedPids = db.prepare('SELECT pid FROM presence UNION SELECT pid FROM session_leases').all().map(row => Number(row['pid']));
    const inventory = structuredClone(options.authority.capture(resolve(path), cliGroups, recordedPids));
    verifyInventory(db, path, inventory, options.authority, observe);
    const version = db.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value'];
    if (version !== '3') return fail('Q&A cutover requires the current schema3 queue');
    const dataVersion = db.prepare('PRAGMA data_version').get()?.['data_version'];
    const backupPath = `${path}.pre-v4-${randomUUID()}.sqlite`;
    db.prepare('VACUUM INTO ?').run(backupPath);
    syncAncestry(backupPath);
    const backupHash = createHash('sha256').update(readFileSync(backupPath)).digest('hex');
    const generation = randomUUID();
    return { backupPath, generation, release() { options.authority!.release?.(); release(); },
      apply() {
        if (db.prepare('PRAGMA data_version').get()?.['data_version'] !== dataVersion) fail('queue changed during Q&A backup; retry with fresh inventory');
        verifyInventory(db, path, inventory, options.authority!, observe);
        for (const sql of schema) db.exec(sql);
        for (const [key, value] of Object.entries({ schema_version: '4', qa_min_writer: '4', qa_generation: generation,
          qa_backup_path: backupPath, qa_backup_sha256: backupHash, qa_inventory_generation: inventory.generation, qa_native_domain: nativeQaDomain() }))
          db.prepare('INSERT OR REPLACE INTO meta(key,value) VALUES (?,?)').run(key, value);
        installQaStorageFences(db);
        installQaQueueFences(db);
        if (!options.authority!.holds(inventory)) inventoryRefusal('Q&A cutover ownership changed before commit', options.authority!);
      },
      finish() { syncAncestry(path); verifyQaQueueV4(db, path); },
    };
  } catch (error) { options.authority.release?.(); release(); throw error; } // Owned backup remains evidence on every failure.
}
const joinCutoverRoot = (path: string): string => resolve(dirname(path), '.qa-cutover-locks');
export function installQaQueueFences(db: SqliteDatabase): void {
  for (const table of tables) for (const operation of ['INSERT', 'UPDATE', 'DELETE'])
    db.exec(fence(table, operation));
}
const fence = (table: string, operation: string): string => `CREATE TRIGGER queue_v4_${table}_${operation.toLowerCase()} BEFORE ${operation.toUpperCase()} ON ${table}
  BEGIN SELECT insrc_queue_v4_writer(); END`;
const normalizedSql = (sql: string): string => sql.trim().replace(/\s+/g, ' ');
/** Reopen verifies persisted capability and all fences; it never silently repairs/downgrades. */
export function verifyQaQueueV4(db: SqliteDatabase, path: string): void {
  readQaStorageCoverage(db, path);
  verifyQaCensusDomain(db.prepare("SELECT value FROM meta WHERE key='qa_native_domain'").get()?.['value']);
  if (db.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value'] !== '4' ||
      db.prepare("SELECT value FROM meta WHERE key='qa_min_writer'").get()?.['value'] !== '4' ||
      !id(db.prepare("SELECT value FROM meta WHERE key='qa_generation'").get()?.['value'])) fail('incomplete schema4 capability metadata');
  for (const table of tables) {
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table)) fail('incomplete schema4 tables');
    for (const operation of ['insert', 'update', 'delete']) {
      const row = db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=? AND tbl_name=?").get(`queue_v4_${table}_${operation}`, table);
      if (typeof row?.['sql'] !== 'string' || normalizedSql(row['sql']) !== normalizedSql(fence(table, operation))) fail('incomplete schema4 writer fencing');
    }
  }
  for (const sql of schema) {
    const name = /^CREATE TABLE ([a-z_]+)/.exec(sql)?.[1];
    if (!name) continue;
    const actual = db.prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND name=?").get(name)?.['sql'];
    if (typeof actual !== 'string' || normalizedSql(actual) !== normalizedSql(sql)) fail('incomplete schema4 table constraints');
  }
  if (db.prepare('PRAGMA synchronous').get()?.['synchronous'] !== 2 ||
      String(db.prepare('PRAGMA journal_mode').get()?.['journal_mode']).toLowerCase() !== 'wal') fail('schema4 requires WAL/FULL durability');
}

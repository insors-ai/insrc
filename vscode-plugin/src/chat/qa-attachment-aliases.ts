/** Generation-owned exact historical references. No browser-supplied paths or
 * mutable transcript rewriting; unsupported alternatives stay in retained custody. */
import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { basename, isAbsolute, join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { MAX_ATTACHMENT_BYTES } from './attachment-store.js';
import type { AttachmentRef } from './attachment-store.js';
import { QA_ATTACHMENT_ALIAS_DIRECTORY } from './qa-attachment-alias-paths.js';
import { readQaStagedGeneration } from './qa-generation-stage.js';
import type { QaStagedGeneration } from './qa-generation-stage.js';
import { readQaCreatedGeneration } from './qa-generation-ownership.js';
import { createQaStorageRegistration, registerQaStorageFunction } from './qa-storage-inventory.js';
import type { SqliteDatabase } from './chat-queue-store.js';
import { QaNativeFiles } from './qa-migration-files.js';
import { QA_MIGRATION_LIMITS } from './qa-migration-metadata.js';

const hash = (v: string | Uint8Array) => createHash('sha256').update(v).digest('hex');
const absent = (e: unknown) => (e as NodeJS.ErrnoException).code === 'ENOENT';
const fail = (): never => { throw Error('Historical attachment custody is unavailable or conflicting; retain recovery data'); };
export interface QaAttachmentAliases { readonly kind: 'native-generation-attachment-aliases'; readonly count: number; readonly sha256: string }
const catalogs = new WeakMap<QaAttachmentAliases, QaStagedGeneration>();
function reference(value: unknown): { ref: AttachmentRef; text: string; key: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return fail();
  if (Reflect.ownKeys(value).sort().join(',') !== 'id,kind,name,path,size') return fail();
  const own = Object.getOwnPropertyDescriptors(value);
  if (Object.values(own).some(d => !('value' in d))) return fail();
  const r = value as AttachmentRef;
  if (typeof r.id !== 'string' || !r.id || r.id.length > 1024 || basename(r.id) !== r.id || ['.','..'].includes(r.id) || typeof r.name !== 'string' || r.name.length > 4096 || !['file','image'].includes(r.kind) || typeof r.kind !== 'string' || !Number.isSafeInteger(r.size) || r.size < 0 || r.size > MAX_ATTACHMENT_BYTES || typeof r.path !== 'string' || r.path.length > 4096 || !isAbsolute(r.path) || resolve(r.path) !== r.path || r.path.includes('\\') || /[\u0000-\u001f]/.test(r.path) || basename(r.path) !== r.id) return fail();
  const ref: AttachmentRef = { id: r.id, name: r.name, kind: r.kind, size: r.size, path: r.path }, text = JSON.stringify(ref);
  return { ref, text, key: hash(text) };
}
const catalogHash = (db: DatabaseSync) => hash(JSON.stringify(db.prepare('SELECT * FROM qa_attachment_aliases ORDER BY ref_hash').all()));
async function database(stage: QaStagedGeneration, write: boolean): Promise<DatabaseSync> {
  readQaStagedGeneration(stage); const native = readQaCreatedGeneration(stage.generation), { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(native.paths.queuePath, { readOnly: !write });
  try {
    if (hash(JSON.stringify(db.prepare('SELECT * FROM qa_import_items ORDER BY key').all())) !== stage.ledgerHash) return fail();
    if (write) {
      if (db.prepare("SELECT value FROM meta WHERE key='qa_migration_stage'").get()?.['value'] !== 'staging') return fail();
      const r = createQaStorageRegistration({ insrcHome: native.identity.insrcHome, workspaceRoot: native.identity.workspaceRoot, globalStorageRoot: native.identity.globalStorageRoot, generation: stage.generation });
      db.function('insrc_queue_v3_writer', () => 1); db.function('insrc_queue_v4_writer', () => 1);
      registerQaStorageFunction(db as unknown as SqliteDatabase, native.paths.queuePath, r);
      db.function('insrc_generation_staging_writer', () => { readQaCreatedGeneration(stage.generation); return 1; });
      db.exec('PRAGMA synchronous=FULL');
    }
    return db;
  } catch (e) { db.close(); throw e; }
}

/** Only native staging calls this. A durable catalog is published after every
 * reference resolves and every destination blob has been hash-verified/fsynced. */
export async function prepareQaAttachmentAliases(stage: QaStagedGeneration,
  options: { readonly fileCheckpoint?: import('./qa-migration-files.js').QaMigrationIoCheckpoint | undefined } = {}): Promise<QaAttachmentAliases> {
  const db = await database(stage, true), fs = new QaNativeFiles(undefined, options.fileCheckpoint), { paths } = readQaCreatedGeneration(stage.generation);
  try {
    const raw = fs.read(join(paths.chatHome, 'migration', 'source-snapshot.json'), QA_MIGRATION_LIMITS.metadataBytes);
    const receipt = JSON.parse(String(db.prepare("SELECT value FROM meta WHERE key='qa_migration_staged_receipt'").get()?.['value'])) as Record<string, unknown>;
    if (hash(raw) !== receipt['sourceSnapshotHash'] || receipt['migrationId'] !== stage.migrationId) return fail();
    const provenance = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)) as { roots: Array<{ id: string; path: string; kind: string }> };
    const items = db.prepare('SELECT key,source,sha256,bytes FROM qa_import_items ORDER BY key').all();
    const assets = new Map<string, { key: string; sha256: string; bytes: number }>();
    for (const item of items) {
      const source = String(item['source']), [id, ...parts] = source.split('/'), root = provenance.roots.find(r => r.id === id);
      if (root?.kind !== 'chat-attachments') continue;
      const path = join(root.path, ...parts.map(decodeURIComponent)), value = { key: String(item['key']), sha256: String(item['sha256']), bytes: Number(item['bytes']) };
      const prior = assets.get(path); if (prior && (prior.sha256 !== value.sha256 || prior.bytes !== value.bytes)) return fail(); assets.set(path, value);
    }
    db.exec(`CREATE TABLE IF NOT EXISTS qa_attachment_aliases(ref_hash TEXT PRIMARY KEY,ref_json TEXT NOT NULL,content_hash TEXT NOT NULL,bytes INTEGER NOT NULL,source_key TEXT NOT NULL);
      CREATE TRIGGER IF NOT EXISTS qa_alias_insert BEFORE INSERT ON qa_attachment_aliases BEGIN SELECT insrc_generation_staging_writer(); END;
      CREATE TRIGGER IF NOT EXISTS qa_alias_update BEFORE UPDATE ON qa_attachment_aliases BEGIN SELECT RAISE(ABORT,'immutable attachment alias'); END;
      CREATE TRIGGER IF NOT EXISTS qa_alias_delete BEFORE DELETE ON qa_attachment_aliases BEGIN SELECT RAISE(ABORT,'immutable attachment alias'); END;
      CREATE TRIGGER IF NOT EXISTS qa_alias_replace BEFORE INSERT ON qa_attachment_aliases WHEN EXISTS(SELECT 1 FROM qa_attachment_aliases WHERE ref_hash=NEW.ref_hash) BEGIN SELECT RAISE(ABORT,'immutable attachment alias'); END;`);
    let references = 0;
    const add = (value: unknown) => {
      if (++references > 65536) return fail();
      const { ref, text, key } = reference(value), asset = assets.get(ref.path);
      if (!asset || asset.bytes !== ref.size) return fail();
      const from = join(paths.chatHome, 'migration', 'retained', asset.key), dir = join(paths.attachmentRoot, QA_ATTACHMENT_ALIAS_DIRECTORY, key), blob = join(dir, asset.sha256);
      fs.directory(dir, true);
      let exists = false; try { lstatSync(fs.path(blob)); exists = true; } catch (e) { if (!absent(e)) throw e; }
      if (!exists) { const copied = fs.copyExclusive(from, blob); if (copied.hash !== asset.sha256 || copied.bytes !== asset.bytes) return fail(); }
      // Reuse requires complete independent custody too; do not accept a stale,
      // partial, hardlinked or symbolic file merely because its name matches.
      fs.verifiedRange(blob, asset.sha256, asset.bytes, 0, 1);
      const old = db.prepare('SELECT * FROM qa_attachment_aliases WHERE ref_hash=?').get(key);
      if (old) { if (old['ref_json'] !== text || old['content_hash'] !== asset.sha256 || old['bytes'] !== ref.size || old['source_key'] !== asset.key) return fail(); }
      else db.prepare('INSERT INTO qa_attachment_aliases VALUES(?,?,?,?,?)').run(key, text, asset.sha256, ref.size, asset.key);
    };
    const collect = (value: unknown, depth = 0): void => {
      if (depth > 64) return fail();
      if (!value || typeof value !== 'object') return;
      if (Array.isArray(value)) { for (const v of value) collect(v, depth + 1); return; }
      const r = value as Record<string, unknown>;
      if (Object.hasOwn(r, 'attachments')) { if (!Array.isArray(r['attachments'])) return fail(); for (const ref of r['attachments']) add(ref); }
      for (const v of Object.values(r)) collect(v, depth + 1);
    };
    for (const item of items) {
      const source = String(item['source']), root = provenance.roots.find(r => r.id === source.split('/')[0]);
      if (!root || root.kind === 'chat-attachments' || (!/\.json(?:\.|$)/.test(source) && !/\.ndjson(?:\.|$)/.test(source))) continue;
      const file = join(paths.chatHome, 'migration', 'retained', String(item['key'])), check = fs.hash(file);
      if (check.hash !== item['sha256'] || check.bytes !== item['bytes']) return fail();
      // Torn/unknown records stay in retained recovery; only recognized valid
      // managed references can create an alias. No original is normalized.
      if (/\.ndjson(?:\.|$)/.test(source)) {
        try { for (const line of fs.lines(file)) { let v: unknown; try { v = JSON.parse(line); } catch { continue; } collect(v); } }
        catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ERR_ENCODING_INVALID_ENCODED_DATA') throw e; }
      } else if (check.bytes <= 16 * 1024 * 1024) {
        let value: unknown; try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(fs.read(file, 16 * 1024 * 1024))); } catch { continue; } collect(value);
      }
      const after = fs.hash(file); if (after.hash !== check.hash || after.bytes !== check.bytes) return fail();
    }
    const { DatabaseSync } = await import('node:sqlite');
    for (const item of items.filter(i => String(i['source']).endsWith('/snapshot.sqlite'))) {
      // Foreign/read-only queues are preserved too, including references found
      // only in queue rows rather than a current head or transcript.
      const file = join(paths.chatHome, 'migration', 'retained', String(item['key'])), before = fs.hash(file);
      if (before.hash !== item['sha256'] || before.bytes !== item['bytes']) return fail();
      const source = new DatabaseSync(fs.path(file), { readOnly: true });
      try { for (const row of source.prepare('SELECT attachments_json FROM messages ORDER BY seq').iterate()) { if (typeof row['attachments_json'] !== 'string') return fail(); collect({ attachments: JSON.parse(row['attachments_json']) }); } }
      finally { source.close(); }
      const after = fs.hash(file); if (after.hash !== before.hash || after.bytes !== before.bytes) return fail();
    }
    const count = Number(db.prepare('SELECT COUNT(*) AS n FROM qa_attachment_aliases').get()?.['n']), sha256 = catalogHash(db);
    const text = JSON.stringify({ version: 1, migrationId: stage.migrationId, ledgerHash: stage.ledgerHash, count, sha256 });
    const old = db.prepare("SELECT value FROM meta WHERE key='qa_migration_attachment_receipt'").get()?.['value'];
    if (old !== undefined && old !== text) return fail();
    if (old === undefined) db.prepare("INSERT INTO meta(key,value) VALUES('qa_migration_attachment_receipt',?)").run(text);
    db.exec('PRAGMA wal_checkpoint(FULL)');
    const token: QaAttachmentAliases = Object.freeze({ kind: 'native-generation-attachment-aliases', count, sha256 }); catalogs.set(token, stage); return token;
  } finally { db.close(); fs.close(); }
}

/** A native caller supplies the persisted ref it already owns, never a browser
 * path. The exact ref and recorded content hash must both match the catalog. */
export async function readQaHistoricalAttachment(catalog: QaAttachmentAliases, value: AttachmentRef, options: { offset?: number; length?: number; contentHash?: string } = {}): Promise<Buffer> {
  const stage = catalogs.get(catalog); if (!stage) return fail();
  const { ref, text, key } = reference(value), offset = options.offset ?? 0, length = options.length ?? 256 * 1024;
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > 256 * 1024) return fail();
  const db = await database(stage, false), fs = new QaNativeFiles();
  try {
    if (catalogHash(db) !== catalog.sha256) return fail();
    const receipt = JSON.stringify({ version: 1, migrationId: stage.migrationId, ledgerHash: stage.ledgerHash, count: catalog.count, sha256: catalog.sha256 });
    if (db.prepare("SELECT value FROM meta WHERE key='qa_migration_attachment_receipt'").get()?.['value'] !== receipt) return fail();
    const row = db.prepare('SELECT * FROM qa_attachment_aliases WHERE ref_hash=?').get(key);
    if (!row || row['ref_json'] !== text || row['bytes'] !== ref.size || typeof row['content_hash'] !== 'string' || !/^[a-f0-9]{64}$/.test(row['content_hash']) || options.contentHash !== undefined && options.contentHash !== row['content_hash']) return fail();
    const { paths } = readQaCreatedGeneration(stage.generation), blob = join(paths.attachmentRoot, QA_ATTACHMENT_ALIAS_DIRECTORY, key, row['content_hash']);
    return fs.verifiedRange(blob, row['content_hash'], ref.size, offset, length);
  } finally { db.close(); fs.close(); }
}

/** Native publication rechecks every independent blob and the closed receipt.
 * A serialized alias catalog is never a publication capability. */
export async function verifyQaAttachmentAliases(stage: QaStagedGeneration, catalog: QaAttachmentAliases): Promise<void> {
  if (catalogs.get(catalog) !== stage) return fail();
  const db=await database(stage,false), files=new QaNativeFiles();
  try {
    const receipt=JSON.stringify({version:1,migrationId:stage.migrationId,ledgerHash:stage.ledgerHash,count:catalog.count,sha256:catalog.sha256});
    if(catalogHash(db)!==catalog.sha256 || db.prepare("SELECT value FROM meta WHERE key='qa_migration_attachment_receipt'").get()?.['value']!==receipt) return fail();
    const {paths}=readQaCreatedGeneration(stage.generation), rows=db.prepare('SELECT * FROM qa_attachment_aliases ORDER BY ref_hash').all();
    if(rows.length!==catalog.count) return fail();
    for(const row of rows){
      const {ref,key,text}=reference(JSON.parse(String(row['ref_json'])));
      if(key!==row['ref_hash'] || text!==row['ref_json'] || ref.size!==row['bytes'] || typeof row['content_hash']!=='string' || !/^[a-f0-9]{64}$/.test(row['content_hash']))return fail();
      const blob=join(paths.attachmentRoot,QA_ATTACHMENT_ALIAS_DIRECTORY,key,row['content_hash']);
      files.verifiedRange(blob,row['content_hash'],ref.size,0,0); files.sync(blob);
    }
  } finally {db.close();files.close();}
}

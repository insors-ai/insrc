/** Offline preservation, never source repair or publication. Only native scopes
 * enter here; the later maintenance entrypoint must additionally own quiescence.
 * Failed/partial archives are retained. No provider or session-store is opened. */
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, constants, fchmodSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, opendirSync, readSync, writeSync } from 'node:fs';
import type { BigIntStats } from 'node:fs';
import { dirname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { assertQaGenerationPath, qaGenerationId, readQaGenerationScope } from './qa-generation-paths.js';
import type { QaGenerationScope } from './qa-generation-paths.js';
import { queuePathOf } from './chat-queue-identity.js';
import { projectChatSessionsRoot } from './project-local-store.js';
import { sessionFileName } from './session-output.js';
import { QA_MIGRATION_LIMITS } from './qa-migration-metadata.js';
import type { QaManifestChunk, QaMigrationItem, QaMigrationManifest } from './qa-migration-metadata.js';

const digest = (s: string | Uint8Array) => createHash('sha256').update(s).digest('hex');
const MAX_FILES = 65536, MAX_DEPTH = 64, MAX_JSON = 16 * 1024 * 1024;
const missing = (e: unknown) => (e as NodeJS.ErrnoException).code === 'ENOENT';
const same = (a: BigIntStats, b: BigIntStats) => a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
export class QaLegacySnapshotRefused extends Error {
  constructor(readonly reason: string, readonly archive: string) { super(`Legacy chat snapshot refused: ${reason}; retained archive: ${archive}`); }
}
interface Root { readonly id: string; readonly path: string; readonly kind: string; readonly repoKeys: Set<string>; readonly disposition: 'held' | 'read-only' }
interface FileEntry { readonly original: string; readonly stored: string; readonly root: Root; readonly relative: string; readonly stat: BigIntStats; readonly sha256: string; readonly bytes: number }
export interface QaLegacyQueueSnapshot {
  readonly repoKey: string; readonly source: string; readonly snapshot: string; readonly schemaVersion: number;
  readonly dataVersion: number; readonly logicalHash: string; readonly rowCounts: Readonly<Record<string, number>>;
  readonly disposition: 'held' | 'read-only';
}
export interface QaLegacySnapshot {
  readonly kind: 'retained-legacy-snapshot'; readonly archive: string; readonly migrationId: string;
  readonly manifest: QaMigrationManifest; readonly queues: readonly QaLegacyQueueSnapshot[];
  readonly readOnlyRoots: readonly string[]; readonly ambiguousSessions: readonly string[];
  readonly unresolvedSources: readonly string[];
  readonly roots: readonly { readonly id: string; readonly path: string; readonly kind: string; readonly repoKeys: readonly string[]; readonly disposition: 'held' | 'read-only' }[];
}
const snapshots = new WeakSet<QaLegacySnapshot>();

/** Descriptor-pinned ancestor traversal follows the existing native enrollment
 * and source-installation pattern, without coupling to those lifecycle stores. */
class Files {
  private readonly dirs = new Map<string, { fd: number; stat: BigIntStats }>();
  directory(path: string, create = false): number {
    assertQaGenerationPath(path);
    if (!this.dirs.has(path)) {
      if (path === '/') {
        const fd = openSync('/', constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
        this.dirs.set(path, { fd, stat: fstatSync(fd, { bigint: true }) });
      } else {
        const parent = dirname(path), fd = this.directory(parent, create), name = path.slice(parent === '/' ? 1 : parent.length + 1);
        const pinned = `/proc/self/fd/${fd}/${name}`;
        if (create) {
          try { mkdirSync(pinned, { mode: 0o700 }); fsyncSync(fd); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
        }
        const child = openSync(pinned, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        this.dirs.set(path, { fd: child, stat: fstatSync(child, { bigint: true }) });
      }
    }
    this.check(); return this.dirs.get(path)!.fd;
  }
  check(): void {
    for (const [path, pin] of this.dirs) {
      const now = fstatSync(pin.fd, { bigint: true }), named = lstatSync(path, { bigint: true });
      if (!now.isDirectory() || !named.isDirectory() || now.dev !== pin.stat.dev || now.ino !== pin.stat.ino || named.dev !== now.dev || named.ino !== now.ino) throw Error('directory-changed');
    }
  }
  path(path: string): string {
    const parent = dirname(path), fd = this.directory(parent), name = path.slice(parent.length + 1);
    if (!name || name === '.' || name === '..' || name.includes('/')) throw Error('invalid-name');
    return `/proc/self/fd/${fd}/${name}`;
  }
  names(path: string): string[] {
    const fd = this.directory(path), stream = opendirSync(`/proc/self/fd/${fd}`), names: string[] = [];
    try { let entry; while ((entry = stream.readSync())) { if (names.length >= MAX_FILES) throw Error('capacity'); names.push(entry.name); } }
    finally { stream.closeSync(); }
    this.check(); return names.sort();
  }
  read(path: string, limit: number): Buffer {
    const fd = openSync(this.path(path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const before = fstatSync(fd, { bigint: true });
      if (!before.isFile() || before.size > BigInt(limit)) throw Error('unbounded-file');
      const bytes = Buffer.alloc(Number(before.size)); let at = 0;
      while (at < bytes.length) { const n = readSync(fd, bytes, at, bytes.length - at, at); if (!n) throw Error('truncated-file'); at += n; }
      if (!same(before, fstatSync(fd, { bigint: true }))) throw Error('file-changed');
      this.check(); return bytes;
    } finally { closeSync(fd); }
  }
  hash(path: string): { hash: string; bytes: number } {
    const fd = openSync(this.path(path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const before = fstatSync(fd, { bigint: true }); if (!before.isFile()) throw Error('file-type');
      const h = createHash('sha256'), buffer = Buffer.alloc(256 * 1024); let bytes = 0;
      for (;;) { const n = readSync(fd, buffer, 0, buffer.length, bytes); if (!n) break; h.update(buffer.subarray(0, n)); bytes += n; }
      if (!same(before, fstatSync(fd, { bigint: true })) || BigInt(bytes) !== before.size) throw Error('file-changed');
      return { hash: h.digest('hex'), bytes };
    } finally { closeSync(fd); }
  }
  *lines(path: string): Generator<string> {
    const fd = openSync(this.path(path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const before = fstatSync(fd, { bigint: true }); if (!before.isFile()) throw Error('file-type');
      const buffer = Buffer.alloc(256 * 1024); let offset = 0, pending = Buffer.alloc(0);
      for (;;) {
        const n = readSync(fd, buffer, 0, buffer.length, offset); if (!n) break; offset += n;
        const all = Buffer.concat([pending, buffer.subarray(0, n)]); let start = 0;
        for (;;) { const end = all.indexOf(10, start); if (end < 0) break; if (end - start > MAX_JSON) throw Error('reference-line-capacity'); yield new TextDecoder('utf-8', { fatal: true }).decode(all.subarray(start, end)); start = end + 1; }
        pending = Buffer.from(all.subarray(start)); if (pending.length > MAX_JSON) throw Error('reference-line-capacity');
      }
      if (pending.length) yield new TextDecoder('utf-8', { fatal: true }).decode(pending);
      if (!same(before, fstatSync(fd, { bigint: true }))) throw Error('file-changed');
    } finally { closeSync(fd); }
  }
  write(path: string, bytes: Uint8Array): void {
    const fd = openSync(this.path(path), constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW | constants.O_WRONLY, 0o600);
    try { let at = 0; while (at < bytes.length) at += writeSync(fd, bytes, at, bytes.length - at); fsyncSync(fd); }
    finally { closeSync(fd); }
    fsyncSync(this.directory(dirname(path))); this.check();
  }
  close(): void { for (const { fd } of [...this.dirs.values()].reverse()) closeSync(fd); this.dirs.clear(); }
}
const quote = (name: string) => '"' + name.replaceAll('"', '""') + '"';
function logical(db: DatabaseSync): { hash: string; counts: Record<string, number> } {
  const schema = db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY type,name COLLATE BINARY").all();
  if (schema.length > 256) throw Error('queue-schema-capacity');
  const hash = createHash('sha256'), counts: Record<string, number> = Object.create(null);
  hash.update(JSON.stringify(schema));
  const encode = (v: unknown): unknown => typeof v === 'bigint' ? ['integer', String(v)] : v instanceof Uint8Array ? ['blob', Buffer.from(v).toString('base64')] : typeof v === 'number' ? ['real', String(v)] : v === null ? ['null'] : ['text', v];
  for (const s of schema) {
    if (s['type'] !== 'table' || typeof s['name'] !== 'string') continue;
    const table = s['name'], columns = db.prepare(`PRAGMA table_info(${quote(table)})`).all();
    if (!columns.length || columns.length > 256) throw Error('queue-column-capacity');
    const names = columns.map(c => { if (typeof c['name'] !== 'string') throw Error('queue-column'); return c['name']; });
    const tooLarge = names.map(n => `length(CAST(${quote(n)} AS BLOB))>${MAX_JSON}`).join(' OR ');
    if (db.prepare(`SELECT 1 FROM ${quote(table)} WHERE ${tooLarge} LIMIT 1`).get()) throw Error('queue-value-capacity');
    const rows = db.prepare(`SELECT * FROM ${quote(table)} ORDER BY ${names.map(n => quote(n) + ' COLLATE BINARY').join(',')}`); rows.setReadBigInts(true);
    counts[table] = 0;
    for (const row of rows.iterate()) { hash.update('\n' + JSON.stringify(names.map(n => encode(row[n])))); counts[table]++; }
  }
  return { hash: hash.digest('hex'), counts };
}

/** A retained snapshot is never a publication grant. Ambiguous logical owners
 * must stay read-only or receive an explicit native ownership resolution. */
export function assertQaLegacySnapshotUnambiguous(snapshot: QaLegacySnapshot): void {
  if (!snapshots.has(snapshot) || snapshot.ambiguousSessions.length) throw new QaLegacySnapshotRefused('ambiguous-owner', snapshot.archive);
  if (snapshot.unresolvedSources.length) throw new QaLegacySnapshotRefused('unverified-reference-closure', snapshot.archive);
}

export async function captureQaLegacySnapshot(scope: QaGenerationScope, migrationId: string, options: {
  readonly sourceScopes?: readonly QaGenerationScope[] | undefined;
  /** Observational/fault seam. Source drift is rechecked after every callback. */
  readonly checkpoint?: ((event: 'copied-file' | 'before-final-verification') => void) | undefined;
} = {}): Promise<QaLegacySnapshot> {
  const primary = readQaGenerationScope(scope);
  if (process.platform !== 'linux' || !process.getuid || !qaGenerationId(migrationId)) throw new QaLegacySnapshotRefused('native-scope', '');
  const sources = options.sourceScopes ?? [scope];
  if (!sources.length || sources.length > QA_MIGRATION_LIMITS.sources) throw new QaLegacySnapshotRefused('source-capacity', '');
  const identities = sources.map(s => readQaGenerationScope(s));
  if (!identities.some(n => n.insrcHome === primary.insrcHome && n.workspaceRoot === primary.workspaceRoot && n.globalStorageRoot === primary.globalStorageRoot)) throw new QaLegacySnapshotRefused('primary-source-missing', '');
  const archive = join(primary.insrcHome, 'chat-migrations', primary.repoKey, migrationId, 'snapshots', randomUUID());
  const fs = new Files(), files: FileEntry[] = [], roots = new Map<string, Root>(), queues: QaLegacyQueueSnapshot[] = [];
  const sessions = new Map<string, Set<string>>(), queueSessions: Array<{ id: string; roots: Set<string> }> = [], refs: Array<{ path: string; size: number }> = [], dirNames = new Map<string, string[]>(), absent = new Set<string>(), unresolved = new Set<string>();
  const outputRefs: Array<{ source: string; roots: string[]; session: string; generation: number; offset: number; turn: string }> = [];
  const addRoot = (path: string, kind: string, repo: string, disposition: Root['disposition']) => {
    const prior = roots.get(path);
    if (prior) { prior.repoKeys.add(repo); if (disposition === 'read-only') roots.set(path, { ...prior, disposition }); return; }
    roots.set(path, { id: digest(path), path, kind, repoKeys: new Set([repo]), disposition });
  };
  for (const n of identities) {
    const disposition = n.repoKey === primary.repoKey && n.workspaceRoot === primary.workspaceRoot && n.globalStorageRoot === primary.globalStorageRoot ? 'held' : 'read-only';
    addRoot(projectChatSessionsRoot(n.workspaceRoot), 'workspace', n.repoKey, disposition);
    addRoot(join(n.globalStorageRoot, 'chat-sessions', n.workspaceKey), 'profile', n.repoKey, disposition);
    for (const kind of ['chat-sessions','chat-attachments','chat-output','chat-locks','chat-file-locks']) addRoot(join(n.insrcHome, kind), kind, n.repoKey, 'read-only');
    addRoot(join(n.insrcHome, 'chat-known-ids.txt'), 'chat-known-ids', n.repoKey, 'read-only');
  }
  const collectRefs = (value: unknown, depth = 0): void => {
    if (depth > 64) throw Error('reference-depth');
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { for (const v of value) collectRefs(v, depth + 1); return; }
    const r = value as Record<string, unknown>;
    if (Object.hasOwn(r, 'attachments')) {
      if (!Array.isArray(r['attachments'])) throw Error('attachment-reference');
      for (const a of r['attachments']) {
        if (!a || typeof a !== 'object' || typeof a['path'] !== 'string' || !Number.isSafeInteger(a['size']) || a['size'] < 0 || typeof a['id'] !== 'string') throw Error('attachment-reference');
        refs.push({ path: a['path'], size: a['size'] });
        if (refs.length > MAX_FILES) throw Error('reference-capacity');
      }
    }
    for (const v of Object.values(r)) collectRefs(v, depth + 1);
  };
  const inspect = (entry: FileEntry) => {
    if (entry.root.kind === 'chat-attachments') return;
    const sessionRoot = ['workspace', 'profile', 'chat-sessions'].includes(entry.root.kind);
    const isRows = /\.ndjson(?:\.|$)/.test(entry.relative), isJson = /\.json(?:\.|$)/.test(entry.relative);
    if (!isJson && !isRows) {
      if (sessionRoot && entry.relative !== '.promoted.txt') unresolved.add(entry.original);
      return;
    }
    // Invalid/torn/orphan records are preserved byte-for-byte as read-only
    // evidence. Their parser never repairs a head, segment or checkpoint.
    let lines: Iterable<string>;
    if (isRows) lines = fs.lines(entry.stored);
    else { if (entry.bytes > MAX_JSON) { unresolved.add(entry.original); return; } lines = [new TextDecoder('utf-8', { fatal: true }).decode(fs.read(entry.stored, MAX_JSON))]; }
    for (const line of lines) {
      if (!line) continue;
      let value: unknown; try { value = JSON.parse(line); } catch { unresolved.add(entry.original); continue; }
      collectRefs(value);
      if (sessionRoot && isJson && value && typeof value === 'object' && typeof (value as Record<string, unknown>)['id'] === 'string') {
        const head = value as Record<string, unknown>;
        const homes = [...new Set(identities.filter(n => [projectChatSessionsRoot(n.workspaceRoot), join(n.globalStorageRoot, 'chat-sessions', n.workspaceKey), join(n.insrcHome, 'chat-sessions')].includes(entry.root.path)).map(n => join(n.insrcHome, 'chat-output')))];
        const cursor = (v: unknown) => {
          if (!v || typeof v !== 'object') { unresolved.add(entry.original); return; }
          const c = v as Record<string, unknown>;
          if (!Number.isSafeInteger(c['generation']) || Number(c['generation']) < 0 || !Number.isSafeInteger(c['offset']) || Number(c['offset']) < 0 || typeof c['turnId'] !== 'string' || !c['turnId']) { unresolved.add(entry.original); return; }
          outputRefs.push({ source: entry.original, roots: homes, session: head['id'] as string, generation: Number(c['generation']), offset: Number(c['offset']), turn: c['turnId'] });
          if (outputRefs.length > MAX_FILES) throw Error('output-reference-capacity');
        };
        if (Object.hasOwn(head, 'liveTurn')) cursor(head['liveTurn'] && typeof head['liveTurn'] === 'object' ? (head['liveTurn'] as Record<string, unknown>)['cursor'] : undefined);
        if (Object.hasOwn(head, 'observerCheckpoint')) cursor(head['observerCheckpoint']);
      }
      if (sessionRoot && entry.relative.endsWith('.json') && value && typeof value === 'object' && typeof (value as Record<string, unknown>)['id'] === 'string' && typeof (value as Record<string, unknown>)['provider'] === 'string') {
        const id = (value as { id: string }).id;
        const head = value as Record<string, unknown>;
        if (entry.relative.endsWith('.head.json') && typeof head['rows'] === 'number' && head['rows'] > 0 && !files.some(f => f.original === entry.original.replace(/\.head\.json$/, '.rows.ndjson'))) throw Error('missing-row-reference');
        const set = sessions.get(id) ?? new Set<string>(); set.add(entry.original); sessions.set(id, set);
      }
    }
  };
  const copy = (original: string, stored: string, root: Root, relative: string) => {
    if (files.length >= MAX_FILES) throw Error('file-capacity');
    const source = openSync(fs.path(original), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    let dest: number | undefined;
    try {
      const before = fstatSync(source, { bigint: true });
      if (!before.isFile() || before.uid !== BigInt(process.getuid!()) || before.nlink !== 1n || before.size > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('source-owner-or-type');
      if (stored !== original) dest = openSync(fs.path(stored), constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW | constants.O_WRONLY, 0o600);
      const h = createHash('sha256'), bytes = Buffer.alloc(256 * 1024); let offset = 0;
      for (;;) {
        const count = readSync(source, bytes, 0, bytes.length, offset); if (!count) break;
        h.update(bytes.subarray(0, count)); let at = 0; if (dest !== undefined) while (at < count) at += writeSync(dest, bytes, at, count - at); offset += count;
      }
      const after = fstatSync(source, { bigint: true }), named = lstatSync(fs.path(original), { bigint: true });
      if (!same(before, after) || !same(after, named) || BigInt(offset) !== before.size) throw Error('source-drift');
      if (dest !== undefined) fsyncSync(dest); fsyncSync(fs.directory(dirname(stored)));
      files.push({ original, stored, root, relative, stat: after, bytes: offset, sha256: h.digest('hex') });
      options.checkpoint?.('copied-file'); fs.check();
    } finally { if (dest !== undefined) closeSync(dest); closeSync(source); }
  };
  const walk = (root: Root, relative = '', depth = 0) => {
    if (depth > MAX_DEPTH || dirNames.size >= MAX_FILES) throw Error('directory-capacity');
    const source = join(root.path, relative), target = join(archive, 'roots', root.id, ...relative.split('/').filter(Boolean).map(encodeURIComponent));
    fs.directory(source); fs.directory(target, true);
    const names = fs.names(source); dirNames.set(source, names);
    for (const name of names) {
      const next = relative ? relative + '/' + name : name, sourcePath = join(root.path, next), stat = lstatSync(fs.path(sourcePath), { bigint: true });
      if (stat.isSymbolicLink()) throw Error('source-link');
      if (stat.isDirectory()) walk(root, next, depth + 1);
      else copy(sourcePath, join(target, encodeURIComponent(name)), root, next);
    }
  };
  try {
    fs.directory(archive, true);
    // Pin archive privacy before writing any user data. Existing namespace
    // ancestors are never chmod-ed or reset by this helper.
    const archiveStat = fstatSync(fs.directory(archive), { bigint: true });
    if (archiveStat.uid !== BigInt(process.getuid()) || archiveStat.mode & 0o077n) throw Error('archive-owner');
    const { DatabaseSync: Database } = await import('node:sqlite');
    for (const n of identities) {
      const queue = queuePathOf(n.insrcHome, n.repoKey);
      if (queues.some(q => q.source === queue)) continue;
      assertQaGenerationPath(queue); fs.directory(dirname(queue));
      const owners = new Set(identities.filter(i => queuePathOf(i.insrcHome, i.repoKey) === queue).map(i => i.workspaceRoot + '\0' + i.globalStorageRoot));
      const root: Root = { id: digest(queue), path: dirname(queue), kind: 'queue', repoKeys: new Set([n.repoKey]), disposition: n.repoKey === primary.repoKey && owners.size === 1 ? 'held' : 'read-only' };
      fs.directory(join(archive, 'roots', root.id), true);
      const sourceStat = lstatSync(fs.path(queue), { bigint: true });
      if (!sourceStat.isFile() || sourceStat.isSymbolicLink()) throw Error('queue-source-type');
      const db = new Database(fs.path(queue), { readOnly: true });
      try {
        const dataVersion = Number(db.prepare('PRAGMA data_version').get()?.['data_version']);
        const schemaVersion = Number(db.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value']);
        if (![3,4].includes(schemaVersion) || !Number.isSafeInteger(dataVersion)) throw Error('queue-version');
        const before = logical(db), backup = join(archive, 'roots', root.id, 'snapshot.sqlite');
        db.prepare('VACUUM INTO ?').run(fs.path(backup));
        const backupFd = openSync(fs.path(backup), constants.O_RDONLY | constants.O_NOFOLLOW); try { fchmodSync(backupFd, 0o600); fsyncSync(backupFd); } finally { closeSync(backupFd); }
        fsyncSync(fs.directory(dirname(backup)));
        const saved = new Database(fs.path(backup), { readOnly: true });
        try {
          const integrity = saved.prepare('PRAGMA integrity_check').all();
          if (integrity.length !== 1 || integrity[0]?.['integrity_check'] !== 'ok' || logical(saved).hash !== before.hash) throw Error('queue-snapshot-integrity');
        } finally { saved.close(); }
        copy(backup, backup, root, 'snapshot.sqlite');
        for (const suffix of ['', '-wal', '-shm', '-journal']) {
          const path = queue + suffix;
          try { lstatSync(fs.path(path)); } catch (e) { if (missing(e) && suffix) { absent.add(path); continue; } throw e; }
          copy(path, join(archive, 'roots', root.id, 'raw' + suffix + '.sqlite'), root, 'raw' + suffix + '.sqlite');
        }
        for (const row of db.prepare('SELECT session_id,attachments_json FROM messages ORDER BY seq').iterate()) {
          if (typeof row['session_id'] !== 'string' || !row['session_id']) throw Error('queue-session-reference');
          const visible = identities.filter(i => queuePathOf(i.insrcHome, i.repoKey) === queue);
          queueSessions.push({ id: row['session_id'], roots: new Set(visible.flatMap(i => [projectChatSessionsRoot(i.workspaceRoot), join(i.globalStorageRoot, 'chat-sessions', i.workspaceKey), join(i.insrcHome, 'chat-sessions')])) });
          if (queueSessions.length > MAX_FILES) throw Error('session-reference-capacity');
          const attachments: unknown = JSON.parse(String(row['attachments_json'])); collectRefs({ attachments });
        }
        if (Number(db.prepare('PRAGMA data_version').get()?.['data_version']) !== dataVersion || logical(db).hash !== before.hash) throw Error('queue-drift');
        queues.push(Object.freeze({ repoKey: n.repoKey, source: queue, snapshot: backup, schemaVersion, dataVersion, logicalHash: before.hash, rowCounts: Object.freeze(before.counts), disposition: root.disposition }));
      } finally { db.close(); }
    }
    for (const root of roots.values()) {
      if (root.kind === 'chat-known-ids') {
        try { lstatSync(fs.path(root.path)); } catch (e) { if (missing(e)) { absent.add(root.path); continue; } throw e; }
        const target = join(archive, 'roots', root.id); fs.directory(target, true);
        copy(root.path, join(target, 'content'), root, 'content');
        continue;
      }
      try { fs.directory(root.path); } catch (e) { if (missing(e)) { absent.add(root.path); continue; } throw e; }
      walk(root);
    }
    for (const entry of files) {
      try { inspect(entry); }
      catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ERR_ENCODING_INVALID_ENCODED_DATA' || (e instanceof Error && e.message === 'reference-line-capacity')) unresolved.add(entry.original);
        else throw e;
      }
    }
    for (const ref of queueSessions) if (![...(sessions.get(ref.id) ?? [])].some(path => files.some(f => f.original === path && ref.roots.has(f.root.path)))) throw Error('missing-session-reference');
    for (const ref of outputRefs) {
      const stem = sessionFileName(ref.session), names = [stem + '.ndjson', stem + '.1.ndjson', `${stem}.pinned.${ref.generation}.ndjson`];
      const candidates = files.filter(f => ref.roots.includes(f.root.path) && names.includes(f.relative));
      const matches: FileEntry[] = [];
      for (const file of candidates) {
        let first = true, header = false, turn = false;
        for (const line of fs.lines(file.stored)) {
          let marker: Record<string, unknown>; try { marker = JSON.parse(line) as Record<string, unknown>; } catch { first = false; continue; }
          if (!marker || typeof marker !== 'object') { first = false; continue; }
          if (first) header = marker['insrc.marker'] === 'file' && marker['generation'] === ref.generation && marker['sessionId'] === ref.session;
          first = false;
          if (marker['insrc.marker'] === 'turn-start' && marker['turnId'] === ref.turn) turn = true;
        }
        if (header && turn && ref.offset <= file.bytes) matches.push(file);
      }
      if (!matches.length) throw Error('missing-output-reference');
      if (new Set(matches.map(f => f.sha256)).size > 1) unresolved.add(ref.source);
    }
    for (const ref of refs) {
      const item = files.find(f => f.original === ref.path && f.root.kind === 'chat-attachments');
      if (!item || item.bytes !== ref.size) throw Error('missing-attachment-reference');
    }
    options.checkpoint?.('before-final-verification');
    for (const path of absent) {
      try { lstatSync(fs.path(path)); throw Error('source-created-during-snapshot'); } catch (e) { if (!missing(e)) throw e; }
    }
    for (const [path, names] of dirNames) if (JSON.stringify(fs.names(path)) !== JSON.stringify(names)) throw Error('source-directory-drift');
    for (const f of files) {
      const stat = lstatSync(fs.path(f.original), { bigint: true });
      if (!same(f.stat, stat)) throw Error('source-drift');
      const stored = fs.hash(f.stored); if (stored.hash !== f.sha256 || stored.bytes !== f.bytes) throw Error('archive-drift');
    }
    for (const s of sources) readQaGenerationScope(s);
    const chunks: QaManifestChunk[] = []; let pending: QaMigrationItem[] = [], itemCount = 0, totalBytes = 0;
    const flush = () => {
      if (!pending.length) return;
      const raw = JSON.stringify({ version: 1, items: pending }), sha256 = digest(raw);
      if (Buffer.byteLength(raw) > QA_MIGRATION_LIMITS.chunkBytes || chunks.length >= QA_MIGRATION_LIMITS.chunks) throw Error('manifest-capacity');
      const name = sha256 + '.json'; fs.write(join(archive, name), Buffer.from(raw));
      chunks.push({ name, sha256, bytes: Buffer.byteLength(raw), items: pending.length }); totalBytes += Buffer.byteLength(raw); itemCount += pending.length; pending = [];
    };
    for (const f of files) {
      const item: QaMigrationItem = { key: digest(f.original), source: f.root.id + '/' + f.relative.split('/').map(encodeURIComponent).join('/'), destination: 'roots/' + f.root.id + '/' + f.stored.slice(join(archive, 'roots', f.root.id).length + 1), sha256: f.sha256, bytes: f.bytes, disposition: f.root.disposition };
      if (pending.length >= QA_MIGRATION_LIMITS.itemsPerChunk || Buffer.byteLength(JSON.stringify({ version: 1, items: [...pending, item] })) > QA_MIGRATION_LIMITS.chunkBytes) flush();
      pending.push(item);
    }
    flush();
    const snapshot: QaLegacySnapshot = Object.freeze({ kind: 'retained-legacy-snapshot', archive, migrationId,
      manifest: Object.freeze({ chunks: Object.freeze(chunks.map(c => Object.freeze(c))), items: itemCount, bytes: totalBytes }), queues: Object.freeze(queues),
      readOnlyRoots: Object.freeze([...roots.values()].filter(r => r.disposition === 'read-only').map(r => r.path)),
      ambiguousSessions: Object.freeze([...sessions].filter(([, paths]) => paths.size > 1).map(([id]) => id)), unresolvedSources: Object.freeze([...unresolved]),
      roots: Object.freeze([...roots.values()].map(r => Object.freeze({ ...r, repoKeys: Object.freeze([...r.repoKeys]) }))) });
    const metadata = Buffer.from(JSON.stringify(snapshot)); if (metadata.length > QA_MIGRATION_LIMITS.metadataBytes) throw Error('snapshot-metadata-capacity');
    fs.write(join(archive, 'snapshot.json'), metadata); snapshots.add(snapshot); return snapshot;
  } catch (error) {
    const reason = error instanceof QaLegacySnapshotRefused ? error.reason : 'source-incomplete-or-changed';
    throw new QaLegacySnapshotRefused(reason, archive);
  } finally { fs.close(); }
}

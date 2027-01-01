/**
 * Earlier chats the Q&A cutover retained, shown in the history list as read-only transcripts.
 *
 * They are read from the generation's own custody copies, never from the live folders or the
 * migration archive. Trust chain: the staged receipt's `ledgerHash` over the whole custody ledger,
 * the receipt's `sourceSnapshotHash` over the source snapshot (which names each root's kind and
 * repos), then each item's own sha256 and size before the history is handed out. Nothing is written: the
 * file interface below throws on every mutation and the stores built over it refuse every write.
 * This module imports no migration, publication or maintenance code.
 */
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { QaNativeFiles } from './qa-migration-files.js';
import { readQaVerifiedLedger } from './qa-custody-ledger.js';
import { createFileChatSessionStore, HEAD_SUFFIX, readHead, sessionPaths } from './session-file-store.js';
import { createQaRefusedCapability } from './qa-session-routing.js';
import { openSegmentedLog } from './segmented-log.js';
import { BACKUP_ROWS_FROM, backupHeadHash, backupMatchesHead } from './session-row-backup.js';
import type { SegmentedLog } from './segmented-log.js';
import { bindLog, boundLog, isAttachmentEntry } from './session-index.js';
import type { TranscriptLog } from './session-index.js';
import { readQaTranscriptRef } from './qa-session-state.js';
import type { QaSessionScope } from './qa-session-state.js';
import type { SessionFilesFs, FileStoreLogger } from './session-file-store.js';
import { createMergedChatSessionStore, WriteRefusedError } from './session-store.js';
import type { ChatSession, ChatSessionStore, TranscriptEntry } from './session-store.js';

/** The root kinds that hold chat sessions. */
const SESSION_ROOT_KINDS: ReadonlySet<string> = new Set(['chat-sessions', 'workspace', 'profile']);
const READ_WHOLE_BYTES = 16 * 1024 * 1024;
export const RETAINED_ROW_PLACEHOLDER = 'An earlier entry of this chat cannot be shown here.';

export interface QaRetainedLocation { readonly queuePath: string; readonly chatHome: string }
export interface QaRetainedHistoryDeps {
  readonly location: QaRetainedLocation;
  /** The active repository's key: only roots that list it are shown. */
  readonly repoKey: string;
  readonly logger?: FileStoreLogger | undefined;
  /** Whether a generation store holds this chat: a retained chat never opens in place of one the generation owns, even when that one cannot be read. */
  readonly ownedElsewhere?: ((id: string) => boolean) | undefined;
}
export interface QaRetainedHistory {
  /** One read-only store over every retained root, first root winning on a shared id. */
  readonly store: ChatSessionStore;
  /** Whether a retained store holds the session. */
  hasHead(sessionId: string): boolean;
  readonly sessionCount: number;
  /** Hashes every copy not yet hashed (the load already did); failures are logged once. */
  verifyAll(): Promise<void>;
}
interface LedgerRow { readonly key: string; readonly source: string; readonly sha256: string; readonly bytes: number }

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const refused = (what: string): never => { throw Error(`Retained history is read-only: ${what}`); };
/** A write to a retained copy: the same error the stores raise for a write they refuse. */
const refusedWrite = (what: string): never => { throw new WriteRefusedError(`retained history (${what})`, 'the retained custody copies, which are read-only'); };

/** The roots to show and their ledger rows, or undefined when the snapshot or ledger cannot be trusted. */
export async function readQaRetainedRoots(deps: QaRetainedHistoryDeps): Promise<ReadonlyMap<string, readonly LedgerRow[]>> {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(deps.location.queuePath, { readOnly: true });
  let rows: Record<string, unknown>[], receipt: { ledgerHash: string; sourceSnapshotHash: string };
  try {
    const raw = db.prepare("SELECT value FROM meta WHERE key='qa_migration_staged_receipt'").get()?.['value'];
    receipt = JSON.parse(String(raw)) as typeof receipt;
    rows = readQaVerifiedLedger(db, receipt.ledgerHash);
  } finally { db.close(); }
  const files = new QaNativeFiles();
  let snapshot: { roots?: readonly { id: string; kind: string; repoKeys: readonly string[] }[] };
  try {
    const bytes = files.read(join(deps.location.chatHome, 'migration', 'source-snapshot.json'), 1024 * 1024);
    if (sha(bytes) !== receipt.sourceSnapshotHash) throw Error('Retained inventory changed');
    snapshot = JSON.parse(bytes.toString('utf8')) as typeof snapshot;
  } finally { files.close(); }
  const wanted = new Set((snapshot.roots ?? []).filter(r => SESSION_ROOT_KINDS.has(r.kind) && r.repoKeys.includes(deps.repoKey)).map(r => r.id));
  const byRoot = new Map<string, LedgerRow[]>();
  for (const r of rows) {
    const source = String(r['source']), root = source.split('/')[0]!;
    if (!wanted.has(root) || r['disposition'] !== 'read-only' || typeof r['key'] !== 'string' || typeof r['sha256'] !== 'string' || typeof r['bytes'] !== 'number') continue;
    (byRoot.get(root) ?? byRoot.set(root, []).get(root)!).push({ key: r['key'], source, sha256: r['sha256'], bytes: r['bytes'] });
  }
  // Snapshot order is the order roots are listed in: the first listed root wins a shared id.
  const ordered = new Map<string, readonly LedgerRow[]>();
  for (const r of snapshot.roots ?? []) { const held = byRoot.get(r.id); if (held !== undefined && !ordered.has(r.id)) ordered.set(r.id, held); }
  return ordered;
}

/** What the verifying read saw of one custody copy: any change since makes it unreadable. */
interface Seen { readonly ino: bigint; readonly size: bigint; readonly mtimeNs: bigint; readonly ctimeNs: bigint }
const seenOf = (fd: number): Seen => { const s = fstatSync(fd, { bigint: true }); return { ino: s.ino, size: s.size, mtimeNs: s.mtimeNs, ctimeNs: s.ctimeNs }; };
const sameSeen = (a: Seen, b: Seen) => a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
const SLICE = 4 * 1024 * 1024;

export interface QaRetainedFs extends SessionFilesFs {
  /** Whether a copy of this name is in the ledger but failed verification, as against one the ledger never had. */
  damaged(path: string): boolean;
  /** Whether the ledger has a copy of this name at all, damaged or not. */
  holds(path: string): boolean;
  /** Verifies every copy of this root without blocking the host for long; failures are logged once. */
  verifyAll(): Promise<void>;
}

/**
 * A read-only session directory for one snapshot root, backed by the verified custody copies.
 * `<rootDir>/<name>` is the ledger row whose source is `<rootId>/<encodeURIComponent(name)>`.
 * A copy is hashed whole (streamed, so a very large rows file is never held) against its row's
 * sha256 and size, either by `verifyAll` or on its first read; one that fails, or that changes
 * afterwards, is unreadable and looks absent.
 */
export function createQaRetainedFs(rootDir: string, rows: readonly LedgerRow[], chatHome: string, logger?: FileStoreLogger | undefined): QaRetainedFs {
  const byName = new Map<string, LedgerRow>();
  for (const r of rows) { const name = decodeURIComponent(r.source.slice(r.source.indexOf('/') + 1)); if (!name.includes('/')) byName.set(name, r); }
  /** The chat a custody copy belongs to: its name without the head or rows suffix. */
  const chatOf = (row: LedgerRow): string => decodeURIComponent(row.source.slice(row.source.indexOf('/') + 1)).replace(/\.(head\.json|rows\.ndjson|rows\.previous\.ndjson)$/, '');
  const verified = new Map<string, Seen | null>();
  const custody = (row: LedgerRow) => join(chatHome, 'migration', 'retained', row.key);
  /** Marks a copy damaged, once, and says which chat it takes out of the history. */
  const damage = (row: LedgerRow, why: string): void => {
    if (verified.get(row.key) === null) return;
    verified.set(row.key, null);
    logger?.warn(`retained item ${row.key} ${why}; chat ${chatOf(row)} is not shown`);
  };
  /** A verified copy still has the identity it was verified with; one that changed or vanished is marked damaged. */
  const intact = (row: LedgerRow): boolean => {
    const known = verified.get(row.key);
    if (known === null) return false;
    if (known === undefined) return true;
    try {
      const s = lstatSync(custody(row), { bigint: true });
      if (sameSeen({ ino: s.ino, size: s.size, mtimeNs: s.mtimeNs, ctimeNs: s.ctimeNs }, known)) return true;
    } catch { /* gone or unreadable */ }
    damage(row, 'changed after verification');
    return false;
  };
  const rowOf = (path: string): LedgerRow | undefined => dirname(path) === rootDir ? byName.get(basename(path)) : undefined;
  const open = (row: LedgerRow): number => openSync(custody(row), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  /** Hashes the copy slice by slice, yielding between slices; the result is recorded once. */
  function* verifyRow(row: LedgerRow): Generator<void, Seen | null> {
    let result: Seen | null = null, fd: number | undefined;
    try {
      fd = open(row);
      const before = fstatSync(fd, { bigint: true });
      if (before.isFile() && before.nlink === 1n && (process.getuid === undefined || before.uid === BigInt(process.getuid())) && before.size === BigInt(row.bytes)) {
        const hash = createHash('sha256'), buf = Buffer.alloc(256 * 1024); let at = 0;
        for (let n = readSync(fd, buf, 0, buf.length, at); n > 0; n = readSync(fd, buf, 0, buf.length, at)) {
          hash.update(buf.subarray(0, n)); at += n;
          if (at % SLICE < buf.length) yield;
        }
        // Hashing yields to the host, so the file may have changed meanwhile: a new link, mode or
        // owner moves only the change time, so the whole identity and the link count are compared.
        const after = fstatSync(fd, { bigint: true });
        if (at === row.bytes && hash.digest('hex') === row.sha256 && after.nlink === 1n && after.uid === before.uid && sameSeen(after, before)) result = { ino: after.ino, size: after.size, mtimeNs: after.mtimeNs, ctimeNs: after.ctimeNs };
      }
    } catch { result = null; } finally { if (fd !== undefined) closeSync(fd); }
    if (result === null) logger?.warn(`retained item ${row.key} failed verification; chat ${chatOf(row)} is not shown`);
    verified.set(row.key, result);
    return result;
  }
  const verifyNow = (row: LedgerRow): Seen | null => { const known = verified.get(row.key); if (known !== undefined) return known; const g = verifyRow(row); for (;;) { const n = g.next(); if (n.done) return n.value; } };
  const range = (row: LedgerRow, offset: number, length: number): Uint8Array => {
    const known = verifyNow(row);
    if (known === null) throw Error(`Retained item ${row.key} failed verification`);
    let fd: number;
    try { fd = open(row); } catch (e) { damage(row, 'could not be opened after verification'); throw e; }
    try {
      if (!sameSeen(seenOf(fd), known)) { damage(row, 'changed after verification'); throw Error(`Retained item ${row.key} changed after verification`); }
      const out = Buffer.alloc(Math.max(0, Math.min(length, row.bytes - offset))); let got = 0;
      while (got < out.length) { const n = readSync(fd, out, got, out.length - got, offset + got); if (!n) break; got += n; }
      if (!sameSeen(seenOf(fd), known)) { damage(row, 'changed during a read'); throw Error(`Retained item ${row.key} changed during the read`); }
      return out.subarray(0, got);
    } finally { closeSync(fd); }
  };
  return {
    readText: (path) => { const r = rowOf(path); return r === undefined ? undefined : r.bytes > READ_WHOLE_BYTES ? refused('a file this large is read by range only') : Buffer.from(range(r, 0, r.bytes)).toString('utf8'); },
    readBytes: (path, offset, length) => { const r = rowOf(path); return r === undefined ? undefined : range(r, offset, length); },
    // A copy that failed verification looks absent: a head without rows has no messages, a missing head is no session.
    stat: (path) => { const r = rowOf(path); return r === undefined || !intact(r) ? undefined : { size: r.bytes, mtimeMs: 0 }; },
    list: (dir) => dir === rootDir ? [...byName.entries()].filter(([, r]) => intact(r)).map(([n]) => n) : [],
    holds: (path) => rowOf(path) !== undefined,
    damaged: (path) => { const r = rowOf(path); return r !== undefined && !intact(r); },
    async verifyAll() {
      for (const row of byName.values()) {
        if (verified.has(row.key)) continue;
        const g = verifyRow(row);
        for (let n = g.next(); !n.done; n = g.next()) await new Promise<void>(r => setImmediate(r));
      }
    },
    mkdir: () => refusedWrite('mkdir'),
    copyRange: () => refusedWrite('copyRange'),
    writeText: () => refusedWrite('writeText'),
    appendText: () => refusedWrite('appendText'),
    rename: () => refusedWrite('rename'),
    remove: () => refusedWrite('remove'),
    truncate: () => refusedWrite('truncate'),
    writeExclusive: () => refusedWrite('writeExclusive'),
    syncFile: () => refusedWrite('syncFile'),
    syncDirectory: () => refusedWrite('syncDirectory'),
  };
}

type Check = (value: unknown) => boolean;
const aString: Check = (v) => typeof v === 'string';
const aNumber: Check = (v) => typeof v === 'number';
const aFlag: Check = (v) => typeof v === 'boolean';
const oneOf = (...values: readonly string[]): Check => (v) => values.includes(v as string);
/** A field that may be left out, and otherwise holds what the display converts it from. */
const absentOr = (check: Check): Check => (v) => v === undefined || v === null || check(v);
const strings: Check = (v) => Array.isArray(v) && v.every(aString);
const attachments: Check = (v) => v === undefined || (Array.isArray(v) && v.every(isAttachmentEntry));

/** A check for every field a kind of row declares, so that the compiler refuses one that is left out. */
type Fields<R extends TranscriptEntry> = { readonly [K in keyof Required<Omit<R, 'role'>>]: Check };
type Row<Role extends TranscriptEntry['role']> = Extract<TranscriptEntry, { role: Role }>;
const at = absentOr(aString);
const textRow: Fields<Row<'user' | 'assistant' | 'marker'>> = { text: aString, cssClass: absentOr(aString), at, turnId: absentOr(aString), info: absentOr(aFlag), attachments };
const toolResultRow: Fields<Row<'tool-result'>> = { command: absentOr(aString), output: aString, at };
const permissionRow: Fields<Row<'permission-outcome'>> = { toolName: aString, decision: oneOf('approved', 'rejected'), at };
const selectionRow: Fields<Row<'selection-outcome'>> = { chosen: strings, at };
const lineCount = absentOr(aNumber);
const diffRow: Fields<Row<'diff'>> = {
  sid: absentOr(aString), replaces: absentOr(aString), path: aString, oldStart: lineCount, oldLines: lineCount, newStart: lineCount, newLines: lineCount,
  added: lineCount, removed: lineCount, lines: strings, omitted: lineCount, binary: absentOr(aFlag), fileState: absentOr(oneOf('new', 'deleted')), withdrawn: absentOr(aFlag), oldBlob: absentOr(aString), newBlob: absentOr(aString), fileDiffBytes: lineCount, at,
};
const ROW_FIELDS: ReadonlyMap<unknown, Readonly<Record<string, Check>>> = new Map<unknown, Readonly<Record<string, Check>>>([
  ['user', textRow], ['assistant', textRow], ['marker', textRow], ['tool-result', toolResultRow],
  ['permission-outcome', permissionRow], ['selection-outcome', selectionRow], ['diff', diffRow],
]);

/** No row the app writes nests anywhere near this deep. A far deeper one would overflow the stack when frozen. */
const DEEPEST_ROW = 64;
const nestsWithin = (value: unknown, left: number): boolean =>
  typeof value !== 'object' || value === null || (left > 0 && Object.values(value).every((inner) => nestsWithin(inner, left - 1)));

/** A retained row the panel cannot show becomes a visible marker in its own place. */
export function retainedRow(row: TranscriptEntry, scope?: QaSessionScope): TranscriptEntry {
  const r = row as unknown as Record<string, unknown> | null;
  const fields = ROW_FIELDS.get(r?.['role']);
  const ok = r !== null && typeof r === 'object' && nestsWithin(r, DEEPEST_ROW) && (
    (r['role'] === 'qa' && scope !== undefined && readQaTranscriptRef(row, scope) !== undefined) ||
    (fields !== undefined && Object.entries(fields).every(([name, check]) => check(r[name]))));
  return ok ? row : { role: 'marker', text: RETAINED_ROW_PLACEHOLDER, at: typeof r?.['at'] === 'string' ? r['at'] : '' };
}
/** Freezes a row and everything in it: a retained chat is not changed in memory either. */
function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) frozen(inner);
  }
  return value;
}
/** A retained row as it is handed out: checked, and not changeable. */
const handedOut = (row: TranscriptEntry, scope: QaSessionScope): TranscriptEntry => frozen(retainedRow(row, scope));
/** The array methods that change an array. A segmented view's push and pop write to its file log directly. */
const CHANGING: ReadonlySet<string> = new Set(['push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'fill', 'copyWithin']);
const changeRefused = (): never => refusedWrite('transcript');
/**
 * The log of a long chat that is read by segment, handing out checked rows. The rest is the file log's
 * own: the index built as the file was read answers the panel without another pass over the rows, and
 * going on and off screen reaches the segments held. A retained chat is never saved.
 */
function checkedLog(log: SegmentedLog, view: TranscriptEntry[], scope: QaSessionScope): SegmentedLog {
  const checked = (row: TranscriptEntry | undefined): TranscriptEntry | undefined => row === undefined ? undefined : handedOut(row, scope);
  log.onPressure = undefined; // the file store would save the chat when it goes off screen
  return {
    onPressure: undefined,
    get totalRows() { return log.totalRows; },
    get index() { return log.index; },
    get savedRows() { return log.savedRows; },
    get segmentCount() { return log.segmentCount; },
    get rows() { return view; },
    row: (i) => checked(log.row(i)),
    peek: (i) => checked(log.peek(i)),
    slice: (from, end) => log.slice(from, end).map((r) => handedOut(r, scope)),
    sliceWhole: (from, end) => log.sliceWhole(from, end).map((r) => handedOut(r, scope)),
    append: changeRefused,
    markSaved: (rows) => log.markSaved(rows),
    sealsNext: (bytes) => log.sealsNext(bytes),
    heldSegments: () => log.heldSegments(),
    reload: () => log.reload(),
    truncate: changeRefused,
    release: () => log.release(),
    activate: () => log.activate(),
  };
}
/** How many opened retained chats are kept for the next open. */
const RETAINED_OPEN_KEPT = 4;
/**
 * The chat as it is shown: each row is checked as it is read, never copied up front, and neither the
 * transcript nor a row of it can be changed. A long chat's
 * transcript is a view over its file that reads a row from its segment when asked for, so copying it
 * would read the whole file.
 */
export function retainedSession(s: ChatSession | undefined, repoKey: string): ChatSession | undefined {
  if (s === undefined) return undefined;
  const scope = { repoKey, sessionId: s.id };
  const isRow = (key: string | symbol): boolean => typeof key === 'string' && /^\d+$/.test(key);
  const rows = new Proxy(s.transcript, {
    get(target, key) {
      if (typeof key === 'string' && CHANGING.has(key)) return changeRefused;
      // The view's own slice hands out the file's rows directly, so it is checked too.
      if (key === 'slice') return (from?: number, end?: number) => (Reflect.get(target, 'slice', target) as (a?: number, b?: number) => TranscriptEntry[]).call(target, from, end).map((r) => handedOut(r, scope));
      const value = Reflect.get(target, key, target) as unknown;
      return isRow(key) && value !== undefined ? handedOut(value as TranscriptEntry, scope) : value;
    },
    getOwnPropertyDescriptor(target, key) {
      const held = Reflect.getOwnPropertyDescriptor(target, key);
      return held !== undefined && isRow(key) ? { ...held, value: handedOut(held.value as TranscriptEntry, scope) } : held;
    },
    set: changeRefused,
    deleteProperty: changeRefused,
    defineProperty: changeRefused,
    setPrototypeOf: changeRefused,
    preventExtensions: changeRefused,
  });
  const file = boundLog(s.transcript) as SegmentedLog | undefined;
  if (file !== undefined) bindLog(rows, checkedLog(file, rows, scope));
  return { ...s, transcript: rows };
}

/** Builds the read-only stores. Throws when the ledger or the snapshot cannot be verified. */
export async function loadQaRetainedHistory(deps: QaRetainedHistoryDeps): Promise<QaRetainedHistory | undefined> {
  const roots = await readQaRetainedRoots(deps);
  if (roots.size === 0) return undefined;
  const heads: { id: string; has(id: string): boolean }[] = [];
  const stores: ChatSessionStore[] = [];
  const fses: QaRetainedFs[] = [];
  // One bound over every root: the newest few opened chats are kept for the next open.
  const opened = new Map<string, ChatSession>();
  const rootDirs: string[] = [];
  for (const [rootId, rows] of roots) {
    const rootDir = join(deps.location.chatHome, 'migration', 'retained-roots', rootId);
    const fs = createQaRetainedFs(rootDir, rows, deps.location.chatHome, deps.logger);
    const position = fses.length;
    fses.push(fs); rootDirs.push(rootDir);
    /** An earlier root's ledger holds this chat's head, damaged or not: that root owns the chat, and a later one never stands in for it. */
    const ownedEarlier = (id: string): boolean => fses.slice(0, position).some((f, i) => f.holds(sessionPaths(rootDirs[i]!, id).head));
    // A chat left out for its head is named once, whether the listing or an open finds it first.
    const refused = new Set<string>();
    const refuse = (path: string, chat: string, readable: boolean): void => {
      if (refused.has(path)) return;
      refused.add(path);
      deps.logger?.warn(`retained chat ${chat} not shown: its head ${readable ? 'records another chat' : 'cannot be read'}`);
    };
    /** The head at a path, or undefined when it cannot be read (too large to read whole, among others). A copy that changed under the read still throws: the copy check names it. */
    const headAt = (path: string): ReturnType<typeof readHead> => {
      try { return readHead(fs, path); } catch (e) { if (fs.damaged(path)) throw e; return undefined; }
    };
    // The file store lists a head under the id it records. One that cannot be read, or records another
    // chat's, is left out of the listing, so it is never filed under that chat; asking for its own id
    // opens nothing (below).
    const listing: SessionFilesFs = { ...fs, list: (dir) => fs.list(dir).filter((name) => {
      if (!name.endsWith(HEAD_SUFFIX)) return true;
      const path = `${dir}/${name}`;
      try {
        const head = headAt(path);
        if (head !== undefined && sessionPaths(dir, head.id).head === path) return true;
        refuse(path, name.slice(0, -HEAD_SUFFIX.length), head !== undefined);
        return false;
      } catch { return true; } // a copy that changed under the read is named by the copy check
    }) };
    const inner = createFileChatSessionStore({ root: rootDir, fs: listing, repoKey: deps.repoKey, writeGuard: () => false, repairOnRead: () => false, maxSessions: Number.MAX_SAFE_INTEGER, evictGuard: () => false, ...(deps.logger ? { logger: deps.logger } : {}) });
    heads.push({ id: rootId, has: (id) => inner.hasHead(id) });
    // The copies cannot change (a change makes one unreadable), so an opened chat is kept for the next
    // open: reading a very long one costs seconds. Only the newest few are kept; a copy that has since
    // become unreadable is dropped.
    const at = (id: string) => `${rootId}\u0000${id}`;
    const rowsPath = (id: string) => sessionPaths(rootDir, id).rows;
    /** Each open gets its own copy of the chat's fields, so a change made to one is not seen by the next. The transcript cannot be changed, so it is shared. */
    const opening = ({ transcript, ...fields }: ChatSession): ChatSession => ({ ...structuredClone(fields), transcript });
    /** A chat with a head, current rows or previous rows copy that failed verification neither lists with messages nor opens. */
    const damagedChat = (id: string): boolean => fs.damaged(sessionPaths(rootDir, id).head) || fs.damaged(rowsPath(id)) || fs.damaged(sessionPaths(rootDir, id).backup);
    /**
     * Whether a chat's rows are to be read from its previous rows copy: that copy belongs to this head, or
     * there is no current one. The file store would hold every row of it, so it is read by segment here.
     */
    const fromPrevious = (id: string): boolean => {
      const p = sessionPaths(rootDir, id);
      return backupMatchesHead(fs, p.backup, fs.readText(p.head)) || (fs.stat(p.rows) === undefined && fs.stat(p.backup) !== undefined);
    };
    /**
     * A head that cannot be read, or records another chat id (it would open under it, past the checks made for this one):
     * the chat is asked for neither from the file store nor by salvage.
     */
    const unusableHead = (id: string): boolean => {
      const path = sessionPaths(rootDir, id).head;
      if (fs.stat(path) === undefined) return false;
      const head = headAt(path);
      if (head?.id === id) return false;
      refuse(path, id, head !== undefined);
      return true;
    };
    /** A chat opened here with the rows that parse: one the file store will not accept (fewer than its head records), or one read from its previous rows copy. */
    const salvage = (id: string, previous: boolean): ChatSession | undefined => {
      const p = sessionPaths(rootDir, id);
      const text = fs.readText(p.head);
      if (text === undefined) return undefined;
      let head: Record<string, unknown>;
      try { head = JSON.parse(text) as Record<string, unknown>; } catch { return undefined; }
      if (head['v'] !== 1) return undefined;
      const { v: _v, updatedAt: _u, rows: _r, checkpoint: _c, ...fields } = head;
      // The rows that exist: the current copy, unless the previous one is what this head committed; a copy that failed verification is not read.
      const path = !previous && fs.stat(p.rows) !== undefined ? p.rows : fs.stat(p.backup) !== undefined ? p.backup : undefined;
      let transcript: TranscriptEntry[] = [];
      if (path !== undefined && (fs.stat(path)?.size ?? 0) > 0) {
        // Read by segment, as the file store reads any long history: the newest rows are held and older ones come from the file.
        // A previous copy begins with the hash of the head it was written for: that line is not a row.
        const from = path === p.backup && backupHeadHash(fs, path) !== undefined ? BACKUP_ROWS_FROM : 0;
        const read = (offset: number, length: number) => fs.readBytes(path, from + offset, length);
        const log = openSegmentedLog({ fs, path, read }).log;
        transcript = log.rows;
      }
      return { ...fields, transcript } as unknown as ChatSession;
    };
    // The file store's head list and history files are not passed on: they would reach a chat past the
    // ownership and damage checks made here. Both are optional, and the history list reads list().
    const { listHeads: _heads, historyFile: _files, ...base } = inner;
    const wrapped: ChatSessionStore & { log(id: string): TranscriptLog | undefined } = { ...base,
      // Retained history never holds live Q&A state. A refused capability over this wrapper, not the file store's own:
      // a merged store routes Q&A reads through the capability's store, which must be the checked one.
      qa: createQaRefusedCapability(() => wrapped, () => 'absent'),
      // The log of the chat as it is shown, so it passes the same checks as opening it.
      log: (id) => { const s = wrapped.get(id); return s === undefined ? undefined : boundLog(s.transcript); },
      // A retained chat is never running: a head left as working must not be followed or restored.
      activeChats: () => [],
      // The file store returns quietly from these when it cannot read a chat itself (a damaged one opened by salvage): refuse them always.
      append: (id) => { throw new WriteRefusedError(id, rootDir); },
      setStatus: (id) => { throw new WriteRefusedError(id, rootDir); },
      // A chat whose current rows copy failed verification has no messages, even when an older rows copy exists.
      list: () => inner.list().filter((x) => deps.ownedElsewhere?.(x.id) !== true && !ownedEarlier(x.id) && !damagedChat(x.id)),
      // A chat that does not open for its head has no messages either.
      hasMessages: (id) => {
        if (deps.ownedElsewhere?.(id) === true || ownedEarlier(id) || !inner.hasMessages(id) || damagedChat(id)) return false;
        try { return !unusableHead(id); } catch { return false; } // a copy that changed under the read
      },
      get: (id) => {
        if (deps.ownedElsewhere?.(id) === true || ownedEarlier(id) || damagedChat(id)) return undefined;
        const kept = opened.get(at(id));
        if (kept !== undefined) { if (inner.hasHead(id)) { opened.delete(at(id)); opened.set(at(id), kept); return opening(kept); } opened.delete(at(id)); }
        try {
          if (unusableHead(id)) return undefined;
          const previous = fromPrevious(id);
          const read = previous ? undefined : inner.get(id);
          // Reading may have found a copy changed: a damaged chat never opens, and is not salvaged.
          if (damagedChat(id)) return undefined;
          const shown = retainedSession(read ?? (inner.hasHead(id) ? salvage(id, previous) : undefined), deps.repoKey);
          if (shown !== undefined) {
            opened.set(at(id), shown);
            while (opened.size > RETAINED_OPEN_KEPT) opened.delete(opened.keys().next().value as string);
          }
          return shown === undefined ? undefined : opening(shown);
        } catch (e) { deps.logger?.warn(`retained chat ${id} not shown: ${String(e)}`); return undefined; }
      } };
    stores.push(wrapped);
  }
  // The first root wins on a shared id, as the merged store's first store does.
  const store = stores.reduceRight<ChatSessionStore | undefined>((rest, first) => rest === undefined ? first : createMergedChatSessionStore(first, rest), undefined)!;
  // Every copy is verified before the history is handed out, so a damaged one is never listed (about half a second for the real generation).
  for (const f of fses) await f.verifyAll();
  return { store, hasHead: (id) => heads.some(h => h.has(id)), sessionCount: stores.reduce((n, s) => n + s.list().length, 0),
    verifyAll: async () => { for (const f of fses) await f.verifyAll(); } };
}

/** A chat is retained when a retained store holds it and no store of the generation does. */
export function isQaRetainedChat(retained: Pick<QaRetainedHistory, 'hasHead'> | undefined, generationStores: readonly { hasHead(id: string): boolean }[], id: string): boolean {
  return retained !== undefined && retained.hasHead(id) && !generationStores.some(s => s.hasHead(id));
}

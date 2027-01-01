import { qaTransferEvictionSnapshot, withQaTransferHeadRemoval } from './qa-transfer-retention.js';
/**
 * Story E20261012c96a97a2:S001 (ISSUE-c96a97a2) — the file-backed chat session store.
 *
 * VS Code keeps all of an extension's globalState as ONE stored value, so a session kept there is
 * rewritten whole, with every other session, on each save. This store keeps each session in two
 * files under one directory instead:
 *
 * - `<name>.head.json`: every ChatSession field except the transcript, written whole through a
 *   temporary file and a rename.
 * - `<name>.rows.ndjson`: one transcript row per line, appended during ordinary saves.
 * A whole replacement keeps a recovery sidecar with the previous rows until the head commits.
 *
 * `<name>` is sessionFileName(id), the base name the session's output files use too.
 *
 * A save appends the rows the session object has not yet written and replaces the head, so its
 * cost follows what changed and not the length of the history; the history list reads heads only.
 * For that the store keeps, per session OBJECT, how many of its leading rows are on disk: the
 * callers hold one object and save it again and again, and the transcript is only ever pushed to.
 *
 * It implements the same synchronous ChatSessionStore as the Memento store, so its callers do not
 * change. File access goes through the structural {@link SessionFilesFs} so tests inject a fake.
 * Reads never throw (a missing or damaged session reads as absent); a save that cannot write
 * throws, as trySaveSession expects.
 */
import { assertSavable } from './row-preview.js';
import { appendFileSync, closeSync, fsyncSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, truncateSync, writeFileSync, writeSync } from 'node:fs';
import { BACKUP_ROWS_FROM, backupHeadHash, backupMatchesHead, headDigest } from './session-row-backup.js';
import { eachLine, scanRows } from './session-row-reader.js';
import type { RowPosition, RowScan } from './session-row-reader.js';
import type { HistoryFile } from './session-merge.js';
import { openSegmentedLog } from './segmented-log.js';
import type { SegmentedLog } from './segmented-log.js';
import { activateRows, boundLog, isShown, logOver, noteSavedRows } from './session-index.js';
import type { TranscriptLog } from './session-index.js';
import { SEGMENT_ROWS } from './transcript-segments.js';
import { checkpointHolds, hashRange, lastRowHashOf, rowHash } from './session-checkpoint.js';
import type { Checkpoint } from './session-checkpoint.js';
import { hasQaCommittedRows } from './qa-session-rows.js';
import { isDeepStrictEqual } from 'node:util';
import { acquireSessionFileLock } from './session-file-lock.js';
import { hasQaDurability, publishQaHead, syncQaHead } from './qa-session-files.js';
import { hasQaState, parseQaProtectedHead, protectedQaState, qaMayEvict, QaSessionWriteRefused } from './qa-session-guards.js';
import { createQaFileCapability, withQaRouteSync, qaCanonicalRoot } from './qa-session-routing.js';
import { inspectQaSession, readQaTranscriptRef, qaIdentityKey } from './qa-session-state.js';
import { qaHostWritesAllowed } from './qa-host-admission.js';
import type { ProviderId } from './cli-adapter.js';
import { sessionFileName } from './session-output.js';
import {
  surplusRows,
  unionRows,
  activeChatEntry,
  chatSummary,
  headOwnsReplay,
  WriteRefusedError,
  INDEX_KEY,
  SESSION_PREFIX,
  isSession,
  mergeActiveChatFields,
  updatedAtOf,
  type ActiveChatEntry,
  type ChatSession,
  type ChatSessionStore,
  type ChatStatus,
  type ChatListHead,
  type SaveOptions,
  type ChatSummary,
  type MementoLike,
  type RunConfig,
  type TranscriptEntry,
} from './session-store.js';

/** The synchronous file calls the store needs. */
export interface SessionFilesFs {
  mkdir(dir: string): void;
  /** The file's text; undefined when it does not exist. */
  readText(path: string): string | undefined;
  /**
   * Up to `length` bytes of the file from byte `offset`, as a new buffer: fewer at the end of the
   * file, none past it; undefined when the file does not exist. Chunked reads are repeated calls.
   */
  readBytes(path: string, offset: number, length: number): Uint8Array | undefined;
  /**
   * Add bytes `from` up to but not including `to` (default: the end) of `source` to the end of
   * `dest`, creating `dest` when it is missing; returns the bytes added. Throws when `source` does
   * not exist. Neither file is ever held whole.
   */
  copyRange(source: string, dest: string, from: number, to?: number): number;
  writeText(path: string, data: string): void;
  appendText(path: string, data: string): void;
  rename(from: string, to: string): void;
  remove(path: string): void;
  truncate(path: string, bytes: number): void;
  /** undefined when the file does not exist. */
  stat(path: string): { readonly size: number; readonly mtimeMs: number } | undefined;
  /** The names in a directory; [] when it does not exist. */
  list(dir: string): string[];
  /** Durable Q&A requires all three; legacy/fake stores must opt in explicitly. */
  writeExclusive?(path: string, data: string): void;
  syncFile?(path: string): void;
  syncDirectory?(path: string): void;
}

const errCode = (e: unknown): string | undefined => (e as { code?: string } | null)?.code;

export const nodeSessionFilesFs: SessionFilesFs = {
  mkdir: (dir) => {
    mkdirSync(dir, { recursive: true });
  },
  readText: (path) => {
    try {
      return readFileSync(path, 'utf8');
    } catch (e) {
      if (errCode(e) === 'ENOENT') return undefined;
      throw e;
    }
  },
  readBytes: (path, offset, length) => {
    let fd: number;
    try {
      fd = openSync(path, 'r');
    } catch (e) {
      if (errCode(e) === 'ENOENT') return undefined;
      throw e;
    }
    try {
      const buffer = Buffer.allocUnsafe(length);
      let got = 0;
      while (got < length) {
        const n = readSync(fd, buffer, got, length - got, offset + got);
        if (n === 0) break;
        got += n;
      }
      return got === length ? buffer : buffer.subarray(0, got);
    } finally {
      closeSync(fd);
    }
  },
  copyRange: (source, dest, from, to) => {
    const input = openSync(source, 'r');
    try {
      const output = openSync(dest, 'a');
      try {
        const buffer = Buffer.allocUnsafe(1 << 20);
        let at = from;
        let copied = 0;
        for (;;) {
          const want = Math.min(buffer.length, (to ?? Number.POSITIVE_INFINITY) - at);
          if (!(want > 0)) break;
          const n = readSync(input, buffer, 0, want, at);
          if (n === 0) break;
          let written = 0;
          while (written < n) written += writeSync(output, buffer, written, n - written);
          at += n;
          copied += n;
        }
        return copied;
      } finally {
        closeSync(output);
      }
    } finally {
      closeSync(input);
    }
  },
  writeText: (path, data) => writeFileSync(path, data, 'utf8'),
  appendText: (path, data) => appendFileSync(path, data, 'utf8'),
  rename: (from, to) => renameSync(from, to),
  remove: (path) => rmSync(path, { force: true }),
  truncate: (path, bytes) => truncateSync(path, bytes),
  stat: (path) => {
    try {
      const s = statSync(path);
      return { size: s.size, mtimeMs: s.mtimeMs };
    } catch (e) {
      if (errCode(e) === 'ENOENT') return undefined;
      throw e;
    }
  },
  list: (dir) => {
    try {
      return readdirSync(dir);
    } catch (e) {
      if (errCode(e) === 'ENOENT') return [];
      throw e;
    }
  },
  writeExclusive: (path, data) => {
    const fd = openSync(path, 'wx', 0o600);
    try {
      try { writeFileSync(fd, data, 'utf8'); } finally { closeSync(fd); }
    } catch (error) {
      // This invocation opened the name exclusively. Never remove an EEXIST predecessor.
      try { rmSync(path, { force: true }); } catch { /* canonical file is untouched */ }
      throw error;
    }
  },
  syncFile: (path) => {
    const fd = openSync(path, 'r');
    try { fsyncSync(fd); } finally { closeSync(fd); }
  },
  syncDirectory: (path) => {
    const fd = openSync(path, 'r');
    try { fsyncSync(fd); } finally { closeSync(fd); }
  },
};

export interface FileStoreLogger {
  warn(msg: string): void;
}

export interface FileStoreDeps {
  /** The directory holding the session files. */
  readonly root: string;
  /** Canonical workspace/repository identity required for Q&A-bearing sessions. */
  readonly repoKey?: string | undefined;
  readonly fs?: SessionFilesFs;
  /** Private, shared lock directory for concurrent extension hosts. */
  readonly lockRoot?: string;
  readonly now?: () => string;
  readonly genId?: () => string;
  readonly maxSessions?: number;
  readonly onEvict?: ((sessionId: string) => void) | undefined;
  readonly logger?: FileStoreLogger;
  /**
   * ISSUE-b16c94b48deb035a: whether a READ of this session may repair a torn last line (cut the
   * rows file back to the last complete line). Default true. A store over a root that failed git
   * verification passes id-aware wiring so that reading — including reads that seed another
   * store — never mutates a potentially git-tracked transcript.
   */
  readonly repairOnRead?: ((sessionId: string) => boolean) | undefined;
  /**
   * ISSUE-b16c94b48deb035a: checked before EVERY write (save/append/setStatus/create, and the
   * cap eviction inside save), with the session id — so the guard can check-ignore the ACTUAL
   * file names that write. When it returns false the write throws a WriteRefusedError BEFORE
   * touching any file — a store over a root that failed git verification must not persist
   * anything there, and the caller (the verified store) redirects the write to the fallback.
   */
  readonly writeGuard?: ((sessionId: string) => boolean) | undefined;
  /**
   * ISSUE-b16c94b48deb035a: checked before an eviction DELETES a victim's files (write-ahead):
   * return false to abort the deletion. Used to durably record the eviction FIRST and delete
   * only when the record persisted.
   */
  readonly evictGuard?: ((sessionId: string) => boolean) | undefined;
  /**
   * ISSUE-f90ce6f9ae6ea9c2: whether another window holds the chat's lock. Such a chat is never
   * written (the write throws a WriteRefusedError), never repaired on read and never a cap
   * eviction victim; the eviction passes over it instead of refusing the save that triggered it.
   */
  readonly heldElsewhere?: ((sessionId: string) => boolean) | undefined;
  /** Trusted queue check: no live execution/control or staged transfer; authorizes v2 cleanup. */
  readonly qaRetentionGuard?: ((sessionId: string) => boolean) | undefined;
}


export const HEAD_SUFFIX = '.head.json';
export const ROWS_SUFFIX = '.rows.ndjson';
export const REPLAY_BACKUP_SUFFIX = '.rows.previous.ndjson';

export function sessionFileVariants(stem: string): string[] {
  const paths = [HEAD_SUFFIX, ROWS_SUFFIX, REPLAY_BACKUP_SUFFIX].map((suffix) => stem + suffix);
  return [...paths, ...paths.map((path) => `${path}.${process.pid}.tmp`)];
}

/** A session's head record: the session without its transcript, and what the list and the cap need. */
export type SessionHead = Omit<ChatSession, 'transcript'> & {
  readonly v: 1;
  /** The last row's time, else createdAt (updatedAtOf). */
  readonly updatedAt: string;
  /** The transcript's length at the save: a record only, a read takes its rows from the rows file. */
  readonly rows: number;
  /** How far the rows file held this session's rows at the save (additive: older heads have none). */
  readonly checkpoint?: Checkpoint | undefined;
  /** When the head was written: the order sessions are evicted in. */
  readonly savedAt: string;
};

export interface SessionPaths {
  readonly head: string;
  readonly rows: string;
  readonly backup: string;
}

export function sessionPaths(root: string, id: string): SessionPaths {
  const base = `${root}/${sessionFileName(id)}`;
  return { head: `${base}${HEAD_SUFFIX}`, rows: `${base}${ROWS_SUFFIX}`, backup: `${base}${REPLAY_BACKUP_SUFFIX}` };
}

const byteLength = (s: string): number => Buffer.byteLength(s, 'utf8');
const rowLines = (rows: readonly TranscriptEntry[]): string => rows.map((r) => { assertSavable(r); return `${JSON.stringify(r)}\n`; }).join('');

/**
 * Rows are NEVER deduplicated by content inside one transcript: two identical stream chunks
 * (same text/turnId/millisecond timestamp) are two rows and persist as two lines. Idempotent
 * retries are handled structurally instead — by the tracked row count (a re-saved object
 * appends nothing) and by occurrence-count reconciliation against disk (surplusRows) when
 * another writer may have persisted the same rows.
 */

/**
 * Replaces a file's content whole: a temporary file beside it, then a rename over it. The temp
 * name is `<path>.<pid>.tmp` — this function is synchronous, so one temp name per process is
 * collision-free (the pid distinguishes windows), and git verification can probe that exact
 * name shape (an incrementing per-call seq could not be probed ahead of the write).
 */
/** The lines of some rows, and the hash of the last one, each row serialized once. */
function linesOf(rows: readonly TranscriptEntry[]): { text: string; lastRowHash: string | undefined } {
  const lines = rows.map((r) => { assertSavable(r); return JSON.stringify(r); });
  return { text: lines.map((l) => `${l}\n`).join(''), lastRowHash: lines.length === 0 ? undefined : rowHash(lines[lines.length - 1]!) };
}

/**
 * Where a replay cut begins in the rows file: after its first `cut` rows. Their bytes are kept;
 * only what follows is written from memory. The row just before the cut, which the caller holds, is
 * checked against the file by hash, so a file that does not hold the caller's rows is never
 * trusted. undefined when it does not (the caller then writes every row from memory).
 */
function replayPrefix(fs: SessionFilesFs, path: string, cut: number, rows: readonly TranscriptEntry[]): { offset: number; lastRowHash: string } | undefined {
  if (!Number.isSafeInteger(cut) || cut < 0 || cut > rows.length) return undefined;
  if (cut === 0) return { offset: 0, lastRowHash: '' };
  let good = 0;
  let boundary: RowPosition | undefined;
  eachLine((offset, length) => fs.readBytes(path, offset, length), 0, (line, at) => {
    try { JSON.parse(line.toString('utf8')); } catch { return; }
    if (++good < cut) return;
    boundary = at;
    return true;
  });
  if (boundary === undefined) return undefined;
  const lastRowHash = hashRange(fs, path, boundary.byte, boundary.length);
  return lastRowHash === rowHash(JSON.stringify(rows[cut - 1])) ? { offset: boundary.byte + boundary.length + 1, lastRowHash } : undefined;
}

/** Replace the rows file with its first `offset` bytes followed by `text`: a new file, then a rename. */
function replaceRowsAfter(fs: SessionFilesFs, rows: string, offset: number, text: string): void {
  const tmp = `${rows}.${process.pid}.tmp`;
  try {
    fs.writeText(tmp, '');
    if (offset > 0) fs.copyRange(rows, tmp, 0, offset);
    if (text !== '') fs.appendText(tmp, text);
    fs.rename(tmp, rows);
  } catch (err) {
    try { fs.remove(tmp); } catch { /* the write's own error is the one to report */ }
    throw err;
  }
}

/** The rows a backup holds, written as the rows file; the backup is left for the caller to remove. */
function restoreRowsFromBackup(fs: SessionFilesFs, backup: string, rows: string): void {
  const tmp = `${rows}.${process.pid}.tmp`;
  try {
    fs.writeText(tmp, '');
    fs.copyRange(backup, tmp, BACKUP_ROWS_FROM);
    fs.rename(tmp, rows);
  } catch (err) {
    try { fs.remove(tmp); } catch { /* the write's own error is the one to report */ }
    throw err;
  }
}

/** A backup of the rows file: the head's digest, a newline, then a copy of the rows file's bytes. */
function writeBackup(fs: SessionFilesFs, backup: string, digest: string, rows: string): void {
  const tmp = `${backup}.${process.pid}.tmp`;
  try {
    fs.writeText(tmp, `${digest}\n`);
    if (fs.stat(rows) !== undefined) fs.copyRange(rows, tmp, 0);
    fs.rename(tmp, backup);
  } catch (err) {
    try { fs.remove(tmp); } catch { /* the write's own error is the one to report */ }
    throw err;
  }
}

export function writeWhole(fs: SessionFilesFs, path: string, data: string): void {
  const tmp = `${path}.${process.pid}.tmp`;
  try {
    fs.writeText(tmp, data);
    fs.rename(tmp, path);
  } catch (err) {
    // A failed write must not leave its temporary file behind: every call uses a new name.
    try {
      fs.remove(tmp);
    } catch {
      /* the write's own error is the one to report */
    }
    throw err;
  }
}

/**
 * A session's head: every field it carries except the transcript, so a field added to ChatSession
 * later is kept without a change here.
 */
export function headOf(s: ChatSession, savedAt: string, rowsOnDisk?: number): SessionHead {
  const { transcript, ...fields } = s;
  return { ...fields, v: 1, updatedAt: updatedAtOf(s), rows: rowsOnDisk ?? transcript.length, savedAt };
}

/** Serialize storage-owned Q&A independently of caller descriptors or custom serializers.
 * Migration has no Q&A authority and supplies no canonical state. */
function serializeSessionHead(session: ChatSession, savedAt: string, rowsOnDisk?: number,
  canonicalQa?: import('./qa-session-state.js').QaSessionStateV1 | import('./qa-session-state.js').QaSessionStateV2, checkpoint?: Checkpoint): string {
  const head: Record<string, unknown> = Object.assign(Object.create(null) as Record<string, unknown>, headOf(session, savedAt, rowsOnDisk));
  delete head['toJSON'];
  delete head['qaState'];
  if (canonicalQa !== undefined) head['qaState'] = canonicalQa;
  if (checkpoint !== undefined) head['checkpoint'] = checkpoint;
  return JSON.stringify(head);
}

/** A head file's record, or undefined when the file is missing, not JSON, or not a session head. */
export function readHead(fs: SessionFilesFs, path: string): SessionHead | undefined {
  return parseHead(fs.readText(path));
}

function parseHead(text: string | undefined): SessionHead | undefined {
  if (text === undefined) return undefined;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return undefined;
  }
  // The same field checks as a stored session, without its transcript.
  if (typeof raw !== 'object' || raw === null || !isSession({ ...raw, transcript: [] })) return undefined;
  const h = raw as Partial<SessionHead> & { id: string; createdAt: string };
  return {
    ...(h as SessionHead),
    updatedAt: typeof h.updatedAt === 'string' ? h.updatedAt : h.createdAt,
    rows: typeof h.rows === 'number' ? h.rows : 0,
    savedAt: typeof h.savedAt === 'string' ? h.savedAt : h.createdAt,
  };
}

/**
 * A rows file's rows in file order, and the file's size once read. A last line that is incomplete
 * (no trailing newline, or not JSON: a save was interrupted) is left out and the file is cut back
 * to the end of the last complete line, so a later append starts on a clean line. A line in the
 * middle that is not JSON is skipped and the file is left as it is. With `repair` false the torn
 * tail is still left OUT of `rows`, but the file is NOT cut back — a read-only view of a root that
 * must not be mutated (a project-local dir that failed git verification).
 */
export function readRows(fs: SessionFilesFs, path: string, log?: FileStoreLogger, repair = true): { rows: TranscriptEntry[]; bytes: number; parsed: number; last: RowPosition | undefined } {
  const result = readRowsUnrepaired(fs, path, log);
  if (repair && result.torn) {
    log?.warn(`[chat] ${path}: an incomplete last line was dropped`);
    fs.truncate(path, result.bytes);
  }
  return result;
}

/** The rows of a file, read in chunks, with the file left as it is. */
function readRowsUnrepaired(fs: SessionFilesFs, path: string, log?: FileStoreLogger, fromByte = 0, keep = Number.POSITIVE_INFINITY): { rows: TranscriptEntry[]; bytes: number; parsed: number; torn: boolean; last: RowPosition | undefined; overflow: boolean } {
  let rows: TranscriptEntry[] = [];
  let overflow = false;
  const scan = parseRows(fs, path, { fromByte }, (row) => {
    if (overflow) return;
    if (rows.length >= keep) { overflow = true; rows = []; return; } // too long to hold: only counted from here
    rows.push(row);
  }, { log });
  return { rows, bytes: scan.bytes, parsed: scan.rows, torn: scan.torn, last: scan.last, overflow };
}

/** A history longer than this many rows, or bigger than this many bytes, is read by segment. */
const SEGMENTED_FROM_ROWS = SEGMENT_ROWS;
const SEGMENTED_FROM_BYTES = 16 * 1024 * 1024;

/**
 * Read the rows of a history file from `range.fromByte` (a line boundary) to `range.toByte` or the
 * end, in chunks, handing each row and its position to `onRow`. The file is left as it is: a torn
 * tail is reported, not cut. `bytes` is where the complete rows end.
 */
export function parseRows(
  fs: SessionFilesFs,
  path: string,
  range: { readonly fromByte: number; readonly toByte?: number | undefined },
  onRow: (row: TranscriptEntry, at: RowPosition) => void,
  options: { readonly log?: FileStoreLogger | undefined; readonly chunkBytes?: number | undefined } = {},
): RowScan {
  return scanRows((offset, length) => fs.readBytes(path, offset, length), range.fromByte, onRow, {
    toByte: range.toByte,
    chunkBytes: options.chunkBytes,
    onSkip: (at, line) => options.log?.warn(`[chat] ${path}: ${range.fromByte === 0 ? `line ${line}` : `the line at byte ${at.byte}`} is not a transcript row; skipped`),
  });
}

/** The session a head and its rows make: the head's own fields without what the store added. */
function sessionOf(head: SessionHead, rows: TranscriptEntry[]): ChatSession {
  // savedAt is KEPT on the session: it is the persisted write-order signal (ISSUE-b16c94b48deb035a).
  const { v: _v, updatedAt: _updatedAt, rows: _rows, checkpoint: _checkpoint, ...fields } = head;
  return { ...fields, transcript: rows };
}

export function createFileChatSessionStore(deps: FileStoreDeps): ChatSessionStore & { hasHead(id: string): boolean; log(id: string): TranscriptLog | undefined } {
  const rawFs = deps.fs ?? nodeSessionFilesFs;
  const admit = () => { if (!qaHostWritesAllowed(deps.lockRoot)) throw new QaSessionWriteRefused(); };
  const fs: SessionFilesFs = { ...rawFs,
    mkdir(path) { admit(); rawFs.mkdir(path); },
    writeText(path, text) { admit(); rawFs.writeText(path, text); },
    appendText(path, text) { admit(); rawFs.appendText(path, text); },
    rename(from, to) { admit(); rawFs.rename(from, to); },
    remove(path) { admit(); rawFs.remove(path); },
    truncate(path, length) { admit(); rawFs.truncate(path, length); },
    copyRange(source, dest, from, to) { admit(); return rawFs.copyRange(source, dest, from, to); },
    ...(rawFs.writeExclusive ? { writeExclusive(path: string, text: string) { admit(); rawFs.writeExclusive!(path, text); } } : {}),
  };
  const log = deps.logger;
  const now = deps.now ?? (() => new Date().toISOString());
  const genId = deps.genId ?? (() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  const qaRoot = qaCanonicalRoot(deps.root);
  const paths = (id: string): SessionPaths => sessionPaths(qaRoot, id);
  const acquire = (id: string, waitMs: number): (() => void) | undefined =>
    deps.lockRoot === undefined ? () => {} : acquireSessionFileLock(deps.lockRoot, qaRoot, id, waitMs);

  // Only a positive integer is a cap, as in the Memento store; anything else is no cap.
  const maxSessions = deps.maxSessions !== undefined && deps.maxSessions >= 1 ? Math.floor(deps.maxSessions) : undefined;

  /**
   * Per session OBJECT: how many of its leading rows are on disk, and the rows file's
   * size/mtime as of this object's last save/read. Kept for as long as the object lives:
   * neither another window's append nor a get() that hands out a fresh object for the same id
   * changes it, so the object only ever appends its own new rows — and the fast path can tell
   * "no external writer since this object's last write" from "someone else appended".
   */
  // lastRowHash: the hash of the last row in the file when this object last wrote or read it ('' with no rows,
  // undefined when not known): with diskRows and bytes it is the object's checkpoint in the file.
  const tracked = new WeakMap<ChatSession, { count: number; diskRows: number; bytes: number; mtimeMs: number; lastRowHash: string | undefined }>();
  /** Per id: the object get() hands out, and the head's modification time when it was read or written. */
  const cache = new Map<string, { session: ChatSession; headMtimeMs: number; headBytes: number }>();
  /** Per id: the rows file's size as this store last left or read it (after its own cut-back too). */
  const rowsSeen = new Map<string, number>();
  /** Per id: the rows file's mtimeMs as this store last left/read it — external-change detection. */
  const rowsMtimeSeen = new Map<string, number>();
  /** Objects saved after another writer appended: they lack that writer's rows, so get() never hands them out again. */
  const stale = new WeakSet<ChatSession>();
  const warnedHeads = new Set<string>();

  const remember = (s: ChatSession, p: SessionPaths): void => {
    if (hasQaState(s)) { cache.delete(s.id); return; }
    if (stale.has(s)) return;
    // Re-point the cache at the just-saved object even when another object is currently held: the
    // save reconciled this object against disk (or whole-wrote it), so it IS the current content,
    // and keeping the old object cached would make every later get() re-read the transcript.
    const headStat = fs.stat(p.head);
    cache.set(s.id, { session: s, headMtimeMs: headStat?.mtimeMs ?? 0, headBytes: headStat?.size ?? 0 });
  };

  /**
   * A transcript read by segment asks for a save when unsaved rows would pass its limit. A save already
   * running is not entered again; a failed save leaves the rows held and the next ask retries.
   */
  const pressured = new WeakSet<ChatSession>();
  const pressureSave = (target: ChatSession): void => {
    if (pressured.has(target)) return;
    pressured.add(target);
    try { store.save(target); } catch (err) { log?.warn(`[chat] session ${target.id} could not be saved under memory pressure: ${err instanceof Error ? err.message : String(err)}`); } finally { pressured.delete(target); }
  };

  const get = (id: string, retry = true): ChatSession | undefined => {
    try {
      const p = paths(id);
      const headStat = fs.stat(p.head);
      if (headStat === undefined) {
        cache.delete(id);
        return undefined;
      }
      const held = cache.get(id);
      if (held !== undefined && !hasQaState(held.session) && held.headBytes === headStat.size && fs.stat(p.backup) === undefined && held.headMtimeMs === headStat.mtimeMs && rowsSeen.get(id) === (fs.stat(p.rows)?.size ?? 0) && (rowsMtimeSeen.get(id) ?? -1) === (fs.stat(p.rows)?.mtimeMs ?? -1)) {
        return held.session;
      }
      const headText = fs.readText(p.head);
      const head = parseHead(headText);
      if (head === undefined || head.id !== id) {
        if (!warnedHeads.has(p.head)) {
          warnedHeads.add(p.head);
          log?.warn(`[chat] ${p.head} is not a readable session head; the session is left out`);
        }
        cache.delete(id);
        return undefined;
      }
      const prior = backupMatchesHead(fs, p.backup, headText);
      const rowStat = fs.stat(p.rows);
      const disk = prior ? undefined : readRowsUnrepaired(fs, p.rows, log, 0, (rowStat?.size ?? 0) > SEGMENTED_FROM_BYTES ? 0 : SEGMENTED_FROM_ROWS);
      // A concurrent replacement can start after the first sidecar read. Recheck the sidecar and
      // the head before accepting the canonical rows, so a cold reader sees one complete revision.
      const previous = prior || backupMatchesHead(fs, p.backup, headText);
      if (fs.readText(p.head) !== headText) return retry ? get(id, false) : undefined;
      // Tail rows cannot compensate for malformed/missing rows in the committed prefix.
      // Check before tail repair can truncate any damaged evidence. Legacy parsing is unchanged.
      if (hasQaState(head) && !hasQaCommittedRows(fs, previous ? p.backup : p.rows, previous ? BACKUP_ROWS_FROM : 0, head.rows ?? 0)) return undefined;
      let { rows, bytes, parsed, torn, last, overflow } = previous ? { ...readRowsUnrepaired(fs, p.backup, log, BACKUP_ROWS_FROM), overflow: false } : disk!;
      let qaRepairAllowed = !hasQaState(head);
      if (!qaRepairAllowed && deps.repoKey !== undefined && deps.lockRoot !== undefined && hasQaDurability(fs)) {
        try {
          const raw = parseQaProtectedHead(headText!) as Record<string, unknown>;
          qaRepairAllowed = raw['v'] === 1 && typeof raw['rows'] === 'number' && Number.isSafeInteger(raw['rows']) && raw['rows'] >= 0 && parsed >= raw['rows'] &&
            inspectQaSession(raw, { repoKey: deps.repoKey, sessionId: id }, 2).kind === 'supported';
        } catch { /* preserve unsupported raw state */ }
      }
      if (!previous && torn && qaRepairAllowed && qaCapability.canWrite?.(id) === true && (deps.repairOnRead?.(id) ?? true) && deps.heldElsewhere?.(id) !== true) {
        const release = acquire(id, 0);
        try {
          if (release !== undefined && fs.stat(p.backup) === undefined && fs.readText(p.head) === headText &&
              isDeepStrictEqual(fs.stat(p.rows), rowStat)) {
            log?.warn(`[chat] ${p.rows}: an incomplete last line was dropped`);
            if (hasQaState(head)) syncQaHead(fs, p.head, headText!);
            fs.truncate(p.rows, bytes);
            if (hasQaState(head)) { fs.syncFile!(p.rows); fs.syncDirectory!(qaRoot); }
          }
        } finally {
          release?.();
        }
      }
      // A rows file with FEWER complete PHYSICAL lines than the head records is DAMAGED (missing
      // file, or truncation that lost a complete row) — never read as a smaller session: callers
      // would treat it as complete and could hide the lost rows. Duplicated lines still count
      // (parsed, not the deduped rows.length), so an intact older file with duplicates stays
      // readable. (A torn LAST line is not damage: the head is written after the rows, so the
      // torn row was never counted in head.rows.)
      if (parsed < (head.rows ?? 0)) {
        if (!warnedHeads.has(p.head)) {
          warnedHeads.add(p.head);
          log?.warn(`[chat] ${p.head} records ${head.rows} rows but ${p.rows} holds only ${parsed}; the session is treated as damaged`);
        }
        cache.delete(id);
        return undefined;
      }
      // A long history is read by segment: only its newest rows are held, the rest is read from the file when asked for.
      let opened: SegmentedLog | undefined;
      if (overflow) {
        const reread = openSegmentedLog({ fs: rawFs, path: p.rows, read: (offset, length) => fs.readBytes(p.rows, offset, length) });
        if (reread.scan.rows === parsed && reread.scan.bytes === bytes) opened = reread.log;
        else rows = readRowsUnrepaired(fs, p.rows, log).rows; // the file changed between the two reads: hold it whole
      }
      const session = sessionOf(head, opened !== undefined ? opened.rows : rows);
      // A chat on screen stays on screen when another writer's change makes it be read again.
      const earlier = cache.get(id)?.session;
      if (earlier !== undefined && earlier !== session && isShown(earlier.transcript)) activateRows(session.transcript);
      if (opened !== undefined) opened.onPressure = () => pressureSave(session);
      if (previous) return session; // the canonical file may hold an uncommitted replacement
      const rowsStat2 = fs.stat(p.rows);
      // The head's checkpoint, when it describes exactly what was read, saves reading the last row again.
      const recorded = head.checkpoint;
      const lastRowHash = last === undefined ? '' : recorded?.rows === parsed && recorded.bytes === bytes ? recorded.lastRowHash : hashRange(fs, p.rows, last.byte, last.length);
      tracked.set(session, { count: parsed, diskRows: parsed, bytes, mtimeMs: rowsStat2?.mtimeMs ?? -1, lastRowHash });
      noteSavedRows(session.transcript, parsed);
      rowsSeen.set(id, bytes);
      rowsMtimeSeen.set(id, rowsStat2?.mtimeMs ?? -1); // -1 sentinel matches the get() comparison for a missing rows file
      if (!hasQaState(head)) cache.set(id, { session, headMtimeMs: headStat.mtimeMs, headBytes: headStat.size });
      return session;
    } catch (err) {
      log?.warn(`[chat] session ${id} could not be read: ${err instanceof Error ? err.message : String(err)}`);
      return undefined;
    }
  };

  /**
   * Heads evictable for `keepId`, oldest first: never keepId itself, never an active/waiting
   * session or one with unresolved requests (E202611031bd72813:S001 t3 — only done chats are
   * evictable; the list may stay over the cap meanwhile).
   */
  const evictableHeads = (keepId: string): SessionHead[] => {
    const heads: SessionHead[] = [], mayEvictTransfer = qaTransferEvictionSnapshot(deps.lockRoot);
    for (const name of fs.list(qaRoot)) {
      if (!name.endsWith(HEAD_SUFFIX)) continue;
      const text = fs.readText(`${qaRoot}/${name}`);
      const head = parseHead(text);
      if (head !== undefined) {
        if (hasQaState(head)) {
          try { if (!qaMayEvict(parseQaProtectedHead(text!), deps.repoKey === undefined ? undefined : { repoKey: deps.repoKey, sessionId: head.id }, deps.qaRetentionGuard?.(head.id))) continue; }
          catch { continue; }
        }
        if (qaCapability.canEvict?.(head.id) !== true) continue;
        heads.push(head);
      }
    }
    return heads
      .filter((h) => h.id !== keepId && mayEvictTransfer(h.id) && deps.heldElsewhere?.(h.id) !== true)
      .filter((h) => (h.status === undefined || h.status === 'done') && !(h.pendingRequests ?? []).some((r) => !r.resolved))
      .filter(h => qaMayEvict(h, deps.repoKey === undefined ? undefined : { repoKey: deps.repoKey, sessionId: h.id }, deps.qaRetentionGuard?.(h.id)))
      .sort((a, b) => (a.savedAt < b.savedAt ? -1 : a.savedAt > b.savedAt ? 1 : a.id < b.id ? -1 : 1));
  };

  /** Whether this window may write the chat: no other window holds it and the guard allows it. */
  const mayWrite = (id: string): boolean => deps.heldElsewhere?.(id) !== true && (deps.writeGuard?.(id) ?? true);

  /** Removes the sessions with the oldest savedAt beyond the cap, never `keepId`. */
  const evictBeyondCap = (keepId: string): void => {
    if (maxSessions === undefined) return;
    const evictable = evictableHeads(keepId);
    const total = evictable.length + 1; // + the session being saved
    if (total <= maxSessions) return;
    const oldestFirst = evictable
      // ISSUE-b16c94b48deb035a: never evict a session whose own write guard refuses — its files
      // may be git-stageable, and deleting them is a mutation. (Pre-checked in save(); kept here
      // as defense.)
      .filter((h) => deps.writeGuard === undefined || deps.writeGuard(h.id));
    for (const head of oldestFirst.slice(0, total - maxSessions)) {
      const release = acquire(head.id, 0);
      if (release === undefined) continue;
      try {
        const current = readHead(fs, paths(head.id).head);
        if (current !== undefined && isDeepStrictEqual(current, head)) evict(head);
      } finally {
        release();
      }
    }
  };

  const evict = (head: SessionHead): void => withQaTransferHeadRemoval(deps.lockRoot, head.id, () => evictOwned(head));
  const evictOwned = (head: SessionHead): void => {
    if (!qaMayEvict(head, deps.repoKey === undefined ? undefined : { repoKey: deps.repoKey, sessionId: head.id }, deps.qaRetentionGuard?.(head.id))) throw new QaSessionWriteRefused();
    const p = paths(head.id);
    if (hasQaState(head)) {
      const text = fs.readText(p.head);
      if (text === undefined || !qaMayEvict(parseQaProtectedHead(text), deps.repoKey === undefined ? undefined : { repoKey: deps.repoKey, sessionId: head.id }, deps.qaRetentionGuard?.(head.id))) throw new QaSessionWriteRefused();
    }
    // Write-ahead: the evictGuard may durably record the eviction; if it refuses, the files
    // stay (a failed durable record must never be followed by a deletion).
    if (deps.evictGuard !== undefined && !deps.evictGuard(head.id)) {
      // (Pre-checked in save(); defense here.) Refuse loudly — never delete without the record.
      throw new WriteRefusedError(head.id, deps.root);
    }
    if (qaCapability.canEvict?.(head.id) !== true) throw new QaSessionWriteRefused();
    try {
      fs.remove(p.head); // the head first: a session without a head is not a session
      fs.remove(p.rows);
      fs.remove(p.backup);
    } catch (err) {
      // A FAILED deletion is not an eviction: do not report it (a promoted id's healthy local
      // copy must not be suppressed over it).
      log?.warn(`[chat] files of evicted session ${head.id} not removed: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    cache.delete(head.id);
    rowsSeen.delete(head.id);
    rowsMtimeSeen.delete(head.id);
    try {
      deps.onEvict?.(head.id);
    } catch {
      /* cleanup is best-effort; eviction itself has happened */
    }
  };

  const save = (incoming: ChatSession, opts?: SaveOptions): void => {
    const persist = () => {
      if (qaCanonicalRoot(deps.root) !== qaRoot) throw new QaSessionWriteRefused();
      if (deps.heldElsewhere?.(incoming.id) === true) {
        log?.warn(`[chat] refusing to write session ${incoming.id}: another window holds it`);
        throw new WriteRefusedError(incoming.id, deps.root);
      }
      if (deps.writeGuard !== undefined && !deps.writeGuard(incoming.id)) {
        log?.warn(`[chat] refusing to write session ${incoming.id}: ${deps.root} failed git verification`);
        throw new WriteRefusedError(incoming.id, deps.root);
      }
      fs.mkdir(qaRoot);
      const release = acquire(incoming.id, 250);
      if (release === undefined) throw new Error(`chat session ${incoming.id} is being written in another window`);
      try {
        saveLocked(incoming, opts);
      } finally {
        release();
      }
    };
    if (deps.repoKey !== undefined && deps.lockRoot !== undefined) withQaRouteSync(deps.lockRoot, { repoKey: deps.repoKey, sessionId: incoming.id }, persist);
    else persist();
  };

  /** Append rows to a rows file, each serialized once; the hash of the last one. */
  const appendRows = (path: string, rows: readonly TranscriptEntry[]): string => {
    const written = linesOf(rows);
    fs.appendText(path, written.text);
    return written.lastRowHash!;
  };

  const saveLocked = (incoming: ChatSession, opts?: SaveOptions): void => {
    if (qaCapability.canWrite?.(incoming.id) !== true) throw new QaSessionWriteRefused();
    // Q&A authority is independent of legacy activity timestamps and mutable cached objects.
    const qaPath = paths(incoming.id).head;
    const qaBefore = fs.readText(qaPath);
    const qaExisting = qaBefore === undefined ? undefined : parseQaProtectedHead(qaBefore);
    if (hasQaState(qaExisting)) {
      if (qaCanonicalRoot(deps.root) !== qaRoot) throw new QaSessionWriteRefused();
      const core = parseHead(qaBefore);
      const raw = qaExisting as Record<string, unknown>;
      if (core === undefined || core.id !== incoming.id || raw['v'] !== 1 || typeof raw['rows'] !== 'number' || !Number.isSafeInteger(raw['rows']) || raw['rows'] < 0) throw new QaSessionWriteRefused();
      const p = paths(incoming.id);
      const fromBackup = backupMatchesHead(fs, p.backup, qaBefore);
      if (!hasQaCommittedRows(fs, fromBackup ? p.backup : p.rows, fromBackup ? BACKUP_ROWS_FROM : 0, raw['rows'])) throw new QaSessionWriteRefused();
    }
    const qa = protectedQaState(incoming, qaExisting, deps.repoKey === undefined ? undefined : { repoKey: deps.repoKey, sessionId: incoming.id });
    if (qa !== undefined && deps.repoKey !== undefined) {
      const p = paths(incoming.id), fromBackup = backupMatchesHead(fs, p.backup, qaBefore);
      // Only the Q&A rows are kept while the history is read in chunks; every other row is dropped as soon as it is read.
      const historyFile = fromBackup ? p.backup : p.rows, historyFrom = fromBackup ? BACKUP_ROWS_FROM : 0;
      const references: TranscriptEntry[] = [];
      parseRows(fs, historyFile, { fromByte: historyFrom }, (row) => { if (row?.role === 'qa') references.push(row); });
      // A stale ordinary snapshot may predate admission. Never remove its now-committed
      // anchor, introduce a new one or alter an existing immutable snapshot.
      const protectedRefs = references.filter(row => {
        const ref = readQaTranscriptRef(row, { repoKey: deps.repoKey!, sessionId: incoming.id });
        return ref && qa.records.some(record => qaIdentityKey(record.identity) === qaIdentityKey(ref.identity) && record.identity.requestHash === ref.identity.requestHash);
      });
      // A transcript read by segment stays that view when nothing is restored: a Q&A row is replaced by its
      // stored original only when they are equal, so the content is the same and the rows are not copied again.
      const view = boundLog(incoming.transcript);
      const wasShown = isShown(incoming.transcript);
      const incomingRows: TranscriptEntry[] = [];
      const present = new Set<TranscriptEntry>();
      for (let i = 0; i < incoming.transcript.length; i++) {
        const row = incoming.transcript[i]!;
        if (row?.role !== 'qa') { if (view === undefined) incomingRows.push(row); continue; }
        const original = references.find(ref => isDeepStrictEqual(ref, row));
        if (!original) throw new QaSessionWriteRefused();
        present.add(original);
        if (view === undefined) incomingRows.push(structuredClone(original));
      }
      const missing = protectedRefs.some(ref => !present.has(ref));
      if (missing && opts?.replaceFrom !== undefined) throw new QaSessionWriteRefused();
      // Restoring a dropped anchor needs the rows in their file order: only then is the whole history read.
      if (missing) {
        const rest = view === undefined ? incomingRows : Array.from({ length: incoming.transcript.length }, (_, i) => incoming.transcript[i]!);
        incoming.transcript = unionRows(readRowsUnrepaired(fs, historyFile, undefined, historyFrom).rows, rest);
        if (wasShown) activateRows(incoming.transcript);
      } else if (view === undefined) {
        incoming.transcript = incomingRows;
        if (wasShown) activateRows(incoming.transcript); // the chat on screen stays so with its new array
      }
    }
    if (qa !== undefined) {
      if (deps.lockRoot === undefined || !hasQaDurability(fs) || qaBefore === undefined) throw new QaSessionWriteRefused();
      // Probe native sync support BEFORE append/replay/repair can touch transcript bytes.
      syncQaHead(fs, qaPath, qaBefore);
    }
    // ISSUE-b16c94b48deb035a: the cap eviction is a mutation of OTHER sessions' files — if any
    // would-be victim's own write guard refuses, refuse the whole save BEFORE touching any file.
    if (maxSessions !== undefined && (deps.writeGuard !== undefined || deps.evictGuard !== undefined)) {
      const evictable = evictableHeads(incoming.id);
      const total = evictable.length + 1;
      if (total > maxSessions) {
        const victims = evictable.slice(0, total - maxSessions);
        const guarded = deps.writeGuard !== undefined ? victims.find((h) => !deps.writeGuard!(h.id)) : undefined;
        if (guarded !== undefined) {
          log?.warn(`[chat] refusing to write session ${incoming.id}: evicting ${guarded.id} would delete files its git guard protects in ${deps.root}`);
          throw new WriteRefusedError(guarded.id, deps.root);
        }
        const unrecorded = deps.evictGuard !== undefined ? victims.find((h) => !deps.evictGuard!(h.id)) : undefined;
        if (unrecorded !== undefined) {
          log?.warn(`[chat] refusing to write session ${incoming.id}: eviction of ${unrecorded.id} could not be durably recorded in ${deps.root}`);
          throw new WriteRefusedError(unrecorded.id, deps.root);
        }
      }
    }
    // E202611031bd72813:S001: never regress or drop the active-chat fields on a stale write.
    // Read the existing HEAD directly: a side-effect-free read, so the rowsSeen/cache bookkeeping
    // below is untouched.
    const p0 = paths(incoming.id);
    const existingHeadText = fs.readText(p0.head);
    const existingHead = parseHead(existingHeadText);
    const interrupted = fs.stat(p0.backup);
    if (interrupted !== undefined) {
      if(qa!==undefined&&backupHeadHash(fs, p0.backup)===undefined)throw new QaSessionWriteRefused();
      if (backupMatchesHead(fs, p0.backup, existingHeadText)) {
        restoreRowsFromBackup(fs, p0.backup, p0.rows);
        if (qa !== undefined) { fs.syncFile!(p0.rows); fs.syncDirectory!(qaRoot); }
        cache.delete(incoming.id);
      }
      fs.remove(p0.backup);
    }
    const incomingMark = incoming.observerCheckpoint?.replayFrom;
    // ISSUE-b16c94b48deb035a: a replayFrom marker persisted on the head is AUTHORITATIVE over any
    // copy whose own marker is absent or not earlier — legacy sessions save straight to this store,
    // bypassing the reconciling wrapper, so the marker cannot be enforced there. The cut is decided
    // BEFORE mergeActiveChatFields runs: the merge stamps the persisted marker onto the caller's
    // object, and a REPEATED save of that object would then look marked and resurrect the discarded
    // rows through the surplus append. The cut therefore runs on a shallow clone. Rows in
    // [headMark, lastSavedCount) are the stale pre-cut segment — discarded; rows beyond
    // lastSavedCount are FRESH appends (the object grew since its last save) and survive the cut.
    // An untracked object has no freshness baseline, so conservatively everything at/after the
    // marker is cut. An explicit opts.replaceFrom, or an incoming marker EARLIER than the head's,
    // stays authoritative over the persisted marker.
    const headMark = (existingHead as ChatSession | undefined)?.observerCheckpoint?.replayFrom;
    // The cut is skipped while this object is still CURRENT with the rows file (no external writer
    // since its own last write — bytes AND mtime match): then the ordinary fast path appends only
    // the object's rows beyond its tracked count, so no stale segment can be re-appended, no clone
    // is needed, and repeated saves stay O(new rows). Once another writer has touched the file,
    // the copy is stale and the persisted marker governs: cut [headMark, lastSavedCount).
    const tInc = tracked.get(incoming);
    const rowsStatInc = fs.stat(p0.rows);
    const currentWithDisk =
      tInc !== undefined && rowsStatInc !== undefined && (rowsStatInc.size ?? 0) === tInc.bytes && rowsStatInc.mtimeMs === tInc.mtimeMs;
    const markerGoverns =
      opts?.replaceFrom === undefined &&
      opts?.reconciled !== true && // createVerifiedStore already applied marker authority
      !currentWithDisk && // current with disk: incremental append math is already correct
      headMark !== undefined &&
      (incomingMark === undefined || existingHead === undefined ||
        headOwnsReplay(existingHead, incoming)) &&
      incoming.transcript.length > headMark;
    const base = markerGoverns ? tInc?.count : undefined;
    const cutFreshFrom =
      markerGoverns && (base === undefined || base > headMark) ? (base === undefined ? incoming.transcript.length : Math.max(headMark, base)) : undefined;
    const transfersLaterReplay = opts?.reconciled === true && existingHead !== undefined &&
      incoming.observerCheckpoint?.replayFrom !== undefined &&
      incoming.observerCheckpoint.turnId !== existingHead.observerCheckpoint?.turnId &&
      !headOwnsReplay(existingHead, incoming);
    let s = mergeActiveChatFields(cutFreshFrom !== undefined ? { ...incoming } : incoming, existingHead as ChatSession | undefined, {
      replay: opts?.replaceFrom !== undefined || transfersLaterReplay,
    });
    const markerCut = cutFreshFrom !== undefined;
    if (cutFreshFrom !== undefined && headMark !== undefined) {
      s = { ...s, transcript: [...s.transcript.slice(0, headMark), ...s.transcript.slice(cutFreshFrom)] };
    }
    const p = paths(s.id);
    const t = tracked.get(s);
    const headStat = fs.stat(p.head);
    const rowsStat = fs.stat(p.rows);
    const onDisk = rowsStat?.size ?? 0;
    const seen = rowsSeen.get(s.id) ?? 0;
    // The rows file is written whole in these cases only, none of which the callers reach in
    // normal use: an object this store has never tracked, for an id whose files exist; a tracked
    // object whose transcript is shorter than what it wrote (or explicitly cut back via
    // opts.replaceFrom — an authoritative replay replacement); and a tracked object whose rows
    // are on disk no longer (the head is gone or the rows file is shorter than this store left
    // it, as after an eviction), so that the session comes back complete.
    // A markerCut reconciles instead of whole-writing: the cut object is shorter than its tracked
    // count, but the rows file may legitimately hold POST-marker rows from another writer, and a
    // whole-write of the cut object would delete them. The surplus-append below adds only what the
    // cut object still holds that disk lacks.
    const whole =
      !markerCut &&
      (t === undefined
        ? headStat !== undefined || rowsStat !== undefined
        : s.transcript.length < t.count ||
          opts?.replaceFrom !== undefined || // any explicit replay cut whole-writes: disk may hold rows another writer appended beyond the cut
          (t.count > 0 && (headStat === undefined || rowsStat === undefined || (onDisk < seen && onDisk === 0))));
    // A rows file that exists but is SHORTER than this store left it was rewritten by another writer
    // (a replay cut): the object's rows are reconciled against it below, never written over it.
    let rowsOnDisk: number;
    let lastRowHash: string | undefined; // the hash of the last row in the file once this save has written
    let headPublished = false;
    let matchesDisk = false;
    if (whole) {
      // Keep the previous rows readable until the new head commits the replacement. This also
      // covers untracked whole writes that shorten or reorder a session without replaceFrom.
      rowsOnDisk = s.transcript.length;
      const savedAt = now();
      // A replay cut keeps the old file's bytes up to the cut row and writes only the rows after
      // it; any other whole write, and a cut whose boundary row the file does not hold, writes
      // every row from memory.
      const kept = opts?.replaceFrom === undefined ? undefined : replayPrefix(fs, p.rows, Math.trunc(opts.replaceFrom), s.transcript);
      const written = linesOf(kept === undefined ? s.transcript : s.transcript.slice(Math.trunc(opts!.replaceFrom!)));
      lastRowHash = written.lastRowHash ?? kept?.lastRowHash ?? '';
      const wholeBytes = (kept?.offset ?? 0) + Buffer.byteLength(written.text, 'utf8');
      const replacementHead = serializeSessionHead(s, savedAt, rowsOnDisk, qa, { rows: rowsOnDisk, bytes: wholeBytes, lastRowHash });
      cache.delete(s.id);
      if (existingHeadText !== undefined && existingHead !== undefined) {
        writeBackup(fs, p.backup, headDigest(existingHeadText), p.rows);
        if (qa !== undefined) { fs.syncFile!(p.backup); fs.syncDirectory!(qaRoot); }
      }
      if (kept === undefined) writeWhole(fs, p.rows, written.text);
      else replaceRowsAfter(fs, p.rows, kept.offset, written.text);
      // Two same-millisecond revisions can have identical metadata. Whitespace changes the
      // commit identity without modifying the persisted fields or the write-order timestamp.
      const nextHead = replacementHead === existingHeadText ? replacementHead + '\n' : replacementHead;
      if (qa !== undefined) publishQaHead(fs, p.head, existingHeadText!, nextHead, { rows: [p.rows], owns: () => qaCapability.canWrite?.(s.id) === true && qaCanonicalRoot(deps.root) === qaRoot && mayWrite(s.id) });
      else writeWhole(fs, p.head, nextHead);
      s.savedAt = savedAt;
      headPublished = true;
      try {
        fs.remove(p.backup);
      } catch {
        // The published head no longer matches the backup. A later save can remove it.
      }
      matchesDisk = true;
    } else {
      const count = t?.count ?? 0;
      let fresh = s.transcript.slice(count);
      // FAST PATH: the rows file is byte- AND mtime-identical to what THIS TRACKED OBJECT last
      // wrote/read — no external writer touched it since (appends only grow the file) — so the
      // object's new rows are appended WITHOUT re-reading and re-parsing the whole transcript.
      // Incremental saves stay O(new rows), not O(transcript) per save. (Keyed off the object,
      // not the per-id rowsSeen: a get() between another writer's append and this save refreshes
      // rowsSeen but must NOT make this object look current.)
      const fast =
        t !== undefined && headStat !== undefined && rowsStat !== undefined && onDisk === t.bytes && rowsStat.mtimeMs === t.mtimeMs && s.transcript.length >= count;
      if (fast) {
        // Physical rows = the rows actually on disk when this object last wrote/read them
        // (diskRows — the object's own count may be SHORTER after a stale reconcile) plus the
        // object's new rows, so head.rows never undercounts the physical file.
        rowsOnDisk = t.diskRows + fresh.length;
        lastRowHash = fresh.length > 0 ? appendRows(p.rows, fresh) : t.lastRowHash;
        matchesDisk = true;
      } else {
        // A rows file longer than THIS OBJECT last wrote/read (t.bytes): another writer appended
        // since. The object lacks those rows, so it must never be cached as current again.
        // Keyed off the object's own bytes, not the per-id rowsSeen — a get() between the
        // external append and this save refreshes rowsSeen but must not mask the divergence.
        // External change = the rows file grew beyond this object's last write OR its mtime
        // changed (an equal-byte replacement rewrites content without changing size).
        const wasStale = stale.has(s);
        if (t !== undefined && (onDisk > t.bytes || (rowsStat !== undefined && rowsStat.mtimeMs !== t.mtimeMs))) {
          stale.add(s);
          if (cache.get(s.id)?.session === s) cache.delete(s.id);
        }
        // CHECKPOINT PATH: this object matched the file row for row when it last wrote or read it
        // ({diskRows, bytes, lastRowHash}), and the row ending at that point is still the one it
        // recorded, so the file only GREW: what follows the checkpoint is other writers' rows (or a
        // half-written one). Only those are read; the object's rows after its own count are
        // appended unless a writer already added them. No earlier row is read or compared.
        const checkpoint: Checkpoint | undefined =
          t !== undefined && !wasStale && t.lastRowHash !== undefined && t.count === t.diskRows
            ? { rows: t.diskRows, bytes: t.bytes, lastRowHash: t.lastRowHash }
            : undefined;
        // A new session whose rows are another store's history file, copied byte for byte.
        const copy = opts?.copyHistoryFrom;
        if (copy !== undefined && t === undefined && rowsStat === undefined && copy.file.fs === rawFs && copy.scan.rows === s.transcript.length && copy.scan.clean &&
            fs.copyRange(copy.file.path, p.rows, 0, copy.scan.bytes) === copy.scan.bytes) {
          rowsOnDisk = copy.scan.rows;
          lastRowHash = copy.scan.lastRowHash;
          fresh = [];
          matchesDisk = true;
        } else if (checkpoint !== undefined && checkpointHolds(fs, p.rows, checkpoint)) {
          const others: TranscriptEntry[] = [];
          const tail = parseRows(fs, p.rows, { fromByte: checkpoint.bytes }, (row) => { others.push(row); }, { log });
          if (tail.torn) {
            // A last row that was only half written is not counted; it is cut before the next append.
            log?.warn(`[chat] ${p.rows}: an incomplete last line was dropped`);
            fs.truncate(p.rows, tail.bytes);
          }
          fresh = surplusRows(fresh, others);
          rowsOnDisk = checkpoint.rows + tail.rows + fresh.length;
          const appended = fresh.length > 0 ? appendRows(p.rows, fresh) : undefined;
          lastRowHash = appended ?? (tail.last === undefined ? checkpoint.lastRowHash : hashRange(fs, p.rows, tail.last.byte, tail.last.length));
          // In order: the object's rows after its count are the others' rows, then its own appended ones.
          matchesDisk =
            count + others.length + fresh.length === s.transcript.length &&
            others.every((r, i) => sameRow(r, s.transcript[count + i]!)) &&
            fresh.every((r, i) => sameRow(r, s.transcript[count + others.length + i]!));
          if (matchesDisk) stale.delete(s);
        } else {
        // The file was rewritten by another writer, or this object is not known to match it: read it
        // afresh. Reconcile the WHOLE object against the disk content by OCCURRENCE COUNT (not a set):
        // append only the object's rows the file does not already hold — a row another writer
        // persisted is not duplicated (idempotent), while a held object that legitimately gained
        // another identical row (disk [r,x], object [r,r]) still persists its second occurrence.
        const disk = readRows(fs, p.rows, log);
        // A view over the rewritten file gives only the rows it can still read: the ones it dropped
        // were saved, and the file as the other writer left it is what stands for them.
        const view = boundLog(s.transcript) as SegmentedLog | undefined;
        const mine = view === undefined ? s.transcript : s.transcript.slice();
        fresh = surplusRows(mine, disk.rows);
        // head.rows records the PHYSICAL lines on disk (repeats included), so losing a physical
        // line later is always detected as damage — not masked by content counting.
        rowsOnDisk = disk.parsed + fresh.length;
        const appended = fresh.length > 0 ? appendRows(p.rows, fresh) : undefined;
        lastRowHash = appended ?? (disk.last === undefined ? '' : hashRange(fs, p.rows, disk.last.byte, disk.last.length));
        // Once the object matches disk ROW-FOR-ROW IN ORDER after the append (not just as a
        // multiset — order is what replay cut indices refer to), it is current again — un-stale
        // it so remember() may cache it and later saves keep the incremental fast path.
        const after = [...disk.rows, ...fresh];
        if (view !== undefined) view.reload(); // every row is on disk now: index the file as it is
        matchesDisk = view !== undefined || (after.length === s.transcript.length && after.every((r, i) => sameRow(r, s.transcript[i]!)));
        if (matchesDisk) stale.delete(s);
        }
      }
    }
    // Advanced as soon as the rows are on disk: a head write that fails below must not make the
    // next save write them again.
    const rowsStatAfter = fs.stat(p.rows);
    tracked.set(s, { count: s.transcript.length, diskRows: rowsOnDisk, bytes: rowsStatAfter?.size ?? 0, mtimeMs: rowsStatAfter?.mtimeMs ?? -1, lastRowHash });
    noteSavedRows(s.transcript, matchesDisk && rowsOnDisk === s.transcript.length ? rowsOnDisk : 0);
    // A transcript read by segment learns what is on disk now: saved rows may be dropped, and a rewritten file is indexed again.
    const segmented = boundLog(s.transcript) as SegmentedLog | undefined;
    if (segmented !== undefined) {
      if (whole) segmented.reload();
      else if (matchesDisk && rowsOnDisk === s.transcript.length) segmented.markSaved(rowsOnDisk);
    } else if ((opts?.segment === true || s.transcript.length > SEGMENTED_FROM_ROWS || (rowsStatAfter?.size ?? 0) > SEGMENTED_FROM_BYTES) && matchesDisk && rowsOnDisk === s.transcript.length) {
      // A session that grew past the limit in memory and is fully saved: from here its older rows are read from the file.
      const reread = openSegmentedLog({ fs: rawFs, path: p.rows, read: (offset, length) => fs.readBytes(p.rows, offset, length) });
      if (reread.scan.rows === s.transcript.length && reread.scan.bytes === (rowsStatAfter?.size ?? -1)) {
        if (isShown(s.transcript)) activateRows(reread.log.rows);
        s.transcript = reread.log.rows;
        reread.log.onPressure = () => pressureSave(s);
        tracked.set(s, { count: s.transcript.length, diskRows: rowsOnDisk, bytes: rowsStatAfter?.size ?? 0, mtimeMs: rowsStatAfter?.mtimeMs ?? -1, lastRowHash });
      }
    }
    if (markerCut) {
      // Advance the CALLER's baseline too: its rows were saved once (the cut clone carried the
      // fresh suffix to disk), so on a LATER save they must not be classified as fresh again — a
      // subsequent replay may have discarded them, and re-appending would resurrect them.
      tracked.set(incoming, { count: incoming.transcript.length, diskRows: rowsOnDisk, bytes: rowsStatAfter?.size ?? 0, mtimeMs: rowsStatAfter?.mtimeMs ?? -1, lastRowHash });
      stale.add(incoming);
    }
    rowsSeen.set(s.id, rowsStatAfter?.size ?? 0);
    rowsMtimeSeen.set(s.id, rowsStatAfter?.mtimeMs ?? -1); // -1 sentinel matches the get() comparison for a missing rows file
    // The head records the rows ACTUALLY on disk — a deduplicated save must not claim more, or a
    // fresh reader would treat the session as damaged (rows file shorter than head.rows).
    if (!headPublished) {
      const savedAt = now();
      const nextHead = serializeSessionHead(s, savedAt, rowsOnDisk, qa, lastRowHash === undefined ? undefined : { rows: rowsOnDisk, bytes: rowsStatAfter?.size ?? 0, lastRowHash });
      if (qa !== undefined) publishQaHead(fs, p.head, existingHeadText!, nextHead, { rows: fs.stat(p.rows) === undefined ? [] : [p.rows], owns: () => qaCapability.canWrite?.(s.id) === true && qaCanonicalRoot(deps.root) === qaRoot && mayWrite(s.id) });
      else writeWhole(fs, p.head, nextHead);
      s.savedAt = savedAt;
    }
    if (markerCut && !matchesDisk) {
      // The cut clone is NOT the disk content (disk holds another writer's post-marker rows) —
      // never cache it, and drop any previously cached object for the id too: get() must re-read
      // and return the disk-true rows, not the cut clone or the stale pre-cut object.
      cache.delete(s.id);
    } else {
      if (qa !== undefined) cache.delete(s.id);
      else remember(s, p);
    }
    if (headStat === undefined) {
      try {
        evictBeyondCap(s.id);
      } catch (err) {
        log?.warn(`[chat] session cap not applied: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  };

  /** Where this session's rows are kept, when the store holds the session. */
  const historyFile = (id: string): HistoryFile | undefined => {
    const { rows: path, backup } = paths(id);
    // A backup beside the rows file means a replay cut was interrupted: what the head committed is
    // in the backup, and this file holds the replacement that never committed. Not a history to copy.
    if (fs.stat(backup) !== undefined) return undefined;
    return fs.stat(path) === undefined ? undefined : { fs: rawFs, path, read: (offset, length) => fs.readBytes(path, offset, length) };
  };

  const draft = (provider: ProviderId, run?: RunConfig): ChatSession => {
    const session: ChatSession = {
      id: genId(), provider, createdAt: now(), title: 'new chat', editMode: 'auto', mode: 'manual',
      ...(run?.model !== undefined ? { model: run.model } : {}),
      ...(run?.effort !== undefined ? { effort: run.effort } : {}),
      transcript: [],
    };
    tracked.set(session, { count: 0, diskRows: 0, bytes: 0, mtimeMs: -1, lastRowHash: '' });
    return session;
  };

  const listHeads = (): ChatListHead[] => {
    const out: ChatListHead[] = [];
    let names: string[];
    try {
      names = fs.list(qaRoot);
    } catch {
      return [];
    }
    for (const name of names) {
      if (!name.endsWith(HEAD_SUFFIX)) continue;
      try {
        const head = readHead(fs, `${qaRoot}/${name}`);
        if (head !== undefined) out.push(head);
      } catch {
        /* an unreadable head is left out */
      }
    }
    return out;
  };

  const qaCapability = createQaFileCapability({ root: deps.root, repoKey: deps.repoKey, lockRoot: deps.lockRoot, fs, paths,
      writeGuard: mayWrite, retentionGuard: deps.qaRetentionGuard, store: () => store, presence: id => {
      try {
        const text = fs.readText(paths(id).head);
        if (text === undefined) return fs.stat(paths(id).head) === undefined ? 'absent' : 'unknown';
        const raw: unknown = JSON.parse(text);
        if (hasQaState(raw)) return 'present';
        const core = parseHead(text);
        return core !== undefined && core.id === id ? 'absent' : 'unknown';
      } catch { return 'unknown'; }
    } });
  const store: ChatSessionStore & { hasHead(id: string): boolean; log(id: string): TranscriptLog | undefined } = {
    qa: qaCapability,
    draft,
    create(provider: ProviderId, run?: RunConfig): ChatSession {
      const session = draft(provider, run);
      save(session);
      return session;
    },
    get,
    // A rows file holds one line per row, so a non-empty one means the session has a message.
    // An unreadable one counts as having messages: the session stays listed, as before.
    hasMessages(id: string): boolean {
      try {
        const p = paths(id);
        if (fs.stat(p.backup) !== undefined) {
          const head = fs.readText(p.head);
          if (head !== undefined) return (parseHead(head)?.rows ?? 0) > 0;
        }
        return (fs.stat(p.rows)?.size ?? 0) > 0;
      } catch {
        return true;
      }
    },
    /**
     * Existence-only check (no content parse): a head file that is present but unreadable still
     * counts as present, so an eviction guard never mistakes a transient read failure for absence.
     */
    hasHead(id: string): boolean {
      try {
        return fs.stat(paths(id).head) !== undefined;
      } catch {
        return true; // cannot prove absence — treat as present (conservative)
      }
    },
    listHeads,
    historyFile,
    /** A session's rows as a log: older rows are read from the history file by segment when the session is long. */
    log(id: string): TranscriptLog | undefined {
      const session = get(id);
      return session === undefined ? undefined : logOver(session.transcript);
    },
    list(): ReadonlyArray<ChatSummary> {
      return listHeads().map(chatSummary).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
    },
    append(id: string, entry: TranscriptEntry): void {
      const s = get(id);
      if (s === undefined) return; // missing or damaged: a no-op, as in the Memento store
      s.transcript.push(entry);
      try {
        save(s);
      } catch (e) {
        // A refused write must not leave the row in the cached object: a redirected write would
        // seed the destination from this object and then append the row again — a duplicate.
        s.transcript.pop();
        throw e;
      }
    },
    save,
    activeChats(nowMs?: number): ReadonlyArray<ActiveChatEntry> {
      const now = nowMs ?? Date.now();
      return listHeads().flatMap((head) => activeChatEntry(head, now) ?? []);
    },
    setStatus(id: string, status: ChatStatus): void {
      const s = get(id);
      if (s === undefined) return; // missing or damaged: a no-op, as in the Memento store
      // mutate in place: this store keys row bookkeeping off object identity
      const prevStatus = s.status;
      const prevActivity = s.lastActivityAt;
      s.status = status;
      s.lastActivityAt = Math.max(s.lastActivityAt ?? 0, Date.now());
      try {
        save(s);
      } catch (e) {
        s.status = prevStatus;
        s.lastActivityAt = prevActivity;
        throw e;
      }
    },
  };
  return store;
}

export interface MigrationLogger extends FileStoreLogger {
  info?(msg: string): void;
}

export interface MigrationDeps {
  /** Where the sessions were kept: context.globalState, read through the Memento store's keys. */
  readonly memento: MementoLike;
  /** The directory the file store uses. */
  readonly root: string;
  readonly fs?: SessionFilesFs;
  readonly lockRoot?: string;
  readonly logger?: MigrationLogger;
}

export interface MigrationResult {
  /** Sessions now in files and removed from the memento. */
  readonly migrated: number;
  /** Ids of the sessions left in the memento: their output files must be kept meanwhile. */
  readonly kept: readonly string[];
}

/** A value as it reads back from JSON, so two records compare by what a file can hold. */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const sameRow = (a: TranscriptEntry, b: TranscriptEntry): boolean => isDeepStrictEqual(plain(a), plain(b));

/**
 * Moves the sessions the Memento store kept in globalState into the file store's files, once.
 *
 * For each indexed session: with no head on disk its rows and then its head are written; with a
 * head whose rows are a prefix of the memento's, the missing rows are appended; when the memento's
 * rows are a prefix of the files' (the files are newer) nothing is written. The files are then
 * read back and compared with the memento's copy, and ONLY THEN is its memento key removed.
 *
 * A session whose copies disagree, whose write or read-back fails, or that is not a session, is
 * left in the memento untouched, logged, and returned in `kept`; the next start tries it again.
 * Never throws. With no index it does nothing.
 */
export function migrateChatSessionsFromMemento(deps: MigrationDeps): MigrationResult {
  const fs = deps.fs ?? nodeSessionFilesFs;
  const log = deps.logger;
  let ids: string[];
  try {
    const raw = deps.memento.get<unknown>(INDEX_KEY);
    if (!Array.isArray(raw)) return { migrated: 0, kept: [] };
    ids = raw.filter((x): x is string => typeof x === 'string');
  } catch (err) {
    log?.warn(`[chat] the stored chat index could not be read: ${err instanceof Error ? err.message : String(err)}`);
    return { migrated: 0, kept: [] };
  }

  /** Sets a memento key; a write that fails later is logged, never an unhandled rejection. */
  const setKey = (key: string, value: unknown): void => {
    void Promise.resolve(deps.memento.update(key, value)).catch((err: unknown) => {
      log?.warn(`[chat] stored key ${key} not updated: ${err instanceof Error ? err.message : String(err)}`);
    });
  };

  /** Whether the session is in the files, with every row and field of the memento's copy. */
  const migrateOne = (id: string): boolean => {
    const stored = deps.memento.get<unknown>(SESSION_PREFIX + id);
    if (!isSession(stored) || stored.id !== id) {
      log?.warn(`[chat] stored session ${id} is not a session record; left in place`);
      return false;
    }
    const want = stored.transcript;
    const p = sessionPaths(deps.root, id);
    // A pre-capability migration must never copy/drop a Q&A aggregate or its version marker.
    if (hasQaState(stored)) return false;
    const existing = fs.readText(p.head);
    if (existing !== undefined && hasQaState(parseQaProtectedHead(existing))) return false;
    fs.mkdir(deps.root);
    if (fs.stat(p.head) === undefined) {
      // Not in the files yet. The head goes last, so a session that has a head has its rows.
      writeWhole(fs, p.rows, rowLines(want));
      writeWhole(fs, p.head, serializeSessionHead(stored, stored.savedAt ?? updatedAtOf(stored)));
    } else {
      // Already there (another window migrated it, or an older version wrote it again since).
      const have = readRows(fs, p.rows, log).rows;
      const shared = Math.min(have.length, want.length);
      for (let i = 0; i < shared; i++) {
        if (!sameRow(have[i]!, want[i]!)) {
          log?.warn(`[chat] stored session ${id} and its files disagree at row ${i}; neither is changed`);
          return false;
        }
      }
      if (have.length < want.length) {
        fs.appendText(p.rows, rowLines(want.slice(have.length)));
        writeWhole(fs, p.head, serializeSessionHead(stored, stored.savedAt ?? updatedAtOf(stored)));
      }
    }
    // Read back, and compare with the memento's copy before anything is removed from it.
    const head = readHead(fs, p.head);
    if (head === undefined || head.id !== id) {
      log?.warn(`[chat] stored session ${id}: its head file does not read back; left in place`);
      return false;
    }
    const got = readRows(fs, p.rows, log).rows;
    const rowsMatch = got.length >= want.length && want.every((r, i) => sameRow(got[i]!, r));
    // With the same rows the whole session must match; with more rows the files are newer, and
    // their head is the newer one too.
    const fieldsMatch =
      got.length > want.length || isDeepStrictEqual(plain(sessionOf(head, got)), plain(stored));
    if (!rowsMatch || !fieldsMatch) {
      log?.warn(`[chat] stored session ${id} does not read back equal from its files; left in place`);
      return false;
    }
    return true;
  };

  const kept: string[] = [];
  let migrated = 0;
  for (const id of ids) {
    let ok = false;
    try {
      const release = deps.lockRoot === undefined ? () => {} : acquireSessionFileLock(deps.lockRoot, deps.root, id, 0);
      try {
        // Replay recovery owns these files until a normal save settles the pending replacement.
        if (release !== undefined && fs.stat(sessionPaths(deps.root, id).backup) === undefined) ok = migrateOne(id);
      } finally {
        release?.();
      }
      if (ok) setKey(SESSION_PREFIX + id, undefined);
    } catch (err) {
      ok = false;
      log?.warn(`[chat] stored session ${id} not migrated: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (ok) migrated++;
    else kept.push(id);
  }
  try {
    if (kept.length === 0) setKey(INDEX_KEY, undefined);
    else if (kept.length !== ids.length) setKey(INDEX_KEY, kept);
  } catch (err) {
    log?.warn(`[chat] the stored chat index could not be updated: ${err instanceof Error ? err.message : String(err)}`);
  }
  log?.info?.(`[chat] ${migrated} chat session(s) moved to ${deps.root}${kept.length > 0 ? `; ${kept.length} left in place` : ''}`);
  return { migrated, kept };
}

/**
 * Earlier chats the Q&A cutover retained, shown in the history list as read-only transcripts.
 *
 * They are read from the generation's own custody copies, never from the live folders or the
 * migration archive. Trust chain: the staged receipt's `ledgerHash` over the whole custody ledger,
 * the receipt's `sourceSnapshotHash` over the source snapshot (which names each root's kind and
 * repos), then each item's own sha256 and size on its first read. Nothing is written: the
 * file interface below throws on every mutation and the stores built over it refuse every write.
 * This module imports no migration, publication or maintenance code.
 */
import { createHash } from 'node:crypto';
import { closeSync, constants, openSync, readSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { QaNativeFiles } from './qa-migration-files.js';
import { readQaVerifiedLedger } from './qa-custody-ledger.js';
import { createFileChatSessionStore } from './session-file-store.js';
import type { SessionFilesFs, FileStoreLogger } from './session-file-store.js';
import { createMergedChatSessionStore } from './session-store.js';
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
}
export interface QaRetainedHistory {
  /** One read-only store over every retained root, first root winning on a shared id. */
  readonly store: ChatSessionStore;
  /** Whether a retained store holds the session. */
  hasHead(sessionId: string): boolean;
  readonly sessionCount: number;
}
interface LedgerRow { readonly key: string; readonly source: string; readonly sha256: string; readonly bytes: number }

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const refused = (what: string): never => { throw Error(`Retained history is read-only: ${what}`); };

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
  return byRoot;
}

/**
 * A read-only session directory for one snapshot root, backed by the verified custody copies.
 * `<rootDir>/<name>` is the ledger row whose source is `<rootId>/<encodeURIComponent(name)>`.
 * A copy is verified against its row's sha256 and size on first read; one that fails is unreadable.
 */
export function createQaRetainedFs(rootDir: string, rows: readonly LedgerRow[], chatHome: string, files: QaNativeFiles): SessionFilesFs {
  const byName = new Map<string, LedgerRow>();
  for (const r of rows) { const name = decodeURIComponent(r.source.slice(r.source.indexOf('/') + 1)); if (!name.includes('/')) byName.set(name, r); }
  // A copy is hashed whole on its first read (streamed, so a very large rows file is never held),
  // then read by range; any change to it since that check makes it unreadable.
  const verified = new Map<string, { ino: number; size: number; mtimeMs: number } | null>();
  const custody = (row: LedgerRow) => join(chatHome, 'migration', 'retained', row.key);
  const rowOf = (path: string): LedgerRow | undefined => dirname(path) === rootDir ? byName.get(basename(path)) : undefined;
  const check = (row: LedgerRow): void => {
    let known = verified.get(row.key);
    if (known === undefined) {
      try { files.verifiedRange(custody(row), row.sha256, row.bytes, 0, 0); const st = statSync(custody(row)); known = { ino: st.ino, size: st.size, mtimeMs: st.mtimeMs }; }
      catch { known = null; }
      verified.set(row.key, known);
    }
    if (known === null) throw Error(`Retained item ${row.key} failed verification`);
    const st = statSync(custody(row));
    if (st.ino !== known.ino || st.size !== known.size || st.mtimeMs !== known.mtimeMs) { verified.set(row.key, null); throw Error(`Retained item ${row.key} changed after verification`); }
  };
  const range = (row: LedgerRow, offset: number, length: number): Uint8Array => {
    check(row);
    const fd = openSync(custody(row), constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const out = Buffer.alloc(Math.max(0, Math.min(length, row.bytes - offset))); let got = 0;
      while (got < out.length) { const n = readSync(fd, out, got, out.length - got, offset + got); if (!n) break; got += n; }
      return out.subarray(0, got);
    } finally { closeSync(fd); }
  };
  return {
    readText: (path) => { const r = rowOf(path); return r === undefined ? undefined : r.bytes > READ_WHOLE_BYTES ? refused('a file this large is read by range only') : Buffer.from(range(r, 0, r.bytes)).toString('utf8'); },
    readBytes: (path, offset, length) => { const r = rowOf(path); return r === undefined ? undefined : range(r, offset, length); },
    stat: (path) => { const r = rowOf(path); return r === undefined ? undefined : { size: r.bytes, mtimeMs: 0 }; },
    list: (dir) => dir === rootDir ? [...byName.keys()] : [],
    mkdir: () => refused('mkdir'),
    copyRange: () => refused('copyRange'),
    writeText: () => refused('writeText'),
    appendText: () => refused('appendText'),
    rename: () => refused('rename'),
    remove: () => refused('remove'),
    truncate: () => refused('truncate'),
    writeExclusive: () => refused('writeExclusive'),
    syncFile: () => refused('syncFile'),
    syncDirectory: () => refused('syncDirectory'),
  };
}

const TEXT_ROLES: ReadonlySet<string> = new Set(['user', 'assistant', 'marker']);
/** A retained row the panel cannot show becomes a visible marker in its own place. */
export function retainedRow(row: TranscriptEntry): TranscriptEntry {
  const r = row as unknown as Record<string, unknown> | null;
  const at = typeof r?.['at'] === 'string' ? r['at'] : '';
  const ok = r !== null && typeof r === 'object' && (
    r['role'] === 'qa' ||
    (TEXT_ROLES.has(String(r['role'])) && typeof r['text'] === 'string') ||
    (r['role'] === 'tool-result' && typeof r['output'] === 'string') ||
    (r['role'] === 'permission-outcome' && typeof r['toolName'] === 'string') ||
    (r['role'] === 'selection-outcome' && Array.isArray(r['chosen'])) ||
    (r['role'] === 'diff' && typeof r['path'] === 'string' && Array.isArray(r['lines'])));
  return ok ? row : { role: 'marker', text: RETAINED_ROW_PLACEHOLDER, at };
}
const showable = (s: ChatSession | undefined): ChatSession | undefined => s === undefined ? undefined : { ...s, transcript: s.transcript.map(retainedRow) };

/** Builds the read-only stores. Throws when the ledger or the snapshot cannot be verified. */
export async function loadQaRetainedHistory(deps: QaRetainedHistoryDeps): Promise<QaRetainedHistory | undefined> {
  const roots = await readQaRetainedRoots(deps);
  if (roots.size === 0) return undefined;
  const files = new QaNativeFiles();
  const heads: { id: string; has(id: string): boolean }[] = [];
  const stores: ChatSessionStore[] = [];
  for (const [rootId, rows] of roots) {
    const rootDir = join(deps.location.chatHome, 'migration', 'retained-roots', rootId);
    const fs = createQaRetainedFs(rootDir, rows, deps.location.chatHome, files);
    const inner = createFileChatSessionStore({ root: rootDir, fs, repoKey: deps.repoKey, writeGuard: () => false, repairOnRead: () => false, maxSessions: Number.MAX_SAFE_INTEGER, evictGuard: () => false, ...(deps.logger ? { logger: deps.logger } : {}) });
    heads.push({ id: rootId, has: (id) => inner.hasHead(id) });
    stores.push({ ...inner, get: (id) => { try { return showable(inner.get(id)); } catch (e) { deps.logger?.warn(`retained chat ${id} not shown: ${String(e)}`); return undefined; } } });
  }
  // The first root wins on a shared id, as the merged store's first store does.
  const store = stores.reduceRight<ChatSessionStore | undefined>((rest, first) => rest === undefined ? first : createMergedChatSessionStore(first, rest), undefined)!;
  return { store, hasHead: (id) => heads.some(h => h.has(id)), sessionCount: stores.reduce((n, s) => n + s.list().length, 0) };
}

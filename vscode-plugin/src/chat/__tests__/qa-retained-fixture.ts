/**
 * A temp chat generation with a staged custody ledger, its receipt, a source snapshot and the
 * custody copies of session files, laid out as the Q&A cutover stages them.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createFileChatSessionStore } from '../session-file-store.js';
import type { TranscriptEntry } from '../session-store.js';

export const REPO_KEY = 'repo-key-1';
const sha = (v: string | Uint8Array) => createHash('sha256').update(v).digest('hex');

export interface FixtureSession {
  readonly root: string; readonly rows: readonly unknown[]; readonly title?: string;
  /** The chat of the session at this index, kept again under this root with rows whose text reads dup n instead of row n. */
  readonly sameAs?: number;
  /** An id the head records instead of the chat's own; the file names keep the chat's. */
  readonly headId?: string;
  /** The head records the id of the chat of the session at this index, in place of its own. */
  readonly headIdOf?: number;
  /** Give the head the Q&A state of a chat that had a question, so the store beneath finds Q&A presence. */
  readonly qaState?: boolean;
  /** The whole text of this session's head, in place of the stored one. */
  readonly rawHead?: string;
  /** Lines of the retained rows copy to replace, by row number, with text the chat store would not write itself. */
  readonly rawLines?: Readonly<Record<number, string>>;
}
export interface FixtureRoot { readonly id: string; readonly kind?: string; readonly repoKeys?: readonly string[] }
export interface RetainedFixture {
  readonly base: string; readonly chatHome: string; readonly queuePath: string;
  readonly ids: string[]; readonly itemKeys: Map<string, string>;
}

export const userRow = (n: number): TranscriptEntry => ({ role: 'user', text: `row ${n}`, at: new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString() });

/** Every file under a directory, as `relative path -> sha256`, for before/after comparisons. */
export function treeHash(dir: string, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name), s = statSync(p);
    if (s.isDirectory()) Object.assign(out, treeHash(p, prefix + name + '/'));
    else out[prefix + name] = sha(readFileSync(p));
  }
  return out;
}

export function buildGeneration(opts: {
  readonly roots: readonly FixtureRoot[];
  readonly sessions: readonly FixtureSession[];
  /** Extra ledger rows that are not session files (queue backup etc.), one per count. */
  readonly noise?: number;
  readonly corrupt?: (key: string, name: string) => boolean;
  /** Change the content of a copy without changing its size, so only the hash can tell. */
  readonly corruptSameSize?: (key: string, name: string) => boolean;
  readonly dropReceiptHash?: boolean;
  readonly extraRowsFile?: boolean;
  /** The first line of the previous rows copy, in place of the hash of the session's head. */
  readonly previousHash?: string;
  /** Cut the last row of each rows file in half, as a crash mid-append leaves it (the ledger records the torn bytes). */
  readonly tornRows?: boolean;
  /** Leave out each session's current rows file, so its head records rows that no copy holds. */
  readonly dropRows?: boolean;
  /** Keep only the first n rows of each current rows file (the ledger records the shortened bytes). */
  readonly keepRows?: number;
  /** Leave each session's head marked as working, as a chat that was running when it was retained. */
  readonly working?: boolean;
}): RetainedFixture {
  const base = mkdtempSync(join(tmpdir(), 'qa-retained-')), chatHome = join(base, 'home'), retained = join(chatHome, 'migration', 'retained');
  mkdirSync(retained, { recursive: true }); mkdirSync(join(chatHome, 'chat-queue'), { recursive: true });
  const queuePath = join(chatHome, 'chat-queue', 'q.sqlite');
  const ids: string[] = [], itemKeys = new Map<string, string>(), items: Record<string, unknown>[] = [];
  const addItem = (rootId: string, name: string, content: string) => {
    const source = `${rootId}/${encodeURIComponent(name)}`, key = sha(source);
    const stored = opts.corrupt?.(key, name) ? content + 'X' : opts.corruptSameSize?.(key, name) ? content.slice(0, -1) + (content.endsWith('Z') ? 'Y' : 'Z') : content;
    writeFileSync(join(retained, key), stored);
    items.push({ key, source, retained: join(retained, key), sha256: sha(content), bytes: Buffer.byteLength(content), disposition: 'read-only', active_path: null });
    itemKeys.set(`${rootId}/${name}`, key);
  };
  for (const [i, s] of opts.sessions.entries()) {
    if (s.sameAs !== undefined) {
      const from = join(base, 'scratch', String(s.sameAs));
      for (const name of readdirSync(from)) if (/\.(head\.json|rows\.ndjson|rows\.previous\.ndjson)$/.test(name)) addItem(s.root, name, readFileSync(join(from, name), 'utf8').replaceAll('"text":"row ', '"text":"dup '));
      ids.push(ids[s.sameAs]!);
      continue;
    }
    const scratch = join(base, 'scratch', String(i));
    const store = createFileChatSessionStore({ root: scratch, lockRoot: join(base, 'scratch-locks'), repoKey: REPO_KEY });
    const chat = store.create('claude');
    for (const r of s.rows) store.append(chat.id, r as TranscriptEntry);
    if (opts.working) store.setStatus(chat.id, 'working');
    ids.push(chat.id);
    const headId = s.headIdOf === undefined ? s.headId : ids[s.headIdOf]!;
    for (const name of readdirSync(scratch)) if (/\.(head\.json|rows\.ndjson|rows\.previous\.ndjson)$/.test(name)) { const stored = readFileSync(join(scratch, name), 'utf8');
      const current = name.endsWith('.rows.ndjson');
      const text = s.rawHead !== undefined && name.endsWith('.head.json') ? s.rawHead
        : s.qaState === true && name.endsWith('.head.json') ? JSON.stringify({ ...JSON.parse(stored), qaState: { version: 1, minimumQaReader: 1, records: [] } })
        : headId !== undefined && name.endsWith('.head.json') ? stored.replace(`"id":"${chat.id}"`, `"id":"${headId}"`)
        : current && s.rawLines !== undefined ? stored.split('\n').map((line, n) => s.rawLines![n] ?? line).join('\n') : stored;
      if (current && opts.dropRows) continue;
      const kept = current && opts.keepRows !== undefined ? text.split('\n').slice(0, opts.keepRows).join('\n') + '\n' : text;
      addItem(s.root, name, opts.tornRows && current ? kept + '{"role":"user","te' : kept); }
    if (opts.extraRowsFile) {
      // As the store writes a previous copy: the hash of the head it belongs to, then the rows.
      const head = readdirSync(scratch).find(n => n.endsWith('.head.json'))!;
      addItem(s.root, head.replace('.head.json', '.rows.previous.ndjson'), (opts.previousHash ?? sha(readFileSync(join(scratch, head), 'utf8'))) + '\n' + s.rows.map(r => JSON.stringify(r)).join('\n') + '\n');
    }
  }
  for (let n = 0; n < (opts.noise ?? 0); n++) addItem('other', `noise-${n}.bin`, `noise ${n}`);
  items.sort((a, b) => String(a['key']).localeCompare(String(b['key'])));
  const db = new DatabaseSync(queuePath);
  db.exec('CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT); CREATE TABLE qa_import_items (key TEXT PRIMARY KEY, source TEXT NOT NULL, retained TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL, disposition TEXT NOT NULL, active_path TEXT)');
  for (const i of items) db.prepare('INSERT INTO qa_import_items VALUES(?,?,?,?,?,?,?)').run(...(['key', 'source', 'retained', 'sha256', 'bytes', 'disposition', 'active_path'].map(c => i[c] as string | number | null)));
  const snapshot = JSON.stringify({ kind: 'retained-legacy-snapshot', roots: opts.roots.map(r => ({ id: r.id, path: '/x/' + r.id, kind: r.kind ?? 'chat-sessions', repoKeys: r.repoKeys ?? [REPO_KEY], disposition: 'read-only' })) });
  writeFileSync(join(chatHome, 'migration', 'source-snapshot.json'), snapshot);
  const ledgerHash = sha(JSON.stringify(db.prepare('SELECT * FROM qa_import_items ORDER BY key').all()));
  db.prepare('INSERT INTO meta VALUES(?,?)').run('qa_migration_staged_receipt', JSON.stringify({ ledgerHash: opts.dropReceiptHash ? 'f'.repeat(64) : ledgerHash, sourceSnapshotHash: sha(snapshot) }));
  db.close();
  return { base, chatHome, queuePath, ids, itemKeys };
}

/** The ledger row count and the table's own hash, as the staged receipt records them. */
export function ledgerRows(queuePath: string): number {
  const db = new DatabaseSync(queuePath, { readOnly: true });
  try { return Number(db.prepare('SELECT COUNT(*) AS n FROM qa_import_items').get()?.['n']); } finally { db.close(); }
}

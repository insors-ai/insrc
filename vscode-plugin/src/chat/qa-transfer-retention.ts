/** Native cross-host retention. The catalog is durable before a transfer can
 * reserve pins; missing/corrupt expected queues never mean an empty pin set. */
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { constants, openSync, closeSync, fsyncSync, writeFileSync, linkSync, unlinkSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { SqliteDatabase } from './chat-queue-store.js';
import { acquireSessionFileLock, waitForSessionFileLock } from './session-file-lock.js';
import { sessionFileName } from './session-output.js';
import { qaHostWritesAllowed } from './qa-host-admission.js';
import { publishQaHead, syncQaHead } from './qa-session-files.js';
import { nodeSessionFilesFs } from './session-file-store.js';
import { verifyQaQueueV4 } from './qa-queue-schema.js';
import { qaGateId } from './qa-queue-gates.js';
export const QA_RETAINED_TRANSFER_PREFIX = 'qa_transfer_retained/';
export const QA_RETAINED_TRANSFER_BOUND = 512;
/** Retention only: these records never grant execution or path authority. */
export function readQaRetainedTransferSessions(db: SqliteDatabase): readonly string[] {
  const rows = db.prepare("SELECT key,value FROM meta WHERE key GLOB 'qa_transfer_retained/*' LIMIT 513").all();
  if (rows.length > QA_RETAINED_TRANSFER_BOUND) throw Error('Unknown retained transfer inventory');
  return rows.map(row => {
    const value = JSON.parse(String(row['value'])) as Record<string, unknown>;
    if (!value || Object.keys(value).sort().join(',') !== 'destinationSessionId,recoveryId,sessionRoot,version' || value['version'] !== 1 || !qaGateId(value['destinationSessionId']) || !qaGateId(value['recoveryId']) || typeof value['sessionRoot'] !== 'string' || resolve(value['sessionRoot']) !== value['sessionRoot'] || row['key'] !== QA_RETAINED_TRANSFER_PREFIX + value['destinationSessionId']) throw Error('Unknown retained transfer inventory');
    return value['destinationSessionId'];
  });
}
interface Entry { path: string; epoch: string }
const catalogName = 'chat-transfer-queues.json', markerName = '.chat-transfer-retention-v1', lockId = 'qa-transfer-retention';
const absent = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';
function text(path: string): string | undefined {
  try { const stat = lstatSync(path); if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4 * 1024 * 1024) throw Error('Unknown transfer retention inventory'); return readFileSync(path, 'utf8'); }
  catch (error) { if (absent(error)) return undefined; throw error; }
}
const canonicalHome = (home: string) => { try { return realpathSync(home); } catch (error) { if (absent(error)) return resolve(home); throw error; } };
function tracked(home: string): boolean {
  return [join(home, catalogName), join(home, markerName), join(home, 'chat-queue')].some(path => { try { lstatSync(path); return true; } catch (error) { if (absent(error)) return false; throw error; } });
}
function decode(value: string, home: string): Entry[] {
  const parsed = JSON.parse(value) as { version: number; queues: Entry[] };
  if (!parsed || Object.keys(parsed).sort().join(',') !== 'queues,version' || parsed.version !== 1 || !Array.isArray(parsed.queues) || parsed.queues.length === 0 || parsed.queues.length > 10000) throw Error('Unknown transfer retention catalog');
  const seen = new Set<string>();
  for (const item of parsed.queues) {
    if (!item || Object.keys(item).sort().join(',') !== 'epoch,path' || typeof item.path !== 'string' || dirname(item.path) !== join(home, 'chat-queue') || !/^[a-f0-9]{16}\.sqlite$/.test(basename(item.path)) || typeof item.epoch !== 'string' || !/^[a-f0-9-]{36}$/.test(item.epoch) || seen.has(item.path)) throw Error('Invalid transfer retention catalog scope');
    seen.add(item.path);
  }
  return parsed.queues;
}
function firstPublication(path: string, value: string): void {
  const tmp = path + '.' + randomUUID() + '.tmp', fd = openSync(tmp, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
  let linked = false;
  try { writeFileSync(fd, value); fsyncSync(fd); linkSync(tmp, path); linked = true; syncQaHead(nodeSessionFilesFs, path, value); }
  finally { closeSync(fd); unlinkSync(tmp); if (linked) syncQaHead(nodeSessionFilesFs, path, value); }
}
/** Called only while holding the common retention lock, before SQL reservation. */
export function registerQaTransferRetention(path: string, epoch: string): void {
  const home = canonicalHome(dirname(dirname(path))), catalog = join(home, catalogName), marker = join(home, markerName);
  const old = text(catalog), mark = text(marker);
  if (mark !== undefined && mark !== '1\n' || old === undefined && mark !== undefined) throw Error('Transfer retention inventory is unavailable; existing files stay retained');
  if (old === undefined) firstPublication(catalog, JSON.stringify({ version: 1, queues: [{ path: resolve(path), epoch }] }));
  else {
    const entries = decode(old, home), prior = entries.find(e => e.path === resolve(path));
    if (prior && prior.epoch !== epoch) throw Error('Transfer retention queue identity changed');
    if (!prior) publishQaHead(nodeSessionFilesFs, catalog, old, JSON.stringify({ version: 1, queues: [...entries, { path: resolve(path), epoch }] }));
    else syncQaHead(nodeSessionFilesFs, catalog, old);
  }
  if (mark === undefined) firstPublication(marker, '1\n'); else syncQaHead(nodeSessionFilesFs, marker, mark);
}
/** No filesystem or provider work is performed inside the enclosed SQL work. */
export function withQaTransferReservationFence<T>(path: string, epoch: string, work: () => T): T | undefined {
  const home = canonicalHome(dirname(dirname(path))), lockRoot = join(home, 'chat-file-locks');
  if (!qaHostWritesAllowed(lockRoot)) return undefined;
  const release = acquireSessionFileLock(lockRoot, home, lockId, 0); if (!release) return undefined;
  try { registerQaTransferRetention(path, epoch); return work(); } finally { release(); }
}
function retainedStems(home: string): Set<string> | undefined {
  try {
    const catalog = text(join(home, catalogName)), marker = text(join(home, markerName));
    if (catalog === undefined && marker !== undefined || catalog !== undefined && marker !== '1\n') return undefined;
    const expected = catalog === undefined ? [] : decode(catalog, home), candidates = new Map(expected.map(entry => [entry.path, entry.epoch]));
    try {
      const queueDir = join(home, 'chat-queue'); if (realpathSync(queueDir) !== queueDir) return undefined;
      for (const name of readdirSync(queueDir)) if (/^[a-f0-9]{16}\.sqlite$/.test(name) && !candidates.has(join(queueDir, name))) candidates.set(join(queueDir, name), '');
    } catch (error) { if (!absent(error) || expected.length) return undefined; }
    if (candidates.size === 0) return new Set<string>();
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new(path: string, options: { readOnly: boolean }) => SqliteDatabase };
    const kept = new Set<string>();
    for (const [path, epoch] of candidates) {
      const stat = lstatSync(path); if (!stat.isFile() || stat.isSymbolicLink() || realpathSync(path) !== path) return undefined;
      const db = new DatabaseSync(path, { readOnly: true });
      try {
        // A handoff changes the prepared destination and adds its old pin in
        // one transaction. Observe both inventories in one read snapshot.
        db.exec('BEGIN');
        const version = db.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value'];
        if (typeof version !== 'string' || !['1','2','3','4'].includes(version)) return undefined;
        let query = 'SELECT session_id id FROM messages';
        if (version === '3' || version === '4') query += ' UNION ALL SELECT session_id id FROM session_leases';
        if (version === '4') {
          verifyQaQueueV4(db, path);
          for (const id of readQaRetainedTransferSessions(db)) kept.add(sessionFileName(id));
          const birth = JSON.parse(String(db.prepare("SELECT value FROM meta WHERE key='qa_storage_birth'").get()?.['value'])) as { epoch: string };
          if (epoch && birth.epoch !== epoch || !epoch && db.prepare('SELECT recovery_id FROM qa_transfers LIMIT 1').get()) return undefined;
          query += " UNION ALL SELECT session_id id FROM qa_gates UNION ALL SELECT from_session_id id FROM qa_transfers WHERE state='prepared' UNION ALL SELECT to_session_id id FROM qa_transfers WHERE state='prepared'";
        } else if (epoch) return undefined;
        // Completion and profile handoff cannot create a retention read gap.
        for (const row of db.prepare(query).all()) { if (typeof row['id'] !== 'string' || row['id'].length === 0 || row['id'].length > 4096) return undefined; kept.add(sessionFileName(row['id'])); }
        db.exec('COMMIT');
      } finally { db.close(); }
    }
    return kept;
  } catch { return undefined; }
}
function canRemove(home: string, id: string): boolean {
  const kept = retainedStems(home); return kept !== undefined && !kept.has(sessionFileName(id));
}
/** Selection optimization only. Actual deletion always obtains a fresh native
 * observation under the reservation fence below. */
export function qaTransferEvictionSnapshot(lockRoot: string | undefined): (id: string) => boolean {
  if (!lockRoot) return () => true;
  try {
    const home = canonicalHome(dirname(lockRoot)); if (!tracked(home)) return () => true;
    if (!qaHostWritesAllowed(lockRoot)) return () => false;
    const kept = retainedStems(home); return id => kept !== undefined && !kept.has(sessionFileName(id));
  } catch { return () => false; }
}
/** Rechecks under the same fence that publishes reservations, then holds it
 * through the actual synchronous head deletion. Busy/unknown means retain. */
export function withQaTransferHeadRemoval(lockRoot: string | undefined, id: string, work: () => void): void {
  if (!lockRoot) return work();
  let home: string, guarded: boolean; try { home = canonicalHome(dirname(lockRoot)); guarded = tracked(home); } catch { return; }
  if (!guarded) return work();
  const release = acquireSessionFileLock(join(home, 'chat-file-locks'), home, lockId, 0); if (!release) return;
  try { if (qaHostWritesAllowed(lockRoot) && canRemove(home, id)) work(); } finally { release(); }
}
/** Actual async removal is retained, not just its notification/deadline. */
export async function withQaTransferAssetRemoval(root: string, id: string, work: () => Promise<void>): Promise<boolean> {
  if (basename(root) !== 'chat-attachments') { await work(); return true; }
  let home: string, guarded: boolean; try { home = canonicalHome(dirname(root)); guarded = tracked(home); } catch { return false; }
  if (!guarded) { await work(); return true; }
  const lockRoot = join(home, 'chat-file-locks'), release = await waitForSessionFileLock(lockRoot, home, lockId); if (!release) return false;
  try { if (!qaHostWritesAllowed(lockRoot) || !canRemove(home, id)) return false; await work(); return true; } finally { release(); }
}

/** Daemon-private, disposable saved-note cache. Handles belong to GraphStore;
 * callers never own an independent environment or persist authoritative notes. */
import { randomUUID } from 'node:crypto';
import { getGraphStore, withWriteTxn, recordStoreFailureIfLockError } from '../db/graph/store.js';
import { HOME_SCRATCHPAD_SCOPE, isScratchpadId, type ScratchpadRef } from '../shared/scratchpad-identity.js';
import type { ScratchpadProjection } from './projection.js';

export const SCRATCHPAD_ISSUES = ['unreadable', 'unsafe', 'invalid-utf8', 'oversized', 'changed-during-read'] as const;
export type ScratchpadIssue = typeof SCRATCHPAD_ISSUES[number];
export type ScratchpadRow = (ScratchpadProjection & { readonly status: 'ready' })
  | { readonly schemaVersion: 1; readonly ref: ScratchpadRef; readonly status: ScratchpadIssue };
export interface ScratchpadIndexMeta {
  readonly schemaVersion: 1;
  readonly indexEpoch: string;
  readonly generation: number;
  readonly authoritative: boolean;
  readonly rootUnavailable: boolean;
  readonly reconciledAt: number;
  readonly totalNotes: number;
  readonly unavailableCount: number;
  readonly issueCounts: Readonly<Partial<Record<ScratchpadIssue, number>>>;
}
export class ScratchpadCacheUnavailable extends Error {
  constructor() { super('Saved-note index unavailable; reconcile or rebuild its derived cache'); this.name = 'ScratchpadCacheUnavailable'; }
}
export class ScratchpadPublicationSuperseded extends Error {}
const integer = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
const time = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const issue = (x: unknown): x is ScratchpadIssue => SCRATCHPAD_ISSUES.includes(x as ScratchpadIssue);
function validRef(x: unknown): x is ScratchpadRef { return object(x) && x.repo === HOME_SCRATCHPAD_SCOPE && typeof x.stableId === 'string' && isScratchpadId(x.stableId); }
function validRow(x: unknown, key: unknown): x is ScratchpadRow {
  if (!object(x) || x.schemaVersion !== 1 || !validRef(x.ref) || x.ref.stableId !== key) return false;
  if (issue(x.status)) return Object.keys(x).length === 3;
  const fingerprint = x.fingerprint;
  return x.status === 'ready' && typeof x.title === 'string' && typeof x.foldedTitle === 'string' && typeof x.foldedBody === 'string'
    && Array.isArray(x.previewLines) && x.previewLines.length <= 3 && x.previewLines.every(s => typeof s === 'string')
    && typeof x.sourceDigest === 'string' && /^[a-f0-9]{64}$/.test(x.sourceDigest)
    && integer(x.size) && x.size <= 1048576 && time(x.mtime) && object(fingerprint)
    && fingerprint.size === x.size && ['dev', 'ino', 'mtimeNs', 'ctimeNs'].every(k => typeof fingerprint[k] === 'string' && /^-?\d+$/.test(fingerprint[k] as string));
}
function validMeta(x: unknown): x is ScratchpadIndexMeta {
  if (!object(x) || x.schemaVersion !== 1 || typeof x.indexEpoch !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x.indexEpoch)
    || !integer(x.generation) || typeof x.authoritative !== 'boolean' || typeof x.rootUnavailable !== 'boolean' || !time(x.reconciledAt)
    || !integer(x.totalNotes) || !integer(x.unavailableCount) || x.unavailableCount > x.totalNotes || !object(x.issueCounts)) return false;
  return Object.entries(x.issueCounts).every(([k, n]) => issue(k) && integer(n) && n > 0)
    && Object.values(x.issueCounts).reduce<number>((sum, n) => sum + (n as number), 0) === x.unavailableCount;
}
function freshMeta(): ScratchpadIndexMeta {
  return { schemaVersion: 1, indexEpoch: randomUUID(), generation: 0, authoritative: false, rootUnavailable: false, reconciledAt: 0, totalNotes: 0, unavailableCount: 0, issueCounts: {} };
}

/** Called once by the ingestion owner at startup. Persisted rows remain explicitly
 * indexing until authoritative inventory completes; schema/corruption recovery
 * clears only these two derived namespaces. No filesystem access occurs here. */
export async function initializeScratchpadIndex(): Promise<ScratchpadIndexMeta> {
  return withWriteTxn(s => {
    let previous: unknown;
    let intact = true, count = 0, unavailable = 0;
    const counts: Partial<Record<ScratchpadIssue, number>> = {};
    try {
      previous = s.scratchpadListMeta.get('state');
      intact = validMeta(previous);
      if (intact) for (const { key, value } of s.scratchpadListRow.getRange()) {
        if (!validRow(value, key)) { intact = false; break; }
        count++;
        if (value.status !== 'ready') { unavailable++; counts[value.status] = (counts[value.status] ?? 0) + 1; }
      }
      if (intact && validMeta(previous)) {
        const meta = previous;
        intact = count === meta.totalNotes && unavailable === meta.unavailableCount
          && SCRATCHPAD_ISSUES.every(k => (counts[k] ?? 0) === (meta.issueCounts[k] ?? 0));
      }
    } catch (e) {
      if (recordStoreFailureIfLockError(e, 'checking saved-note derived cache')) throw e;
      // Undecodable private msgpack/schema is disposable; native env failure
      // during clear/write still aborts this entire transaction.
      intact = false;
    }
    if (!intact) { s.scratchpadListRow.clearSync(); s.scratchpadListMeta.clearSync(); }
    const next: ScratchpadIndexMeta = intact && validMeta(previous)
      ? { ...previous, indexEpoch: randomUUID(), generation: 0, authoritative: false, reconciledAt: 0 }
      : freshMeta();
    s.scratchpadListMeta.putSync('state', next);
    return next;
  });
}

export interface ScratchpadPublication {
  readonly indexEpoch: string;
  readonly changes: readonly { readonly stableId: string; readonly row: ScratchpadRow | null }[];
  readonly authoritative?: boolean | undefined;
  readonly rootUnavailable?: boolean | undefined;
  readonly reconciledAt?: number | undefined;
  /** Ingestion token checked at transaction execution, after any queue wait. */
  readonly isCurrent?: (() => boolean) | undefined;
}
/** All mutations and their health/count/generation become visible together.
 * A failed transaction rejects; no in-memory freshness is advanced. */
export async function publishScratchpadRows(update: ScratchpadPublication): Promise<ScratchpadIndexMeta> {
  for (const change of update.changes) if (!isScratchpadId(change.stableId) || (change.row !== null && !validRow(change.row, change.stableId))) throw new ScratchpadCacheUnavailable();
  if (update.reconciledAt !== undefined && !time(update.reconciledAt)) throw new ScratchpadCacheUnavailable();
  return withWriteTxn(s => {
    if (update.isCurrent && !update.isCurrent()) throw new ScratchpadPublicationSuperseded();
    const current: unknown = s.scratchpadListMeta.get('state');
    if (!validMeta(current) || current.indexEpoch !== update.indexEpoch || current.generation === Number.MAX_SAFE_INTEGER) throw new ScratchpadCacheUnavailable();
    let totalNotes = current.totalNotes, unavailableCount = current.unavailableCount;
    const issueCounts = { ...current.issueCounts };
    const account = (row: ScratchpadRow, delta: number): void => {
      totalNotes += delta;
      if (row.status !== 'ready') {
        unavailableCount += delta;
        const n = (issueCounts[row.status] ?? 0) + delta;
        if (n) issueCounts[row.status] = n; else delete issueCounts[row.status];
      }
    };
    for (const change of update.changes) {
      const before: unknown = s.scratchpadListRow.get(change.stableId);
      if (before !== undefined) { if (!validRow(before, change.stableId)) throw new ScratchpadCacheUnavailable(); account(before, -1); }
      if (change.row) { s.scratchpadListRow.putSync(change.stableId, change.row); account(change.row, 1); }
      else s.scratchpadListRow.removeSync(change.stableId);
    }
    const next: ScratchpadIndexMeta = { ...current, generation: current.generation + 1, totalNotes, unavailableCount, issueCounts,
      authoritative: update.authoritative ?? current.authoritative, rootUnavailable: update.rootUnavailable ?? current.rootUnavailable,
      reconciledAt: update.reconciledAt ?? current.reconciledAt };
    if (!validMeta(next)) throw new ScratchpadCacheUnavailable();
    s.scratchpadListMeta.putSync('state', next);
    return next;
  });
}

export interface ScratchpadSnapshot {
  readonly meta: ScratchpadIndexMeta;
  rows(): IterableIterator<ScratchpadRow>;
  close(): void;
}
/** Pin both named databases to the same LMDB read transaction. Caller MUST close
 * in finally, after closing any rows iterator; never retain across maintenance. */
export async function openScratchpadSnapshot(): Promise<ScratchpadSnapshot> {
  const s = await getGraphStore(), transaction = s.root.useReadTransaction();
  let closed = false;
  const close = (): void => { if (!closed) { closed = true; transaction.done(); } };
  try {
    const meta: unknown = s.scratchpadListMeta.get('state', { transaction });
    if (!validMeta(meta)) throw new ScratchpadCacheUnavailable();
    return { meta, close, *rows() {
      if (closed) throw new ScratchpadCacheUnavailable();
      try {
        for (const { key, value } of s.scratchpadListRow.getRange({ transaction })) {
          if (closed || !validRow(value, key)) throw new ScratchpadCacheUnavailable();
          yield value;
        }
      } catch (e) { recordStoreFailureIfLockError(e, 'reading saved-note derived cache'); throw e; }
    } };
  } catch (e) { close(); recordStoreFailureIfLockError(e, 'opening saved-note derived snapshot'); throw e; }
}

/** Closed, bounded metadata for the preservation-first migration. Parsed data
 * is NOT a native lifetime, publication, queue-birth or release-approval proof.
 * Maintenance/host composition must independently verify those receipts. */
import { createHash } from 'node:crypto';
import { isAbsolute, resolve } from 'node:path';
import { QaGenerationRefused, assertQaGenerationPath, qaGenerationId, qaGenerationPaths, readQaGenerationScope } from './qa-generation-paths.js';
import type { QaGenerationScope } from './qa-generation-paths.js';
import { queuePathOf } from './chat-queue-identity.js';

export const QA_MIGRATION_LIMITS = Object.freeze({ metadataBytes: 1024 * 1024, chunkBytes: 1024 * 1024, chunks: 4096, itemsPerChunk: 1024, sources: 256, writersPerSource: 1024 });
export interface QaManifestChunk { readonly name: string; readonly sha256: string; readonly bytes: number; readonly items: number }
export interface QaMigrationManifest { readonly chunks: readonly QaManifestChunk[]; readonly items: number; readonly bytes: number }
export interface QaMigrationItem {
  readonly key: string; readonly source: string; readonly destination: string; readonly sha256: string; readonly bytes: number;
  readonly disposition: 'held' | 'read-only';
}
export interface QaMigrationSource {
  readonly repoKey: string; readonly workspaceRoot: string; readonly globalStorageRoot: string; readonly queuePath: string;
  readonly schemaVersion: number; readonly dataVersion: number; readonly logicalHash: string; readonly nativeDomain: string;
  readonly writers: readonly { readonly pid: number; readonly startedAt: string | null; readonly state: 'present' | 'absent' | 'unknown' }[];
}
export interface QaGenerationDescriptor { readonly version: 1; readonly repoKey: string; readonly generationId: string; readonly releaseHash: string }
export interface QaGenerationPointer {
  readonly version: 1; readonly repoKey: string; readonly migrationId: string; readonly generationId: string; readonly journalHash: string;
}
export type QaMigrationStage = 'discovered' | 'backed-up' | 'staged' | 'source-retired' | 'published' | 'verified' | 'aborted';
export interface QaMigrationJournal {
  readonly version: 1; readonly migrationId: string; readonly destination: QaGenerationDescriptor;
  readonly sources: readonly QaMigrationSource[]; readonly manifest: QaMigrationManifest; readonly stage: QaMigrationStage;
  readonly stageReceipt: string | null; readonly retirementReceipt: string | null;
  readonly publicationReceipt: string | null; readonly abortProof: string | null;
}
type RecordValue = Record<string, unknown>;
const refused = (): never => { throw new QaGenerationRefused(); };
const hash = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const repoKey = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{16}$/.test(v);
const integer = (v: unknown, max = Number.MAX_SAFE_INTEGER): v is number => Number.isSafeInteger(v) && Number(v) >= 0 && Number(v) <= max;
const text = (v: unknown, max = 4096): v is string => typeof v === 'string' && v.length > 0 && Buffer.byteLength(v) <= max && !v.includes('\0');
const path = (v: unknown): v is string => text(v) && isAbsolute(v) && resolve(v) === v;
// Storage-relative item names, never executable filesystem roots. Actual native
// no-symlink/ownership verification is still required when staging files.
const itemPath = (v: unknown): v is string => text(v) && !isAbsolute(v) && !/[\\\x00-\x1f]/.test(v) && v.split('/').every(part => part !== '' && part !== '.' && part !== '..');
function record(v: unknown, keys: string): RecordValue {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).sort().join(',') !== keys.split(',').sort().join(',')) return refused();
  return v as RecordValue;
}
function list(v: unknown, max: number): unknown[] { if (!Array.isArray(v) || v.length > max) return refused(); return v; }
function parse(raw: string, limit = QA_MIGRATION_LIMITS.metadataBytes): unknown {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > limit) return refused();
  try {
    const value: unknown = JSON.parse(raw);
    // Private writer format is compact JSON. Round trip also rejects duplicate
    // object keys, alternative numeric spellings and ambiguous encodings.
    if (JSON.stringify(value) !== raw) return refused();
    return value;
  } catch { return refused(); }
}
function freeze<T>(v: T): T {
  if (v && typeof v === 'object') { for (const x of Object.values(v)) freeze(x); Object.freeze(v); }
  return v;
}
function descriptor(v: unknown, scope: QaGenerationScope): QaGenerationDescriptor {
  const r = record(v, 'version,repoKey,generationId,releaseHash');
  if (r['version'] !== 1 || r['repoKey'] !== readQaGenerationScope(scope).repoKey || !qaGenerationId(r['generationId']) || !hash(r['releaseHash'])) return refused();
  qaGenerationPaths(scope, r['generationId']);
  return r as unknown as QaGenerationDescriptor;
}
export function parseQaGenerationPointer(raw: string, scope: QaGenerationScope): QaGenerationPointer {
  const r = record(parse(raw), 'version,repoKey,migrationId,generationId,journalHash');
  if (r['version'] !== 1 || r['repoKey'] !== readQaGenerationScope(scope).repoKey || !qaGenerationId(r['migrationId']) || !qaGenerationId(r['generationId']) || !hash(r['journalHash'])) return refused();
  qaGenerationPaths(scope, r['generationId']);
  return freeze(r as unknown as QaGenerationPointer);
}
function manifest(v: unknown): QaMigrationManifest {
  const r = record(v, 'chunks,items,bytes'), chunks = list(r['chunks'], QA_MIGRATION_LIMITS.chunks), names = new Set<string>();
  let items = 0, bytes = 0;
  for (const chunk of chunks) {
    const c = record(chunk, 'name,sha256,bytes,items');
    if (!hash(c['sha256']) || c['name'] !== `${c['sha256']}.json` || names.has(String(c['name'])) || !integer(c['bytes'], QA_MIGRATION_LIMITS.chunkBytes) || c['bytes'] === 0 || !integer(c['items'], QA_MIGRATION_LIMITS.itemsPerChunk) || c['items'] === 0) return refused();
    names.add(String(c['name'])); items += c['items']; bytes += c['bytes'];
  }
  if (!integer(r['items']) || !integer(r['bytes']) || items !== r['items'] || bytes !== r['bytes']) return refused();
  return r as unknown as QaMigrationManifest;
}
export function parseQaMigrationJournal(raw: string, scope: QaGenerationScope, sourceScopes: readonly QaGenerationScope[] = [scope]): QaMigrationJournal {
  const r = record(parse(raw), 'version,migrationId,destination,sources,manifest,stage,stageReceipt,retirementReceipt,publicationReceipt,abortProof');
  if (r['version'] !== 1 || !qaGenerationId(r['migrationId'])) return refused();
  descriptor(r['destination'], scope); manifest(r['manifest']);
  if (!sourceScopes.length || sourceScopes.length > QA_MIGRATION_LIMITS.sources) return refused();
  // A caller may supply captured native footprints, never serialized source
  // roots. This allow-set proves identity, not historical discovery completeness.
  const allowed = sourceScopes.map(token => readQaGenerationScope(token));
  const sources = list(r['sources'], QA_MIGRATION_LIMITS.sources); if (!sources.length) return refused();
  const queues = new Set<string>();
  for (const source of sources) {
    const s = record(source, 'repoKey,workspaceRoot,globalStorageRoot,queuePath,schemaVersion,dataVersion,logicalHash,nativeDomain,writers');
    if (!repoKey(s['repoKey']) || !path(s['workspaceRoot']) || !path(s['globalStorageRoot']) || !path(s['queuePath']) || !integer(s['schemaVersion']) || !integer(s['dataVersion']) || !hash(s['logicalHash']) || !text(s['nativeDomain'])) return refused();
    if (!allowed.some(n => s['repoKey'] === n.repoKey && s['workspaceRoot'] === n.workspaceRoot && s['globalStorageRoot'] === n.globalStorageRoot && s['queuePath'] === queuePathOf(n.insrcHome, n.repoKey))) return refused();
    assertQaGenerationPath(s['queuePath']);
    const identity = JSON.stringify([s['queuePath'], s['workspaceRoot'], s['globalStorageRoot']]); if (queues.has(identity)) return refused(); queues.add(identity);
    for (const writer of list(s['writers'], QA_MIGRATION_LIMITS.writersPerSource)) {
      const w = record(writer, 'pid,startedAt,state');
      if (!integer(w['pid']) || w['pid'] === 0 || !(w['startedAt'] === null || text(w['startedAt'], 256)) || typeof w['state'] !== 'string' || !['present','absent','unknown'].includes(w['state'])) return refused();
    }
  }
  const stages = ['discovered','backed-up','staged','source-retired','published','verified'];
  if (typeof r['stage'] !== 'string') return refused();
  const stage = r['stage'], index = stages.indexOf(stage);
  if (index < 0 && stage !== 'aborted') return refused();
  for (const field of ['stageReceipt','retirementReceipt','publicationReceipt','abortProof']) if (r[field] !== null && !hash(r[field])) return refused();
  if (stage === 'aborted') {
    if (!hash(r['abortProof']) || r['retirementReceipt'] !== null || r['publicationReceipt'] !== null) return refused();
  } else {
    if (r['abortProof'] !== null || (index >= 2) !== hash(r['stageReceipt']) || (index >= 3) !== hash(r['retirementReceipt']) || (index >= 4) !== hash(r['publicationReceipt'])) return refused();
  }
  return freeze(r as unknown as QaMigrationJournal);
}

/** Verify streamed chunks one at a time. The caller must exhaust this iterator
 * before treating its import as complete. No missing tail is silently accepted. */
export async function* readQaMigrationManifest(manifestValue: QaMigrationManifest, read: (chunk: QaManifestChunk) => Promise<string>): AsyncGenerator<readonly QaMigrationItem[]> {
  const checked = manifest(manifestValue);
  const m = freeze({ ...checked, chunks: checked.chunks.map(chunk => ({ ...chunk })) });
  for (const chunk of m.chunks) {
    const raw = await read(chunk);
    if (typeof raw !== 'string' || Buffer.byteLength(raw) !== chunk.bytes || createHash('sha256').update(raw).digest('hex') !== chunk.sha256) return refused();
    const r = record(parse(raw, QA_MIGRATION_LIMITS.chunkBytes), 'version,items'); if (r['version'] !== 1) return refused();
    const items = list(r['items'], QA_MIGRATION_LIMITS.itemsPerChunk); if (items.length !== chunk.items) return refused();
    const keys = new Set<string>();
    for (const item of items) {
      const i = record(item, 'key,source,destination,sha256,bytes,disposition');
      if (!text(i['key']) || keys.has(i['key']) || !itemPath(i['source']) || !itemPath(i['destination']) || !hash(i['sha256']) || !integer(i['bytes']) || typeof i['disposition'] !== 'string' || !['held','read-only'].includes(i['disposition'])) return refused();
      keys.add(i['key']);
    }
    yield freeze(items as unknown as QaMigrationItem[]);
  }
}

/** Read-only metadata selection, NOT permission to open a writer. Native host
 * code must supply inspected source state and independently verify publication,
 * stage contents, birth and release approval before any use of an active result. */
export function selectQaGenerationMetadata(scope: QaGenerationScope, input: {
  pointer: string | undefined; journal: string | undefined; sourceState: 'unretired' | 'retired' | 'unknown';
  sourceScopes?: readonly QaGenerationScope[] | undefined;
}): { readonly kind: 'legacy' } | { readonly kind: 'resume' } | { readonly kind: 'candidate'; readonly journal: QaMigrationJournal } {
  readQaGenerationScope(scope);
  if (input.pointer === undefined) return { kind: input.sourceState === 'unretired' && input.journal === undefined ? 'legacy' : 'resume' };
  try {
    const pointer = parseQaGenerationPointer(input.pointer, scope);
    if (input.journal === undefined || createHash('sha256').update(input.journal).digest('hex') !== pointer.journalHash || input.sourceState !== 'retired') return { kind: 'resume' };
    const journal = parseQaMigrationJournal(input.journal, scope, input.sourceScopes);
    if (!['published','verified'].includes(journal.stage) || journal.migrationId !== pointer.migrationId || journal.destination.generationId !== pointer.generationId) return { kind: 'resume' };
    return { kind: 'candidate', journal };
  } catch { return { kind: 'resume' }; }
}

/** S002 sc3 transport. The private semantic projection retains full saved text;
 * these cards are bounded presentation, never authority to open/delete a file. */
import { HOME_SCRATCHPAD_SCOPE, isScratchpadId, type ScratchpadRef } from './scratchpad-identity.js';

export const SCRATCHPAD_LIST_CAPABILITIES = Object.freeze({
  protocolVersion: 1, acceptedVersions: Object.freeze([1] as const), maxNoteBytes: 1_048_576,
  maxQueryBytes: 512, menuLimit: 10, panelLimit: 20, titleDisplayCharacters: 128,
  previewDisplayLines: 3, previewPrefixBytes: 16_384, maxResponseBytes: 2_097_152,
} as const);
export type ScratchpadListCapabilities = typeof SCRATCHPAD_LIST_CAPABILITIES;
export const SCRATCHPAD_LIST_METHODS = Object.freeze({
  capabilities: 'scratchpad.list.capabilities', query: 'scratchpad.list.query',
  reconcile: 'scratchpad.list.reconcile', cancel: 'scratchpad.list.cancel',
} as const);
export type ScratchpadListQueryRequest = { readonly protocolVersion: 1; readonly requestId: string } & (
  { readonly surface: 'menu'; readonly limit: 10 } |
  { readonly surface: 'panel'; readonly limit: 20; readonly search?: string | undefined }
);
export interface ScratchpadListCard {
  readonly ref: ScratchpadRef;
  readonly titleDisplay: string;
  readonly titleTruncated: boolean;
  readonly previewText: string;
  readonly previewTruncated: boolean;
  readonly mtime: number;
  readonly size: number;
  readonly sourceDigest: string;
}
export type ScratchpadListStatus = 'ready' | 'indexing' | 'degraded';
export type ScratchpadListIssue = 'unreadable' | 'unsafe' | 'invalid-utf8' | 'oversized' | 'changed-during-read';
interface Generation {
  readonly protocolVersion: 1;
  readonly requestId: string;
  readonly indexEpoch: string;
  readonly generation: number;
  readonly status: ScratchpadListStatus;
}
export interface ScratchpadListResult extends Generation {
  readonly complete: boolean;
  readonly entries: readonly ScratchpadListCard[];
  readonly totalMatches: number;
  readonly totalNotes: number;
  readonly unavailableCount: number;
  readonly reconciledAt: number;
  readonly issueCounts: Readonly<Partial<Record<ScratchpadListIssue, number>>>;
}
export interface ScratchpadListReconcileRequest {
  readonly protocolVersion: 1;
  readonly requestId: string;
  readonly refs?: readonly ScratchpadRef[] | undefined;
}
export type ScratchpadListReconcileResult = Generation;
export interface ScratchpadListCancelRequest { readonly protocolVersion: 1; readonly requestId: string }
export interface ScratchpadListCancelResult extends ScratchpadListCancelRequest { readonly cancelled: boolean }
export type ScratchpadListErrorCode = 'InvalidParams' | 'UnsupportedVersion' | 'IndexUnavailable' | 'QueryTimedOut' | 'QueryCancelled' | 'Busy';
export interface ScratchpadListError { readonly code: ScratchpadListErrorCode; readonly message: string }
export interface ScratchpadListReadModel {
  capabilities(): Promise<ScratchpadListCapabilities>;
  query(input: ScratchpadListQueryRequest): Promise<ScratchpadListResult>;
  reconcile(input: ScratchpadListReconcileRequest): Promise<ScratchpadListReconcileResult>;
  cancel(input: ScratchpadListCancelRequest): Promise<ScratchpadListCancelResult>;
}

const encoder = new TextEncoder();
export const scratchpadUtf8Bytes = (value: string): number => encoder.encode(value).byteLength;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const keys = (value: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []): boolean =>
  required.every(key => Object.hasOwn(value, key)) && Object.keys(value).every(key => required.includes(key) || optional.includes(key));
const count = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const time = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const requestId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
const text = (value: unknown, maxBytes: number): value is string => typeof value === 'string' && value.length <= maxBytes &&
  !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(value) && scratchpadUtf8Bytes(value) <= maxBytes;
const header = (value: Record<string, unknown>): boolean => value.protocolVersion === 1 && requestId(value.requestId);
const status = (value: unknown): value is ScratchpadListStatus => value === 'ready' || value === 'indexing' || value === 'degraded';
const epoch = (value: unknown): boolean => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);
const generation = (value: Record<string, unknown>): boolean => header(value) && epoch(value.indexEpoch) && count(value.generation) && status(value.status);
const ref = (value: unknown): value is ScratchpadRef => record(value) && keys(value, ['repo', 'stableId']) &&
  value.repo === HOME_SCRATCHPAD_SCOPE && isScratchpadId(value.stableId);
const issues: readonly ScratchpadListIssue[] = ['unreadable', 'unsafe', 'invalid-utf8', 'oversized', 'changed-during-read'];
const generationKeys = ['protocolVersion', 'requestId', 'indexEpoch', 'generation', 'status'];

/** Validate the actual JSON encoding, including escape expansion. */
export function scratchpadListEncodedWithin(value: unknown): boolean {
  try { const encoded = JSON.stringify(value); return encoded !== undefined && scratchpadUtf8Bytes(encoded) <= SCRATCHPAD_LIST_CAPABILITIES.maxResponseBytes; }
  catch { return false; }
}

export function parseScratchpadListQuery(value: unknown): ScratchpadListQueryRequest | undefined {
  if (!record(value) || !header(value)) return undefined;
  if (value.surface === 'menu') return keys(value, ['protocolVersion', 'requestId', 'surface', 'limit']) && value.limit === 10 ? value as ScratchpadListQueryRequest : undefined;
  if (value.surface !== 'panel' || value.limit !== 20 || !keys(value, ['protocolVersion', 'requestId', 'surface', 'limit'], ['search'])) return undefined;
  if (Object.hasOwn(value, 'search') && (!text(value.search, 512) || value.search.normalize('NFKC').trim().split(/\s+/u).filter(Boolean).length > 16)) return undefined;
  return value as ScratchpadListQueryRequest;
}

export function parseScratchpadListReconcile(value: unknown): ScratchpadListReconcileRequest | undefined {
  if (!record(value) || !header(value) || !keys(value, ['protocolVersion', 'requestId'], ['refs'])) return undefined;
  if (Object.hasOwn(value, 'refs')) {
    if (!Array.isArray(value.refs) || value.refs.length < 1 || value.refs.length > 20 || !Array.from(value.refs).every(ref)) return undefined;
    if (new Set(value.refs.map((item: ScratchpadRef) => item.stableId)).size !== value.refs.length) return undefined;
  }
  return value as unknown as ScratchpadListReconcileRequest;
}

export function parseScratchpadListCancel(value: unknown): ScratchpadListCancelRequest | undefined {
  return record(value) && header(value) && keys(value, ['protocolVersion', 'requestId']) ? value as unknown as ScratchpadListCancelRequest : undefined;
}

export function parseScratchpadListCapabilitiesRequest(value: unknown): Record<string, never> | undefined {
  return value === undefined || record(value) && keys(value, []) ? {} : undefined;
}

export function parseScratchpadListCapabilities(value: unknown): ScratchpadListCapabilities | undefined {
  if (!record(value) || !keys(value, Object.keys(SCRATCHPAD_LIST_CAPABILITIES))) return undefined;
  for (const [key, expected] of Object.entries(SCRATCHPAD_LIST_CAPABILITIES)) {
    if (key === 'acceptedVersions') { if (!Array.isArray(value[key]) || value[key].length !== 1 || value[key][0] !== 1) return undefined; }
    else if (value[key] !== expected) return undefined;
  }
  return value as unknown as ScratchpadListCapabilities;
}

function card(value: unknown): value is ScratchpadListCard {
  if (!record(value) || !keys(value, ['ref', 'titleDisplay', 'titleTruncated', 'previewText', 'previewTruncated', 'mtime', 'size', 'sourceDigest']) || !ref(value.ref) ||
      !text(value.titleDisplay, 512) || !text(value.previewText, 16_384) || typeof value.titleTruncated !== 'boolean' || typeof value.previewTruncated !== 'boolean' ||
      !time(value.mtime) || !count(value.size) || value.size > SCRATCHPAD_LIST_CAPABILITIES.maxNoteBytes || typeof value.sourceDigest !== 'string' || !/^[a-f0-9]{64}$/.test(value.sourceDigest)) return false;
  const length = Array.from(value.titleDisplay).length;
  return length <= 128 && (!value.titleTruncated || length === 128 && value.titleDisplay.endsWith('…'));
}

/** Request context binds surface/limit and requestId; epoch freshness is the adapter's job. */
export function parseScratchpadListResult(value: unknown, request: ScratchpadListQueryRequest): ScratchpadListResult | undefined {
  if (!record(value) || !generation(value) || !keys(value, [...generationKeys, 'complete', 'entries', 'totalMatches', 'totalNotes', 'unavailableCount', 'reconciledAt', 'issueCounts']) ||
      !parseScratchpadListQuery(request) || value.requestId !== request.requestId || typeof value.complete !== 'boolean' ||
      !count(value.totalMatches) || !count(value.totalNotes) || !count(value.unavailableCount) || !time(value.reconciledAt) ||
      value.unavailableCount > value.totalNotes || value.totalMatches > value.totalNotes - value.unavailableCount ||
      !Array.isArray(value.entries) || value.entries.length > request.limit || value.entries.length > value.totalMatches || !Array.from(value.entries).every(card) ||
      !record(value.issueCounts) || !keys(value.issueCounts, [], issues)) return undefined;
  if (value.status === 'ready' && value.unavailableCount !== 0 || value.complete !== (value.status === 'ready' && value.unavailableCount === 0)) return undefined;
  let unavailable = 0;
  for (const amount of Object.values(value.issueCounts)) { if (!count(amount)) return undefined; unavailable += amount; }
  if (!Number.isSafeInteger(unavailable) || unavailable !== value.unavailableCount || new Set(value.entries.map((item: ScratchpadListCard) => item.ref.stableId)).size !== value.entries.length || !scratchpadListEncodedWithin(value)) return undefined;
  return value as unknown as ScratchpadListResult;
}

export function parseScratchpadListReconcileResult(value: unknown, request: ScratchpadListReconcileRequest): ScratchpadListReconcileResult | undefined {
  return record(value) && generation(value) && keys(value, generationKeys) && parseScratchpadListReconcile(request) && value.requestId === request.requestId ? value as unknown as ScratchpadListReconcileResult : undefined;
}

export function parseScratchpadListCancelResult(value: unknown, request: ScratchpadListCancelRequest): ScratchpadListCancelResult | undefined {
  return record(value) && header(value) && keys(value, ['protocolVersion', 'requestId', 'cancelled']) && typeof value.cancelled === 'boolean' &&
    parseScratchpadListCancel(request) && value.requestId === request.requestId ? value as unknown as ScratchpadListCancelResult : undefined;
}

export function parseScratchpadListError(value: unknown): ScratchpadListError | undefined {
  return record(value) && keys(value, ['code', 'message']) && typeof value.code === 'string' &&
    ['InvalidParams', 'UnsupportedVersion', 'IndexUnavailable', 'QueryTimedOut', 'QueryCancelled', 'Busy'].includes(value.code) && text(value.message, 1024) ? value as unknown as ScratchpadListError : undefined;
}

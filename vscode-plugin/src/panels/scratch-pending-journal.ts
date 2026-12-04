/** Private, recovery-only v2 contracts. Production activation requires the native
 * capability handshake; neither a frame nor a durable receipt authorizes apply. */
import { SCRATCH_MESSAGE_BYTES, SCRATCH_NOTE_BYTES, scratchEditId, scratchUtf8Bytes, parseScratchEditorMessage, type ScratchDraftProposal } from './scratch-editor-protocol.js';

export const SCRATCH_JOURNAL_VERSION = 2;
export const SCRATCH_JOURNAL_BYTES = 8 * 1_048_576;
export const SCRATCH_JOURNAL_STEPS = 1024;
export const SCRATCH_JOURNAL_DEPTH = 64;
export type ScratchJournalJson = null | boolean | number | string | readonly ScratchJournalJson[] | { readonly [key: string]: ScratchJournalJson };
export interface ScratchJournalIdentity {
  readonly schemaVersion: 2;
  readonly documentUri: string;
  readonly windowSessionId: string;
  readonly paneSessionId: string;
  readonly epoch: string;
  readonly codecFingerprint: string;
  readonly baseVersion: number;
  readonly baseDigest: string;
}
export interface ScratchJournalHeader extends ScratchJournalIdentity {
  readonly type: 'journal-open';
  readonly startSeq: number;
  readonly markdown: string;
}
export interface ScratchJournalFrame extends ScratchJournalIdentity {
  readonly type: 'journal-frame';
  readonly fromSeq: number;
  readonly toSeq: number;
  readonly editId: string;
  readonly steps: readonly { readonly [key: string]: ScratchJournalJson }[];
}
export interface ScratchJournalReceipt extends ScratchJournalIdentity {
  readonly type: 'journal-receipt';
  readonly durableThroughSeq: number;
}
export interface ScratchJournalCheckpoint extends ScratchJournalIdentity {
  readonly type: 'journal-checkpoint';
  readonly admissionVersion: number;
  readonly admissionDigest: string;
  readonly draftSeq: number;
  readonly editId: string;
}
export interface ScratchJournalCapability {
  readonly type: 'journal-capability';
  readonly schemaVersion: 2;
  readonly documentUri: string;
  readonly windowSessionId: string;
  readonly paneSessionId: string;
  readonly codecFingerprint: string;
}
const identityKeys = ['schemaVersion', 'documentUri', 'windowSessionId', 'paneSessionId', 'epoch', 'codecFingerprint', 'baseVersion', 'baseDigest'] as const;
const token = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const digest = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const count = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const record = (value: unknown): value is Record<string, ScratchJournalJson> => value !== null && typeof value === 'object' && !Array.isArray(value);
function uri(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > 16_384) return false;
  try { const parsed = new URL(value); return parsed.protocol === 'file:' && !parsed.search && !parsed.hash && !parsed.username && !parsed.password && parsed.href === value; }
  catch { return false; }
}
function keys(value: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []): boolean {
  return required.every(key => Object.hasOwn(value, key)) && Object.keys(value).every(key => required.includes(key) || optional.includes(key));
}
/** Canonical immutable JSON; reject cycles, accessors, prototypes, sparse arrays,
 * invalid UTF16, excessive depth/bytes before trusting any nested Step payload.
 * Only the changed payload is visited, never a full live editor document. */
function boundedJson(value: unknown, byteLimit = SCRATCH_MESSAGE_BYTES): ScratchJournalJson | undefined {
  let bytes = 0;
  const path = new Set<object>();
  const charge = (text: string): void => { bytes += scratchUtf8Bytes(text); if (bytes > byteLimit) throw new Error('Journal byte limit'); };
  const copy = (item: unknown, depth: number): ScratchJournalJson => {
    if (depth > SCRATCH_JOURNAL_DEPTH) throw new Error('Journal depth limit');
    if (item === null || typeof item === 'boolean' || typeof item === 'number' && Number.isFinite(item)) { charge(JSON.stringify(item)); return item; }
    if (typeof item === 'string') {
      if (item.length > byteLimit || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(item)) throw new Error('Invalid journal string');
      charge(JSON.stringify(item)); return item;
    }
    if (!item || typeof item !== 'object' || path.has(item)) throw new Error('Invalid journal JSON');
    const array = Array.isArray(item), proto = Object.getPrototypeOf(item);
    if (array ? proto !== Array.prototype : proto !== Object.prototype && proto !== null) throw new Error('Invalid journal prototype');
    const descriptors = Object.getOwnPropertyDescriptors(item), names = Reflect.ownKeys(descriptors);
    if (names.some(name => typeof name !== 'string' || !('value' in descriptors[name]!) || !descriptors[name]!.enumerable && !(array && name === 'length'))) throw new Error('Invalid journal fields');
    path.add(item); charge('[]');
    let result: ScratchJournalJson;
    if (array) {
      if (item.length > byteLimit || names.length !== item.length + 1) throw new Error('Invalid journal array');
      const items: ScratchJournalJson[] = [];
      for (let i = 0; i < item.length; i++) { if (!Object.hasOwn(descriptors, String(i))) throw new Error('Sparse journal array'); if (i) charge(','); items.push(copy(descriptors[String(i)]!.value, depth + 1)); }
      result = Object.freeze(items);
    } else {
      const fields: Record<string, ScratchJournalJson> = Object.create(null);
      for (const [i, name] of (names as string[]).sort().entries()) { if (i) charge(','); charge(JSON.stringify(name) + ':'); fields[name] = copy(descriptors[name]!.value, depth + 1); }
      result = Object.freeze(fields);
    }
    path.delete(item); return result;
  };
  try { return copy(value, 0); } catch { return undefined; }
}
function identity(value: Record<string, ScratchJournalJson>): boolean {
  return value.schemaVersion === 2 && uri(value.documentUri) && token(value.windowSessionId) && token(value.paneSessionId) && token(value.epoch) && digest(value.codecFingerprint) && count(value.baseVersion) && value.baseVersion > 0 && digest(value.baseDigest);
}
export function sameScratchJournalIdentity(a: ScratchJournalIdentity, b: ScratchJournalIdentity): boolean { return identityKeys.every(key => a[key] === b[key]); }
export function parseScratchJournalCapability(value: unknown): ScratchJournalCapability | undefined {
  const m = boundedJson(value);
  return record(m) && keys(m, ['type','schemaVersion','documentUri','windowSessionId','paneSessionId','codecFingerprint']) && m.type === 'journal-capability' && m.schemaVersion === 2 && uri(m.documentUri) && token(m.windowSessionId) && token(m.paneSessionId) && digest(m.codecFingerprint) ? m as unknown as ScratchJournalCapability : undefined;
}
export function parseScratchJournalHeader(value: unknown): ScratchJournalHeader | undefined {
  const m = boundedJson(value);
  return record(m) && keys(m, [...identityKeys, 'type','startSeq','markdown']) && m.type === 'journal-open' && identity(m) && count(m.startSeq) && typeof m.markdown === 'string' && scratchUtf8Bytes(m.markdown) <= SCRATCH_NOTE_BYTES ? m as unknown as ScratchJournalHeader : undefined;
}
const stepFields: Readonly<Record<string, { required: readonly string[]; optional?: readonly string[] }>> = {
  replace: { required: ['from','to'], optional: ['slice','structure'] },
  replaceAround: { required: ['from','to','gapFrom','gapTo','insert'], optional: ['slice','structure'] },
  addMark: { required: ['from','to','mark'] }, removeMark: { required: ['from','to','mark'] },
  addNodeMark: { required: ['pos','mark'] }, removeNodeMark: { required: ['pos','mark'] },
  attr: { required: ['pos','attr','value'] }, docAttr: { required: ['attr','value'] },
};
function step(value: ScratchJournalJson): boolean {
  if (!record(value) || typeof value.stepType !== 'string' || !Object.hasOwn(stepFields, value.stepType)) return false;
  const shape = stepFields[value.stepType]!;
  if (!keys(value, ['stepType', ...shape.required], shape.optional)) return false;
  for (const key of ['from','to','gapFrom','gapTo','insert','pos']) if (Object.hasOwn(value,key) && !count(value[key])) return false;
  if (count(value.from) && count(value.to) && value.from > value.to) return false;
  if (value.stepType === 'replaceAround' && !(Number(value.from) <= Number(value.gapFrom) && Number(value.gapFrom) <= Number(value.gapTo) && Number(value.gapTo) <= Number(value.to))) return false;
  if (value.structure !== undefined && typeof value.structure !== 'boolean') return false;
  if (value.slice !== undefined && !record(value.slice)) return false;
  if (value.mark !== undefined && (!record(value.mark) || typeof value.mark.type !== 'string' || !value.mark.type)) return false;
  return value.attr === undefined || typeof value.attr === 'string' && value.attr.length > 0 && value.attr.length <= 128;
}
export function parseScratchJournalFrame(value: unknown): ScratchJournalFrame | undefined {
  const m = boundedJson(value);
  return record(m) && keys(m, [...identityKeys, 'type','fromSeq','toSeq','editId','steps']) && m.type === 'journal-frame' && identity(m) && count(m.fromSeq) && count(m.toSeq) && m.toSeq === m.fromSeq + 1 && m.editId === scratchEditId(m.toSeq) && Array.isArray(m.steps) && m.steps.length > 0 && m.steps.length <= SCRATCH_JOURNAL_STEPS && m.steps.every(step) ? m as unknown as ScratchJournalFrame : undefined;
}
export function parseScratchJournalReceipt(value: unknown): ScratchJournalReceipt | undefined {
  const m = boundedJson(value);
  return record(m) && keys(m, [...identityKeys, 'type','durableThroughSeq']) && m.type === 'journal-receipt' && identity(m) && count(m.durableThroughSeq) ? m as unknown as ScratchJournalReceipt : undefined;
}
export function parseScratchJournalCheckpoint(value: unknown): ScratchJournalCheckpoint | undefined {
  const m = boundedJson(value);
  return record(m) && keys(m, [...identityKeys, 'type','draftSeq','editId','admissionVersion','admissionDigest']) && count(m.admissionVersion) && m.admissionVersion > 0 && digest(m.admissionDigest) && m.type === 'journal-checkpoint' && identity(m) && count(m.draftSeq) && m.draftSeq > 0 && m.editId === scratchEditId(m.draftSeq) ? m as unknown as ScratchJournalCheckpoint : undefined;
}
/** Shared contiguous admission for renderer, worker and persistence. Records are
 * immutable; only a caller which has completed durable IO may emit a receipt. */
export class ScratchPendingJournal {
  readonly header: ScratchJournalHeader;
  private readonly frames = new Map<number, { frame: ScratchJournalFrame; json: string }>();
  private bytes: number;
  private sequence: number;
  constructor(value: ScratchJournalHeader) {
    const header = parseScratchJournalHeader(value); if (!header) throw new Error('Invalid pending journal base');
    this.header = header; this.bytes = scratchUtf8Bytes(JSON.stringify(header)); this.sequence = header.startSeq;
  }
  get throughSeq(): number { return this.sequence; }
  get byteLength(): number { return this.bytes; }
  getFrame(sequence: number): ScratchJournalFrame | undefined { return this.frames.get(sequence)?.frame; }
  /** Check bounds/identity without consuming a sequence (e.g. before durable IO). */
  check(value: unknown): 'accepted' | 'duplicate' {
    return this.prepare(value).duplicate ? 'duplicate' : 'accepted';
  }
  private prepare(value: unknown): { frame: ScratchJournalFrame; json: string; bytes: number; duplicate: boolean } {
    const frame = parseScratchJournalFrame(value);
    if (!frame || !sameScratchJournalIdentity(this.header, frame)) throw new Error('Pending journal identity or frame mismatch');
    const json = JSON.stringify(frame), prior = this.frames.get(frame.toSeq);
    if (prior) { if (prior.json !== json) throw new Error('Conflicting pending journal duplicate'); return { frame, json, bytes: 0, duplicate: true }; }
    if (frame.fromSeq !== this.sequence) throw new Error('Pending journal sequence gap');
    const bytes = scratchUtf8Bytes(json); if (this.bytes + bytes > SCRATCH_JOURNAL_BYTES) throw new Error('Pending journal epoch exceeds its byte limit');
    return { frame, json, bytes, duplicate: false };
  }
  admit(value: unknown): 'accepted' | 'duplicate' {
    const { frame, json, bytes, duplicate } = this.prepare(value);
    if (duplicate) return 'duplicate';
    this.frames.set(frame.toSeq, { frame, json }); this.bytes += bytes; this.sequence = frame.toSeq; return 'accepted';
  }
}


export interface ScratchJournalNegotiation {
  readonly type: 'journal-negotiate'; readonly schemaVersion: 2;
  readonly paneSessionId: string; readonly codecFingerprint: string;
}
export interface ScratchJournalDraft {
  readonly type: 'journal-draft'; readonly paneSessionId: string;
  readonly checkpoint: ScratchJournalCheckpoint; readonly draft: ScratchDraftProposal;
}
export function parseScratchJournalNegotiation(value: unknown): ScratchJournalNegotiation | undefined {
  const m=boundedJson(value);
  return record(m)&&keys(m,['type','schemaVersion','paneSessionId','codecFingerprint'])&&m.type==='journal-negotiate'&&m.schemaVersion===2&&token(m.paneSessionId)&&digest(m.codecFingerprint)?m as unknown as ScratchJournalNegotiation:undefined;
}
export function parseScratchJournalDraft(value: unknown): ScratchJournalDraft | undefined {
  const m=boundedJson(value);
  if(!record(m)||!keys(m,['type','paneSessionId','checkpoint','draft'])||m.type!=='journal-draft'||!token(m.paneSessionId)||!record(m.draft)||m.draft.type!=='draft')return;
  const checkpoint=parseScratchJournalCheckpoint(m.checkpoint),draft=parseScratchEditorMessage(m.draft);
  if(!checkpoint||!draft||draft.type!=='draft'||draft.paneSessionId!==m.paneSessionId||checkpoint.paneSessionId!==m.paneSessionId||checkpoint.draftSeq!==draft.draftSeq||checkpoint.editId!==draft.editId||checkpoint.admissionVersion!==draft.baseVersion||checkpoint.admissionDigest!==draft.baseDigest)return;
  return Object.freeze({type:'journal-draft',paneSessionId:m.paneSessionId,checkpoint,draft:Object.freeze({...draft})});
}

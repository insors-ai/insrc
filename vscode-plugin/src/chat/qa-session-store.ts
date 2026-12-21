/** sc4 physical binding. Only this locked port may change canonical Q&A state. */
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { Type, type TProperties } from '@sinclair/typebox';
import { Ajv } from 'ajv';
import { QA_ANSWER_SCHEMA, QA_OUTCOME_SCHEMA, QA_REQUEST_SCHEMA } from '../../../src/shared/chat-qa-schema.js';
import { qaCanonicalJson, validateQaDraftAnswer, validateQaOutcome, validateQaRequest } from '../../../src/shared/chat-qa-validation.js';
import { QaRequestV1 } from '../../../src/shared/chat-qa.js';
import { prepareQaRecovery, readQaRecoveryCommit } from '../../../src/shared/chat-qa-recovery.js';
import type { QaRecoveryCommit } from '../../../src/shared/chat-qa.js';
import type { QaHostMutation, QaHostStore, QaDelivery, QaProducerProof, QaIdentity, QaMemoryContext, QaMutation, QaMutationResult, QaRecord, QaValidationIssue } from '../../../src/shared/chat-qa.js';
import type { SessionFilesFs, SessionPaths } from './session-file-store.js';
import { BACKUP_ROWS_FROM, backupHeadHash, fileDigest, headDigest } from './session-row-backup.js';
import { eachLine, inspectLines } from './session-row-reader.js';
import { hasQaCommittedRows } from './qa-session-rows.js';
import { isSession } from './session-store.js';
import { inspectQaSession, qaIdentityKey, sameQaValue, readQaTranscriptRef } from './qa-session-state.js';
import type { QaSessionInspection, QaSessionScope, QaSessionStateV1, QaSessionStateV2, QaTranscriptRef } from './qa-session-state.js';
import { parseQaProtectedHead } from './qa-session-guards.js';
import { hasQaDurability, publishQaHead, syncQaHead, withQaFileLock, QaStorageRefused, QaPublicationUncertain } from './qa-session-files.js';
import { qaHostWritesAllowed } from './qa-host-admission.js';

export interface QaFileBindingDeps {
  readonly root: string;
  readonly lockRoot?: string | undefined;
  readonly paths: SessionPaths;
  readonly fs: SessionFilesFs;
  readonly context: QaMemoryContext;
  /** Rechecked under the physical lock and immediately before publication. */
  readonly writeGuard?: (() => boolean) | undefined;
}
export interface QaFileBinding extends QaHostStore {
  inspect(): Promise<QaSessionInspection>;
  migrate?(ownershipToken: string): Promise<QaSessionInspection>;
}
type QaState = QaSessionStateV1 | QaSessionStateV2;
type QaInspection = QaSessionInspection<QaState>;
export interface QaRecoveryHistory {
  readonly commands: ReadonlyMap<string, QaRecoveryCommit>;
  readonly attemptIds: readonly string[];
}
export interface QaV2FileBindingDeps extends QaFileBindingDeps {
  readonly newAdmissionsVersion?: 1 | 2 | undefined;
  /** Scoped trusted queue receipts. Browser/model inputs cannot create this capability. */
  readonly recoveryHistory: (identity: QaIdentity) => QaRecoveryHistory;
}
export interface QaV2FileBinding extends QaHostStore {
  inspect(): Promise<QaInspection>;
  migrate(ownershipToken: string): Promise<QaInspection>;
}
const object = <T extends TProperties>(p: T) => Type.Object(p, { additionalProperties: false });
const text = (maxLength = 1024) => Type.String({ minLength: 1, maxLength, pattern: '\\S' });
const revision = Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 1 });
const identitySchema = object({ repoKey: text(), sessionId: text(), originTurnId: text(), requestId: text(), requestHash: Type.String({ pattern: '^[a-f0-9]{64}$' }) });
const targetSchema = object({ identity: identitySchema, expectedRevision: revision, viewGeneration: revision });
const mutationSchema = Type.Union([
  object({ kind: Type.Literal('patch-draft'), target: targetSchema, questionId: text(64), answer: Type.Union([QA_ANSWER_SCHEMA, Type.Null()]), activeQuestionId: text(64) }),
  object({ kind: Type.Literal('resolve'), target: targetSchema, resolutionId: text(256), outcome: QA_OUTCOME_SCHEMA }),
]);
const resolutionId = text(256);
const proofSchema = object({ originTurnId: text(), nativeSessionId: text(), terminalObserved: Type.Boolean(), processExitVerified: Type.Boolean() });
const deliverySchema = Type.Union([
  object({ state: Type.Literal('ready'), resolutionId }),
  object({ state: Type.Literal('launch-intent'), resolutionId, attemptId: text() }),
  object({ state: Type.Literal('running'), resolutionId, attemptId: text(), continuationTurnId: text(), pid: Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }), startedAt: Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }) }),
  object({ state: Type.Literal('completed'), resolutionId, continuationTurnId: text() }),
  object({ state: Type.Literal('blocked'), resolutionId, reason: Type.Union(['delivery-unknown', 'failed', 'unsupported'].map(v => Type.Literal(v))), message: text(8192) }),
]);
const hostSchema = Type.Union([
  object({ kind: Type.Literal('admit'), identity: identitySchema, request: QA_REQUEST_SCHEMA, proof: proofSchema }),
  object({ kind: Type.Literal('activate'), identity: identitySchema, expectedRevision: revision, proof: proofSchema }),
  object({ kind: Type.Literal('delivery-transition'), identity: identitySchema, expectedRevision: revision, resolutionId, next: deliverySchema, ownershipToken: text() }),
]);
const ajv = new Ajv({ strict: true, allErrors: true, coerceTypes: false, useDefaults: false, removeAdditional: false });
const identityShape = ajv.compile<QaIdentity>(identitySchema);
const mutationShape = ajv.compile<QaMutation>(mutationSchema);
const hostShape = ajv.compile<QaHostMutation>(hostSchema);
const clone = <T>(value: T): T => structuredClone(value);
/** Pure schema facts only: never retain a binding, ownership callback or IO proof.
 * Context-bound ports are short lived, so publication can share its already
 * validated bytes with a later inspector. Each load still reads the real head;
 * envelope parsing, committed rows, root/owner and durability checks stay local.
 * Bounds apply only to this optional cache, never to accepted session size. */
const validatedHeads = new Map<string, { text: string; inspection: QaInspection; bytes: number }>();
let validatedHeadBytes = 0;
const MAX_VALIDATED_HEAD_BYTES = 2 * 1024 * 1024;
const MAX_VALIDATED_HEAD_TOTAL_BYTES = 8 * 1024 * 1024;
function recallHead(key: string, text: string): QaInspection | undefined {
  const entry = validatedHeads.get(key);
  if (!entry || entry.text !== text) return undefined;
  validatedHeads.delete(key); validatedHeads.set(key, entry);
  return clone(entry.inspection);
}
function rememberHead(key: string, text: string, inspection: QaInspection): void {
  const previous = validatedHeads.get(key);
  if (previous) { validatedHeadBytes -= previous.bytes; validatedHeads.delete(key); }
  const bytes = Buffer.byteLength(text);
  if (inspection.kind === 'unsupported' || bytes > MAX_VALIDATED_HEAD_BYTES) return;
  validatedHeads.set(key, { text, inspection: clone(inspection), bytes }); validatedHeadBytes += bytes;
  while (validatedHeads.size > 4 || validatedHeadBytes > MAX_VALIDATED_HEAD_TOTAL_BYTES) {
    const first = validatedHeads.keys().next().value;
    if (first === undefined) break;
    validatedHeadBytes -= validatedHeads.get(first)!.bytes; validatedHeads.delete(first);
  }
}

const sameIdentity = (a: QaIdentity, b: QaIdentity) => qaIdentityKey(a) === qaIdentityKey(b) && a.requestHash === b.requestHash;
const success = (record: QaRecord): QaMutationResult => ({ ok: true, record: clone(record), savedRevision: record.revision });
const refuse = (code: Extract<QaMutationResult, { ok: false }>['code'], current?: QaRecord, issues?: readonly QaValidationIssue[]): QaMutationResult =>
  ({ ok: false, code, ...(current ? { current: clone(current) } : {}), ...(issues ? { issues: clone(issues) } : {}) });

/** Same component-wise boundary as sc2: no whole-command 256KiB envelope restriction. */
function copyCommand(input: unknown): unknown {
  if (!input || typeof input !== 'object' || Array.isArray(input) || ![Object.prototype, null].includes(Object.getPrototypeOf(input))) return undefined;
  const keys = Reflect.ownKeys(input);
  if (keys.length > 8) return undefined;
  const result: Record<string, unknown> = Object.create(null);
  for (const k of keys) {
    const p = Object.getOwnPropertyDescriptor(input, k);
    if (typeof k !== 'string' || !p?.enumerable || !('value' in p)) return undefined;
    const json = qaCanonicalJson(p.value);
    if (!json.ok) return undefined;
    result[k] = JSON.parse(json.value);
  }
  return result;
}
function deliveryAllowed(before: QaDelivery, after: QaDelivery): boolean {
  if (before.resolutionId !== after.resolutionId || before.state === 'completed' || before.state === 'blocked' || before.state === 'skipped' || after.state === 'skipped') return false;
  if (after.state === 'blocked') return true;
  if (before.state === 'ready') return after.state === 'launch-intent';
  if (before.state === 'launch-intent') return after.state === 'running' && before.attemptId === after.attemptId;
  return before.state === 'running' && after.state === 'completed' && before.continuationTurnId === after.continuationTurnId;
}
interface Loaded { readonly text: string; readonly head: Record<string, unknown>; readonly inspection: QaInspection }

export function createQaFileBinding(deps: QaFileBindingDeps): QaFileBinding {
  const binding = createBinding(deps, 1);
  return { ...binding, async inspect() {
    const inspection = await binding.inspect();
    if (inspection.kind !== 'supported') return inspection;
    if (inspection.state.version !== 1) throw new QaStorageRefused('unsupported');
    return { ...inspection, state: inspection.state };
  } };
}
/** Explicit opt-in until the queue/wrapper capability integration is qualified. */
export function createQaV2FileBinding(deps: QaV2FileBindingDeps): QaV2FileBinding {
  return createBinding(deps, 2, deps.recoveryHistory, deps.newAdmissionsVersion ?? 2);
}
function createBinding(deps: QaFileBindingDeps, reader: 1 | 2,
  recoveryHistory?: QaV2FileBindingDeps['recoveryHistory'], admissionVersion: 1 | 2 = reader): QaV2FileBinding {
  if (!identityShape(deps.context.identity)) throw new Error('Invalid Q&A file scope.');
  const scope: QaSessionScope = { repoKey: deps.context.identity.repoKey, sessionId: deps.context.identity.sessionId };
  const factsKey = JSON.stringify([deps.paths.head, scope.repoKey, scope.sessionId, reader]);
  let tail: Promise<void> = Promise.resolve(), pending = 0, cached: Loaded | undefined;
  const sameSession = (i: QaIdentity) => i.repoKey === scope.repoKey && i.sessionId === scope.sessionId;
  const owned = (i: QaIdentity, generation: number) => sameSession(i) && sameIdentity(i, deps.context.identity) && generation === deps.context.currentViewGeneration();
  const hostOwned = (i: QaIdentity) => sameSession(i) && sameIdentity(i, deps.context.identity);
  const proofValid = (i: QaIdentity, proof: QaProducerProof) => proof.originTurnId === i.originTurnId && deps.context.verifiesProducer(clone(proof));
  const writable = () => qaHostWritesAllowed(deps.lockRoot) && (deps.writeGuard?.() ?? true);
  const enqueue = <T>(work: () => Promise<T>): Promise<T> => {
    if (pending >= 64) return Promise.reject(new QaStorageRefused('storage'));
    pending++;
    const result = tail.then(work);
    // Keep actual work (not a controller's notification deadline) in this tail.
    tail = result.then(() => undefined, () => { cached = undefined; });
    return result.finally(() => { pending--; });
  };
  const locked = <T>(work: () => T | Promise<T>, eligible?: () => boolean) => enqueue(() => {
    if (eligible && !eligible()) throw new QaStorageRefused('not-owner');
    return withQaFileLock(deps.lockRoot, deps.root, scope.sessionId, work);
  });
  const load = (): Loaded => {
    let text: string | undefined;
    try { text = deps.fs.readText(deps.paths.head); } catch { throw new QaStorageRefused('storage'); }
    if (text === undefined) throw new QaStorageRefused('storage');
    if (cached?.text === text) return cached;
    let head: Record<string, unknown>;
    try {
      head = parseQaProtectedHead(text) as Record<string, unknown>;
      if (!head || head['v'] !== 1 || head['id'] !== scope.sessionId || !isSession({ ...head, transcript: [] }) ||
          typeof head['rows'] !== 'number' || !Number.isSafeInteger(head['rows']) || head['rows'] < 0) throw new Error('invalid');
    } catch { throw new QaStorageRefused('unsupported'); }
    const recalled = recallHead(factsKey, text);
    const inspection = recalled ?? inspectQaSession(head, scope, reader);
    if (!recalled) rememberHead(factsKey, text, inspection);
    cached = { text, head, inspection };
    return cached;
  };
  const checkRows = (loaded: Loaded): void => {
    try {
      if (deps.fs.stat(deps.paths.backup) !== undefined) {
        // The physical lock is held. Only this exact head's backup is recovery
        // authority; a known obsolete sidecar never overrides current rows.
        // The backup is read in chunks; `raw` is its content digest, so "unchanged since" is exact.
        const fs=deps.fs,backupHash=backupHeadHash(fs,deps.paths.backup),raw=fileDigest(fs,deps.paths.backup);
        if(backupHash===undefined||loaded.inspection.kind==='unsupported'||!hasQaDurability(fs)||!writable())throw new QaStorageRefused('storage');
        const previous=backupHash===headDigest(loaded.text);
        const source=previous?deps.paths.backup:deps.paths.rows;
        const inspected=inspectLines((offset,length)=>fs.readBytes(source,offset,length),previous?BACKUP_ROWS_FROM:0);
        if(inspected.tail||inspected.lines<(loaded.head['rows'] as number)||inspected.invalid)throw new QaStorageRefused('storage');
        syncQaHead(fs,deps.paths.head,loaded.text);
        if(previous){
          const temp=`${deps.paths.rows}.${process.pid}.tmp`;let ownedTemp=false;
          try{
            fs.writeExclusive(temp,'');ownedTemp=true;fs.copyRange(deps.paths.backup,temp,BACKUP_ROWS_FROM);fs.syncFile(temp);
            if(!writable()||fs.readText(deps.paths.head)!==loaded.text||fileDigest(fs,deps.paths.backup)!==raw)throw new QaStorageRefused('storage');
            fs.rename(temp,deps.paths.rows);ownedTemp=false;
          }finally{if(ownedTemp)try{fs.remove(temp);}catch{/* retain the authoritative backup */}}
        }
        fs.syncFile(deps.paths.rows);fs.syncDirectory(dirname(deps.paths.rows));
        if(!writable()||fs.readText(deps.paths.head)!==loaded.text||fileDigest(fs,deps.paths.backup)!==raw)throw new QaStorageRefused('storage');
        fs.remove(deps.paths.backup);fs.syncDirectory(dirname(deps.paths.backup));
      }
      if (!hasQaCommittedRows(deps.fs, deps.paths.rows, 0, loaded.head['rows'] as number)) throw new QaStorageRefused('storage');
    } catch { throw new QaStorageRefused('storage'); }
  };
  const recordOf = (loaded: Loaded, identity: QaIdentity) => loaded.inspection.records.find(r => sameIdentity(r.identity, identity));
  const synchronize = (loaded: Loaded): void => {
    checkRows(loaded);
    if (!hasQaDurability(deps.fs)) throw new QaStorageRefused('unsupported');
    if (deps.fs.stat(deps.paths.rows) !== undefined) deps.fs.syncFile(deps.paths.rows);
    // Reopen/retry may encounter a head published before an uncertain final barrier.
    syncQaHead(deps.fs, deps.paths.head, loaded.text);
  };
  const publish = (loaded: Loaded, state: QaState, owns: () => boolean, rows?: number): void => {
    const head = { ...loaded.head, ...(rows === undefined ? {} : { rows }), qaState: state };
    const inspection = inspectQaSession(head, scope, reader);
    if (inspection.kind !== 'supported') throw new QaStorageRefused('unsupported');
    const after = JSON.stringify(head);
    publishQaHead(deps.fs, deps.paths.head, loaded.text, after, {
      rows: deps.fs.stat(deps.paths.rows) === undefined ? [] : [deps.paths.rows], owns,
    });
    rememberHead(factsKey, after, inspection);
    cached = { text: after, head, inspection };
  };
  const withRecords = (loaded: Loaded, records: readonly QaRecord[], newAdmission = false): QaState => {
    const state = loaded.inspection.kind === 'supported' ? loaded.inspection.state : undefined;
    if (newAdmission && state?.version === 1 && admissionVersion === 2) return { version: 2, minimumQaReader: 2, records, recoveryEvents: [] };
    return state ? { ...state, records } : admissionVersion === 2
      ? { version: 2, minimumQaReader: 2, records, recoveryEvents: [] }
      : { version: 1, minimumQaReader: 1, records };
  };
  /** The inspector validates copies; migration/recovery retain the original JSON member order. */
  const originalState = (loaded: Loaded): QaState => {
    if (loaded.inspection.kind !== 'supported') throw new QaStorageRefused('unsupported');
    return loaded.head['qaState'] as QaState;
  };
  const migrate = (loaded: Loaded, owns: () => boolean): Loaded => {
    if (reader !== 2 || loaded.inspection.kind !== 'supported') throw new QaStorageRefused('unsupported');
    synchronize(loaded);
    if (!owns()) throw new QaStorageRefused('not-owner');
    if (loaded.inspection.state.version === 1) {
      publish(loaded, { version: 2, minimumQaReader: 2, records: originalState(loaded).records, recoveryEvents: [] }, owns);
      return load();
    }
    return loaded;
  };
  /** Rows-first admission. A prepublication failure may leave an inert orphan, never a record. */
  const anchor = (loaded: Loaded, record: QaRecord, allowCreate: boolean, owns: () => boolean): number => {
    try {
      synchronize(loaded); // probe native durability before touching rows
      // The rows are read in chunks. A line that is not JSON is torn only when it is the last
      // complete one; a line after it makes it damage in the middle.
      let count = 0, keep = 0, found = false, bad = false;
      const scan = eachLine((offset, length) => deps.fs.readBytes(deps.paths.rows, offset, length), 0, (bytes, at) => {
        if (bad) throw new QaStorageRefused('storage');
        let row: unknown;
        try { row = JSON.parse(bytes.toString('utf8')); }
        catch { bad = true; return; }
        count++; keep = at.byte + at.length + 1;
        if (row && typeof row === 'object' && 'role' in row && row.role === 'qa' && 'identity' in row && identityShape(row.identity) && qaIdentityKey(row.identity) === qaIdentityKey(record.identity)) {
          const reference = readQaTranscriptRef(row, scope);
          if (!reference || !sameIdentity(reference.identity, record.identity) || !sameQaValue(reference.requestSnapshot, record.request)) throw new QaStorageRefused('unsupported');
          if (reference.terminalSnapshot && (!record.terminal || !sameQaValue(reference.terminalSnapshot.response, record.terminal.response))) throw new QaStorageRefused('unsupported');
          found = true;
        }
      });
      if (count < (loaded.head['rows'] as number) || !allowCreate && !found) throw new QaStorageRefused('storage');
      if (!owns()) throw new QaStorageRefused('not-owner');
      if (bad || scan.tail > 0) deps.fs.truncate(deps.paths.rows, keep);
      if (!found) {
        const reference: QaTranscriptRef = { role: 'qa', at: new Date().toISOString(), identity: record.identity, requestSnapshot: record.request };
        deps.fs.appendText(deps.paths.rows, JSON.stringify(reference) + '\n'); count++;
      }
      deps.fs.syncFile!(deps.paths.rows);
      // Persist a newly-created rows directory entry before making the head reference it.
      deps.fs.syncDirectory!(dirname(deps.paths.rows));
      return count;
    } catch (error) {
      try { if (deps.fs.readText(deps.paths.head) !== loaded.text) throw new QaPublicationUncertain(); }
      catch { throw new QaPublicationUncertain(); }
      if (error instanceof QaPublicationUncertain || error instanceof QaStorageRefused) throw error;
      throw new QaStorageRefused('storage');
    }
  };
  const hostMutation = (command: QaHostMutation): Promise<QaMutationResult> => locked(() => {
    if (!hostOwned(command.identity)) return refuse('not-owner');
    if (!writable()) return refuse('storage');
    if (!hasQaDurability(deps.fs)) return refuse('unsupported');
    const loaded = load(); checkRows(loaded);
    if (loaded.inspection.kind === 'unsupported') return refuse('unsupported');
    const current = loaded.inspection.records.find(r => qaIdentityKey(r.identity) === qaIdentityKey(command.identity));
    const owns = () => {
      if (!writable()) throw new QaStorageRefused('storage');
      if (!hostOwned(command.identity)) return false;
      return command.kind === 'delivery-transition' ? deps.context.owns(command.ownershipToken) : proofValid(command.identity, command.proof);
    };
    let next: QaRecord, rows: number | undefined;
    if (command.kind === 'admit') {
      const checked = validateQaRequest(command.request);
      if (!checked.ok) return refuse('invalid', undefined, checked.issues);
      if (command.identity.requestId !== checked.value.id || !proofValid(command.identity, command.proof)) return refuse('not-owner');
      if (current) {
        if (!sameIdentity(current.identity, command.identity) || !sameQaValue(current.request, checked.value)) return refuse('stale');
        anchor(loaded, current, false, owns); synchronize(loaded);
        if (!owns()) return refuse('not-owner');
        return success(current);
      }
      if (loaded.inspection.records.some(r => r.phase !== 'resolved')) return refuse('stale');
      if (createHash('sha256').update(QaRequestV1.canonical(checked.value)).digest('hex') !== command.identity.requestHash) return refuse('not-owner');
      next = { identity: command.identity, request: checked.value, revision: 0, phase: 'preparing', draft: { answers: [], activeQuestionId: checked.value.questions[0]!.id } };
      rows = anchor(loaded, next, true, owns);
    } else {
      if (!current || !sameIdentity(current.identity, command.identity)) return refuse('stale');
      if (current.revision !== command.expectedRevision) return refuse('stale', current);
      if (command.kind === 'activate') {
        if (!command.proof.terminalObserved || !command.proof.processExitVerified || !proofValid(command.identity, command.proof)) return refuse('not-owner', current);
        if (current.phase !== 'preparing') return refuse('invalid', current);
        next = { ...current, phase: 'pending', revision: current.revision + 1 };
      } else {
        if (!deps.context.owns(command.ownershipToken)) return refuse('not-owner', current);
        if (current.phase !== 'resolved' || !current.terminal || !current.delivery || current.terminal.resolutionId !== command.resolutionId || command.next.resolutionId !== command.resolutionId || !deliveryAllowed(current.delivery, command.next)) return refuse('invalid', current);
        next = { ...current, revision: current.revision + 1, delivery: command.next };
      }
    }
    const records = current ? loaded.inspection.records.map(r => r === current ? next : r)
      : [...(loaded.inspection.kind === 'supported' ? originalState(loaded).records : []), next];
    publish(loaded, withRecords(loaded, records, command.kind === 'admit' && !current), owns, rows);
    return success(next);
  }, () => hostOwned(command.identity));
  const mutation = (command: QaMutation): Promise<QaMutationResult> => locked(() => {
    const target = command.target;
    if (!owned(target.identity, target.viewGeneration)) return refuse('not-owner');
    if (!writable()) return refuse('storage');
    if (!hasQaDurability(deps.fs)) return refuse('unsupported');
    const loaded = load();
    checkRows(loaded);
    if (loaded.inspection.kind === 'unsupported') return refuse('unsupported');
    const record = recordOf(loaded, target.identity);
    if (!record) return refuse('stale');
    let next: QaRecord;
    if (command.kind === 'resolve') {
      const checked = validateQaOutcome(record.request, command.outcome);
      if (!checked.ok) return refuse('invalid', record, checked.issues);
      if (record.terminal) {
        if (record.terminal.resolutionId !== command.resolutionId || !sameQaValue(record.terminal.response.outcome, checked.value)) return refuse('stale', record);
        synchronize(loaded);
        if (!owned(target.identity, target.viewGeneration)) return refuse('not-owner');
        return success(record);
      }
      if (record.phase !== 'pending' || target.expectedRevision !== record.revision) return refuse('stale', record);
      if (loaded.inspection.records.some(r => r.terminal?.resolutionId === command.resolutionId)) return refuse('stale', record);
      const response = { version: 1 as const, resolutionId: command.resolutionId, requestId: record.identity.requestId, requestHash: record.identity.requestHash, outcome: checked.value };
      if (!qaCanonicalJson(response).ok) return refuse('invalid', record, [{ property: 'response', code: 'size-limit', message: 'Q&A response exceeds its byte limit.' }]);
      next = { ...record, revision: record.revision + 1, phase: 'resolved', terminal: { resolutionId: command.resolutionId, at: new Date().toISOString(), response }, delivery: { state: 'ready', resolutionId: command.resolutionId } };
    } else {
      if (record.phase !== 'pending' || target.expectedRevision !== record.revision) return refuse('stale', record);
      const question = record.request.questions.find(q => q.id === command.questionId);
      if (!question || !record.request.questions.some(q => q.id === command.activeQuestionId)) return refuse('invalid', record);
      const checked = command.answer === null ? undefined : validateQaDraftAnswer(question, command.answer);
      if (checked && !checked.ok) return refuse('invalid', record, checked.issues);
      const answers = record.draft.answers.filter(a => a.questionId !== question.id);
      if (checked?.ok) answers.push(checked.value);
      if (!qaCanonicalJson(answers).ok) return refuse('invalid', record);
      next = { ...record, revision: record.revision + 1, draft: { answers, activeQuestionId: command.activeQuestionId } };
    }
    const state = withRecords(loaded, loaded.inspection.records.map(r => r === record ? next : r));
    publish(loaded, state, () => { if (!writable()) throw new QaStorageRefused('storage'); return owned(target.identity, target.viewGeneration); });
    return success(next);
  }, () => owned(command.target.identity, command.target.viewGeneration));
  return {
    async migrate(token) {
      if (typeof token !== 'string' || !deps.context.owns(token)) throw new QaStorageRefused('not-owner');
      return locked(() => {
        const owns = () => writable() && sameSession(deps.context.identity) && deps.context.owns(token);
        const loaded = load(); checkRows(loaded);
        return clone(migrate(loaded, owns).inspection);
      }, () => writable() && deps.context.owns(token));
    },
    async inspect() {
      return locked(() => {
        const loaded = load(), inspection = clone(loaded.inspection);
        if (inspection.kind === 'unsupported') return inspection;
        if (!hasQaDurability(deps.fs) || !writable()) return { ...inspection, capability: { supportedVersion: reader, safeToMutate: false, reason: 'storage' } };
        try { synchronize(loaded); }
        catch { return { ...inspection, capability: { supportedVersion: reader, safeToMutate: false, reason: 'storage' } }; }
        return inspection;
      });
    },
    async read(input) {
      const json = qaCanonicalJson(input);
      if (!json.ok) return undefined;
      const identity: QaIdentity = JSON.parse(json.value);
      if (!identityShape(identity) || !sameSession(identity)) return undefined;
      return locked(() => {
        const loaded = load();
        if (loaded.inspection.kind === 'unsupported') throw new QaStorageRefused('unsupported');
        const record = recordOf(loaded, identity);
        if (!record) return undefined;
        synchronize(loaded);
        return clone(record);
      });
    },
    async commitHost(input) {
      const recovery = readQaRecoveryCommit(input);
      if (recovery) {
        if (reader !== 2 || !recoveryHistory) return refuse('unsupported');
        const { request, proof } = recovery;
        const owns = () => writable() && hostOwned(request.identity) && deps.context.owns(proof.ownershipToken);
        try { return await locked(() => {
          if (!owns()) return refuse('not-owner');
          let loaded = load(); checkRows(loaded);
          if (loaded.inspection.kind !== 'supported') return refuse('unsupported');
          const current = recordOf(loaded, request.identity);
          if (!current) return refuse('stale');
          let authorization: unknown, history: QaRecoveryHistory;
          try {
            authorization = deps.context.authorizeRecovery?.(clone(request), clone(proof));
            history = recoveryHistory(clone(request.identity));
          } catch { return refuse('not-owner', current); }
          const events = loaded.inspection.state.version === 2 ? loaded.inspection.state.recoveryEvents : [];
          const result = prepareQaRecovery(current, recovery, authorization, events, loaded.inspection.records, history.commands, history.attemptIds);
          if (!result.ok) return refuse(result.code, current);
          if (!owns()) return refuse('not-owner', current);
          if (!result.event) {
            synchronize(loaded);
            return owns() ? success(current) : refuse('not-owner', current);
          }
          loaded = migrate(loaded, owns);
          const records = originalState(loaded).records.map(r => sameIdentity(r.identity, request.identity)
            ? { ...result.record, identity: r.identity, request: r.request, draft: r.draft,
              ...(r.terminal ? { terminal: r.terminal } : {}) } : r);
          publish(loaded, { version: 2, minimumQaReader: 2, records, recoveryEvents: [...events, result.event] }, owns);
          return success(result.record);
        }, owns); }
        catch (error) { if (error instanceof QaStorageRefused) return refuse(error.reason); throw error; }
      }
      const raw = copyCommand(input);
      if (!hostShape(raw) || !hostShape(input)) return refuse('invalid');
      try { return await hostMutation(raw); }
      catch (error) { if (error instanceof QaStorageRefused) return refuse(error.reason); throw error; }
    },
    async mutate(input) {
      const raw = copyCommand(input);
      if (!mutationShape(raw) || !mutationShape(input)) return refuse('invalid');
      try { return await mutation(raw); }
      catch (error) { if (error instanceof QaStorageRefused) return refuse(error.reason); throw error; }
    },
  };
}

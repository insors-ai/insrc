/** sc4: validated extension-local session state. This module grants no write authority. */
import { createHash } from 'node:crypto';
import { Type, type TProperties } from '@sinclair/typebox';
import { Ajv } from 'ajv';
import { QA_REQUEST_SCHEMA, QA_RESPONSE_SCHEMA, QA_ANSWER_SCHEMA } from '../../../src/shared/chat-qa-schema.js';
import { QaRequestV1, QaOutcome } from '../../../src/shared/chat-qa.js';
import { qaCanonicalJson, validateQaDraftAnswer } from '../../../src/shared/chat-qa-validation.js';
import { readQaRecoveryEvent } from '../../../src/shared/chat-qa-recovery.js';
import type { QaIdentity, QaRecord, QaRequestV1 as Request, QaTerminal } from '../../../src/shared/chat-qa.js';

export interface QaSessionStateV1 { readonly version: 1; readonly minimumQaReader: 1; readonly records: readonly QaRecord[] }
/** Recovery writes require this version; legacy readers must continue refusing it. */
export interface QaSessionStateV2 {
  readonly version: 2; readonly minimumQaReader: 2; readonly records: readonly QaRecord[];
  readonly recoveryEvents: readonly import('../../../src/shared/chat-qa.js').QaRecoveryEvent[];
}
export interface QaSessionExtension { readonly qaState?: QaSessionStateV1 | QaSessionStateV2 | undefined }
export interface QaReadCapability { readonly supportedVersion: 1 | 2; readonly safeToMutate: boolean; readonly reason?: string | undefined }
export interface QaTranscriptRef { readonly role: 'qa'; readonly at: string; readonly identity: QaIdentity; readonly requestSnapshot: Request; readonly terminalSnapshot?: QaTerminal | undefined }
export interface QaSessionScope { readonly repoKey: string; readonly sessionId: string }
export type QaSessionInspection<State = QaSessionStateV1 | QaSessionStateV2> =
  | { readonly kind: 'legacy'; readonly capability: QaReadCapability; readonly records: readonly [] }
  | { readonly kind: 'supported'; readonly capability: QaReadCapability; readonly state: State; readonly records: readonly QaRecord[] }
  | { readonly kind: 'unsupported'; readonly capability: QaReadCapability; readonly records: readonly []; readonly reason: string };

const object = <T extends TProperties>(p: T) => Type.Object(p, { additionalProperties: false });
const text = (maxLength = 1024) => Type.String({ minLength: 1, maxLength, pattern: '\\S' });
const resolutionId = text(256);
const identitySchema = object({ repoKey: text(), sessionId: text(), originTurnId: text(), requestId: text(), requestHash: Type.String({ pattern: '^[a-f0-9]{64}$' }) });
const terminalSchema = object({ resolutionId, at: text(128), response: QA_RESPONSE_SCHEMA });
const deliverySchema = Type.Union([
  object({ state: Type.Literal('ready'), resolutionId }),
  object({ state: Type.Literal('launch-intent'), resolutionId, attemptId: text() }),
  object({ state: Type.Literal('running'), resolutionId, attemptId: text(), continuationTurnId: text(), pid: Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }), startedAt: Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }) }),
  object({ state: Type.Literal('completed'), resolutionId, continuationTurnId: text() }),
  object({ state: Type.Literal('blocked'), resolutionId, reason: Type.Union(['delivery-unknown', 'failed', 'unsupported'].map(v => Type.Literal(v))), message: text(8192) }),
]);
const recordSchema = object({ identity: identitySchema, request: QA_REQUEST_SCHEMA,
  revision: Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
  phase: Type.Union(['preparing', 'pending', 'resolved', 'blocked'].map(v => Type.Literal(v))),
  draft: object({ answers: Type.Array(QA_ANSWER_SCHEMA, { maxItems: 32 }), activeQuestionId: text(64) }),
  terminal: Type.Optional(terminalSchema), delivery: Type.Optional(deliverySchema) });
const ajv = new Ajv({ strict: true, allErrors: true, coerceTypes: false, useDefaults: false, removeAdditional: false });
const recordShape = ajv.compile<QaRecord>(recordSchema);
const recordV2Shape = ajv.compile<QaRecord>(object({ ...recordSchema.properties,
  delivery: Type.Optional(Type.Union([deliverySchema, object({ state: Type.Literal('skipped'), resolutionId, recoveryId: text(256), at: text(128) })])) }));

/** Inspect descriptors before reading values: never invoke getters/toJSON at this boundary. */
function fields(input: unknown, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input) || ![Object.prototype, null].includes(Object.getPrototypeOf(input))) return undefined;
  const keys = Reflect.ownKeys(input);
  if (keys.length > required.length + optional.length) return undefined;
  const out: Record<string, unknown> = Object.create(null);
  for (const key of keys) {
    if (typeof key !== 'string' || !required.includes(key) && !optional.includes(key)) return undefined;
    const d = Object.getOwnPropertyDescriptor(input, key);
    if (!d?.enumerable || !('value' in d) || d.value === undefined) return undefined;
    out[key] = d.value;
  }
  return required.every(key => Object.hasOwn(out, key)) ? out : undefined;
}

function component(input: unknown): unknown {
  const json = qaCanonicalJson(input, true);
  if (!json.ok) throw new Error('invalid component');
  return JSON.parse(json.value);
}

/** Request, draft answers and response have independent sc1 budgets. The wrapper has none of them. */
/** Bounded deterministic record facts, keyed by scope/version/identity AND the
 * complete canonical descriptor-safe snapshot. This never caches a session's
 * aggregate uniqueness/audit checks or any physical/ownership proof. */
const recordFacts = new Map<string, { text: string; bytes: number }>();
let recordFactBytes = 0;
export function readQaRecord(input: unknown, scope: QaSessionScope, version: 1 | 2 = 1): QaRecord | undefined {
  try {
    const observedScope = { repoKey: scope.repoKey, sessionId: scope.sessionId };
    if (typeof observedScope.repoKey !== 'string' || typeof observedScope.sessionId !== 'string') return undefined;
    const reader = version === 2 ? 2 : 1;
    const raw = fields(input, ['identity', 'request', 'revision', 'phase', 'draft'], ['terminal', 'delivery']);
    if (!raw) return undefined;
    const encoded = qaCanonicalJson(raw, true, 4 * 1024 * 1024);
    if (!encoded.ok) return readQaRecordUncached(raw, observedScope, reader);
    // Snapshot is private and contains exactly the previously validated bytes.
    const snapshot = JSON.parse(encoded.value) as QaRecord;
    const key = JSON.stringify([observedScope.repoKey, observedScope.sessionId, reader, snapshot.identity]);
    const entry = recordFacts.get(key);
    if (entry?.text === encoded.value) {
      recordFacts.delete(key); recordFacts.set(key, entry);
      return { identity: snapshot.identity, request: snapshot.request, revision: snapshot.revision,
        phase: snapshot.phase, draft: { answers: snapshot.draft.answers, activeQuestionId: snapshot.draft.activeQuestionId },
        ...(snapshot.terminal ? { terminal: { resolutionId: snapshot.terminal.resolutionId, at: snapshot.terminal.at, response: snapshot.terminal.response } } : {}),
        ...(snapshot.delivery ? { delivery: snapshot.delivery } : {}) };
    }
    const record = readQaRecordUncached(snapshot, observedScope, reader);
    if (!record) return undefined;
    const bytes = Buffer.byteLength(encoded.value);
    if (entry) { recordFactBytes -= entry.bytes; recordFacts.delete(key); }
    if (bytes <= 2 * 1024 * 1024) {
      recordFacts.set(key, { text: encoded.value, bytes }); recordFactBytes += bytes;
      while (recordFacts.size > 256 || recordFactBytes > 8 * 1024 * 1024) {
        const first = recordFacts.keys().next().value; if (first === undefined) break;
        recordFactBytes -= recordFacts.get(first)!.bytes; recordFacts.delete(first);
      }
    }
    return record;
  } catch { return undefined; }
}
function readQaRecordUncached(input: unknown, scope: QaSessionScope, version: 1 | 2): QaRecord | undefined {
  try {
    const f = fields(input, ['identity', 'request', 'revision', 'phase', 'draft'], ['terminal', 'delivery']);
    const draft = fields(f?.['draft'], ['answers', 'activeQuestionId']);
    if (!f || !draft) return undefined;
    const out: Record<string, unknown> = { identity: component(f['identity']), request: component(f['request']),
      revision: component(f['revision']), phase: component(f['phase']),
      draft: { answers: component(draft['answers']), activeQuestionId: component(draft['activeQuestionId']) } };
    if (Object.hasOwn(f, 'terminal')) {
      const terminal = fields(f['terminal'], ['resolutionId', 'at', 'response']);
      if (!terminal) return undefined;
      out['terminal'] = { resolutionId: component(terminal['resolutionId']), at: component(terminal['at']), response: component(terminal['response']) };
    }
    if (Object.hasOwn(f, 'delivery')) out['delivery'] = component(f['delivery']);
    const shape = version === 2 ? recordV2Shape : recordShape;
    if (!shape(out)) return undefined;
    const r = out as QaRecord;
    if (r.identity.repoKey !== scope.repoKey || r.identity.sessionId !== scope.sessionId || r.identity.requestId !== r.request.id) return undefined;
    const request = QaRequestV1.validate(r.request);
    if (!request.ok || createHash('sha256').update(QaRequestV1.canonical(request.value)).digest('hex') !== r.identity.requestHash) return undefined;
    if (!r.request.questions.some(q => q.id === r.draft.activeQuestionId)) return undefined;
    const seen = new Set<string>();
    for (const answer of r.draft.answers) {
      const q = r.request.questions.find(q => q.id === answer.questionId);
      if (!q || seen.has(q.id) || !validateQaDraftAnswer(q, answer).ok) return undefined;
      seen.add(q.id);
    }
    if (r.terminal) {
      const t = r.terminal, response = t.response;
      const normalizedDate = /\.\d{3}Z$/.test(t.at) ? t.at : t.at.replace(/Z$/, '.000Z');
      if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(t.at) || !Number.isFinite(Date.parse(t.at)) || new Date(t.at).toISOString() !== normalizedDate) return undefined;
      if (response.resolutionId !== t.resolutionId || response.requestId !== r.identity.requestId || response.requestHash !== r.identity.requestHash) return undefined;
      const outcome = QaOutcome.validate(r.request, response.outcome);
      if (!outcome.ok || !sameQaValue(outcome.value, response.outcome)) return undefined;
      if (!r.delivery || r.delivery.resolutionId !== t.resolutionId) return undefined;
    } else if (r.delivery) return undefined;
    if (r.phase === 'resolved' && !r.terminal || (r.phase === 'preparing' || r.phase === 'pending') && r.terminal) return undefined;
    if (r.phase === 'blocked' && r.terminal && r.delivery?.state !== 'blocked') return undefined;
    if (r.delivery?.state === 'skipped') {
      const at = r.delivery.at;
      if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(at) || !Number.isFinite(Date.parse(at)) || new Date(at).toISOString() !== (/\.\d{3}Z$/.test(at) ? at : at.replace(/Z$/, '.000Z'))) return undefined;
    }
    return r;
  } catch { return undefined; }
}

/** Canonical comparison is deliberately component-only, never a whole historical aggregate. */
export function sameQaValue(a: unknown, b: unknown): boolean {
  const x = qaCanonicalJson(a), y = qaCanonicalJson(b);
  return x.ok && y.ok && x.value === y.value;
}
export const qaIdentityKey = (i: QaIdentity): string => JSON.stringify([i.repoKey, i.sessionId, i.originTurnId, i.requestId]);

/** Audit summaries correlate to current records; they never become request/answer authority. */
function readRecoveryLedger(input: unknown, records: readonly QaRecord[]): QaSessionStateV2['recoveryEvents'] | undefined {
  if (!Array.isArray(input) || Object.getPrototypeOf(input) !== Array.prototype || Reflect.ownKeys(input).length !== input.length + 1) return undefined;
  const byId = new Map(records.map(r => [qaIdentityKey(r.identity), r]));
  const events: import('../../../src/shared/chat-qa.js').QaRecoveryEvent[] = [];
  const ids = new Set<string>(), attempts = new Map<string, Set<string>>();
  const latest = new Map<string, import('../../../src/shared/chat-qa.js').QaRecoveryEvent>();
  const counts = new Map<string, number>();
  for (let i = 0; i < input.length; i++) {
    const d = Object.getOwnPropertyDescriptor(input, String(i));
    const event = d?.enumerable && 'value' in d ? readQaRecoveryEvent(d.value) : undefined;
    if (!event || ids.has(event.recoveryId)) return undefined;
    const key = qaIdentityKey(event.identity), record = byId.get(key), previous = latest.get(key);
    if (!record?.terminal || !sameQaValue(record.identity, event.identity) || event.resolutionId !== record.terminal.resolutionId ||
        previous?.action === 'skip-delivery') return undefined;
    if (event.action === 'cancel-request') {
      if (previous || record.terminal.response.outcome.kind !== 'cancelled' || event.at !== record.terminal.at) return undefined;
    } else if (previous?.nextAttemptId !== undefined && event.priorAttemptId !== previous.nextAttemptId) return undefined;
    const used = attempts.get(key) ?? new Set<string>();
    if (event.nextAttemptId && used.has(event.nextAttemptId)) return undefined;
    if (event.priorAttemptId) used.add(event.priorAttemptId);
    if (event.nextAttemptId) used.add(event.nextAttemptId);
    attempts.set(key, used);
    const count = (counts.get(key) ?? 0) + 1;
    if (record.revision < count) return undefined;
    counts.set(key, count); ids.add(event.recoveryId); latest.set(key, event); events.push(event);
  }
  for (const record of records) {
    const last = latest.get(qaIdentityKey(record.identity)), delivery = record.delivery;
    if (delivery?.state === 'skipped') {
      if (last?.action !== 'skip-delivery' || last.recoveryId !== delivery.recoveryId || last.at !== delivery.at) return undefined;
    } else if (last?.action === 'skip-delivery') return undefined;
    if (last?.nextAttemptId && (!delivery || delivery.state === 'ready' ||
        (delivery.state === 'launch-intent' || delivery.state === 'running') && delivery.attemptId !== last.nextAttemptId)) return undefined;
  }
  return events;
}

/** Raw unknown data stays with the caller. Inspection never edits, drops or normalizes it. */
export function inspectQaSession(head: unknown, scope: QaSessionScope, reader: 2): QaSessionInspection<QaSessionStateV1 | QaSessionStateV2>;
export function inspectQaSession(head: unknown, scope: QaSessionScope, reader?: 1): QaSessionInspection<QaSessionStateV1>;
export function inspectQaSession(head: unknown, scope: QaSessionScope, reader: number): QaSessionInspection<QaSessionStateV1 | QaSessionStateV2>;
export function inspectQaSession(head: unknown, scope: QaSessionScope, reader = 1): QaSessionInspection<QaSessionStateV1 | QaSessionStateV2> {
  const supportedVersion = reader >= 2 ? 2 : 1;
  const refuse = (reason: string): QaSessionInspection<QaSessionStateV1 | QaSessionStateV2> => ({ kind: 'unsupported', capability: { supportedVersion, safeToMutate: false, reason }, records: [], reason });
  try {
    if (!head || typeof head !== 'object' || Array.isArray(head)) return refuse('invalid-head');
    const id = Object.getOwnPropertyDescriptor(head, 'id');
    if (!id || !('value' in id) || id.value !== scope.sessionId) return refuse('session-mismatch');
    const entry = Object.getOwnPropertyDescriptor(head, 'qaState');
    if (!Number.isSafeInteger(reader) || reader < 1) return refuse('unsupported-reader');
    if (!entry) return { kind: 'legacy', capability: { supportedVersion, safeToMutate: true }, records: [] };
    if (!('value' in entry)) return refuse('invalid-state');
    const state = fields(entry.value, ['version', 'minimumQaReader', 'records'], ['recoveryEvents']);
    if (!state) return refuse('invalid-state');
    const version = state['version'];
    if ((version !== 1 && version !== 2) || state['minimumQaReader'] !== version || reader < version ||
        (version === 1 ? Object.hasOwn(state, 'recoveryEvents') : !Object.hasOwn(state, 'recoveryEvents'))) return refuse('unsupported-reader');
    const raw = state['records'];
    if (!Array.isArray(raw) || Object.getPrototypeOf(raw) !== Array.prototype || Reflect.ownKeys(raw).length !== raw.length + 1) return refuse('invalid-records');
    const records: QaRecord[] = [], identities = new Set<string>(), resolutions = new Set<string>();
    let unresolved = 0;
    for (let i = 0; i < raw.length; i++) {
      const d = Object.getOwnPropertyDescriptor(raw, String(i));
      const record = d?.enumerable && 'value' in d ? readQaRecord(d.value, scope, version) : undefined;
      if (!record || identities.has(qaIdentityKey(record.identity))) return refuse('invalid-records');
      identities.add(qaIdentityKey(record.identity));
      if (record.phase !== 'resolved' && ++unresolved > 1) return refuse('overlapping-records');
      if (record.terminal) {
        if (resolutions.has(record.terminal.resolutionId)) return refuse('resolution-conflict');
        resolutions.add(record.terminal.resolutionId);
      }
      records.push(record);
    }
    if (version === 1) return { kind: 'supported', capability: { supportedVersion, safeToMutate: true }, state: { version: 1, minimumQaReader: 1, records }, records };
    const recoveryEvents = readRecoveryLedger(state['recoveryEvents'], records);
    if (!recoveryEvents) return refuse('invalid-recovery-events');
    return { kind: 'supported', capability: { supportedVersion, safeToMutate: true }, state: { version: 2, minimumQaReader: 2, records, recoveryEvents }, records };
  } catch { return refuse('invalid-state'); }
}


/** Validate a transcript reference independently; it never grants admission or edit authority. */
export function readQaTranscriptRef(input: unknown, scope: QaSessionScope): QaTranscriptRef | undefined {
  try {
    const f = fields(input, ['role', 'at', 'identity', 'requestSnapshot'], ['terminalSnapshot']);
    if (!f || f['role'] !== 'qa' || typeof f['at'] !== 'string') return undefined;
    const at = f['at'], normalized = /\.\d{3}Z$/.test(at) ? at : at.replace(/Z$/, '.000Z');
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(at) || !Number.isFinite(Date.parse(at)) || new Date(at).toISOString() !== normalized) return undefined;
    const request = QaRequestV1.validate(component(f['requestSnapshot']));
    if (!request.ok) return undefined;
    let terminal: Record<string, unknown> | undefined;
    if (Object.hasOwn(f, 'terminalSnapshot')) {
      const t = fields(f['terminalSnapshot'], ['resolutionId', 'at', 'response']);
      if (!t) return undefined;
      terminal = { resolutionId: component(t['resolutionId']), at: component(t['at']), response: component(t['response']) };
    }
    const record = readQaRecord({ identity: component(f['identity']), request: request.value, revision: 0,
      phase: terminal ? 'resolved' : 'preparing', draft: { answers: [], activeQuestionId: request.value.questions[0]!.id },
      ...(terminal ? { terminal, delivery: { state: 'ready', resolutionId: terminal['resolutionId'] } } : {}) }, scope);
    if (!record) return undefined;
    return { role: 'qa', at, identity: record.identity, requestSnapshot: record.request, ...(record.terminal ? { terminalSnapshot: record.terminal } : {}) };
  } catch { return undefined; }
}

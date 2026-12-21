/** sc3 host boundary. Browser consumers import these contracts as types only. */
import { Ajv } from 'ajv';
import { Type } from '@sinclair/typebox';
import { QA_ANSWER_SCHEMA, QA_OUTCOME_SCHEMA, QA_RESPONSE_SCHEMA } from '../../../src/shared/chat-qa-schema.js';
import { QA_LIMITS, QaRequestV1, QaOutcome } from '../../../src/shared/chat-qa.js';
import { qaCanonicalJson, validateQaDraftAnswer } from '../../../src/shared/chat-qa-validation.js';
import type { QaIdentity, QaAnswer, QaOutcome as Outcome, QaRecord, QaValidationIssue, QaResponseV1 } from '../../../src/shared/chat-qa.js';

export interface QaViewTarget extends QaIdentity { readonly viewGeneration: number }
export type QaClientAction = { readonly type: 'qa-draft'; readonly target: QaViewTarget; readonly expectedRevision: number; readonly editId: string; readonly questionId: string; readonly answer: QaAnswer | null; readonly activeQuestionId: string }
  | { readonly type: 'qa-resolve'; readonly target: QaViewTarget; readonly expectedRevision: number; readonly resolutionId: string; readonly outcome: Outcome };
export interface QaProjection { readonly target: QaViewTarget; readonly record: QaRecord; readonly editable: boolean; readonly saveState: 'saving' | 'saved' | 'error'; readonly issues: readonly QaValidationIssue[] }
export interface QaDraftAck { readonly type: 'qa-ack'; readonly target: QaViewTarget; readonly editId: string; readonly savedRevision: number }
export interface QaStateMessage { readonly type: 'qa-state'; readonly projection: QaProjection }
export type QaHostMessage = QaDraftAck | QaStateMessage;

const object = <T extends import('@sinclair/typebox').TProperties>(properties: T) => Type.Object(properties, { additionalProperties: false });
const boundedId = (maxLength = 1024) => Type.String({ minLength: 1, maxLength, pattern: '\\S' });
const revision = Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 1 });
const identity = { repoKey: boundedId(), sessionId: boundedId(), originTurnId: boundedId(), requestId: QA_ANSWER_SCHEMA.properties.questionId, requestHash: Type.String({ pattern: '^[a-f0-9]{64}$' }) };
const targetSchema = object({ ...identity, viewGeneration: revision });
export const QA_VIEW_TARGET_SCHEMA = targetSchema;
const actionSchema = Type.Union([
  object({ type: Type.Literal('qa-draft'), target: targetSchema, expectedRevision: revision, editId: boundedId(256), questionId: QA_ANSWER_SCHEMA.properties.questionId, answer: Type.Union([QA_ANSWER_SCHEMA, Type.Null()]), activeQuestionId: QA_ANSWER_SCHEMA.properties.questionId }),
  object({ type: Type.Literal('qa-resolve'), target: targetSchema, expectedRevision: revision, resolutionId: boundedId(256), outcome: QA_OUTCOME_SCHEMA }),
]);
const ajv = new Ajv({ strict: true, allErrors: true, coerceTypes: false, useDefaults: false, removeAdditional: false });
const actionShape = ajv.compile<QaClientAction>(actionSchema);
const ackShape = ajv.compile<QaDraftAck>(object({ type: Type.Literal('qa-ack'), target: targetSchema, editId: boundedId(256), savedRevision: Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }) }));
const targetShape = ajv.compile<QaViewTarget>(targetSchema);
const identityShape = ajv.compile<QaIdentity>(object(identity));
const responseShape = ajv.compile(QA_RESPONSE_SCHEMA);
const encoder = new TextEncoder();
export const QA_ACTION_BYTES = QA_LIMITS.payloadBytes + 32768;
export const QA_PROJECTION_BYTES = 3 * QA_LIMITS.payloadBytes + 131072;
export const QA_ISSUE_BYTES = 32768;

/** Descriptor-only bounded copy before any validator can read untrusted fields.
 * Component limits remain sc1's limits; this budget includes transport overhead. */
export function copyQaWire(input: unknown, budget: number, maximumScalarBytes: number = QA_LIMITS.payloadBytes): unknown {
  let nodes = 16384;
  const charge = (n: number) => { budget -= n; if (budget < 0) throw new Error(); };
  const visit = (v: unknown, depth: number): unknown => {
    if (--nodes < 0 || depth > 16) throw new Error();
    if (v === undefined) return undefined; // Preserve keys for additionalProperties checks.
    if (v === null || typeof v !== 'object') {
      const json = qaCanonicalJson(v, false, maximumScalarBytes); if (!json.ok) throw new Error();
      charge(encoder.encode(json.value).length); return JSON.parse(json.value);
    }
    const array = Array.isArray(v);
    if (![array ? Array.prototype : Object.prototype, null].includes(Object.getPrototypeOf(v))) throw new Error();
    const keys = Reflect.ownKeys(v); if (keys.length > 4096) throw new Error();
    const props = Object.getOwnPropertyDescriptors(v);
    charge(2);
    if (array) {
      if (v.length > 4096 || keys.length !== v.length + 1) throw new Error();
      const result: unknown[] = [];
      for (let i = 0; i < v.length; i++) {
        const p = props[String(i)]; if (!p || !('value' in p)) throw new Error();
        if (i) charge(1);
        result.push(visit(p.value, depth + 1));
      }
      return result;
    }
    const result: Record<string, unknown> = {};
    let count = 0;
    for (const key of keys) {
      const p = typeof key === 'string' ? props[key] : undefined;
      if (typeof key !== 'string' || !p?.enumerable || !('value' in p)) throw new Error();
      const k = qaCanonicalJson(key); if (!k.ok) throw new Error();
      charge(encoder.encode(k.value).length + 1 + (count++ ? 1 : 0));
      Object.defineProperty(result, key, { value: visit(p.value, depth + 1), enumerable: true, writable: true, configurable: true });
    }
    return result;
  };
  try { return visit(input, 0); } catch { return undefined; }
}
const copyWire = copyQaWire;
const closed = (v: unknown, required: readonly string[], optional: readonly string[] = []): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && required.every(k => Object.hasOwn(v, k)) && Object.keys(v).every(k => required.includes(k) || optional.includes(k));
const validRevision = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const codePointsWithin = (v: string, limit: number) => [...v].length <= limit;
export const sameQaTarget = (a: QaViewTarget, b: QaViewTarget): boolean =>
  a.repoKey === b.repoKey && a.sessionId === b.sessionId && a.originTurnId === b.originTurnId && a.requestId === b.requestId && a.requestHash === b.requestHash && a.viewGeneration === b.viewGeneration;
export function parseQaTarget(input: unknown): QaViewTarget | undefined {
  const target = copyWire(input, 32768);
  return targetShape(target) ? target : undefined;
}

export function parseQaAction(input: unknown): QaClientAction | undefined {
  const value = copyWire(input, QA_ACTION_BYTES);
  if (!actionShape(value)) return undefined;
  // The wrapper's headroom cannot be spent on sc1 payload components.
  if (!qaCanonicalJson(value.type === 'qa-resolve' ? value.outcome : value.answer).ok) return undefined;
  const withinAnswerBytes = (s: string | undefined) => s === undefined || encoder.encode(s).length <= QA_LIMITS.answerBytes;
  const answerBytes = (a: QaAnswer) => withinAnswerBytes(a.comment) && (a.value.type !== 'text' && a.value.type !== 'alternative' || withinAnswerBytes(a.value.text));
  if (value.type === 'qa-draft') {
    if (value.answer !== null && !answerBytes(value.answer)) return undefined;
  } else if (value.outcome.kind === 'submitted') {
    if (!value.outcome.answers.every(answerBytes)) return undefined;
  } else if (!withinAnswerBytes(value.outcome.feedback)) return undefined;
  return value;
}
export function parseQaEnvelope(input: unknown): QaClientAction | undefined {
  const frame = copyWire(input, QA_ACTION_BYTES + 32);
  return closed(frame, ['v', 'payload']) && frame['v'] === 1 ? parseQaAction(frame['payload']) : undefined;
}

/** Projection records come from sc2, not the renderer. Recheck their wire boundary
 * here; sc2 remains the authority for admissible lifecycle transitions. */
function recordShape(v: unknown): v is QaRecord {
  if (!closed(v, ['identity', 'request', 'revision', 'phase', 'draft'], ['terminal', 'delivery']) || !identityShape(v['identity']) || !validRevision(v['revision'])) return false;
  const request = QaRequestV1.validate(v['request']); if (!request.ok) return false;
  if (typeof v['phase'] !== 'string' || !['preparing', 'pending', 'resolved', 'blocked'].includes(v['phase']) || v['identity'].requestId !== request.value.id) return false;
  const draft = v['draft'];
  if (!closed(draft, ['answers', 'activeQuestionId']) || !Array.isArray(draft['answers']) || draft['answers'].length > 32 || !qaCanonicalJson(draft['answers']).ok) return false;
  if (!request.value.questions.some(q => q.id === draft['activeQuestionId'])) return false;
  const seen = new Set<string>();
  for (const answer of draft['answers']) {
    const question = request.value.questions.find(q => q.id === answer?.questionId);
    if (!question || seen.has(question.id) || !validateQaDraftAnswer(question, answer).ok) return false;
    seen.add(question.id);
  }
  const terminal = v['terminal'];
  if (terminal !== undefined) {
    if (!closed(terminal, ['resolutionId', 'at', 'response']) || typeof terminal['at'] !== 'string' || !codePointsWithin(terminal['at'], 128) || !responseShape(terminal['response']) || !qaCanonicalJson(terminal['response']).ok) return false;
    const response = terminal['response'] as QaResponseV1;
    if (terminal['resolutionId'] !== response.resolutionId || response.requestId !== v['identity'].requestId || response.requestHash !== v['identity'].requestHash || !QaOutcome.validate(request.value, response.outcome).ok) return false;
  }
  if (v['phase'] === 'resolved' && terminal === undefined || (v['phase'] === 'pending' || v['phase'] === 'preparing') && terminal !== undefined) return false;
  const delivery = v['delivery'];
  if (delivery === undefined) return terminal === undefined;
  if (!terminal || !closed(delivery, ['state', 'resolutionId'], ['attemptId', 'continuationTurnId', 'pid', 'startedAt', 'reason', 'message', 'recoveryId', 'at']) || delivery['resolutionId'] !== terminal['resolutionId'] || v['phase'] === 'blocked' && delivery['state'] !== 'blocked') return false;
  const idOk = (key: string) => typeof delivery[key] === 'string' && (delivery[key] as string).length > 0 && codePointsWithin(delivery[key] as string, 1024) && /\S/.test(delivery[key] as string);
  switch (delivery['state']) {
    case 'ready': return closed(delivery, ['state', 'resolutionId']);
    case 'launch-intent': return closed(delivery, ['state', 'resolutionId', 'attemptId']) && idOk('attemptId');
    case 'running': return closed(delivery, ['state', 'resolutionId', 'attemptId', 'continuationTurnId', 'pid', 'startedAt']) && idOk('attemptId') && idOk('continuationTurnId') && typeof delivery['pid'] === 'number' && Number.isSafeInteger(delivery['pid']) && delivery['pid'] > 0 && typeof delivery['startedAt'] === 'number' && Number.isSafeInteger(delivery['startedAt']) && delivery['startedAt'] >= 0;
    case 'completed': return closed(delivery, ['state', 'resolutionId', 'continuationTurnId']) && idOk('continuationTurnId');
    case 'skipped': {
      const at = delivery['at'];
      return closed(delivery, ['state', 'resolutionId', 'recoveryId', 'at']) && idOk('recoveryId') && codePointsWithin(delivery['recoveryId'] as string, 256) &&
        typeof at === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(at) && Number.isFinite(Date.parse(at)) &&
        new Date(at).toISOString() === (/\.\d{3}Z$/.test(at) ? at : at.replace(/Z$/, '.000Z'));
    }
    case 'blocked': return closed(delivery, ['state', 'resolutionId', 'reason', 'message']) && typeof delivery['reason'] === 'string' && ['delivery-unknown', 'failed', 'unsupported'].includes(delivery['reason']) && typeof delivery['message'] === 'string' && codePointsWithin(delivery['message'], 8192) && /\S/.test(delivery['message']);
    default: return false;
  }
}
export function parseQaHostMessage(input: unknown): QaHostMessage | undefined {
  const value = copyWire(input, QA_PROJECTION_BYTES);
  if (ackShape(value)) return value;
  if (!closed(value, ['type', 'projection']) || value['type'] !== 'qa-state') return undefined;
  const p = value['projection'];
  if (!closed(p, ['target', 'record', 'editable', 'saveState', 'issues']) || !targetShape(p['target']) || !recordShape(p['record']) || typeof p['editable'] !== 'boolean' || typeof p['saveState'] !== 'string' || !['saving', 'saved', 'error'].includes(p['saveState'])) return undefined;
  if (!sameQaTarget(p['target'], { ...p['record'].identity, viewGeneration: p['target'].viewGeneration }) || p['editable'] && p['record'].phase !== 'pending') return undefined;
  if (!Array.isArray(p['issues']) || p['issues'].length > 128 || !p['issues'].every(i => closed(i, ['property', 'code', 'message'], ['questionId']) && ['property', 'code', 'message'].every(k => typeof i[k] === 'string' && (i[k] as string).length <= 1024) && (i['questionId'] === undefined || typeof i['questionId'] === 'string' && i['questionId'].length <= 64))) return undefined;
  const issues = qaCanonicalJson(p['issues']);
  if (!issues.ok || encoder.encode(issues.value).length > QA_ISSUE_BYTES) return undefined;
  return value as unknown as QaStateMessage;
}

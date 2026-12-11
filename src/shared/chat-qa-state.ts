/** Reference memory binding only. No persistence, process launch or ownership provisioning. */
import { Type, type TProperties } from '@sinclair/typebox';
import { Ajv } from 'ajv';
import { QA_ANSWER_SCHEMA, QA_OUTCOME_SCHEMA, QA_REQUEST_SCHEMA } from './chat-qa-schema.js';
import { qaCanonicalJson, validateQaDraftAnswer, validateQaOutcome, validateQaRequest } from './chat-qa-validation.js';
import type { QaDelivery, QaHostMutation, QaHostStore, QaIdentity, QaMemoryContext, QaMutation, QaMutationResult, QaRecord, QaRecoveryEvent, QaValidationIssue } from './chat-qa.js';
import { prepareQaRecovery, readQaRecoveryCommit } from './chat-qa-recovery.js';

const object = <T extends TProperties>(properties: T) => Type.Object(properties, { additionalProperties: false });
const text = (maxLength = 1024) => Type.String({ minLength: 1, maxLength, pattern: '\\S' });
const revision = Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 1 });
const identitySchema = object({ repoKey: text(), sessionId: text(), originTurnId: text(), requestId: text(), requestHash: Type.String({ pattern: '^[a-f0-9]{64}$' }) });
const proofSchema = object({ originTurnId: text(), nativeSessionId: text(), terminalObserved: Type.Boolean(), processExitVerified: Type.Boolean() });
const targetSchema = object({ identity: identitySchema, expectedRevision: revision, viewGeneration: revision });
const resolutionId = text(256);
const deliverySchema = Type.Union([
  object({ state: Type.Literal('ready'), resolutionId }),
  object({ state: Type.Literal('launch-intent'), resolutionId, attemptId: text() }),
  object({ state: Type.Literal('running'), resolutionId, attemptId: text(), continuationTurnId: text(), pid: Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }), startedAt: Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }) }),
  object({ state: Type.Literal('completed'), resolutionId, continuationTurnId: text() }),
  object({ state: Type.Literal('blocked'), resolutionId, reason: Type.Union(['delivery-unknown', 'failed', 'unsupported'].map(v => Type.Literal(v))), message: text(8192) }),
]);
const mutationSchema = Type.Union([
  object({ kind: Type.Literal('patch-draft'), target: targetSchema, questionId: text(64), answer: Type.Union([QA_ANSWER_SCHEMA, Type.Null()]), activeQuestionId: text(64) }),
  object({ kind: Type.Literal('resolve'), target: targetSchema, resolutionId, outcome: QA_OUTCOME_SCHEMA }),
]);
const hostSchema = Type.Union([
  object({ kind: Type.Literal('admit'), identity: identitySchema, request: QA_REQUEST_SCHEMA, proof: proofSchema }),
  object({ kind: Type.Literal('activate'), identity: identitySchema, expectedRevision: revision, proof: proofSchema }),
  object({ kind: Type.Literal('delivery-transition'), identity: identitySchema, expectedRevision: revision, resolutionId, next: deliverySchema, ownershipToken: text() }),
]);
const ajv = new Ajv({ strict: true, allErrors: true });
const identityShape = ajv.compile<QaIdentity>(identitySchema);
const mutationShape = ajv.compile<QaMutation>(mutationSchema);
const hostShape = ajv.compile<QaHostMutation>(hostSchema);
const clone = <T>(value: T): T => structuredClone(value);
const key = (i: QaIdentity) => JSON.stringify([i.repoKey, i.sessionId, i.originTurnId, i.requestId]);
const equalIdentity = (a: QaIdentity, b: QaIdentity) => key(a) === key(b) && a.requestHash === b.requestHash;
const canonical = (v: unknown) => { const result = qaCanonicalJson(v); return result.ok ? result.value : undefined; };

/** Copy each bounded command field separately: a maximum-size request still fits its envelope.
 * Descriptors avoid invoking accessors before validation. No command can have >8 fields. */
function copyCommand(input: unknown): unknown {
  if (!input || typeof input !== 'object' || Array.isArray(input) || ![Object.prototype, null].includes(Object.getPrototypeOf(input))) return undefined;
  const keys = Reflect.ownKeys(input);
  if (keys.length > 8) return undefined;
  const result: Record<string, unknown> = Object.create(null);
  for (const k of keys) {
    const p = Object.getOwnPropertyDescriptor(input, k);
    if (typeof k !== 'string' || !p?.enumerable || !('value' in p)) return undefined;
    const json = canonical(p.value);
    if (json === undefined) return undefined;
    result[k] = JSON.parse(json);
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

export function createQaMemoryStore(context: QaMemoryContext): QaHostStore {
  if (!identityShape(context.identity)) throw new Error('Invalid Q&A memory scope.');
  // A binding never changes repo/session, but the host may advance its trusted current turn.
  const { repoKey, sessionId } = context.identity;
  const records = new Map<string, QaRecord>();
  const recoveryEvents: QaRecoveryEvent[] = [];
  const recoveryCommands = new Map<string, import('./chat-qa.js').QaRecoveryCommit>();
  const attempts = new Map<string, string[]>();
  const sameSession = (i: QaIdentity) => i.repoKey === repoKey && i.sessionId === sessionId;
  const owned = (i: QaIdentity) => sameSession(i) && equalIdentity(i, context.identity);
  const success = (record: QaRecord): QaMutationResult => ({ ok: true, record: clone(record), savedRevision: record.revision });
  const refuse = (code: 'stale' | 'invalid' | 'not-owner', current?: QaRecord, issues?: readonly QaValidationIssue[]): QaMutationResult =>
    ({ ok: false, code, ...(current ? { current: clone(current) } : {}), ...(issues ? { issues: clone(issues) } : {}) });
  const save = (record: QaRecord): QaMutationResult => {
    const delivery = record.delivery;
    if (delivery?.state === 'launch-intent') {
      const history = attempts.get(key(record.identity)) ?? [];
      if (history.at(-1) !== delivery.attemptId) history.push(delivery.attemptId);
      attempts.set(key(record.identity), history);
    }
    records.set(key(record.identity), clone(record)); return success(record);
  };
  const proofValid = (i: QaIdentity, proof: import('./chat-qa.js').QaProducerProof) => proof.originTurnId === i.originTurnId && context.verifiesProducer(clone(proof));

  return {
    async read(identity) {
      const json = canonical(identity);
      if (!json) return undefined;
      const i: QaIdentity = JSON.parse(json);
      if (!identityShape(i) || !sameSession(i)) return undefined;
      const record = records.get(key(i));
      return record && equalIdentity(record.identity, i) ? clone(record) : undefined;
    },
    async mutate(input) {
      const raw = copyCommand(input);
      if (!mutationShape(raw) || !mutationShape(input)) return refuse('invalid');
      const command = raw as QaMutation, target = command.target;
      if (!owned(target.identity) || target.viewGeneration !== context.currentViewGeneration()) return refuse('not-owner');
      const record = records.get(key(target.identity));
      if (!record || !equalIdentity(record.identity, target.identity)) return refuse('stale');
      if (command.kind === 'resolve') {
        const checked = validateQaOutcome(record.request, command.outcome);
        if (!checked.ok) return refuse('invalid', record, checked.issues);
        if (record.terminal) return record.terminal.resolutionId === command.resolutionId && canonical(record.terminal.response.outcome) === canonical(checked.value)
          ? success(record) : refuse('stale', record);
        if (record.phase !== 'pending' || target.expectedRevision !== record.revision) return refuse('stale', record);
        // A resolution identifies one delivery intent across this session's history.
        // Same-record retries were handled above; another record cannot reuse it.
        if ([...records.values()].some(r => r.terminal?.resolutionId === command.resolutionId)) return refuse('stale', record);
        const response = { version: 1 as const, resolutionId: command.resolutionId, requestId: record.identity.requestId, requestHash: record.identity.requestHash, outcome: checked.value };
        if (!qaCanonicalJson(response).ok) return refuse('invalid', record, [{ property: 'response', code: 'size-limit', message: 'Q&A response exceeds its byte limit.' }]);
        return save({ ...record, revision: record.revision + 1, phase: 'resolved', terminal: { resolutionId: command.resolutionId, at: new Date().toISOString(), response }, delivery: { state: 'ready', resolutionId: command.resolutionId } });
      }
      if (record.phase !== 'pending' || target.expectedRevision !== record.revision) return refuse('stale', record);
      const question = record.request.questions.find(q => q.id === command.questionId);
      if (!question || !record.request.questions.some(q => q.id === command.activeQuestionId)) return refuse('invalid', record);
      const checked = command.answer === null ? undefined : validateQaDraftAnswer(question, command.answer);
      if (checked && !checked.ok) return refuse('invalid', record, checked.issues);
      const answers = record.draft.answers.filter(a => a.questionId !== question.id);
      if (checked?.ok) answers.push(checked.value);
      if (!qaCanonicalJson(answers).ok) return refuse('invalid', record);
      return save({ ...record, revision: record.revision + 1, draft: { answers, activeQuestionId: command.activeQuestionId } });
    },
    async commitHost(input) {
      const recovery = readQaRecoveryCommit(input);
      if (recovery) {
        const { identity } = recovery.request;
        if (!owned(identity) || !context.owns(recovery.proof.ownershipToken)) return refuse('not-owner');
        const current = records.get(key(identity));
        if (!current || !equalIdentity(current.identity, identity)) return refuse('stale');
        let authorization: unknown;
        try { authorization = context.authorizeRecovery?.(clone(recovery.request), clone(recovery.proof)); }
        catch { return refuse('not-owner', current); }
        const result = prepareQaRecovery(current, recovery, authorization, recoveryEvents, [...records.values()], recoveryCommands, attempts.get(key(identity)));
        if (!result.ok) return refuse(result.code, current);
        if (!owned(identity) || !context.owns(recovery.proof.ownershipToken)) return refuse('not-owner', current);
        if (result.event) {
          recoveryEvents.push(clone(result.event));
          recoveryCommands.set(recovery.request.recoveryId, clone(recovery));
        }
        return save(result.record);
      }
      const raw = copyCommand(input);
      if (!hostShape(raw) || !hostShape(input)) return refuse('invalid');
      const command = raw as QaHostMutation;
      if (!owned(command.identity)) return refuse('not-owner');
      const record = records.get(key(command.identity));
      if (command.kind === 'admit') {
        const checked = validateQaRequest(command.request);
        if (!checked.ok) return refuse('invalid', undefined, checked.issues);
        if (command.identity.requestId !== checked.value.id || !proofValid(command.identity, command.proof)) return refuse('not-owner');
        if (record) return equalIdentity(record.identity, command.identity) && canonical(record.request) === canonical(checked.value) ? success(record) : refuse('stale');
        if ([...records.values()].some(r => r.phase !== 'resolved')) return refuse('stale');
        return save({ identity: command.identity, request: checked.value, revision: 0, phase: 'preparing', draft: { answers: [], activeQuestionId: checked.value.questions[0]!.id } });
      }
      if (!record || !equalIdentity(record.identity, command.identity)) return refuse('stale');
      if (command.expectedRevision !== record.revision) return refuse('stale', record);
      if (command.kind === 'activate') {
        if (!command.proof.terminalObserved || !command.proof.processExitVerified || !proofValid(command.identity, command.proof)) return refuse('not-owner', record);
        if (record.phase !== 'preparing') return refuse('invalid', record);
        return save({ ...record, phase: 'pending', revision: record.revision + 1 });
      }
      if (!context.owns(command.ownershipToken)) return refuse('not-owner', record);
      if (record.phase !== 'resolved' || !record.terminal || !record.delivery || record.terminal.resolutionId !== command.resolutionId || command.next.resolutionId !== command.resolutionId || !deliveryAllowed(record.delivery, command.next)) return refuse('invalid', record);
      return save({ ...record, revision: record.revision + 1, delivery: command.next });
    },
  };
}

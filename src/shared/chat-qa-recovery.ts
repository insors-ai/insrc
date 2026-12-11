/** Pure recovery preparation. Host authorization supplies proof; this module never launches work. */
import { Type, type Static, type TSchema, type TProperties } from '@sinclair/typebox';
import { Ajv } from 'ajv';
import { qaCanonicalJson } from './chat-qa-validation.js';
import type { QaRecord, QaRecoveryAuthorization, QaRecoveryCommit, QaRecoveryEvent } from './chat-qa.js';

const object = <T extends TProperties>(properties: T) => Type.Object(properties, { additionalProperties: false });
const optional = <T extends TSchema>(schema: T) => Type.Optional(Type.Unsafe<Static<T> | undefined>(schema));
const text = (maxLength = 1024) => Type.String({ minLength: 1, maxLength, pattern: '\\S' });
const hash = Type.String({ pattern: '^[a-f0-9]{64}$' });
const identity = object({ repoKey: text(), sessionId: text(), originTurnId: text(), requestId: text(), requestHash: hash });
export const QA_RECOVERY_REQUEST_SCHEMA = object({
  identity, expectedRevision: Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 1 }),
  recoveryId: text(256), action: Type.Union((['retry-delivery', 'skip-delivery', 'restart-session', 'cancel-request'] as const).map(v => Type.Literal(v))),
  resolutionId: optional(text(256)), expectedAttemptId: optional(text()),
});
export const QA_RECOVERY_PROOF_SCHEMA = object({ authorizationId: text(256), ownershipToken: text(), processProofRef: text() });
export const QA_RECOVERY_COMMIT_SCHEMA = object({ kind: Type.Literal('recover'), request: QA_RECOVERY_REQUEST_SCHEMA, proof: QA_RECOVERY_PROOF_SCHEMA });
const authorizationSchema = object({
  request: QA_RECOVERY_REQUEST_SCHEMA, proof: QA_RECOVERY_PROOF_SCHEMA, at: text(128),
  priorProcess: Type.Union([Type.Literal('exit-proven'), Type.Literal('no-child-proven')]),
  priorAttemptId: Type.Optional(text()), nextAttemptId: Type.Optional(text()), bindingHash: Type.Optional(hash),
  cancellationResolutionId: Type.Optional(text(256)),
});
const ajv = new Ajv({ strict: true, allErrors: true, coerceTypes: false, removeAdditional: false, useDefaults: false });
const commandShape = ajv.compile<QaRecoveryCommit>(QA_RECOVERY_COMMIT_SCHEMA);
const authorizationShape = ajv.compile<QaRecoveryAuthorization>(authorizationSchema);
const encoder = new TextEncoder();
const copy = (input: unknown, limit: number): unknown => {
  const json = qaCanonicalJson(input, true);
  return json.ok && encoder.encode(json.value).byteLength <= limit ? JSON.parse(json.value) : undefined;
};
const same = (a: unknown, b: unknown): boolean => {
  const x = qaCanonicalJson(a), y = qaCanonicalJson(b);
  return x.ok && y.ok && x.value === y.value;
};
const timestamp = (value: string): boolean => {
  const normalized = /\.\d{3}Z$/.test(value) ? value : value.replace(/Z$/, '.000Z');
  return /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === normalized;
};
export const QA_RECOVERY_EVENT_SCHEMA = object({
  recoveryId: text(256), identity, action: QA_RECOVERY_REQUEST_SCHEMA.properties.action, at: text(128),
  resolutionId: optional(text(256)), priorAttemptId: optional(text()), nextAttemptId: optional(text()), bindingHash: optional(hash),
});
const eventShape = ajv.compile<QaRecoveryEvent>(QA_RECOVERY_EVENT_SCHEMA);
export function readQaRecoveryEvent(input: unknown): QaRecoveryEvent | undefined {
  const event = copy(input, 32768);
  if (!eventShape(event) || !timestamp(event.at) || !event.resolutionId) return undefined;
  switch (event.action) {
    case 'cancel-request': return event.priorAttemptId === undefined && event.nextAttemptId === undefined && event.bindingHash === undefined ? event : undefined;
    case 'skip-delivery': return event.nextAttemptId === undefined && event.bindingHash === undefined ? event : undefined;
    default: return event.nextAttemptId !== undefined && event.bindingHash !== undefined && event.nextAttemptId !== event.priorAttemptId ? event : undefined;
  }
}

/** Private proof fields have their own envelope; they do not consume the client request budget. */
export function readQaRecoveryCommit(input: unknown): QaRecoveryCommit | undefined {
  const command = copy(input, 65536);
  return commandShape(command) && copy(command.request, 32768) !== undefined ? command : undefined;
}

export type QaRecoveryTransition =
  | { readonly ok: true; readonly record: QaRecord; readonly event?: QaRecoveryEvent | undefined }
  | { readonly ok: false; readonly code: 'invalid' | 'stale' | 'not-owner' };

/** Reused by memory and durable bindings; caller retains its owner/file lock and stores the event atomically. */
export function prepareQaRecovery(record: QaRecord, input: QaRecoveryCommit, evidence: unknown,
  events: readonly QaRecoveryEvent[], sessionRecords: readonly QaRecord[],
  acceptedCommands: ReadonlyMap<string, QaRecoveryCommit> = new Map(),
  attemptHistory: readonly string[] = []): QaRecoveryTransition {
  const command = readQaRecoveryCommit(input);
  if (!command) return { ok: false, code: 'invalid' };
  const { request, proof } = command;
  if (!same(record.identity, request.identity)) return { ok: false, code: 'stale' };
  const authorization = copy(evidence, 65536);
  if (!authorizationShape(authorization) || !same(authorization.request, request) || !same(authorization.proof, proof) || !timestamp(authorization.at)) {
    return { ok: false, code: 'not-owner' };
  }
  if (request.action === 'cancel-request' ? request.resolutionId !== undefined || request.expectedAttemptId !== undefined
      : !record.terminal || request.resolutionId !== record.terminal.resolutionId) return { ok: false, code: 'invalid' };
  const previous = events.find(event => event.recoveryId === request.recoveryId);
  if (previous) {
    // Event summaries deliberately omit private proof. Replay requires the original
    // host receipt as well; absent/changed receipts never infer resend authority.
    if (!same(acceptedCommands.get(request.recoveryId), command) ||
        !same(previous.identity, request.identity) || previous.action !== request.action ||
        (request.resolutionId !== undefined && request.resolutionId !== previous.resolutionId) ||
        request.expectedAttemptId !== previous.priorAttemptId || authorization.priorAttemptId !== previous.priorAttemptId ||
        authorization.nextAttemptId !== previous.nextAttemptId || authorization.bindingHash !== previous.bindingHash ||
        (request.action === 'cancel-request' && authorization.cancellationResolutionId !== previous.resolutionId)) return { ok: false, code: 'stale' };
    return { ok: true, record: structuredClone(record) };
  }
  if (request.expectedRevision !== record.revision) return { ok: false, code: 'stale' };
  if (!Number.isSafeInteger(record.revision) || record.revision < 0 || record.revision >= Number.MAX_SAFE_INTEGER) return { ok: false, code: 'invalid' };
  const { priorAttemptId, nextAttemptId, bindingHash, cancellationResolutionId } = authorization;
  let next: QaRecord;
  if (request.action === 'cancel-request') {
    if (record.phase === 'resolved' || record.terminal || record.delivery || request.resolutionId !== undefined || request.expectedAttemptId !== undefined ||
        !cancellationResolutionId || priorAttemptId !== undefined || nextAttemptId !== undefined) return { ok: false, code: 'invalid' };
    if (sessionRecords.some(r => r.terminal?.resolutionId === cancellationResolutionId)) return { ok: false, code: 'stale' };
    const response = { version: 1 as const, requestId: record.identity.requestId, requestHash: record.identity.requestHash,
      resolutionId: cancellationResolutionId, outcome: { kind: 'cancelled' as const } };
    next = { ...record, phase: 'resolved', revision: record.revision + 1,
      terminal: { resolutionId: cancellationResolutionId, at: authorization.at, response },
      delivery: { state: 'ready', resolutionId: cancellationResolutionId } };
  } else {
    const delivery = record.delivery, terminal = record.terminal;
    if ((record.phase !== 'resolved' && record.phase !== 'blocked') || !terminal || !delivery || request.resolutionId !== terminal.resolutionId || delivery.resolutionId !== terminal.resolutionId ||
        delivery.state === 'completed' || delivery.state === 'skipped' || cancellationResolutionId !== undefined) return { ok: false, code: 'invalid' };
    const recordEvents = events.filter(e => same(e.identity, request.identity));
    const lastRecoveryAttempt = recordEvents.filter(e => e.nextAttemptId !== undefined).at(-1)?.nextAttemptId;
    const currentAttempt = delivery.state === 'launch-intent' || delivery.state === 'running'
      ? delivery.attemptId : attemptHistory.at(-1) ?? lastRecoveryAttempt;
    if (priorAttemptId !== currentAttempt ||
        (delivery.state === 'ready' && priorAttemptId !== undefined) ||
        request.expectedAttemptId !== priorAttemptId) return { ok: false, code: 'stale' };
    if (request.action === 'skip-delivery') {
      if (nextAttemptId !== undefined) return { ok: false, code: 'invalid' };
      next = { ...record, phase: 'resolved', revision: record.revision + 1,
        delivery: { state: 'skipped', resolutionId: terminal.resolutionId, recoveryId: request.recoveryId, at: authorization.at } };
    } else {
      if (!nextAttemptId || !bindingHash || nextAttemptId === priorAttemptId) return { ok: false, code: 'invalid' };
      if (attemptHistory.includes(nextAttemptId) || recordEvents.some(e =>
        e.nextAttemptId === nextAttemptId || e.priorAttemptId === nextAttemptId)) return { ok: false, code: 'stale' };
      next = { ...record, phase: 'resolved', revision: record.revision + 1,
        delivery: { state: 'launch-intent', resolutionId: terminal.resolutionId, attemptId: nextAttemptId } };
    }
  }
  const event: QaRecoveryEvent = { recoveryId: request.recoveryId, identity: request.identity, action: request.action, at: authorization.at,
    resolutionId: next.terminal!.resolutionId,
    ...(priorAttemptId === undefined ? {} : { priorAttemptId }), ...(nextAttemptId === undefined ? {} : { nextAttemptId }),
    ...(bindingHash === undefined ? {} : { bindingHash }) };
  return { ok: true, record: structuredClone(next), event: structuredClone(event) };
}

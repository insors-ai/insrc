/** Targeted recovery intent. No browser message carries host/process authority. */
import type { QaRecoveryControl } from '../../../src/shared/chat-qa.js';
import type { QaViewTarget } from './qa-widget-protocol.js';
import type { QaRecord } from '../../../src/shared/chat-qa.js';
import { Ajv } from 'ajv';
import { Type, type Static, type TSchema } from '@sinclair/typebox';
import { qaCanonicalJson } from '../../../src/shared/chat-qa-validation.js';
import { copyQaWire, QA_VIEW_TARGET_SCHEMA, sameQaTarget } from './qa-widget-protocol.js';

export interface QaRecoveryView {
  readonly status: 'available' | 'checking' | 'stopping' | 'saving' | 'failed';
  readonly actions: readonly QaRecoveryControl[];
  readonly message: string;
  readonly recoveryId?: string | undefined;
  readonly controlEpoch?: string | undefined;
}
export interface QaRecoverAction {
  readonly type: 'qa-recover'; readonly target: QaViewTarget; readonly expectedRevision: number;
  readonly recoveryId: string; readonly action: QaRecoveryControl;
  readonly resolutionId?: string | undefined; readonly expectedAttemptId?: string | undefined;
  readonly expectedRecovery?: { readonly recoveryId: string; readonly controlEpoch: string } | undefined;
}
export interface QaRecoveryStateMessage {
  readonly type: 'qa-recovery-state'; readonly publication?: number | undefined; readonly target: QaViewTarget;
  readonly expectedRevision: number; readonly expectedAttemptId?: string | undefined; readonly recovery: QaRecoveryView;
}
/** Independent recovery is scoped to the source chat view, including when a
 * corrupt head cannot supply a canonical question identity. Selection is explicit. */
export interface QaTransferAction {
  readonly type: 'qa-transfer'; readonly target: { readonly repoKey: string; readonly sessionId: string; readonly viewGeneration: number };
  readonly recoveryId: string; readonly selected: readonly { readonly seq: number; readonly hash: string }[];
}
export interface QaTransferStateMessage {
  readonly type: 'qa-transfer-state'; readonly publication?: number | undefined; readonly target: QaTransferAction['target'];
  readonly stage: 'available' | 'selecting' | 'preparing' | 'retained' | 'committed' | 'unavailable';
  readonly candidates: readonly { readonly seq: number; readonly hash: string }[];
  readonly canResume?: boolean | undefined;
  readonly selection?: readonly { readonly seq: number; readonly hash: string }[] | undefined;
  readonly message: string; readonly recoveryId?: string | undefined; readonly destinationSessionId?: string | undefined;
}
export interface QaSourceRecoverAction {
  readonly type: 'qa-source-recover'; readonly target: QaTransferAction['target']; readonly sourceEpoch: string;
  readonly expectedControlEpoch?: string | undefined;
  readonly recoveryId: string; readonly action: 'check-status' | 'stop-and-recover' | 'cancel-request';
}
export interface QaSourceRecoveryStateMessage {
  readonly type: 'qa-source-recovery-state'; readonly publication?: number | undefined; readonly target: QaTransferAction['target']; readonly sourceEpoch: string;
  readonly recovery: QaRecoveryView;
}

const object = <T extends import('@sinclair/typebox').TProperties>(p: T) => Type.Object(p, { additionalProperties: false });
const optional = <T extends TSchema>(schema: T) => Type.Optional(Type.Unsafe<Static<T> | undefined>(schema));
const id = (maxLength = 1024) => Type.String({ minLength: 1, maxLength, pattern: '\\S' });
const revision = Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 1 });
const transferTarget = object({ repoKey: id(), sessionId: id(), viewGeneration: revision });
const transferSelection = Type.Array(object({ seq: Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }), hash: Type.String({ pattern: '^[a-f0-9]{64}$' }) }), { maxItems: 500 });
const transferAction = object({ type: Type.Literal('qa-transfer'), target: transferTarget, recoveryId: id(256), selected: transferSelection });
const transferState = object({ type: Type.Literal('qa-transfer-state'), publication: optional(revision), target: transferTarget,
  stage: Type.Union((['available','selecting','preparing','retained','committed','unavailable'] as const).map(v => Type.Literal(v))),
  candidates: transferSelection, canResume: optional(Type.Boolean()), selection: optional(transferSelection), message: Type.String({ maxLength: 8192 }), recoveryId: optional(id(256)), destinationSessionId: optional(id()) });
const sourceAction = object({ type: Type.Literal('qa-source-recover'), target: transferTarget, sourceEpoch: id(), recoveryId: id(256), expectedControlEpoch: optional(id()),
  action: Type.Union((['check-status','stop-and-recover','cancel-request'] as const).map(value => Type.Literal(value))) });
const control = Type.Union((['retry-delivery', 'skip-delivery', 'restart-session', 'cancel-request', 'check-status', 'stop-and-recover', 'recover-new-chat'] as const).map(v => Type.Literal(v)));
export const QA_RECOVER_ACTION_SCHEMA = object({ type: Type.Literal('qa-recover'), target: QA_VIEW_TARGET_SCHEMA,
  expectedRevision: revision, recoveryId: id(256), action: control, resolutionId: optional(id(256)), expectedAttemptId: optional(id()), expectedRecovery: optional(object({ recoveryId: id(256), controlEpoch: id() })) });
export const QA_RECOVERY_STATE_SCHEMA = object({ type: Type.Literal('qa-recovery-state'), publication: optional(revision), target: QA_VIEW_TARGET_SCHEMA,
  expectedRevision: revision, expectedAttemptId: optional(id()), recovery: object({ status: Type.Union((['available', 'checking', 'stopping', 'saving', 'failed'] as const).map(v => Type.Literal(v))),
    actions: Type.Array(control, { maxItems: 7, uniqueItems: true }), message: Type.String({ maxLength: 8192 }), recoveryId: optional(id(256)), controlEpoch: optional(id()) }) });
const ajv = new Ajv({ strict: true, allErrors: true, coerceTypes: false, useDefaults: false, removeAdditional: false });
const actionShape = ajv.compile<QaRecoverAction>(QA_RECOVER_ACTION_SCHEMA);
const stateShape = ajv.compile<QaRecoveryStateMessage>(QA_RECOVERY_STATE_SCHEMA);
const transferActionShape = ajv.compile<QaTransferAction>(transferAction), transferStateShape = ajv.compile<QaTransferStateMessage>(transferState);
const sourceActionShape = ajv.compile<QaSourceRecoverAction>(sourceAction);
const sourceStateShape = ajv.compile<QaSourceRecoveryStateMessage>(object({ type: Type.Literal('qa-source-recovery-state'), publication: optional(revision), target: transferTarget, sourceEpoch: id(), recovery: QA_RECOVERY_STATE_SCHEMA.properties.recovery }));
export const QA_RECOVERY_CONTROL_BYTES = 32768;
function wire(input: unknown, limit = QA_RECOVERY_CONTROL_BYTES): unknown {
  const value = copyQaWire(input, limit, limit);
  const json = qaCanonicalJson(value, true, limit);
  return json.ok && new TextEncoder().encode(json.value).byteLength <= limit ? value : undefined;
}
export function parseQaTransferAction(input: unknown): QaTransferAction | undefined {
  const value = wire(input, 65536); return transferActionShape(value) && new Set(value.selected.map(row => row.seq)).size === value.selected.length ? value : undefined;
}
export function parseQaTransferState(input: unknown): QaTransferStateMessage | undefined {
  const value = wire(input, 65536); return transferStateShape(value) ? value : undefined;
}
export function parseQaSourceRecoverAction(input: unknown): QaSourceRecoverAction | undefined {
  const value = wire(input); return sourceActionShape(value) ? value : undefined;
}
export function parseQaSourceRecoveryState(input: unknown, current?: { target: QaTransferAction['target']; sourceEpoch: string; recoveryId?: string; controlEpoch?: string }): QaSourceRecoveryStateMessage | undefined {
  const value = wire(input); if (!sourceStateShape(value)) return undefined;
  if (current && (value.target.repoKey !== current.target.repoKey || value.target.sessionId !== current.target.sessionId || value.target.viewGeneration !== current.target.viewGeneration || value.sourceEpoch !== current.sourceEpoch || current.recoveryId !== undefined && value.recovery.recoveryId !== current.recoveryId || current.controlEpoch !== undefined && value.recovery.controlEpoch !== current.controlEpoch)) return undefined;
  return value;
}
export interface QaRecoveryCurrent {
  readonly target: QaViewTarget; readonly record: QaRecord;
  /** Host receipt for a blocked delivery whose public projection omits its prior attempt. */
  readonly blockedAttemptId?: string | undefined;
  readonly recovery?: { readonly recoveryId: string; readonly controlEpoch?: string } | undefined;
}
/** Optional current binding rejects stale view/revision/record before any host authorization. */
export function parseQaRecoverAction(input: unknown, current?: QaRecoveryCurrent): QaRecoverAction | undefined {
  const action = wire(input);
  if (!actionShape(action)) return undefined;
  if (action.action === 'cancel-request' && (action.resolutionId !== undefined || action.expectedAttemptId !== undefined)) return undefined;
  if (['retry-delivery', 'skip-delivery', 'restart-session'].includes(action.action) && action.resolutionId === undefined) return undefined;
  if (current) {
    if (!sameQaTarget(action.target, current.target) || !sameQaTarget(action.target, { ...current.record.identity, viewGeneration: current.target.viewGeneration }) || action.expectedRevision !== current.record.revision) return undefined;
    if (action.resolutionId !== undefined && action.resolutionId !== current.record.terminal?.resolutionId) return undefined;
    if (action.action === 'cancel-request' && current.record.terminal) return undefined;
    const delivery = current.record.delivery;
    const attemptId = delivery?.state === 'launch-intent' || delivery?.state === 'running' ? delivery.attemptId
      : delivery?.state === 'blocked' ? current.blockedAttemptId : undefined;
    if ((action.expectedAttemptId !== undefined || ['retry-delivery', 'skip-delivery', 'restart-session'].includes(action.action)) && action.expectedAttemptId !== attemptId) return undefined;
  }
  return action;
}
export function parseQaRecoveryState(input: unknown, current?: QaRecoveryCurrent): QaRecoveryStateMessage | undefined {
  const state = wire(input);
  if (!stateShape(state)) return undefined;
  if (current && (!sameQaTarget(state.target, current.target) || state.expectedRevision !== current.record.revision ||
      !sameQaTarget(state.target, { ...current.record.identity, viewGeneration: current.target.viewGeneration }))) return undefined;
  if (current?.recovery && (state.recovery.recoveryId !== current.recovery.recoveryId || current.recovery.controlEpoch !== undefined && state.recovery.controlEpoch !== current.recovery.controlEpoch)) return undefined;
  return state;
}

/** Observation and user-requested text preservation carry no canonical authority. */
export interface QaTransferQuery {
  readonly type: 'qa-transfer-query'; readonly target: QaTransferAction['target']; readonly recoveryId?: string | undefined; readonly afterCursor?: number | undefined;
}
export interface QaRecoveryTextAction {
  readonly type: 'qa-preserve-text'; readonly target: QaTransferAction['target']; readonly operationId: string;
  readonly kind: 'copy' | 'export'; readonly text: string;
}
export interface QaRecoveryTextState {
  readonly type: 'qa-preserve-text-state'; readonly target: QaTransferAction['target']; readonly operationId: string;
  readonly status: 'copied' | 'exported' | 'cancelled' | 'unavailable'; readonly message: string;
}
export const QA_RECOVERY_TEXT_BYTES = 4 * 1024 * 1024;
const transferQueryShape = ajv.compile<QaTransferQuery>(object({ type: Type.Literal('qa-transfer-query'), target: transferTarget, recoveryId: optional(id(256)), afterCursor: optional(revision) }));
const recoveryTextShape = ajv.compile<QaRecoveryTextAction>(object({ type: Type.Literal('qa-preserve-text'), target: transferTarget, operationId: id(256), kind: Type.Union([Type.Literal('copy'),Type.Literal('export')]), text: Type.String({ maxLength: QA_RECOVERY_TEXT_BYTES }) }));
export function parseQaTransferQuery(input: unknown): QaTransferQuery | undefined {
  const value = wire(input); return transferQueryShape(value) && !(value.recoveryId !== undefined && value.afterCursor !== undefined) ? value : undefined;
}
export function parseQaRecoveryTextAction(input: unknown): QaRecoveryTextAction | undefined {
  const value = wire(input, 6 * QA_RECOVERY_TEXT_BYTES + 32768);
  return recoveryTextShape(value) && new TextEncoder().encode(value.text).length <= QA_RECOVERY_TEXT_BYTES ? value : undefined;
}
export interface QaTransferOperationsState {
  readonly type: 'qa-transfer-operations'; readonly target: QaTransferAction['target']; readonly publication?: number | undefined;
  readonly operations: readonly { readonly recoveryId: string; readonly destinationSessionId: string }[];
  readonly nextCursor?: number | undefined;
}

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
}
export interface QaRecoverAction {
  readonly type: 'qa-recover'; readonly target: QaViewTarget; readonly expectedRevision: number;
  readonly recoveryId: string; readonly action: QaRecoveryControl;
  readonly resolutionId?: string | undefined; readonly expectedAttemptId?: string | undefined;
}
export interface QaRecoveryStateMessage {
  readonly type: 'qa-recovery-state'; readonly target: QaViewTarget;
  readonly expectedRevision: number; readonly recovery: QaRecoveryView;
}

const object = <T extends import('@sinclair/typebox').TProperties>(p: T) => Type.Object(p, { additionalProperties: false });
const optional = <T extends TSchema>(schema: T) => Type.Optional(Type.Unsafe<Static<T> | undefined>(schema));
const id = (maxLength = 1024) => Type.String({ minLength: 1, maxLength, pattern: '\\S' });
const revision = Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 1 });
const control = Type.Union((['retry-delivery', 'skip-delivery', 'restart-session', 'cancel-request', 'check-status', 'stop-and-recover', 'recover-new-chat'] as const).map(v => Type.Literal(v)));
export const QA_RECOVER_ACTION_SCHEMA = object({ type: Type.Literal('qa-recover'), target: QA_VIEW_TARGET_SCHEMA,
  expectedRevision: revision, recoveryId: id(256), action: control, resolutionId: optional(id(256)), expectedAttemptId: optional(id()) });
export const QA_RECOVERY_STATE_SCHEMA = object({ type: Type.Literal('qa-recovery-state'), target: QA_VIEW_TARGET_SCHEMA,
  expectedRevision: revision, recovery: object({ status: Type.Union((['available', 'checking', 'stopping', 'saving', 'failed'] as const).map(v => Type.Literal(v))),
    actions: Type.Array(control, { maxItems: 7, uniqueItems: true }), message: Type.String({ maxLength: 8192 }), recoveryId: optional(id(256)) }) });
const ajv = new Ajv({ strict: true, allErrors: true, coerceTypes: false, useDefaults: false, removeAdditional: false });
const actionShape = ajv.compile<QaRecoverAction>(QA_RECOVER_ACTION_SCHEMA);
const stateShape = ajv.compile<QaRecoveryStateMessage>(QA_RECOVERY_STATE_SCHEMA);
export const QA_RECOVERY_CONTROL_BYTES = 32768;
function wire(input: unknown): unknown {
  const value = copyQaWire(input, QA_RECOVERY_CONTROL_BYTES);
  const json = qaCanonicalJson(value, true);
  return json.ok && new TextEncoder().encode(json.value).byteLength <= QA_RECOVERY_CONTROL_BYTES ? value : undefined;
}
export interface QaRecoveryCurrent {
  readonly target: QaViewTarget; readonly record: QaRecord;
  /** Host receipt for a blocked delivery whose public projection omits its prior attempt. */
  readonly blockedAttemptId?: string | undefined;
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
  return state;
}

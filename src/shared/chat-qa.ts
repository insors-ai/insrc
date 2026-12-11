/** Provider-neutral Q&A contracts. Pure types and wire schemas, never host authority. */
import type { QaRequestWire, QaOutcomeWire, QaResponseV1, QaAnswer } from './chat-qa-schema.js';
import { QA_REQUEST_SCHEMA } from './chat-qa-schema.js';
import { validateQaRequest, validateQaOutcome, qaCanonicalJson } from './chat-qa-validation.js';
import { createQaMemoryStore } from './chat-qa-state.js';
export { QA_LIMITS, QA_REQUEST_SCHEMA, QA_OUTCOME_SCHEMA, QA_RESPONSE_SCHEMA } from './chat-qa-schema.js';
export type { QaOption, QaQuestion, QaValue, QaAnswer, QaResponseV1 } from './chat-qa-schema.js';
export type QaRequestV1 = QaRequestWire;
export type QaOutcome = QaOutcomeWire;
export const QaRequestV1 = Object.freeze({ schema: QA_REQUEST_SCHEMA, validate: validateQaRequest,
  canonical(request: QaRequestV1): string {
    const checked = validateQaRequest(request);
    if (!checked.ok) throw new Error('Invalid Q&A request.');
    const json = qaCanonicalJson(checked.value);
    if (!json.ok) throw new Error('Invalid Q&A request.');
    return json.value;
  } });
export const QaOutcome = Object.freeze({ validate: validateQaOutcome });
export type FeedbackMode = 'none' | 'comment' | 'alternative';
export interface QaValidationIssue { readonly questionId?: string | undefined; readonly property: string; readonly code: string; readonly message: string }
export type QaValidation<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly issues: readonly QaValidationIssue[] };
export interface QaIdentity { readonly repoKey: string; readonly sessionId: string; readonly originTurnId: string; readonly requestId: string; readonly requestHash: string }
export interface QaDraft { readonly answers: readonly QaAnswer[]; readonly activeQuestionId: string }
export interface QaTerminal { readonly resolutionId: string; readonly at: string; readonly response: QaResponseV1 }
export type QaDeliveryV1 = { readonly state: 'ready'; readonly resolutionId: string }
  | { readonly state: 'launch-intent'; readonly resolutionId: string; readonly attemptId: string }
  | { readonly state: 'running'; readonly resolutionId: string; readonly attemptId: string; readonly continuationTurnId: string; readonly pid: number; readonly startedAt: number }
  | { readonly state: 'completed'; readonly resolutionId: string; readonly continuationTurnId: string }
  | { readonly state: 'blocked'; readonly resolutionId: string; readonly reason: 'delivery-unknown' | 'failed' | 'unsupported'; readonly message: string };
export type QaDelivery = QaDeliveryV1
  | { readonly state: 'skipped'; readonly resolutionId: string; readonly recoveryId: string; readonly at: string };
export interface QaRecord { readonly identity: QaIdentity; readonly request: QaRequestV1; readonly revision: number;
  readonly phase: 'preparing' | 'pending' | 'resolved' | 'blocked'; readonly draft: QaDraft;
  readonly terminal?: QaTerminal | undefined; readonly delivery?: QaDelivery | undefined }
export interface QaMutationTarget { readonly identity: QaIdentity; readonly expectedRevision: number; readonly viewGeneration: number }
export type QaMutation = { readonly kind: 'patch-draft'; readonly target: QaMutationTarget; readonly questionId: string; readonly answer: QaAnswer | null; readonly activeQuestionId: string }
  | { readonly kind: 'resolve'; readonly target: QaMutationTarget; readonly resolutionId: string; readonly outcome: QaOutcome };
export type QaMutationResult = { readonly ok: true; readonly record: QaRecord; readonly savedRevision: number }
  | { readonly ok: false; readonly code: 'stale' | 'invalid' | 'not-owner' | 'storage' | 'unsupported'; readonly current?: QaRecord | undefined; readonly issues?: readonly QaValidationIssue[] | undefined };
export interface QaStore { read(identity: QaIdentity): Promise<QaRecord | undefined>; mutate(command: QaMutation): Promise<QaMutationResult> }
export interface QaProducerProof { readonly originTurnId: string; readonly nativeSessionId: string; readonly terminalObserved: boolean; readonly processExitVerified: boolean }
export type QaHostMutation = { readonly kind: 'admit'; readonly identity: QaIdentity; readonly request: QaRequestV1; readonly proof: QaProducerProof }
  | { readonly kind: 'activate'; readonly identity: QaIdentity; readonly expectedRevision: number; readonly proof: QaProducerProof }
  | { readonly kind: 'delivery-transition'; readonly identity: QaIdentity; readonly expectedRevision: number; readonly resolutionId: string; readonly next: QaDelivery; readonly ownershipToken: string };
export type QaRecoveryAction = 'retry-delivery' | 'skip-delivery' | 'restart-session' | 'cancel-request';
export type QaRecoveryControl = QaRecoveryAction | 'check-status' | 'stop-and-recover' | 'recover-new-chat';
export interface QaRecoveryRequest {
  readonly identity: QaIdentity; readonly expectedRevision: number; readonly recoveryId: string; readonly action: QaRecoveryAction;
  readonly resolutionId?: string | undefined; readonly expectedAttemptId?: string | undefined;
}
/** References only. The host verifies these against its scoped authorization/process registry. */
export interface QaRecoveryProof { readonly authorizationId: string; readonly ownershipToken: string; readonly processProofRef: string }
export interface QaRecoveryCommit { readonly kind: 'recover'; readonly request: QaRecoveryRequest; readonly proof: QaRecoveryProof }
export interface QaRecoveryEvent {
  readonly recoveryId: string; readonly identity: QaIdentity; readonly action: QaRecoveryAction; readonly at: string;
  readonly resolutionId?: string | undefined; readonly priorAttemptId?: string | undefined;
  readonly nextAttemptId?: string | undefined; readonly bindingHash?: string | undefined;
}
/** Trusted, command-bound facts returned by the host registry, never by the browser/model. */
export interface QaRecoveryAuthorization {
  readonly request: QaRecoveryRequest; readonly proof: QaRecoveryProof; readonly at: string;
  readonly priorProcess: 'exit-proven' | 'no-child-proven';
  readonly priorAttemptId?: string | undefined; readonly nextAttemptId?: string | undefined;
  readonly bindingHash?: string | undefined; readonly cancellationResolutionId?: string | undefined;
}
export interface QaHostStore extends QaStore { commitHost(command: QaHostMutation | QaRecoveryCommit): Promise<QaMutationResult> }
export const QaHostStore = Object.freeze({ memory: createQaMemoryStore });
export interface QaMemoryContext {
  readonly identity: QaIdentity; currentViewGeneration(): number; owns(token: string): boolean; verifiesProducer(proof: QaProducerProof): boolean;
  /** New admission version is opt-in; supported existing v2 state is never downgraded. */
  readonly qaVersion?: 1 | 2 | undefined;
  recoveryHistory?(identity: QaIdentity): { readonly commands: ReadonlyMap<string, QaRecoveryCommit>; readonly attemptIds: readonly string[] };
  /** Absence explicitly refuses recovery; normal v1 behavior is unchanged. */
  authorizeRecovery?(request: QaRecoveryRequest, proof: QaRecoveryProof): QaRecoveryAuthorization | undefined;
}
export interface QaQueueBarrier { readonly identity: QaIdentity; readonly resolutionId?: string | undefined; readonly reason: 'pending' | 'delivery' | 'blocked' }
export interface QaContinuationItem { readonly kind: 'qa-continuation'; readonly key: string; readonly identity: QaIdentity; readonly resolutionId: string; readonly response: QaResponseV1; readonly providerSessionId: string }
export interface QaDispatchEligibility { readonly allowed: boolean; readonly barrier?: QaQueueBarrier | undefined; readonly reason?: string | undefined }
export interface QaDeliveryAttempt {
  readonly key: string; readonly attemptId: string; readonly recoveryId?: string | undefined;
  readonly bindingHash: string; readonly state: 'reserved' | 'spawned' | 'completed' | 'failed' | 'unknown' | 'skipped';
}
export interface QaRecoveryTransfer {
  readonly recoveryId: string; readonly fromSessionId: string; readonly toSessionId: string;
  readonly queuedMessageKeys: readonly string[];
}

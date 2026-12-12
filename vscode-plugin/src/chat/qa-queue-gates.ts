/** Private queue metadata. A session owns at most one gate; a producer gate belongs
 * to its ordinary lease epoch and is not another execution slot. Snapshot stages
 * explain waits only. They never authorize clearing a gate or launching work. */
import type { QaIdentity, QaProducerProof } from '../../../src/shared/chat-qa.js';
import { qaCanonicalJson } from '../../../src/shared/chat-qa-validation.js';
import type { LeaseToken } from './chat-queue-store.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
import type { SegmentCursor } from './session-output.js';
import type { TurnEvent } from './stream-events.js';

export type QaGateStage = 'producer' | 'pending' | 'delivery' | 'needs-attention' | 'recovering';
export interface QaGateStatus { readonly sessionId: string; readonly stage: QaGateStage | 'unknown' }
export interface QaSessionGate extends QaGateStatus {
  readonly stage: QaGateStage;
  readonly originTurnId: string;
  readonly producerEpoch: string;
  readonly providerBindingHash: string;
  readonly identity?: QaIdentity | undefined;
  readonly hasCandidate: boolean;
}
export type QaProducerToken = LeaseToken | { readonly sessionId: string; readonly epoch: string; readonly continuationKey: string; readonly originTurnId: string };
export type QaProducerSettlement = (
  | { readonly kind: 'no-request' }
  | { readonly kind: 'pending'; readonly identity: QaIdentity; readonly cursor?: SegmentCursor }
) & { readonly proof: QaProducerProof; readonly terminal: Extract<TurnEvent, { kind: 'done' }> };
export interface QaQueueGatePort {
  captureOrigin(token: LeaseToken, intent: QaProducerIntent): boolean;
  read(sessionId: string): QaSessionGate | undefined;
  reserveProducer(token: LeaseToken, providerBindingHash: string): boolean;
  /** Host reconciler only: canonical admission/file fsync occurs outside SQLite
   * before a pending handoff. The terminal must correlate with that native origin.
   * This metadata port cannot construct or approve a canonical Q&A request. */
  settleProducer(token: QaProducerToken, providerBindingHash: string, settlement: QaProducerSettlement): boolean;
}
export const qaGateId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 1024 && /\S/.test(value);
export const qaGateHash = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export const sameQaGateIdentity = (a: QaIdentity | undefined, b: QaIdentity): boolean => a !== undefined &&
  (['repoKey', 'sessionId', 'originTurnId', 'requestId', 'requestHash'] as const).every(key => a[key] === b[key]);
const stages: readonly string[] = ['producer', 'pending', 'delivery', 'needs-attention', 'recovering'];
export function qaGateStatus(row: Record<string, unknown>): QaGateStatus {
  if (!qaGateId(row['session_id'])) throw Error('Q&A gate has an unknown session; preserve queue');
  return { sessionId: row['session_id'], stage: stages.includes(String(row['stage'])) ? row['stage'] as QaGateStage : 'unknown' };
}
export function qaGateIdentity(value: unknown): QaIdentity | undefined {
  const canonical = qaCanonicalJson(value, true);
  if (!canonical.ok || canonical.value.length > 8192) return undefined;
  const identity = JSON.parse(canonical.value) as QaIdentity;
  if (!identity || Object.keys(identity).sort().join(',') !== 'originTurnId,repoKey,requestHash,requestId,sessionId' ||
      !qaGateId(identity.repoKey) || !qaGateId(identity.sessionId) || !qaGateId(identity.originTurnId) || !qaGateId(identity.requestId) || !qaGateHash(identity.requestHash)) return undefined;
  return identity;
}
export function readQaSessionGate(row: Record<string, unknown>): QaSessionGate {
  const status = qaGateStatus(row);
  if (status.stage === 'unknown' || !qaGateId(row['origin_turn_id']) || !qaGateId(row['producer_epoch']) || !qaGateHash(row['provider_binding_hash']))
    throw Error('Q&A gate metadata is damaged; preserve its barrier');
  let identity: QaIdentity | undefined;
  if (row['identity_json'] != null) {
    if (typeof row['identity_json'] !== 'string' || row['identity_json'].length > 8192) throw Error('Q&A gate identity is oversized or malformed');
    try { identity = qaGateIdentity(JSON.parse(row['identity_json'])); } catch { /* refuse below */ }
    if (!identity || identity.sessionId !== status.sessionId || identity.originTurnId !== row['origin_turn_id']) throw Error('Q&A gate identity mismatch');
  }
  if ((status.stage === 'pending' || status.stage === 'delivery') && !identity) throw Error('Q&A gate identity is missing');
  return { ...status, stage: status.stage, originTurnId: row['origin_turn_id'], producerEpoch: row['producer_epoch'],
    providerBindingHash: row['provider_binding_hash'], ...(identity ? { identity } : {}), hasCandidate: row['candidate_json'] != null || row['candidate_hash'] != null };
}
export function projectQaGateStatus(row: Record<string, unknown>): QaGateStatus {
  const status = qaGateStatus(row);
  try { readQaSessionGate(row); return status; } catch { return { sessionId: status.sessionId, stage: 'unknown' }; }
}

/** Canonical head -> private queue metadata. No provider launch, transcript fallback,
 * ordinary message insertion, or execution-lease release occurs here. */
import type { QaIdentity, QaRecord, QaRecoveryEvent, QaDeliveryAttempt } from '../../../src/shared/chat-qa.js';
import type { SqliteDatabase } from './chat-queue-store.js';
import type { QaSessionCapability } from './qa-session-routing.js';
import { inspectNativeQaCapability } from './qa-session-routing.js';
import { qaGateIdentity, qaGateId, sameQaGateIdentity } from './qa-queue-gates.js';
import { observeProcess, processDeparted } from './session-lock.js';
import { qaWithinPermissionCeiling } from './qa-restart-binding.js';
import { qaMetadataHash, qaMetadataJson, readQaOriginBinding } from './qa-origin-binding.js';
import type { QaOriginBinding } from './qa-origin-binding.js';

export interface QaHeadObservation { readonly kind: 'qa-head-observation' }
interface Observation { identity: QaIdentity; record?: QaRecord; events: readonly QaRecoveryEvent[]; status: 'verified' | 'missing' | 'unknown' }
const observations = new WeakMap<QaHeadObservation, Observation>();
/** Physical inspection/fsync finishes BEFORE the SQLite transaction. The token is
 * opaque, scoped, detached from mutable snapshots, and cannot be supplied by UI. */
export async function observeQaOutcome(capability: QaSessionCapability, input: QaIdentity): Promise<QaHeadObservation> {
  const identity = qaGateIdentity(input); if (!identity) throw Error('Invalid Q&A identity');
  let observation: Observation = { identity, events: [], status: 'unknown' };
  try {
    const head = await inspectNativeQaCapability(capability, identity);
    if (head?.kind === 'supported' && head.capability.safeToMutate) {
      const record = head.records.find(r => sameQaGateIdentity(r.identity, identity));
      observation = { identity, status: record ? 'verified' : 'missing', ...(record ? { record: JSON.parse(qaMetadataJson(record)) as QaRecord } : {}),
        events: head.state.version === 2 ? JSON.parse(qaMetadataJson(head.state.recoveryEvents)) as QaRecoveryEvent[] : [] };
    }
  } catch { /* An unreadable/unsupported head is never absence. */ }
  const token = Object.freeze({ kind: 'qa-head-observation' as const }); observations.set(token, observation); return token;
}
/** Host-only detached facts from an admitted native observation token. */
export function readQaHeadObservation(token: QaHeadObservation): Observation | undefined {
  const observation = observations.get(token); return observation ? structuredClone(observation) : undefined;
}
export function qaOutcomeKey(identity: QaIdentity, resolutionId: string): string {
  if (!qaGateIdentity(identity) || !qaGateId(resolutionId)) throw Error('Invalid Q&A outcome identity');
  return qaMetadataHash([identity.repoKey, identity.sessionId, identity.originTurnId, identity.requestId, identity.requestHash, resolutionId]);
}
export interface QaOutcomeMetadata {
  readonly key: string; readonly identity: QaIdentity; readonly resolutionId: string; readonly binding: QaOriginBinding;
  readonly responseHash: string; readonly stage: string; readonly attemptId?: string;
  readonly headRevision: number; readonly attempts: readonly QaDeliveryAttempt[];
}
export type QaReconcileResult = { readonly kind: 'applied'; readonly outcome: QaOutcomeMetadata }
  | { readonly kind: 'pending' | 'stale' | 'missing' | 'unknown' | 'conflict' | 'unbound' };
export interface QaQueueOutcomePort {
  read(key: string): QaOutcomeMetadata | undefined;
  /** Original binding stays immutable; dispatch uses this current-attempt binding. */
  binding(key: string, attemptId?: string): QaOriginBinding | undefined;
  /** expectedAttemptId is the current pointer (null for none), never a new id. */
  reconcile(observation: QaHeadObservation, expectedAttemptId: string | null): QaReconcileResult;
}
/** Caller provides the queue's existing BEGIN IMMEDIATE wrapper, never another DB. */
export function createQaQueueOutcomes(db: SqliteDatabase, repoKey: string, now: () => number,
  write: <T>(work: () => T) => T): QaQueueOutcomePort {
  const root = (key: string) => db.prepare('SELECT * FROM qa_continuations WHERE key=?').get(key);
  const bindingFor = (key: string, attemptId?: string): QaOriginBinding | undefined => {
    const row = root(key); if (!row) return undefined;
    const original = readQaOriginBinding(JSON.parse(String(row['origin_binding_json']))); if (!original) return undefined;
    const current = attemptId ?? (row['attempt_id'] == null ? undefined : String(row['attempt_id']));
    if (!current) return original;
    const attempt = db.prepare('SELECT binding_json,binding_hash FROM qa_attempts WHERE outcome_key=? AND attempt_id=?').get(key, current);
    const binding = attempt?.['binding_json'] == null ? original : readQaOriginBinding(JSON.parse(String(attempt['binding_json'])));
    return binding && qaWithinPermissionCeiling(binding.intent, original.intent) && qaMetadataHash(binding) === attempt?.['binding_hash'] ? binding : undefined;
  };
  const read = (key: string): QaOutcomeMetadata | undefined => {
    const row = root(key); if (!row) return undefined;
    const identity = qaGateIdentity(JSON.parse(String(row['identity_json']))), binding = readQaOriginBinding(JSON.parse(String(row['origin_binding_json'])));
    if (!identity || !binding || binding.cursor.sessionId !== identity.sessionId || binding.cursor.turnId !== identity.originTurnId ||
        qaOutcomeKey(identity, String(row['resolution_id'])) !== key) throw Error('Damaged Q&A outcome metadata');
    return { key, identity, resolutionId: String(row['resolution_id']), binding, responseHash: String(row['response_hash']), stage: String(row['launch_stage']),
      ...(row['attempt_id'] != null ? { attemptId: String(row['attempt_id']) } : {}), headRevision: Number(row['head_revision']),
      attempts: db.prepare('SELECT * FROM qa_attempts WHERE outcome_key=? ORDER BY rowid').all(key).map(a => ({ key, attemptId: String(a['attempt_id']), bindingHash: String(a['binding_hash']),
        state: a['state'] as QaDeliveryAttempt['state'], ...(a['recovery_id'] != null ? { recoveryId: String(a['recovery_id']) } : {}) })) };
  };
  return Object.freeze({ read: (key: string) => write(() => read(key)), binding: bindingFor, reconcile: (token: QaHeadObservation, expected: string | null): QaReconcileResult => write(() => {
    const observation = observations.get(token); if (!observation || observation.identity.repoKey !== repoKey) return { kind: 'unknown' };
    const { identity, record } = observation;
    const gate = db.prepare('SELECT * FROM qa_gates WHERE session_id=?').get(identity.sessionId);
    let matchingGate = false;
    try { matchingGate = !!gate && gate['identity_json'] != null && sameQaGateIdentity(qaGateIdentity(JSON.parse(String(gate['identity_json']))), identity); } catch { /* damaged gate stays closed */ }
    const quarantine = (kind: 'unknown' | 'missing' | 'conflict' | 'unbound'): QaReconcileResult => {
      if (matchingGate) db.prepare("UPDATE qa_gates SET stage='needs-attention',updated_at=? WHERE session_id=?").run(now(), identity.sessionId);
      // A verified orphan (or an existing outcome with a lost gate) still blocks
      // dispatch. NULL provenance explicitly grants no producer/native authority.
      const known = record?.terminal || db.prepare("SELECT key FROM qa_continuations WHERE identity_json=? AND launch_stage NOT IN ('completed','skipped')").get(qaMetadataJson(identity));
      if (!gate && known) db.prepare("INSERT INTO qa_gates(session_id,origin_turn_id,stage,identity_json,updated_at) VALUES (?,?,'needs-attention',?,?)")
        .run(identity.sessionId, identity.originTurnId, qaMetadataJson(identity), now());
      // Preserve every receipt and pointer. Negative observations authorize no cleanup.
      db.prepare("UPDATE qa_continuations SET launch_stage='unknown' WHERE identity_json=? AND launch_stage NOT IN ('completed','skipped')")
        .run(qaMetadataJson(identity));
      return { kind };
    };
    if (observation.status !== 'verified' || !record) return quarantine(observation.status === 'missing' ? 'missing' : 'unknown');
    if (!record.terminal || !record.delivery) return { kind: 'pending' };
    const resolution = record.terminal.resolutionId, key = qaOutcomeKey(identity, resolution), existing = root(key);
    if ((existing?.['attempt_id'] ?? null) !== expected) return { kind: 'stale' };
    const events = observation.events.filter(e => sameQaGateIdentity(e.identity, identity) && e.resolutionId === resolution);
    const headHash = qaMetadataHash({ record, events }), responseHash = qaMetadataHash(record.terminal.response);
    if (existing && Number(existing['head_revision']) > record.revision) return { kind: 'stale' };
    if (existing && (existing['identity_json'] !== qaMetadataJson(identity) || existing['response_hash'] !== responseHash ||
        Number(existing['head_revision']) === record.revision && existing['head_hash'] !== headHash)) return quarantine('conflict');
    let binding: QaOriginBinding | undefined;
    try { binding = readQaOriginBinding(JSON.parse(String(existing?.['origin_binding_json'] ?? (matchingGate ? gate?.['origin_binding_json'] : undefined)))); } catch { /* unbound */ }
    if (!binding || binding.cursor.sessionId !== identity.sessionId || binding.cursor.turnId !== identity.originTurnId) return quarantine('unbound');
    if (matchingGate && gate?.['origin_binding_json'] != null && gate['origin_binding_json'] !== qaMetadataJson(binding)) return quarantine('conflict');
    // Another request/generation owns the session; an old observation cannot alter its barrier.
    if (gate && !matchingGate) return { kind: 'stale' };
    const active = db.prepare("SELECT key FROM qa_continuations WHERE session_id=? AND key<>? AND launch_stage NOT IN ('completed','skipped')").get(identity.sessionId, key);
    if (active) return quarantine('conflict');
    const collision = db.prepare('SELECT key FROM qa_continuations WHERE session_id=? AND resolution_id=? AND key<>?').get(identity.sessionId, resolution, key);
    if (collision) return quarantine('conflict');
    const delivery = record.delivery;
    let attemptId = existing?.['attempt_id'] == null ? undefined : String(existing['attempt_id']);
    const latestAttempt = events.filter(e => e.nextAttemptId !== undefined).at(-1)?.nextAttemptId;
    // Completed/blocked/skipped deliberately omit attemptId. Their current attempt
    // still comes from the canonical ledger, even if every intermediate head was missed.
    const canonicalAttempt = 'attemptId' in delivery ? delivery.attemptId : latestAttempt ??
      (delivery.state === 'skipped' ? events.at(-1)?.priorAttemptId : attemptId);
    let attemptBinding = attemptId ? bindingFor(key, attemptId) : binding;
    if (!attemptBinding) return quarantine('conflict');
    const additions: { id: string; recoveryId?: string; state: 'reserved' | 'unknown'; binding: QaOriginBinding }[] = [];
    if (canonicalAttempt !== attemptId) {
      const chain = events.filter(e => e.nextAttemptId !== undefined);
      if (attemptId === undefined && chain[0]?.priorAttemptId !== undefined) {
        attemptId = chain[0].priorAttemptId; additions.push({ id: attemptId, state: 'unknown', binding: attemptBinding });
      }
      const start = chain.findIndex(e => e.priorAttemptId === attemptId);
      if (start >= 0) for (const event of chain.slice(start)) {
        if (event.priorAttemptId !== attemptId) return quarantine('conflict');
        if (event.action === 'restart-session') {
          const receipt = db.prepare('SELECT command_json,operation_json,binding_json FROM qa_controls WHERE recovery_id=?').get(event.recoveryId);
          try {
            const command = JSON.parse(String(receipt?.['command_json'])) as { action: string; target: QaIdentity; resolutionId?: string; expectedAttemptId?: string };
            const operation = JSON.parse(String(receipt?.['operation_json'])) as { kind?: string; authorization?: { nextAttemptId?: string; bindingHash?: string } };
            const next = readQaOriginBinding(JSON.parse(String(receipt?.['binding_json'])));
            if (!next || command.action !== 'restart-session' || !sameQaGateIdentity(command.target, identity) || command.resolutionId !== resolution || command.expectedAttemptId !== event.priorAttemptId ||
                operation.kind !== 'recover' || operation.authorization?.nextAttemptId !== event.nextAttemptId || operation.authorization?.bindingHash !== event.bindingHash ||
                !qaWithinPermissionCeiling(next.intent, binding.intent) || next.nativeSessionId === attemptBinding.nativeSessionId) return quarantine('conflict');
            attemptBinding = next;
          } catch { return quarantine('unbound'); }
        }
        if (event.bindingHash !== qaMetadataHash(attemptBinding)) return quarantine('conflict');
        attemptId = event.nextAttemptId!;
        additions.push({ id: attemptId, recoveryId: event.recoveryId, state: 'unknown', binding: attemptBinding });
        if (attemptId === canonicalAttempt) break;
      }
      if (attemptId !== canonicalAttempt) {
        if (attemptId !== undefined || chain.length || canonicalAttempt === undefined) return quarantine('conflict');
        attemptId = canonicalAttempt; additions.push({ id: attemptId, state: delivery.state === 'launch-intent' ? 'reserved' : 'unknown', binding: attemptBinding });
      }
    }
    if (delivery.state === 'ready' && attemptId !== undefined || existing && ['completed', 'skipped'].includes(String(existing['launch_stage'])) && existing['launch_stage'] !== delivery.state) return { kind: 'stale' };
    for (const addition of additions) {
      if (db.prepare('SELECT attempt_id FROM qa_attempts WHERE outcome_key=? AND attempt_id=?').get(key, addition.id) ||
          addition.recoveryId && db.prepare('SELECT attempt_id FROM qa_attempts WHERE outcome_key=? AND recovery_id=?').get(key, addition.recoveryId)) return quarantine('conflict');
    }
    if (attemptId !== undefined && !additions.some(a => a.id === attemptId)) {
      const attempt = db.prepare('SELECT binding_hash FROM qa_attempts WHERE outcome_key=? AND attempt_id=?').get(key, attemptId);
      if (attempt?.['binding_hash'] !== qaMetadataHash(attemptBinding)) return quarantine('conflict');
    }
    if (!existing) db.prepare(`INSERT INTO qa_continuations(key,session_id,resolution_id,identity_json,origin_binding_json,response_hash,head_revision,head_hash,launch_stage)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(key, identity.sessionId, resolution, qaMetadataJson(identity), qaMetadataJson(binding), responseHash, record.revision, headHash, delivery.state);
    for (const addition of additions) db.prepare('INSERT INTO qa_attempts(outcome_key,attempt_id,recovery_id,binding_hash,binding_json,state) VALUES (?,?,?,?,?,?)')
      .run(key, addition.id, addition.recoveryId ?? null, qaMetadataHash(addition.binding), qaMetadataJson(addition.binding), addition.state);
    if ((existing?.['attempt_id'] ?? undefined) !== attemptId) db.prepare(`UPDATE qa_continuations
      SET process_receipt_json=NULL,completion_receipt_json=NULL,continuation_turn_id=NULL,claim_epoch=NULL WHERE key=?`).run(key);
    const receipt = qaMetadataJson({ headRevision: record.revision, headHash, delivery });
    db.prepare(`UPDATE qa_continuations SET attempt_id=?,head_revision=?,head_hash=?,launch_stage=?,continuation_turn_id=COALESCE(?,continuation_turn_id),
      completion_receipt_json=CASE WHEN ? IN ('completed','skipped') THEN ? ELSE completion_receipt_json END WHERE key=?`)
      .run(attemptId ?? null, record.revision, headHash, delivery.state, 'continuationTurnId' in delivery ? delivery.continuationTurnId : null, delivery.state, receipt, key);
    if (delivery.state === 'running') db.prepare('UPDATE qa_continuations SET process_receipt_json=? WHERE key=?').run(receipt, key);
    if (delivery.state === 'blocked' && attemptId) db.prepare('UPDATE qa_attempts SET state=?,result_receipt_json=? WHERE outcome_key=? AND attempt_id=?')
      .run(delivery.reason === 'failed' ? 'failed' : 'unknown', receipt, key, attemptId);
    if (delivery.state === 'running' && attemptId) db.prepare("UPDATE qa_attempts SET state='spawned',process_receipt_json=? WHERE outcome_key=? AND attempt_id=?")
      .run(receipt, key, attemptId);
    if (delivery.state === 'completed' && attemptId) db.prepare("UPDATE qa_attempts SET state='completed',result_receipt_json=? WHERE outcome_key=? AND attempt_id=?").run(receipt, key, attemptId);
    // Skip is a disposition, not evidence that a previously spawned child vanished.
    const settled = delivery.state === 'completed' || delivery.state === 'skipped';
    const lease = db.prepare('SELECT session_id FROM session_leases WHERE session_id=?').get(identity.sessionId);
    const attempts = db.prepare('SELECT attempt_id,process_receipt_json,closure_proof_json FROM qa_attempts WHERE outcome_key=?').all(key);
    const childrenDeparted = attempts.every(attempt => {
      try {
        if (attempt['closure_proof_json'] != null) {
          const closure = JSON.parse(String(attempt['closure_proof_json'])) as { identity: QaIdentity; attemptId: string; fact: { disposition: string; state: { sealed: boolean; pending: unknown[]; sessionId: string } } };
          if (sameQaGateIdentity(closure.identity, identity) && closure.attemptId === attempt['attempt_id'] && closure.fact.state.sessionId === identity.sessionId && closure.fact.state.sealed && closure.fact.state.pending.length === 0 &&
              ['exit-proven', 'no-child-proven'].includes(closure.fact.disposition)) return true;
        }
        const process = JSON.parse(String(attempt['process_receipt_json'])) as { delivery?: { state?: string; pid?: number; startedAt?: number } };
        const receipt = process.delivery;
        return receipt?.state === 'running' && Number.isSafeInteger(receipt.pid) && Number.isSafeInteger(receipt.startedAt) &&
          processDeparted(observeProcess(receipt.pid), receipt.startedAt);
      } catch { return false; }
    }) && (delivery.state !== 'completed' || attempts.length > 0);
    const control = db.prepare("SELECT recovery_id FROM qa_controls WHERE current_session_id=? AND state NOT IN ('settled','failed')").get(identity.sessionId);
    if (settled && !lease && !control && childrenDeparted && matchingGate) db.prepare('DELETE FROM qa_gates WHERE session_id=?').run(identity.sessionId);
    else if (matchingGate) db.prepare("UPDATE qa_gates SET stage=?,resolution_id=?,updated_at=?,producer_epoch=?,provider_binding_hash=?,origin_intent_json=?,origin_binding_json=? WHERE session_id=?")
      .run(settled ? 'needs-attention' : delivery.state === 'blocked' ? 'needs-attention' : 'delivery', resolution, now(), binding.producerEpoch, qaMetadataHash(binding.intent), qaMetadataJson(binding.intent), qaMetadataJson(binding), identity.sessionId);
    else if (!settled || !childrenDeparted || lease) db.prepare(`INSERT INTO qa_gates(session_id,origin_turn_id,producer_epoch,provider_binding_hash,origin_intent_json,origin_binding_json,stage,identity_json,resolution_id,updated_at)
      VALUES (?,?,?,?,?,?,?, ?,?,?)`).run(identity.sessionId, identity.originTurnId, binding.producerEpoch, qaMetadataHash(binding.intent), qaMetadataJson(binding.intent), qaMetadataJson(binding), settled ? 'needs-attention' : 'delivery', qaMetadataJson(identity), resolution, now());
    return { kind: 'applied', outcome: read(key)! };
  }) });
}

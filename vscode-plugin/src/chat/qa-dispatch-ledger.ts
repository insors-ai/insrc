/** Internal outcome execution custody. Canonical file observations precede these
 * short transactions; this port never sends a prompt or treats absence as proof. */
import { validateQaRequest } from '../../../src/shared/chat-qa-validation.js';
import type { TurnEvent } from './stream-events.js';
import type { QaProducerToken } from './qa-queue-gates.js';
import type { QaStagedCandidate } from './qa-producer-ledger.js';
import { randomUUID } from 'node:crypto';
import type { QaContinuationItem, QaIdentity, QaRecord } from '../../../src/shared/chat-qa.js';
import type { SqliteDatabase, LeaseClaim } from './chat-queue-store.js';
import { REPO_TURN_CAPACITY } from './chat-queue-store.js';
import { qaMetadataHash, qaMetadataJson, readQaOriginBinding } from './qa-origin-binding.js';
import type { QaOriginBinding } from './qa-origin-binding.js';
import { qaWithinPermissionCeiling } from './qa-restart-binding.js';
import { qaGateId, sameQaGateIdentity } from './qa-queue-gates.js';
import { readQaHeadObservation, qaOutcomeKey } from './qa-queue-outcomes.js';
import type { QaHeadObservation } from './qa-queue-outcomes.js';
import { observeProcess } from './session-lock.js';
import { qaNativeChildReceipt } from './qa-native-child.js';
import type { QaNativeChild } from './qa-native-child.js';
import { readQaProcessProof } from './qa-execution-scope.js';
import type { QaProcessProof, QaScopeState } from './qa-execution-scope.js';
export interface QaDispatchToken {
  readonly sessionId: string; readonly key: string; readonly epoch: string;
  readonly attemptId: string; readonly turnId: string; readonly controlEpoch: string | null;
}
export interface QaDispatchReservation {
  readonly token: QaDispatchToken; readonly item: QaContinuationItem;
  readonly binding: QaOriginBinding; readonly record: QaRecord;
}
const dispatchGrants = new WeakMap<QaDispatchReservation, { data: QaDispatchReservation; taken?: boolean; current(): boolean }>();
/** Actual broker provenance/current authority; a serialized or cloned packet is inert. */
export function readQaDispatchGrant(reservation: QaDispatchReservation): { data: QaDispatchReservation; taken?: boolean; current(): boolean } | undefined {
  const grant = dispatchGrants.get(reservation); return grant ? { data: structuredClone(grant.data), current: grant.current } : undefined;
}
/** One native host invocation per original broker grant, even before completion. */
export function takeQaDispatchGrant(reservation: QaDispatchReservation): ReturnType<typeof readQaDispatchGrant> {
  const grant = dispatchGrants.get(reservation);
  if (!grant || grant.taken || !grant.current()) return undefined;
  grant.taken = true; return readQaDispatchGrant(reservation);
}
export interface QaDispatchEvidence {
  readonly candidate?: QaStagedCandidate; readonly issue?: string; readonly source?: NonNullable<ReturnType<typeof qaNativeChildReceipt>>;
  readonly terminals: readonly { source: NonNullable<ReturnType<typeof qaNativeChildReceipt>>; event: Extract<TurnEvent, {kind:'done'}> }[];
}
export interface QaDispatchLedger {
  evidence(token: QaDispatchToken): QaDispatchEvidence;
  candidate(token: QaDispatchToken, event: Extract<TurnEvent, {kind:'qa-request-candidate'}>, child: QaNativeChild): boolean;
  terminal(token: QaDispatchToken, event: Extract<TurnEvent, {kind:'done'}>, child: QaNativeChild): boolean;
  attention(token: QaDispatchToken, code: string, child?: QaNativeChild): void;
  eligible(): readonly QaIdentity[];
  claim(head: QaHeadObservation, owner: LeaseClaim): QaDispatchReservation | undefined;
  owns(token: QaDispatchToken): boolean;
  retained(token: QaDispatchToken): boolean;
  launch(token: QaDispatchToken, head: QaHeadObservation): boolean;
  canSpawn(token: QaDispatchToken): boolean;
  attach(token: QaDispatchToken, child: QaNativeChild): boolean;
  closure(token: QaDispatchToken, proof: QaProcessProof): boolean;
  retire(token: QaDispatchToken, head: QaHeadObservation): boolean;
  repairCompleted(head: QaHeadObservation, owner: LeaseClaim): boolean;
  reserveNext(token: QaDispatchToken, completed: QaHeadObservation): QaProducerToken | undefined;
  retireTransferred(token: QaDispatchToken, pending: QaHeadObservation): boolean;
}
export function createQaDispatchLedger(db: SqliteDatabase, repoKey: string, now: () => number,
  write: <T>(work: () => T) => T): QaDispatchLedger {
  const lease = (token: QaDispatchToken) => db.prepare('SELECT * FROM session_leases WHERE session_id=? AND epoch=? AND continuation_key=?').get(token.sessionId, token.epoch, token.key);
  const attempt = (token: QaDispatchToken) => db.prepare('SELECT * FROM qa_attempts WHERE outcome_key=? AND attempt_id=?').get(token.key, token.attemptId);
  const native = (owner: LeaseClaim): boolean => {
    const observed = observeProcess(process.pid), registered = db.prepare('SELECT pid,pid_started_at FROM presence WHERE window_key=?').get(owner.windowKey);
    return qaGateId(owner.windowKey) && observed.kind === 'present' && owner.pid === process.pid && owner.pidStartedAt === observed.startedAt && registered?.['pid'] === owner.pid && registered['pid_started_at'] === owner.pidStartedAt;
  };
  const custody = (token: QaDispatchToken): boolean => {
    const held = lease(token), current = db.prepare('SELECT attempt_id,claim_epoch,continuation_turn_id FROM qa_continuations WHERE key=? AND session_id=?').get(token.key, token.sessionId);
    if (!held || current?.['attempt_id'] !== token.attemptId || current['claim_epoch'] !== token.epoch || current['continuation_turn_id'] !== token.turnId || !native({ windowKey: String(held['window_key']), pid: Number(held['pid']), pidStartedAt: Number(held['pid_started_at']) })) return false;
    try { const reservation = JSON.parse(String(attempt(token)?.['dispatch_receipt_json'])) as { token: QaDispatchToken }; return qaMetadataJson(reservation.token) === qaMetadataJson(token); } catch { return false; }
  };
  const owns = (token: QaDispatchToken): boolean => {
    if (!custody(token)) return false;
    const gate = db.prepare('SELECT identity_json,control_epoch FROM qa_gates WHERE session_id=?').get(token.sessionId), root = db.prepare('SELECT identity_json FROM qa_continuations WHERE key=?').get(token.key);
    return gate?.['identity_json'] === root?.['identity_json'] && (gate?.['control_epoch'] ?? null) === token.controlEpoch &&
      !db.prepare("SELECT recovery_id FROM qa_controls WHERE current_session_id=? AND state NOT IN ('settled','failed')").get(token.sessionId);
  };
  const attention = (token: QaDispatchToken, code: string, child?: QaNativeChild) => {
    if (!custody(token)) return;
    const row = attempt(token)!, old = row['next_candidate_json'] == null ? {} : JSON.parse(String(row['next_candidate_json'])) as Record<string, unknown>;
    db.prepare('UPDATE qa_attempts SET next_candidate_json=? WHERE outcome_key=? AND attempt_id=?').run(qaMetadataJson({ ...old, ...(!old['source'] && child && source(token, child) ? { source: source(token, child) } : {}), issue: old['issue'] ?? (/^[a-z-]{1,64}$/.test(code) ? code : 'unverified-source') }), token.key, token.attemptId);
  };
  const source = (token: QaDispatchToken, child: QaNativeChild) => {
    const receipt = qaNativeChildReceipt(child), held = lease(token);
    if (!receipt?.cursor || receipt.cursor.sessionId !== token.sessionId || !held?.['process_scope_json']) return undefined;
    const scope = JSON.parse(String(held['process_scope_json'])) as QaScopeState;
    return scope.epoch === token.epoch && scope.children.some(item => qaMetadataJson(item) === qaMetadataJson(receipt)) ? receipt : undefined;
  };
  const port: QaDispatchLedger = {
    evidence(token) {
      try {
        const row = attempt(token), staged = row?.['next_candidate_json'] == null ? {} : JSON.parse(String(row['next_candidate_json'])) as { candidate?: QaStagedCandidate; hash?: string; issue?: string; source?: QaDispatchEvidence['source'] };
        if (staged.candidate && (staged.hash !== qaMetadataHash(staged.candidate) || !validateQaRequest(staged.candidate.request).ok || staged.candidate.identity.requestHash !== qaMetadataHash(staged.candidate.request))) throw Error('Damaged candidate');
        const terminals = row?.['chain_terminal_json'] == null ? [] : JSON.parse(String(row['chain_terminal_json'])) as QaDispatchEvidence['terminals'];
        return { ...(staged.candidate ? { candidate: staged.candidate } : {}), ...(staged.issue ? { issue: staged.issue } : {}), ...(staged.source ? { source: staged.source } : {}), terminals };
      } catch { return { issue: 'damaged-dispatch-evidence', terminals: [] }; }
    },
    attention: (token, code, child) => write(() => attention(token, code, child)),
    candidate(token, event, child) { return write(() => {
      if (!custody(token)) return false;
      const receipt = source(token, child), checked = validateQaRequest(event.request), row = attempt(token)!;
      if (!receipt || receipt.cursor!.turnId !== event.turnId || !checked.ok || checked.value.id !== event.requestId || event.canonical !== qaMetadataJson(checked.value)) { attention(token, 'invalid-candidate', child); return false; }
      const candidate: QaStagedCandidate = { identity: { repoKey, sessionId: token.sessionId, originTurnId: event.turnId, requestId: checked.value.id, requestHash: qaMetadataHash(checked.value) }, request: checked.value, source: receipt };
      const old = row['next_candidate_json'] == null ? {} : JSON.parse(String(row['next_candidate_json'])) as { candidate?: QaStagedCandidate; hash?: string; issue?: string; source?: QaDispatchEvidence['source'] };
      if (old.candidate) { const same = qaMetadataJson(old.candidate) === qaMetadataJson(candidate); if (!same) attention(token, 'conflicting-candidate', child); return same; }
      if (old.issue) return false;
      db.prepare('UPDATE qa_attempts SET next_candidate_json=? WHERE outcome_key=? AND attempt_id=?').run(qaMetadataJson({ candidate, hash: qaMetadataHash(candidate) }), token.key, token.attemptId); return true;
    }); },
    terminal(token, event, child) { return write(() => {
      if (!custody(token)) return false;
      const receipt = source(token, child), row = attempt(token)!;
      if (!receipt || !qaGateId(event.sessionId) || receipt.cursor!.turnId !== event.turnId || event.sessionId !== readQaOriginBinding(JSON.parse(String(row['binding_json'])))?.nativeSessionId) { attention(token, 'unverified-native-terminal'); return false; }
      const terminals = row['chain_terminal_json'] == null ? [] : JSON.parse(String(row['chain_terminal_json'])) as { source: NonNullable<typeof receipt>; event: Extract<TurnEvent, {kind:'done'}> }[];
      const entry = { source: receipt, event: { kind: 'done' as const, turnId: event.turnId, ok: event.ok, sessionId: event.sessionId, ...(event.replayUnsafe ? { replayUnsafe: true as const } : {}) } };
      const prior = terminals.find(item => item.source.cursor?.turnId === event.turnId);
      if (prior) { const same = qaMetadataJson(prior) === qaMetadataJson(entry); if (!same) attention(token, 'conflicting-native-terminal'); return same; }
      if (terminals.length >= 64) { attention(token, 'native-chain-limit'); return false; }
      terminals.push(entry); db.prepare('UPDATE qa_attempts SET chain_terminal_json=? WHERE outcome_key=? AND attempt_id=?').run(qaMetadataJson(terminals), token.key, token.attemptId); return true;
    }); },
    eligible() {
      return db.prepare("SELECT identity_json FROM qa_gates WHERE stage IN ('pending','delivery','needs-attention') AND identity_json IS NOT NULL ORDER BY updated_at,session_id").all().map(row => JSON.parse(String(row['identity_json'])) as QaIdentity);
    },
    owns,
    retained: custody,
    canSpawn(token) {
      if (!owns(token)) return false;
      try {
        const receipt = JSON.parse(String(attempt(token)?.['dispatch_receipt_json'])) as { launchHead?: { revision: number } };
        const root = db.prepare('SELECT head_revision,launch_stage FROM qa_continuations WHERE key=?').get(token.key);
        return !!receipt.launchHead && Number(root?.['head_revision']) >= receipt.launchHead.revision && ['launch-intent','running'].includes(String(root?.['launch_stage']));
      } catch { return false; }
    },
    launch(token, head) { return write(() => {
      const observed = readQaHeadObservation(head), record = observed?.record;
      if (!owns(token) || observed?.status !== 'verified' || !record?.terminal || record.delivery?.state !== 'launch-intent' || record.delivery.attemptId !== token.attemptId || qaOutcomeKey(record.identity, record.terminal.resolutionId) !== token.key) return false;
      const root = db.prepare('SELECT head_revision,head_hash FROM qa_continuations WHERE key=?').get(token.key);
      const events = observed.events.filter(event => sameQaGateIdentity(event.identity, record.identity) && event.resolutionId === record.terminal!.resolutionId);
      const launchHead = { revision: record.revision, hash: qaMetadataHash({ record, events }) };
      if (root?.['head_revision'] !== launchHead.revision || root['head_hash'] !== launchHead.hash) return false;
      const prior = JSON.parse(String(attempt(token)?.['dispatch_receipt_json'])) as Record<string, unknown>;
      if (prior['launchHead'] != null) return qaMetadataJson(prior['launchHead']) === qaMetadataJson(launchHead);
      db.prepare('UPDATE qa_attempts SET dispatch_receipt_json=? WHERE outcome_key=? AND attempt_id=?').run(qaMetadataJson({ ...prior, launchHead }), token.key, token.attemptId); return true;
    }); },
    claim(head, owner) { return write(() => {
      const observation = readQaHeadObservation(head), record = observation?.record;
      if (!native(owner) || observation?.status !== 'verified' || !record?.terminal || !record.delivery || record.identity.repoKey !== repoKey || !['ready','launch-intent'].includes(record.delivery.state)) return undefined;
      const identity = record.identity, resolutionId = record.terminal.resolutionId, key = qaOutcomeKey(identity, resolutionId);
      const root = db.prepare('SELECT * FROM qa_continuations WHERE key=?').get(key), gate = db.prepare('SELECT * FROM qa_gates WHERE session_id=?').get(identity.sessionId);
      const events = observation.events.filter(event => sameQaGateIdentity(event.identity, identity) && event.resolutionId === resolutionId);
      if (!root || gate?.['identity_json'] !== qaMetadataJson(identity) || !['pending','delivery'].includes(String(gate['stage'])) ||
          root['identity_json'] !== qaMetadataJson(identity) || root['launch_stage'] !== record.delivery.state || root['response_hash'] !== qaMetadataHash(record.terminal.response) || root['head_revision'] !== record.revision || root['head_hash'] !== qaMetadataHash({ record, events }) ||
          db.prepare('SELECT session_id FROM session_leases WHERE session_id=?').get(identity.sessionId) ||
          Number(db.prepare('SELECT COUNT(*) n FROM session_leases').get()?.['n']) >= REPO_TURN_CAPACITY ||
          db.prepare("SELECT recovery_id FROM qa_controls WHERE current_session_id=? AND state NOT IN ('settled','failed')").get(identity.sessionId)) return undefined;
      const oldId = root['attempt_id'] == null ? undefined : String(root['attempt_id']);
      const attemptId = record.delivery.state === 'launch-intent' ? record.delivery.attemptId : randomUUID();
      if (record.delivery.state === 'ready' && oldId !== undefined || record.delivery.state === 'launch-intent' && oldId !== attemptId) return undefined;
      const prior = db.prepare('SELECT * FROM qa_attempts WHERE outcome_key=? AND attempt_id=?').get(key, attemptId);
      // A durable broker reservation is never replayed by another worker, even
      // when a process receipt is absent or its native owner has disappeared.
      if (prior?.['dispatch_receipt_json'] != null || prior?.['native_receipts_json'] != null || prior?.['process_receipt_json'] != null || prior?.['result_receipt_json'] != null) return undefined;
      let binding: QaOriginBinding | undefined;
      try { binding = readQaOriginBinding(JSON.parse(String(prior?.['binding_json'] ?? root['origin_binding_json']))); } catch { return undefined; }
      const original = readQaOriginBinding(JSON.parse(String(root['origin_binding_json'])));
      if (!binding || !original || !qaWithinPermissionCeiling(binding.intent, original.intent) || prior && prior['binding_hash'] !== qaMetadataHash(binding)) return undefined;
      const token: QaDispatchToken = { sessionId: identity.sessionId, key, epoch: randomUUID(), attemptId, turnId: 'qa-outcome-' + randomUUID(), controlEpoch: gate['control_epoch'] == null ? null : String(gate['control_epoch']) };
      const receipt = qaMetadataJson({ version: 1, token, owner, bindingHash: qaMetadataHash(binding), responseHash: root['response_hash'], sourceRevision: record.revision, sourceHeadHash: root['head_hash'] });
      if (prior) db.prepare("UPDATE qa_attempts SET dispatch_receipt_json=?,state='reserved' WHERE outcome_key=? AND attempt_id=?").run(receipt, key, attemptId);
      else db.prepare("INSERT INTO qa_attempts(outcome_key,attempt_id,binding_hash,binding_json,state,dispatch_receipt_json) VALUES (?,?,?,?,'reserved',?)").run(key, attemptId, qaMetadataHash(binding), qaMetadataJson(binding), receipt);
      db.prepare("UPDATE qa_continuations SET attempt_id=?,continuation_turn_id=?,claim_epoch=?,launch_stage='reserved' WHERE key=?").run(attemptId, token.turnId, token.epoch, key);
      db.prepare('INSERT INTO session_leases(session_id,continuation_key,epoch,window_key,pid,pid_started_at,heartbeat_at) VALUES (?,?,?,?,?,?,?)')
        .run(token.sessionId, key, token.epoch, owner.windowKey, owner.pid, owner.pidStartedAt!, now());
      const reservation: QaDispatchReservation = { token, binding, record: structuredClone(record), item: { kind: 'qa-continuation', key, identity, resolutionId, response: structuredClone(record.terminal.response), providerSessionId: binding.nativeSessionId } };
      dispatchGrants.set(reservation, { data: structuredClone(reservation), current: () => port.canSpawn(token) }); return reservation;
    }); },
    attach(token, child) { return write(() => {
      // Preserve real late receipts under original custody without granting a
      // fenced operation permission to publish running or complete new work.
      if (!custody(token)) return false;
      const receipt = qaNativeChildReceipt(child), held = lease(token);
      if (!receipt?.cursor || receipt.cursor.sessionId !== token.sessionId || !held?.['process_scope_json']) return false;
      const scope = JSON.parse(String(held['process_scope_json'])) as QaScopeState;
      if (!scope.children.some(item => qaMetadataJson(item) === qaMetadataJson(receipt))) return false;
      const row = attempt(token)!, saved = row['native_receipts_json'] == null ? [] : JSON.parse(String(row['native_receipts_json'])) as unknown[];
      if (!saved.some(item => qaMetadataJson(item) === qaMetadataJson(receipt))) saved.push(receipt);
      db.prepare("UPDATE qa_attempts SET native_receipts_json=?,state='spawned' WHERE outcome_key=? AND attempt_id=?").run(qaMetadataJson(saved), token.key, token.attemptId);
      db.prepare('UPDATE session_leases SET cli_pid=?,cli_started_at=? WHERE session_id=? AND epoch=?').run(receipt.pid, receipt.startedAt, token.sessionId, token.epoch); return owns(token);
    }); },
    closure(token, proof) { return write(() => {
      if (!custody(token)) return false;
      const fact = readQaProcessProof(proof), held = lease(token), root = db.prepare('SELECT identity_json FROM qa_continuations WHERE key=?').get(token.key);
      if (!fact || fact.state.epoch !== token.epoch || fact.state.turnId !== token.turnId || held?.['process_scope_json'] !== qaMetadataJson(fact.state)) return false;
      const json = qaMetadataJson({ identity: JSON.parse(String(root?.['identity_json'])) as QaIdentity, attemptId: token.attemptId, fact });
      const row = attempt(token)!; if (row['closure_proof_json'] != null && row['closure_proof_json'] !== json) return false;
      db.prepare('UPDATE qa_attempts SET closure_proof_json=? WHERE outcome_key=? AND attempt_id=?').run(json, token.key, token.attemptId); return true;
    }); },
    reserveNext(token, completed) { return write(() => {
      const observed = readQaHeadObservation(completed), old = observed?.record, row = attempt(token), held = lease(token);
      if (!owns(token) || observed?.status !== 'verified' || old?.delivery?.state !== 'completed' || !old.terminal || old.delivery.continuationTurnId !== token.turnId || qaOutcomeKey(old.identity, old.terminal.resolutionId) !== token.key || !row?.['closure_proof_json']) return undefined;
      const root = db.prepare('SELECT launch_stage,head_revision FROM qa_continuations WHERE key=?').get(token.key), evidence = port.evidence(token);
      if (root?.['launch_stage'] !== 'completed' || root['head_revision'] !== old.revision || (!evidence.candidate && !evidence.source) || !held) return undefined;
      const candidate = evidence.candidate, nextSource = candidate?.source ?? evidence.source!, sourceTerminal = evidence.terminals.find(item => qaMetadataJson(item.source) === qaMetadataJson(nextSource));
      const closed = JSON.parse(String(row['closure_proof_json'])) as { fact: { state: QaScopeState } };
      const binding = readQaOriginBinding(JSON.parse(String(row['binding_json'])));
      if (!binding || !sourceTerminal || sourceTerminal.event.replayUnsafe || sourceTerminal.event.sessionId !== binding.nativeSessionId || held['process_scope_json'] !== qaMetadataJson(closed.fact.state) ||
          !closed.fact.state.children.some(item => qaMetadataJson(item) === qaMetadataJson(nextSource))) return undefined;
      const issue = evidence.issue ?? (!sourceTerminal.event.ok ? 'unverified-question-terminal' : undefined);
      const intent = { ...binding.intent, resumeSessionId: binding.nativeSessionId };
      const origin = readQaOriginBinding({ intent, nativeSessionId: binding.nativeSessionId, producerEpoch: token.epoch, cursor: nextSource.cursor }); if (!origin) return undefined;
      // Keep the execution lease while replacing only this exact old gate. An
      // old completion callback can never clear the newly installed producer.
      const staged = candidate ? qaMetadataJson(candidate) : null;
      const changed = db.prepare("UPDATE qa_gates SET origin_turn_id=?,producer_epoch=?,provider_binding_hash=?,stage=?,control_epoch=NULL,producer_proof_json=?,producer_terminal_json=?,producer_issue=?,origin_intent_json=?,origin_binding_json=?,identity_json=NULL,candidate_json=?,candidate_hash=?,resolution_id=NULL,updated_at=? WHERE session_id=? AND identity_json=? AND COALESCE(control_epoch,'')=?")
        .run(nextSource.cursor!.turnId, token.epoch, qaMetadataHash(intent), issue ? 'needs-attention' : 'producer', qaMetadataJson(closed.fact), qaMetadataJson({ event: sourceTerminal.event, source: nextSource }), issue ?? null, qaMetadataJson(intent), qaMetadataJson(origin), staged, candidate ? qaMetadataHash(candidate) : null, now(), token.sessionId, qaMetadataJson(old.identity), token.controlEpoch ?? '');
      if (Number(changed.changes) !== 1) return undefined;
      return { sessionId: token.sessionId, epoch: token.epoch, continuationKey: token.key, originTurnId: nextSource.cursor!.turnId };
    }); },
    retireTransferred(token, pending) { return write(() => {
      const observed = readQaHeadObservation(pending), next = observed?.record, row = attempt(token), held = lease(token), evidence = port.evidence(token);
      if (!custody(token) || observed?.status !== 'verified' || !next || next.phase === 'preparing' || !evidence.candidate || !sameQaGateIdentity(next.identity, evidence.candidate.identity) || !row?.['closure_proof_json']) return false;
      const root = db.prepare('SELECT launch_stage FROM qa_continuations WHERE key=?').get(token.key), gate = db.prepare('SELECT identity_json,stage,producer_epoch FROM qa_gates WHERE session_id=?').get(token.sessionId);
      const closed = JSON.parse(String(row['closure_proof_json'])) as { fact: { state: QaScopeState } };
      if (root?.['launch_stage'] !== 'completed' || gate?.['identity_json'] !== qaMetadataJson(next.identity) || gate['producer_epoch'] !== token.epoch || !['pending','delivery'].includes(String(gate['stage'])) || held?.['process_scope_json'] !== qaMetadataJson(closed.fact.state)) return false;
      db.prepare('DELETE FROM session_leases WHERE session_id=? AND epoch=? AND continuation_key=?').run(token.sessionId, token.epoch, token.key); return true;
    }); },
    repairCompleted(head, owner) { return write(() => {
      const observed = readQaHeadObservation(head), record = observed?.record;
      if (!native(owner) || observed?.status !== 'verified' || record?.delivery?.state !== 'completed' || !record.terminal) return false;
      const key = qaOutcomeKey(record.identity, record.terminal.resolutionId), root = db.prepare('SELECT * FROM qa_continuations WHERE key=?').get(key);
      if (!root || root['launch_stage'] !== 'completed' || root['head_revision'] !== record.revision || root['continuation_turn_id'] !== record.delivery.continuationTurnId) return false;
      const held = db.prepare('SELECT * FROM session_leases WHERE session_id=? AND continuation_key=? AND epoch=?').get(record.identity.sessionId, key, String(root['claim_epoch']));
      const gate = db.prepare('SELECT * FROM qa_gates WHERE session_id=?').get(record.identity.sessionId);
      const row = db.prepare('SELECT * FROM qa_attempts WHERE outcome_key=? AND attempt_id=?').get(key, String(root['attempt_id']));
      if (!held || gate?.['identity_json'] !== qaMetadataJson(record.identity) || db.prepare("SELECT recovery_id FROM qa_controls WHERE current_session_id=? AND state NOT IN ('settled','failed')").get(record.identity.sessionId) || !row?.['closure_proof_json']) return false;
      try {
        const closed = JSON.parse(String(row['closure_proof_json'])) as { identity: QaIdentity; attemptId: string; fact: { disposition: string; state: QaScopeState } };
        const receipt = JSON.parse(String(row['dispatch_receipt_json'])) as { token: QaDispatchToken };
        const staged = row['next_candidate_json'] == null ? {} : JSON.parse(String(row['next_candidate_json'])) as Record<string, unknown>;
        // Metadata-only cleanup uses an already saved positive native proof. A
        // candidate/diagnostic must retain the gate for its own handoff/recovery.
        if (Object.keys(staged).length || !sameQaGateIdentity(closed.identity, record.identity) || closed.attemptId !== root['attempt_id'] || closed.fact.state.epoch !== held['epoch'] || closed.fact.state.turnId !== record.delivery.continuationTurnId || !closed.fact.state.sealed || closed.fact.state.pending.length || !['exit-proven','no-child-proven'].includes(closed.fact.disposition) || qaMetadataJson(closed.fact.state) !== held['process_scope_json'] || receipt.token.key !== key || receipt.token.epoch !== held['epoch'] || receipt.token.attemptId !== root['attempt_id'] || receipt.token.turnId !== record.delivery.continuationTurnId || (gate['control_epoch'] ?? null) !== receipt.token.controlEpoch) return false;
      } catch { return false; }
      db.prepare('DELETE FROM session_leases WHERE session_id=? AND epoch=? AND continuation_key=?').run(record.identity.sessionId, String(held['epoch']), key); return true;
    }); },
    retire(token, head) { return write(() => {
      const observation = readQaHeadObservation(head), record = observation?.record, row = attempt(token);
      const root = db.prepare('SELECT head_revision FROM qa_continuations WHERE key=?').get(token.key);
      if (!owns(token) || observation?.status !== 'verified' || !record?.terminal || !record.delivery || !['completed','blocked'].includes(record.delivery.state) ||
          qaOutcomeKey(record.identity, record.terminal.resolutionId) !== token.key || Number(root?.['head_revision']) > record.revision || record.delivery.state === 'completed' && record.delivery.continuationTurnId !== token.turnId || !row?.['closure_proof_json']) return false;
      const held = lease(token), proof = JSON.parse(String(row['closure_proof_json'])) as { fact: { state: QaScopeState } };
      if (held?.['process_scope_json'] !== qaMetadataJson(proof.fact.state)) return false;
      db.prepare('DELETE FROM session_leases WHERE session_id=? AND epoch=? AND continuation_key=?').run(token.sessionId, token.epoch, token.key);
      db.prepare('UPDATE qa_attempts SET result_receipt_json=?,state=? WHERE outcome_key=? AND attempt_id=?').run(qaMetadataJson({ headRevision: record.revision, delivery: record.delivery }), record.delivery.state === 'completed' ? 'completed' : 'failed', token.key, token.attemptId); return true;
    }); },
  };
  return Object.freeze(port);
}

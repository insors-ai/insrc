/** Private proof/command receipts. Canonical publication happens outside every
 * transaction; answers remain exclusively in the physical head. */
import { randomUUID } from 'node:crypto';
import type { QaIdentity, QaMutation, QaRecoveryAuthorization, QaRecoveryCommit } from '../../../src/shared/chat-qa.js';
import { REPO_TURN_CAPACITY } from './chat-queue-store.js';
import type { SqliteDatabase, LeaseToken, LeaseClaim } from './chat-queue-store.js';
import type { QaQueueControlPort, QaControlToken } from './qa-queue-controls.js';
import { observeProcess } from './session-lock.js';
import { readQaProcessProof } from './qa-execution-scope.js';
import type { QaExecutionScope, QaScopeState, QaProcessProof } from './qa-execution-scope.js';
import { qaMetadataHash, qaMetadataJson, readQaOriginBinding, readQaProducerIntent } from './qa-origin-binding.js';
import type { QaProducerIntent, QaOriginBinding } from './qa-origin-binding.js';
import { readQaHeadObservation, qaOutcomeKey } from './qa-queue-outcomes.js';
import type { QaHeadObservation, QaQueueOutcomePort } from './qa-queue-outcomes.js';
import type { QaProducerToken } from './qa-queue-gates.js';
import type { QaRecoverAction } from './qa-recovery-protocol.js';
import { qaControlFingerprint } from './qa-queue-controls.js';
import { sameQaGateIdentity } from './qa-queue-gates.js';
import { createQaRestartPermit, readQaFreshBinding } from './qa-restart-binding.js';
import type { QaRestartPermit, QaFreshBinding } from './qa-restart-binding.js';
import type { QaRecoveryHistory } from './qa-session-store.js';
type Fact = NonNullable<ReturnType<typeof readQaProcessProof>>;
export type QaPreparedRecovery = { readonly kind: 'recover'; readonly terminalHash?: string | undefined; readonly commit: QaRecoveryCommit; readonly authorization: QaRecoveryAuthorization; readonly fact: Fact }
  | { readonly kind: 'cancel-pending'; readonly mutation: Extract<QaMutation, { kind: 'resolve' }> };
export class QaRecoveryCapacity extends Error {}
export interface QaRecoveryLedger {
  /** Observation only; saved closure never supplies native signaling authority. */
  inspectClosure(head: QaHeadObservation): 'departed' | 'no-child' | 'unknown';
  originIntent(head: QaHeadObservation): QaProducerIntent | undefined;
  initializationCancelled(token: QaControlToken): boolean;
  requestInitializationStop(token: QaControlToken, action: QaRecoverAction, head: QaHeadObservation, requester: LeaseClaim): boolean;
  interruptInitialization(token: QaControlToken): QaControlToken | undefined;
  initializationTicket(token: QaControlToken): string | undefined;
  retireInitialization(token: QaControlToken, proof: QaProcessProof): boolean;
  read(token: QaControlToken): QaPreparedRecovery | undefined;
  producerProof(token: QaProducerToken, proof: QaProcessProof): boolean;
  prepare(token: QaControlToken, head: QaHeadObservation, proof?: QaProcessProof, fresh?: QaFreshBinding): QaPreparedRecovery | undefined;
  restart(token: QaControlToken, head: QaHeadObservation, intent: QaProducerIntent, proof?: QaProcessProof): QaRestartPermit | undefined;
  selection(sessionId: string, recoveryId: string): QaProducerIntent | undefined;
  hasRestartReservation(token: QaControlToken): boolean;
  preparedBinding(token: QaControlToken): QaOriginBinding | undefined;
  history(identity: QaIdentity): QaRecoveryHistory;
  authorization(token: QaControlToken, request: QaRecoveryCommit['request'], proof: QaRecoveryCommit['proof']): QaRecoveryAuthorization | undefined;
  closure(token: QaControlToken, head: QaHeadObservation): boolean;
}
export function createQaRecoveryLedger(db: SqliteDatabase, controls: QaQueueControlPort, outcomes: QaQueueOutcomePort,
  now: () => number, write: <T>(work: () => T) => T): QaRecoveryLedger {
  const controlRow = (token: QaControlToken) => db.prepare('SELECT * FROM qa_controls WHERE recovery_id=? AND session_id=?').get(token.recoveryId, token.sessionId);
  const read = (token: QaControlToken): QaPreparedRecovery | undefined => {
    const row = controlRow(token); return row?.['operation_json'] == null ? undefined : JSON.parse(String(row['operation_json'])) as QaPreparedRecovery;
  };
  const origin = (identity: QaIdentity): QaOriginBinding | undefined => {
    try { const row = db.prepare('SELECT identity_json,origin_binding_json FROM qa_gates WHERE session_id=?').get(identity.sessionId);
      return row && sameQaGateIdentity(JSON.parse(String(row['identity_json'])), identity) ? readQaOriginBinding(JSON.parse(String(row['origin_binding_json']))) : undefined;
    } catch { return undefined; }
  };
  const currentBinding = (identity: QaIdentity, resolution?: string): QaOriginBinding | undefined => resolution ? outcomes.binding(qaOutcomeKey(identity, resolution)) ?? origin(identity) : origin(identity);
  const activeFact = (token: QaControlToken | undefined, head: QaHeadObservation, supplied?: QaProcessProof): Fact | undefined => {
    const observation = readQaHeadObservation(head), control = token ? controls.read(token.sessionId) : undefined;
    if (!observation?.record || observation.status !== 'verified' || token && (!controls.owns(token) || !control || !sameQaGateIdentity(observation.identity, control.action.target))) return undefined;
    const record = observation.record, resolution = record.terminal?.resolutionId;
    const key = resolution ? qaOutcomeKey(record.identity, resolution) : undefined;
    const root = key ? db.prepare('SELECT * FROM qa_continuations WHERE key=?').get(key) : undefined;
    const canonicalAttempt = record.delivery && 'attemptId' in record.delivery ? record.delivery.attemptId :
      observation.events.filter(e => sameQaGateIdentity(e.identity, record.identity) && e.nextAttemptId).at(-1)?.nextAttemptId ?? (root?.['attempt_id'] == null ? undefined : String(root['attempt_id']));
    if (root && Number(root['head_revision']) > record.revision) return undefined;
    const lease = db.prepare('SELECT * FROM session_leases WHERE session_id=?').get(record.identity.sessionId);
    const savedProof = token ? controlRow(token)?.['process_proof_json'] : undefined;
    const fact = supplied ? readQaProcessProof(supplied) : savedProof ? JSON.parse(String(savedProof)) as Fact : undefined;
    if (fact && lease && lease['epoch'] === fact.state.epoch && lease['process_scope_json'] === qaMetadataJson(fact.state)) {
      if (canonicalAttempt !== undefined) {
        if (key && lease['continuation_key'] === key && root?.['attempt_id'] === canonicalAttempt && root['claim_epoch'] === lease['epoch'] && root['continuation_turn_id'] === fact.state.turnId) return fact;
      } else if (lease['seq'] != null && fact.state.turnId === record.identity.originTurnId) return fact;
    }
    if (canonicalAttempt !== undefined && key) {
      const prior = db.prepare('SELECT closure_proof_json FROM qa_attempts WHERE outcome_key=? AND attempt_id=?').get(key, canonicalAttempt)?.['closure_proof_json'];
      if (typeof prior === 'string') {
        const saved = JSON.parse(prior) as { identity: QaIdentity; attemptId: string; fact: Fact };
        if (sameQaGateIdentity(saved.identity, record.identity) && saved.attemptId === canonicalAttempt && saved.fact.state.sealed && saved.fact.state.pending.length === 0) return saved.fact;
      }
      return undefined;
    }
    // Before any canonical launch intent, the saved, sealed producing lifetime
    // covers the old context. No missing receipt/lease is used as no-child proof.
    const gate = db.prepare('SELECT * FROM qa_gates WHERE session_id=?').get(record.identity.sessionId);
    if (gate?.['producer_proof_json'] != null && sameQaGateIdentity(JSON.parse(String(gate['identity_json'])), record.identity) && (record.delivery === undefined || record.delivery.state === 'ready') && root?.['attempt_id'] == null) {
      const saved = JSON.parse(String(gate['producer_proof_json'])) as Fact;
      if (saved.state.epoch === gate['producer_epoch'] && saved.state.sessionId === record.identity.sessionId && (saved.state.turnId === record.identity.originTurnId || saved.state.children.some(child => child.cursor?.turnId === record.identity.originTurnId && child.cursor?.sessionId === record.identity.sessionId)) && saved.state.sealed && saved.state.pending.length === 0) return saved;
    }
    return undefined;
  };
  const port: QaRecoveryLedger = {
    originIntent(head) {
      const observed = readQaHeadObservation(head);
      if (observed?.status !== 'verified' || !observed.record?.terminal) return undefined;
      const binding = currentBinding(observed.record.identity, observed.record.terminal.resolutionId);
      return binding ? structuredClone(binding.intent) : undefined;
    },
    inspectClosure(head) {
      try {
        const fact = activeFact(undefined, head);
        if (!fact) return 'unknown';
        const lease = db.prepare('SELECT epoch,process_scope_json FROM session_leases WHERE session_id=?').get(fact.state.sessionId);
        if (lease && (lease['epoch'] !== fact.state.epoch || lease['process_scope_json'] !== qaMetadataJson(fact.state))) return 'unknown';
        return fact?.disposition === 'exit-proven' && fact.state.children.length > 0 ? 'departed'
          : fact?.disposition === 'no-child-proven' && fact.state.children.length === 0 ? 'no-child' : 'unknown';
      } catch { return 'unknown'; }
    },
    read,
    initializationCancelled(token) {
      try { const row = controlRow(token), prep = row?.['restart_preparation_json'] ? JSON.parse(String(row['restart_preparation_json'])) as Record<string, unknown> : undefined; return !!prep?.['cancelled'] || !!prep?.['stopRequest']; } catch { return true; }
    },
    requestInitializationStop(token, action, head, requester) { return write(() => {
      const control = controls.read(token.sessionId), observed = readQaHeadObservation(head), native = observeProcess(process.pid);
      const presence = db.prepare('SELECT pid,pid_started_at FROM presence WHERE window_key=?').get(requester.windowKey), row = controlRow(token);
      if (!control || control.token.epoch !== token.epoch || control.token.recoveryId !== token.recoveryId || control.action.action !== 'restart-session' || ['settled','failed'].includes(control.phase) ||
          action.action !== 'stop-and-recover' || action.expectedRecovery?.recoveryId !== token.recoveryId || action.expectedRecovery.controlEpoch !== token.epoch || !sameQaGateIdentity(action.target, control.action.target) || observed?.record?.revision !== action.expectedRevision ||
          !sameQaGateIdentity(observed.identity, action.target) || observed.status !== 'verified' || native.kind !== 'present' || requester.pid !== process.pid || requester.pidStartedAt !== native.startedAt ||
          presence?.['pid'] !== requester.pid || presence['pid_started_at'] !== requester.pidStartedAt || !row?.['restart_preparation_json']) return false;
      const prep = JSON.parse(String(row['restart_preparation_json'])) as Record<string, unknown>;
      if (prep['stage'] === 'completed') return false;
      if (prep['stopRequest']) return qaControlFingerprint((prep['stopRequest'] as { action: QaRecoverAction }).action) === qaControlFingerprint(action);
      db.prepare('UPDATE qa_controls SET restart_preparation_json=? WHERE recovery_id=? AND owner_epoch=?')
        .run(qaMetadataJson({ ...prep, stopRequest: { action, requester } }), token.recoveryId, token.epoch); return true;
    }); },
    initializationTicket(token) {
      const row = controlRow(token); const prep = row?.['restart_preparation_json'] ? JSON.parse(String(row['restart_preparation_json'])) : undefined;
      return typeof prep?.launchTicket === 'string' ? prep.launchTicket : undefined;
    },
    interruptInitialization(token) {
      const row = controlRow(token), control = controls.read(token.sessionId);
      if (!row?.['restart_preparation_json'] || !control || !controls.owns(token)) return undefined;
      const prep = JSON.parse(String(row['restart_preparation_json'])) as Record<string, unknown>;
      if (!prep['stopRequest']) return undefined;
      if (prep['cancelled'] === true && prep['stage'] === 'cancelled') return token;
      const handed = controls.handoff(token, control.owner); if (!('current' in handed) || !handed.current) return undefined;
      const next = handed.current.token;
      write(() => { if (!controls.owns(next)) throw Error('Initialization Stop owner changed');
        const current = JSON.parse(String(controlRow(next)?.['restart_preparation_json'])) as Record<string, unknown>;
        db.prepare('UPDATE qa_controls SET restart_preparation_json=? WHERE recovery_id=? AND owner_epoch=?')
          .run(qaMetadataJson({ ...current, cancelled: true, stage: 'cancelled' }), next.recoveryId, next.epoch);
      });
      return next;
    },
    retireInitialization(token, proof) { return write(() => {
      const row = controlRow(token), fact = readQaProcessProof(proof), lease = db.prepare('SELECT * FROM session_leases WHERE session_id=?').get(token.sessionId);
      if (!controls.owns(token) || !row?.['restart_preparation_json'] || !fact || !lease) return false;
      const prep = JSON.parse(String(row['restart_preparation_json'])) as Record<string, unknown>;
      if (!prep['cancelled'] || prep['executionEpoch'] !== lease['epoch'] || lease['epoch'] !== fact.state.epoch || lease['process_scope_json'] !== qaMetadataJson(fact.state)) return false;
      db.prepare("UPDATE qa_controls SET restart_preparation_json=?,state='failed',result_json=? WHERE recovery_id=? AND owner_epoch=?")
        .run(qaMetadataJson({ ...prep, initializationFact: fact, stage: 'stopped' }), qaMetadataJson({ status: 'initialization-stopped', resendAuthorized: false }), token.recoveryId, token.epoch);
      db.prepare('DELETE FROM session_leases WHERE session_id=? AND epoch=?').run(token.sessionId, fact.state.epoch);
      db.prepare("UPDATE qa_gates SET stage='needs-attention' WHERE session_id=? AND control_epoch=?").run(token.sessionId, token.epoch); return true;
    }); },
    producerProof(token, proof) { return write(() => {
      const fact = readQaProcessProof(proof), lease = db.prepare('SELECT * FROM session_leases WHERE session_id=?').get(token.sessionId);
      const gate = db.prepare('SELECT * FROM qa_gates WHERE session_id=?').get(token.sessionId), originTurn = 'seq' in token ? db.prepare('SELECT turn_id FROM messages WHERE seq=?').get(token.seq)?.['turn_id'] : token.originTurnId;
      const owner = observeProcess(process.pid);
      if (!fact || owner.kind !== 'present' || lease?.['pid'] !== process.pid || lease['pid_started_at'] !== owner.startedAt || lease?.['epoch'] !== token.epoch || ('seq' in token ? lease['seq'] !== token.seq : lease['continuation_key'] !== token.continuationKey || gate?.['origin_turn_id'] !== token.originTurnId) || gate?.['producer_epoch'] !== token.epoch ||
          fact.state.sessionId !== token.sessionId || !(fact.state.turnId === originTurn || !('seq' in token) && fact.state.children.some(child => child.cursor?.turnId === originTurn && child.cursor?.sessionId === token.sessionId)) || lease['process_scope_json'] !== qaMetadataJson(fact.state)) return false;
      const json = qaMetadataJson(fact); if (gate['producer_proof_json'] != null) return gate['producer_proof_json'] === json;
      db.prepare('UPDATE qa_gates SET producer_proof_json=? WHERE session_id=? AND producer_epoch=?').run(json, token.sessionId, token.epoch); return true;
    }); },
    prepare(token, head, proof, fresh) { return write(() => {
      if (!controls.owns(token) || port.initializationCancelled(token)) return undefined;
      const prior = read(token); if (prior) return prior;
      const observation = readQaHeadObservation(head), control = controls.read(token.sessionId);
      if (!observation?.record || observation.status !== 'verified' || !control || !sameQaGateIdentity(observation.identity, control.action.target) || observation.record.revision !== control.action.expectedRevision) return undefined;
      const newer = db.prepare('SELECT MAX(head_revision) revision FROM qa_continuations WHERE identity_json=?').get(qaMetadataJson(observation.identity));
      if (newer?.['revision'] != null && Number(newer['revision']) > observation.record.revision) return undefined;
      const { viewGeneration, ...identity } = control.action.target, action = control.action.action;
      if (!['retry-delivery', 'skip-delivery', 'restart-session', 'cancel-request'].includes(action)) return undefined;
      const fact = activeFact(token, head, proof);
      if (!fact) {
        if (action !== 'cancel-request' || observation.record.phase !== 'pending' || observation.record.terminal) return undefined;
        const op: QaPreparedRecovery = { kind: 'cancel-pending', mutation: { kind: 'resolve', target: { identity, expectedRevision: control.action.expectedRevision, viewGeneration }, resolutionId: randomUUID(), outcome: { kind: 'cancelled' } } };
        db.prepare('UPDATE qa_controls SET operation_json=? WHERE recovery_id=? AND owner_epoch=?').run(qaMetadataJson(op), token.recoveryId, token.epoch); return op;
      }
      const original = currentBinding(identity, control.action.resolutionId);
      let binding = original;
      if (action === 'restart-session') {
        const row = controlRow(token), prepared = row?.['binding_json'];
        binding = fresh ? readQaFreshBinding(fresh) : typeof prepared === 'string' ? readQaOriginBinding(JSON.parse(prepared)) : undefined;
        if (!binding || prepared !== qaMetadataJson(binding) || !row?.['restart_preparation_json'] || JSON.parse(String(row['restart_preparation_json'])).stage !== 'completed') return undefined;
      }
      if ((action === 'retry-delivery' || action === 'restart-session') && !binding) return undefined;
      const request: QaRecoveryCommit['request'] = { identity, expectedRevision: control.action.expectedRevision, recoveryId: token.recoveryId,
        action: action as QaRecoveryCommit['request']['action'], ...(control.action.resolutionId ? { resolutionId: control.action.resolutionId } : {}),
        ...(control.action.expectedAttemptId ? { expectedAttemptId: control.action.expectedAttemptId } : {}) };
      const evidence = { authorizationId: randomUUID(), ownershipToken: token.epoch, processProofRef: qaMetadataHash(fact) };
      const authorization: QaRecoveryAuthorization = { request, proof: evidence, at: new Date(now()).toISOString(), priorProcess: fact.disposition,
        ...(request.expectedAttemptId ? { priorAttemptId: request.expectedAttemptId } : {}),
        ...(action === 'cancel-request' ? { cancellationResolutionId: randomUUID() } : {}),
        ...(action === 'retry-delivery' || action === 'restart-session' ? { nextAttemptId: randomUUID(), bindingHash: qaMetadataHash(binding) } : {}) };
      const op: QaPreparedRecovery = { kind: 'recover', ...(observation.record.terminal ? { terminalHash: qaMetadataHash(observation.record.terminal) } : {}), commit: { kind: 'recover', request, proof: evidence }, authorization, fact };
      db.prepare('UPDATE qa_controls SET operation_json=?,process_proof_json=? WHERE recovery_id=? AND owner_epoch=?')
        .run(qaMetadataJson(op), qaMetadataJson(fact), token.recoveryId, token.epoch); return op;
    }); },
    selection(sessionId, recoveryId) {
      try { const row = db.prepare('SELECT restart_selection_json FROM qa_controls WHERE session_id=? AND recovery_id=?').get(sessionId, recoveryId); return row?.['restart_selection_json'] ? readQaProducerIntent(JSON.parse(String(row['restart_selection_json']))) : undefined; } catch { return undefined; }
    },
    hasRestartReservation: token => controlRow(token)?.['restart_preparation_json'] != null,
    preparedBinding(token) {
      const row = controlRow(token); try { return row?.['binding_json'] ? readQaOriginBinding(JSON.parse(String(row['binding_json']))) : undefined; } catch { return undefined; }
    },
    restart(token, head, intent, proof) {
      // Native proof inspection and new context launch are outside SQLite. Only
      // short reservation/receipt writes are delegated to the callbacks below.
      const fact = activeFact(token, head, proof), control = controls.read(token.sessionId);
      if (!fact || !control || control.action.action !== 'restart-session') return undefined;
      const { viewGeneration: _view, ...identity } = control.action.target;
      const original = origin(identity), current = currentBinding(identity, control.action.resolutionId);
      if (!original || !current) return undefined;
      const oldIds = [original.nativeSessionId, current.nativeSessionId];
      for (const row of db.prepare('SELECT a.binding_json FROM qa_attempts a JOIN qa_continuations c ON c.key=a.outcome_key WHERE c.session_id=? AND a.binding_json IS NOT NULL').all(token.sessionId)) {
        const prior = readQaOriginBinding(JSON.parse(String(row['binding_json']))); if (prior) oldIds.push(prior.nativeSessionId);
      }
      for (const row of db.prepare('SELECT binding_json FROM qa_controls WHERE session_id=? AND binding_json IS NOT NULL').all(token.sessionId)) { const previous = readQaOriginBinding(JSON.parse(String(row['binding_json']))); if (previous) oldIds.push(previous.nativeSessionId); }
      let initialization: QaExecutionScope | undefined, launchTicket: string | undefined;
      const preparation = (): Record<string, unknown> => { const raw = controlRow(token)?.['restart_preparation_json']; return raw ? JSON.parse(String(raw)) as Record<string, unknown> : {}; };
      return createQaRestartPermit({ intent, original, oldIds, closure: fact, epoch: () => String(preparation()['executionEpoch']),
        owns: () => controls.owns(token) && !preparation()['cancelled'] && !preparation()['stopRequest'],
        shouldSpawn: () => !!initialization && !!launchTicket && initialization.shouldSpawn(launchTicket),
        reserve: permit => {
          write(() => {
            const row = controlRow(token); if (!controls.owns(token) || row?.['restart_selection_json'] !== qaMetadataJson(intent) || row?.['restart_preparation_json'] != null) throw Error('Fresh context initialization already reserved; reconcile its actual work');
            const lease = db.prepare('SELECT * FROM session_leases WHERE session_id=?').get(token.sessionId);
            if (lease && (lease['epoch'] !== fact.state.epoch || lease['process_scope_json'] !== qaMetadataJson(fact.state))) throw Error('Old execution occupancy is not verified closed');
            if (!lease && Number(db.prepare('SELECT COUNT(*) n FROM session_leases').get()?.['n']) >= REPO_TURN_CAPACITY) throw new QaRecoveryCapacity('No execution capacity for fresh context initialization');
            const key = qaOutcomeKey(identity, control.action.resolutionId!);
            if (control.action.expectedAttemptId) db.prepare('UPDATE qa_attempts SET closure_proof_json=? WHERE outcome_key=? AND attempt_id=?')
              .run(qaMetadataJson({ identity, attemptId: control.action.expectedAttemptId, fact }), key, control.action.expectedAttemptId);
            if (lease?.['seq'] != null) db.prepare("UPDATE messages SET state='failed',error='Producer closed before explicit recovery initialization',updated_at=? WHERE seq=? AND state='processing'").run(now(), lease['seq'] as number);
            const epoch = randomUUID(), state: QaScopeState = { id: randomUUID(), sessionId: token.sessionId, turnId: permit.turnId, epoch, sealed: false, pending: [], children: [] };
            db.prepare(`INSERT INTO session_leases(session_id,continuation_key,epoch,window_key,pid,pid_started_at,heartbeat_at,process_scope_json) VALUES (?,?,?,?,?,?,?,?)
              ON CONFLICT(session_id) DO UPDATE SET seq=NULL,continuation_key=excluded.continuation_key,epoch=excluded.epoch,window_key=excluded.window_key,pid=excluded.pid,pid_started_at=excluded.pid_started_at,
                cli_pid=NULL,cli_started_at=NULL,heartbeat_at=excluded.heartbeat_at,process_scope_json=excluded.process_scope_json`)
              .run(token.sessionId, key, epoch, control.owner.windowKey, control.owner.pid, control.owner.pidStartedAt!, now(), qaMetadataJson(state));
            db.prepare('UPDATE qa_controls SET process_proof_json=?,restart_preparation_json=? WHERE recovery_id=? AND owner_epoch=?')
              .run(qaMetadataJson(fact), qaMetadataJson({ stage: 'reserved', turnId: permit.turnId, intent: permit.intent, factHash: qaMetadataHash(fact), executionEpoch: epoch, ownerControlEpoch: token.epoch }), token.recoveryId, token.epoch);
          });
          initialization = controls.initialization(token); launchTicket = initialization?.reserveLaunch();
          if (!initialization || !launchTicket) throw Error('Fresh initialization scope unavailable');
          write(() => db.prepare('UPDATE qa_controls SET restart_preparation_json=? WHERE recovery_id=? AND owner_epoch=?')
            .run(qaMetadataJson({ ...preparation(), launchTicket }), token.recoveryId, token.epoch));
        },
        register: (receipt, child) => {
          const scope = controls.initialization(token, true), prep = preparation();
          if (!scope || !launchTicket || prep['turnId'] !== receipt.cursor?.turnId) throw Error('Fresh child has no owned initialization scope');
          const existing = scope.snapshot().children.some(r => qaMetadataJson(r) === qaMetadataJson(receipt));
          if (!existing) scope.attach(launchTicket, child); // late native receipts are retained, even after a fence
          write(() => {
            const current = preparation(); if (current['receipt'] && qaMetadataJson(current['receipt']) !== qaMetadataJson(receipt)) throw Error('Fresh child receipt conflict');
            db.prepare('UPDATE qa_controls SET restart_preparation_json=? WHERE recovery_id=?').run(qaMetadataJson({ ...current, stage: current['cancelled'] ? 'cancelled' : 'running', receipt }), token.recoveryId);
          });
        },
        complete: binding => {
          const scope = controls.initialization(token); scope?.seal(); const proof = scope?.status().proof, initialized = proof ? readQaProcessProof(proof) : undefined;
          if (!initialized) throw Error('Fresh context lifetime is not verified closed');
          write(() => {
            const row = controlRow(token); if (!controls.owns(token) || !row) throw Error('Fresh binding owner changed');
            const prep = preparation();
            if (prep['cancelled'] || prep['stopRequest'] || !prep['receipt'] || prep['turnId'] !== binding.cursor.turnId || row['binding_json'] != null && row['binding_json'] !== qaMetadataJson(binding)) throw Error('Fresh binding publication conflict');
            db.prepare('UPDATE qa_controls SET binding_json=?,restart_preparation_json=? WHERE recovery_id=? AND owner_epoch=?')
              .run(qaMetadataJson(binding), qaMetadataJson({ ...prep, stage: 'completed', initializationFact: initialized }), token.recoveryId, token.epoch);
          });
        },
      });
    },
    history(identity) {
      const commands = new Map<string, QaRecoveryCommit>();
      for (const row of db.prepare('SELECT operation_json FROM qa_controls WHERE session_id=? AND operation_json IS NOT NULL ORDER BY rowid').all(identity.sessionId)) {
        const op = JSON.parse(String(row['operation_json'])) as QaPreparedRecovery;
        if (op.kind === 'recover' && sameQaGateIdentity(op.commit.request.identity, identity)) commands.set(op.commit.request.recoveryId, op.commit);
      }
      const attemptIds = db.prepare('SELECT a.attempt_id FROM qa_attempts a JOIN qa_continuations c ON c.key=a.outcome_key WHERE c.identity_json=? ORDER BY a.rowid').all(qaMetadataJson(identity)).map(r => String(r['attempt_id']));
      return { commands, attemptIds };
    },
    authorization(token, request, proof) {
      if (!controls.owns(token) || port.initializationCancelled(token) || ['settled', 'failed'].includes(controls.read(token.sessionId)?.phase ?? 'failed')) return undefined;
      const op = read(token); return op?.kind === 'recover' && qaMetadataJson(op.commit.request) === qaMetadataJson(request) && qaMetadataJson(op.commit.proof) === qaMetadataJson(proof) ? structuredClone(op.authorization) : undefined;
    },
    closure(token, head) { return write(() => {
      if (!controls.owns(token) || port.initializationCancelled(token)) return false;
      const op = read(token), observation = readQaHeadObservation(head), control = controls.read(token.sessionId);
      if (!op || !observation?.record || observation.status !== 'verified' || !control || !sameQaGateIdentity(observation.identity, control.action.target)) return false;
      if (op.kind === 'cancel-pending') return observation.record.terminal?.resolutionId === op.mutation.resolutionId && observation.record.terminal.response.outcome.kind === 'cancelled';
      const event = observation.events.find(e => e.recoveryId === token.recoveryId);
      if (!event || !sameQaGateIdentity(event.identity, observation.identity) || op.terminalHash && qaMetadataHash(observation.record.terminal) !== op.terminalHash || event.action !== op.commit.request.action || event.nextAttemptId !== op.authorization.nextAttemptId || event.priorAttemptId !== op.authorization.priorAttemptId || event.bindingHash !== op.authorization.bindingHash) return false;
      const row = controlRow(token);
      if (control.action.action === 'restart-session' && (!row?.['restart_preparation_json'] || JSON.parse(String(row['restart_preparation_json'])).stage !== 'completed')) return false;
      const lease = db.prepare('SELECT * FROM session_leases WHERE session_id=?').get(token.sessionId);
      if (lease) {
        const preparation = row?.['restart_preparation_json'] ? JSON.parse(String(row['restart_preparation_json'])) as { initializationFact?: Fact; cancelled?: boolean } : undefined;
        const occupied = control.action.action === 'restart-session' ? preparation?.initializationFact : op.fact;
        if (!occupied || preparation?.cancelled || lease['epoch'] !== occupied.state.epoch || lease['process_scope_json'] !== qaMetadataJson(occupied.state)) return false;
        if (op.authorization.priorAttemptId && op.commit.request.resolutionId) db.prepare('UPDATE qa_attempts SET closure_proof_json=? WHERE outcome_key=? AND attempt_id=?')
          .run(qaMetadataJson({ identity: observation.identity, attemptId: op.authorization.priorAttemptId, fact: op.fact }), qaOutcomeKey(observation.identity, op.commit.request.resolutionId), op.authorization.priorAttemptId);
        if (lease['seq'] != null) db.prepare("UPDATE messages SET state='failed',error='Q&A recovery completed after verified producer closure',updated_at=? WHERE seq=? AND state='processing'").run(now(), lease['seq'] as number);
        db.prepare('DELETE FROM session_leases WHERE session_id=? AND epoch=?').run(token.sessionId, String(lease['epoch']));
      }
      return true;
    }); },
  };
  return Object.freeze(port);
}

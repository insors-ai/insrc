/** Durable recovery ownership. These transactions never finish, transfer, refund,
 * resend or delete execution work. External work runs outside SQLite. */
import { randomUUID } from 'node:crypto';
import type { LeaseClaim, LeaseToken, SqliteDatabase, WindowPresence } from './chat-queue-store.js';
import { observeProcess, processDeparted } from './session-lock.js';
import { parseQaRecoverAction } from './qa-recovery-protocol.js';
import type { QaRecoverAction, QaRecoveryCurrent } from './qa-recovery-protocol.js';
import type { QaIdentity } from '../../../src/shared/chat-qa.js';
import { qaGateId, sameQaGateIdentity } from './qa-queue-gates.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
import { qaMetadataJson, readQaProducerIntent } from './qa-origin-binding.js';
import { readQaHeadObservation } from './qa-queue-outcomes.js';
import type { QaHeadObservation } from './qa-queue-outcomes.js';
import { createQaExecutionScope, readQaProcessProof } from './qa-execution-scope.js';
import type { QaExecutionScope, QaScopeState, QaProcessProof } from './qa-execution-scope.js';
export type QaControlPhase = 'claimed' | 'checking' | 'stopping' | 'saving' | 'settled' | 'failed' | 'unknown';
export type QaExecutionToken = LeaseToken | { readonly sessionId: string; readonly epoch: string; readonly continuationKey: string };
export interface QaControlToken { readonly sessionId: string; readonly recoveryId: string; readonly epoch: string }
export interface QaControlRecord {
  readonly token: QaControlToken; readonly action: QaRecoverAction; readonly owner: LeaseClaim; readonly phase: QaControlPhase;
  readonly result?: unknown; readonly processProof?: unknown;
}
export type QaControlClaim = { readonly kind: 'owned'; readonly token: QaControlToken }
  | { readonly kind: 'observe' | 'forward' | 'refresh'; readonly current?: QaControlRecord | undefined };
export interface QaQueueControlPort {
  peekExecution(token: QaExecutionToken): QaExecutionScope | undefined;
  read(sessionId: string): QaControlRecord | undefined;
  claim(action: QaRecoverAction, current: QaRecoveryCurrent, head: QaHeadObservation, owner: LeaseClaim, restartSelection?: QaProducerIntent): QaControlClaim;
  owns(token: QaControlToken): boolean;
  begin(token: QaControlToken, phase: 'checking' | 'stopping'): boolean;
  phase(token: QaControlToken, phase: QaControlPhase, result?: unknown, proof?: QaProcessProof): boolean;
  /** A dead control owner can be fenced; its operation is UNKNOWN, never rerun. */
  reclaim(token: QaControlToken, owner: LeaseClaim): QaControlClaim;
  handoff(token: QaControlToken, owner: LeaseClaim): QaControlClaim;
  initialization(token: QaControlToken, staleReceipt?: boolean): QaExecutionScope | undefined;
  openExecution(token: QaExecutionToken): QaExecutionScope | undefined;
  execution(token: QaControlToken): QaExecutionScope | undefined;
  inspectSession(identity: QaIdentity): 'live' | 'departed' | 'no-child' | 'unknown';
  inspectExecution(token: QaControlToken): 'live' | 'departed' | 'no-child' | 'unknown';
}
export function qaObservedRecoveryMatches(action: QaRecoverAction, current: QaControlRecord | undefined): boolean {
  const expected = action.expectedRecovery;
  return expected === undefined || !!current && !['settled','failed'].includes(current.phase) &&
    current.token.recoveryId === expected.recoveryId && current.token.epoch === expected.controlEpoch;
}
export function qaControlFingerprint(action: QaRecoverAction): string {
  const { viewGeneration: _view, ...identity } = action.target;
  return qaMetadataJson({ ...action, target: identity });
}
export function createQaQueueControls(db: SqliteDatabase, repoKey: string, write: <T>(work: () => T) => T,
  presence: (windowKey: string) => WindowPresence | undefined): QaQueueControlPort {
  const scopes = new Map<string, QaExecutionScope>();
  const rowOf = (sessionId: string) => db.prepare('SELECT * FROM qa_controls WHERE current_session_id=?').get(sessionId);
  const decode = (row: Record<string, unknown>): QaControlRecord => {
    const action = parseQaRecoverAction(JSON.parse(String(row['command_json']))), owner = JSON.parse(String(row['owner_json'])) as LeaseClaim;
    if (!action || action.target.sessionId !== row['session_id'] || action.recoveryId !== row['recovery_id'] || !qaGateId(row['owner_epoch']) || !qaGateId(owner.windowKey) ||
        !Number.isSafeInteger(owner.pid) || owner.pid <= 0 || !Number.isSafeInteger(owner.pidStartedAt) || owner.pidStartedAt! < 0 ||
        !['claimed', 'checking', 'stopping', 'saving', 'settled', 'failed', 'unknown'].includes(String(row['state']))) throw Error('Damaged recovery control metadata');
    return { token: { sessionId: String(row['session_id']), recoveryId: String(row['recovery_id']), epoch: String(row['owner_epoch']) }, action, owner, phase: row['state'] as QaControlPhase,
      ...(row['result_json'] != null ? { result: JSON.parse(String(row['result_json'])) as unknown } : {}),
      ...(row['process_proof_json'] != null ? { processProof: JSON.parse(String(row['process_proof_json'])) as unknown } : {}) };
  };
  const read = (sessionId: string) => { const row = rowOf(sessionId); return row ? decode(row) : undefined; };
  const registeredOwner = (owner: LeaseClaim) => {
    const current = observeProcess(owner.pid), registered = presence(owner.windowKey);
    return current.kind === 'present' && owner.pidStartedAt === current.startedAt && registered?.pid === owner.pid && registered.pidStartedAt === owner.pidStartedAt;
  };
  const nativeOwner = (owner: LeaseClaim) => owner.pid === process.pid && registeredOwner(owner);
  const matches = (token: QaControlToken) => {
    const record = read(token.sessionId);
    const gate = db.prepare('SELECT control_epoch,identity_json FROM qa_gates WHERE session_id=?').get(token.sessionId);
    return record?.token.recoveryId === token.recoveryId && record.token.epoch === token.epoch && nativeOwner(record.owner) &&
      (record.action.action === 'check-status' || gate?.['control_epoch'] === token.epoch) && gate?.['identity_json'] != null && sameQaGateIdentity(JSON.parse(String(gate['identity_json'])), record.action.target) ? record : undefined;
  };
  const executionRow = (sessionId: string) => db.prepare('SELECT * FROM session_leases WHERE session_id=?').get(sessionId);
  const fence = (sessionId: string, epoch: string) => db.prepare('UPDATE qa_gates SET control_epoch=? WHERE session_id=?').run(epoch, sessionId);
  const port: QaQueueControlPort = {
    peekExecution(token) {
      const scope = scopes.get(token.epoch), lease = executionRow(token.sessionId), actual = observeProcess(process.pid);
      return scope && actual.kind === 'present' && lease?.['epoch'] === token.epoch && lease['pid'] === process.pid && lease['pid_started_at'] === actual.startedAt && lease['process_scope_json'] === qaMetadataJson(scope.snapshot()) ? scope : undefined;
    },
    read,
    claim(action, current, head, owner, restartSelection) { return write(() => {
      const checked = parseQaRecoverAction(action); if (!checked || checked.target.repoKey !== repoKey || !nativeOwner(owner)) return { kind: 'refresh' };
      action = checked;
      if (!qaObservedRecoveryMatches(action, read(action.target.sessionId))) return { kind: 'refresh' };
      const raw = db.prepare('SELECT * FROM qa_controls WHERE recovery_id=?').get(action.recoveryId);
      if (raw) {
        const prior = decode(raw), active = read(action.target.sessionId);
        if (qaControlFingerprint(prior.action) !== qaControlFingerprint(action)) return { kind: 'refresh', ...(active ? { current: active } : {}) };
        if (active?.token.epoch !== prior.token.epoch || active.token.recoveryId !== prior.token.recoveryId) return { kind: 'observe', current: prior };
        const sameOwner = prior.owner.windowKey === owner.windowKey && prior.owner.pid === owner.pid && prior.owner.pidStartedAt === owner.pidStartedAt;
        if (sameOwner && prior.phase === 'claimed' && matches(prior.token)) return { kind: 'owned', token: prior.token };
        return { kind: sameOwner ? 'observe' : 'forward', current: prior };
      }
      const observed = readQaHeadObservation(head);
      if (!observed || observed.status !== 'verified' || !observed.record || !sameQaGateIdentity(observed.identity, action.target) ||
          qaMetadataJson(observed.record) !== qaMetadataJson(current.record) || !parseQaRecoverAction(action, current)) return { kind: 'refresh', ...(read(action.target.sessionId) ? { current: read(action.target.sessionId)! } : {}) };
      const prior = read(action.target.sessionId);
      if (prior && !['settled', 'failed'].includes(prior.phase)) return { kind: 'refresh', current: prior };
      const gate = db.prepare('SELECT identity_json FROM qa_gates WHERE session_id=?').get(action.target.sessionId);
      if (!gate || gate['identity_json'] == null || !sameQaGateIdentity(JSON.parse(String(gate['identity_json'])), action.target)) return { kind: 'refresh' };
      const token = { sessionId: action.target.sessionId, recoveryId: action.recoveryId, epoch: randomUUID() };
      db.prepare('UPDATE qa_controls SET current_session_id=NULL WHERE current_session_id=?').run(token.sessionId);
      const execution = executionRow(token.sessionId);
      let chosen = owner;
      if (execution && action.action !== 'check-status') {
        const candidate: LeaseClaim = { windowKey: String(execution['window_key']), pid: Number(execution['pid']), pidStartedAt: Number(execution['pid_started_at']) };
        if (registeredOwner(candidate)) chosen = candidate;
      }
      db.prepare("INSERT INTO qa_controls(session_id,current_session_id,recovery_id,owner_epoch,command_json,owner_json,restart_selection_json,state) VALUES (?,?,?,?,?,?,?,'claimed')")
        .run(token.sessionId, token.sessionId, token.recoveryId, token.epoch, qaMetadataJson(action), qaMetadataJson(chosen), action.action === 'restart-session' && readQaProducerIntent(restartSelection) ? qaMetadataJson(restartSelection) : null);
      if (action.action !== 'check-status') fence(token.sessionId, token.epoch);
      return chosen.windowKey === owner.windowKey && chosen.pid === owner.pid && chosen.pidStartedAt === owner.pidStartedAt ? { kind: 'owned', token } : { kind: 'forward', current: read(token.sessionId)! };
    }); },
    owns: token => matches(token) !== undefined,
    begin(token, phase) { return write(() => !!matches(token) && Number(db.prepare("UPDATE qa_controls SET state=? WHERE recovery_id=? AND owner_epoch=? AND current_session_id=? AND state='claimed'").run(phase, token.recoveryId, token.epoch, token.sessionId).changes) === 1); },
    phase(token, phase, result, proof) { return write(() => {
      const control = matches(token); if (!control || ['settled', 'failed'].includes(control.phase)) return false;
      let fact: ReturnType<typeof readQaProcessProof>;
      if (proof) {
        fact = readQaProcessProof(proof); const lease = executionRow(token.sessionId);
        if (!fact || !lease || lease['epoch'] !== fact.state.epoch || fact.state.sessionId !== token.sessionId || lease['process_scope_json'] !== qaMetadataJson(fact.state)) return false;
      }
      db.prepare('UPDATE qa_controls SET state=?,result_json=COALESCE(?,result_json),process_proof_json=COALESCE(?,process_proof_json) WHERE recovery_id=? AND owner_epoch=?')
        .run(phase, result === undefined ? null : qaMetadataJson(result), fact ? qaMetadataJson(fact) : null, token.recoveryId, token.epoch);
      return true;
    }); },
    handoff(token, owner) { return write(() => {
      const prior = matches(token); if (!prior || ['settled', 'failed'].includes(prior.phase) || !registeredOwner(owner)) return { kind: 'refresh' };
      const epoch = randomUUID();
      db.prepare("UPDATE qa_controls SET owner_epoch=?,owner_json=?,state='unknown' WHERE recovery_id=? AND owner_epoch=?")
        .run(epoch, qaMetadataJson(owner), token.recoveryId, token.epoch); if (prior.action.action !== 'check-status') fence(token.sessionId, epoch);
      return { kind: 'observe', current: read(token.sessionId)! };
    }); },
    reclaim(token, owner) { return write(() => {
      const prior = read(token.sessionId);
      if (!prior || prior.token.epoch !== token.epoch || prior.token.recoveryId !== token.recoveryId || !nativeOwner(owner) ||
          !processDeparted(observeProcess(prior.owner.pid), prior.owner.pidStartedAt)) return { kind: 'refresh', ...(prior ? { current: prior } : {}) };
      const epoch = randomUUID();
      db.prepare("UPDATE qa_controls SET owner_epoch=?,owner_json=?,state='unknown' WHERE recovery_id=? AND owner_epoch=?")
        .run(epoch, qaMetadataJson(owner), token.recoveryId, token.epoch); if (prior.action.action !== 'check-status') fence(token.sessionId, epoch);
      return { kind: 'observe', current: read(token.sessionId)! };
    }); },
    initialization(token, staleReceipt = false) {
      const row = db.prepare('SELECT restart_preparation_json FROM qa_controls WHERE session_id=? AND recovery_id=?').get(token.sessionId, token.recoveryId);
      if (!row?.['restart_preparation_json']) return undefined;
      const prep = JSON.parse(String(row['restart_preparation_json'])) as { executionEpoch: string; ownerControlEpoch: string; turnId: string; cancelled?: boolean };
      const lease = executionRow(token.sessionId), owner = observeProcess(process.pid);
      if (!lease || lease['epoch'] !== prep.executionEpoch || owner.kind !== 'present' || lease['pid'] !== process.pid || lease['pid_started_at'] !== owner.startedAt ||
          (!staleReceipt && !matches(token)) || staleReceipt && prep.ownerControlEpoch !== token.epoch) return undefined;
      const existing = scopes.get(prep.executionEpoch); if (existing) return existing;
      const state = JSON.parse(String(lease['process_scope_json'])) as QaScopeState;
      if (state.epoch !== prep.executionEpoch || state.turnId !== prep.turnId || state.sessionId !== token.sessionId || state.sealed || state.pending.length || state.children.length) return undefined;
      let persisted = qaMetadataJson(state);
      const scope = createQaExecutionScope(state, () => {
        if (!matches(token)) return false;
        const current = db.prepare('SELECT restart_preparation_json FROM qa_controls WHERE recovery_id=?').get(token.recoveryId);
        return !JSON.parse(String(current?.['restart_preparation_json'])).cancelled && !JSON.parse(String(current?.['restart_preparation_json'])).stopRequest && executionRow(token.sessionId)?.['epoch'] === prep.executionEpoch;
      }, next => write(() => {
        const current = executionRow(token.sessionId); if (current?.['epoch'] !== prep.executionEpoch || current['process_scope_json'] !== persisted) throw Error('Initialization scope evidence changed');
        const json = qaMetadataJson(next); db.prepare('UPDATE session_leases SET process_scope_json=? WHERE session_id=? AND epoch=?').run(json, token.sessionId, prep.executionEpoch); persisted = json;
      })); scopes.set(prep.executionEpoch, scope); return scope;
    },
    openExecution(token) {
      for (const [epoch, scope] of scopes) if (!db.prepare('SELECT epoch FROM session_leases WHERE epoch=?').get(epoch) && scope.status().proof) scopes.delete(epoch);
      if (scopes.size >= 64 && !scopes.has(token.epoch)) return undefined;
      const initial = write(() => {
        const lease = executionRow(token.sessionId), native = observeProcess(process.pid);
        if (!lease || lease['epoch'] !== token.epoch || ('seq' in token ? lease['seq'] !== token.seq : lease['continuation_key'] !== token.continuationKey) || lease['cli_pid'] != null || lease['process_scope_json'] != null ||
            native.kind !== 'present' || lease['pid'] !== process.pid || lease['pid_started_at'] !== native.startedAt) return undefined;
        const turn = 'seq' in token ? db.prepare('SELECT turn_id FROM messages WHERE seq=?').get(token.seq)?.['turn_id'] :
          db.prepare('SELECT continuation_turn_id FROM qa_continuations WHERE key=? AND session_id=?').get(token.continuationKey, token.sessionId)?.['continuation_turn_id'];
        if (typeof turn !== 'string' || !turn) return undefined;
        const state: QaScopeState = { id: randomUUID(), sessionId: token.sessionId, turnId: turn, epoch: token.epoch, sealed: false, pending: [], children: [] };
        db.prepare('UPDATE session_leases SET process_scope_json=? WHERE session_id=? AND epoch=?').run(qaMetadataJson(state), token.sessionId, token.epoch);
        return { state, controlEpoch: db.prepare('SELECT control_epoch FROM qa_gates WHERE session_id=?').get(token.sessionId)?.['control_epoch'] };
      });
      if (!initial) return scopes.get(token.epoch);
      const owned = () => {
        const lease = executionRow(token.sessionId), gate = db.prepare('SELECT control_epoch FROM qa_gates WHERE session_id=?').get(token.sessionId);
        return lease?.['epoch'] === token.epoch && lease['pid'] === process.pid && (gate?.['control_epoch'] ?? null) === (initial.controlEpoch ?? null);
      };
      let persisted = qaMetadataJson(initial.state);
      const scope = createQaExecutionScope(initial.state, owned, state => write(() => {
        const lease = executionRow(token.sessionId); if (!lease || lease['epoch'] !== token.epoch) throw Error('Execution scope ownership changed');
        const prior = JSON.parse(String(lease['process_scope_json'])) as QaScopeState;
        if (prior.id !== state.id || lease['process_scope_json'] !== persisted) throw Error('Execution scope evidence changed');
        const next = qaMetadataJson(state);
        db.prepare('UPDATE session_leases SET process_scope_json=? WHERE session_id=? AND epoch=?').run(next, token.sessionId, token.epoch); persisted = next;
      })); scopes.set(token.epoch, scope); return scope;
    },
    inspectSession(identity) {
      const gate = db.prepare('SELECT identity_json FROM qa_gates WHERE session_id=?').get(identity.sessionId);
      try { if (!gate || !sameQaGateIdentity(JSON.parse(String(gate['identity_json'])), identity)) return 'unknown'; } catch { return 'unknown'; }
      const preparation = rowOf(identity.sessionId)?.['restart_preparation_json'];
      if (preparation != null) {
        try { const value = JSON.parse(String(preparation)) as { stage?: string; receipt?: { pid: number; startedAt: number } };
          if (value.stage !== 'completed') { const observed = observeProcess(value.receipt?.pid); return observed.kind === 'present' && observed.startedAt === value.receipt?.startedAt ? 'live' : 'unknown'; }
        } catch { return 'unknown'; }
      }
      const active = executionRow(identity.sessionId), native = active ? scopes.get(String(active['epoch'])) : undefined;
      if (native) return active?.['process_scope_json'] === qaMetadataJson(native.snapshot()) ? native.status().state : 'unknown';
      const lease = executionRow(identity.sessionId); if (!lease || lease['process_scope_json'] == null) return 'unknown';
      try {
        const state = JSON.parse(String(lease['process_scope_json'])) as QaScopeState;
        if (state.sessionId !== identity.sessionId || state.epoch !== lease['epoch'] || !Array.isArray(state.children) || !Array.isArray(state.pending)) return 'unknown';
        for (const row of db.prepare('SELECT process_proof_json FROM qa_controls WHERE session_id=? AND process_proof_json IS NOT NULL').all(identity.sessionId)) {
          const fact = JSON.parse(String(row['process_proof_json'])) as { state?: QaScopeState; disposition?: string };
          if (fact.state && qaMetadataJson(fact.state) === qaMetadataJson(state) && state.sealed && state.pending.length === 0 &&
              (fact.disposition === 'exit-proven' && state.children.length > 0 || fact.disposition === 'no-child-proven' && state.children.length === 0))
            return state.children.length ? 'departed' : 'no-child';
        }
        return state.children.some(child => { const observed = observeProcess(child.pid); return observed.kind === 'present' && observed.startedAt === child.startedAt; }) ? 'live' : 'unknown';
      } catch { return 'unknown'; }
    },
    inspectExecution(token) {
      const control = matches(token); if (!control) return 'unknown';
      return port.inspectSession(control.action.target);
    },
    execution(token) {
      if (!matches(token)) return undefined;
      const lease = executionRow(token.sessionId);
      return lease ? scopes.get(String(lease['epoch'])) : undefined;
    },
  };
  return Object.freeze(port);
}

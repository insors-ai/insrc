/** Recovery for a producer that never admitted a canonical question. These
 * commands cannot invent a QaIdentity, answer or delivery decision. */
import { randomUUID } from 'node:crypto';
import type { LeaseClaim, SqliteDatabase } from './chat-queue-store.js';
import type { QaProducerToken } from './qa-queue-gates.js';
import { readQaSessionGate } from './qa-queue-gates.js';
import { qaMetadataHash, qaMetadataJson } from './qa-origin-binding.js';
import { observeProcess, processDeparted } from './session-lock.js';
import type { QaQueueControlPort } from './qa-queue-controls.js';
import type { QaRecoveryLedger } from './qa-recovery-ledger.js';
import type { QaProducerDiscardPort } from './qa-producer-discard.js';
import type { QaSessionCapability } from './qa-session-routing.js';
import { parseQaSourceRecoverAction } from './qa-recovery-protocol.js';
import type { QaSourceRecoverAction } from './qa-recovery-protocol.js';
import { readQaProcessProof } from './qa-execution-scope.js';

export interface QaSourceRecoveryObservation {
  readonly kind: 'observed' | 'forward' | 'stopping' | 'settled' | 'unknown' | 'canonical' | 'stale';
  readonly sourceEpoch: string; readonly processState: 'live' | 'departed' | 'no-child' | 'unknown';
  readonly recoveryId?: string | undefined; readonly controlEpoch?: string | undefined;
  readonly cleared?: boolean | undefined;
}
interface Control {
  version: 1; command: QaSourceRecoverAction; owner: LeaseClaim; token: QaProducerToken; epoch: string;
  phase: 'claimed' | 'stopping' | 'settled' | 'unknown' | 'canonical';
  closure?: unknown; closureHash?: string;
}
export interface QaSourceRecoveryPort {
  observe(sessionId: string, sourceEpoch: string): QaSourceRecoveryObservation;
  request(action: QaSourceRecoverAction, requester: LeaseClaim): QaSourceRecoveryObservation;
  pump(owner: LeaseClaim, capability: QaSessionCapability): Promise<void>;
  running(owner: LeaseClaim): boolean;
}
export function createQaSourceRecovery(db: SqliteDatabase, repoKey: string, write: <T>(work: () => T) => T,
  controls: QaQueueControlPort, recovery: QaRecoveryLedger, discard: QaProducerDiscardPort): QaSourceRecoveryPort {
  const prefix = 'qa_source_control/', pointer = 'qa_source_current/', flights = new Map<string, Promise<void>>();
  const native = (owner: LeaseClaim) => {
    const actual = observeProcess(process.pid), registered = db.prepare('SELECT pid,pid_started_at FROM presence WHERE window_key=?').get(owner.windowKey);
    return actual.kind === 'present' && owner.pid === process.pid && owner.pidStartedAt === actual.startedAt && registered?.['pid'] === owner.pid && registered['pid_started_at'] === actual.startedAt;
  };
  const sameOwner = (a: LeaseClaim, b: LeaseClaim) => qaMetadataJson(a) === qaMetadataJson(b);
  const controlKey = (action: QaSourceRecoverAction) => prefix + qaMetadataHash([repoKey, action.target.sessionId, action.sourceEpoch, action.recoveryId]);
  const pointerKey = (id: string, epoch: string) => pointer + qaMetadataHash([repoKey, id, epoch]);
  const read = (key: string): Control | undefined => {
    const raw = db.prepare('SELECT value FROM meta WHERE key=?').get(key)?.['value']; if (raw === undefined) return undefined;
    const value = JSON.parse(String(raw)) as Control;
    if (value.version !== 1 || !parseQaSourceRecoverAction(value.command) || controlKey(value.command) !== key || value.command.target.repoKey !== repoKey || value.token.sessionId !== value.command.target.sessionId || value.token.epoch !== value.command.sourceEpoch || !['claimed','stopping','settled','unknown','canonical'].includes(value.phase)) throw Error('Unknown source recovery metadata');
    if (value.closure !== undefined && qaMetadataHash(value.closure) !== value.closureHash || value.phase === 'settled' && value.closure === undefined) throw Error('Source recovery closure receipt changed');
    return value;
  };
  const current = (key: string, record: Control) => {
    const saved = read(key), gate = db.prepare('SELECT producer_epoch,control_epoch FROM qa_gates WHERE session_id=?').get(record.token.sessionId);
    return saved && saved.epoch === record.epoch && sameOwner(saved.owner, record.owner) && native(record.owner) && gate?.['producer_epoch'] === record.token.epoch && gate['control_epoch'] === record.epoch;
  };
  const savedScope = (record: Control) => {
    if (!native(record.owner)) return undefined;
    return controls.peekExecution(record.token); // existing actual owner capability only; observation never creates a scope
  };
  const factState = (sessionId: string, epoch: string): QaSourceRecoveryObservation['processState'] => {
    const gate = db.prepare('SELECT producer_epoch,producer_proof_json FROM qa_gates WHERE session_id=?').get(sessionId), lease = db.prepare('SELECT process_scope_json FROM session_leases WHERE session_id=? AND epoch=?').get(sessionId, epoch);
    if (gate?.['producer_epoch'] !== epoch || typeof gate['producer_proof_json'] !== 'string') return 'unknown';
    try {
      const proof = JSON.parse(gate['producer_proof_json']) as { disposition: string; state: { sessionId: string; epoch: string; sealed: boolean; pending: unknown[]; children: unknown[] } };
      if (proof.state.sessionId !== sessionId || proof.state.epoch !== epoch || !proof.state.sealed || !Array.isArray(proof.state.pending) || proof.state.pending.length || !Array.isArray(proof.state.children) || lease?.['process_scope_json'] !== qaMetadataJson(proof.state)) return 'unknown';
      return proof.disposition === 'exit-proven' && proof.state.children.length ? 'departed' : proof.disposition === 'no-child-proven' && !proof.state.children.length ? 'no-child' : 'unknown';
    } catch { return 'unknown'; }
  };
  const observation = (kind: QaSourceRecoveryObservation['kind'], sessionId: string, epoch: string, record?: Control, inspect = true): QaSourceRecoveryObservation => ({ kind, sourceEpoch: epoch,
    processState: inspect && record ? savedScope(record)?.status().state ?? factState(sessionId, epoch) : factState(sessionId, epoch),
    ...(record ? { recoveryId: record.command.recoveryId, controlEpoch: record.epoch } : {}) });
  const port: QaSourceRecoveryPort = {
    observe(sessionId, epoch) {
      try {
        const key = db.prepare('SELECT value FROM meta WHERE key=?').get(pointerKey(sessionId, epoch))?.['value'], record = typeof key === 'string' ? read(key) : undefined;
        const raw = db.prepare('SELECT * FROM qa_gates WHERE session_id=?').get(sessionId); if (!raw) return { ...observation(record?.phase === 'settled' ? 'settled' : 'stale', sessionId, epoch, record), cleared: record?.phase === 'settled' };
        const gate = readQaSessionGate(raw); if (gate.producerEpoch !== epoch) return observation('stale', sessionId, epoch);
        if (gate.identity || !['producer','needs-attention'].includes(gate.stage)) return observation('canonical', sessionId, epoch);
        return observation(record?.phase === 'canonical' ? 'canonical' : record?.phase === 'settled' ? 'settled' : record?.phase === 'unknown' ? 'unknown' : record ? 'stopping' : 'observed', sessionId, epoch, record);
      } catch { return observation('unknown', sessionId, epoch); }
    },
    request(unsafe, requester) {
      const action = parseQaSourceRecoverAction(unsafe);
      if (!action) return { kind: 'stale', sourceEpoch: 'unknown', processState: 'unknown' };
      if (action.target.repoKey !== repoKey || !native(requester)) return observation('stale', action.target.sessionId, action.sourceEpoch);
      if (action.action === 'check-status') return port.observe(action.target.sessionId, action.sourceEpoch);
      const accepted = write(() => {
        const key = controlKey(action), prior = read(key);
        const activeKey = db.prepare('SELECT value FROM meta WHERE key=?').get(pointerKey(action.target.sessionId, action.sourceEpoch))?.['value'], active = typeof activeKey === 'string' ? read(activeKey) : undefined;
        if (prior && activeKey !== key || !prior && action.expectedControlEpoch !== undefined && active?.epoch !== action.expectedControlEpoch ||
            !prior && active && ['claimed','stopping','unknown'].includes(active.phase) && action.expectedControlEpoch === undefined) return observation('stale', action.target.sessionId, action.sourceEpoch, active, false);

        // View generations fence notifications, not an already accepted effect.
        const fingerprint = (command: QaSourceRecoverAction) => qaMetadataJson({ ...command, target: { ...command.target, viewGeneration: 0 } });
        if (prior && fingerprint(prior.command) !== fingerprint(action)) return observation('stale', action.target.sessionId, action.sourceEpoch);
        if (prior?.phase === 'canonical' || prior?.phase === 'settled') return port.observe(action.target.sessionId, action.sourceEpoch);
        const raw = db.prepare('SELECT * FROM qa_gates WHERE session_id=?').get(action.target.sessionId), lease = db.prepare('SELECT * FROM session_leases WHERE session_id=? AND epoch=?').get(action.target.sessionId, action.sourceEpoch);
        if (!raw || !lease) return observation('stale', action.target.sessionId, action.sourceEpoch);
        const gate = readQaSessionGate(raw);
        if (gate.producerEpoch !== action.sourceEpoch || gate.identity || !['producer','needs-attention'].includes(gate.stage)) return observation('canonical', action.target.sessionId, action.sourceEpoch);
        if (prior && raw['control_epoch'] !== prior.epoch || !prior && active && action.expectedControlEpoch !== undefined && raw['control_epoch'] !== action.expectedControlEpoch) return observation('stale', action.target.sessionId, action.sourceEpoch, active, false);

        if (active && activeKey !== key && ['claimed','stopping'].includes(active.phase)) return observation('stopping', action.target.sessionId, action.sourceEpoch, active, false);
        let owner: LeaseClaim = prior?.owner ?? { windowKey: String(lease['window_key']), pid: Number(lease['pid']), pidStartedAt: Number(lease['pid_started_at']) };
        if (!sameOwner(owner, requester) && processDeparted(observeProcess(owner.pid), owner.pidStartedAt)) owner = requester;
        if (prior && !sameOwner(prior.owner, owner) && !processDeparted(observeProcess(prior.owner.pid), prior.owner.pidStartedAt)) return observation('forward', action.target.sessionId, action.sourceEpoch, prior, false);
        const token: QaProducerToken = lease['seq'] != null ? { sessionId: action.target.sessionId, epoch: action.sourceEpoch, seq: Number(lease['seq']) }
          : { sessionId: action.target.sessionId, epoch: action.sourceEpoch, continuationKey: String(lease['continuation_key']), originTurnId: gate.originTurnId };
        const record: Control = prior && sameOwner(prior.owner, owner) ? prior : { version: 1, command: action, owner, token, epoch: randomUUID(), phase: 'claimed' };
        db.prepare('INSERT INTO meta(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, qaMetadataJson(record));
        db.prepare('INSERT INTO meta(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(pointerKey(action.target.sessionId, action.sourceEpoch), key);
        db.prepare("UPDATE qa_gates SET control_epoch=?,stage='needs-attention' WHERE session_id=? AND producer_epoch=?").run(record.epoch, action.target.sessionId, action.sourceEpoch);
        return observation(sameOwner(owner, requester) ? 'stopping' : 'forward', action.target.sessionId, action.sourceEpoch, record, false);
      });
      return { ...accepted, processState: port.observe(action.target.sessionId, action.sourceEpoch).processState };
    },
    async pump(owner, capability) {
      if (!native(owner)) return;
      for (const row of db.prepare('SELECT key FROM meta WHERE key GLOB ?').all(prefix + '*')) {
        const key = String(row['key']), record = read(key);
        if (!record || !sameOwner(record.owner, owner) || ['settled','canonical'].includes(record.phase) || flights.has(key) || !current(key, record)) continue;
        const work = (async () => {
          write(() => { if (!current(key, record)) throw Error('Source control owner changed'); db.prepare('UPDATE meta SET value=? WHERE key=?').run(qaMetadataJson({ ...record, phase: 'stopping' }), key); });
          const scope = savedScope(record), stopped = scope ? await scope.stop(() => !!current(key, record)) : undefined;
          if (stopped?.proof) recovery.producerProof(record.token, stopped.proof);
          const nativeFact = stopped?.proof ? readQaProcessProof(stopped.proof) : undefined;
          const storedFact = factState(record.token.sessionId, record.token.epoch) !== 'unknown' ? db.prepare('SELECT producer_proof_json FROM qa_gates WHERE session_id=?').get(record.token.sessionId)?.['producer_proof_json'] : undefined;
          const closure = nativeFact ?? (typeof storedFact === 'string' ? JSON.parse(storedFact) as unknown : undefined);
          // Stop awaited native work. A newer control may now own the gate.
          if (!current(key, record)) return;
          const result = record.command.action === 'cancel-request' ? await discard.discard(record.token, capability, stopped?.proof, record.epoch) : undefined;
          const settled = result?.kind === 'discarded' || record.command.action === 'stop-and-recover' && !!stopped?.proof;
          write(() => {
            const latest = read(key); if (!latest || latest.epoch !== record.epoch || !sameOwner(latest.owner, owner)) return;
            db.prepare('UPDATE meta SET value=? WHERE key=?').run(qaMetadataJson({ ...latest, phase: result?.kind === 'canonical' ? 'canonical' : settled ? 'settled' : 'unknown', ...(closure ? { closure, closureHash: qaMetadataHash(closure) } : {}) }), key);
          });
        })().catch(() => { try { write(() => { const latest = read(key); if (latest?.epoch === record.epoch && sameOwner(latest.owner, owner)) db.prepare('UPDATE meta SET value=? WHERE key=?').run(qaMetadataJson({ ...latest, phase: 'unknown' }), key); }); } catch { /* preserve persisted custody on unavailable storage */ } });
        flights.set(key, work); void work.finally(() => { if (flights.get(key) === work) flights.delete(key); }).catch(() => {});
      }
    },
    running(owner) { return flights.size > 0 || db.prepare('SELECT key FROM meta WHERE key GLOB ?').all(prefix + '*').some(row => { const record = read(String(row['key'])); return record && sameOwner(record.owner, owner) && !['settled','canonical'].includes(record.phase) && !!current(String(row['key']), record); }); },
  };
  return port;
}

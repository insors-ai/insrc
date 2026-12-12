/** Discard invalid staging without creating a Q&A record or response. Fence the
 * old publisher BEFORE physical inspection; do not hold SQLite during file IO. */
import { randomUUID } from 'node:crypto';
import type { LeaseToken, SqliteDatabase } from './chat-queue-store.js';
import { inspectNativeQaCapability } from './qa-session-routing.js';
import type { QaSessionCapability } from './qa-session-routing.js';
import { readQaProcessProof } from './qa-execution-scope.js';
import type { QaProcessProof } from './qa-execution-scope.js';
import { qaMetadataHash, qaMetadataJson } from './qa-origin-binding.js';
import { observeProcess, processDeparted } from './session-lock.js';
export type QaDiscardResult = { readonly kind: 'discarded' | 'canonical' | 'unknown' | 'stale' };
export interface QaProducerDiscardPort {
  discard(token: LeaseToken, capability: QaSessionCapability, proof?: QaProcessProof): Promise<QaDiscardResult>;
}
export function createQaProducerDiscard(db: SqliteDatabase, repoKey: string, now: () => number,
  write: <T>(work: () => T) => T, finish: (token: LeaseToken) => void): QaProducerDiscardPort {
  return Object.freeze({ async discard(token: LeaseToken, capability: QaSessionCapability, proof?: QaProcessProof): Promise<QaDiscardResult> {
    const key = 'qa_producer_discard:' + token.epoch;
    const begin = write(() => {
      const prior = db.prepare('SELECT value FROM meta WHERE key=?').get(key);
      if (prior) { try { return { kind: qaMetadataJson(JSON.parse(String(prior['value'])).token) === qaMetadataJson(token) ? 'discarded' as const : 'stale' as const }; } catch { return { kind: 'unknown' as const }; } }
      const lease = db.prepare('SELECT * FROM session_leases WHERE session_id=?').get(token.sessionId), gate = db.prepare('SELECT * FROM qa_gates WHERE session_id=?').get(token.sessionId);
      const message = db.prepare('SELECT * FROM messages WHERE seq=?').get(token.seq);
      if (!lease || lease['epoch'] !== token.epoch || lease['seq'] !== token.seq || !gate || gate['producer_epoch'] !== token.epoch ||
          !message || message['state'] !== 'processing' || gate['origin_turn_id'] !== message['turn_id']) return { kind: 'stale' as const };
      if (!['producer', 'needs-attention'].includes(String(gate['stage']))) return { kind: 'canonical' as const };
      let fact: ReturnType<typeof readQaProcessProof>;
      try { fact = proof ? readQaProcessProof(proof) : gate['producer_proof_json'] ? JSON.parse(String(gate['producer_proof_json'])) as NonNullable<typeof fact> : undefined; } catch { return { kind: 'unknown' as const }; }
      const native = observeProcess(process.pid), nativeOwner = native.kind === 'present' && lease['pid'] === process.pid && lease['pid_started_at'] === native.startedAt;
      const oldOwnerGone = typeof lease['pid'] === 'number' && typeof lease['pid_started_at'] === 'number' && processDeparted(observeProcess(lease['pid']), typeof lease['pid_started_at'] === 'number' ? lease['pid_started_at'] : undefined);
      if ((!nativeOwner && !oldOwnerGone) || !fact || !fact.state.sealed || fact.state.pending.length || fact.state.epoch !== token.epoch || fact.state.sessionId !== token.sessionId ||
          fact.state.turnId !== message['turn_id'] || lease['process_scope_json'] !== qaMetadataJson(fact.state)) return { kind: 'unknown' as const };
      const epoch = randomUUID(), snapshot = qaMetadataJson(fact.state);
      db.prepare("UPDATE qa_gates SET control_epoch=?,stage='needs-attention' WHERE session_id=? AND producer_epoch=?").run(epoch, token.sessionId, token.epoch);
      return { kind: 'inspect' as const, epoch, snapshot, factHash: qaMetadataHash(fact), originTurnId: String(message['turn_id']) };
    });
    if (begin.kind !== 'inspect') return begin;
    try {
      const head = await inspectNativeQaCapability(capability, { repoKey, sessionId: token.sessionId });
      if (!head || head.kind === 'unsupported' || !head.capability.safeToMutate) return { kind: 'unknown' };
      if (head.records.some(record => record.identity.originTurnId === begin.originTurnId || record.phase === 'preparing' || record.phase === 'pending' ||
          record.delivery && !['completed', 'skipped'].includes(record.delivery.state))) return { kind: 'canonical' };
      return write(() => {
        const prior = db.prepare('SELECT value FROM meta WHERE key=?').get(key);
      if (prior) { try { return { kind: qaMetadataJson(JSON.parse(String(prior['value'])).token) === qaMetadataJson(token) ? 'discarded' as const : 'stale' as const }; } catch { return { kind: 'unknown' as const }; } }
        const lease = db.prepare('SELECT * FROM session_leases WHERE session_id=?').get(token.sessionId), gate = db.prepare('SELECT * FROM qa_gates WHERE session_id=?').get(token.sessionId);
        if (!lease || lease['epoch'] !== token.epoch || lease['seq'] !== token.seq || lease['process_scope_json'] !== begin.snapshot || gate?.['control_epoch'] !== begin.epoch || gate['producer_epoch'] !== token.epoch) return { kind: 'stale' as const };
        db.prepare('INSERT INTO meta(key,value) VALUES (?,?)').run(key, qaMetadataJson({ kind: 'qa-producer-discard', token, factHash: begin.factHash, at: now() }));
        finish(token);
        db.prepare('DELETE FROM qa_gates WHERE session_id=? AND producer_epoch=? AND control_epoch=?').run(token.sessionId, token.epoch, begin.epoch);
        return { kind: 'discarded' as const };
      });
    } catch { return { kind: 'unknown' }; }
  } });
}

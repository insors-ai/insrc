/** Private bounded producer staging. Native receipts and queue epochs, never a
 * renderer request, establish source identity. Canonical IO lives outside SQLite. */
import type { QaIdentity, QaRequestV1 } from '../../../src/shared/chat-qa.js';
import { validateQaRequest } from '../../../src/shared/chat-qa-validation.js';
import type { SqliteDatabase } from './chat-queue-store.js';
import { qaMetadataHash, qaMetadataJson, readQaProducerIntent, readQaOriginBinding } from './qa-origin-binding.js';
import { qaNativeChildReceipt } from './qa-native-child.js';
import type { QaChildReceipt, QaNativeChild } from './qa-native-child.js';
import type { QaProducerToken } from './qa-queue-gates.js';
import { qaGateId } from './qa-queue-gates.js';
import { observeProcess } from './session-lock.js';
import type { TurnEvent } from './stream-events.js';
import type { QaScopeState } from './qa-execution-scope.js';
export interface QaStagedCandidate { readonly identity: QaIdentity; readonly request: QaRequestV1; readonly source: QaChildReceipt }
export interface QaProducerState { readonly candidate?: QaStagedCandidate; readonly issue?: string; readonly terminal?: Extract<TurnEvent, { kind: 'done' }>; readonly source?: QaChildReceipt }
export interface QaProducerLedger {
  current(token: QaProducerToken): boolean;
  stage(token: QaProducerToken, event: Extract<TurnEvent, { kind: 'qa-request-candidate' }>, child: QaNativeChild): boolean;
  admitted(token: QaProducerToken, identity: QaIdentity): boolean;
  terminal(token: QaProducerToken, event: Extract<TurnEvent, { kind: 'done' }>, child: QaNativeChild): boolean;
  attention(token: QaProducerToken, code: string): void;
  read(token: QaProducerToken): QaProducerState | undefined;
}
export function createQaProducerLedger(db: SqliteDatabase, repoKey: string, write: <T>(work: () => T) => T): QaProducerLedger {
  const row = (token: QaProducerToken) => db.prepare('SELECT * FROM qa_gates WHERE session_id=? AND producer_epoch=?').get(token.sessionId, token.epoch);
  const current = (token: QaProducerToken): boolean => {
    const lease = db.prepare('SELECT * FROM session_leases WHERE session_id=?').get(token.sessionId), gate = row(token), native = observeProcess(process.pid);
    return native.kind === 'present' && lease?.['pid'] === process.pid && lease['pid_started_at'] === native.startedAt && lease['epoch'] === token.epoch && ('seq' in token ? lease['seq'] === token.seq : lease['continuation_key'] === token.continuationKey && gate?.['origin_turn_id'] === token.originTurnId &&
      !!db.prepare("SELECT key FROM qa_continuations WHERE key=? AND claim_epoch=? AND launch_stage='completed'").get(token.continuationKey, token.epoch)) &&
      gate?.['control_epoch'] == null && gate?.['origin_intent_json'] != null && ['producer','pending','needs-attention'].includes(String(gate['stage']));
  };
  const source = (token: QaProducerToken, child: QaNativeChild): QaChildReceipt | undefined => {
    const receipt = qaNativeChildReceipt(child), gate = row(token), lease = db.prepare('SELECT process_scope_json FROM session_leases WHERE session_id=?').get(token.sessionId);
    if (!receipt?.cursor || receipt.cursor.sessionId !== token.sessionId || receipt.cursor.turnId !== gate?.['origin_turn_id'] || !lease?.['process_scope_json']) return undefined;
    const scope = JSON.parse(String(lease['process_scope_json'])) as QaScopeState;
    return scope.epoch === token.epoch && scope.children.some(r => qaMetadataJson(r) === qaMetadataJson(receipt)) ? receipt : undefined;
  };
  const attention = (token: QaProducerToken, code: string): void => {
    if (!current(token)) return;
    db.prepare("UPDATE qa_gates SET producer_issue=COALESCE(producer_issue,?),stage='needs-attention' WHERE session_id=? AND producer_epoch=?")
      .run(/^[a-z-]{1,64}$/.test(code) ? code : 'invalid-source', token.sessionId, token.epoch);
  };
  const port: QaProducerLedger = { current,
    read(token) {
      const gate = row(token); if (!gate) return undefined;
      try {
        const candidate = gate['candidate_json'] == null ? undefined : JSON.parse(String(gate['candidate_json'])) as QaStagedCandidate;
        if (candidate && (qaMetadataHash(candidate) !== gate['candidate_hash'] || !validateQaRequest(candidate.request).ok ||
          candidate.identity.repoKey !== repoKey || candidate.identity.sessionId !== token.sessionId || candidate.identity.originTurnId !== gate['origin_turn_id'] || candidate.identity.requestId !== candidate.request.id ||
          candidate.identity.requestHash !== qaMetadataHash(candidate.request))) throw Error('Invalid staging');
        const terminal = gate['producer_terminal_json'] == null ? undefined : JSON.parse(String(gate['producer_terminal_json'])) as { event: Extract<TurnEvent, {kind:'done'}>; source: QaChildReceipt };
        return { ...(candidate ? { candidate } : {}), ...(gate['producer_issue'] != null ? { issue: String(gate['producer_issue']) } : {}), ...(terminal ? { terminal: terminal.event, source: terminal.source } : {}) };
      } catch { return { issue: 'damaged-staging' }; }
    },
    attention: (token, code) => write(() => attention(token, code)),
    stage(token, event, child) { return write(() => {
      if (!current(token)) return false;
      const checked = validateQaRequest(event.request), receipt = source(token, child), gate = row(token)!;
      if (!checked.ok || !receipt || event.turnId !== gate['origin_turn_id'] || event.requestId !== checked.value.id || event.canonical !== qaMetadataJson(checked.value)) { attention(token, 'invalid-candidate'); return false; }
      const candidate: QaStagedCandidate = { identity: { repoKey, sessionId: token.sessionId, originTurnId: event.turnId, requestId: checked.value.id, requestHash: qaMetadataHash(checked.value) }, request: checked.value, source: receipt };
      const json = qaMetadataJson(candidate);
      if (gate['candidate_json'] != null) { const same = gate['candidate_json'] === json && gate['candidate_hash'] === qaMetadataHash(candidate); if (!same) attention(token, 'conflicting-candidate'); return same; }
      if (gate['producer_issue'] != null) return false;
      db.prepare('UPDATE qa_gates SET candidate_json=?,candidate_hash=? WHERE session_id=? AND producer_epoch=?').run(json, qaMetadataHash(candidate), token.sessionId, token.epoch); return true;
    }); },
    admitted(token, identity) { return write(() => {
      if (!current(token)) return false;
      const gate = row(token)!;
      try {
        const candidate = JSON.parse(String(gate['candidate_json'])) as QaStagedCandidate;
        if (qaMetadataHash(candidate) !== gate['candidate_hash'] || qaMetadataJson(candidate.identity) !== qaMetadataJson(identity)) return false;
        const terminal = JSON.parse(String(gate['producer_terminal_json'])) as { event: Extract<TurnEvent, {kind:'done'}>; source: QaChildReceipt };
        const origin = readQaOriginBinding({ intent: readQaProducerIntent(JSON.parse(String(gate['origin_intent_json']))), nativeSessionId: terminal.event.sessionId, producerEpoch: token.epoch, cursor: candidate.source.cursor });
        if (!origin || qaMetadataJson(terminal.source) !== qaMetadataJson(candidate.source)) return false;
        const json = qaMetadataJson(identity), binding = qaMetadataJson(origin);
        if (gate['identity_json'] != null && gate['identity_json'] !== json || gate['origin_binding_json'] != null && gate['origin_binding_json'] !== binding) return false;
        db.prepare('UPDATE qa_gates SET identity_json=?,origin_binding_json=? WHERE session_id=? AND producer_epoch=?').run(json, binding, token.sessionId, token.epoch); return true;
      } catch { return false; }
    }); },
    terminal(token, event, child) { return write(() => {
      if (!current(token)) return false;
      const receipt = source(token, child), gate = row(token)!;
      const intent = readQaProducerIntent(JSON.parse(String(gate['origin_intent_json'])));
      if (!intent || intent.resumeSessionId !== undefined && intent.resumeSessionId !== event.sessionId || !receipt || event.turnId !== gate['origin_turn_id'] || !qaGateId(event.sessionId) || !event.ok || event.replayUnsafe) { attention(token, 'unverified-terminal'); return false; }
      const json = qaMetadataJson({ event: { kind: 'done', turnId: event.turnId, ok: true, sessionId: event.sessionId }, source: receipt });
      if (gate['producer_terminal_json'] != null) { const same = gate['producer_terminal_json'] === json; if (!same) attention(token, 'conflicting-terminal'); return same; }
      db.prepare('UPDATE qa_gates SET producer_terminal_json=? WHERE session_id=? AND producer_epoch=?').run(json, token.sessionId, token.epoch); return true;
    }); },
  };
  return Object.freeze(port);
}

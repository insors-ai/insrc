/** Actual recovery work survives observers' deadlines. Only private native scope
 * capabilities can Stop; a view or numeric PID can never supply that authority. */
import { parseQaRecoverAction } from './qa-recovery-protocol.js';
import type { QaRecoverAction, QaRecoveryCurrent } from './qa-recovery-protocol.js';
import type { QaSessionCapability } from './qa-session-routing.js';
import { sameQaTarget } from './qa-widget-protocol.js';
import type { QaViewTarget } from './qa-widget-protocol.js';
import type { LeaseClaim, SessionQueueStore } from './chat-queue-store.js';
import type { QaHeadObservation } from './qa-queue-outcomes.js';
import { observeQaOutcome, readQaHeadObservation, qaOutcomeKey } from './qa-queue-outcomes.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
import type { QaControlToken } from './qa-queue-controls.js';
import { qaControlFingerprint, qaObservedRecoveryMatches } from './qa-queue-controls.js';
import type { QaControlRecord } from './qa-queue-controls.js';
export interface QaRecoveryControlResult {
  readonly status: 'settled' | 'unknown' | 'refresh' | 'forward' | 'busy';
  readonly escape: 'independent-chat'; readonly composer: 'preserve'; readonly resendAuthorized: false;
  readonly current?: QaControlRecord | undefined;
  readonly processState?: 'live' | 'departed' | 'no-child' | 'unknown' | undefined;
}
const result = (status: QaRecoveryControlResult['status'], extra: Partial<QaRecoveryControlResult> = {}): QaRecoveryControlResult =>
  ({ status, escape: 'independent-chat', composer: 'preserve', resendAuthorized: false, ...extra });
export function createQaRecoveryControl(deps: {
  readonly store: SessionQueueStore; readonly capability: QaSessionCapability; readonly owner: LeaseClaim;
  readonly currentView: () => QaViewTarget | undefined;
  readonly actions?: { interrupt?(action: QaRecoverAction, token: QaControlToken, head: QaHeadObservation, requester: LeaseClaim, claimed: (token: QaControlToken) => void): Promise<QaRecoveryControlResult>; capture?(action: QaRecoverAction): QaProducerIntent | undefined; perform(action: QaRecoverAction, token: QaControlToken, head: QaHeadObservation): Promise<QaRecoveryControlResult> } | undefined;
}) {
  const flights = new Map<string, { fingerprint: string; done: Promise<QaRecoveryControlResult>; settled: boolean; token: QaControlToken | undefined }>();
  const controls = deps.store.qaControls;
  const execute = async (input: unknown, claimed: (token: QaControlToken) => void, selection?: QaProducerIntent): Promise<QaRecoveryControlResult> => {
    const action = parseQaRecoverAction(input); if (!action || !controls || (!['check-status', 'stop-and-recover'].includes(action.action) && (!deps.actions || action.action === 'recover-new-chat'))) return result('refresh');
    const view = deps.currentView(); if (!view) return result('refresh');
    const { viewGeneration: _generation, ...identity } = action.target;
    const head = await observeQaOutcome(deps.capability, identity), observed = readQaHeadObservation(head);
    if (!observed?.record) return result('unknown');
    const latestView = deps.currentView(); if (!latestView || !sameQaTarget(latestView, view)) return result('refresh');
    const record = observed.record;
    const canonicalAttempt = observed.events.filter(e => e.nextAttemptId !== undefined && e.resolutionId === record.terminal?.resolutionId).at(-1)?.nextAttemptId;
    const queueAttempt = record.terminal ? deps.store.qaOutcomes?.read(qaOutcomeKey(identity, record.terminal.resolutionId))?.attemptId : undefined;
    const current: QaRecoveryCurrent = { target: view, record, blockedAttemptId: canonicalAttempt ?? queueAttempt };
    if (!parseQaRecoverAction(action, current)) return result('refresh');
    if (!qaObservedRecoveryMatches(action, controls.read(identity.sessionId))) return result('refresh');
    if (action.action === 'check-status') {
      const state = controls.inspectSession(identity), active = controls.read(identity.sessionId);
      return result(state === 'unknown' ? 'unknown' : 'settled', { processState: state, ...(active ? { current: active } : {}) });
    }
    const active = controls.read(identity.sessionId);
    if (action.action === 'stop-and-recover' && active?.action.action === 'restart-session' && !['settled', 'failed'].includes(active.phase) && deps.actions?.interrupt) {
      if (!action.expectedRecovery) return result('refresh');
      return deps.actions.interrupt(action, active.token, head, deps.owner, claimed);
    }
    const claim = controls.claim(action, current, head, deps.owner, selection);
    if (claim.kind !== 'owned') return result(claim.kind === 'forward' ? 'forward' : 'refresh', claim.current ? { current: claim.current } : {});
    const { token } = claim; claimed(token);
    return runOwned(action, token, head);
  };
  const runOwned = async (action: QaRecoverAction, token: QaControlToken, head: QaHeadObservation): Promise<QaRecoveryControlResult> => {
    if (!controls) return result('refresh');
    if (action.action === 'check-status') { const { viewGeneration: _view, ...identity } = action.target; const state = controls.inspectSession(identity); return result(state === 'unknown' ? 'unknown' : 'settled', { processState: state }); }
    const continuingStop = action.action === 'stop-and-recover' && ['unknown','stopping'].includes(controls.read(token.sessionId)?.phase ?? '');
    if (!continuingStop && !controls.begin(token, action.action === 'stop-and-recover' ? 'stopping' : 'checking')) return result('refresh');
    if (action.action !== 'stop-and-recover') return deps.actions ? deps.actions.perform(action, token, head) : result('refresh');
    try {
      const scope = controls.execution(token);
      if (!scope) {
        const closure = deps.store.qaRecovery?.inspectClosure(head);
        if (closure === 'departed' || closure === 'no-child') {
          const response = result('settled', { processState: closure });
          return controls.phase(token, 'settled', response) ? response : result('refresh');
        }
        const observed = controls.inspectExecution(token);
        const response = result('unknown', { processState: observed });
        controls.phase(token, 'unknown', response); return response;
      }
      const status = await scope.stop(() => controls.owns(token));
      const response = result(status.proof ? 'settled' : 'unknown', { processState: status.state });
      const phase = status.proof ? 'settled' : 'unknown';
      if (!controls.phase(token, phase, response, status.proof)) return result('refresh');
      return response;
    } catch {
      const unknown = result('unknown', { processState: 'unknown' }); controls.phase(token, 'unknown', unknown); return unknown;
    }
  };
  return Object.freeze({
    resumeAccepted(token: QaControlToken): Promise<QaRecoveryControlResult> {
      if (!controls || !controls.owns(token)) return Promise.resolve(result('refresh'));
      const current = controls.read(token.sessionId); if (!current || current.token.recoveryId !== token.recoveryId) return Promise.resolve(result('refresh'));
      const prior = flights.get(token.recoveryId);
      if (prior && !prior.settled && prior.token?.epoch === token.epoch) return prior.done;
      if (current.phase !== 'claimed' && !(current.action.action === 'stop-and-recover' && ['unknown','stopping'].includes(current.phase))) return Promise.resolve(result('refresh', { current }));
      const action = current.action;
      const entry = { fingerprint: qaControlFingerprint(action), token, settled: false, done: (async () => {
        const { viewGeneration: _view, ...identity } = action.target;
        const head = await observeQaOutcome(deps.capability, identity), observed = readQaHeadObservation(head);
        if (!controls.owns(token) || observed?.record?.revision !== action.expectedRevision) { controls.phase(token, 'failed', result('refresh')); return result('refresh'); }
        return runOwned(action, token, head);
      })().catch(() => result('unknown')) };
      flights.set(token.recoveryId, entry); void entry.done.then(() => { entry.settled = true; }); return entry.done;
    },
    request(input: unknown): Promise<QaRecoveryControlResult> {
      const action = parseQaRecoverAction(input); if (!action) return Promise.resolve(result('refresh'));
      const view = deps.currentView();
      if (!view || !sameQaTarget(action.target, view)) return Promise.resolve(result('refresh'));
      const refresh = (): Promise<QaRecoveryControlResult> => {
        try { const current = controls?.read(action.target.sessionId); return Promise.resolve(result('refresh', current ? { current } : {})); }
        catch { return Promise.resolve(result('unknown')); }
      };
      const fingerprint = qaControlFingerprint(action), prior = flights.get(action.recoveryId);
      if (prior) {
        // Deduplication preserves actual work, never stale presentation/authority.
        // Finished work follows the durable receipt path, just like a cold caller.
        if (prior.fingerprint !== fingerprint || prior.settled) return refresh();
        try { if (prior.token && !controls?.owns(prior.token)) return refresh(); } catch { return refresh(); }
        return prior.done;
      }
      if (flights.size >= 64) for (const [id, entry] of flights) if (entry.settled) { flights.delete(id); break; }
      if (flights.size >= 64) return Promise.resolve(result('busy'));
      let selection: QaProducerIntent | undefined;
      try { selection = deps.actions?.capture?.(action); } catch { return Promise.resolve(result('unknown')); }
      const entry = { fingerprint, done: execute(action, token => { entry.token = token; }, selection).catch(() => result('unknown')), settled: false, token: undefined as QaControlToken | undefined }; flights.set(action.recoveryId, entry);
      void entry.done.then(() => { entry.settled = true; }, () => { entry.settled = true; });
      return entry.done;
    },
  });
}

/** Host/worker recovery bridge. Public projections are observations; every
 * mutation remains in the existing native control/action brokers. */
import { sameQaGateIdentity } from './qa-queue-gates.js';
import type { QaIdentity, QaRecoveryControl } from '../../../src/shared/chat-qa.js';
import type { SessionQueueStore, LeaseClaim } from './chat-queue-store.js';
import type { QaSessionCapability } from './qa-session-routing.js';
import type { QaViewTarget } from './qa-widget-protocol.js';
import { sameQaTarget } from './qa-widget-protocol.js';
import type { QaRecoverAction, QaRecoveryStateMessage } from './qa-recovery-protocol.js';
import { parseQaRecoverAction, parseQaRecoveryState } from './qa-recovery-protocol.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
import { readQaProducerIntent } from './qa-origin-binding.js';
import { observeQaOutcome, readQaHeadObservation, qaOutcomeKey } from './qa-queue-outcomes.js';
import { createQaRecoveryControl } from './qa-recovery-control.js';
import type { QaRecoveryControlResult } from './qa-recovery-control.js';
import { createQaRecoveryActions } from './qa-recovery-actions.js';
import type { QaRestartPermit, QaFreshBinding } from './qa-restart-binding.js';

export interface QaRecoveryHostPort {
  request(input: unknown, selection?: QaProducerIntent): Promise<QaRecoveryControlResult>;
  project(target: QaViewTarget): Promise<QaRecoveryStateMessage | undefined>;
  dispose(): void;
}
const refused = (): QaRecoveryControlResult => ({ status: 'refresh', escape: 'independent-chat', composer: 'preserve', resendAuthorized: false });
const keyOf = (target: QaIdentity) => JSON.stringify([target.repoKey, target.sessionId, target.originTurnId, target.requestId, target.requestHash]);

export function createQaRecoveryBridge(deps: {
  store: SessionQueueStore; capability: QaSessionCapability; owner: LeaseClaim;
  initializeRestart?: ((permit: QaRestartPermit) => Promise<QaFreshBinding>) | undefined;
  changed(sessionId: string, canonical: boolean): void;
}) {
  const { store, capability, owner } = deps, scopes = new Map<string, ReturnType<typeof scope>>();
  const observers = new Set<{ current(identity: QaIdentity): QaViewTarget | undefined; disposed: boolean }>();
  const flights = new Map<string, Promise<QaRecoveryControlResult>>();
  let pumping: Promise<void> | undefined;
  const viewOf = (identity: QaIdentity) => {
    for (const observer of observers) if (!observer.disposed) {
      const view = observer.current(identity); if (view && sameQaTarget(view, { ...identity, viewGeneration: view.viewGeneration })) return view;
    }
    return undefined;
  };
  function scope(identity: QaIdentity) {
    const currentView = () => viewOf(identity), selections = new Map<string, QaProducerIntent>();
    const actions = createQaRecoveryActions({ store, capability, currentView,
      restartSelection: action => selections.get(action.recoveryId), initializeRestart: deps.initializeRestart });
    const control = createQaRecoveryControl({ store, capability, owner, currentView, actions });
    return { actions, control, selections };
  }
  const forIdentity = (identity: QaIdentity) => {
    const key = keyOf(identity); let existing = scopes.get(key);
    if (!existing) { existing = scope(identity); scopes.set(key, existing); }
    return existing;
  };
  const retain = (id: string, work: Promise<QaRecoveryControlResult>, sessionId: string, canonical = false) => {
    flights.set(id, work);
    void work.finally(() => { if (flights.get(id) === work) flights.delete(id); deps.changed(sessionId, canonical); }).catch(() => {});
    return work;
  };
  async function read(target: QaViewTarget) {
    const { viewGeneration: _view, ...identity } = target;
    const head = await observeQaOutcome(capability, identity), observed = readQaHeadObservation(head);
    return observed?.status === 'verified' && observed.record ? { ...observed, head } : undefined;
  }
  async function project(target: QaViewTarget): Promise<QaRecoveryStateMessage | undefined> {
    const observed = await read(target), record = observed?.record;
    if (!record) return undefined;
    const gate = store.qa?.read(target.sessionId);
    if (!sameQaGateIdentity(gate?.identity, record.identity)) return parseQaRecoveryState({ type: 'qa-recovery-state', target, expectedRevision: record.revision,
      recovery: { status: 'failed', actions: ['check-status','recover-new-chat'], message: 'This saved question does not own the current execution gate. Saved answers are retained. Check status or recover queued text in an independent chat.' } });
    const control = store.qaControls?.read(target.sessionId), nativeState = store.qaControls?.inspectSession(record.identity) ?? 'unknown';
    const savedState = store.qaRecovery?.inspectClosure(observed.head) ?? 'unknown';
    const processState = nativeState === 'live' || savedState === 'unknown' ? nativeState : savedState;
    const matchingControl = control && keyOf(control.action.target) === keyOf(target) ? control : undefined;
    const active = matchingControl && !['settled', 'failed'].includes(matchingControl.phase) ? matchingControl : undefined;
    const actions: QaRecoveryControl[] = ['check-status', 'recover-new-chat'];
    // A storage-only recovery cannot be interrupted by replacing its owner.
    // An existing Stop already retains its native work; status observes it.
    // Only restart initialization has the separate, durable interrupt protocol.
    const canInterrupt = active?.action.action === 'restart-session' && store.qaRecovery?.hasRestartReservation(active.token) && !store.qaRecovery.preparedBinding(active.token) && !store.qaRecovery.initializationCancelled(active.token);
    if (active ? canInterrupt : processState === 'live' || processState === 'unknown') actions.push('stop-and-recover');
    // Pending Cancel is data-only. Stalled canonical requests also support
    // cancellation, but require the native closure proof used by recovery.
    if (!active && !record.terminal && (record.phase === 'pending' ||
        ['preparing','blocked'].includes(record.phase) && ['departed','no-child'].includes(processState))) actions.push('cancel-request');
    const complete = record.delivery?.state === 'completed' || record.delivery?.state === 'skipped';
    if (!active && record.terminal && !complete && ['departed','no-child'].includes(processState)) {
      actions.push('retry-delivery', 'skip-delivery'); if (deps.initializeRestart) actions.push('restart-session');
    }
    const status = active?.phase === 'stopping' ? 'stopping' : active?.phase === 'saving' ? 'saving'
      : active ? active.phase === 'unknown' ? 'failed' : 'checking' : matchingControl?.phase === 'failed' ? 'failed' : 'available';
    const message = active ? active.phase === 'unknown' ? 'Recovery is unconfirmed. Saved decisions and queued messages are retained. Check status' + (canInterrupt ? ', stop initialization,' : '') + ' or recover in an independent chat.'
      : 'Recovery is ' + status + '. The composer and queued messages remain available.'
      : complete ? record.delivery?.state === 'skipped' ? 'Delivery was skipped. The original decision is retained.' : 'Delivery completed.'
      : record.phase === 'pending' ? 'Your answers are waiting. You can cancel this request or recover in an independent chat.'
      : processState === 'unknown' ? 'Agent closure is unconfirmed. No resend is authorized. Check status, stop owned work, or recover in an independent chat.'
      : processState === 'live' ? 'Agent work is still running. Stop does not authorize resending the decision.' : 'The saved decision is retained. Recovery requires an explicit action.';
    const queueAttempt = record.terminal ? store.qaOutcomes?.read(qaOutcomeKey(record.identity, record.terminal.resolutionId))?.attemptId : undefined;
    const savedAttempt = observed.events.filter(e => e.nextAttemptId !== undefined && e.resolutionId === record.terminal?.resolutionId).at(-1)?.nextAttemptId;
    const expectedAttemptId = record.delivery?.state === 'running' || record.delivery?.state === 'launch-intent' ? record.delivery.attemptId
      : record.delivery?.state === 'blocked' ? savedAttempt ?? queueAttempt : undefined;
    return parseQaRecoveryState({ type: 'qa-recovery-state', target, expectedRevision: record.revision,
      ...(expectedAttemptId !== undefined ? { expectedAttemptId } : {}),
      recovery: { status, actions, message, ...(active ? { recoveryId: active.token.recoveryId, controlEpoch: active.token.epoch } : {}) } });
  }
  return Object.freeze({
    bindHost(current: (identity: QaIdentity) => QaViewTarget | undefined): QaRecoveryHostPort {
      const observer = { current, disposed: false }; observers.add(observer);
      return Object.freeze({
        async request(input: unknown, selection?: QaProducerIntent) {
          const action = parseQaRecoverAction(input);
          if (!action || observer.disposed || action.target.repoKey !== store.qaTransfers?.repoKey) return refused();
          const current = observer.current(action.target);
          if (!current || !sameQaTarget(current, action.target)) return refused();
          // Fresh head/revision validation occurs again inside the broker. This
          // precheck protects host-provided configuration and observational paths.
          const observed = await read(action.target).catch(() => undefined), record = observed?.record;
          const latest = observer.current(action.target);
          if (!latest || !sameQaTarget(latest, action.target)) return refused();
          // Opening an independent selector has no canonical/provider effect.
          // A damaged head must not block the current source-view escape.
          if (!record || !observed) return action.action === 'recover-new-chat' ? { ...refused(), status: 'settled' as const } : refused();
          const attempt = record.terminal ? store.qaOutcomes?.read(qaOutcomeKey(record.identity, record.terminal.resolutionId))?.attemptId : undefined;
          const savedAttempt = observed.events.filter(e => e.nextAttemptId !== undefined && e.resolutionId === record.terminal?.resolutionId).at(-1)?.nextAttemptId;
          if (!parseQaRecoverAction(action, { target: latest, record, blockedAttemptId: savedAttempt ?? attempt })) return refused();
          if (action.action === 'recover-new-chat') return { ...refused(), status: 'settled' as const }; // Validates the selector only; T13's explicit selected-row port owns its separate effect.
          const supplied = readQaProducerIntent(selection), origin = store.qaRecovery?.originIntent(observed.head);
          // Configuration may change, but this recovery stays in its source repository.
          const selected = supplied && origin ? { ...supplied, cwd: origin.cwd } : supplied, actor = forIdentity(record.identity);
          if (selected && action.action === 'restart-session' && !actor.selections.has(action.recoveryId)) actor.selections.set(action.recoveryId, selected);
          store.presence(owner);
          return retain(action.recoveryId, actor.control.request(action), action.target.sessionId, ['retry-delivery','skip-delivery','restart-session','cancel-request'].includes(action.action));
        },
        async project(target: QaViewTarget) {
          if (observer.disposed || target.repoKey !== store.qaTransfers?.repoKey) return undefined;
          const current = observer.current(target); if (!current || !sameQaTarget(current, target)) return undefined;
          const message = await project(target), latest = observer.current(target);
          return latest && sameQaTarget(latest, target) ? message : undefined;
        },
        dispose() { observer.disposed = true; observers.delete(observer); },
      });
    },
    /** Accepted forwarded commands run under the native owner's broker. Restore
     * can reconcile a saved operation, never infer permission to relaunch it. */
    pump(): Promise<void> {
      if (pumping) return pumping;
      pumping = (async () => {
        for (const gate of store.snapshot(Date.now()).qaGates ?? []) {
          const control = store.qaControls?.read(gate.sessionId);
          if (!control || !store.qaControls?.owns(control.token) || ['settled','failed'].includes(control.phase)) continue;
          const actor = forIdentity(control.action.target);
          if (store.qaRecovery?.initializationCancelled(control.token)) {
            const key = 'stop/' + control.token.recoveryId + '/' + control.token.epoch;
            if (!flights.has(key)) void retain(key, actor.actions.stopRequested(control.token), control.token.sessionId);
            continue;
          }
          if (flights.has(control.token.recoveryId)) continue;
          const work = control.phase === 'claimed' || control.action.action === 'stop-and-recover' ? actor.control.resumeAccepted(control.token) : actor.actions.reconcile(control.token);
          // Retain actual work separately; a long initialization must not prevent
          // a later poll from handling its explicit Stop request.
          void retain(control.token.recoveryId, work, control.token.sessionId, ['retry-delivery','skip-delivery','restart-session','cancel-request'].includes(control.action.action));
        }
      })().finally(() => { pumping = undefined; });
      return pumping;
    },
    running() {
      if (flights.size > 0) return true;
      try {
        return (store.snapshot(Date.now()).qaGates ?? []).some(gate => {
          const control = store.qaControls?.read(gate.sessionId);
          // A failed producer can deliberately retain its ordinary lease and
          // attention barrier for explicit recovery. That is persisted state,
          // not accepted recovery work to poll forever after host disposal.
          // Actual accepted work is retained by flights or its unfinished control;
          // native outcome actors are tracked separately by the dispatcher.
          return !!control && store.qaControls?.owns(control.token) === true && !['settled','failed'].includes(control.phase);
        });
      } catch { return false; } // No store access is possible; never releases a persisted lease.
    },
  });
}

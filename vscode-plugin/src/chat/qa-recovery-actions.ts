/** Delivery-changing recovery. One durable command precedes canonical CAS;
 * reconciliation repeats only that storage operation, never a provider prompt. */
import type { QaMemoryContext, QaMutationResult } from '../../../src/shared/chat-qa.js';
import type { LeaseClaim, SessionQueueStore } from './chat-queue-store.js';
import type { QaSessionCapability } from './qa-session-routing.js';
import type { QaViewTarget } from './qa-widget-protocol.js';
import { sameQaTarget } from './qa-widget-protocol.js';
import type { QaRecoverAction } from './qa-recovery-protocol.js';
import type { QaControlToken } from './qa-queue-controls.js';
import { observeQaOutcome, readQaHeadObservation, qaOutcomeKey } from './qa-queue-outcomes.js';
import type { QaHeadObservation } from './qa-queue-outcomes.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
import { readQaProducerIntent } from './qa-origin-binding.js';
import { qaWithinPermissionCeiling } from './qa-restart-binding.js';
import { qaMetadataJson } from './qa-origin-binding.js';
import { QaRecoveryCapacity } from './qa-recovery-ledger.js';
import type { QaPreparedRecovery } from './qa-recovery-ledger.js';
import type { QaRestartPermit, QaFreshBinding } from './qa-restart-binding.js';
import type { QaRecoveryControlResult } from './qa-recovery-control.js';
const response = (status: QaRecoveryControlResult['status']): QaRecoveryControlResult => ({ status, escape: 'independent-chat', composer: 'preserve', resendAuthorized: false });
export function createQaRecoveryActions(deps: {
  readonly store: SessionQueueStore; readonly capability: QaSessionCapability; readonly currentView: () => QaViewTarget | undefined;
  /** Host captures the explicitly selected configuration for this restart, once. */
  readonly restartSelection?: ((action: QaRecoverAction) => QaProducerIntent | undefined) | undefined;
  /** Must register its nonce-bound child and return a verified actual native handle.
   * Called only once per durable reservation, after verified old closure. */
  readonly initializeRestart?: ((permit: QaRestartPermit) => Promise<QaFreshBinding>) | undefined;
}) {
  const controls = deps.store.qaControls, ledger = deps.store.qaRecovery, outcomes = deps.store.qaOutcomes;
  const publish = async (token: QaControlToken, op: QaPreparedRecovery): Promise<QaMutationResult> => {
    if (!controls || !ledger || !deps.capability.bind) return { ok: false, code: 'unsupported' };
    const action = controls.read(token.sessionId)?.action; if (!action) return { ok: false, code: 'not-owner' };
    const { viewGeneration: _view, ...identity } = action.target;
    // A native owner may finish an already accepted data-only Cancel after its
    // pane closes. Revalidate the durable command and operation at every CAS;
    // this does not supply a process proof or retire uncertain occupancy.
    const generation = () => {
      if (!controls.owns(token) || ledger.initializationCancelled(token)) return -1;
      const current = controls.read(token.sessionId);
      if (!current || qaMetadataJson(current.action) !== qaMetadataJson(action) || qaMetadataJson(ledger.read(token)) !== qaMetadataJson(op)) return -1;
      const view = deps.currentView();
      if (view && sameQaTarget(view, { ...identity, viewGeneration: view.viewGeneration })) return view.viewGeneration;
      return op.kind === 'cancel-pending' && action.action === 'cancel-request' &&
        qaMetadataJson(op.mutation.target.identity) === qaMetadataJson(identity) && op.mutation.target.expectedRevision === action.expectedRevision
        ? action.target.viewGeneration : -1;
    };
    const context: QaMemoryContext = { identity, qaVersion: 2,
      currentViewGeneration: generation,
      owns: proof => controls.owns(token) && !ledger.initializationCancelled(token) && op.kind === 'recover' && proof === op.commit.proof.ownershipToken,
      verifiesProducer: () => false,
      authorizeRecovery: (request, proof) => ledger.authorization(token, request, proof),
      recoveryHistory: target => ledger.history(target),
    };
    const binding = await deps.capability.bind(context);
    if (op.kind === 'recover') return binding.commitHost(op.commit);
    const viewGeneration = generation(); if (viewGeneration < 0) return { ok: false, code: 'stale' };
    return binding.mutate({ ...op.mutation, target: { ...op.mutation.target, viewGeneration } });
  };
  const finish = async (token: QaControlToken, head: QaHeadObservation): Promise<QaRecoveryControlResult> => {
    if (!controls || !ledger || !outcomes || !controls.owns(token) || ledger.initializationCancelled(token)) return response('refresh');
    const observed = readQaHeadObservation(head), record = observed?.record;
    if (!record?.terminal || observed?.status !== 'verified') return response('unknown');
    const key = qaOutcomeKey(record.identity, record.terminal.resolutionId), current = outcomes.read(key);
    const reconciled = outcomes.reconcile(head, current?.attemptId ?? null);
    if (reconciled.kind !== 'applied' || !ledger.closure(token, head)) return response('unknown');
    if (!controls.phase(token, 'settled', response('settled'))) return response('refresh');
    // A skipped head may clear only after the old scope closure and control settle.
    outcomes.reconcile(head, reconciled.outcome.attemptId ?? null);
    return response('settled');
  };
  const reconcile = async (token: QaControlToken): Promise<QaRecoveryControlResult> => {
    if (!controls || !ledger || !controls.owns(token) || ledger.initializationCancelled(token)) return response('refresh');
    const control = controls.read(token.sessionId);
    if (!control || ['settled', 'failed'].includes(control.phase)) return response('refresh');
    const action = control.action, { viewGeneration: _view, ...identity } = action.target;
    let head = await observeQaOutcome(deps.capability, identity), op = ledger.read(token);
    if (!op) {
      // Completed fresh initialization can resume preparation; an incomplete one
      // cannot start another native context merely because a caller timed out.
      if (action.action !== 'restart-session' || !ledger.preparedBinding(token)) { controls.phase(token, ledger.hasRestartReservation(token) ? 'unknown' : 'failed', response('unknown')); return response('unknown'); }
      op = ledger.prepare(token, head); if (!op) return response('unknown');
    }
    let saved: QaMutationResult | undefined;
    try { saved = await publish(token, op); } catch { /* inspect actual durable result */ }
    head = await observeQaOutcome(deps.capability, identity);
    const settled = await finish(token, head);
    if (settled.status === 'settled' || settled.status === 'refresh') return settled;
    const observed = readQaHeadObservation(head);
    if (saved && !saved.ok && observed?.status === 'verified' && observed.record && !observed.record.terminal && op.kind === 'cancel-pending') {
      controls.phase(token, 'failed', response('refresh')); return response('refresh');
    }
    controls.phase(token, 'unknown', response('unknown')); return response('unknown');
  };
  const stopRequested = async (token: QaControlToken, claimed?: (token: QaControlToken) => void): Promise<QaRecoveryControlResult> => {
    if (!controls || !ledger || !controls.owns(token)) return response('forward');
    if (!ledger.initializationCancelled(token)) return response('refresh');
    const next = ledger.interruptInitialization(token); if (!next) return response('unknown');
    claimed?.(next);
    const scope = controls.initialization(next); if (!scope) return response('unknown');
    scope.seal();
    const ticket = ledger.initializationTicket(next); if (ticket) scope.revokeUnissued(ticket);
    const stopped = await scope.stop(() => controls.owns(next));
    return { ...response(stopped.proof && ledger.retireInitialization(next, stopped.proof) ? 'settled' : 'unknown'), processState: stopped.state };
  };
  return Object.freeze({
    capture(action: QaRecoverAction): QaProducerIntent | undefined {
      return action.action === 'restart-session' ? ledger?.selection(action.target.sessionId, action.recoveryId) ?? readQaProducerIntent(deps.restartSelection?.(action)) : undefined;
    },
    reconcile,
    stopRequested,
    async interrupt(action: QaRecoverAction, token: QaControlToken, head: QaHeadObservation, requester: LeaseClaim, claimed: (token: QaControlToken) => void): Promise<QaRecoveryControlResult> {
      if (!ledger?.requestInitializationStop(token, action, head, requester)) return response('refresh');
      return stopRequested(token, claimed);
    },
    async perform(action: QaRecoverAction, token: QaControlToken, head: QaHeadObservation): Promise<QaRecoveryControlResult> {
      if (!controls || !ledger || !outcomes || !controls.owns(token) || ledger.initializationCancelled(token)) return response('refresh');
      try {
        const { viewGeneration: _view, ...identity } = action.target;
        head = await observeQaOutcome(deps.capability, identity);
        const observed = readQaHeadObservation(head);
        if (!controls.owns(token) || observed?.status !== 'verified' || observed.record?.revision !== action.expectedRevision) { controls.phase(token, 'failed', response('refresh')); return response('refresh'); }
        if (observed?.record?.terminal) {
          const key = qaOutcomeKey(observed.record.identity, observed.record.terminal.resolutionId), current = outcomes.read(key);
          if (outcomes.reconcile(head, current?.attemptId ?? null).kind !== 'applied') { controls.phase(token, 'failed', response('unknown')); return response('unknown'); }
        }
        const scope = controls.execution(token); scope?.seal(); const proof = scope?.status().proof;
        if (proof && !controls.phase(token, 'checking', undefined, proof)) return response('refresh');
        let fresh: QaFreshBinding | undefined;
        if (action.action === 'restart-session' && !ledger.preparedBinding(token)) {
          const intent = ledger.selection(action.target.sessionId, action.recoveryId);
          const original = observed?.record?.terminal ? outcomes.read(qaOutcomeKey(observed.record.identity, observed.record.terminal.resolutionId))?.binding : undefined;
          if (!intent || intent.resumeSessionId !== undefined || !original || !qaWithinPermissionCeiling(intent, original.intent) || !deps.initializeRestart) { controls.phase(token, 'failed', response('refresh')); return response('refresh'); }
          const permit = ledger.restart(token, head, intent, proof);
          if (!permit) { controls.phase(token, ledger.hasRestartReservation(token) ? 'unknown' : 'failed', response('unknown')); return response('unknown'); }
          fresh = await deps.initializeRestart(permit);
        }
        const op = ledger.prepare(token, head, proof, fresh);
        if (!op) { controls.phase(token, ledger.hasRestartReservation(token) ? 'unknown' : 'failed', response('unknown')); return response('unknown'); }
        if (!controls.phase(token, 'saving')) return response('refresh');
        return await reconcile(token);
      } catch (error) {
        if (ledger.initializationCancelled(token)) return response('refresh');
        if (error instanceof QaRecoveryCapacity) { controls.phase(token, 'failed', response('busy')); return response('busy'); }
        controls.phase(token, ledger.hasRestartReservation(token) || ledger.read(token) ? 'unknown' : 'failed', response('unknown')); return response('unknown');
      }
    },
  });
}

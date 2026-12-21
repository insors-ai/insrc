/** One broker-owned native outcome operation per logical key. Observers can
 * reconcile it repeatedly; only its initial launch invokes the provider runner. */
import type { QaDelivery, QaMemoryContext, QaRecord } from '../../../src/shared/chat-qa.js';
import type { LeaseClaim, SessionQueueStore, TurnOutcome } from './chat-queue-store.js';
import type { QueuedCliIdentity, QueuedTurnRunner } from './chat-queue-worker.js';
import type { TurnEvent } from './stream-events.js';
import type { QaDispatchReservation, QaDispatchToken } from './qa-dispatch-ledger.js';
import type { QaProducerToken } from './qa-queue-gates.js';
import type { QaProducerHooks, QaProducerCoordinator } from './qa-producer-coordinator.js';
import { createQaProducerCoordinator } from './qa-producer-coordinator.js';
import type { QaSessionCapability } from './qa-session-routing.js';
import { observeQaOutcome, readQaHeadObservation, qaOutcomeKey } from './qa-queue-outcomes.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
import { qaMetadataJson } from './qa-origin-binding.js';
import { qaNativeChildReceipt, stopQaNativeChild } from './qa-native-child.js';
import type { QaNativeChild } from './qa-native-child.js';
import type { QaExecutionScope } from './qa-execution-scope.js';
import { readQaProcessProof } from './qa-execution-scope.js';
import type { QaRuntimeInvocation } from './qa-runtime-preparation.js';
export interface QaDispatcher {
  pump(): Promise<void>;
  liveSessionIds(): ReadonlySet<string>;
  running(): boolean;
  dispose(): void;
}
export function createQaDispatcher(deps: {
  readonly store: SessionQueueStore; readonly capability: QaSessionCapability;
  readonly owner: LeaseClaim; readonly runner: QueuedTurnRunner;
  readonly changed: () => void;
  /** New chained groups are authoring; delivery of an existing decision remains independent. */
  readonly authoringReady?: ((token: QaProducerToken, intent: QaProducerIntent) => Promise<boolean>) | undefined;
  /** Outcome execution also needs its own fresh runtime preparation. This does
   * not gate saved projection or change an immutable answer/permission decision. */
  readonly runtimeReady?: ((token: QaDispatchToken, intent: QaProducerIntent) => Promise<boolean>) | undefined;
  readonly runtimeCanSpawn?: ((token: QaDispatchToken, intent: QaProducerIntent, turnId?: string) => boolean) | undefined;
  readonly runtimeEnsure?: ((token: QaDispatchToken, intent: QaProducerIntent) => Promise<boolean>) | undefined;
  readonly runtimeInvocation?: ((token: QaDispatchToken, intent: QaProducerIntent, turnId: string) => QaRuntimeInvocation | undefined) | undefined;
}): QaDispatcher {
  const { store, capability, runner } = deps, ledger = store.qaDispatch!, outcomes = store.qaOutcomes!;
  interface Actor {
    readonly reservation: QaDispatchReservation; readonly scope: QaExecutionScope;
    readonly children: Map<string, QaNativeChild>; readonly tickets: Map<string, string>;
    running?: Promise<TurnOutcome>; outcome?: TurnOutcome; fatal?: boolean; done?: boolean;
    next?: QaProducerToken; producer?: QaProducerCoordinator;
  }
  const actors = new Map<string, Actor>();
  let disposed = false, pumping: Promise<void> | undefined;
  const notify = (sessionId: string) => { try { runner.qaCanonicalChanged?.(sessionId); } catch { /* storage/renderer observers retain their own retry */ } };
  const finished = (sessionId: string, turnId: string) => { try { runner.qaProducerFinished?.(sessionId, turnId); } catch { /* observer failure never reverses durable settlement */ } };
  const current = async (actor: Actor) => observeQaOutcome(capability, actor.reservation.item.identity);
  const publish = async (actor: Actor, next: QaDelivery): Promise<QaRecord | undefined> => {
    const { token, item } = actor.reservation;
    if (!ledger.owns(token) || !capability.bind) return undefined;
    const head = await current(actor), observed = readQaHeadObservation(head), record = observed?.record;
    if (observed?.status !== 'verified' || !record?.terminal || record.terminal.resolutionId !== item.resolutionId || qaMetadataJson(record.terminal.response) !== qaMetadataJson(item.response)) return undefined;
    if (qaMetadataJson(record.delivery) === qaMetadataJson(next)) return outcomes.reconcile(head, token.attemptId).kind === 'applied' ? record : undefined;
    const context: QaMemoryContext = { identity: item.identity, qaVersion: 2, currentViewGeneration: () => -1,
      owns: candidate => candidate === token.epoch && ledger.owns(token), verifiesProducer: () => false };
    try {
      const binding = await capability.bind(context);
      await binding.commitHost({ kind: 'delivery-transition', identity: item.identity, expectedRevision: record.revision, resolutionId: item.resolutionId, next, ownershipToken: token.epoch });
    } catch { /* possible publication is determined by physical inspection */ }
    const actual = readQaHeadObservation(await current(actor));
    if (actual?.status !== 'verified' || !actual.record?.delivery || qaMetadataJson(actual.record.delivery) !== qaMetadataJson(next)) return undefined;
    const reconciled = outcomes.reconcile(await current(actor), token.attemptId); return reconciled.kind === 'applied' ? actual.record : undefined;
  };
  const hooks = (actor: Actor): QaProducerHooks => {
    const { token, binding } = actor.reservation;
    const intent = Object.freeze({ ...binding.intent, resumeSessionId: binding.nativeSessionId, runConfig: Object.freeze({ ...binding.intent.runConfig }) });
    return Object.freeze({ originTurnId: token.turnId, intent,
      ...(deps.runtimeEnsure ? { prepareSpawn: async () => !disposed && !actor.fatal && ledger.canSpawn(token) && await deps.runtimeEnsure!(token, intent) } : {}),
      ...(deps.runtimeInvocation ? { runtimeInvocation: (turnId: string) => deps.runtimeInvocation!(token, intent, turnId) } : {}),
      shouldSpawn(turnId?: string) {
        if (disposed || actor.fatal || actor.outcome || !ledger.canSpawn(token) || deps.runtimeCanSpawn?.(token, intent, turnId) === false) return false;
        if (turnId === undefined) return !actor.scope.snapshot().sealed;
        let ticket = actor.tickets.get(turnId); if (!ticket) { ticket = actor.scope.reserveLaunch(turnId); if (!ticket) return false; actor.tickets.set(turnId, ticket); }
        return actor.scope.shouldSpawn(ticket);
      },
      spawn(cli: QueuedCliIdentity) {
        const child = cli.qaChild, receipt = child ? qaNativeChildReceipt(child) : undefined, turnId = receipt?.cursor?.turnId, ticket = turnId ? actor.tickets.get(turnId) : undefined;
        try {
          if (!child || !turnId || !ticket) throw Error('Native dispatch source is missing');
          if (actor.children.get(turnId) !== child) { actor.scope.attach(ticket, child); actor.children.set(turnId, child); }
          if (!ledger.attach(token, child)) { actor.fatal = true; void stopQaNativeChild(child, () => true); }
          void cli.exited?.then(deps.changed, deps.changed);
        } catch {
          actor.fatal = true; if (child) void stopQaNativeChild(child, () => true);
        }
        deps.changed();
      },
      event(event: TurnEvent) {
        const child = actor.children.get(event.turnId);
        try {
          if (event.kind === 'qa-request-candidate') { if (!child) actor.fatal = true; else ledger.candidate(token, event, child); }
          else if (event.kind === 'qa-diagnostic') { if (!child) actor.fatal = true; else ledger.attention(token, 'qa-diagnostic', child); }
          else if (event.kind === 'done') { if (!child || !ledger.terminal(token, event, child)) actor.fatal = true; }
          else if (event.kind === 'error' && event.observationFailure !== true) actor.fatal = true;
        } catch { actor.fatal = true; }
        deps.changed();
      },
    });
  };
  const begin = async (reservation: QaDispatchReservation): Promise<void> => {
    const { token, item } = reservation;
    const scope = store.qaControls!.openExecution({ sessionId: token.sessionId, continuationKey: token.key, epoch: token.epoch }); if (!scope) return;
    const actor: Actor = { reservation, scope, children: new Map(), tickets: new Map() }; actors.set(item.key, actor);
    if (reservation.record.delivery?.state === 'ready' && !await publish(actor, { state: 'launch-intent', resolutionId: item.resolutionId, attemptId: token.attemptId })) { actor.fatal = true; return; }
    const head = await current(actor);
    // Fresh canonical intent is independently reconciled before granting native launch.
    if (outcomes.reconcile(head, token.attemptId).kind !== 'applied' || !ledger.launch(token, head) || !runner.runQa) { actor.fatal = true; return; }
    const producer = hooks(actor);
    if (deps.runtimeReady && !await deps.runtimeReady(token, producer.intent)) { actor.fatal = true; deps.changed(); return; }
    // Awaiting a probe never grants custody over a changed canonical decision.
    if (disposed || !ledger.canSpawn(token) || outcomes.reconcile(await current(actor), token.attemptId).kind !== 'applied') { actor.fatal = true; return; }
    actor.running = Promise.resolve().then(() => runner.runQa!(reservation, producer)).catch(error => ({ kind: 'failed' as const, error: error instanceof Error ? error.message : String(error), acted: true }));
    void actor.running.then(outcome => { actor.outcome = outcome; deps.changed(); });
    notify(token.sessionId);
  };
  const reconcile = async (actor: Actor): Promise<void> => {
    const { token, item, binding } = actor.reservation;
    if (actor.next) {
      if (!ledger.retained(token) && actor.scope.status().proof) { actor.done = true; finished(token.sessionId, token.turnId); return; }
      if (actor.producer && await actor.producer.settle({ kind: 'done' }) === 'pending') {
        const candidate = ledger.evidence(token).candidate;
        if (candidate && ledger.retireTransferred(token, await observeQaOutcome(capability, candidate.identity))) {
          actor.done = true; finished(token.sessionId, token.turnId); notify(token.sessionId);
        }
      }
      return;
    }
    if (!ledger.owns(token)) {
      if (!ledger.retained(token) && actor.scope.status().proof) { actor.done = true; finished(token.sessionId, token.turnId); }
      return; // native receipts remain retained for the new control owner
    }
    const physical = await current(actor);
    const before = readQaHeadObservation(physical);
    if (before?.record?.delivery?.state !== 'ready') {
      const synced = outcomes.reconcile(physical, token.attemptId); if (synced.kind !== 'applied') return;
    }
    let observed = readQaHeadObservation(physical);
    if (observed?.status !== 'verified' || !observed.record?.delivery) return;
    let record = observed.record;
    const first = actor.children.get(token.turnId), receipt = first ? qaNativeChildReceipt(first) : undefined;
    if (record.delivery?.state === 'launch-intent' && receipt) {
      const running = await publish(actor, { state: 'running', resolutionId: item.resolutionId, attemptId: token.attemptId, continuationTurnId: token.turnId, pid: receipt.pid, startedAt: receipt.startedAt });
      if (!running) return; record = running;
    }
    if (!actor.outcome && !actor.fatal) return;
    actor.scope.seal(); const proof = actor.scope.status().proof; if (!proof || !ledger.closure(token, proof)) return;
    const fact = readQaProcessProof(proof)!;
    const evidence = ledger.evidence(token), terminals = evidence.terminals;
    const allObserved = fact.state.children.every(child => terminals.some(terminal => qaMetadataJson(terminal.source) === qaMetadataJson(child)));
    const lastSource = fact.state.children.at(-1);
    const last = terminals.find(terminal => qaMetadataJson(terminal.source) === qaMetadataJson(lastSource));
    if (actor.outcome?.kind === 'detached-ended' && !actor.fatal && !allObserved) return; // paired native observer can still catch up
    const newQuestionIssue = evidence.issue && ['invalid-candidate','conflicting-candidate','qa-diagnostic'].includes(evidence.issue);
    const success = !actor.fatal && (actor.outcome?.kind === 'done' || actor.outcome?.kind === 'detached-ended') && allObserved && !!last?.event.ok && last.event.sessionId === binding.nativeSessionId &&
      terminals.every(terminal => !terminal.event.replayUnsafe) && (!evidence.issue || newQuestionIssue);
    if (!success) {
      const blocked = await publish(actor, { state: 'blocked', resolutionId: item.resolutionId, reason: 'delivery-unknown', message: 'Delivery needs attention. Inspect or recover this attempt; it has not been resent.' });
      if (blocked && ledger.retire(token, await current(actor))) { actor.done = true; finished(token.sessionId, token.turnId); notify(token.sessionId); }
      return;
    }
    if (record.delivery?.state !== 'completed' && !await publish(actor, { state: 'completed', resolutionId: item.resolutionId, continuationTurnId: token.turnId })) return;
    const completed = await current(actor);
    if (evidence.candidate || evidence.source) {
      const next = ledger.reserveNext(token, completed); if (!next) return; actor.next = next;
      const nextIntent = { ...binding.intent, resumeSessionId: binding.nativeSessionId };
      if (deps.authoringReady && !await deps.authoringReady(next, nextIntent)) {
        store.qaProducer?.attention(next, 'authoring-unavailable');
        notify(token.sessionId); deps.changed(); return;
      }
      const candidate = evidence.candidate, source = candidate?.source ?? evidence.source;
      const child = source?.cursor ? actor.children.get(source.cursor.turnId) : undefined, terminal = terminals.find(entry => qaMetadataJson(entry.source) === qaMetadataJson(source));
      if (!evidence.issue && candidate && child && terminal) actor.producer = createQaProducerCoordinator({ store, token: next, intent: { ...binding.intent, resumeSessionId: binding.nativeSessionId }, capability, originTurnId: candidate.identity.originTurnId,
        scope: actor.scope, observed: { child, terminal: terminal.event, candidate: { kind: 'qa-request-candidate', turnId: candidate.identity.originTurnId, requestId: candidate.request.id, request: candidate.request, canonical: qaMetadataJson(candidate.request) } } });
      notify(token.sessionId); deps.changed(); return;
    }
    if (ledger.retire(token, completed)) {
      outcomes.reconcile(completed, token.attemptId); actor.done = true; finished(token.sessionId, token.turnId); notify(token.sessionId);
    }
  };
  const work = async (): Promise<void> => {
    for (const [key, actor] of actors) { await reconcile(actor); if (actor.done) actors.delete(key); }
    if (disposed) return;
    for (const identity of ledger.eligible()) {
      const head = await observeQaOutcome(capability, identity), record = readQaHeadObservation(head)?.record;
      if (disposed) return; // Disposal may race the asynchronous head inspection.
      if (!record?.terminal) continue;
      const key = qaOutcomeKey(identity, record.terminal.resolutionId); if (actors.has(key)) continue;
      const prior = outcomes.read(key);
      if (outcomes.reconcile(head, prior?.attemptId ?? null).kind !== 'applied') continue;
      if (ledger.repairCompleted(head, deps.owner)) { outcomes.reconcile(head, prior?.attemptId ?? null); notify(identity.sessionId); continue; }
      const reservation = ledger.claim(head, deps.owner); if (reservation) await begin(reservation);
    }
  };
  return Object.freeze({
    pump() { if (!pumping) { pumping = work(); void pumping.finally(() => { pumping = undefined; }).catch(() => {}); } return pumping; },
    running: () => actors.size > 0,
    liveSessionIds: () => new Set([...actors.values()].map(actor => actor.reservation.token.sessionId)),
    dispose() { disposed = true; }, // retained native work and receipts are never cancelled by an observer deadline
  });
}

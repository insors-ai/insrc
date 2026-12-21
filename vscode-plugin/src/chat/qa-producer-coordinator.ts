/** Host-owned producer lifetime. Native work is retained across view/observer
 * deadlines; publishing a candidate never grants a renderer write capability. */
import type { QaMemoryContext, QaProducerProof } from '../../../src/shared/chat-qa.js';
import type { SessionQueueStore, TurnOutcome } from './chat-queue-store.js';
import type { QaProducerToken } from './qa-queue-gates.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
import { qaMetadataHash, qaMetadataJson } from './qa-origin-binding.js';
import { qaNativeChildReceipt } from './qa-native-child.js';
import type { QaNativeChild } from './qa-native-child.js';
import { readQaProcessProof } from './qa-execution-scope.js';
import type { QaExecutionScope } from './qa-execution-scope.js';
import type { QaSessionCapability } from './qa-session-routing.js';
import { inspectNativeQaCapability } from './qa-session-routing.js';
import type { TurnEvent } from './stream-events.js';
import type { QueuedCliIdentity } from './chat-queue-worker.js';
import type { QaRuntimeInvocation } from './qa-runtime-preparation.js';
export interface QaProducerHooks {
  readonly intent: QaProducerIntent;
  readonly originTurnId: string;
  shouldSpawn(turnId?: string): boolean;
  prepareSpawn?(turnId?: string): Promise<boolean>;
  runtimeInvocation?(turnId: string): QaRuntimeInvocation | undefined;
  spawn(identity: QueuedCliIdentity): void;
  event(event: TurnEvent): void;
}
export interface QaProducerCoordinator {
  readonly hooks: QaProducerHooks;
  settle(outcome: TurnOutcome): Promise<'waiting' | 'pending' | 'cleared' | 'attention'>;
}
export function createQaProducerCoordinator(input: {
  readonly store: SessionQueueStore; readonly token: QaProducerToken; readonly intent: QaProducerIntent;
  readonly capability: QaSessionCapability; readonly originTurnId: string; readonly canSpawn?: ((turnId?: string) => boolean) | undefined; readonly scope?: QaExecutionScope | undefined;
  readonly prepareSpawn?: ((turnId?: string) => Promise<boolean>) | undefined;
  readonly runtimeInvocation?: ((turnId: string) => QaRuntimeInvocation | undefined) | undefined;
  readonly observed?: { child: QaNativeChild; candidate: Extract<TurnEvent,{kind:'qa-request-candidate'}>; terminal: Extract<TurnEvent,{kind:'done'}> } | undefined; readonly changed?: (() => void) | undefined;
}): QaProducerCoordinator {
  const { store, token, originTurnId, capability } = input, producer = store.qaProducer, gates = store.qa;
  if (!producer || !gates || !store.qaControls || !store.qaRecovery || ('seq' in token ? !gates.captureOrigin(token, input.intent) : !producer.current(token) || gates.read(token.sessionId)?.providerBindingHash !== qaMetadataHash(input.intent))) throw Error('Producer reservation has no captured native origin');
  const scope: QaExecutionScope | undefined = input.scope ?? store.qaControls.openExecution(token); if (!scope) throw Error('Producer has no native execution scope');
  const intent = Object.freeze({ ...input.intent, runConfig: Object.freeze({ ...input.intent.runConfig }) }), bindingHash = qaMetadataHash(intent);
  const tickets = new Map<string, string>(), children = new Map<string, QaNativeChild>();
  let flight: Promise<'waiting' | 'pending' | 'cleared' | 'attention'> | undefined;
  const hooks: QaProducerHooks = Object.freeze({ intent, originTurnId,
    ...(input.prepareSpawn ? { prepareSpawn: input.prepareSpawn } : {}),
    ...(input.runtimeInvocation ? { runtimeInvocation: input.runtimeInvocation } : {}),
    shouldSpawn(turnId?: string) {
      if (!producer.current(token) || input.canSpawn?.(turnId) === false) return false;
      if (turnId === undefined) return !scope.snapshot().sealed;
      let ticket = tickets.get(turnId); if (!ticket) { ticket = scope.reserveLaunch(turnId); if (!ticket) return false; tickets.set(turnId, ticket); }
      return scope.shouldSpawn(ticket);
    },
    spawn(identity: QueuedCliIdentity) {
      const child = identity.qaChild, receipt = child ? qaNativeChildReceipt(child) : undefined, turnId = receipt?.cursor?.turnId, ticket = turnId ? tickets.get(turnId) : undefined;
      if (!child || !turnId || !ticket) { producer.attention(token, 'missing-native-source'); return; }
      // Scope retains late native observations and stops them after a fence.
      scope.attach(ticket, child); children.set(turnId, child);
    },
    event(event: TurnEvent) {
      if (!producer.current(token)) return;
      if (event.turnId !== originTurnId) {
        if (event.kind === 'qa-request-candidate' || event.kind === 'qa-diagnostic') producer.attention(token, 'wrong-source-turn');
        return;
      }
      const child = children.get(event.turnId);
      if (event.kind === 'qa-request-candidate') {
        if (!child) producer.attention(token, 'missing-native-source'); else producer.stage(token, event, child);
      } else if (event.kind === 'qa-diagnostic') producer.attention(token, 'invalid-candidate');
      else if (event.kind === 'done') {
        if (!child) producer.attention(token, 'missing-native-source'); else producer.terminal(token, event, child);
      } else if (event.kind === 'error' && event.observationFailure !== true) producer.attention(token, 'unverified-terminal');
      input.changed?.();
    },
  });
  if (input.observed) {
    const receipt = qaNativeChildReceipt(input.observed.child);
    if (!receipt || !scope.snapshot().children.some(child => qaMetadataJson(child) === qaMetadataJson(receipt))) throw Error('Transferred producer has no actual owned native source');
    children.set(originTurnId, input.observed.child);
    producer.stage(token, input.observed.candidate, input.observed.child);
    producer.terminal(token, input.observed.terminal, input.observed.child);
  }
  const reconcile = async (outcome: TurnOutcome): Promise<'waiting' | 'pending' | 'cleared' | 'attention'> => {
    scope.seal(); const processProof = scope.status().proof; if (!processProof) return 'waiting';
    // Retain closure even for malformed/failed producer work, enabling safe discard.
    if (!store.qaRecovery!.producerProof(token, processProof)) return 'attention';
    if (!producer.current(token)) return 'attention';
    if (outcome.kind !== 'done' && outcome.kind !== 'detached-ended') producer.attention(token, 'producer-failed');
    const state = producer.read(token);
    if (!state || state.issue) return 'attention';
    if (!state.terminal || !state.source?.cursor) return outcome.kind === 'detached-ended' ? 'waiting' : 'attention';
    const terminal = state.terminal, cursor = state.source.cursor, closed = readQaProcessProof(processProof);
    if (!closed?.state.children.some(r => qaMetadataJson(r) === qaMetadataJson(state.source)) || intent.resumeSessionId !== undefined && intent.resumeSessionId !== terminal.sessionId) return 'attention';
    if (terminal.turnId !== originTurnId || !terminal.ok || terminal.replayUnsafe || !terminal.sessionId || cursor.sessionId !== token.sessionId || cursor.turnId !== originTurnId) return 'attention';
    const proof: QaProducerProof = { originTurnId, nativeSessionId: terminal.sessionId, terminalObserved: true, processExitVerified: true };
    if (!state.candidate) {
      if (!('seq' in token)) return 'attention';
      return gates.settleProducer(token, bindingHash, { kind: 'no-request', proof, terminal }) ? 'cleared' : 'attention';
    }
    const { identity, request, source } = state.candidate;
    if (qaMetadataJson(source) !== qaMetadataJson(state.source)) { producer.attention(token, 'source-conflict'); return 'attention'; }
    const context: QaMemoryContext = { identity, qaVersion: 2, currentViewGeneration: () => -1,
      owns: () => false, verifiesProducer: supplied => producer.current(token) && qaMetadataJson(supplied) === qaMetadataJson(proof),
    };
    if (!capability.bind) return 'attention';
    try {
      const binding = await capability.bind(context);
      const admitted = await binding.commitHost({ kind: 'admit', identity, request, proof });
      if (!admitted.ok || !producer.admitted(token, identity)) return 'attention';
      if (admitted.record.phase === 'preparing') {
        const activated = await binding.commitHost({ kind: 'activate', identity, expectedRevision: admitted.record.revision, proof });
        if (!activated.ok) return 'attention';
      }
    } catch { /* Possible publication: physical canonical state decides below. */ }
    const head = await inspectNativeQaCapability(capability, { repoKey: identity.repoKey, sessionId: token.sessionId });
    const record = head?.records.find(r => qaMetadataJson(r.identity) === qaMetadataJson(identity));
    if (head?.kind !== 'supported' || !head.capability.safeToMutate || !record || qaMetadataJson(record.request) !== qaMetadataJson(request) || !producer.admitted(token, identity)) return 'attention';
    if (record.phase === 'preparing') return 'attention';
    // The producer gate has never opened while files were being published. Pending
    // handoff precedes release; an already resolved record still retains that barrier.
    if (!gates.settleProducer(token, bindingHash, { kind: 'pending', identity, proof, terminal, cursor })) return 'attention';
    return 'pending';
  };
  return Object.freeze({ hooks, settle(outcome: TurnOutcome) {
    if (!flight) { flight = reconcile(outcome); void flight.finally(() => { flight = undefined; }).catch(() => {}); }
    return flight;
  } });
}

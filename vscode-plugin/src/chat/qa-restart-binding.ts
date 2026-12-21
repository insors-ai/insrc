/** Fresh context initialization is host-owned, nonce-bound and completed before
 * the canonical restart event. Native session ids come from actual terminal
 * evidence; none is preallocated, including for Codex. */
import { randomUUID } from 'node:crypto';
import type { TurnEvent } from './stream-events.js';
import type { QaProducerIntent, QaOriginBinding } from './qa-origin-binding.js';
import { readQaProducerIntent, readQaOriginBinding } from './qa-origin-binding.js';
import { readQaProcessProof } from './qa-execution-scope.js';
import { qaNativeChildReceipt, qaNativeChildStatus, stopQaNativeChild } from './qa-native-child.js';
import type { QaNativeChild, QaChildReceipt } from './qa-native-child.js';
export interface QaRestartPermit { readonly kind: 'qa-restart-permit'; readonly sessionId: string; readonly turnId: string; readonly intent: QaProducerIntent; shouldSpawn(): boolean }
export interface QaFreshBinding { readonly kind: 'qa-fresh-binding' }
interface Permit {
  intent: QaProducerIntent; sessionId: string; turnId: string; epoch(): string; oldIds: readonly string[];
  owns(): boolean; register(receipt: QaChildReceipt, child: QaNativeChild): void; complete(binding: QaOriginBinding): void; child?: QaNativeChild;
}
const permits = new WeakMap<QaRestartPermit, Permit>(), bindings = new WeakMap<QaFreshBinding, QaOriginBinding>();
/** Inspect before launching: a structural permit cannot even start a CLI. */
export function readQaRestartPermit(token: QaRestartPermit) {
  const p = permits.get(token);
  return p && p.owns() ? { intent: structuredClone(p.intent), sessionId: p.sessionId, turnId: p.turnId, epoch: p.epoch(), current: p.owns } : undefined;
}
const rank = { manual: 0, 'edit-auto': 1, auto: 2 } as const;
export function qaWithinPermissionCeiling(intent: QaProducerIntent, original: QaProducerIntent): boolean {
  return rank[intent.permissionMode] <= rank[original.permissionMode];
}
export function createQaRestartPermit(input: {
  intent: QaProducerIntent; original: QaOriginBinding; oldIds: readonly string[]; closure: NonNullable<ReturnType<typeof readQaProcessProof>>; epoch(): string;
  owns(): boolean; shouldSpawn(): boolean; reserve(permit: QaRestartPermit): void; register(receipt: QaChildReceipt, child: QaNativeChild): void; complete(binding: QaOriginBinding): void;
}): QaRestartPermit {
  const intent = readQaProducerIntent(input.intent), fact = structuredClone(input.closure);
  if (!intent || intent.resumeSessionId !== undefined || !qaWithinPermissionCeiling(intent, input.original.intent) || !fact ||
      !fact.state.sealed || fact.state.pending.length !== 0 || !['exit-proven', 'no-child-proven'].includes(fact.disposition) || fact.state.sessionId !== input.original.cursor.sessionId || !input.owns()) throw Error('Fresh context requires explicit bounded configuration and verified old closure');
  Object.freeze(intent.runConfig); Object.freeze(intent);
  const permit = Object.freeze({ kind: 'qa-restart-permit' as const, sessionId: fact.state.sessionId, turnId: 'qa-context-' + randomUUID(), intent, shouldSpawn: input.shouldSpawn });
  input.reserve(permit); // durable reservation BEFORE the callback can launch anything
  permits.set(permit, { ...input, oldIds: [...input.oldIds], intent, sessionId: permit.sessionId, turnId: permit.turnId }); return permit;
}
export function registerQaRestartChild(permit: QaRestartPermit, child: QaNativeChild): void {
  const p = permits.get(permit), receipt = qaNativeChildReceipt(child);
  if (!p || p.child && p.child !== child || !receipt?.group || receipt.cursor?.sessionId !== p.sessionId || receipt.cursor.turnId !== p.turnId)
    throw Error('Fresh initialization child does not belong to this recovery reservation');
  p.child = child; try { p.register(receipt, child); } catch (error) { void stopQaNativeChild(child, () => true); throw error; }
}
export function completeQaRestartBinding(permit: QaRestartPermit, child: QaNativeChild,
  terminal: Extract<TurnEvent, { kind: 'done' }>): QaFreshBinding {
  const p = permits.get(permit), receipt = qaNativeChildReceipt(child);
  if (!p || !p.owns() || p.child !== child || qaNativeChildStatus(child) !== 'departed' || !receipt?.cursor ||
      terminal.kind !== 'done' || terminal.ok !== true || terminal.replayUnsafe === true || terminal.turnId !== p.turnId ||
      !terminal.sessionId || p.oldIds.includes(terminal.sessionId)) throw Error('Fresh native initialization has no verified new terminal binding');
  const binding = readQaOriginBinding({ intent: p.intent, nativeSessionId: terminal.sessionId, producerEpoch: p.epoch(), cursor: receipt.cursor });
  if (!binding) throw Error('Fresh binding is invalid');
  p.complete(binding); // durable binding BEFORE any referenced canonical event
  const token = Object.freeze({ kind: 'qa-fresh-binding' as const }); bindings.set(token, binding); return token;
}
export function readQaFreshBinding(token: QaFreshBinding): QaOriginBinding | undefined {
  const binding = bindings.get(token); return binding ? structuredClone(binding) : undefined;
}

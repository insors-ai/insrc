import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QaHostStore } from '../chat-qa.js';
import type { QaDelivery, QaIdentity, QaMutationResult, QaOutcome, QaRecord, QaRecoveryAction, QaRecoveryAuthorization, QaRecoveryCommit, QaRequestV1 } from '../chat-qa.js';
import { prepareQaRecovery } from '../chat-qa-recovery.js';

const request: QaRequestV1 = { version: 1, id: 'questions', title: 'Choice', questions: [
  { id: 'q', title: 'Proceed', prompt: '?', required: true, type: 'boolean', feedback: 'none' },
] };
function saved(result: QaMutationResult): QaRecord { assert.equal(result.ok, true); if (!result.ok) throw Error(result.code); return result.record; }
function refused(result: QaMutationResult, code?: string): void { assert.equal(result.ok, false); if (!result.ok && code) assert.equal(result.code, code); }
function fixture() {
  let identity: QaIdentity = { repoKey: 'repo', sessionId: 'session', originTurnId: 'origin', requestId: request.id, requestHash: 'a'.repeat(64) };
  let owned = true, allowed = true;
  const authorizations = new Map<string, QaRecoveryAuthorization>();
  let alter: ((a: QaRecoveryAuthorization) => unknown) | undefined;
  const context = { get identity() { return identity; }, currentViewGeneration: () => 1,
    owns: (token: string) => owned && token === 'owner', verifiesProducer: () => true,
    authorizeRecovery: (r: QaRecoveryCommit['request']) => {
      const a = authorizations.get(r.recoveryId);
      return allowed && a ? (alter ? alter(a) : structuredClone(a)) as QaRecoveryAuthorization : undefined;
    } };
  const store = QaHostStore.memory(context);
  const proof = { originTurnId: identity.originTurnId, nativeSessionId: 'native', terminalObserved: true, processExitVerified: true };
  const admit = () => store.commitHost({ kind: 'admit', identity, request, proof: { ...proof, originTurnId: identity.originTurnId } });
  const activate = () => store.commitHost({ kind: 'activate', identity, expectedRevision: 0, proof: { ...proof, originTurnId: identity.originTurnId } });
  const resolve = (outcome: QaOutcome = { kind: 'submitted', answers: [{ questionId: 'q', value: { type: 'boolean', value: false } }], omittedQuestionIds: [] }) =>
    store.mutate({ kind: 'resolve', target: { identity, expectedRevision: 1, viewGeneration: 1 }, resolutionId: 'decision', outcome });
  const transition = async (next: QaDelivery) => {
    const record = await store.read(identity); assert.ok(record?.terminal);
    return store.commitHost({ kind: 'delivery-transition', identity, expectedRevision: record.revision,
      resolutionId: record.terminal.resolutionId, next, ownershipToken: 'owner' });
  };
  const command = async (action: QaRecoveryAction, recoveryId: string, priorAttemptId?: string): Promise<QaRecoveryCommit> => {
    const record = await store.read(identity); assert.ok(record);
    const r: QaRecoveryCommit = { kind: 'recover', request: { identity: structuredClone(identity), expectedRevision: record.revision, recoveryId, action,
      ...(action === 'cancel-request' ? {} : { resolutionId: record.terminal!.resolutionId }),
      ...(priorAttemptId === undefined ? {} : { expectedAttemptId: priorAttemptId }) },
    proof: { authorizationId: 'authorization-' + recoveryId, ownershipToken: 'owner', processProofRef: 'process-' + recoveryId } };
    authorizations.set(recoveryId, { request: structuredClone(r.request), proof: structuredClone(r.proof),
      at: '2026-12-11T12:00:00.000Z', priorProcess: 'exit-proven', ...(priorAttemptId === undefined ? {} : { priorAttemptId }),
      ...(action === 'retry-delivery' || action === 'restart-session' ? { nextAttemptId: 'attempt-' + recoveryId, bindingHash: 'b'.repeat(64) } : {}),
      ...(action === 'cancel-request' ? { cancellationResolutionId: 'cancel-' + recoveryId } : {}) });
    return r;
  };
  return { store, context, authorizations, admit, activate, resolve, transition, command,
    get identity() { return identity; }, set identity(v: QaIdentity) { identity = v; },
    set owned(v: boolean) { owned = v; }, set allowed(v: boolean) { allowed = v; }, set alter(v: typeof alter) { alter = v; } };
}

test('normal Q&A transitions preserve v1 semantics alongside authorized recovery', async () => {
  for (const kind of ['submitted', 'rejected', 'cancelled'] as const) {
    const f = fixture(); saved(await f.admit()); saved(await f.activate());
    const original = saved(await (kind === 'submitted' ? f.resolve() : f.resolve({ kind })));
    assert.deepEqual(original.delivery, { state: 'ready', resolutionId: 'decision' });
    saved(await f.transition({ state: 'launch-intent', resolutionId: 'decision', attemptId: 'original' }));
    saved(await f.transition({ state: 'running', resolutionId: 'decision', attemptId: 'original', continuationTurnId: 'next', pid: 42, startedAt: 1 }));
    const complete = saved(await f.transition({ state: 'completed', resolutionId: 'decision', continuationTurnId: 'next' }));
    assert.deepEqual(complete.terminal, original.terminal);
    refused(await f.store.commitHost(await f.command('retry-delivery', 'already-delivered')), 'invalid');
    refused(await f.transition({ state: 'skipped', resolutionId: 'decision', recoveryId: 'forged', at: '2026-12-11T12:00:00.000Z' }), 'invalid');
    assert.deepEqual(await f.store.read(f.identity), complete);
  }
});

test('recovery reference transitions preserve immutable decisions and idempotent recovery identities', async () => {
  const f = fixture(); saved(await f.admit()); saved(await f.activate()); const original = saved(await f.resolve());
  saved(await f.transition({ state: 'launch-intent', resolutionId: 'decision', attemptId: 'original' }));
  saved(await f.transition({ state: 'blocked', resolutionId: 'decision', reason: 'delivery-unknown', message: 'Needs attention' }));
  refused(await f.transition({ state: 'ready', resolutionId: 'decision' }), 'invalid');
  refused(await f.store.commitHost(await f.command('retry-delivery', 'missing-prior')), 'stale');
  refused(await f.store.commitHost(await f.command('retry-delivery', 'wrong-prior', 'unrelated')), 'stale');
  let prior = 'original';
  for (const action of ['retry-delivery', 'restart-session'] as const) {
    const command = await f.command(action, action, prior);
    const next = saved(await f.store.commitHost(command));
    assert.deepEqual(next.terminal, original.terminal);
    assert.deepEqual(next.delivery, { state: 'launch-intent', resolutionId: 'decision', attemptId: 'attempt-' + action });
    assert.deepEqual(saved(await f.store.commitHost(command)), next, 'retry reuses the original operation, not another attempt');
    for (const changed of [
      { ...command, request: { ...command.request, expectedRevision: next.revision } },
      { ...command, proof: { ...command.proof, authorizationId: 'new-authority' } },
    ]) {
      f.authorizations.set(command.request.recoveryId, { ...f.authorizations.get(command.request.recoveryId)!, request: changed.request, proof: changed.proof });
      refused(await f.store.commitHost(changed), 'stale');
      assert.deepEqual(await f.store.read(f.identity), next);
    }
    (next.terminal!.response.outcome as { answers?: unknown[] }).answers?.pop();
    assert.deepEqual((await f.store.read(f.identity))?.terminal, original.terminal, 'returned snapshots do not alias canonical answers');
    prior = 'attempt-' + action;
    saved(await f.transition({ state: 'blocked', resolutionId: 'decision', reason: 'failed', message: 'Retry available' }));
  }
  const reuse = await f.command('retry-delivery', 'reuse-original', prior);
  f.authorizations.set('reuse-original', { ...f.authorizations.get('reuse-original')!, nextAttemptId: 'original' });
  refused(await f.store.commitHost(reuse), 'stale');
  const skip = await f.command('skip-delivery', 'skip', prior), skipped = saved(await f.store.commitHost(skip));
  assert.deepEqual(skipped.delivery, { state: 'skipped', resolutionId: 'decision', recoveryId: 'skip', at: '2026-12-11T12:00:00.000Z' });
  assert.deepEqual(skipped.terminal, original.terminal);
  assert.deepEqual(saved(await f.store.commitHost(skip)), skipped);
  refused(await f.store.commitHost(await f.command('retry-delivery', 'after-skip')), 'invalid');
  refused(await f.transition({ state: 'ready', resolutionId: 'decision' }), 'invalid');
  assert.deepEqual(await f.store.read(f.identity), skipped);

  for (const activate of [false, true]) {
    const pending = fixture(); saved(await pending.admit()); if (activate) saved(await pending.activate());
    const cancel = await pending.command('cancel-request', 'unanswered');
    const cancelled = saved(await pending.store.commitHost(cancel));
    assert.equal(cancelled.phase, 'resolved'); assert.deepEqual(cancelled.terminal?.response.outcome, { kind: 'cancelled' });
    assert.deepEqual(cancelled.delivery, { state: 'ready', resolutionId: 'cancel-unanswered' });
    assert.deepEqual(saved(await pending.store.commitHost(cancel)), cancelled);
    refused(await pending.store.commitHost(await pending.command('cancel-request', 'again')), 'invalid');
    assert.deepEqual(await pending.store.read(pending.identity), cancelled);
  }
});

test('recovery proof bindings and all refusal paths preserve the current revision', async () => {
  const f = fixture(); saved(await f.admit()); saved(await f.activate()); const before = saved(await f.resolve());
  const command = await f.command('retry-delivery', 'recover');
  f.allowed = false; refused(await f.store.commitHost(command), 'not-owner'); f.allowed = true;
  f.owned = false; refused(await f.store.commitHost(command), 'not-owner'); f.owned = true;
  for (const alter of [
    (a: QaRecoveryAuthorization) => ({ ...a, priorProcess: 'unknown' }),
    (a: QaRecoveryAuthorization) => ({ ...a, request: { ...a.request, expectedRevision: 99 } }),
    (a: QaRecoveryAuthorization) => ({ ...a, proof: { ...a.proof, processProofRef: 'different' } }),
    (a: QaRecoveryAuthorization) => ({ ...a, nextAttemptId: undefined }),
    (a: QaRecoveryAuthorization) => ({ ...a, at: '2026-02-30T12:00:00Z' }),
    () => true,
    () => { throw Error('No proof'); },
  ]) {
    f.alter = alter; refused(await f.store.commitHost(command)); assert.deepEqual(await f.store.read(f.identity), before);
  }
  f.alter = undefined;
  let accessed = false;
  const malformed: unknown[] = [{ ...command, extra: undefined }, { ...command, request: { ...command.request, action: 'stop-and-recover' } },
    { ...command, request: { ...command.request, expectedRevision: -1 } },
    Object.defineProperty({ ...command }, 'request', { enumerable: true, get() { accessed = true; return command.request; } })];
  for (const input of malformed) { refused(await f.store.commitHost(input as QaRecoveryCommit), 'invalid'); assert.deepEqual(await f.store.read(f.identity), before); }
  assert.equal(accessed, false);
  f.alter = a => { f.owned = false; return a; };
  refused(await f.store.commitHost(command), 'not-owner'); assert.deepEqual(await f.store.read(f.identity), before);
});

test('canonical recovery events prevent conflicting identities attempts and resolution reuse', async () => {
  const f = fixture(); saved(await f.admit()); saved(await f.activate()); const before = saved(await f.resolve());
  const command = await f.command('retry-delivery', 'operation'), authorization = f.authorizations.get('operation')!;
  const first = prepareQaRecovery(before, command, authorization, [], [before]); assert.ok(first.ok && first.event);
  if (!first.ok || !first.event) throw Error('Expected event');
  const terminalBytes = JSON.stringify(before.terminal);
  assert.equal(JSON.stringify(first.record.terminal), terminalBytes);
  const receipts = new Map([[command.request.recoveryId, structuredClone(command)]]);
  assert.equal(prepareQaRecovery(first.record, command, authorization, [first.event], [first.record], receipts).ok, true);
  assert.equal(prepareQaRecovery(first.record, command, authorization, [first.event], [first.record]).ok, false, 'missing original receipt refuses replay');
  for (const changed of [
    { ...command, request: { ...command.request, expectedRevision: first.record.revision } },
    { ...command, proof: { ...command.proof, authorizationId: 'changed' } },
    { ...command, proof: { ...command.proof, processProofRef: 'changed' } },
  ]) {
    const changedAuth = { ...authorization, request: changed.request, proof: changed.proof };
    assert.deepEqual(prepareQaRecovery(first.record, changed, changedAuth, [first.event], [first.record], receipts), { ok: false, code: 'stale' });
  }
  const conflict = { ...authorization, bindingHash: 'c'.repeat(64) };
  assert.deepEqual(prepareQaRecovery(first.record, command, conflict, [first.event], [first.record]), { ok: false, code: 'stale' });
  const wrongAttempt = { ...command, request: { ...command.request, expectedAttemptId: 'unrelated' } };
  assert.equal(prepareQaRecovery(first.record, wrongAttempt, { ...authorization, request: wrongAttempt.request }, [first.event], [first.record]).ok, false);
  assert.equal(prepareQaRecovery(before, command, authorization, [{ ...first.event, identity: { ...first.event.identity, originTurnId: 'other' } }], [before]).ok, false);
  const blocked: QaRecord = { ...first.record, delivery: { state: 'blocked', resolutionId: 'decision', reason: 'failed', message: 'Failed' } };
  const retry: QaRecoveryCommit = { ...command, request: { ...command.request, expectedRevision: blocked.revision,
    recoveryId: 'new-recovery', expectedAttemptId: 'attempt-operation' } };
  const nextAuth = { ...authorization, request: retry.request, proof: retry.proof, priorAttemptId: 'attempt-operation', nextAttemptId: 'original' };
  assert.deepEqual(prepareQaRecovery(blocked, retry, nextAuth, [{ ...first.event, priorAttemptId: 'original' }], [blocked]), { ok: false, code: 'stale' });
  assert.deepEqual(prepareQaRecovery(blocked, retry, { ...nextAuth, nextAttemptId: 'fresh', priorAttemptId: 'wrong' }, [first.event], [blocked]), { ok: false, code: 'stale' });
  const pending = fixture(); const record = saved(await pending.admit()), cancel = await pending.command('cancel-request', 'same-resolution');
  const auth = { ...pending.authorizations.get('same-resolution')!, cancellationResolutionId: 'decision' };
  assert.deepEqual(prepareQaRecovery(record, cancel, auth, [], [record, before]), { ok: false, code: 'stale' });
});

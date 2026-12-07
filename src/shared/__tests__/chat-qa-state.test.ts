import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QaHostStore } from '../chat-qa.js';
import type { QaIdentity, QaRecord, QaRequestV1, QaMutationResult, QaProducerProof, QaMutation, QaDelivery } from '../chat-qa.js';

const request: QaRequestV1 = { version: 1, id: 'group', title: 'Decide', questions: [
  { id: 'q', type: 'multiple', title: 'Choose', prompt: '', required: true, feedback: 'none', minSelections: 2, maxSelections: 2, options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },
  { id: 'optional', type: 'text', title: 'Details', prompt: '', required: false },
] };
function fixture() {
  let identity: QaIdentity = { repoKey: 'repo', sessionId: 'session', originTurnId: 'turn', requestId: 'group', requestHash: 'a'.repeat(64) };
  let generation = 1, token = 'owner', verified = true;
  const proof: QaProducerProof = { originTurnId: 'turn', nativeSessionId: 'native', terminalObserved: true, processExitVerified: true };
  const store = QaHostStore.memory({ get identity() { return identity; }, currentViewGeneration: () => generation, owns: candidate => candidate === token,
    verifiesProducer: candidate => verified && candidate.nativeSessionId === 'native' && candidate.originTurnId === identity.originTurnId });
  const target = (expectedRevision: number) => ({ identity, expectedRevision, viewGeneration: generation });
  const admitted = () => store.commitHost({ kind: 'admit', identity, request, proof });
  const activate = () => store.commitHost({ kind: 'activate', identity, expectedRevision: 0, proof });
  return { store, proof, target, admitted, activate, get identity() { return identity; }, set identity(i) { identity = i; },
    set generation(n: number) { generation = n; }, set token(s: string) { token = s; }, set verified(b: boolean) { verified = b; } };
}
function saved(result: QaMutationResult): QaRecord { assert.equal(result.ok, true); if (!result.ok) throw new Error(result.code); return result.record; }
function refused(result: QaMutationResult, code?: string) { assert.equal(result.ok, false); if (!result.ok && code) assert.equal(result.code, code); }

test('trusted admission activation and scoped draft CAS preserve ownership', async () => {
  const f = fixture();
  f.verified = false; refused(await f.admitted(), 'not-owner'); assert.equal(await f.store.read(f.identity), undefined);
  f.verified = true;
  refused(await f.store.commitHost({ kind: 'admit', identity: { ...f.identity, sessionId: 'foreign' }, request, proof: f.proof }), 'not-owner');
  const admitted = saved(await f.admitted()); assert.equal(admitted.phase, 'preparing'); assert.equal(admitted.revision, 0);
  assert.deepEqual(saved(await f.admitted()), admitted);
  refused(await f.store.commitHost({ kind: 'activate', identity: f.identity, expectedRevision: 0, proof: { ...f.proof, processExitVerified: false } }), 'not-owner');
  refused(await f.store.commitHost({ kind: 'activate', identity: f.identity, expectedRevision: 0, proof: { ...f.proof, terminalObserved: false } }), 'not-owner');
  refused(await f.store.commitHost({ kind: 'activate', identity: f.identity, expectedRevision: 0, proof: { ...f.proof, nativeSessionId: 'forged' } }), 'not-owner');
  assert.deepEqual(await f.store.read(f.identity), admitted);
  assert.equal(saved(await f.activate()).phase, 'pending');
  const patch: QaMutation = { kind: 'patch-draft', target: f.target(1), questionId: 'q', answer: { questionId: 'q', value: { type: 'multiple', optionIds: ['a'] } }, activeQuestionId: 'optional' };
  assert.equal(saved(await f.store.mutate(patch)).revision, 2); // Below required cardinality is a valid draft.
  refused(await f.store.mutate(patch), 'stale');
  f.generation = 2; refused(await f.store.mutate({ ...patch, target: { ...patch.target, expectedRevision: 2 } }), 'not-owner');
  const first = f.identity; f.identity = { ...first, originTurnId: 'turn2', requestId: 'second', requestHash: 'b'.repeat(64) };
  refused(await f.store.commitHost({ kind: 'admit', identity: f.identity, request: { ...request, id: 'second' }, proof: { ...f.proof, originTurnId: 'turn2' } }), 'stale');
  assert.equal(await f.store.read(f.identity), undefined);
  assert.equal((await f.store.read(first))?.revision, 2);
  refused(await f.store.mutate({ ...patch, target: { identity: first, expectedRevision: 2, viewGeneration: 2 } }), 'not-owner');
});

test('immutable terminal retries and delivery transitions reject conflicting mutations', async () => {
  const f = fixture(); await f.admitted(); await f.activate();
  const resolve: QaMutation = { kind: 'resolve', target: f.target(1), resolutionId: 'resolution', outcome: { kind: 'submitted', answers: [{ questionId: 'q', value: { type: 'multiple', optionIds: ['b', 'a'] } }], omittedQuestionIds: [] } };
  const terminal = saved(await f.store.mutate(resolve)); assert.equal(terminal.phase, 'resolved'); assert.equal(terminal.revision, 2);
  assert.deepEqual(terminal.delivery, { state: 'ready', resolutionId: 'resolution' });
  assert.deepEqual(saved(await f.store.mutate(resolve)), terminal);
  refused(await f.store.mutate({ ...resolve, resolutionId: 'other' }), 'stale');
  refused(await f.store.mutate({ ...resolve, outcome: { kind: 'cancelled' } }), 'stale');
  refused(await f.store.mutate({ kind: 'patch-draft', target: f.target(2), questionId: 'q', answer: null, activeQuestionId: 'q' }), 'stale');
  const transition = (expectedRevision: number, next: QaDelivery, ownershipToken = 'owner') => f.store.commitHost({ kind: 'delivery-transition', identity: f.identity, expectedRevision, resolutionId: 'resolution', next, ownershipToken });
  const intent: QaDelivery = { state: 'launch-intent', resolutionId: 'resolution', attemptId: 'attempt' };
  refused(await transition(2, intent, 'stale-owner'), 'not-owner');
  refused(await transition(2, { ...intent, resolutionId: 'different' }), 'invalid');
  assert.equal(saved(await transition(2, intent)).revision, 3);
  const running: QaDelivery = { state: 'running', resolutionId: 'resolution', attemptId: 'attempt', continuationTurnId: 'next', pid: 42, startedAt: 1 };
  refused(await transition(3, { ...running, attemptId: 'changed' }), 'invalid');
  refused(await transition(2, running), 'stale');
  assert.equal(saved(await transition(3, running)).revision, 4);
  refused(await transition(4, { state: 'completed', resolutionId: 'resolution', continuationTurnId: 'wrong' }), 'invalid');
  const completed = saved(await transition(4, { state: 'completed', resolutionId: 'resolution', continuationTurnId: 'next' }));
  refused(await transition(5, { state: 'ready', resolutionId: 'resolution' }), 'invalid');
  assert.deepEqual(saved(await f.store.mutate(resolve)), completed); // Old retry never resets delivery.
  const historical = f.identity;
  f.identity = { ...historical, originTurnId: 'turn2', requestHash: 'b'.repeat(64) };
  assert.equal(saved(await f.store.commitHost({ kind: 'admit', identity: f.identity, request, proof: { ...f.proof, originTurnId: 'turn2' } })).revision, 0);
  assert.deepEqual(await f.store.read(historical), completed);

  const blocked = fixture(); await blocked.admitted(); await blocked.activate();
  saved(await blocked.store.mutate({ kind: 'resolve', target: blocked.target(1), resolutionId: 'cancel', outcome: { kind: 'cancelled' } }));
  const stopped = saved(await blocked.store.commitHost({ kind: 'delivery-transition', identity: blocked.identity, expectedRevision: 2, resolutionId: 'cancel', ownershipToken: 'owner', next: { state: 'blocked', resolutionId: 'cancel', reason: 'delivery-unknown', message: 'Unknown exit' } }));
  refused(await blocked.store.commitHost({ kind: 'delivery-transition', identity: blocked.identity, expectedRevision: 3, resolutionId: 'cancel', ownershipToken: 'owner', next: { state: 'ready', resolutionId: 'cancel' } }), 'invalid');
  assert.deepEqual(await blocked.store.read(blocked.identity), stopped);
});

test('snapshots cannot mutate stored state and refusals leave revisions unchanged', async () => {
  const f = fixture(); const initial = saved(await f.admitted());
  (initial.request.questions as unknown[]).pop(); (initial.identity as { sessionId: string }).sessionId = 'tampered';
  assert.equal((await f.store.read(f.identity))?.request.questions.length, 2);
  await f.activate(); const before = await f.store.read(f.identity);
  const valid: QaMutation = { kind: 'patch-draft', target: f.target(1), questionId: 'q', answer: null, activeQuestionId: 'q' };
  const bad: unknown[] = [null, { ...valid, unknown: undefined }, { ...valid, target: { ...valid.target, expectedRevision: -1 } },
    { ...valid, questionId: 'foreign' }, { ...valid, activeQuestionId: 'unknown' }, { ...valid, answer: { questionId: 'q', value: { type: 'multiple', optionIds: ['unknown'] } } },
    { kind: 'resolve', target: f.target(1), resolutionId: '', outcome: { kind: 'cancelled' } },
    { kind: 'resolve', target: f.target(1), resolutionId: 'r', outcome: { kind: 'submitted', answers: [], omittedQuestionIds: [] } },
    { ...valid, target: { ...valid.target, identity: { ...f.identity, requestHash: 'b'.repeat(64) } } }];
  let accessed = false;
  bad.push({ ...valid, get answer() { accessed = true; return null; } });
  for (const command of bad) { refused(await f.store.mutate(command as QaMutation)); assert.deepEqual(await f.store.read(f.identity), before); }
  assert.equal(accessed, false);
  const returned = saved(await f.store.mutate({ ...valid, answer: { questionId: 'q', value: { type: 'multiple', optionIds: ['a'] } } }));
  const read = await f.store.read(f.identity); assert.ok(read);
  (returned.draft.answers as unknown[]).pop(); (read.draft.answers[0]!.value as { optionIds: string[] }).optionIds.push('b');
  assert.equal((await f.store.read(f.identity))?.draft.answers.length, 1);
  assert.deepEqual((await f.store.read(f.identity))?.draft.answers[0]?.value, { type: 'multiple', optionIds: ['a'] });
  assert.equal(await f.store.read({ ...f.identity, repoKey: 'foreign' }), undefined);
});

test('resolution identities remain unique across historical records without breaking retries', async () => {
  for (const finish of ['completed', 'blocked'] as const) {
    const f = fixture(); await f.admitted(); await f.activate();
    const original: QaMutation = { kind: 'resolve', target: f.target(1), resolutionId: 'once', outcome: { kind: 'cancelled' } };
    saved(await f.store.mutate(original));
    if (finish === 'completed') {
      for (const [expectedRevision, next] of [
        [2, { state: 'launch-intent', resolutionId: 'once', attemptId: 'attempt' }],
        [3, { state: 'running', resolutionId: 'once', attemptId: 'attempt', continuationTurnId: 'next', pid: 42, startedAt: 1 }],
        [4, { state: 'completed', resolutionId: 'once', continuationTurnId: 'next' }],
      ] as const) saved(await f.store.commitHost({ kind: 'delivery-transition', identity: f.identity, expectedRevision, resolutionId: 'once', ownershipToken: 'owner', next }));
    } else saved(await f.store.commitHost({ kind: 'delivery-transition', identity: f.identity, expectedRevision: 2, resolutionId: 'once', ownershipToken: 'owner', next: { state: 'blocked', resolutionId: 'once', reason: 'unsupported', message: 'Unavailable' } }));
    const first = f.identity, historical = await f.store.read(first);
    f.identity = { ...first, originTurnId: 'second', requestHash: 'b'.repeat(64) };
    saved(await f.store.commitHost({ kind: 'admit', identity: f.identity, request, proof: { ...f.proof, originTurnId: 'second' } }));
    saved(await f.store.commitHost({ kind: 'activate', identity: f.identity, expectedRevision: 0, proof: { ...f.proof, originTurnId: 'second' } }));
    const before = await f.store.read(f.identity);
    for (const outcome of [{ kind: 'cancelled' }, { kind: 'rejected', feedback: 'Different payload' }] as const) {
      refused(await f.store.mutate({ kind: 'resolve', target: f.target(1), resolutionId: 'once', outcome }), 'stale');
      assert.deepEqual(await f.store.read(f.identity), before);
      assert.deepEqual(await f.store.read(first), historical);
    }
    const second = f.identity;
    f.identity = first;
    assert.deepEqual(saved(await f.store.mutate(original)), historical);
    f.identity = second;
    const fresh = { ...original, target: f.target(1), resolutionId: 'fresh' };
    const resolved = saved(await f.store.mutate(fresh));
    assert.equal(resolved.revision, 2);
    assert.deepEqual(saved(await f.store.mutate(fresh)), resolved);
    assert.deepEqual(await f.store.read(first), historical);
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { QaHostStore, QaRequestV1, QA_LIMITS } from '../../../../src/shared/chat-qa.js';
import type { QaQuestion, QaRecord, QaRequestV1 as Request } from '../../../../src/shared/chat-qa.js';
import { inspectQaSession, readQaRecord } from '../qa-session-state.js';

const scope = { repoKey: '/repo', sessionId: 'session' };
const basic: Request = { version: 1, id: 'request', title: 'Questions', questions: [{ id: 'q', title: 'Proceed', prompt: '?', required: true, type: 'boolean', feedback: 'none' }] };
async function pending(request: Request = basic): Promise<QaRecord> {
  const identity = { ...scope, originTurnId: 'origin', requestId: request.id, requestHash: createHash('sha256').update(QaRequestV1.canonical(request)).digest('hex') };
  const store = QaHostStore.memory({ identity, currentViewGeneration: () => 1, owns: () => true, verifiesProducer: () => true });
  const proof = { originTurnId: identity.originTurnId, nativeSessionId: 'native', terminalObserved: true, processExitVerified: true };
  assert.ok((await store.commitHost({ kind: 'admit', identity, request, proof })).ok);
  const r = await store.commitHost({ kind: 'activate', identity, expectedRevision: 0, proof });
  assert.ok(r.ok); return r.record;
}
const head = (records: readonly QaRecord[]) => ({ id: scope.sessionId, qaState: { version: 1, minimumQaReader: 1, records } });
function terminal(r: QaRecord, kind: 'submitted' | 'rejected' | 'cancelled', id = 'resolution'): QaRecord {
  return { ...r, revision: r.revision + 1, phase: 'resolved',
    terminal: { resolutionId: id, at: '2026-12-07T00:00:00.000Z', response: { version: 1, resolutionId: id, requestId: r.identity.requestId, requestHash: r.identity.requestHash,
      outcome: kind === 'submitted' ? { kind, answers: [{ questionId: 'q', value: { type: 'boolean', value: false } }], omittedQuestionIds: [] } : { kind } } },
    delivery: { state: 'ready', resolutionId: id } };
}

test('persisted Q&A validation preserves exact shared semantics and component bounds', async () => {
  const r = await pending();
  assert.deepEqual(readQaRecord(r, scope), r);
  for (const kind of ['submitted', 'rejected', 'cancelled'] as const) {
    const resolved = terminal(r, kind);
    assert.deepEqual(readQaRecord(resolved, scope), resolved);
    assert.equal(inspectQaSession(head([resolved]), scope).kind, 'supported');
    for (const delivery of [{ state: 'launch-intent', resolutionId: 'resolution', attemptId: 'attempt' },
      { state: 'running', resolutionId: 'resolution', attemptId: 'attempt', continuationTurnId: 'next', pid: 1, startedAt: 0 },
      { state: 'completed', resolutionId: 'resolution', continuationTurnId: 'next' },
      { state: 'blocked', resolutionId: 'resolution', reason: 'delivery-unknown', message: 'Unconfirmed' }]) {
      assert.ok(readQaRecord({ ...resolved, delivery }, scope));
    }
  }
  const qs: QaQuestion[] = [];
  for (const required of [true, false]) for (const type of ['boolean', 'single', 'multiple', 'text'] as const) {
    for (const feedback of type === 'text' ? ['none'] as const : ['none', 'comment', 'alternative'] as const) {
      const base = { id: 'q' + qs.length, title: 'Title', prompt: '', required };
      qs.push(type === 'text' ? { ...base, type } : type === 'boolean' ? { ...base, type, feedback } : type === 'single'
        ? { ...base, type, feedback, options: [{ id: 'a', label: 'A' }] }
        : { ...base, type, feedback, options: [{ id: 'a', label: 'A' }], minSelections: 1, maxSelections: 1 });
    }
  }
  assert.equal(qs.length, 20);
  const mixed = await pending({ ...basic, questions: qs });
  const answers = qs.map(q => ({ questionId: q.id, value: q.type === 'text' ? { type: 'text', text: '' } : q.feedback === 'alternative'
    ? { type: 'alternative', text: '' } : q.type === 'boolean' ? { type: 'boolean', value: false } : q.type === 'single'
      ? { type: 'single', optionId: 'a' } : { type: 'multiple', optionIds: [] }, ...(q.type !== 'text' && q.feedback === 'comment' ? { comment: '' } : {}) }));
  assert.ok(readQaRecord({ ...mixed, draft: { answers, activeQuestionId: qs[19]!.id } }, scope), 'incomplete drafts do not apply terminal requiredness/cardinality');
  const max = { version: 1 as const, id: 'request', title: 'Maximum', description: '', questions: Array.from({ length: 31 }, (_, i) => ({ id: 'q' + i, title: 'Text', prompt: 'x'.repeat(8192), required: false, type: 'text' as const })) };
  max.description = 'x'.repeat(QA_LIMITS.payloadBytes - Buffer.byteLength(QaRequestV1.canonical(max)));
  const large = await pending(max);
  const draft = Array.from({ length: 16 }, (_, i) => ({ questionId: 'q' + i, value: { type: 'text', text: i < 15 ? 'x'.repeat(16384) : '' } }));
  draft[15]!.value.text = 'x'.repeat(QA_LIMITS.payloadBytes - Buffer.byteLength(JSON.stringify(draft)));
  const largeRecord = { ...large, draft: { answers: draft, activeQuestionId: 'q0' } };
  assert.equal(Buffer.byteLength(JSON.stringify(draft)), QA_LIMITS.payloadBytes);
  assert.ok(Buffer.byteLength(JSON.stringify(largeRecord)) > 2 * QA_LIMITS.payloadBytes);
  assert.ok(readQaRecord(largeRecord, scope), 'wrappers cannot borrow or shrink independent component budgets');
  draft[15]!.value.text += 'x'; assert.equal(readQaRecord(largeRecord, scope), undefined);
  const history = Array.from({ length: 400 }, (_, i) => {
    const x = terminal(r, 'submitted', 'resolution' + i);
    return { ...x, identity: { ...x.identity, originTurnId: 'origin' + i } };
  });
  assert.ok(Buffer.byteLength(JSON.stringify(head(history))) > QA_LIMITS.payloadBytes);
  assert.equal(inspectQaSession(head([...history, r]), scope).kind, 'supported', 'historic state has no whole-head sc1 payload limit');
  const copied = inspectQaSession(head([r]), scope); assert.equal(copied.kind, 'supported');
  if (copied.kind !== 'supported') return;
  (copied.records[0]!.request as { title: string }).title = 'Changed copy';
  assert.equal(r.request.title, 'Questions');
  assert.equal(inspectQaSession(head([r]), scope).records[0]?.request.title, 'Questions');
});

test('legacy absent and unsupported corrupt future Q&A states remain distinct and immutable', async () => {
  const r = await pending(), done = terminal(r, 'submitted');
  assert.equal(inspectQaSession({ id: scope.sessionId }, scope).kind, 'legacy');
  for (const raw of [null, {}, { id: 'foreign' }, { id: scope.sessionId, qaState: undefined },
    { id: scope.sessionId, qaState: { version: 2, minimumQaReader: 2, records: [r], future: 'preserve me' } },
    { ...head([r]), qaState: { ...head([r]).qaState, extra: true } }, head([r, r]), head([r, { ...r, identity: { ...r.identity, originTurnId: 'other' } }]),
    head([done, { ...done, identity: { ...done.identity, originTurnId: 'other' } }])]) {
    const before = JSON.stringify(raw); const inspected = inspectQaSession(raw, scope);
    assert.equal(inspected.kind, 'unsupported'); assert.equal(inspected.capability.safeToMutate, false);
    assert.equal(JSON.stringify(raw), before);
  }
  assert.equal(inspectQaSession(head([r]), scope, 0).kind, 'unsupported');
  const invalid = [
    { ...r, identity: { ...r.identity, repoKey: '/foreign' } }, { ...r, identity: { ...r.identity, requestHash: 'a'.repeat(64) } },
    { ...r, identity: { ...r.identity, sessionId: 'elsewhere' } }, { ...r, revision: -1 }, { ...r, revision: Number.MAX_SAFE_INTEGER + 1 },
    { ...r, phase: 'resolved' }, { ...done, phase: 'pending' }, { ...done, delivery: undefined },
    { ...done, terminal: { ...done.terminal, at: '2026-02-30T00:00:00.000Z' } },
    { ...done, terminal: { ...done.terminal, response: { ...done.terminal!.response, requestHash: 'b'.repeat(64) } } },
    { ...done, terminal: { ...done.terminal, response: { ...done.terminal!.response, outcome: { kind: 'submitted', answers: [], omittedQuestionIds: ['q'] } } } },
    { ...done, delivery: { state: 'ready', resolutionId: 'foreign' } },
    { ...done, delivery: { state: 'ready', resolutionId: 'resolution', attemptId: 'unexpected' } },
    { ...r, draft: { ...r.draft, activeQuestionId: 'missing' } },
    { ...r, draft: { ...r.draft, answers: [{ questionId: 'q', value: { type: 'boolean', value: 'false' } }] } },
    { ...r, request: { ...r.request, unknown: true } }, { ...r, unknown: true },
  ];
  for (const raw of invalid) { assert.equal(readQaRecord(raw, scope), undefined); assert.equal(inspectQaSession(head([raw as QaRecord]), scope).kind, 'unsupported'); }
  let called = false;
  const getter = { ...r, get request() { called = true; return basic; } };
  assert.equal(readQaRecord(getter, scope), undefined); assert.equal(called, false);
  const stateGetter = { id: scope.sessionId, get qaState() { called = true; return head([r]).qaState; } };
  assert.equal(inspectQaSession(stateGetter, scope).kind, 'unsupported'); assert.equal(called, false);
  const nestedGetter = { ...r, request: { ...r.request, get title() { called = true; return 'Q'; } } };
  assert.equal(readQaRecord(nestedGetter, scope), undefined); assert.equal(called, false);
  for (const value of ['漢', '😀', '\u0001']) {
    const s = { repoKey: value.repeat(1024), sessionId: value.repeat(1024) };
    const x = { ...r, identity: { ...r.identity, ...s, originTurnId: value.repeat(1024) } };
    assert.ok(readQaRecord(x, s), 'code point bounds retained');
    assert.equal(readQaRecord({ ...x, identity: { ...x.identity, originTurnId: value.repeat(1025) } }, s), undefined);
  }
});


test('record validation reuse preserves current contents descriptors copies scope and reader separation', async () => {
  const r = await pending(); const first = readQaRecord(r, scope); assert.ok(first);
  (first.request as { title: string }).title = 'changed returned copy';
  assert.equal(readQaRecord(r, scope)?.request.title, basic.title);
  const altered = structuredClone(r); (altered.request as { title: string }).title = 'changed without new request hash';
  assert.equal(readQaRecord(altered, scope), undefined);
  assert.equal(readQaRecord(r, { ...scope, repoKey: '/other' }), undefined);
  let invoked = false; const accessor = { ...r }; Object.defineProperty(accessor, 'request', { enumerable: true, get() { invoked = true; return r.request; } });
  assert.equal(readQaRecord(accessor, scope), undefined); assert.equal(invoked, false);
  const hidden = structuredClone(r); Object.defineProperty(hidden, 'hidden', { value: true, enumerable: false });
  assert.equal(readQaRecord(hidden, scope), undefined);
  const invalidScope = { repoKey: { toJSON() { invoked = true; return scope.repoKey; } }, sessionId: scope.sessionId };
  assert.equal(readQaRecord(r, invalidScope as any), undefined); assert.equal(invoked, false);
  assert.equal(readQaRecord(new Proxy(r, { ownKeys() { throw new Error('hostile input'); } }), scope), undefined);
  const settled = terminal(r, 'cancelled'); const serialized = JSON.stringify(readQaRecord(settled, scope));
  assert.equal(JSON.stringify(readQaRecord(settled, scope)), serialized, 'cache preserves existing serialized field order');
  const resolved = terminal(r, 'cancelled');
  const skipped = { ...resolved, delivery: { state: 'skipped', resolutionId: 'resolution', recoveryId: 'skip', at: '2026-12-07T00:00:00.000Z' } };
  assert.ok(readQaRecord(skipped, scope, 2)); assert.equal(readQaRecord(skipped, scope, 1), undefined);
  assert.equal(inspectQaSession(head([r, structuredClone(r)]), scope).kind, 'unsupported', 'aggregate uniqueness is always current');
});

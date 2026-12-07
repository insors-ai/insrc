import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, stop } from 'esbuild';
import { parseQaAction, parseQaEnvelope, parseQaHostMessage, sameQaTarget } from '../qa-widget-protocol.js';
import type { QaClientAction, QaHostMessage } from '../qa-widget-protocol.js';
import type { HostToWebview, WebviewToHost } from '../protocol.js';
import { HOST_TO_WEBVIEW_TYPES, WEBVIEW_TO_HOST_TYPES, envelope } from '../protocol.js';
import { QaRequestV1, QaHostStore, QA_LIMITS } from '../../../../src/shared/chat-qa.js';

const identity = { repoKey: 'repo', sessionId: 's', originTurnId: 't', requestId: 'r', requestHash: 'a'.repeat(64) };
const target = { ...identity, viewGeneration: 1 };
const request = { version: 1 as const, id: 'r', title: 'Q', questions: [{ id: 'q', type: 'boolean' as const, title: 'Q', prompt: '?', required: true, feedback: 'none' as const }] };
const draft: QaClientAction = { type: 'qa-draft', target, expectedRevision: 1, editId: 'e', questionId: 'q', answer: { questionId: 'q', value: { type: 'boolean', value: false } }, activeQuestionId: 'q' };
const resolved: QaClientAction = { type: 'qa-resolve', target, expectedRevision: 1, resolutionId: 'resolution', outcome: { kind: 'cancelled' } };

test('targeted QA wire guards preserve sc3 and reject malformed actions', async () => {
  for (const action of [draft, resolved]) {
    const wire: WebviewToHost = action;
    assert.ok(WEBVIEW_TO_HOST_TYPES.includes(wire.type));
    assert.deepEqual(parseQaEnvelope(envelope(action)), action);
  }
  for (const input of [null, {}, { ...draft, extra: undefined }, { ...draft, type: 'permission-decision' },
    { ...draft, expectedRevision: -1 }, { ...draft, expectedRevision: Number.MAX_SAFE_INTEGER },
    { ...draft, editId: '' }, { ...draft, target: { ...target, viewGeneration: NaN } },
    { ...draft, target: { ...target, requestHash: 'bad' } }, { ...draft, target: { ...target, foreign: true } },
    { ...draft, questionId: 'bad id' }, { ...draft, answer: { questionId: 'q', value: { type: 'boolean', value: 'false' } } },
    { ...resolved, outcome: { kind: 'cancelled', answers: [] } },
    { ...resolved, outcome: { kind: 'rejected', feedback: 'é'.repeat(8193) } },
    { ...draft, answer: { questionId: 'q', value: { type: 'text', text: 'é'.repeat(8193) } } }]) assert.equal(parseQaAction(input), undefined);
  for (const frame of [{ v: 2, payload: draft }, { v: 1, payload: draft, extra: undefined }, { payload: draft }]) assert.equal(parseQaEnvelope(frame), undefined);
  let invoked = false;
  assert.equal(parseQaAction({ ...draft, get answer() { invoked = true; return null; } }), undefined);
  assert.equal(invoked, false);
  assert.equal(parseQaAction({ ...draft, answer: { questionId: 'q', get value() { invoked = true; return {}; } } }), undefined);
  assert.equal(invoked, false);
  const cycle: Record<string, unknown> = {}; cycle['cycle'] = cycle;
  assert.equal(parseQaAction(cycle), undefined);
  const parsed = parseQaAction(draft)!;
  (parsed.target as { sessionId: string }).sessionId = 'changed';
  assert.equal(target.sessionId, 's');
  for (const key of Object.keys(target) as (keyof typeof target)[]) assert.equal(sameQaTarget(target, { ...target, [key]: typeof target[key] === 'number' ? 2 : 'foreign' }), false, key);

  const store = QaHostStore.memory({ identity, currentViewGeneration: () => 1, owns: () => true, verifiesProducer: () => true });
  const proof = { originTurnId: 't', nativeSessionId: 'n', terminalObserved: true, processExitVerified: true };
  assert.ok((await store.commitHost({ kind: 'admit', identity, request, proof })).ok);
  const active = await store.commitHost({ kind: 'activate', identity, expectedRevision: 0, proof }); assert.ok(active.ok);
  if (!active.ok) return;
  const state: QaHostMessage = { type: 'qa-state', projection: { target, record: active.record, editable: true, saveState: 'saved', issues: [] } };
  const host: HostToWebview = state; assert.ok(HOST_TO_WEBVIEW_TYPES.includes(host.type));
  const ack: QaHostMessage = { type: 'qa-ack', target, editId: 'e', savedRevision: 2 };
  assert.deepEqual(parseQaHostMessage(state), state); assert.deepEqual(parseQaHostMessage(ack), ack);
  assert.ok(parseQaHostMessage({ ...ack, savedRevision: Number.MAX_SAFE_INTEGER }));
  for (const value of [{ ...ack, savedRevision: -1 }, { ...ack, extra: undefined },
    { ...state, projection: { ...state.projection, target: { ...target, sessionId: 'wrong' } } },
    { ...state, projection: { ...state.projection, record: { ...active.record, phase: {} } } },
    { ...state, projection: { ...state.projection, saveState: {} } },
    { ...state, projection: { ...state.projection, record: { ...active.record, revision: -1 } } },
    { ...state, projection: { ...state.projection, record: { ...active.record, terminal: { resolutionId: 'x', at: '', response: {} } } } },
    { ...state, projection: { ...state.projection, issues: [{ property: '', code: 'bad', message: 'bad', extra: true }] } }]) assert.equal(parseQaHostMessage(value), undefined);
});

test('maximum QA components fit bounded envelopes without browser runtime validators', async () => {
  const r = { version: 1 as const, id: 'r', title: 'Q', description: '', questions: Array.from({ length: 31 }, (_, i) => ({ id: 'q' + i, type: 'text' as const, title: 'Text', prompt: 'x'.repeat(8192), required: false })) };
  r.description = 'x'.repeat(QA_LIMITS.payloadBytes - Buffer.byteLength(QaRequestV1.canonical(r)));
  assert.equal(Buffer.byteLength(QaRequestV1.canonical(r)), QA_LIMITS.payloadBytes);
  const store = QaHostStore.memory({ identity, currentViewGeneration: () => 1, owns: () => true, verifiesProducer: () => true });
  const proof = { originTurnId: 't', nativeSessionId: 'n', terminalObserved: true, processExitVerified: true };
  const admitted = await store.commitHost({ kind: 'admit', identity, request: r, proof }); assert.ok(admitted.ok);
  if (!admitted.ok) return;
  const state: QaHostMessage = { type: 'qa-state', projection: { target, record: admitted.record, editable: false, saveState: 'saved', issues: [] } };
  assert.ok(Buffer.byteLength(JSON.stringify(state)) > QA_LIMITS.payloadBytes);
  assert.ok(parseQaHostMessage(state));
  assert.equal(parseQaHostMessage({ ...state, projection: { ...state.projection, record: { ...admitted.record, request: { ...r, description: r.description + 'x' } } } }), undefined);
  const answers = Array.from({ length: 16 }, (_, i) => ({ questionId: 'q' + i, value: { type: 'text' as const, text: i < 15 ? 'x'.repeat(16384) : '' } }));
  const outcome = { kind: 'submitted' as const, answers, omittedQuestionIds: [] as string[] };
  answers[15]!.value.text = 'x'.repeat(QA_LIMITS.payloadBytes - Buffer.byteLength(JSON.stringify(outcome)));
  const action: QaClientAction = { ...resolved, outcome };
  assert.equal(Buffer.byteLength(JSON.stringify(outcome)), QA_LIMITS.payloadBytes);
  assert.ok(parseQaEnvelope(envelope(action)));
  answers[15]!.value.text += 'x'; assert.equal(parseQaAction(action), undefined);
  answers[15]!.value.text = answers[15]!.value.text.slice(0, -1);
  assert.ok((await store.commitHost({ kind: 'activate', identity, expectedRevision: 0, proof })).ok);
  let revision = 1;
  for (const answer of answers) {
    const result = await store.mutate({ kind: 'patch-draft', target: { identity, expectedRevision: revision, viewGeneration: 1 }, questionId: answer.questionId, answer, activeQuestionId: 'q0' });
    assert.ok(result.ok); revision++;
  }
  // A terminal response has its own sc1 budget, separate from both immutable
  // request and retained draft. Exercise all three components together.
  outcome.omittedQuestionIds.push(...r.questions.slice(16).map(q => q.id));
  const response = { version: 1, resolutionId: 'resolution', requestId: identity.requestId, requestHash: identity.requestHash, outcome };
  const overhead = Buffer.byteLength(JSON.stringify(response)) - QA_LIMITS.payloadBytes;
  answers[15]!.value.text = answers[15]!.value.text.slice(0, -overhead);
  const terminal = await store.mutate({ kind: 'resolve', target: { identity, expectedRevision: revision, viewGeneration: 1 }, resolutionId: 'resolution', outcome });
  assert.ok(terminal.ok);
  if (terminal.ok) {
    assert.equal(Buffer.byteLength(JSON.stringify(terminal.record.terminal!.response)), QA_LIMITS.payloadBytes);
    const projected = { ...state, projection: { ...state.projection, record: terminal.record } };
    assert.ok(Buffer.byteLength(JSON.stringify(projected)) > 2 * QA_LIMITS.payloadBytes);
    assert.ok(parseQaHostMessage(projected));
    assert.equal(parseQaHostMessage({ ...projected, projection: { ...projected.projection, editable: true } }), undefined);
    const issues = Array.from({ length: 30 }, () => ({ property: 'p', code: 'c', message: 'x'.repeat(1024) }));
    const tail = { property: '', code: '', message: '' }; issues.push(tail);
    tail.message = 'x'.repeat(32768 - Buffer.byteLength(JSON.stringify(issues)));
    assert.ok(tail.message.length <= 1024);
    for (const scalar of ['漢', '😀', '\u0001']) {
      const scope = { repoKey: scalar.repeat(1024), sessionId: scalar.repeat(1024), originTurnId: scalar.repeat(1024) };
      const record = structuredClone(terminal.record) as unknown as { identity: typeof identity; terminal: { resolutionId: string; at: string; response: typeof response }; delivery: unknown };
      record.identity = { ...identity, ...scope };
      const longTarget = { ...target, ...scope };
      const longResolution = scalar.repeat(256);
      record.terminal.resolutionId = longResolution;
      record.terminal.response.resolutionId = longResolution;
      const delta = Buffer.byteLength(JSON.stringify(record.terminal.response)) - QA_LIMITS.payloadBytes;
      record.terminal.response.outcome.answers[15]!.value.text = record.terminal.response.outcome.answers[15]!.value.text.slice(0, -delta);
      record.delivery = { state: 'blocked', resolutionId: longResolution, reason: 'delivery-unknown', message: scalar.repeat(8192) };
      const message = { type: 'qa-state', projection: { ...projected.projection, target: longTarget, record, issues } };
      assert.equal(Buffer.byteLength(JSON.stringify(record.terminal.response)), QA_LIMITS.payloadBytes);
      assert.ok(parseQaHostMessage(message), `metadata ${JSON.stringify(scalar)}`);
      const longAction = { ...action, target: longTarget, resolutionId: longResolution, outcome: record.terminal.response.outcome };
      assert.ok(parseQaEnvelope(envelope(longAction)), `action metadata ${JSON.stringify(scalar)}`);
      tail.message += 'x';
      assert.equal(parseQaHostMessage(message), undefined, 'issue-list bytes cannot borrow payload headroom');
      tail.message = tail.message.slice(0, -1);
      const invalid = { ...message, projection: { ...message.projection, target: { ...longTarget, sessionId: scope.sessionId + scalar } } };
      assert.equal(parseQaHostMessage(invalid), undefined);
    }
  }
  let bundled;
  try {
    bundled = await build({ stdin: { contents: "import type { QaClientAction, QaProjection } from './vscode-plugin/src/chat/qa-widget-protocol.js'; export const version = 1;", resolveDir: process.cwd(), loader: 'ts' }, platform: 'browser', format: 'esm', bundle: true, write: false, metafile: true });
  } finally { stop(); }
  assert.deepEqual(Object.keys(bundled.metafile!.inputs), ['<stdin>']);
  assert.doesNotMatch(bundled.outputFiles![0]!.text, /Ajv|new Function|node:|require\(/);
});

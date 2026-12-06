import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { QA_REQUEST_SCHEMA, qaRequestShape, qaOutcomeShape, qaAnswerShape, qaResponseShape } from '../chat-qa-schema.js';
import type { QaRequestV1, QaAnswer, QaOutcome } from '../chat-qa.js';

const request: QaRequestV1 = { version: 1, id: 'r', title: 'Questions', description: undefined, questions: [
  { id: 'a', title: 'Boolean', prompt: '?', required: true, type: 'boolean', feedback: 'comment' },
  { id: 'b', title: 'Single', prompt: '?', required: true, type: 'single', options: [{ id: 'x', label: 'X' }], feedback: 'alternative' },
  { id: 'c', title: 'Multiple', prompt: '?', required: false, type: 'multiple', options: [{ id: 'x', label: 'X' }], minSelections: 0, maxSelections: 1, feedback: 'none' },
  { id: 'd', title: 'Text', prompt: '?', required: false, type: 'text' },
] };

test('closed request answer and outcome variants enforce structural schema', () => {
  assert.equal(qaRequestShape(request), true);
  for (const bad of [{ ...request, extra: true }, { ...request, version: 2 }, { ...request, questions: [] },
    { ...request, questions: [{ ...request.questions[0], feedback: 'anything' }] },
    { ...request, questions: [{ ...request.questions[3], feedback: 'none' }] }]) assert.equal(qaRequestShape(bad), false);
  for (const value of [{ type: 'boolean', value: false }, { type: 'single', optionId: 'x' },
    { type: 'multiple', optionIds: ['x'] }, { type: 'text', text: '' }, { type: 'alternative', text: 'Else' }]) {
    assert.equal(qaAnswerShape({ questionId: 'a', value }), true);
    assert.equal(qaAnswerShape({ questionId: 'a', value: { ...value, extra: 1 } }), false);
  }
  for (const outcome of [{ kind: 'submitted', answers: [], omittedQuestionIds: [] }, { kind: 'rejected' }, { kind: 'cancelled', feedback: 'Later' }]) {
    assert.equal(qaOutcomeShape(outcome), true);
    assert.equal(qaResponseShape({ version: 1, resolutionId: 'res', requestId: 'r', requestHash: 'a'.repeat(64), outcome }), true);
  }
  assert.equal(qaOutcomeShape({ kind: 'rejected', answers: [] }), false);
  assert.equal(qaAnswerShape({ questionId: 'a', value: { type: 'multiple', optionIds: ['x', 'x'] } }), false);
});

test('strict public types and JSON Schema share the same wire properties', () => {
  const answer: QaAnswer = { questionId: 'a', value: { type: 'boolean', value: false }, comment: undefined };
  const outcome: QaOutcome = { kind: 'submitted', answers: [answer], omittedQuestionIds: [] };
  assert.equal(qaOutcomeShape(JSON.parse(JSON.stringify(outcome))), true);
  assert.deepEqual(Object.keys(QA_REQUEST_SCHEMA.properties).sort(), ['description', 'id', 'questions', 'title', 'version']);
  // @ts-expect-error a text question cannot carry choice properties
  const invalid: QaRequestV1 = { ...request, questions: [{ id: 'q', title: 'Q', prompt: '?', required: true, type: 'text', options: [] }] };
  assert.equal(qaRequestShape(invalid), false);
  // @ts-expect-error feedback is a closed literal union in public types too
  const invalidFeedback: QaRequestV1 = { ...request, questions: [{ id: 'q', title: 'Q', prompt: '?', required: true, type: 'boolean', feedback: 'unrecognized' }] };
  assert.equal(qaRequestShape(invalidFeedback), false);
  const compiler = spawnSync(process.execPath, [fileURLToPath(new URL('../../../node_modules/typescript/bin/tsc', import.meta.url)),
    '--noEmit', '--strict', '--exactOptionalPropertyTypes', '--noUncheckedIndexedAccess', '--module', 'nodenext',
    '--target', 'es2022', '--skipLibCheck', '--verbatimModuleSyntax', fileURLToPath(import.meta.url)], { encoding: 'utf8', timeout: 60000 });
  assert.equal(compiler.status, 0, compiler.stdout + compiler.stderr);
});

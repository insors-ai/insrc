/** Bounded validation for the fixed Q&A dialect; no host or provider dependencies. */
import { QA_LIMITS, qaRequestShape, qaAnswerShape, qaOutcomeShape } from './chat-qa-schema.js';
import type { QaRequestWire, QaOutcomeWire, QaQuestion, QaAnswer } from './chat-qa-schema.js';
import type { QaValidation, QaValidationIssue } from './chat-qa.js';
import type { ErrorObject } from 'ajv';

const encoder = new TextEncoder();
const nonAscii = /[^\u0000-\u007f]/;
const issue = (property: string, code: string, message: string, questionId?: string): QaValidationIssue =>
  ({ property, code, message, ...(questionId === undefined ? {} : { questionId }) });
const failure = <T>(...issues: QaValidationIssue[]): QaValidation<T> => ({ ok: false, issues });
const shapeFailure = <T>(errors: readonly ErrorObject[] | null | undefined, message: string, code = 'invalid-shape', questionId?: string): QaValidation<T> => {
  const limit = errors?.find(e => e.keyword === 'maxLength' || e.keyword === 'maxItems');
  return failure(issue(limit?.instancePath ?? '', limit ? 'size-limit' : code, limit ? 'Q&A field exceeds its configured size limit.' : message, questionId));
};
// ASCII code units are exactly one UTF-8 byte. Avoid allocating an encoded
// array for every JSON punctuation/key fragment; retain native encoding for
// every non-ASCII string, including its replacement semantics.
const bytes = (s: string) => nonAscii.test(s) ? encoder.encode(s).byteLength : s.length;
const surrogate = /[\ud800-\udfff]/;
const wellFormed = (s: string): boolean => {
  // Native scan handles the common BMP/ASCII case without a JS loop per code
  // unit. Strings containing any surrogate retain the exact pair checks below.
  if (!surrogate.test(s)) return true;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) { const next = s.charCodeAt(++i); if (!(next >= 0xdc00 && next <= 0xdfff)) return false; }
    else if (c >= 0xdc00 && c <= 0xdfff) return false;
  }
  return true;
};

/** Bound work before schema traversal; never invoke getters/toJSON or serialize a cycle. */
/** Wire callers use the fixed default. Trusted host aggregates can carry several
 * independently validated components without imposing a second wire envelope. */
export function qaCanonicalJson(input: unknown, rejectUndefined = false, maximumBytes: number = QA_LIMITS.payloadBytes): QaValidation<string> {
  const chunks: string[] = [], ancestors = new Set<object>();
  let length = 0;
  const append = (s: string): void => {
    length += bytes(s);
    if (length > maximumBytes) throw 'size-limit';
    chunks.push(s);
  };
  const string = (s: string): void => {
    if (s.length > maximumBytes) throw 'size-limit';
    if (!wellFormed(s)) throw 'invalid-configuration';
    append(JSON.stringify(s));
  };
  const visit = (v: unknown, depth: number): void => {
    if (depth > 16) throw 'invalid-shape';
    if (v === null) { append('null'); return; }
    if (typeof v === 'string') { string(v); return; }
    if (typeof v === 'number' && Number.isFinite(v)) { append(JSON.stringify(v)); return; }
    if (typeof v === 'boolean') { append(String(v)); return; }
    if (typeof v !== 'object' || ancestors.has(v)) throw 'invalid-shape';
    if (Object.getPrototypeOf(v) !== (Array.isArray(v) ? Array.prototype : Object.prototype) && Object.getPrototypeOf(v) !== null) throw 'invalid-shape';
    ancestors.add(v);
    const keys = Reflect.ownKeys(v);
    if (keys.length > QA_LIMITS.payloadBytes) throw 'size-limit';
    const props = Object.getOwnPropertyDescriptors(v);
    for (const k of keys) if (typeof k !== 'string' || !('value' in props[k]!)) throw 'invalid-shape';
    if (Array.isArray(v)) {
      if (v.length > QA_LIMITS.payloadBytes || keys.length !== v.length + 1) throw 'invalid-shape';
      append('[');
      for (let i = 0; i < v.length; i++) { if (!Object.hasOwn(v, i)) throw 'invalid-shape'; if (i) append(','); visit(props[String(i)]!.value, depth + 1); }
      append(']');
    } else {
      append('{'); let count = 0;
      for (const k of (keys as string[]).sort()) {
        const p = props[k]!;
        if (!p.enumerable) throw 'invalid-shape';
        if (p.value === undefined) { if (rejectUndefined) throw 'invalid-shape'; continue; }
        if (count++) append(','); string(k); append(':'); visit(p.value, depth + 1);
      }
      append('}');
    }
    ancestors.delete(v);
  };
  try { visit(input, 0); return { ok: true, value: chunks.join('') }; }
  catch (e) { return failure(issue('', typeof e === 'string' ? e : 'invalid-shape', 'Q&A data must be bounded, well-formed JSON.')); }
}

export function validateQaRequest(input: unknown): QaValidation<QaRequestWire> {
  const canonical = qaCanonicalJson(input);
  if (!canonical.ok) return canonical;
  if (!qaRequestShape(input)) return shapeFailure(qaRequestShape.errors, 'Request does not match Q&A schema version 1.');
  const value: QaRequestWire = JSON.parse(canonical.value);
  const issues: QaValidationIssue[] = [];
  const bound = (s: string | undefined, property: string, questionId?: string): void => {
    if (s !== undefined && bytes(s) > QA_LIMITS.promptBytes) issues.push(issue(property, 'size-limit', 'Question text exceeds its UTF-8 byte limit.', questionId));
  };
  bound(value.description, 'description');
  const questionIds = new Set<string>();
  for (const q of value.questions) {
    if (questionIds.has(q.id)) issues.push(issue('id', 'invalid-configuration', 'Question ids must be unique.', q.id));
    questionIds.add(q.id); bound(q.prompt, 'prompt', q.id);
    if (q.type === 'single' || q.type === 'multiple') {
      const optionIds = new Set<string>();
      for (const o of q.options) {
        if (optionIds.has(o.id)) issues.push(issue('options', 'invalid-configuration', 'Option ids must be unique within a question.', q.id));
        optionIds.add(o.id); bound(o.description, 'options.description', q.id);
      }
      if (q.type === 'multiple' && (q.minSelections > q.maxSelections || q.maxSelections > q.options.length || (q.required && q.minSelections < 1)))
        issues.push(issue('minSelections', 'invalid-configuration', 'Selection bounds are inconsistent with options or requiredness.', q.id));
    }
  }
  return issues.length ? { ok: false, issues } : { ok: true, value };
}

/** Draft checking is structural; incomplete answers are allowed until explicit Submit. */
export function validateQaDraftAnswer(q: QaQuestion, input: unknown): QaValidation<QaAnswer> {
  const canonical = qaCanonicalJson(input);
  if (!canonical.ok) return canonical;
  if (!qaAnswerShape(input)) return shapeFailure(qaAnswerShape.errors, 'Answer does not match its question.', 'invalid-answer', q.id);
  if (input.questionId !== q.id) return failure(issue('answer', 'invalid-answer', 'Answer does not match its question.', q.id));
  const value: QaAnswer = JSON.parse(canonical.value);
  const v = value.value;
  if (v.type !== q.type && !(v.type === 'alternative' && q.type !== 'text' && q.feedback === 'alternative'))
    return failure(issue('value.type', 'invalid-answer', 'Answer mode is not configured for this question.', q.id));
  if (value.comment !== undefined && (q.type === 'text' || q.feedback !== 'comment' || v.type === 'alternative'))
    return failure(issue('comment', 'invalid-answer', 'Accompanying feedback is not configured.', q.id));
  if ((v.type === 'text' || v.type === 'alternative') && bytes(v.text) > QA_LIMITS.answerBytes || value.comment !== undefined && bytes(value.comment) > QA_LIMITS.answerBytes)
    return failure(issue('text', 'size-limit', 'Answer text exceeds its UTF-8 byte limit.', q.id));
  if (v.type === 'single' || v.type === 'multiple') {
    if (q.type !== 'single' && q.type !== 'multiple') return failure(issue('value', 'invalid-answer', 'Choice answer requires a choice question.', q.id));
    const known = new Set(q.options.map(o => o.id)), selected = v.type === 'single' ? [v.optionId] : v.optionIds;
    if (selected.some(id => !known.has(id)) || new Set(selected).size !== selected.length)
      return failure(issue('optionIds', 'invalid-answer', 'Selections must be distinct known option ids.', q.id));
  }
  return { ok: true, value };
}

export function validateQaOutcome(request: QaRequestWire, input: unknown): QaValidation<QaOutcomeWire> {
  const checkedRequest = validateQaRequest(request);
  if (!checkedRequest.ok) return checkedRequest;
  const canonical = qaCanonicalJson(input);
  if (!canonical.ok) return canonical;
  if (!qaOutcomeShape(input)) return shapeFailure(qaOutcomeShape.errors, 'Outcome does not match Q&A schema version 1.');
  const outcome: QaOutcomeWire = JSON.parse(canonical.value);
  if (outcome.kind !== 'submitted') {
    if (outcome.feedback !== undefined && bytes(outcome.feedback) > QA_LIMITS.answerBytes) return failure(issue('feedback', 'size-limit', 'Feedback exceeds its UTF-8 byte limit.'));
    return { ok: true, value: { kind: outcome.kind, ...(outcome.feedback?.trim() ? { feedback: outcome.feedback } : {}) } };
  }
  const questions = checkedRequest.value.questions, byId = new Map(questions.map(q => [q.id, q]));
  const provided = new Map<string, QaAnswer>(), issues: QaValidationIssue[] = [];
  for (const a of outcome.answers) {
    if (!byId.has(a.questionId) || provided.has(a.questionId)) issues.push(issue('questionId', 'invalid-answer', 'Answers require distinct known question ids.'));
    else provided.set(a.questionId, a);
  }
  const answers: QaAnswer[] = [], omittedQuestionIds: string[] = [];
  for (const q of questions) {
    const raw = provided.get(q.id);
    if (raw === undefined) {
      if (q.required) issues.push(issue('answer', 'missing-required', 'Required answer is missing.', q.id));
      else omittedQuestionIds.push(q.id);
      continue;
    }
    const checked = validateQaDraftAnswer(q, raw);
    if (!checked.ok) { issues.push(...checked.issues); continue; }
    const a = checked.value, v = a.value;
    const empty = (v.type === 'text' && !v.text.trim()) || (v.type === 'multiple' && v.optionIds.length === 0);
    if (empty) {
      if (q.required || a.comment?.trim()) issues.push(issue('answer', q.required ? 'missing-required' : 'invalid-answer', 'A valid answer is required for this feedback.', q.id));
      else omittedQuestionIds.push(q.id);
      continue;
    }
    if (v.type === 'alternative' && !v.text.trim()) { issues.push(issue('text', 'invalid-answer', 'Alternative answer cannot be blank.', q.id)); continue; }
    if (q.type === 'multiple' && v.type === 'multiple' && (v.optionIds.length < q.minSelections || v.optionIds.length > q.maxSelections)) {
      issues.push(issue('optionIds', 'invalid-answer', 'Selection count is outside configured bounds.', q.id)); continue;
    }
    const ordered = q.type === 'multiple' && v.type === 'multiple'
      ? { type: 'multiple' as const, optionIds: q.options.filter(o => v.optionIds.includes(o.id)).map(o => o.id) } : v;
    answers.push({ questionId: q.id, value: ordered, ...(a.comment?.trim() ? { comment: a.comment } : {}) });
  }
  if (outcome.omittedQuestionIds.some(id => !omittedQuestionIds.includes(id))) issues.push(issue('omittedQuestionIds', 'invalid-answer', 'Omission list contradicts the actual answers.'));
  if (issues.length) return { ok: false, issues };
  const normalized: QaOutcomeWire = { kind: 'submitted', answers, omittedQuestionIds };
  const bound = qaCanonicalJson(normalized);
  return bound.ok ? { ok: true, value: normalized } : bound;
}

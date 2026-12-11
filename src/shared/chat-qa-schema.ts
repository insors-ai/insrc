/** S001: fixed, closed Q&A wire dialect. No host authority or I/O. */
import { Type, type Static, type TProperties, type TSchema } from '@sinclair/typebox';
import { Ajv } from 'ajv';

export const QA_LIMITS = Object.freeze({ questions: 32, options: 32, identifier: 64,
  label: 256, promptBytes: 8192, answerBytes: 16384, payloadBytes: 262144 });
const object = <T extends TProperties>(properties: T) => Type.Object(properties, { additionalProperties: false });
// Explicit undefined is a TypeScript convenience; it never extends the JSON vocabulary.
const optional = <T extends TSchema>(schema: T) => Type.Optional(Type.Unsafe<Static<T> | undefined>(schema));
const oneOf = <T extends readonly TSchema[]>(variants: T) => Type.Unsafe<Static<T[number]>>({ oneOf: [...variants] });
const id = () => Type.String({ pattern: '^[A-Za-z][A-Za-z0-9_-]{0,63}$' });
const label = () => Type.String({ minLength: 1, maxLength: QA_LIMITS.label, pattern: '\\S' });
const text = () => Type.String({ maxLength: QA_LIMITS.promptBytes });
const answerText = () => Type.String({ maxLength: QA_LIMITS.answerBytes });
const feedback = Type.Union((['none', 'comment', 'alternative'] as const).map(v => Type.Literal(v)));
export const QA_OPTION_SCHEMA = object({ id: id(), label: label(), description: optional(text()) });
const base = { id: id(), title: label(), prompt: text(), required: Type.Boolean() };
const options = () => Type.Array(QA_OPTION_SCHEMA, { minItems: 1, maxItems: QA_LIMITS.options });
export const QA_QUESTION_SCHEMA = oneOf([
  object({ ...base, type: Type.Literal('boolean'), feedback }),
  object({ ...base, type: Type.Literal('single'), options: options(), feedback }),
  object({ ...base, type: Type.Literal('multiple'), options: options(),
    minSelections: Type.Integer({ minimum: 0, maximum: QA_LIMITS.options }),
    maxSelections: Type.Integer({ minimum: 0, maximum: QA_LIMITS.options }), feedback }),
  object({ ...base, type: Type.Literal('text') }),
] as const);
export const QA_REQUEST_SCHEMA = object({ version: Type.Literal(1), id: id(), title: label(),
  description: optional(text()), questions: Type.Array(QA_QUESTION_SCHEMA, { minItems: 1, maxItems: QA_LIMITS.questions }) });
export const QA_VALUE_SCHEMA = oneOf([
  object({ type: Type.Literal('boolean'), value: Type.Boolean() }),
  object({ type: Type.Literal('single'), optionId: id() }),
  object({ type: Type.Literal('multiple'), optionIds: Type.Array(id(), { maxItems: QA_LIMITS.options, uniqueItems: true }) }),
  object({ type: Type.Literal('text'), text: answerText() }),
  object({ type: Type.Literal('alternative'), text: answerText() }),
] as const);
export const QA_ANSWER_SCHEMA = object({ questionId: id(), value: QA_VALUE_SCHEMA, comment: optional(answerText()) });
export const QA_OUTCOME_SCHEMA = oneOf([
  object({ kind: Type.Literal('submitted'), answers: Type.Array(QA_ANSWER_SCHEMA, { maxItems: QA_LIMITS.questions }),
    omittedQuestionIds: Type.Array(id(), { maxItems: QA_LIMITS.questions, uniqueItems: true }) }),
  object({ kind: Type.Literal('rejected'), feedback: optional(answerText()) }),
  object({ kind: Type.Literal('cancelled'), feedback: optional(answerText()) }),
] as const);
export const QA_RESPONSE_SCHEMA = object({ version: Type.Literal(1), resolutionId: Type.String({ minLength: 1, maxLength: 256 }),
  requestId: Type.String({ minLength: 1, maxLength: 1024 }), requestHash: Type.String({ pattern: '^[a-f0-9]{64}$' }), outcome: QA_OUTCOME_SCHEMA });

type ReadonlyWire<T> = T extends readonly (infer V)[] ? readonly ReadonlyWire<V>[]
  : T extends object ? { readonly [K in keyof T]: ReadonlyWire<T[K]> } : T;
export type QaOption = ReadonlyWire<Static<typeof QA_OPTION_SCHEMA>>;
export type QaQuestion = ReadonlyWire<Static<typeof QA_QUESTION_SCHEMA>>;
export type QaRequestWire = ReadonlyWire<Static<typeof QA_REQUEST_SCHEMA>>;
export type QaValue = ReadonlyWire<Static<typeof QA_VALUE_SCHEMA>>;
export type QaAnswer = ReadonlyWire<Static<typeof QA_ANSWER_SCHEMA>>;
export type QaOutcomeWire = ReadonlyWire<Static<typeof QA_OUTCOME_SCHEMA>>;
export type QaResponseV1 = ReadonlyWire<Static<typeof QA_RESPONSE_SCHEMA>>;

const ajv = new Ajv({ strict: true, allErrors: true, useDefaults: false, coerceTypes: false, removeAdditional: false });
/** Structural checks only; semantic validation is supplied by the facade's validators. */
export const qaRequestShape = ajv.compile<QaRequestWire>(QA_REQUEST_SCHEMA);
export const qaAnswerShape = ajv.compile<QaAnswer>(QA_ANSWER_SCHEMA);
export const qaOutcomeShape = ajv.compile<QaOutcomeWire>(QA_OUTCOME_SCHEMA);
export const qaResponseShape = ajv.compile<QaResponseV1>(QA_RESPONSE_SCHEMA);

/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { Ajv } from 'ajv';
import type { ValidateFunction } from 'ajv';
import schema from '../assets/wsl/wsl-v1.schema.json' with { type: 'json' };
import type { WslBindingV1, WslContextRefV1, WslEnvironmentObservation, WslSelectionV1 } from './wsl-environment.js';
import type { WslEnrollmentIntentV1 } from './wsl-enrollment.js';
import type { WslEvidenceV1, WslReleaseIdentityV1 } from './wsl-evidence.js';
import type { WslActivationGrantV1, WslAdmissionRefV1, WslQualificationGrantV1 } from './wsl-runtime-admission.js';

export interface WslV1Types {
 WslSelectionV1: WslSelectionV1;
 WslBindingV1: WslBindingV1;
 WslContextRefV1: WslContextRefV1;
 WslEnvironmentObservation: WslEnvironmentObservation;
 WslEnrollmentIntentV1: WslEnrollmentIntentV1;
 WslReleaseIdentityV1: WslReleaseIdentityV1;
 WslEvidenceV1: WslEvidenceV1;
 WslQualificationGrantV1: WslQualificationGrantV1;
 WslActivationGrantV1: WslActivationGrantV1;
 WslAdmissionRefV1: WslAdmissionRefV1;
}
export type WslV1Name = keyof WslV1Types;
export type WslCodecFailure = 'size' | 'utf8' | 'json' | 'depth' | 'duplicate-key' | 'unicode' | 'unsafe-integer' | 'schema';
export const WSL_JSON_MAX_BYTES = 64 * 1024;

/** Local decoding failure, not a gateway failure code or an availability observation. */
export class WslCodecError extends Error {
 constructor(readonly reason: WslCodecFailure) {
  super(`Invalid WSL V1 JSON: ${reason}`);
  this.name = 'WslCodecError';
 }
}
function refuse(reason: WslCodecFailure): never { throw new WslCodecError(reason); }
function freeze<T>(value: T): T {
 if (value !== null && typeof value === 'object') {
  for (const child of Object.values(value)) freeze(child);
  Object.freeze(value);
 }
 return value;
}
/** Portable draft-07 schema. Raw byte, duplicate-key and scalar checks are also required. */
export const WSL_V1_SCHEMA = freeze(schema);
const ajv = new Ajv({ strict: true, allErrors: false, coerceTypes: false, useDefaults: false, removeAdditional: false });
ajv.addSchema(WSL_V1_SCHEMA);
const validators = new Map<WslV1Name, ValidateFunction>();

function unicode(value: string): void {
 // for-of visits a valid surrogate pair as one code point, but leaves lone halves.
 for (const point of value) {
  const code = point.codePointAt(0)!;
  if (code >= 0xd800 && code <= 0xdfff) refuse('unicode');
 }
}

/** All numeric WSL fields are integers. Compare the lexical value before rounding. */
function integer(token: string): void {
 const value = Number(token);
 if (!Number.isSafeInteger(value)) refuse('unsafe-integer');
 const [mantissa = '', power = '0'] = token.toLowerCase().split('e');
 const fraction = mantissa.includes('.') ? mantissa.length - mantissa.indexOf('.') - 1 : 0;
 let digits = mantissa.replace(/[-.]/g, '').replace(/^0+/, '');
 if (!digits) return;
 const tail = digits.length - digits.replace(/0+$/, '').length;
 digits = digits.slice(0, digits.length - tail);
 const scale = Number(power) - fraction + tail;
 if (!Number.isSafeInteger(scale) || scale < 0 || digits.length + scale > 16
  || BigInt(digits) * 10n ** BigInt(scale) > BigInt(Number.MAX_SAFE_INTEGER)) refuse('unsafe-integer');
}

/** JSON.parse checks grammar; this second bounded pass checks lost lexical facts. */
function inspect(source: string): void {
 let offset = 0;
 const whitespace = () => { while (/[\x20\t\r\n]/.test(source[offset] ?? 'x')) offset++; };
 const string = (): string => {
  const start = offset++;
  while (source[offset] !== '"') {
   if (source[offset] === '\\') offset++;
   offset++;
  }
  const value = JSON.parse(source.slice(start, ++offset)) as string;
  unicode(value);
  return value;
 };
 const visit = (depth: number): void => {
  if (depth > 16) refuse('depth');
  whitespace();
  const token = source[offset];
  if (token === '"') { string(); return; }
  if (token === '{' || token === '[') {
   const end = token === '{' ? '}' : ']';
   const keys = new Set<string>();
   offset++; whitespace();
   while (source[offset] !== end) {
    if (token === '{') {
     const key = string();
     if (keys.has(key)) refuse('duplicate-key');
     keys.add(key); whitespace(); offset++; // colon, already grammar-checked
    }
    visit(depth + 1); whitespace();
    if (source[offset] === ',') { offset++; whitespace(); }
   }
   offset++;
   return;
  }
  const start = offset;
  while (offset < source.length && !/[\s,}\]]/.test(source[offset]!)) offset++;
  const literal = source.slice(start, offset);
  if (literal !== 'true' && literal !== 'false' && literal !== 'null') integer(literal);
 };
 visit(0);
}

/** Bounded lexical JSON checks shared by WSL data codecs; no schema or trust decision. */
export function parseWslJson(input: string | Uint8Array, maxBytes = WSL_JSON_MAX_BYTES): unknown {
 if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 1024 * 1024) refuse('size');
 let source: string;
 if (typeof input === 'string') {
  // Check JS scalars before UTF-8 replacement could disguise a lone surrogate.
  if (input.length === 0 || input.length > maxBytes) refuse('size');
  unicode(input);
  if (Buffer.byteLength(input, 'utf8') > maxBytes) refuse('size');
  source = input;
 } else {
  if (input.byteLength === 0 || input.byteLength > maxBytes) refuse('size');
  try { source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(input); }
  catch { return refuse('utf8'); }
 }
 let value: unknown;
 try { value = JSON.parse(source); }
 catch { return refuse('json'); }
 inspect(source);
 return freeze(value);
}

/** Decode data only. Real context, signatures, floors and qualification remain unverified. */
export function decodeWslV1<K extends WslV1Name>(name: K, input: string | Uint8Array): WslV1Types[K] {
 const value = parseWslJson(input);
 let validate = validators.get(name);
 if (validate === undefined) {
  // Runtime callers cannot use an arbitrary reference supplied as the type name.
  if (!Object.hasOwn(WSL_V1_SCHEMA.definitions, name)) refuse('schema');
  validate = ajv.compile({ $ref: `${WSL_V1_SCHEMA.$id}#/definitions/${name}` });
  validators.set(name, validate);
 }
 if (!validate(value)) refuse('schema');
 return freeze(value) as WslV1Types[K];
}

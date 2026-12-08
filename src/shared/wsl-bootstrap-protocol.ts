/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { canonicalJson } from '../design/corpus/canonical.js';
import { decodeWslV1, parseWslJson } from './wsl-codec.js';
import type { WslEnrollmentIntentV1 } from './wsl-enrollment.js';

/** Private installer protocol. These operations cannot carry application traffic,
 * commands, executable paths, release selections or a claimed admission result. */
export const WSL_BOOTSTRAP_OPERATIONS = ['observe', 'enroll', 'verify', 'qualify'] as const;
export type WslBootstrapOperation = typeof WSL_BOOTSTRAP_OPERATIONS[number];
export interface WslBootstrapRequestV1 {
 readonly version: 1;
 readonly operation: WslBootstrapOperation;
 readonly intent: WslEnrollmentIntentV1;
 /** Unverified external installer grant; policy/key/current trust belong to the owner. */
 readonly envelope: string;
}
export class WslBootstrapProtocolError extends Error {
 constructor() { super('Invalid fixed WSL bootstrap message'); this.name = 'WslBootstrapProtocolError'; }
}
const refuse = (): never => { throw new WslBootstrapProtocolError(); };
export function wslBootstrapRecord(value: unknown, keys: readonly string[]): Record<string, unknown> {
 if (!value || typeof value !== 'object' || Array.isArray(value)
  || Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) return refuse();
 return value as Record<string, unknown>;
}
export function decodeWslBootstrapRequest(input: string | Uint8Array): WslBootstrapRequestV1 {
 const value = wslBootstrapRecord(parseWslJson(input), ['version', 'operation', 'intent', 'envelope']);
 if (value['version'] !== 1 || !WSL_BOOTSTRAP_OPERATIONS.includes(value['operation'] as WslBootstrapOperation)
  || typeof value['envelope'] !== 'string' || !value['envelope'].length || Buffer.byteLength(value['envelope']) > 32768) return refuse();
 const intent = decodeWslV1('WslEnrollmentIntentV1', canonicalJson(value['intent']));
 if (value['operation'] === 'qualify' && intent.installationPurpose !== 'qualification') return refuse();
 return parseWslJson(canonicalJson({ ...value, intent })) as unknown as WslBootstrapRequestV1;
}

/** Separate header/data records preserve the existing 64KiB profile/observation
 * bound without JSON-string escaping or a larger, caller-selected frame size. */
export type WslBootstrapHostOperation = 'observe' | 'profile' | 'trust' | 'artifact';
export interface WslBootstrapHostHeaderV1 {
 readonly version: 1;
 readonly domain: 'wsl-s1-owner-request-v1';
 readonly sequence: number;
 readonly operation: WslBootstrapHostOperation | 'done';
}
const hostOperations: readonly string[] = ['observe', 'profile', 'trust', 'artifact', 'done'];
export function decodeWslBootstrapHeader(input: string | Uint8Array): WslBootstrapHostHeaderV1 {
 const value = wslBootstrapRecord(parseWslJson(input), ['version', 'domain', 'sequence', 'operation']);
 if (value['version'] !== 1 || value['domain'] !== 'wsl-s1-owner-request-v1'
  || !Number.isSafeInteger(value['sequence']) || (value['sequence'] as number) < 1 || (value['sequence'] as number) > 2048
  || !hostOperations.includes(value['operation'] as string)) return refuse();
 return value as unknown as WslBootstrapHostHeaderV1;
}

/** Bounded LF records, including byte bounds before UTF-8/JSON decoding. A
 * partial record or missing peer is never successful completion or absence. */
export async function* readWslBootstrapRecords(input: AsyncIterable<Uint8Array>): AsyncGenerator<unknown> {
 let remaining = Buffer.alloc(0);
 for await (const chunk of input) {
  if (!(chunk instanceof Uint8Array)) return refuse();
  let offset = 0;
  while (offset < chunk.byteLength) {
   const bytes = Buffer.from(chunk.buffer, chunk.byteOffset + offset, chunk.byteLength - offset);
   const newline = bytes.indexOf(10), length = newline < 0 ? bytes.length : newline;
   if (remaining.length + length > 65536) return refuse();
   remaining = Buffer.concat([remaining, bytes.subarray(0, length)]);
   offset += length;
   if (newline < 0) break;
   offset++;
   const record = parseWslJson(remaining);
   if (!Buffer.from(canonicalJson(record, 65536)).equals(remaining)) return refuse();
   remaining = Buffer.alloc(0);
   yield record;
  }
 }
 if (remaining.length) return refuse();
}

export interface WslBootstrapSink {
 write(bytes: Uint8Array, callback: (error?: Error | null) => void): unknown;
}
export async function writeWslBootstrapRecord(sink: WslBootstrapSink, value: unknown, signal?: AbortSignal): Promise<void> {
 signal?.throwIfAborted();
 const bytes = Buffer.from(canonicalJson(value, 65536) + '\n');
 await new Promise<void>((resolve, reject) => { sink.write(bytes, error => error ? reject(error) : resolve()); });
 signal?.throwIfAborted();
}

/** Owned by the fixed Linux tool; the native parent admits this private stream
 * only after authenticated bundle/runtime preparation. Never an arbitrary relay. */
export class WslBootstrapHostChannel {
 private readonly records: AsyncIterator<unknown>;
 private sequence = 0;
 private busy = false;
 constructor(input: AsyncIterable<Uint8Array>, private readonly output: WslBootstrapSink) {
  this.records = readWslBootstrapRecords(input)[Symbol.asyncIterator]();
 }
 async next(): Promise<unknown> {
  const result = await this.records.next();
  if (result.done) return refuse();
  return result.value;
 }
 async call(operation: WslBootstrapHostOperation, payload: unknown = null, signal?: AbortSignal): Promise<unknown> {
  if (this.busy || !hostOperations.includes(operation) || operation === ('done' as string) || this.sequence >= 2048) return refuse();
  this.busy = true;
  try {
   const sequence = ++this.sequence;
   await writeWslBootstrapRecord(this.output, { version: 1, domain: 'wsl-s1-owner-request-v1', sequence, operation }, signal);
   await writeWslBootstrapRecord(this.output, payload, signal);
   const header = wslBootstrapRecord(await this.next(), ['version', 'domain', 'sequence', 'operation', 'status']);
   const value = await this.next();
   if (header['version'] !== 1 || header['domain'] !== 'wsl-s1-owner-reply-v1' || header['sequence'] !== sequence
    || header['operation'] !== operation || header['status'] !== 'ok') return refuse();
   signal?.throwIfAborted(); return value;
  } finally { this.busy = false; }
 }
 async finish(value: unknown): Promise<void> {
  if (this.busy || this.sequence >= 2048) return refuse();
  this.busy = true;
  await writeWslBootstrapRecord(this.output, { version: 1, domain: 'wsl-s1-owner-request-v1', sequence: ++this.sequence, operation: 'done' });
  await writeWslBootstrapRecord(this.output, value);
 }
}

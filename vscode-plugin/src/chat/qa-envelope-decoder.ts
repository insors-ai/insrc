/** Opt-in assistant-text parser. Candidates grant no UI, tool or continuation authority. */
import { createHash } from 'node:crypto';
import { Ajv } from 'ajv';
import { QA_LIMITS, QaRequestV1 } from '../../../src/shared/chat-qa.js';
import type { QaRequestV1 as Request } from '../../../src/shared/chat-qa.js';

export interface QaSourcePosition { readonly turnId: string; readonly generation: number; readonly offset: number }
interface Fence { kind: '`' | '~'; length: number }
interface LineScan { indent: number; kind: '' | '`' | '~'; length: number; tail: boolean; whitespace: boolean; backtick: boolean; invalid: boolean }
export interface QaDecoderCheckpoint {
  readonly version: 1;
  readonly position: QaSourcePosition;
  readonly mode: 'plain' | 'body' | 'discard' | 'disabled';
  readonly ordinary: Fence | null;
  readonly line: string;
  readonly overflow: boolean;
  readonly scan: LineScan;
  readonly body: string;
  readonly bodyBytes: number;
  readonly surrogate: string;
  readonly emitted: string | null;
  readonly ended: boolean;
}
export type QaDecoded = { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'candidate'; readonly requestId: string; readonly request: Request; readonly canonical: string }
  | { readonly kind: 'diagnostic'; readonly code: string; readonly message: string; readonly preview?: string | undefined };
const LINE_LIMIT = 1024;
// The required LF/CRLF before the closing fence is framing, not JSON payload.
// Retain at most two extra bytes until the next line proves it is the close.
const BODY_LIMIT = QA_LIMITS.payloadBytes + 2;
const encoder = new TextEncoder();
const freshScan = (): LineScan => ({ indent: 0, kind: '', length: 0, tail: false, whitespace: true, backtick: false, invalid: false });
function scanChar(s: LineScan, c: string): void {
  if (s.invalid) return;
  if (!s.kind) {
    if (c === ' ' && s.indent < 3) { s.indent++; return; }
    if (c === '`' || c === '~') { s.kind = c; s.length = 1; return; }
    s.invalid = true; return;
  }
  if (!s.tail && c === s.kind) { s.length++; return; }
  s.tail = true;
  if (!/^[ \t\r]$/.test(c)) s.whitespace = false;
  if (c === '`') s.backtick = true;
}
const obj = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) });
const integer = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
const bool = { type: 'boolean' };
const positionSchema = obj({ turnId: { type: 'string', minLength: 1, maxLength: 1024 }, generation: integer, offset: integer });
const checkpointSchema = obj({ version: { const: 1 }, position: positionSchema,
  mode: { enum: ['plain', 'body', 'discard', 'disabled'] }, ordinary: { anyOf: [{ type: 'null' }, obj({ kind: { enum: ['`', '~'] }, length: { ...integer, minimum: 3 } })] },
  line: { type: 'string', maxLength: LINE_LIMIT }, overflow: bool,
  scan: obj({ indent: { type: 'integer', minimum: 0, maximum: 3 }, kind: { enum: ['', '`', '~'] }, length: integer, tail: bool, whitespace: bool, backtick: bool, invalid: bool }),
  body: { type: 'string', maxLength: BODY_LIMIT }, bodyBytes: { ...integer, maximum: BODY_LIMIT },
  surrogate: { type: 'string', maxLength: 1 }, emitted: { anyOf: [{ type: 'null' }, { type: 'string', pattern: '^[a-f0-9]{64}$' }] }, ended: bool });
const ajv = new Ajv({ strict: true });
const checkpointShape = ajv.compile<QaDecoderCheckpoint>(checkpointSchema);
const positionShape = ajv.compile<QaSourcePosition>(positionSchema);
const samePosition = (a: QaSourcePosition, b: QaSourcePosition) => a.turnId === b.turnId && a.generation === b.generation && a.offset === b.offset;
function copyCheckpoint(input: unknown): unknown {
  let remaining = QA_LIMITS.payloadBytes + 16384;
  const visit = (v: unknown, depth: number): unknown => {
    if (depth > 6) throw new Error();
    if (typeof v === 'string') { remaining -= v.length; if (remaining < 0) throw new Error(); return v; }
    if (v === null || typeof v === 'boolean' || typeof v === 'number' && Number.isFinite(v)) return v;
    if (!v || typeof v !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(v))) throw new Error();
    const keys = Reflect.ownKeys(v); if (keys.length > 32) throw new Error();
    const result: Record<string, unknown> = Object.create(null);
    for (const k of keys) {
      const p = Object.getOwnPropertyDescriptor(v, k);
      if (typeof k !== 'string' || !p?.enumerable || !('value' in p)) throw new Error();
      result[k] = visit(p.value, depth + 1);
    }
    return result;
  };
  try { return visit(input, 0); } catch { return undefined; }
}

/** Internal reference parser. Snapshots are accepted only at their exact native-output cursor. */
export class QaEnvelopeDecoder {
  private state: { -readonly [K in Exclude<keyof QaDecoderCheckpoint, 'position'>]: QaDecoderCheckpoint[K] };
  private checkpointError = false;
  private source: QaSourcePosition;
  constructor(position: QaSourcePosition, checkpoint?: unknown) {
    if (!positionShape(position)) throw new Error('Invalid Q&A source position.');
    this.source = { ...position };
    this.state = { version: 1, mode: 'plain', ordinary: null, line: '', overflow: false, scan: freshScan(), body: '', bodyBytes: 0, surrogate: '', emitted: null, ended: false };
    if (checkpoint !== undefined) {
      // JSON checkpoints only; do not execute accessors or toJSON on untrusted input.
      const safe = copyCheckpoint(checkpoint);
      if (!checkpointShape(safe) || !samePosition(safe.position, position) || !this.validCheckpoint(safe)) {
        this.state = { ...this.state, mode: 'disabled' }; this.checkpointError = true;
      } else {
        const { position: _position, ...state } = safe;
        this.state = state;
      }
    }
  }
  private validCheckpoint(s: QaDecoderCheckpoint): boolean {
    if (encoder.encode(s.body).length !== s.bodyBytes || s.line.length > LINE_LIMIT || s.overflow && s.line !== '') return false;
    if (s.mode !== 'body' && (s.body !== '' || s.bodyBytes !== 0)) return false;
    if (s.mode !== 'plain' && s.ordinary !== null || s.surrogate !== '' && !/^[\uD800-\uDBFF]$/.test(s.surrogate)) return false;
    if (!s.overflow) {
      const scan = freshScan(); for (const c of s.line) scanChar(scan, c);
      if ((Object.keys(scan) as (keyof LineScan)[]).some(k => scan[k] !== s.scan[k])) return false;
    }
    return s.scan.length <= s.position.offset && (!s.ordinary || s.ordinary.length <= s.position.offset);
  }
  checkpoint(position: QaSourcePosition = this.source): QaDecoderCheckpoint {
    if (!positionShape(position) || !samePosition(position, this.source)) throw new Error('Q&A checkpoint source mismatch.');
    return structuredClone({ ...this.state, position });
  }
  /** With no native cursor, count UTF-8 assistant source bytes. A host supplying a native
   * cursor must do so while feeding that source frame, never while exporting a checkpoint. */
  push(input: string, nativePosition?: QaSourcePosition): QaDecoded[] {
    const out: QaDecoded[] = [];
    const consumedBytes = encoder.encode(this.state.surrogate + input).length - encoder.encode(this.state.surrogate).length;
    const next = nativePosition ?? { ...this.source, offset: this.source.offset + consumedBytes };
    if (!positionShape(next) || next.turnId !== this.source.turnId || next.generation !== this.source.generation || next.offset < this.source.offset + consumedBytes) {
      this.state = { ...this.state, mode: 'disabled', ordinary: null, line: '', body: '', bodyBytes: 0, surrogate: '' };
      this.checkpointError = true;
    } else this.source = { ...next };
    if (this.state.ended) return out;
    if (this.checkpointError) { out.push(this.diagnostic('checkpoint-invalid', 'Q&A checkpoint does not match this output cursor.')); this.checkpointError = false; }
    if (this.state.mode === 'disabled') { if (input) out.push({ kind: 'text', text: input }); return out; }
    let text = this.state.surrogate + input; this.state.surrogate = '';
    if (text && /[\uD800-\uDBFF]/.test(text.at(-1)!)) { this.state.surrogate = text.at(-1)!; text = text.slice(0, -1); }
    this.consume(text, out);
    return out;
  }
  finish(): QaDecoded[] {
    const out: QaDecoded[] = [];
    if (this.checkpointError) { out.push(this.diagnostic('checkpoint-invalid', 'Q&A checkpoint does not match this output cursor.')); this.checkpointError = false; }
    if (this.state.ended) return out;
    this.consume(this.state.surrogate, out); this.state.surrogate = '';
    if (this.state.line || this.state.overflow) this.finishLine('', true, out);
    if (this.state.mode === 'body') out.push(this.diagnostic('truncated', 'Q&A envelope ended before its closing delimiter.', this.state.body));
    this.state.body = ''; this.state.bodyBytes = 0; this.state.ended = true;
    return out;
  }
  private consume(text: string, out: QaDecoded[]): void {
    for (const c of text) {
      if (c === '\n') { this.finishLine('\n', false, out); continue; }
      scanChar(this.state.scan, c);
      if (this.state.overflow) { this.content(c, out); continue; }
      this.state.line += c;
      if (this.state.line.length >= LINE_LIMIT || this.state.mode === 'plain' && this.state.scan.invalid) {
        this.content(this.state.line, out); this.state.line = ''; this.state.overflow = true;
      }
    }
  }
  private content(text: string, out: QaDecoded[]): void {
    if (this.state.mode === 'plain') {
      const last = out.at(-1);
      if (last?.kind === 'text') out[out.length - 1] = { kind: 'text', text: last.text + text };
      else if (text) out.push({ kind: 'text', text });
    } else if (this.state.mode === 'body') {
      const count = encoder.encode(text).length;
      if (this.state.bodyBytes + count > BODY_LIMIT) {
        out.push(this.diagnostic('size-limit', 'Q&A envelope exceeds its UTF-8 byte limit.', this.state.body));
        this.state.body = ''; this.state.bodyBytes = 0; this.state.mode = 'discard';
      } else { this.state.body += text; this.state.bodyBytes += count; }
    }
  }
  private finishLine(newline: string, eof: boolean, out: QaDecoded[]): void {
    const s = this.state, line = newline && s.line.endsWith('\r') ? s.line.slice(0, -1) : s.line;
    const scan = s.scan, isFence = !scan.invalid && scan.length >= 3;
    if (s.mode === 'plain') {
      if (s.ordinary) {
        this.content(s.line + newline, out);
        if (isFence && scan.kind === s.ordinary.kind && scan.length >= s.ordinary.length && scan.whitespace) s.ordinary = null;
      } else if (!s.overflow && line === '```insrc:qa' && !eof) s.mode = 'body';
      else {
        this.content(s.line + newline, out);
        if (isFence && (scan.kind !== '`' || !scan.backtick)) s.ordinary = { kind: scan.kind as '`' | '~', length: scan.length };
      }
    } else if (s.mode === 'body' || s.mode === 'discard') {
      if (!s.overflow && line === '```') {
        if (s.mode === 'body') this.complete(out);
        s.mode = 'plain'; s.body = ''; s.bodyBytes = 0;
      } else this.content(s.line + newline, out);
    }
    s.line = ''; s.overflow = false; s.scan = freshScan();
  }
  private complete(out: QaDecoded[]): void {
    const body = this.state.body.replace(/\r?\n$/, '');
    if (encoder.encode(body).length > QA_LIMITS.payloadBytes) {
      out.push(this.diagnostic('size-limit', 'Q&A envelope exceeds its UTF-8 byte limit.', body));
      return;
    }
    let input: unknown;
    try { input = JSON.parse(body); } catch { out.push(this.diagnostic('invalid-json', 'Q&A envelope is not valid JSON.', body)); return; }
    const checked = QaRequestV1.validate(input);
    if (!checked.ok) { out.push(this.diagnostic(checked.issues[0]?.code ?? 'invalid-request', 'Q&A request does not match the supported contract.', this.state.body)); return; }
    const canonical = QaRequestV1.canonical(checked.value), fingerprint = createHash('sha256').update(canonical).digest('hex');
    if (this.state.emitted !== null) {
      if (this.state.emitted !== fingerprint) out.push(this.diagnostic('multiple-groups', 'Only one Q&A group is supported per producing turn.'));
      return;
    }
    this.state.emitted = fingerprint;
    out.push({ kind: 'candidate', requestId: checked.value.id, request: checked.value, canonical });
  }
  private diagnostic(code: string, message: string, source?: string): QaDecoded {
    return { kind: 'diagnostic', code, message, ...(source ? { preview: [...source.slice(0, 512)].slice(0, 256).join('') } : {}) };
  }
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QaEnvelopeDecoder } from '../qa-envelope-decoder.js';
import type { QaDecoded, QaDecoderCheckpoint } from '../qa-envelope-decoder.js';
import { QA_LIMITS, QaRequestV1 } from '../../../../src/shared/chat-qa.js';

const request = { version: 1, id: 'decide', title: 'Café 😀', questions: [{ id: 'q', type: 'boolean', title: 'Proceed?', prompt: 'e\u0301\r\n', required: true, feedback: 'comment' }] };
const envelope = (r: unknown = request, eol = '\n') => '```insrc:qa' + eol + JSON.stringify(r) + eol + '```';
const byteLength = (text: string) => new TextEncoder().encode(text).length;
const position = (offset = 0) => ({ turnId: 'turn', generation: 2, offset });
const comparable = (events: QaDecoded[]) => ({ text: events.filter(e => e.kind === 'text').map(e => e.text).join(''), other: events.filter(e => e.kind !== 'text') });
function decode(text: string) { const d = new QaEnvelopeDecoder(position()); return { decoder: d, events: [...d.push(text), ...d.finish()] }; }

test('every chunk split and checkpoint restore produces equivalent request candidates', () => {
  assert.equal(comparable(new QaEnvelopeDecoder(position()).push('Hello')).text, 'Hello');
  for (const eol of ['\n', '\r\n']) {
    const text = 'Before 😀' + eol + envelope(request, eol) + eol + 'After';
    const baseline = decode(text);
    assert.equal(baseline.events.filter(e => e.kind === 'candidate').length, 1);
    assert.equal(comparable(baseline.events).text, 'Before 😀' + eol + 'After');
    for (let i = 0; i <= text.length; i++) {
      let d = new QaEnvelopeDecoder(position());
      const events = d.push(text.slice(0, i));
      const checkpoint = JSON.parse(JSON.stringify(d.checkpoint(position(byteLength(text.slice(0, i))))));
      d = new QaEnvelopeDecoder(position(byteLength(text.slice(0, i))), checkpoint);
      events.push(...d.push(text.slice(i)), ...d.finish());
      assert.deepEqual(comparable(events), comparable(baseline.events), `split ${i}`);
      assert.deepEqual(d.checkpoint(position(byteLength(text))), baseline.decoder.checkpoint(position(byteLength(text))));
    }
    let d = new QaEnvelopeDecoder(position()); const events: QaDecoded[] = [];
    for (let i = 0; i < text.length; i++) { events.push(...d.push(text[i]!)); d = new QaEnvelopeDecoder(position(byteLength(text.slice(0, i + 1))), JSON.parse(JSON.stringify(d.checkpoint(position(byteLength(text.slice(0, i + 1))))))); }
    events.push(...d.finish()); assert.deepEqual(comparable(events), comparable(baseline.events));
  }
  const d = new QaEnvelopeDecoder(position()); d.push('```insrc:qa\n'); const cp = d.checkpoint(position(12));
  assert.throws(() => d.checkpoint(position(0)), /source mismatch/);
  assert.throws(() => d.checkpoint(position(13)), /source mismatch/);
  const incorrectlyPositioned = new QaEnvelopeDecoder(position());
  assert.ok(incorrectlyPositioned.push('```insrc:qa\n', position(0)).some(e => e.kind === 'diagnostic'));
  assert.equal(incorrectlyPositioned.push(JSON.stringify(request) + '\n```').filter(e => e.kind === 'candidate').length, 0);
  for (const badPosition of [{ ...position(12), turnId: 'other' }, { ...position(12), generation: 3 }, position(10)]) {
    const restored = new QaEnvelopeDecoder(badPosition, cp); const events = [...restored.push(envelope()), ...restored.finish()];
    assert.equal(events.filter(e => e.kind === 'candidate').length, 0); assert.ok(events.some(e => e.kind === 'diagnostic' && e.code === 'checkpoint-invalid'));
  }
  let invoked = false;
  const corrupt = { ...cp, scan: { ...cp.scan, get length() { invoked = true; return 0; } } };
  const events = new QaEnvelopeDecoder(position(12), corrupt).push(envelope());
  assert.equal(invoked, false); assert.ok(events.some(e => e.kind === 'diagnostic'));
  for (const bad of [{ ...cp, version: 2 }, { ...cp, bodyBytes: 3 }, { ...cp, extra: true }, { ...cp, line: 'x'.repeat(1025) }, { ...cp, scan: { ...cp.scan, length: 1000 } }]) {
    assert.ok(new QaEnvelopeDecoder(position(12), bad).push(envelope()).some(e => e.kind === 'diagnostic'));
  }
});

test('quoted nested malformed and truncated envelopes remain nonactionable', () => {
  const example = envelope() + '\n';
  const plain = [example.split('\n').map(l => '> ' + l).join('\n'), example.split('\n').map(l => '  ' + l).join('\n'), '- ' + example.replaceAll('\n', '\n  '),
    '````markdown\n' + example + '````\n', '~~~\n' + example + '~~~\n', '```other\n' + example + '```\n',
    '```insrc:qa suffix\n{}\n```', '````insrc:qa\n{}\n````', '```insrc:qa'];
  for (const text of plain) { const events = decode(text).events; assert.equal(events.filter(e => e.kind === 'candidate').length, 0, text); assert.equal(comparable(events).text, text); }
  for (const text of [envelope({ ...request, version: 2 }), '```insrc:qa\n{bad}\n```', '```insrc:qa\n' + JSON.stringify(request), '```insrc:qa\n' + JSON.stringify(request) + '\n```suffix', envelope() + '\r']) {
    const events = decode(text).events; assert.equal(events.filter(e => e.kind === 'candidate').length, 0); assert.ok(events.some(e => e.kind === 'diagnostic')); assert.equal(comparable(events).text, '');
  }
  const injected = '```insrc:qa\n{"x":"```insrc:select\\n{}"}\n```';
  assert.equal(comparable(decode(injected).events).text, '');
  const ended = decode('```insrc:qa\n{}').decoder; assert.deepEqual(ended.finish(), []);
});

test('oversized bodies lines and replay bookkeeping stay bounded', () => {
  const d = new QaEnvelopeDecoder(position()); const events: QaDecoded[] = [];
  events.push(...d.push('```insrc:qa\n'));
  let offset = 12;
  for (let i = 0; i < 400; i++) {
    events.push(...d.push('é'.repeat(1000))); offset += 2000;
    const cp = d.checkpoint(position(offset)); assert.ok(cp.line.length <= 1024); assert.ok(cp.bodyBytes <= QA_LIMITS.payloadBytes + 2); assert.ok(cp.body.length <= QA_LIMITS.payloadBytes + 2);
  }
  assert.equal(events.filter(e => e.kind === 'diagnostic' && e.code === 'size-limit').length, 1);
  events.push(...d.push('\n```\n' + envelope() + '\n'), ...d.finish());
  assert.equal(events.filter(e => e.kind === 'candidate').length, 1);
  const longPlain = 'x'.repeat(300000) + '\n' + envelope(); assert.equal(comparable(decode(longPlain).events).text, 'x'.repeat(300000) + '\n');
  const hugeFence = '`'.repeat(5000); const nested = hugeFence + '\n' + envelope() + '\n' + hugeFence + '\n';
  assert.equal(comparable(decode(nested).events).text, nested);
  const replay = new QaEnvelopeDecoder(position()); const first = replay.push(envelope() + '\n');
  assert.equal(first.filter(e => e.kind === 'candidate').length, 1);
  const checkpoint = replay.checkpoint(); assert.match(checkpoint.emitted!, /^[a-f0-9]{64}$/);
  const resumed = new QaEnvelopeDecoder(checkpoint.position, checkpoint);
  assert.equal(resumed.push(envelope() + '\n').filter(e => e.kind === 'candidate').length, 0);
  for (let i = 0; i < 100; i++) {
    const result = resumed.push(envelope({ ...request, id: 'other' + i }) + '\n');
    assert.equal(result.filter(e => e.kind === 'candidate').length, 0); assert.ok(result.some(e => e.kind === 'diagnostic' && e.code === 'multiple-groups'));
    assert.equal(resumed.checkpoint().emitted, checkpoint.emitted);
  }
  const prose = resumed.push('identical\nidentical\n'); assert.equal(comparable(prose).text, 'identical\nidentical\n');
  const snapshot = resumed.checkpoint() as QaDecoderCheckpoint;
  assert.ok(JSON.stringify(snapshot).length < 2000);
});

test('maximum payload survives LF CRLF framing and checkpoint restoration without expanding JSON limits', () => {
  const r = { version: 1, id: 'maximum', title: 'Group', description: '', questions: Array.from({ length: 31 }, (_, i) => ({
    id: 'q' + i, type: 'text' as const, title: 'Text', prompt: 'x'.repeat(QA_LIMITS.promptBytes), required: false,
  })) };
  r.description = 'x'.repeat(QA_LIMITS.payloadBytes - byteLength(QaRequestV1.canonical(r)));
  const canonical = QaRequestV1.canonical(r);
  assert.equal(byteLength(canonical), QA_LIMITS.payloadBytes);
  assert.ok(QaRequestV1.validate(r).ok);
  for (const eol of ['\n', '\r\n']) {
    const opening = '```insrc:qa' + eol, prefix = opening + canonical + eol;
    for (const ending of ['', eol]) {
      const text = prefix + '```' + ending;
      const baseline = decode(text);
      const candidates = baseline.events.filter(e => e.kind === 'candidate');
      assert.equal(candidates.length, 1); assert.equal(candidates[0]!.canonical, canonical);
      assert.equal(baseline.events.some(e => e.kind === 'diagnostic'), false);
      for (const split of new Set([opening.length + 1023, prefix.length - eol.length, prefix.length - 1, prefix.length, prefix.length + 2])) {
        let d = new QaEnvelopeDecoder(position());
        const events = d.push(text.slice(0, split)), cp = d.checkpoint();
        assert.ok(cp.bodyBytes <= QA_LIMITS.payloadBytes + 2);
        d = new QaEnvelopeDecoder(cp.position, JSON.parse(JSON.stringify(cp)));
        events.push(...d.push(text.slice(split)), ...d.finish());
        assert.deepEqual(comparable(events), comparable(baseline.events), `${JSON.stringify(eol)}/${ending.length}/${split}`);
      }
    }
    // Extra JSON whitespace is payload, not framing: it cannot use the two-byte reserve.
    for (const extra of [' ', '   ']) {
      const events = decode(opening + extra + canonical + eol + '```' + eol + 'After').events;
      assert.equal(events.some(e => e.kind === 'candidate'), false);
      assert.equal(events.filter(e => e.kind === 'diagnostic' && e.code === 'size-limit').length, 1);
      assert.equal(comparable(events).text, 'After');
    }
  }
  assert.equal(QaRequestV1.validate({ ...r, description: r.description + 'x' }).ok, false);
});

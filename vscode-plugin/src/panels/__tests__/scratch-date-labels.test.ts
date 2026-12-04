import test from 'node:test';
import assert from 'node:assert/strict';
import { createScratchBackgroundCodec } from '../scratch-markdown-codec.js';
import { scanScratchDated } from '../scratch-dated-model.js';
import { currentScratchDateLabels, formatScratchDateLabel, scanScratchDateLabels, scratchDateLabelAt } from '../scratch-date-labels.js';
import { DATED_SEAMS_SOURCE } from './fixtures/scratch-dated-seams-source.js';

const events = new EventTarget();
Object.assign(globalThis, { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events) });
const codec = await createScratchBackgroundCodec();
function consume<T>(scan: Generator<void, T, void>): T {
  for (;;) { const result = scan.next(); if (result.done) return result.value; }
}
const shapeOf = (source: string) => consume(scanScratchDated(codec.parse(source)));

test('ScratchDateLabelFormat: exact English labels preserve original wall time across host timezones', () => {
  const previous = process.env['TZ'];
  try {
    for (const timezone of ['UTC', 'Pacific/Honolulu', 'Pacific/Kiritimati', 'Asia/Kolkata']) {
      process.env['TZ'] = timezone;
      assert.equal(formatScratchDateLabel('2026-12-04', 'day'), '04, December 2026');
      assert.equal(formatScratchDateLabel('2026-12-04T14:50:59.999+05:30', 'entry'), '04, December 2026 14:50');
      assert.equal(formatScratchDateLabel('2026-12-31T23:59:59.999-14:00', 'entry'), '31, December 2026 23:59');
      assert.equal(formatScratchDateLabel('0000-02-29T00:00:00.000+14:00', 'entry'), '29, February 0000 00:00');
      assert.equal(formatScratchDateLabel('0099-01-01T00:01:00.000-00:00', 'entry'), '01, January 0099 00:01');
      assert.equal(formatScratchDateLabel('9999-12-31T23:59:59.999+00:00', 'entry'), '31, December 9999 23:59');
    }
  } finally { if (previous === undefined) delete process.env['TZ']; else process.env['TZ'] = previous; }
});

test('ScratchDateLabelFormat: reuse canonical grammar and reject invalid calendar precision and offsets', () => {
  for (const value of ['', '2026-1-01', '1900-02-29', '2026-04-31', '2026-00-01', '2026-12-00', '2026-12-32', '2026-12-04 ']) {
    assert.equal(formatScratchDateLabel(value, 'day'), undefined, value);
  }
  for (const value of ['2026-02-29T14:50:00.000+05:30', '2026-12-04T24:00:00.000+00:00', '2026-12-04T14:60:00.000+00:00',
    '2026-12-04T14:50:60.000+00:00', '2026-12-04T14:50:00.000+14:01', '2026-12-04T14:50:00.000+15:00',
    '2026-12-04T14:50:00.000Z', '2026-12-04T14:50:00.00+00:00', '2026-12-04']) {
    assert.equal(formatScratchDateLabel(value, 'entry'), undefined, value);
  }
  assert.equal(formatScratchDateLabel('2000-02-29', 'day'), '29, February 2000');
  assert.equal(formatScratchDateLabel('2026-12-04T14:50:00.000+00:00', 'day'), undefined);
});

test('ScratchDateLabelProjection: exact immutable header ownership leaves configured source unchanged', () => {
  const shape = shapeOf(DATED_SEAMS_SOURCE), document = shape.document, before = codec.serialize(document);
  assert.equal(shape.kind, 'dated');
  const projection = consume(scanScratchDateLabels(document, shape, 1)); assert.ok(projection);
  assert.equal(currentScratchDateLabels(document, projection), true);
  assert.equal(projection.labels.length, 5); assert.equal(projection.generation, 1);
  assert.equal(Object.isFrozen(projection), true); assert.equal(Object.isFrozen(projection.labels), true);
  for (const label of projection.labels) {
    assert.equal(Object.isFrozen(label), true);
    assert.equal(document.nodeAt(label.nodePosition)?.textContent, label.sourceText);
    assert.equal(document.textBetween(label.sourceFrom, label.sourceTo), label.sourceText);
    assert.equal(scratchDateLabelAt(projection, label.nodePosition), label);
    assert.equal(scratchDateLabelAt(projection, label.sourceFrom), label);
    assert.equal(scratchDateLabelAt(projection, label.sourceTo), label);
    assert.notEqual(scratchDateLabelAt(projection, label.sourceTo + 1), label);
  }
  assert.equal(codec.serialize(document), before);
  const replacement = codec.parse(before);
  assert.equal(currentScratchDateLabels(replacement, projection), false, 'equal text is not equal document identity');
  assert.equal(currentScratchDateLabels(document, { ...projection }), false, 'foreign table cannot acquire ownership');
  assert.equal(scratchDateLabelAt(projection, -1), undefined);
  assert.equal(scratchDateLabelAt(projection, document.content.size), undefined);
  assert.equal(scratchDateLabelAt(projection, 1.5), undefined);
});

test('ScratchDateLabelProjection: duplicate visible minutes stay distinct and literal examples stay literal', () => {
  const source = '# Notes\n\n## 2026-12-04\n\n### 2026-12-04T14:50:59.999+05:30\n\nBody.\n\n### 2026-12-04T14:50:00.000+05:30\n\n> ## 2026-12-03\n\n```md\n## 2026-12-02\n```\n\n## Undated\n\n## 2026-12-01\n\n### 2026-12-01T00:00:00.000+00:00\n';
  const shape = shapeOf(source), before = codec.serialize(shape.document);
  const projection = consume(scanScratchDateLabels(shape.document, shape, 7)); assert.ok(projection);
  assert.equal(projection.labels.length, 3);
  const entries = projection.labels.filter(label => label.kind === 'entry');
  assert.deepEqual(entries.map(label => label.text), ['04, December 2026 14:50', '04, December 2026 14:50']);
  assert.notEqual(entries[0]?.nodePosition, entries[1]?.nodePosition);
  assert.notEqual(entries[0]?.sourceText, entries[1]?.sourceText);
  assert.equal(codec.serialize(shape.document), before);
  const scan = scanScratchDateLabels(shape.document, shape, 8, projection);
  assert.deepEqual(scan.next(), { value: projection, done: true }, 'equivalent presentation rebuild keeps generation without a scan');
});

test('ScratchDateLabelProjection: cancellation stale shapes and invalid ownership never publish labels', () => {
  const shape = shapeOf(DATED_SEAMS_SOURCE); assert.equal(shape.kind, 'dated'); if (shape.kind !== 'dated') throw Error('fixture');
  const document = shape.document, before = codec.serialize(document);
  const scan = scanScratchDateLabels(document, shape, 1); assert.deepEqual(scan.next(), { value: undefined, done: false });
  assert.deepEqual(scan.return(undefined), { value: undefined, done: true });
  for (const generation of [0, -1, NaN, 1.5]) assert.equal(consume(scanScratchDateLabels(document, shape, generation)), undefined);
  assert.equal(consume(scanScratchDateLabels(codec.parse(before), shape, 1)), undefined);
  for (const source of ['# Legacy\n\nBody\n', DATED_SEAMS_SOURCE.replace('2026-11-30', '2026-12-01')]) {
    const other = shapeOf(source); assert.equal(consume(scanScratchDateLabels(other.document, other, 1)), undefined);
  }
  const badDay = { ...shape.days[0]!, from: shape.days[0]!.from + 1 };
  assert.equal(consume(scanScratchDateLabels(document, { ...shape, days: [badDay] }, 1)), undefined);
  const projection = consume(scanScratchDateLabels(document, shape, 3)); assert.ok(projection);
  const newShape = shapeOf(before);
  assert.equal(consume(scanScratchDateLabels(newShape.document, newShape, 3, projection)), undefined);
  assert.ok(consume(scanScratchDateLabels(newShape.document, newShape, 4, projection)));
  assert.equal(codec.serialize(document), before);
});

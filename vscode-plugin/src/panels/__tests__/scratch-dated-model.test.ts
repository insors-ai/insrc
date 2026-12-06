import test from 'node:test';
import assert from 'node:assert/strict';
import { createScratchBackgroundCodec } from '../scratch-markdown-codec.js';
import { validScratchDatedDay, parseScratchDatedStamp, captureScratchDatedStamp, compareScratchDatedStamps, scanScratchDated } from '../scratch-dated-model.js';
import { DATED_SEAMS_SOURCE } from './fixtures/scratch-dated-seams-source.js';
// Same standard worker globals used by the existing configured-codec tests.
const events = new EventTarget();
Object.assign(globalThis, { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events) });
const codec = await createScratchBackgroundCodec();
const inspect = (source: string) => {
  const document = codec.parse(source), original = codec.serialize(document), scan = scanScratchDated(document);
  for (;;) { const next = scan.next(); if (next.done) { assert.equal(next.value.document, document); assert.equal(codec.serialize(document), original); return next.value; } }
};
const block = (day = '2026-12-01', stamp = '2026-12-01T20:15:00.000+05:30', body = 'Body.') => `## ${day}\n\n### ${stamp}\n\n${body}\n`;

test('dated grammar validates exact Gregorian dates times offsets and four digit years without normalization', () => {
  for (const day of ['0000-02-29', '0099-12-31', '2000-02-29', '2024-02-29', '2026-12-01', '9999-12-31']) assert.equal(validScratchDatedDay(day), true, day);
  for (const day of ['1900-02-29', '2026-02-29', '2026-04-31', '2026-00-01', '2026-13-01', '2026-01-00', '2026-1-01', '2026-01-01 ', '２０２６-01-01']) assert.equal(validScratchDatedDay(day), false, day);
  for (const text of ['0000-02-29T00:00:00.000+00:00', '0099-12-31T23:59:59.999+00:00', '2026-12-01T20:15:00.000+14:00', '2026-12-01T20:15:00.000-14:00', '2026-12-01T20:15:00.000-00:00']) assert.ok(parseScratchDatedStamp(text), text);
  for (const text of ['2026-02-29T12:00:00.000+00:00', '2026-12-01T24:00:00.000+00:00', '2026-12-01T23:60:00.000+00:00', '2026-12-01T23:59:60.000+00:00', '2026-12-01T00:00:00.000+14:01', '2026-12-01T00:00:00.000+15:00', '2026-12-01T00:00:00.000+00:60', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.00+00:00', '2026-12-01T00:00:00.000+0000']) assert.equal(parseScratchDatedStamp(text), undefined, text);
  const early = parseScratchDatedStamp('0099-12-31T23:59:59.999+00:00')!;
  assert.equal(new Date(early.epochMs).getUTCFullYear(), 99);
  const stamp = parseScratchDatedStamp('2026-12-01T20:15:00.123+05:30')!;
  assert.equal(stamp.epochMs, Date.UTC(2026, 11, 1, 14, 45, 0, 123)); assert.equal(stamp.offsetMinutes, 330);
});

test('dated grammar recognizes real configured top level plain headings and preserves exact source ranges', () => {
  const shape = inspect(DATED_SEAMS_SOURCE); assert.equal(shape.kind, 'dated'); if (shape.kind !== 'dated') return;
  assert.equal(shape.days.length, 2); assert.deepEqual(shape.days.map(day => day.day), ['2026-12-01', '2026-11-30']);
  assert.deepEqual(shape.days.map(day => day.entries.length), [2, 1]); assert.equal(shape.undated?.count, 1);
  for (const day of shape.days) {
    assert.equal(shape.document.nodeAt(day.from)?.textContent, day.day);
    for (const entry of day.entries) {
      assert.equal(shape.document.nodeAt(entry.from)?.textContent, entry.stamp.text);
      assert.ok(entry.headerTo <= entry.to && entry.from >= day.headerTo && entry.to <= day.to);
    }
  }
  const literal = inspect(block(undefined, undefined, '**marked**\n\n## **2026-12-02**\n\n> ## 2026-12-03\n>\n> ### 2026-12-03T00:00:00.000+00:00\n\n```md\n## 2026-12-04\n### 2026-12-04T00:00:00.000+00:00\n```'));
  assert.equal(literal.kind, 'dated'); if (literal.kind === 'dated') assert.equal(literal.days.length, 1);
  const emptyEntry = inspect(block(undefined, undefined, '')); assert.equal(emptyEntry.kind, 'dated'); if (emptyEntry.kind === 'dated') assert.equal(emptyEntry.days[0]?.entries.length, 1);
});

test('dated grammar opts in only with a complete pair and leaves marker examples inside Undated literal', () => {
  for (const source of ['', '# Title\n', '## 2026-12-01\n\nOld body.\n', '### 2026-12-01T20:15:00.000+05:30\n', '## 2026-02-31\n', '## Undated\n\n' + block()]) assert.equal(inspect(source).kind, 'legacy', source);
  const empty = inspect(''); assert.equal(empty.kind, 'legacy'); if (empty.kind === 'legacy') assert.equal(empty.undated.count, 0);
  const legacy = inspect('# Existing\n\nOld body.\n'); assert.equal(legacy.kind, 'legacy'); if (legacy.kind === 'legacy') assert.equal(legacy.undated.count, 1);
  const after = inspect(block() + '\n## Undated\n\nLegacy.\n\n' + block('2026-12-02', '2026-12-02T00:00:00.000+00:00'));
  assert.equal(after.kind, 'dated'); if (after.kind === 'dated') { assert.equal(after.days.length, 1); assert.equal(after.undated?.count, 1); }
});

test('dated grammar refuses complete opted in malformed orphan duplicate empty or out of order sections', () => {
  const invalid = [
    'Stray preamble.\n\n' + block(),
    '### 2026-12-01T00:00:00.000+00:00\n\n' + block(),
    block() + '\n' + block(),
    block() + '\n' + block('2026-12-02', '2026-12-02T00:00:00.000+00:00'),
    block() + '\n## 2026-11-30\n',
    '## 2026-12-02\n\n' + block(),
    block() + '\n### 2026-12-02T00:00:00.000+00:00\n',
    block() + '\n### 2026-12-01T24:00:00.000+00:00\n',
    block() + '\n### 2026-12-01T23:59:00.000+00:00\n',
    block() + '\n## 2026-02-31\n',
    '## 2026-12-01\n\n### 2026-12-01T24:00:00.000+05:30\n\nBad first entry.\n\n### 2026-12-01T20:15:00.000+05:30\n\nValid later entry.\n',
  ];
  for (const source of invalid) { const shape = inspect(source); assert.equal(shape.kind, 'invalid', source); if (shape.kind === 'invalid') assert.ok(shape.at >= 0 && shape.reason.length > 0); }
  const ties = inspect(block() + '\n### 2026-12-01T20:15:00.000+05:30\n\nSecond equal stamp.\n');
  assert.equal(ties.kind, 'dated'); if (ties.kind === 'dated') { assert.equal(ties.days[0]?.entries.length, 2); assert.ok(ties.days[0]!.entries[0]!.from < ties.days[0]!.entries[1]!.from); }
});

test('original creation day and offset remain immutable through body edits timezone changes and DST folds', () => {
  const text = '2026-12-01T00:15:00.000+14:00', stamp = parseScratchDatedStamp(text)!;
  assert.equal(stamp.day, '2026-12-01'); assert.equal(new Date(stamp.epochMs).getUTCDate(), 30); assert.ok(Object.isFrozen(stamp));
  const offset = Date.prototype.getTimezoneOffset;
  try {
    Date.prototype.getTimezoneOffset = () => { throw new Error('Scanning must not reinterpret existing dates in a client timezone'); };
    for (const body of ['Original.', 'Original. Appended after midnight.']) {
      const shape = inspect(block(stamp.day, text, body)); assert.equal(shape.kind, 'dated');
      if (shape.kind === 'dated') assert.equal(shape.days[0]?.entries[0]?.stamp.text, text);
    }
  } finally { Date.prototype.getTimezoneOffset = offset; }
  const before = parseScratchDatedStamp('2026-11-01T01:30:00.000-04:00')!, after = parseScratchDatedStamp('2026-11-01T01:30:00.000-05:00')!;
  assert.equal(before.day, after.day); assert.equal(after.epochMs - before.epochMs, 3600000);
  assert.ok(compareScratchDatedStamps(after, before) < 0); assert.equal(compareScratchDatedStamps(before, before), 0);
});

test('explicit creation captures one coherent instant and offset including backward clocks without restamping old entries', () => {
  class Clock extends Date { override getTimezoneOffset() { return -330; } }
  const instant = Date.UTC(2026, 11, 1, 18, 30, 0, 123), captured = captureScratchDatedStamp(new Clock(instant));
  assert.equal(captured.text, '2026-12-02T00:00:00.123+05:30'); assert.equal(captured.epochMs, instant);
  class OtherZone extends Date { override getTimezoneOffset() { return 600; } }
  const moved = captureScratchDatedStamp(new OtherZone(instant)); assert.equal(moved.day, '2026-12-01'); assert.equal(moved.epochMs, captured.epochMs); assert.equal(captured.day, '2026-12-02');
  const older = captureScratchDatedStamp(new Clock(instant - 1000)); assert.ok(compareScratchDatedStamps(captured, older) < 0); assert.equal(captured.text, '2026-12-02T00:00:00.123+05:30');
  assert.throws(() => captureScratchDatedStamp(new Date(NaN)), RangeError);
  class ImpossibleOffset extends Date { override getTimezoneOffset() { return -841; } }
  assert.throws(() => captureScratchDatedStamp(new ImpossibleOffset(instant)), RangeError);
});
test('dated discovery stops after decisive opt-in while the validation pass still checks every entry and malformed tail', () => {
  const header = '## 2026-12-01\n\n', entry = '### 2026-12-01T20:15:00.000+05:30\n\nBody.\n\n';
  const document = codec.parse(header + entry.repeat(64));
  let reads = 0;
  const observed = new Proxy(document, { get(target, key) {
    if (key === 'child') return (index: number) => { reads++; return target.child(index); };
    return Reflect.get(target, key, target);
  } });
  const scan = scanScratchDated(observed); let step = scan.next(); while (!step.done) step = scan.next();
  assert.equal(step.value.kind, 'dated');
  if (step.value.kind === 'dated') assert.equal(step.value.days[0]!.entries.length, 64);
  assert.equal(reads, document.childCount + 2, 'One decisive day/entry discovery and a complete validation pass, without redundant timestamp parsing');
  const invalid = inspect(header + entry.repeat(64) + '### 2026-12-01T25:15:00.000+05:30\n\nBad.\n');
  assert.equal(invalid.kind, 'invalid', 'Early discovery must never skip later malformed markers');
});

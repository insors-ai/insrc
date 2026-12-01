import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { EditorState, TextSelection } from '@milkdown/kit/prose/state';
import { createScratchBackgroundCodec } from '../scratch-markdown-codec.js';
import { ScratchDatedProjection } from '../scratch-dated-projection.js';
const events = new EventTarget();
Object.assign(globalThis, { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events) });
const codec = await createScratchBackgroundCodec();
const source = '# Title\n\n## 2026-12-01\n\n### 2026-12-01T20:15:00.000+05:30\n\nBody\n\n### 2026-12-01T20:14:00.000+05:30\n\n## 2026-11-30\n\n### 2026-11-30T20:15:00.000+05:30\n\nOlder\n\n## Undated\n\nLegacy\n';
async function ready(pane: ScratchDatedProjection): Promise<void> {
  const deadline = Date.now() + 15000;
  while (!pane.state.shape && Date.now() < deadline) await wait(2);
  assert.ok(pane.state.shape, 'projection completed');
}

test('day entry ranges bind the complete current configured document and count empty entries legacy and title', async () => {
  const pane = new ScratchDatedProjection(undefined, { delayMs: 0 });
  try {
    const document = codec.parse(source), original = codec.serialize(document);
    pane.update(document); assert.equal(pane.state.shape, undefined); await ready(pane);
    const shape = pane.state.shape!; assert.equal(shape.document, document); assert.equal(shape.kind, 'dated');
    if (shape.kind !== 'dated') return;
    assert.equal(shape.titleTo, document.firstChild!.nodeSize);
    assert.deepEqual(shape.days.map(day => [day.day, day.entries.length]), [['2026-12-01', 2], ['2026-11-30', 1]]);
    assert.equal(shape.undated?.count, 1);
    for (const day of shape.days) {
      assert.equal(document.nodeAt(day.from)?.textContent, day.day);
      assert.equal(day.headerTo, day.from + document.nodeAt(day.from)!.nodeSize);
      assert.equal(day.entries.at(-1)!.to, day.to);
      for (const entry of day.entries) {
        assert.equal(document.nodeAt(entry.from)?.textContent, entry.stamp.text);
        assert.equal(entry.headerTo, entry.from + document.nodeAt(entry.from)!.nodeSize);
        assert.ok(entry.to >= entry.headerTo);
      }
    }
    assert.equal(shape.days[0]!.entries[1]!.headerTo, shape.days[0]!.entries[1]!.to, 'empty dated entry still counted');
    assert.equal(codec.serialize(document), original);
    for (const [text, count] of [['# Title\n', 0], ['', 0], ['# Title\n\nBody', 1]] as const) {
      pane.update(codec.parse(text)); await ready(pane); const legacy = pane.state.shape!;
      assert.equal(legacy.kind, 'legacy'); if (legacy.kind === 'legacy') assert.equal(legacy.undated.count, count);
    }
    pane.update(codec.parse(source.replace('2026-11-30T20:15', '2026-11-29T20:15'))); await ready(pane);
    assert.equal(pane.state.shape?.kind, 'invalid');
  } finally { pane.dispose(); }
});

test('projection maps paragraph body edits and ignores selection transactions while structural changes rebuild', async () => {
  const pane = new ScratchDatedProjection(undefined, { delayMs: 0 });
  try {
    let state = EditorState.create({ doc: codec.parse(source), plugins: [pane.plugin] }); await ready(pane);
    const before = pane.state.shape!; assert.equal(before.kind, 'dated'); if (before.kind !== 'dated') return;
    const entry = before.days[0]!.entries[0]!, position = entry.headerTo + 2;
    const generation = pane.state.generation;
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, position)));
    assert.equal(pane.state.generation, generation); assert.equal(pane.state.shape, before);
    const transaction = state.tr.insertText('added', position); state = state.apply(transaction);
    assert.equal(pane.state.document, state.doc); assert.equal(pane.state.shape, undefined, 'synchronous stale range removal');
    await ready(pane); const mapped = pane.state.shape!;
    assert.equal(mapped.kind, 'dated'); if (mapped.kind !== 'dated') return;
    assert.equal(mapped.days[0]!.entries[0]!.stamp, entry.stamp, 'classification reused rather than reparsed');
    assert.equal(mapped.days[1]!.from, before.days[1]!.from + 5);
    assert.equal(mapped.days[0]!.entries[0]!.to, entry.to + 5);
    state = state.apply(state.tr.insertText('x', mapped.days[0]!.from + 1));
    assert.equal(pane.state.shape, undefined); await ready(pane);
    assert.equal(pane.state.shape?.kind, 'invalid');
  } finally { pane.dispose(); }
});

test('projection cancels stale generations replacement and disposal independently for separate panes', async () => {
  let ticks = 0;
  const published: unknown[] = [];
  const pane = new ScratchDatedProjection(value => { if (value.shape) published.push(value.document); }, { delayMs: 0, now: () => ticks++ });
  const other = new ScratchDatedProjection(undefined, { delayMs: 0 });
  try {
    const old = codec.parse(source.repeat(500)), latest = codec.parse(source), separate = codec.parse('Other');
    pane.update(old); other.update(separate); await wait(3);
    pane.update(latest); assert.equal(pane.state.shape, undefined); await ready(pane); await ready(other);
    assert.deepEqual(published, [latest]); assert.equal(other.state.shape?.document, separate);
    pane.update(old); await wait(3); pane.clear(); await wait(15);
    assert.equal(pane.state.document, undefined); assert.equal(pane.state.shape, undefined);
    pane.update(latest); await ready(pane); pane.update(old); await wait(3); pane.dispose(); await wait(15);
    assert.equal(pane.state.document, undefined); assert.equal(pane.state.shape, undefined);
    pane.update(latest); await wait(3); assert.equal(pane.state.document, undefined);
    assert.equal(other.state.shape?.document, separate);
  } finally { pane.dispose(); other.dispose(); }
});

test('projection yields dense full bound scans with complete counts and no arbitrary entry cap', async () => {
  const header = '## 2026-12-01\n\n', entry = '### 2026-12-01T20:15:00.000+05:30\n\n';
  const count = Math.floor((1048576 - header.length) / entry.length);
  const dense = header + entry.repeat(count) + ' '.repeat(1048576 - header.length - count * entry.length);
  assert.equal(Buffer.byteLength(dense), 1048576);
  const document = codec.parse(dense); let ticks = 0, heartbeats = 0;
  // Clock advances one millisecond per budget observation: at most two scan
  // operations per slice. Real MessageChannel yields must let the timer run.
  const pane = new ScratchDatedProjection(undefined, { delayMs: 0, now: () => ticks++ });
  const timer = setInterval(() => heartbeats++, 0);
  try {
    pane.update(document); await ready(pane); const shape = pane.state.shape!;
    assert.equal(shape.document, document); assert.equal(shape.kind, 'dated');
    if (shape.kind === 'dated') assert.equal(shape.days[0]!.entries.length, count);
    assert.ok(heartbeats > 1); assert.ok(ticks > count);
  } finally { clearInterval(timer); pane.dispose(); }
});

test('dense full bound scans and late body mapping measure real synchronous slices within four milliseconds', async t => {
  const header = '## 2026-12-01\n\n', entry = '### 2026-12-01T20:15:00.000+05:30\n\nx\n\n';
  const count = Math.floor((1048576 - header.length) / entry.length);
  const document = codec.parse(header + entry.repeat(count));
  const slices: number[] = [];
  const pane = new ScratchDatedProjection(undefined, { delayMs: 0, slice: value => slices.push(value) });
  try {
    let state = EditorState.create({ doc: document, plugins: [pane.plugin] }); await ready(pane);
    const shape = pane.state.shape!; assert.equal(shape.kind, 'dated'); if (shape.kind !== 'dated') return;
    assert.equal(shape.days[0]!.entries.length, count);
    const scanSlices = slices.splice(0);
    const last = shape.days[0]!.entries.at(-1)!;
    state = state.apply(state.tr.insertText('y', last.headerTo + 1));
    assert.equal(pane.state.shape, undefined); await ready(pane);
    const mapped = pane.state.shape!; assert.equal(mapped.kind, 'dated'); if (mapped.kind !== 'dated') return;
    assert.equal(mapped.days[0]!.entries.at(-1)!.stamp, last.stamp);
    assert.equal(mapped.days[0]!.entries.length, count);
    t.diagnostic(JSON.stringify({ scanSlices, mappingSlices: slices, entries: count }));
    assert.ok(scanSlices.length > 1); assert.ok(slices.length > 1);
    assert.ok(Math.max(...scanSlices) <= 4, `scan max ${Math.max(...scanSlices)}ms`);
    assert.ok(Math.max(...slices) <= 4, `mapping max ${Math.max(...slices)}ms`);
  } finally { pane.dispose(); }
});

test('projection failure publishes an actionable current generation status and a later edit recovers', async () => {
  let broken = true;
  const pane = new ScratchDatedProjection(undefined, { delayMs: 0, now: () => { if (broken) throw new Error('qualification scan failure'); return performance.now(); } });
  try {
    const first = codec.parse(source); pane.update(first);
    const deadline = Date.now() + 2000;
    while (!pane.state.error && Date.now() < deadline) await wait(2);
    assert.equal(pane.state.document, first); assert.equal(pane.state.shape, undefined);
    assert.match(pane.state.error ?? '', /Edit the note or reopen/);
    broken = false; const next = codec.parse(source + '\nEdited\n'); pane.update(next); await ready(pane);
    assert.equal(pane.state.document, next); assert.equal(pane.state.error, undefined);
  } finally { pane.dispose(); }
});

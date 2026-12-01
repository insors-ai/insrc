import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '@milkdown/kit/prose/state';
import { createScratchBackgroundCodec } from '../scratch-markdown-codec.js';
import { checkScratchMarkdownEdit, checkScratchMarkdown, scratchSourceCodec } from '../scratch-markdown.js';
import { ScratchDatedCreation } from '../scratch-dated-creation.js';
import { scanScratchDated, parseScratchDatedStamp } from '../scratch-dated-model.js';
import { ScratchRendererState } from '../scratch-editor-state.js';
const events = new EventTarget();
Object.assign(globalThis, { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events) });
const codec = await createScratchBackgroundCodec();
const stamp = parseScratchDatedStamp('2026-12-01T20:15:00.000+05:30')!;
function shapeOf(state: EditorState) { const scan = scanScratchDated(state.doc); for (;;) { const next = scan.next(); if (next.done) return next.value; } }
function create(source: string) {
  const state = EditorState.create({ doc: codec.parse(source) }), owner = new ScratchDatedCreation(); let clocks = 0;
  const created = owner.create(source, state, shapeOf(state), () => { clocks++; return stamp; });
  assert.equal(clocks, 1); return { state, owner, ...created };
}
test('explicit creation preserves legacy source bytes H1 CRLF Unicode and exact intent', () => {
  for (const source of ['', '# Title\n', '# Title\r\n\r\n_legacy 🧪 e\u0301_\r\n', 'legacy _italic_\n\n```md\n### 2026-12-01T20:15:00.000+05:30\n```\n']) {
    const made = create(source);
    assert.equal(checkScratchMarkdownEdit(source, made.draft, codec, made.transaction.doc).allowed, true, JSON.stringify({ source, admission: checkScratchMarkdownEdit(source, made.draft, codec, made.transaction.doc) }));
    assert.equal(checkScratchMarkdown(made.draft, scratchSourceCodec).allowed, true);
    if (source.startsWith('\uFEFF')) assert.equal(made.draft.startsWith('\uFEFF# Title\r\n'), true);
    const legacy = source.includes('legacy'); assert.equal(made.draft.includes('## Undated'), legacy);
    if (legacy) assert.equal(made.draft.endsWith(source.slice(source.startsWith('# Title') ? source.indexOf('\r\n') : 0)), true);
    assert.equal(made.transaction.doc.nodeAt(made.body - 1)?.type.name, 'paragraph');
    assert.equal(made.owner.matches(made.transaction), true);
    assert.equal(made.owner.take(made.transaction), made.draft); assert.equal(made.owner.take(made.transaction), undefined);
    assert.equal(made.owner.matches(made.state.tr.replaceWith(0, made.state.doc.content.size, made.transaction.doc.content)), false, 'copied steps/metadata never grant');
  }
});
test('creation inserts into correct original day with stable ties and backward clock ordering', () => {
  const source = '# Title\n\n## 2026-12-02\n\n### 2026-12-02T12:00:00.000+05:30\n\nNewer\n\n## 2026-12-01\n\n### 2026-12-01T20:15:00.000+05:30\n\nOld\n\n## Undated\n\nLiteral\n';
  const made = create(source); const newer = source.indexOf('## 2026-12-02'), same = source.indexOf('### 2026-12-01');
  assert.equal(made.draft.slice(0, same), source.slice(0, same));
  assert.ok(made.draft.indexOf('<br />') > newer); assert.ok(made.draft.indexOf('<br />') < made.draft.indexOf('\n\nOld'));
  assert.equal(checkScratchMarkdownEdit(source, made.draft, codec, made.transaction.doc).allowed, true);
  const state = EditorState.create({ doc: made.transaction.doc }); const shape = shapeOf(state);
  assert.equal(shape.kind, 'dated'); if (shape.kind === 'dated') assert.equal(shape.days[1]?.entries.length, 2);
});
test('creation refuses stale anchors and final source expansion never publishes an oversize proposal', () => {
  const state = EditorState.create({ doc: codec.parse('# Original\n') }), owner = new ScratchDatedCreation(); let clock = 0;
  assert.throws(() => owner.create('# Different\n', state, shapeOf(state), () => { clock++; return stamp; }), /anchors/); assert.equal(clock, 0);
  const source = '# T\n\n' + 'x'.repeat(1_048_576 - 6) + '\n';
  const made = create(source), renderer = new ScratchRendererState('bounded_creation', { markdown: source, version: 1, digest: 'a'.repeat(64) }, () => assert.fail('No proposal before admitted dispatch'));
  assert.equal(renderer.canStage(made.draft), false); assert.equal(renderer.hasPending, false); assert.equal(renderer.markdown, source);
  assert.equal(checkScratchMarkdownEdit(source, made.draft, codec, made.transaction.doc).allowed, false);
});

test('unsupported BOM source retains exact bytes and is never exempted from admission', () => {
  const source = '\uFEFF# Title\r\n\r\n_legacy 🧪_\r\n', made = create(source);
  assert.equal(made.draft.startsWith('\uFEFF# Title\r\n'), true);
  assert.equal(made.draft.endsWith('\r\n\r\n_legacy 🧪_\r\n'), true);
  assert.equal(checkScratchMarkdown(source, codec).allowed, false, 'Existing source admission remains conservative');
  assert.equal(checkScratchMarkdownEdit(source, made.draft, codec, made.transaction.doc).allowed, false, 'Creation cannot grant unsupported-source admission');
});

test('creation refuses encoded message overflow independently while final note still fits one MiB', () => {
  const slash = String.fromCharCode(92), tiny = '# T\n\n' + slash.repeat(2) + '\n', id = 'message_boundary';
  const bytes = (value: string) => new TextEncoder().encode(value).length;
  const frame = (markdown: string) => ({ type: 'draft' as const, paneSessionId: id, draftSeq: 1, editId: 'edit_1', baseVersion: 1, baseDigest: 'a'.repeat(64), markdown, apply: false });
  const wireOverhead = bytes(JSON.stringify(frame(create(tiny).draft))) - bytes(JSON.stringify(frame(tiny)));
  const emptyWire = bytes(JSON.stringify(frame('# T\n\n\n')));
  const count = Math.floor((2_097_152 - Math.ceil(wireOverhead / 2) - emptyWire) / 4) * 2;
  const source = '# T\n\n' + slash.repeat(count) + '\n', made = create(source);
  assert.ok(bytes(source) < 1_048_576 && bytes(made.draft) <= 1_048_576, 'Final candidate stays inside source limit');
  assert.ok(bytes(JSON.stringify(frame(source))) <= 2_097_152, 'Base draft fits the encoded transport limit');
  assert.ok(bytes(JSON.stringify(frame(made.draft))) > 2_097_152, 'Only final encoded candidate exceeds transport limit');
  assert.equal(checkScratchMarkdown(source, codec).allowed, true, 'The original rich source is supported');
  assert.equal(checkScratchMarkdownEdit(source, made.draft, codec, made.transaction.doc).allowed, true, 'Source fidelity/size are independently valid');
  const published: unknown[] = [];
  const renderer = new ScratchRendererState(id, { markdown: source, version: 1, digest: 'a'.repeat(64) }, message => published.push(message));
  assert.equal(renderer.canStage(source), true); assert.equal(renderer.canStage(made.draft), false);
  assert.equal(renderer.hasPending, false); assert.equal(renderer.markdown, source); assert.deepEqual(published, []);
});

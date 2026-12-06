/** Preflight safety invariant; this is not a passing creation acceptance test. */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { createScratchBackgroundCodec } from '../scratch-markdown-codec.js';
import { checkScratchMarkdown, checkScratchMarkdownEdit, scratchSourceCodec } from '../scratch-markdown.js';
const events = new EventTarget();
Object.assign(globalThis, { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events) });
const codec = await createScratchBackgroundCodec();
test('dated creation refuses a header only draft when intended document includes an empty body paragraph', t => {
  const source = '# Title\n';
  const headerOnly = '# Title\n\n## 2026-12-01\n\n### 2026-12-01T20:15:00.000+05:30\n';
  const document = codec.parse(headerOnly), children: ProseNode[] = [];
  document.forEach(node => children.push(node)); children.push(document.type.schema.nodes['paragraph']!.create());
  const intended = document.type.create(document.attrs, children), serialized = codec.serialize(intended);
  const admission = checkScratchMarkdownEdit(source, headerOnly, codec, intended);
  const explicit = headerOnly + '\n<br />\n';
  t.diagnostic(JSON.stringify({ source, serialized, headerOnly, intended: intended.toJSON(), roundTrip: codec.equivalent(intended, codec.parse(serialized)), admission,
    explicitBreak: { source: explicit, document: codec.parse(explicit).toJSON(), matchesIntended: codec.equivalent(intended, codec.parse(explicit)), admission: checkScratchMarkdown(explicit, codec) } }));
  assert.equal(admission.allowed, false, 'Never erase intended empty body from the source proof');
  assert.match(admission.reason ?? '', /intended editor document/);
  assert.equal(checkScratchMarkdown('', codec).allowed, true, 'Existing truly empty notes remain supported');
});

test('canonical root empty bodies preserve exact intent and closed independent admission', () => {
  for (const eol of ['\n', '\r\n']) {
    const source = ['# 🧪 e\u0301', '', '## 2026-12-01', '', '### 2026-12-01T20:15:00.000+05:30', ''].join(eol);
    const before = codec.parse(source), children: ProseNode[] = [];
    before.forEach(node => children.push(node));
    children.push(before.type.schema.nodes['paragraph']!.create(), before.type.schema.nodes['paragraph']!.create());
    const intended = before.type.create(before.attrs, children);
    const draft = codec.serialize(intended).replace(/\r?\n/g, eol);
    assert.equal(codec.equivalent(intended, codec.parse(draft)), true, draft);
    assert.equal(checkScratchMarkdownEdit(source, draft, codec, intended).allowed, true, draft);
    assert.equal(checkScratchMarkdown(draft, scratchSourceCodec).allowed, true, JSON.stringify(checkScratchMarkdown(draft, scratchSourceCodec)));
    const typed = codec.parse(draft.replace('<br />', 'typed 🧪'));
    assert.equal(checkScratchMarkdownEdit(draft, codec.serialize(typed).replace(/\r?\n/g, eol), codec, typed).allowed, true);
  }
  assert.equal(codec.serialize(codec.parse('')), '');
  for (const source of ['- item\n', '> quote\n', '| x |\n| - |\n| y |\n']) {
    const document = codec.parse(source);
    assert.equal(codec.serialize(document).includes('<br />'), false, source);
    assert.equal(checkScratchMarkdown(source, codec).allowed, true, source);
  }
});

test('empty body exception retains HTML alias inline and non-list nesting guards alongside canonical list carriers', () => {
  for (const bad of ['<br>', '<br/>', '<BR />', '<br  />', '<br class="x" />', '<script>x</script>', '<!--x-->', ' <br />', '<br /> ', 'a <br /> b', '> <br />', '- <br /> trailing', '- text <br />']) {
    const source = '# Title\n\n' + bad + '\n';
    assert.equal(checkScratchMarkdown(source, codec).allowed, false, source);
    assert.equal(checkScratchMarkdown(source, scratchSourceCodec).allowed, false, source);
  }
  assert.equal(checkScratchMarkdown('<br />\n', codec).allowed, false);
  assert.equal(checkScratchMarkdown('<br />\n', scratchSourceCodec).allowed, false);
  const list = '# Title\n\n- <br />\n';
  assert.equal(checkScratchMarkdown(list, codec).allowed, true, 'Approved narrow list carrier, not general HTML support');
  assert.equal(checkScratchMarkdown(list, scratchSourceCodec).allowed, true);
});

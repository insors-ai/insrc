/** Preflight safety invariant; this is not a passing creation acceptance test. */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { createScratchBackgroundCodec } from '../scratch-markdown-codec.js';
import { checkScratchMarkdown, checkScratchMarkdownEdit } from '../scratch-markdown.js';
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

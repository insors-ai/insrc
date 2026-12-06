import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeTypingSource, NATIVE_TYPING_BYTES } from './fixtures/scratch-typing-native-corpus.js';

test('native typing corpora retain the full byte bound and actual rich or dense dated structure', async () => {
  for (const kind of ['rich', 'dense'] as const) {
    const corpus = await nativeTypingSource(kind);
    assert.equal(Buffer.byteLength(corpus.source), NATIVE_TYPING_BYTES);
    assert.ok(corpus.tailBytes <= 16384);
    if (kind === 'rich') {
      for (const node of ['heading', 'paragraph', 'bullet_list', 'blockquote', 'table', 'code_block']) assert.ok((corpus.nodes[node] ?? 0) > 20, node);
    } else {
      assert.ok(corpus.blocks > 2000, 'Thousands of real entry labels, not a plain padding substitute');
      assert.equal((corpus.source.match(/^### /gm) ?? []).length, corpus.blocks);
    }
  }
});

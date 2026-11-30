import test from 'node:test';
import assert from 'node:assert/strict';
import type { Ctx } from '@milkdown/kit/ctx';
import { remarkStringifyOptionsCtx } from '@milkdown/kit/core';
import { configureScratchSchema } from '../scratch-markdown-codec.js';
import { checkScratchMarkdownEdit, scratchSourceCodec } from '../scratch-markdown.js';
import { SCRATCH_NOTE_BYTES } from '../scratch-editor-protocol.js';
import { scratchValidationMessageFits, scratchValidationRequestFits } from '../scratch-validation-client.js';

test('configured text serialization preserves shared handler ownership and every other option', () => {
  const text = () => 'vendor override', strong = () => 'strong', code = () => 'code';
  const handlers = { text, strong, code };
  const options = { handlers, bullet: '*' as const, fences: true };
  // This stub checks configuration ownership only. The production browser/real
  // worker test independently proves actual parsing, serialization and intent.
  const configure = () => {
    let configured: typeof options | undefined;
    const context = { update(key: unknown, transform: (value: typeof options) => typeof options) {
      if (key === remarkStringifyOptionsCtx) configured = transform(options);
      return context;
    } };
    configureScratchSchema(context as unknown as Ctx);
    assert.ok(configured, 'shared public serializer options must be configured');
    assert.notEqual(configured, options); assert.notEqual(configured.handlers, handlers);
    assert.equal(Object.hasOwn(configured.handlers, 'text'), false);
    assert.equal(configured.handlers.strong, strong); assert.equal(configured.handlers.code, code);
    assert.equal(configured.bullet, '*'); assert.equal(configured.fences, true);
    return configured;
  };
  const first = configure(), second = configure();
  assert.notEqual(first.handlers, second.handlers);
  assert.equal(handlers.text, text, 'vendor map and a sibling context retain their original override');
  assert.deepEqual(Object.keys(handlers), ['text', 'strong', 'code']);
});

test('canonical whitespace source spelling and escaped UTF8 bounds keep independent admission strict', () => {
  const source = '# Dirty\n';
  for (const [canonical, alias] of [['&#x20;', '&#32;'], ['&#x9;', '&#9;']]) {
    for (const [reference, allowed] of [[canonical, true], [alias, false]] as const) {
      const draft = `Retain dirty${reference}\n\n# Dirty\n`;
      assert.equal(checkScratchMarkdownEdit(source, draft, scratchSourceCodec, scratchSourceCodec.parse(draft)).allowed, allowed);
    }
  }
  const exact = 'x'.repeat(SCRATCH_NOTE_BYTES - 7) + '&#x20;\n';
  assert.equal(Buffer.byteLength(exact), SCRATCH_NOTE_BYTES);
  assert.equal(checkScratchMarkdownEdit(source, exact, scratchSourceCodec, scratchSourceCodec.parse(exact)).allowed, true);
  const overflow = 'x' + exact;
  assert.equal(checkScratchMarkdownEdit(source, overflow, scratchSourceCodec, scratchSourceCodec.parse(overflow)).allowed, false);
  assert.equal(scratchValidationRequestFits({ source, draft: exact, baseKey: '1:key' }), true);
  assert.equal(scratchValidationRequestFits({ source, draft: overflow, baseKey: '1:key' }), false);
  const escapedSource = '\t'.repeat(SCRATCH_NOTE_BYTES);
  assert.equal(scratchValidationRequestFits({ source: escapedSource, draft: source, baseKey: '1:key' }), true);
  assert.equal(scratchValidationMessageFits({ type: 'base', epoch: 'test', requestId: 1, source: escapedSource, baseKey: '1:key' }), false,
    'a raw note within1MiB still cannot exceed the encoded2MiB base message');
});

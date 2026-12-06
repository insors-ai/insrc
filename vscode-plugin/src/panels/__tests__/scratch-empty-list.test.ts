import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { Fragment, Schema, type Node as ProseNode } from '@milkdown/kit/prose/model';
import { createScratchBackgroundCodec, scratchDocumentIntent, scratchJournalCodecFingerprint, scratchSchemaFingerprint } from '../scratch-markdown-codec.js';
import { checkScratchMarkdown, checkScratchMarkdownEdit, inspectScratchSyntax, preserveScratchEol, scratchSourceCodec } from '../scratch-markdown.js';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
import { nativeBrowserAction } from './fixtures/scratch-native-cdp.js';

const sources = ['Body\n\n* <br />\n', 'Body\n\n1. <br />\n', 'Body\n\n* [ ] <br />\n', 'Body\n\n* [x] <br />\n',
  'Body\n\n* outer\n  * <br />\n', 'Body\n\n> * <br />\n', 'Body\n\n* <br />\n\n  Last.\n', 'Body\n\n* First.\n\n  <br />\n\n  Last.\n'];

function browserEvents(): void {
  if (typeof (globalThis as { addEventListener?: unknown }).addEventListener !== 'function') {
    const events = new EventTarget(); Object.assign(globalThis, { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events) });
  }
}

test('ScratchListCanonicalIntent: only unrepresentable boolean spread canonicalizes with no document mutation', async () => {
  browserEvents();
  const codec = await createScratchBackgroundCodec(), model = codec.schema;
  const change = (doc: ProseNode, name: string, attrs: Record<string, unknown>, eligible: (node: ProseNode) => boolean = () => true): ProseNode => {
    const children: ProseNode[] = []; doc.forEach(child => children.push(change(child, name, attrs, eligible)));
    return doc.isText ? doc : doc.type.create(doc.type.name === name && eligible(doc) ? { ...doc.attrs, ...attrs } : doc.attrs, Fragment.fromArray(children), doc.marks);
  };
  const compare = (a: ProseNode, b: ProseNode, equal: boolean): void => {
    assert.equal(codec.equivalent(a, b), equal);
    assert.equal(scratchDocumentIntent(a, model) === scratchDocumentIntent(b, model), equal);
  };
  for (const source of ['* text\n', '3. text\n', '* [ ] text\n', '* outer\n  * inner\n', '> * text\n']) {
    const doc = codec.parse(source), original = JSON.stringify(doc.toJSON());
    const paragraphItem = (node: ProseNode): boolean => node.childCount === 1 && node.firstChild?.type === model.nodes['paragraph'];
    const items = change(doc, 'list_item', { spread: true }, paragraphItem);
    compare(doc, items, true);
    for (const list of ['bullet_list', 'ordered_list']) compare(doc, change(items, list, { spread: true }, node => node.childCount === 1 && paragraphItem(node.firstChild!)), true);
    for (const spread of [null, 'true', 1]) assert.throws(() => change(doc, 'list_item', { spread }), /attribute spread/);
    for (const attrs of [{ checked: true }, { label: 'different' }, { listType: 'different' }]) compare(doc, change(doc, 'list_item', attrs), false);
    assert.equal(JSON.stringify(doc.toJSON()), original);
  }
  const loose = codec.parse('* first\n\n* second\n');
  compare(loose, change(loose, 'bullet_list', { spread: !loose.firstChild!.attrs['spread'] }), false);
  const multiBlock = codec.parse('* first\n\n  second\n');
  compare(multiBlock, change(multiBlock, 'list_item', { spread: !multiBlock.firstChild!.firstChild!.attrs['spread'] }), false);
  const ordered = codec.parse('3. text\n'); compare(ordered, change(ordered, 'ordered_list', { order: 9 }), false);
  const plain = codec.parse('* text\n'); compare(plain, codec.parse('* changed\n'), false);
  compare(plain, codec.parse('* **text**\n'), false);
  compare(plain, codec.parse('* text\n* extra\n'), false);
  const foreign = new Schema({ nodes: model.spec.nodes, marks: model.spec.marks });
  assert.throws(() => scratchDocumentIntent(foreign.nodeFromJSON(plain.toJSON()), model), /different configured schema/);
  assert.equal(codec.equivalent(plain, foreign.nodeFromJSON(plain.toJSON())), false);
});

test('ScratchListCanonicalIntent: semantic revision3 preserves actual schema and historical2 fingerprint framing', async () => {
  browserEvents(); const codec = await createScratchBackgroundCodec();
  const schema = await scratchSchemaFingerprint(codec.schema);
  assert.equal(schema, '03ccd81d528fce6ef04ffb566c35f0bc46689ec9fa9565619d2154f31b7b7888');
  assert.equal(await scratchJournalCodecFingerprint(codec.schema, 2), 'bbf45a01d638b6ae071df2b13fbd0c610d3f86764405b72b505d39271b254e77');
  assert.equal(await scratchJournalCodecFingerprint(codec.schema), createHash('sha256').update(`3:${schema}`).digest('hex'));
  await assert.rejects(scratchJournalCodecFingerprint(codec.schema, 4 as 3), /Unsupported/);
});

test('ScratchEmptyListSyntax: only canonical list-owned markers pass without losing raw protection', () => {
  for (const source of sources) for (const text of [source, source.replaceAll('\n', '\r\n'), source.trimEnd()]) {
    const result = inspectScratchSyntax(text);
    assert.deepEqual(result.unsupported, [], JSON.stringify(text));
    assert.ok(result.fingerprints.includes('html:<br />'));
    assert.ok(result.protectedSpans.some(span => span.raw === '<br />'));
  }
  assert.deepEqual(inspectScratchSyntax('Body\n\n<br />\n').unsupported, []);
  assert.ok(inspectScratchSyntax('<br />\n').unsupported.includes('html'), 'Original first-root marker remains unsupported');
  const source = sources[0]!;
  assert.equal(checkScratchMarkdown(source, { ...scratchSourceCodec, serialize: () => 'Body\n\n*\n', equivalent: () => true }).allowed, false,
    'Even a lying codec cannot authorize disappearance of the source-owned empty paragraph');
});

test('ScratchEmptyListSyntax: inline foreign malformed and alternate HTML stay unsupported', () => {
  for (const source of ['* text <br />\n', '* <br /> trailing\n', '* [ ] text <br />\n', '* [ ] <br /> trailing\n',
    '* <br>\n', '* <br/>\n', '* <br  />\n', '* <br class="x" />\n', '* <BR />\n', '* <br /> \n',
    '* <br />\n  <span>extra</span>\n', '* <!-- comment -->\n', '* <script>alert(1)</script>\n',
    '> <br />\n', 'Body\n\n<br class="x" />\n', '* <div>\n  <br />\n  </div>\n']) {
    assert.ok(inspectScratchSyntax(source).unsupported.includes('html'), JSON.stringify(source));
  }
  assert.ok(inspectScratchSyntax('* [[target]]\n').unsupported.includes('custom literal syntax'));
  assert.deepEqual(inspectScratchSyntax('* `<br />`\n').unsupported, [], 'Literal code is not HTML');
});

test('ScratchEmptyListCodec: actual configured empty-list documents pass independent admission and exact intent', async () => {
  browserEvents();
  const codec = await createScratchBackgroundCodec();
  const empty = (node: ProseNode): ProseNode | undefined => {
    if (node.isText) return node.text === 'target' ? undefined : node;
    const children: ProseNode[] = []; node.forEach(child => { const next = empty(child); if (next) children.push(next); });
    return node.copy(Fragment.fromArray(children));
  };
  for (const source of ['Body\n\n* target\n', 'Body\n\n3. target\n', 'Body\n\n* [ ] target\n', 'Body\n\n* [x] target\n',
    'Body\n\n* outer\n  * target\n', 'Body\n\n> * target\n', 'Body\n\n* target\n\n  Last.\n', 'Body\n\n* First.\n\n  target\n\n  Last.\n']) {
    for (const base of [source, source.replaceAll('\n', '\r\n')]) {
      const doc = empty(codec.parse(base))!, draft = preserveScratchEol(base, codec.serialize(doc));
      assert.ok(draft.includes('<br />')); assert.ok(codec.equivalent(doc, codec.parse(draft)));
      const result = checkScratchMarkdown(draft, codec); assert.equal(result.allowed, true, JSON.stringify({ base, draft, result }));
      const edit = checkScratchMarkdownEdit(base, draft, codec, doc); assert.equal(edit.allowed, true, JSON.stringify(edit));
      assert.equal(checkScratchMarkdownEdit(base, draft, codec, codec.parse('Foreign intended document.\n')).allowed, false);
      if (base.includes('\r\n')) assert.equal(/(?<!\r)\n/.test(draft), false);
    }
  }
});

test('ScratchEmptyListTypingBaseline: trusted new-line dash Space preserves the configured document', async t => {
  const chrome = process.env['INSRC_CHROME_BIN'] ?? ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync); assert.ok(chrome);
  const dir = await mkdtemp(join(tmpdir(), 'scratch-empty-list-input-')); t.diagnostic('Retained trusted empty-list evidence: ' + dir);
  await build({ entryPoints: [fileURLToPath(new URL('./fixtures/scratch-empty-list-browser.ts', import.meta.url))], outfile: join(dir, 'fixture.js'), bundle: true,
    platform: 'browser', format: 'iife', target: 'chrome120', loader: { '.woff': 'file', '.woff2': 'file', '.ttf': 'file' }, logLevel: 'silent' });
  await writeFile(join(dir, 'index.html'), '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script defer src="fixture.js"></script>');
  let result: any;
  await runScratchBrowser(chrome, dir, 'scratch-result', '', async port => {
    const act = (selector: string, options: Parameters<typeof nativeBrowserAction>[2]) => nativeBrowserAction(port, selector, options);
    const until = async (expression: string, label: string) => {
      const end = Date.now() + 10000;
      while (!(await act('body', { mode: 'observe', expression })).value) { assert.ok(Date.now() < end, label); await new Promise(resolve => setTimeout(resolve, 20)); }
    };
    await until('return globalThis.emptyListProbe?.ready;', 'Configured editor readiness');
    await act('.ProseMirror > p', { click: true, keys: [{ key: 'End' }, { key: 'Enter' }] });
    await act('.ProseMirror', { text: '-', afterTextKeys: [{ key: ' ' }] });
    await until('return !!document.querySelector(".ProseMirror li");', 'Real input rule creates a list item');
    await new Promise(resolve => setTimeout(resolve, 2100));
    result = (await act('body', { mode: 'observe', expression: 'return globalThis.emptyListProbe.inspect();', screenshot: join(dir, 'empty-list.png') })).value;
    await act('body', { expression: 'return globalThis.emptyListProbe.finish().then(()=>true);' });
  });
  const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
  const assets = Object.fromEntries(await Promise.all(['fixture.js', 'editor.js', 'validator.js', 'find-worker.js'].map(async name => [name, sha(await readFile(join(dir, name)))])));
  await writeFile(join(dir, 'result.json'), JSON.stringify({ ...result, assets }, null, 2));
  assert.ok(result.inputs.some((event: any) => event.type === 'keydown' && event.key === ' ' && event.trusted));
  assert.ok(result.inputs.some((event: any) => event.type === 'keydown' && event.key === 'Enter' && event.trusted));
  assert.ok(result.inputs.some((event: any) => event.type === 'beforeinput' && event.data === '-' && event.trusted));
  assert.ok(result.inputs.every((event: any) => event.trusted));
  assert.match(result.draft, /\* <br \/>/); assert.equal(result.equivalent, true);
  assert.equal(result.admission.allowed, true, JSON.stringify(result.admission));
});

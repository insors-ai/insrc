import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { projectScratchpad, scratchpadCard, foldScratchpadText } from '../projection.js';
import { HOME_SCRATCHPAD_SCOPE } from '../../shared/scratchpad-identity.js';
import { ScratchRefused, type ScratchSavedSource } from '../../shared/scratchpad-files.js';
import { parseScratchpadListResult } from '../../shared/scratchpad-list.js';

function source(content: string, id = '20261129-original-title.md'): ScratchSavedSource {
  const bytes = Buffer.from(content);
  return {
    ref: { repo: HOME_SCRATCHPAD_SCOPE, stableId: id }, filePath: '/fixture/scratches/' + id,
    stat: { isFile: true, ino: 2, mtimeMs: 1, size: bytes.length, identity: { dev: '1', ino: '2', mtimeNs: '1000000', ctimeNs: '1000000' } },
    bytes, content, sourceDigest: createHash('sha256').update(bytes).digest('hex'),
  };
}

test('scratch semantic projection handles leading ATX Setext BOM fences fallback and physical preview lines', () => {
  const cases = [
    { content: '\ufeff\r\n# Café🙂\r\n\r\none\r\n\r\nthree\r\nfour', title: 'Café🙂', preview: ['one', '', 'three'] },
    { content: 'Title\n=====\n\nfirst\nsecond\nthird\nfourth', title: 'Title', preview: ['first', 'second', 'third'] },
    { content: '\n\n   # Unicode Ω  ###\n\nbody\n', title: 'Unicode Ω', preview: ['body'] },
    { content: '# Title', title: 'Title', preview: [] },
    { content: '', title: '20261129-original-title', preview: [] },
    { content: '\nbody\n', title: '20261129-original-title', preview: ['', 'body'] },
    { content: 'body\n\n', title: '20261129-original-title', preview: ['body', ''] },
    { content: '#not-a-heading\nbody', title: '20261129-original-title', preview: ['#not-a-heading', 'body'] },
    { content: '## Not H1\n# Later', title: '20261129-original-title', preview: ['## Not H1', '# Later'] },
    { content: '```markdown\n# Literal\n```\n# Later', title: '20261129-original-title', preview: ['```markdown', '# Literal', '```'] },
    { content: '    # Code\n\n# Later', title: '20261129-original-title', preview: ['    # Code', '', '# Later'] },
    { content: '> # Quoted\ntext', title: '20261129-original-title', preview: ['> # Quoted', 'text'] },
  ];
  for (const row of cases) {
    const input = source(row.content), projection = projectScratchpad(input);
    assert.equal(projection.title, row.title, row.content);
    assert.deepEqual(projection.previewLines, row.preview, row.content);
    assert.equal(projection.foldedTitle, row.title.normalize('NFKC').toLowerCase());
    assert.equal(input.content, row.content); assert.deepEqual(input.bytes, Buffer.from(row.content));
    assert.deepEqual(projection.ref, input.ref); assert.deepEqual(projection.fingerprint, { ...input.stat.identity, size: input.bytes.length });
  }
  assert.equal(foldScratchpadText('ＣＡＦＥ\u0301 İ'), 'café i\u0307');
});

test('scratch semantic projection retains complete one MiB text and refuses unsupported or unverified input', () => {
  const start = '# Full title\n\n', end = ' UNIQUE_TAIL_Ω';
  const input = source(start + 'a'.repeat(1048576 - Buffer.byteLength(start + end)) + end);
  const original = Buffer.from(input.bytes), row = projectScratchpad(input);
  assert.equal(input.bytes.length, 1048576); assert.ok(row.foldedBody.endsWith(' unique_tail_ω'));
  assert.ok(row.foldedBody.length > 8192); assert.equal(row.title, 'Full title');
  assert.equal(row.sourceDigest, input.sourceDigest); assert.deepEqual(input.bytes, original);
  assert.throws(() => projectScratchpad(source('a'.repeat(1048577))), error => error instanceof ScratchRefused && error.reason === 'oversized');
  assert.throws(() => projectScratchpad({ ...input, stat: { ...input.stat, identity: undefined } }), ScratchRefused);
});

test('scratch card title boundary counts Unicode characters and includes ellipsis without changing semantic text', () => {
  for (const length of [0, 1, 127, 128, 129, 200]) {
    const title = '🙂'.repeat(length), row = { ...projectScratchpad(source('# Original\n\nbody')), title, foldedTitle: foldScratchpadText(title) };
    const card = scratchpadCard(row);
    assert.equal(Array.from(card.titleDisplay).length, Math.min(length, 128));
    assert.equal(card.titleTruncated, length > 128);
    assert.equal(card.titleDisplay, length > 128 ? '🙂'.repeat(127) + '…' : title);
    assert.equal(row.title, title); assert.equal(row.foldedTitle, foldScratchpadText(title));
  }
  const natural = projectScratchpad(source('# Title…\n\nbody'));
  assert.equal(scratchpadCard(natural).titleTruncated, false);
});

test('scratch card preserves three physical lines with bounded UTF8 prefix and explicit truncation while full text stays searchable', () => {
  const input = source('# Long\n\n' + '🙂'.repeat(5000) + ' OMITTED_SUFFIX\nsecond\nthird\nfourth');
  const row = projectScratchpad(input), card = scratchpadCard(row);
  assert.equal(row.previewLines.length, 3); assert.equal(row.previewLines[1], 'second'); assert.equal(row.previewLines[2], 'third');
  assert.equal(Buffer.byteLength(card.previewText), 16384); assert.equal(card.previewText, '🙂'.repeat(4096)); assert.equal(card.previewTruncated, true);
  assert.ok(row.foldedBody.includes('omitted_suffix')); assert.ok(row.foldedBody.endsWith('fourth'));
  const ordinary = scratchpadCard(projectScratchpad(source('# Heading\r\n\r\none\r\n\r\nthree\r\nfour')));
  assert.equal(ordinary.previewText, 'one\n\nthree'); assert.equal(ordinary.previewTruncated, false);
  const exact = scratchpadCard(projectScratchpad(source('a'.repeat(16384))));
  assert.equal(exact.previewText.length, 16384); assert.equal(exact.previewTruncated, false);
  const request = { protocolVersion: 1 as const, requestId: 'query_1', surface: 'panel' as const, limit: 20 as const };
  assert.ok(parseScratchpadListResult({ protocolVersion: 1, requestId: request.requestId, indexEpoch: 'e8f2683f-049c-45e1-a434-04b4f1b131e0', generation: 1, status: 'ready', complete: true, entries: [card], totalMatches: 1, totalNotes: 1, unavailableCount: 0, reconciledAt: 1, issueCounts: {} }, request));
  assert.equal(input.content.endsWith('fourth'), true);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createScratchBackgroundCodec } from '../scratch-markdown-codec.js';
import { scanScratchDated } from '../scratch-dated-model.js';
import { scanScratchDateLabels, type ScratchDateLabelProjection } from '../scratch-date-labels.js';
import { mapScratchFindRange, projectScratchFind, scratchFindOffsetAtPosition, type ScratchFindReply, type ScratchFindRequest } from '../scratch-find.js';
import { ScratchFindSession } from '../scratch-find-client.js';
import { scratchFindEngine } from '../scratch-find-worker.js';
import { existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';

const events = new EventTarget();
Object.assign(globalThis, { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events) });
const codec = await createScratchBackgroundCodec();
const source = '# Dates\n\n## 2026-12-04\n\n### 2026-12-04T14:50:59.999+05:30\n\nFirst body.\n\n### 2026-12-04T14:50:00.000+05:30\n\nSecond body.\n\n## 2026-12-03\n\n### 2026-12-03T00:01:00.000-14:00\n\nOlder body.\n';
function consume<T>(scan: Generator<void, T, void>): T { for (;;) { const next = scan.next(); if (next.done) return next.value; } }
const document = codec.parse(source), shape = consume(scanScratchDated(document));
const table = (generation: number) => { const value = consume(scanScratchDateLabels(document, shape, generation)); assert.ok(value); return value; };
const delay = () => new Promise<void>(resolve => setTimeout(resolve, 5));
async function wait(check: () => boolean, message: string) { const end = Date.now() + 5000; while (!check()) { assert.ok(Date.now() < end, message); await delay(); } }

test('ScratchDateLabelFind: visible text maps exact label offsets and excludes hidden ISO aliases', async () => {
  const labels = table(1), before = codec.serialize(document);
  const projection = await projectScratchFind(document, { current: () => true, dateLabels: labels });
  assert.equal(projection.dateLabels, labels);
  assert.equal(projection.text.split('December').length - 1, 5);
  assert.equal(projection.text.split('04, December 2026 14:50').length - 1, 2);
  assert.equal(projection.text.includes('2026-12-04T14:50'), false);
  for (const segment of projection.segments.filter(s => s.kind === 'date-label')) {
    const label = labels.labels.find(l => l.nodePosition === segment.position)!;
    assert.equal(projection.text.slice(segment.from, segment.to), label.text);
    const offset = label.text.indexOf('December');
    const mapped = mapScratchFindRange(projection, { from: segment.from + offset, to: segment.from + offset + 8 });
    assert.deepEqual(mapped, [{ kind: 'date-label', nodePosition: label.nodePosition, from: offset, to: offset + 8 }]);
    assert.equal(scratchFindOffsetAtPosition(projection, label.sourceFrom), segment.from);
    assert.equal(scratchFindOffsetAtPosition(projection, label.sourceTo, 'end'), segment.to);
    assert.equal(mapScratchFindRange(projection, { from: segment.to - 1, to: segment.to + 1 }), undefined);
  }
  const raw = await projectScratchFind(document, { current: () => true });
  assert.ok(raw.text.includes('2026-12-04T14:50')); assert.equal(raw.dateLabels, undefined);
  const replacement = codec.parse(source);
  assert.equal((await projectScratchFind(replacement, { current: () => true, dateLabels: labels })).dateLabels, undefined);
  assert.equal(codec.serialize(document), before);
});

test('ScratchDateLabelFind: equivalent tables and viewport changes never rescan while changed display fences replies', async () => {
  let labels: ScratchDateLabelProjection | undefined = table(1);
  const sends: ScratchFindRequest[] = [], replies: ScratchFindReply[] = [];
  let receive: (value: unknown) => void = () => {};
  const engine = scratchFindEngine(reply => replies.push(reply));
  const session = new ScratchFindSession({ session: 'date_find', document: () => document, dateLabels: () => labels,
    caret: () => 0, viewport: () => ({ from: 0, to: document.content.size }), changed: () => {},
    createWorker: () => ({ post: request => { sends.push(request); engine(request); }, listen: callback => { receive = callback; return () => {}; }, terminate: () => {} }) });
  const scans = () => sends.filter(request => request.kind === 'scan');
  const deliver = () => { const reply = replies.shift(); assert.ok(reply); receive(reply); };
  const settle = async () => { await wait(() => { while (replies.length) deliver(); return session.state.phase === 'ready' || session.state.phase === 'no-match'; }, 'date Find settles'); };
  try {
    session.open(); session.setQuery('December'); await settle();
    assert.equal(session.state.phase, 'ready'); assert.equal(session.current?.result.total, 5);
    const first = session.current!; assert.equal(scans().length, 1);
    labels = table(2); session.dateLabelsChanged();
    assert.equal(session.isCurrent(first), true, 'equivalent allocation retains live presentation');
    for (let i = 0; i < 3; i++) { session.viewportChanged(); await settle(); }
    assert.equal(scans().length, 1, 'only window requests after equivalent table/collapse/scroll');
    const old = session.current!;
    labels = undefined;
    assert.equal(session.isCurrent(old), false, 'stale display is rejected even before notification');
    session.dateLabelsChanged(); session.dateLabelsChanged();
    await wait(() => scans().length === 2, 'one raw-fallback scan');
    assert.equal(session.current, undefined);
    const obsolete = replies[0]!;
    labels = table(3); session.dateLabelsChanged(); session.dateLabelsChanged();
    assert.equal(session.isCurrent(old), false);
    deliver(); // Old fallback reply owns its slot but may not publish.
    assert.equal(session.current, undefined);
    await settle(); assert.equal(session.current?.result.total, 5);
    assert.equal(scans().length, 3, 'one scan per actual display transition');
    assert.equal(scans()[2]!.docGeneration, scans()[1]!.docGeneration + 1);
    const current = session.current!; receive(obsolete);
    assert.equal(session.current, current, 'late older-generation reply is inert');
    session.setQuery('04, December 2026 14:50'); await settle(); assert.equal(session.current?.result.total, 2);
    assert.equal(codec.serialize(document), codec.serialize(shape.document));
  } finally { session.dispose(); }
});

test('ScratchDateLabelFind: actual date widgets highlight reveal and restore without source or selection actions', async () => {
  const chrome = process.env['INSRC_CHROME_BIN'] ?? ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync); assert.ok(chrome);
  const dir = mkdtempSync(join(tmpdir(), 'insrc-date-find-'));
  try {
    await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-date-find-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
    writeFileSync(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script defer src="fixture.js"></script>');
    const output=await runScratchBrowser(chrome,dir),match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);
    const result=JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
    for(const name of ['paintAndReveal','focus','equivalentNoScan','stalePaintCleared','sourceUnchanged'])assert.equal(result[name],true,name);
    assert.equal(result.duplicateMinutes,2);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

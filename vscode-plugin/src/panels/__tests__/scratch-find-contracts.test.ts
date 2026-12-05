import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
import { SCRATCH_FIND, parseScratchFindRequest, parseScratchFindReply, sameScratchFindStamp, scratchFindQueryError, scratchFindTransitionAllowed } from '../scratch-find.js';
import { parseScratchEditorMessage, parseScratchHostMessage } from '../scratch-editor-protocol.js';
const stamp = { session: 'pane', workerEpoch: 1, docGeneration: 1, queryGeneration: 1 };
const scan = { channel: SCRATCH_FIND.channel, ...stamp, requestId: 1, kind: 'scan' as const, text: 'release', query: 'release', anchor: 0 };

test('private Find contracts enforce closed bounded Unicode requests and never enter host channels', () => {
  assert.deepEqual(parseScratchFindRequest(scan), scan);
  assert.equal(parseScratchEditorMessage(scan), undefined); assert.equal(parseScratchHostMessage(scan), undefined);
  for (const extra of [{ apply: true }, { type: 'save' }, { file: '/tmp/source.md' }]) assert.equal(parseScratchFindRequest({ ...scan, ...extra }), undefined);
  for (const change of [{ session: '../escape' }, { workerEpoch: 0 }, { queryGeneration: Infinity }, { docGeneration: -1 }, { requestId: 1.5 },
    { query: '' }, { query: '\n' }, { query: '\0' }, { query: 'x'.repeat(4097) }, { query: '\ud800' }, { text: 'é'.repeat(SCRATCH_FIND.projectionBytes / 2 + 1) }, { anchor: 8 }]) assert.equal(parseScratchFindRequest({ ...scan, ...change }), undefined);
  assert.equal(scratchFindQueryError('é'.repeat(2048)), undefined); assert.ok(scratchFindQueryError('é'.repeat(2049)));
  assert.equal(scratchFindQueryError(' '), undefined); assert.equal(scratchFindQueryError('.*[a]'), undefined);
  assert.ok(parseScratchFindRequest({ ...scan, text: 'x'.repeat(SCRATCH_FIND.projectionBytes), query: 'x' }));
  assert.ok(parseScratchFindRequest({ ...scan, kind: 'window', text: undefined }) === undefined);
  assert.ok(parseScratchFindRequest({ channel: SCRATCH_FIND.channel, ...stamp, requestId: 2, kind: 'window', from: 0, to: 4, index: -1 }));
});
test('private Find result windows and state transitions reject stale and contradictory contracts', () => {
  const result = { channel: SCRATCH_FIND.channel, ...stamp, requestId: 1, kind: 'result', total: 2, index: 0, current: { from: 0, to: 2 }, ranges: new Uint32Array([0,2,3,5]) };
  assert.ok(parseScratchFindReply(result));
  for (const change of [{ ranges: [0,2] }, { ranges: new Uint32Array([0,3,2,5]) }, { ranges: new Uint32Array([0,0]) }, { ranges: new Uint32Array(2002) }, { total: 0 }, { index: 2 }, { current: { from: 2, to: 1 } }, { current: { from: 0, to: 1, injected: true } }]) assert.equal(parseScratchFindReply({ ...result, ...change }), undefined);
  assert.ok(parseScratchFindReply({ ...result, total: 0, index: -1, current: null, ranges: new Uint32Array() }));
  assert.ok(parseScratchFindReply({ channel: SCRATCH_FIND.channel, ...stamp, requestId: 1, kind: 'error', message: 'Retry Find.' }));
  assert.equal(parseScratchFindReply({ channel: SCRATCH_FIND.channel, ...stamp, requestId: 1, kind: 'error', message: '' }), undefined);
  assert.equal(sameScratchFindStamp(stamp, { ...stamp }), true);
  for (const key of ['session','workerEpoch','docGeneration','queryGeneration'] as const) assert.equal(sameScratchFindStamp(stamp, { ...stamp, [key]: key === 'session' ? 'other' : 2 }), false);
  assert.equal(scratchFindTransitionAllowed('searching', 'ready'), true); assert.equal(scratchFindTransitionAllowed('closed', 'ready'), false); assert.equal(scratchFindTransitionAllowed('unavailable', 'ready'), false);
  assert.equal(SCRATCH_FIND.indexBytes, 16 * 1024 * 1024); assert.equal(SCRATCH_FIND.windowMatches, 1000); assert.equal(SCRATCH_FIND.timeoutMs, 2000);
});
test('pinned public editor seams support view-only PM CM folding and precise owned-caption highlighting', async () => {
  const chrome = process.env['INSRC_CHROME_BIN'] ?? ['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync); assert.ok(chrome);
  const dir = mkdtempSync(join(tmpdir(), 'insrc-find-seams-'));
  try {
    await build({ entryPoints: [fileURLToPath(new URL('./fixtures/scratch-find-seams-browser.ts', import.meta.url))], outfile: join(dir,'fixture.js'), bundle: true, platform:'browser',format:'iife',target:'chrome120',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent' });
    writeFileSync(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="./fixture.css"><script defer src="./fixture.js"></script>');
    const output = await runScratchBrowser(chrome,dir), match = /<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output); assert.ok(match, output.slice(-2000));
    const data = JSON.parse(match[1]!.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&'));
    assert.equal(data.outerDocChanges,0); assert.equal(data.modes.length,2);
    for (const mode of data.modes) { assert.equal(mode.readonly,mode.locked); assert.equal(mode.extensionValue,17); assert.equal(mode.folded,1); assert.equal(mode.unfolded,0); for (const key of ['sameInnerDoc','sameInnerSelection','sameOuterDoc','sameOuterSelection','textUnchanged','nodeDecoration','exactCodeText']) assert.equal(mode[key],true,key+' '+JSON.stringify(mode)); }
    assert.equal(data.caption.text,'release');
    for (const key of ['cssHighlight','preciseOverlay','outsideEditor','inert','captionUnchanged','selectionUnchanged','initialized']) assert.equal(data.caption[key],true,key+' '+JSON.stringify(data.caption));
    assert.deepEqual(data.caption.unauthorized,[]);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
test('direct CodeMirror pins resolve to one installed compatible runtime and lock graph', () => {
  const base = fileURLToPath(new URL('../../../',import.meta.url));
  const manifest = JSON.parse(readFileSync(join(base,'package.json'),'utf8')), lock = JSON.parse(readFileSync(join(base,'package-lock.json'),'utf8'));
  for (const [name,version] of Object.entries({'@codemirror/language':'6.13.1','@codemirror/state':'6.7.6','@codemirror/view':'6.44.2'})) {
    assert.equal(manifest.dependencies[name],version); assert.equal(lock.packages[''].dependencies[name],version);
    const keys = Object.keys(lock.packages).filter(p=>p.endsWith('node_modules/'+name)); assert.deepEqual(keys,['node_modules/'+name]);
    assert.equal(lock.packages[keys[0]!].version,version); assert.equal(JSON.parse(readFileSync(join(base,'node_modules',name,'package.json'),'utf8')).version,version);
  }
});

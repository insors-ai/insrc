import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
import { nativeBrowserAction } from './fixtures/scratch-native-cdp.js';

async function qualify() {
 const chrome = process.env['INSRC_CHROME_BIN'] ?? ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync); assert.ok(chrome);
 const dir = mkdtempSync(join(tmpdir(), 'insrc-toolbar-browser-'));
 const evidence = process.env['INSRC_TOOLBAR_EVIDENCE']; if (evidence) mkdirSync(evidence, { recursive: true });
 try {
  await build({ entryPoints: [fileURLToPath(new URL('./fixtures/scratch-toolbar-browser.ts', import.meta.url))], outfile: join(dir, 'fixture.js'), bundle: true, platform: 'browser', format: 'iife', target: 'chrome120', loader: { '.woff': 'file', '.woff2': 'file', '.ttf': 'file' }, logLevel: 'silent' });
  writeFileSync(join(dir, 'index.html'), '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script defer src="fixture.js"></script>');
  const output = await runScratchBrowser(chrome, dir, 'scratch-result', '', async port => {
   const end = Date.now() + 15_000;
   while (!(await nativeBrowserAction(port, '#toolbar-case', { mode: 'observe', expression: 'return !!globalThis.toolbarCaptureReady;' })).value) { assert.ok(Date.now() < end, 'toolbar fixture ready'); await new Promise(resolve => setTimeout(resolve, 50)); }
   const query = '.scratch-find-bar input';
   const typed = await nativeBrowserAction(port, query, { click: true, text: 'alpha', afterInputExpression: 'return el.value;' });
   const undo = await nativeBrowserAction(port, query, { keys: [{ key: 'z', ctrl: true }], afterInputExpression: 'return el.value;' });
   const redo = await nativeBrowserAction(port, query, { keys: [{ key: 'z', ctrl: true, shift: true }], afterInputExpression: 'return el.value;' });
   await nativeBrowserAction(port, '#toolbar-case', { expression: `globalThis.toolbarHistory=${JSON.stringify({ typed, undo, redo, trusted: true })};return true;` });
   const handles: unknown[] = [];
   for (const width of ['280px', '320px', 'min(900px, 100%)']) for (const zoom of [1, 2]) {
    await nativeBrowserAction(port, '#toolbar-case', { expression: `el.style.width=${JSON.stringify(width)}==='min(900px, 100%)'?Math.min(900,innerWidth/${zoom})+'px':${JSON.stringify(width)};el.style.zoom=${zoom};window.scrollTo(0,0);return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))));` });
    await nativeBrowserAction(port, '.ProseMirror > p', { hover: true });
    const deadline = Date.now() + 3000; let handle;
    do { handle = (await nativeBrowserAction(port, '.milkdown-block-handle', { mode: 'observe', expression: `const r=el.getBoundingClientRect();const ops=[...el.querySelectorAll('.operation-item')];return {shown:el.dataset.show==='true',rect:r.toJSON(),operations:ops.length,reachable:ops.every(op=>{const b=op.getBoundingClientRect(),hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight&&hit&&op.contains(hit);})};` })).value; if(handle?.shown && handle?.reachable)break;await new Promise(r=>setTimeout(r,30)); } while(Date.now()<deadline);
    assert.ok(handle?.shown && handle?.reachable && handle.operations===2, JSON.stringify({width,zoom,handle}));handles.push({width,zoom,...handle});
   }
   await nativeBrowserAction(port, '#toolbar-case', { expression: `el.style.width='min(900px, 100%)';el.style.zoom=1;window.scrollTo(0,0);globalThis.toolbarHandles=${JSON.stringify(handles)};return true;` });
   const hover = await nativeBrowserAction(port, '.scratch-lock-toggle', { hover: true, ...(evidence ? { screenshot: join(evidence, 'toolbar-runtime.png') } : {}), afterInputExpression: 'return getComputedStyle(el).backgroundColor;' });
   const clicked = await nativeBrowserAction(port, '.scratch-lock-toggle', { click: true, afterInputExpression: 'return { active:globalThis.toolbarActiveColor, pending:el.disabled };' });
   await nativeBrowserAction(port, '#toolbar-case', { expression: `globalThis.toolbarTrusted=${JSON.stringify({ hover, ...clicked })};globalThis.toolbarCaptureDone=true;return true;` });
  });
  const match = /<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output); assert.ok(match, output.slice(-3000));
  const value = JSON.parse(match[1]!.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&'));
  if (evidence) writeFileSync(join(evidence, 'toolbar-runtime.json'), JSON.stringify(value, null, 2));
  return value;
 } finally { rmSync(dir, { recursive: true, force: true }); }
}
let evidence: ReturnType<typeof qualify> | undefined;
const get = () => evidence ??= qualify();
test('ScratchToolbarLayout: persistent leading search trailing actions compact gutter and active-theme icons', async () => {
 const result = await get(); assert.equal(result.layout, true); assert.equal(result.geometry.length, 6); assert.equal(result.themes.length, 3); assert.equal(result.blockHandles.length, 6);
 assert.deepEqual(result.trusted, { hover: 'rgb(40, 50, 60)', active: 'rgb(60, 70, 80)', pending: true });
});
test('ScratchSearchInteractions: first character retained query clear and keyboard focus', async () => { const result = await get(); assert.equal(result.persistentSearch, true); assert.deepEqual(result.nativeHistory, { typed: 'alpha', undo: '', redo: 'alpha', trusted: true }); });
test('ScratchLockAndDatedActions: acknowledged lock state and busy toolbar action admission', async () => { assert.equal((await get()).lockConfirmation, true); });

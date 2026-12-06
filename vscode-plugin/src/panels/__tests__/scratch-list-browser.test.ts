import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scratchListShell, renderScratchListCards, scratchListPresentation } from '../scratch-list-view.js';
import { scratchpadCard, projectScratchpad } from '../../../../src/scratchpads/projection.js';
import type { ScratchpadListResult } from '../../../../src/shared/scratchpad-list.js';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
import { nativeBrowserAction } from './fixtures/scratch-native-cdp.js';
import { parseScratchListIntent } from '../scratch-list-protocol.js';
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

test('production Chromium list debounces clear preserves input focus and caret clamps twenty inert cards and keyboard actions without delete bubbling', { timeout: 120000 }, async t => {
  const chrome = process.env['INSRC_CHROME_BIN'] ?? ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync); assert.ok(chrome, 'Chromium is required');
  const dir = mkdtempSync(join(tmpdir(), 'scratch-list-browser-')); t.diagnostic(`Retained browser evidence: ${dir}`);
  const cards = Array.from({ length: 23 }, (_, i) => {
    const body = i === 0 ? 'one\n\nthree' : i === 1 ? '<img src=x onerror="window.injected=true">' + 'wrapped '.repeat(200) : '🙂'.repeat(5000);
    const content = '# ' + (i === 0 ? '🙂'.repeat(129) : `Saved note ${i}`) + '\n\n' + body;
    return scratchpadCard(projectScratchpad({ ref: { repo: 'insrc:scratchpads:home', stableId: `note-${i}.md` }, filePath: `/fixture/note-${i}.md`, bytes: Buffer.from(content), content, sourceDigest: 'a'.repeat(64), stat: { isFile: true, ino: i + 1, size: Buffer.byteLength(content), mtimeMs: 1, identity: { dev: '1', ino: String(i + 1), mtimeNs: '1', ctimeNs: '1' } } }));
  });
  const point: ScratchpadListResult = { protocolVersion: 1, requestId: 'fixture', indexEpoch: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', generation: 1, status: 'ready', complete: true, entries: cards.slice(0, 20), totalMatches: 37, totalNotes: 37, unavailableCount: 0, reconciledAt: 1, issueCounts: {} };
  const bridge = `window.__listMessages=[];window.__samples=[];window.__violations=[];window.acquireVsCodeApi=()=>({postMessage:m=>window.__listMessages.push({...m,postedAt:performance.now()})});window.addEventListener('insrc-scratch-list-painted',e=>window.__samples.push(e.detail));window.addEventListener('securitypolicyviolation',e=>window.__violations.push(e.violatedDirective));window.__send=p=>window.dispatchEvent(new MessageEvent('message',{data:{v:1,payload:p}}));`;
  let html = scratchListShell('N').replace('<script nonce="N">', `<script nonce="N">${bridge}</script><script nonce="N">`);
  html = html.replace('</head>', '<style>:root{--vscode-editor-background:#fff;--vscode-foreground:#1f2328;--vscode-input-background:#fff;--vscode-input-foreground:#1f2328;--vscode-panel-border:#ccc}</style></head>');
  writeFileSync(join(dir, 'index.html'), html);
  let revision = 0; const evidence: Record<string, unknown> = {};
  try {
    const result = await runScratchBrowser(chrome, dir, 'scratch-result', 'N', async port => {
      const inspect = (expression: string) => nativeBrowserAction(port, 'body', { expression });
      const last = async () => inspect("return window.__listMessages.filter(m=>m.payload.type==='scratch-search').at(-1)?.payload;");
      const until = async (expression: string) => { const deadline = Date.now() + 10000; for (;;) { const value = await inspect(expression); if (value) return value; assert.ok(Date.now() < deadline, `Browser did not reach ${expression}`); await wait(20); } };
      const send = async (message: object) => { await inspect(`window.__send(${JSON.stringify(message)});return true;`); };
      const frame = (request: any, value = point, renderedCards = value.entries) => ({ type: 'scratch-result', sessionId: request.sessionId, requestId: request.requestId, queryGeneration: request.queryGeneration, query: request.query, inputAt: request.inputAt, viewRevision: ++revision, ...scratchListPresentation(value, request.query), html: renderScratchListCards(renderedCards), indexEpoch: value.indexEpoch, generation: value.generation });
      await until("return Array.isArray(window.__listMessages)&&window.__listMessages.some(m=>m.payload.type==='scratch-search');"); const initial = await last(); const initialFrame = frame(initial); await send(initialFrame);
      await until("return document.querySelectorAll('.scratch-card').length===20;");
      const measured = await inspect("return {label:document.getElementById('scratch-status').textContent,rows:[...document.querySelectorAll('.scratch-card')].map(card=>{const p=card.querySelector('.scratch-card-preview');return{height:p.clientHeight,scroll:p.scrollHeight,line:parseFloat(getComputedStyle(p).lineHeight),title:[...card.querySelector('.scratch-card-title').textContent].length,preview:p.textContent}}),images:document.images.length,injected:!!window.injected};");
      assert.match(measured.label, /Showing 20 of 37 saved notes/); assert.equal(measured.rows[0].title, 128); assert.equal(measured.rows[0].preview, 'one\n\nthree'); assert.equal(measured.images, 0); assert.equal(measured.injected, false);
      for (const row of measured.rows) assert.ok(row.height <= 3 * row.line + 1);
      assert.ok(measured.rows[1].scroll > measured.rows[1].height); assert.equal(measured.rows[2].preview.length, '🙂'.repeat(4096).length); evidence['presentation'] = { count: measured.rows.length, title: measured.rows[0].title, clamped: true, inert: true };
      await nativeBrowserAction(port, 'body', { screenshot: join(dir, 'list.png') });
      await inspect("window.__input=document.getElementById('scratch-search');window.__debounce={start:window.__listMessages.filter(m=>m.payload.type==='scratch-search').length};const change=s=>{window.__input.value=s;window.__input.dispatchEvent(new Event('input',{bubbles:true}));};change('n');setTimeout(()=>change('ne'),20);setTimeout(()=>{change('needle');setTimeout(()=>window.__debounce.before=window.__listMessages.filter(m=>m.payload.type==='scratch-search').length,130);setTimeout(()=>{window.__debounce.after=window.__listMessages.filter(m=>m.payload.type==='scratch-search').length;window.__debounce.done=true;},190);},40);return true;");
      const debounce = await until('return window.__debounce.done&&window.__debounce;'); assert.equal(debounce.before, debounce.start); assert.equal(debounce.after, debounce.start + 1); evidence['debounce'] = debounce;
      const searched = await last(); assert.equal(searched.query, 'needle');
      await nativeBrowserAction(port, '#scratch-search', { expression: 'el.focus();el.setSelectionRange(2,4);return true;' }); const searchedFrame = frame(searched); await send(searchedFrame);
      await until('return window.__samples.length===1;');
      const caret = await nativeBrowserAction(port, '#scratch-search', { expression: 'return {same:el===window.__input,value:el.value,start:el.selectionStart,end:el.selectionEnd,focused:document.activeElement===el};' });
      assert.deepEqual(caret, { same: true, value: 'needle', start: 2, end: 4, focused: true }); evidence['caret'] = caret;
      await nativeBrowserAction(port, '#scratch-clear', { click: true }); const cleared = await last(); assert.equal(cleared.query, '');
      const clearedTiming = await inspect("return window.__listMessages.filter(m=>m.payload.type==='scratch-search').at(-1);"); assert.ok(clearedTiming.postedAt - clearedTiming.payload.inputAt < 50, 'Clear must bypass debounce');
      await send({ ...searchedFrame, html: 'STALE_RESPONSE', label: 'STALE_RESPONSE' }); assert.equal(await inspect("return document.getElementById('scratch-status').textContent.includes('STALE_RESPONSE');"), false);
      const currentFrame = frame(cleared); await send(currentFrame);
      await nativeBrowserAction(port, '.scratch-open', { expression: 'el.focus();return true;', keys: [{ key: 'Enter' }] });
      evidence['keyboardOpenDispatch'] = await inspect("return {active:document.activeElement.className,disabled:document.querySelector('.scratch-open').disabled,status:document.getElementById('scratch-status').textContent};");
      await until("return window.__listMessages.some(m=>m.payload.type==='scratch-open');");
      assert.equal(await inspect("return window.__listMessages.filter(m=>m.payload.type==='scratch-open').length;"), 1);
      await nativeBrowserAction(port, '.scratch-delete', { expression: 'el.focus();window.__delete=el;return true;', keys: [{ key: 'Enter' }] });
      await until("return window.__listMessages.some(m=>m.payload.type==='scratch-delete');");
      const deletion = await inspect("return window.__listMessages.filter(m=>m.payload.type==='scratch-delete').at(-1).payload;");
      assert.equal(await inspect("return window.__listMessages.filter(m=>m.payload.type==='scratch-open').length;"), 1, 'Delete must not bubble to Open');
      assert.equal(await inspect("return window.__delete.getAttribute('aria-disabled');"), 'true');
      assert.equal(await inspect('return document.activeElement===window.__delete;'), true, 'Pending row retains its keyboard focus without a later focus-restoring callback');
      await nativeBrowserAction(port, '.scratch-delete', { keys: [{ key: 'Enter' }] });
      await nativeBrowserAction(port, '.scratch-delete', { click: true });
      assert.equal(await inspect("return window.__listMessages.filter(m=>m.payload.type==='scratch-delete').length;"), 1, 'Pending row cannot dispatch another keyboard deletion');
      await send({ ...deletion, type: 'scratch-action', outcome: 'cancelled', message: 'Deletion cancelled. Save or revert the note.' });
      assert.equal(await inspect("return window.__delete===document.querySelector('.scratch-delete')&&document.activeElement===window.__delete&&!window.__delete.disabled&&window.__delete.getAttribute('aria-disabled')==='false';"), true);
      assert.equal(await nativeBrowserAction(port, '#scratch-search', { expression: 'return el.value;' }), ''); evidence['cancelledDeletion'] = { sameNode: true, focus: true, noOpen: true };
      await nativeBrowserAction(port, '.scratch-delete', { click: true }); await nativeBrowserAction(port, '#scratch-search', { click: true });
      await send({ ...deletion, type: 'scratch-action', outcome: 'cancelled', message: 'Deletion cancelled. Save or revert the note.' });
      assert.equal(await nativeBrowserAction(port, '#scratch-search', { expression: 'return document.activeElement===el;' }), true, 'Cancellation cannot steal focus after the user moved to search');
      await inspect("document.body.tabIndex=-1;document.body.focus();window.__cancelFocusCalls=0;window.__originalButtonFocus=window.__delete.focus;window.__delete.focus=function(...args){window.__cancelFocusCalls++;return window.__originalButtonFocus.apply(this,args);};return true;");
      await send({ ...deletion, type: 'scratch-action', outcome: 'cancelled', message: 'Delayed cancellation after another pane opened.' });
      assert.deepEqual(await inspect('return {calls:window.__cancelFocusCalls,body:document.activeElement===document.body};'), {calls:0,body:true}, 'A delayed cancellation never calls focus to reactivate a retained browse document');
      await inspect('window.__delete.focus=window.__originalButtonFocus;return true;');
      const deletionRevision = ++revision; await send({ ...deletion, type: 'scratch-action', outcome: 'deleted', viewRevision: deletionRevision, message: 'Note deleted.' });
      await send(currentFrame); assert.equal(await inspect("return !!document.querySelector('.scratch-card[data-id=\"note-0.md\"]');"), false, 'Old same-query response cannot resurrect a deleted row');
      await send(frame(cleared, { ...point, entries: cards.slice(1, 21) })); assert.equal(await inspect("return document.querySelectorAll('.scratch-card').length;"), 20);
      for (const [key, value, text] of [
        ['empty', { ...point, entries: [], totalNotes: 0, totalMatches: 0 }, 'No scratchpads yet'],
        ['no-matches', { ...point, entries: [], totalMatches: 0 }, 'No matches'],
        ['indexing', { ...point, complete: false, status: 'indexing' as const }, 'count incomplete'],
        ['degraded', { ...point, complete: false, status: 'degraded' as const, unavailableCount: 2, totalMatches: 35, issueCounts: { unreadable: 2 } }, '2 notes unavailable'],
      ] as const) { await send(frame(cleared, value)); const label = await inspect("return document.getElementById('scratch-status').textContent;"); assert.ok(label.includes(text), label); evidence[key] = true; }
      const hostileQuery = '</script><img src=x onerror="window.injected=true">';
      await nativeBrowserAction(port, '#scratch-search', { click: true, text: hostileQuery });
      await until(`return window.__listMessages.filter(m=>m.payload.type==='scratch-search').at(-1)?.payload.query===${JSON.stringify(hostileQuery)};`);
      const hostile = await last(); assert.ok(parseScratchListIntent({ v: 1, payload: hostile }));
      await send(frame(hostile, { ...point, entries: [], totalMatches: 0 }));
      assert.equal(await nativeBrowserAction(port, '#scratch-search', { expression: 'return el.value;' }), hostileQuery);
      assert.equal(await inspect('return document.images.length;'), 0); assert.equal(await inspect('return !!window.injected;'), false); evidence['hostileQueryInert'] = true;
      await send({ type: 'scratch-error', sessionId: hostile.sessionId, requestId: hostile.requestId, queryGeneration: hostile.queryGeneration, query: hostile.query, viewRevision: ++revision, message: '<img src=x onerror="window.injected=true"> Retry' });
      assert.equal(await inspect("return document.images.length;"), 0); assert.equal(await inspect('return !!window.injected;'), false); assert.match(await inspect("return document.getElementById('scratch-status').textContent;"), /<img/);
      const samples = await inspect('return window.__samples;'); assert.ok(samples.length >= 1); assert.ok(samples[0].paintedAt - samples[0].inputAt >= 150); evidence['paintSamples'] = samples;
      assert.deepEqual(await inspect('return window.__violations;'), []);
      assert.equal(await inspect("return window.__listMessages.some(m=>['send-to-chat','submit-turn'].includes(m.payload.type));"), false);
      await inspect(`const out=document.createElement('pre');out.id='scratch-result';out.textContent=${JSON.stringify(JSON.stringify({ passed: true, ...evidence }))};document.body.append(out);return true;`);
    });
    assert.match(result, /passed/); writeFileSync(join(dir, 'result.json'), JSON.stringify({ passed: true, evidence }, null, 2));
  } catch (error) { writeFileSync(join(dir, 'result.json'), JSON.stringify({ passed: false, error: String(error), evidence }, null, 2)); throw error; }
});

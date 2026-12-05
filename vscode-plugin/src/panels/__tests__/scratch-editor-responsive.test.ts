import {createHash} from 'node:crypto';
import {scratchJournalBootstrap} from './fixtures/scratch-journal-bootstrap.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scratchEditorHtml } from '../scratch-editor-html.js';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';

test('production scratchpad preserves usable text bounds across narrow and wide editor viewports', async t => {
  const chrome = process.env['INSRC_CHROME_BIN'] ?? ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
  assert.ok(chrome);
  const dir = mkdtempSync(join(tmpdir(), 'scratch-responsive-'));
  t.diagnostic(`Retained responsive browser evidence: ${dir}`);
  const { bundleScratchEditor } = await import('../../../esbuild.mjs');
  await bundleScratchEditor(dir);
  const source = '# Dirty\n\nEditable body.\n';
  let frame = scratchEditorHtml({ script: 'vscode-webview://fixture/editor.js', style: 'vscode-webview://fixture/editor.css', cspSource: 'vscode-webview://fixture', workerSource: readFileSync(join(dir, 'validator.js'), 'utf8'), findWorkerSource: readFileSync(join(dir, 'find-worker.js'), 'utf8') }, 'responsive_nonce', 'responsive');
  const driver = `${scratchJournalBootstrap}window.framesSent=[];window.acquireVsCodeApi=()=>({postMessage:m=>{framesSent.push(m);if(scratchFixtureJournal(m))return;if(m.type==='editor-ready')setTimeout(()=>window.dispatchEvent(new MessageEvent('message',{data:{type:'document-state',paneSessionId:'responsive',version:1,digest:${JSON.stringify(createHash('sha256').update(source).digest('hex'))},markdown:${JSON.stringify(source)},locked:false}})),0);}});`;
  frame = frame.replace('<main id="scratch-editor"', `<script nonce="responsive_nonce">${driver}</script><main id="scratch-editor"`);
  writeFileSync(join(dir, 'index.html'), `<!doctype html><iframe id="pane" style="border:0;width:222px;height:800px"></iframe><script>
  (async()=>{try{const pane=document.getElementById('pane');await new Promise(r=>{pane.onload=r;pane.srcdoc=${JSON.stringify(frame).replaceAll('<', '\\u003c')};});const w=pane.contentWindow;
    const end=Date.now()+20000;while(!w.framesSent?.some(m=>m.type==='editor-initialized'&&m.success)){if(Date.now()>end)throw Error('Responsive renderer not initialized');await new Promise(r=>setTimeout(r,20));}
    const rows=[];for(const width of [222,320,600,601,1200,222]){pane.style.width=width+'px';await new Promise(r=>w.requestAnimationFrame(()=>w.requestAnimationFrame(r)));
      const editor=w.document.querySelector('.ProseMirror'),h=editor.querySelector('h1'),p=editor.querySelector('p'),hr=h.getBoundingClientRect(),pr=p.getBoundingClientRect();
      rows.push({width,viewport:w.innerWidth,headingWidth:hr.width,bodyWidth:pr.width,left:hr.left,right:hr.right,padding:w.getComputedStyle(editor).paddingInlineStart,source:h.textContent+'|'+p.textContent});}
    const pre=document.createElement('pre');pre.id='responsive-result';pre.textContent=JSON.stringify({rows,writes:w.framesSent.filter(m=>['draft','save','send-selection'].includes(m.type))});document.body.append(pre);
  }catch(error){const pre=document.createElement('pre');pre.id='scratch-error';pre.textContent=String(error);document.body.append(pre);}})();</script>`);
  const html = await runScratchBrowser(chrome, dir, 'responsive-result');
  const match = /<pre id="responsive-result">([\s\S]*?)<\/pre>/.exec(html);
  assert.ok(match, html);
  const result = JSON.parse(match[1]!.replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
  writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2));
  assert.deepEqual(result.writes, []);
  for (const row of result.rows) {
    assert.equal(row.viewport, row.width);
    assert.ok(row.headingWidth >= 120, JSON.stringify(row));
    assert.ok(row.bodyWidth >= 120, JSON.stringify(row));
    assert.ok(row.left >= 0 && row.right <= row.viewport, JSON.stringify(row));
    assert.equal(row.source, 'Dirty|Editable body.');
    assert.equal(row.padding,'16px','Approved compact scratchpad inset remains constant at every width');
  }
});

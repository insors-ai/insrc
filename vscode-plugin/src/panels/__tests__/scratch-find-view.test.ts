import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {runScratchBrowser} from './fixtures/scratch-browser-runner.js';

async function qualify(){
  const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);
  const dir=mkdtempSync(join(tmpdir(),'insrc-find-view-'));
  try{
    await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-find-view-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
    writeFileSync(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="./fixture.css"><script defer src="./fixture.js"></script>');
    const output=await runScratchBrowser(chrome,dir);const match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);
    return JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
  }finally{rmSync(dir,{recursive:true,force:true});}
}
// Shared substantive real-editor run; both named tests assert different outcomes.
let evidence:ReturnType<typeof qualify>|undefined;
const get=()=>evidence??=qualify();
test('prose and owned-caption Find presentation is precise bounded and view-only in the actual pane',async()=>{
  const d=await get();assert.equal(d.prose.total,1203);assert.equal(d.prose.window,1000);assert.equal(d.prose.currentText,'release');assert.equal(d.prose.precise,true);assert.ok(d.prose.inlineParts>1);
  assert.ok(d.prose.decorations<=1003);assert.equal(d.prose.sameDoc,true);assert.equal(d.prose.sameSelection,true);
  assert.equal(d.caption.text,'release');for(const key of ['precise','outsideEditor','inert','scrolled','focus'])assert.equal(d.caption[key],true,key);
  for(const key of ['sameMarkdown','sameDoc','sameSelection','domSelection','focus'])assert.equal(d.invariants[key],true,key);
  assert.equal(d.invariants.mutations,0);assert.equal(d.invariants.unauthorized,0);assert.equal(d.invariants.failures,0);assert.ok(d.invariants.transactions>0);
  assert.equal(d.integration.total,1203);assert.equal(d.integration.scans,1);assert.ok(d.integration.windows>=2);
  for(const key of ['shifted','bounded','focus'])assert.equal(d.integration[key],true,key+JSON.stringify(d.integration));
});
test('caption rectangle fallback survives scroll resize and retains source-edit paint only as searching until fresh results or disposal',async()=>{
  const d=await get();for(const key of ['throttled','preciseAfterScroll','preciseAfterResize','sameCaption','cleared','docRetained','countRetained','searchingVisible','disabled','renewedCurrent','captionRetained','queryCleared','closeCleared','disposed'])assert.equal(d[key],true,key);
  assert.ok(d.reveals>=3);assert.equal(d.invariants.unauthorized,0);assert.equal(d.invariants.mutations,0);
});

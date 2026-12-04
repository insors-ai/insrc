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
    await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-find-code-viewport-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
    writeFileSync(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="./fixture.css"><script defer src="./fixture.js"></script>');
    const output=await runScratchBrowser(chrome,dir);const match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);
    return JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
  }finally{rmSync(dir,{recursive:true,force:true});}
}

test('long CodeMirror viewport and folded gaps preserve visible match highlights without rescanning source',async()=>{
 const d=await qualify();
 for(const key of ['deep','folded']){
  const row=d[key];assert.equal(row.phase,'ready');assert.equal(row.total,5000);assert.ok(row.visibleMatches.length>5,key);
  assert.deepEqual(row.highlighted,row.visibleMatches,key+': every visible occurrence is highlighted');assert.equal(row.sourceUnchanged,true);
 }
 assert.ok(d.scans.initial > 0, 'initial search is observed');assert.equal(d.scans.afterViewportAndFold,d.scans.initial,'scroll/fold windows do not issue source scans');
 assert.ok(d.deep.visible[0].from>60000);assert.ok(d.folded.viewport.windows.length>1);assert.equal(d.noWrite,true);
 if(process.env['INSRC_FIND_VIEWPORT_EVIDENCE'])writeFileSync(process.env['INSRC_FIND_VIEWPORT_EVIDENCE'],JSON.stringify(d,null,2));
});

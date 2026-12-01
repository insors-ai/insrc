import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
import { DATED_SEAMS_PNG } from './fixtures/scratch-dated-seams-source.js';
async function qualify() {
 const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);
 const dir=mkdtempSync(join(tmpdir(),'insrc-dated-find-'));
 try {
  await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-dated-find-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
  writeFileSync(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="./fixture.css"><script defer src="./fixture.js"></script>');
  mkdirSync(join(dir,'assets'));writeFileSync(join(dir,'assets','dated-probe.png'),Buffer.from(DATED_SEAMS_PNG,'base64'));
  const output=await runScratchBrowser(chrome,dir), match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);
  const result=JSON.parse(match[1]!.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&'));
  if(process.env['INSRC_DATED_FIND_EVIDENCE'])writeFileSync(process.env['INSRC_DATED_FIND_EVIDENCE'],JSON.stringify(result,null,2));
  return result;
 } finally {rmSync(dir,{recursive:true,force:true});}
}
let evidence: ReturnType<typeof qualify>|undefined;
const get=()=>evidence??=qualify();
test('live Find counts hidden and unsaved rich content and expands only the authorized target day before precise reveal',async()=>{
 const d=await get();assert.equal(d.fullCount,7);for(const key of ['flatStates','boundaryCaption','unsaved','hiddenProseCaptionCode','canonicalHeadings','passive','targetOnly','locked','foldedGap','sourceUnchanged'])assert.equal(d[key],true,key);
});
test('canceled day reveal preserves collapse preferences and viewport windows change without rescanning source',async()=>{
 const d=await get();for(const key of ['noRescan','revokedLive','canceled','noLatentPreference','stale','focus','sourceUnchanged'])assert.equal(d[key],true,key);
});

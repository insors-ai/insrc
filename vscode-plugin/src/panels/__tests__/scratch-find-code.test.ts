import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {runScratchBrowser} from './fixtures/scratch-browser-runner.js';
async function qualify(){
 const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);const dir=mkdtempSync(join(tmpdir(),'insrc-find-code-'));
 try{await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-find-code-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});writeFileSync(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="./fixture.css"><script defer src="./fixture.js"></script>');const output=await runScratchBrowser(chrome,dir);const match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);return JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));}finally{rmSync(dir,{recursive:true,force:true});}
}
let evidence:ReturnType<typeof qualify>|undefined;const get=()=>evidence??=qualify();
test('actual nested CodeMirror folds reveal exact current Find highlights while locked and editable',async()=>{const d=await get();assert.equal(d.modes.length,2);for(const m of d.modes){assert.equal(m.readonly,m.locked);assert.equal(m.hidden,true);assert.equal(m.folds,0);assert.equal(m.highlight,'release');assert.equal(m.visible,true);for(const k of ['sameDoc','sameSelection','sameOuterDoc','sameOuterSelection','focus'])assert.equal(m[k],true,k);}assert.equal(d.preview.readonly,true);assert.equal(d.preview.sourceVisible,true);assert.equal(d.preview.highlight,'release');assert.equal(d.preview.focus,true);assert.equal(d.sameMarkdown,true);assert.equal(d.mutations,0);});
test('lazy CodeMirror Find rejects stale foreign and mismatched owners without changing source or selection',async()=>{const d=await get();assert.equal(d.lazy.initiallyLazy,true);assert.equal(d.lazy.count,4);assert.equal(d.lazy.highlight,'release');assert.equal(d.lazy.focus,true);for(const k of ['stale','foreignRefused','mismatchRefused','sameMarkdown','sameDoc','sameSelection'])assert.equal(d[k],true,k);assert.equal(d.mutations,0);assert.equal(d.failures,1);});

test('day expansion code mounting and viewport replies share one bounded navigation deadline',async()=>{const d=await get();for(const row of [d.sharedDeadline,d.churnDeadline]){assert.ok(row.elapsed>=1800&&row.elapsed<2700,JSON.stringify(row));assert.equal(row.reveals,0);}assert.equal(d.sharedDeadline.unchanged,true);assert.equal(d.sharedDeadline.focus,true);});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,writeFileSync,existsSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
test('scratch failed-draft fallback preserves full Markdown and embedded controls own file paste drop and Undo',async()=>{
 const chrome=['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);const dir=mkdtempSync(join(tmpdir(),'scratch-round2-probes-'));
 try {
 await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-failure-controls-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
 writeFileSync(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script defer src="fixture.js"></script>');
 const html=await runScratchBrowser(chrome,dir);const match=html.match(/<pre id="scratch-result">([\s\S]*?)<\/pre>/);assert.ok(match,html);const data=JSON.parse(match[1]!.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&'));
 assert.equal(data.inputSave.focused,true);assert.equal(data.inputSave.prevented,true);assert.equal(data.inputSave.nativeActions[0]?.type,'save');
 assert.equal(data.inputUndo.focused,true);assert.equal(data.inputUndo.prevented,false);assert.deepEqual(data.inputUndo.nativeActions,[]);
 for(const row of [data.inputImagePaste,data.inputImageDrop]){assert.equal(row.focused,true);assert.equal(row.prevented,false);assert.equal(row.uploads,0);assert.equal(row.drafts,0);assert.equal(row.after,row.before);}
 for(const failure of [data.failedRecoveryFallback,data.failedDeliveryFallback]){assert.notEqual(failure.local,failure.source);assert.equal(failure.pending,true);assert.equal(failure.failed,true);assert.equal(failure.fallbackVisible,true);assert.equal(failure.fallbackEnabled,false);assert.equal(failure.openTextSent,false);assert.equal(failure.fullCopyExact,true);assert.equal(failure.copyReadonly,true);assert.equal(failure.localAfterDispose,'');}assert.ok(data.failedDeliveryFallback.localLength>1000000); assert.notEqual(data.failedRecoveryFallback.local,data.failedRecoveryFallback.source);assert.equal(data.failedRecoveryFallback.pending,true);assert.equal(data.failedRecoveryFallback.fallbackVisible,true);assert.equal(data.failedRecoveryFallback.fallbackEnabled,false);assert.equal(data.failedRecoveryFallback.openTextSent,false);assert.equal(data.failedRecoveryFallback.copy,data.failedRecoveryFallback.local);assert.equal(data.failedRecoveryFallback.copyReadonly,true);assert.equal(data.failedRecoveryFallback.localAfterDispose,'');
 }finally{rmSync(dir,{recursive:true,force:true});}
});

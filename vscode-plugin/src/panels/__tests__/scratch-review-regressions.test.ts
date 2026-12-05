import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,writeFileSync,rmSync,existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
import { ScratchRendererState } from '../scratch-editor-state.js';
import { SCRATCH_NOTE_BYTES,type ScratchDraftProposal } from '../scratch-editor-protocol.js';

test('scratch rejected-size staging leaves recoverable state and generation unchanged',()=>{
  for(const value of ['x'.repeat(SCRATCH_NOTE_BYTES+1),'😀'.repeat(SCRATCH_NOTE_BYTES/4+1),'\u0000'.repeat(400000)]){
    const sent:ScratchDraftProposal[]=[];
    const state=new ScratchRendererState('bounds_review',{version:1,digest:'a'.repeat(64),markdown:'# Before\n'},draft=>sent.push(draft));
    assert.throws(()=>state.stage(value),/limits/);
    assert.equal(state.markdown,'# Before\n');assert.equal(state.draftSeq,0);assert.equal(state.hasPending,false);assert.equal(state.conflicted,false);assert.deepEqual(sent,[]);
    assert.equal(state.canStage("# After\n"),true);state.stage("# After\n");assert.equal(state.markdown,"# After\n");assert.equal(state.draftSeq,1);assert.equal(sent.length,1);
  }
});

test('scratch bounds reject local and CodeMirror edits safely and link field paste waits for confirmation',async()=>{
  const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);
  const dir=mkdtempSync(join(tmpdir(),'scratch-review-regressions-'));
  try {
    await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-review-regressions-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
    writeFileSync(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script defer src="fixture.js"></script>');
    const html=await runScratchBrowser(chrome,dir),match=html.match(/<pre id="scratch-result">([\s\S]*?)<\/pre>/);assert.ok(match,html);
    const data=JSON.parse(match[1]!.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&'));
    for(const row of data.rejected){assert.equal(row.after,row.before,row.kind);assert.equal(row.afterSequence,row.sequence,row.kind);assert.equal(row.afterDrafts,row.drafts,row.kind);assert.equal(row.failed,false,row.kind);assert.match(row.status,/not inserted/,row.kind);if(row.kind==='code')assert.equal(row.innerAfter,row.innerBefore,'CodeMirror must also revert a rejected edit');}
    assert.deepEqual(data.beforeCancel,{prevented:false,focused:true,visible:true,input:'https://new.test',markdown:data.source,drafts:0});
    assert.equal(data.afterCancel,data.source);assert.deepEqual(data.beforeConfirm,{input:'https://new.test',markdown:data.source,drafts:0});
    assert.equal(data.afterConfirm,'[Before](https://new.test)\n');assert.equal(data.drafts,0);assert.equal(data.reserved,1);assert.equal(data.frames,1);assert.equal(data.uncompiled,true);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,readFile,writeFile,rm,readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
import { nativeBrowserAction } from './fixtures/scratch-native-cdp.js';
import { scratchHostWorkerBytes } from './fixtures/scratch-host-worker-bundle.js';
import { createScratchHostValidator } from '../scratch-validation-host.js';
import { ScratchDocumentController,scratchDigest } from '../scratch-editor-provider.js';
import { ScratchRecoveryStore } from '../scratch-editor-recovery.js';
import type { ScratchHostToEditor } from '../scratch-editor-protocol.js';
let result:Promise<any>|undefined;
async function qualify(){
 const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome,'Chrome required');
 const dir=await mkdtemp(join(tmpdir(),'scratch-deferred-compile-'));
 try{
  await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-deferred-compile-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
  await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-compile-probe-worker.ts',import.meta.url))],outfile:join(dir,'compile-probe.js'),bundle:true,platform:'browser',conditions:['worker'],format:'iife',target:'chrome120',logLevel:'silent'});
  const probe=await readFile(join(dir,'compile-probe.js'),'utf8');await writeFile(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script type="application/json" id="scratch-compile-probe">'+JSON.stringify(probe).replaceAll('<','\\u003c')+'</script><script defer src="fixture.js"></script>');
  const output=await runScratchBrowser(chrome,dir,'scratch-result','',async port=>{
   const act=(selector:string,options:Parameters<typeof nativeBrowserAction>[2])=>nativeBrowserAction(port,selector,options);
   for(let index=0;index<3;index++){
    const end=Date.now()+30000;while(!(await act('body',{mode:'observe',expression:`return globalThis.compileReady===${index};`})).value){assert.ok(Date.now()<end,'fixture ready '+index);await new Promise(r=>setTimeout(r,20));}
    await act('.ProseMirror > p',{expression:"el.scrollIntoView({block:'center'});return true;"});
    await act('.ProseMirror > p',{click:true,keys:[{key:'End'}],text:' '});
    await act('.ProseMirror',{keys:[{key:'b',ctrl:true}],text:'boldTyped',afterTextKeys:[{key:'b',ctrl:true}]});
    for(let edit=0;edit<20;edit++)await act('.ProseMirror',{text:'z'});
    await act('.milkdown-code-block',{expression:"el.scrollIntoView({block:'center'});return true;"});
    await act('.cm-content',{click:true,keys:[{key:'End'}],text:' codeTyped'});
    await act('.ProseMirror td p',{expression:"el.scrollIntoView({block:'center'});return true;"});
    await act('.ProseMirror td p',{click:true,keys:[{key:'End'}],text:'tableTyped'});
    await act('body',{expression:`globalThis.compileDone=${index};return true;`});
   }
  });
  const match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);const data=JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
  const workerPath=join(dir,'host.cjs');await writeFile(workerPath,await scratchHostWorkerBytes());
  for(const [index,row]of data.rows.entries()){
   const host=createScratchHostValidator(workerPath),store=new ScratchRecoveryStore(join(dir,`recovery-${index}`));let native={version:1,markdown:row.source},applies=0;const messages:ScratchHostToEditor[]=[],warnings:string[]=[];const uri=pathToFileURL(join(dir,`note-${index}.md`)).href;
   const controller=new ScratchDocumentController({read:()=>native,retainDraft:d=>store.retain(uri,d),draftApplied:async d=>{await store.clearApplied(uri,d);},validation:host.client,admit:(source,draft,base,identity)=>host.client.run({source,draft,baseKey:`${base.version}:${base.digest}`,identity}),warn:message=>warnings.push(message),applyEdit:async edit=>{applies++;native={version:native.version+1,markdown:native.markdown.slice(0,edit.start)+edit.text+native.markdown.slice(edit.end)};controller.documentChanged();return true;}});
   const pane=`host_${index}`,draft={type:'draft' as const,paneSessionId:pane,draftSeq:row.frames,editId:`edit_${row.frames}`,baseVersion:1,baseDigest:scratchDigest(row.source),markdown:row.markdown,apply:false};
   try{await host.client.ready;controller.addPane(pane,message=>{messages.push(message);},false);await controller.receive(pane,draft);assert.equal(native.markdown,row.source);assert.equal(applies,0,'compiled text alone cannot apply');await controller.receive(pane,{...draft,apply:true});await controller.flush();assert.equal(native.markdown,row.markdown,JSON.stringify({name:row.name,messages,warnings}));assert.equal(applies,1);assert.ok(messages.some(m=>m.type==='apply-ack'));assert.equal(messages.some(m=>m.type==='conflict'),false);row.hostProof=true;}finally{await controller.dispose();await host.dispose();}
  }
  // Persist only the positive prefix. A newer accepted live edit exists in
  // unpersistedTail but receives no durable receipt and must not be recovered.
  const records=[];
  for(const [index,row]of data.rows.entries()){
   const path=join(dir,`durable-${index}`),storage=new ScratchRecoveryStore(path,{windowSessionId:row.header.windowSessionId});
   await storage.beginJournal(row.header);
   for(const frame of row.durableFrames)await storage.appendJournal(frame);
   assert.equal(row.unpersistedTail.fromSeq,row.frames);
   await storage.releaseJournal(row.header);
   const reopened=await new ScratchRecoveryStore(path).listJournals(row.header.documentUri,row.fingerprint);
   assert.equal(reopened.problems.length,0);assert.equal(reopened.records.length,1);
   const record=reopened.records[0]!;assert.equal(record.durableThroughSeq,row.frames);assert.equal(record.frames.length,row.frames);
   records.push(record);
  }
  const historical=JSON.parse(await readFile(new URL('./fixtures/scratch-empty-list-legacy.json',import.meta.url),'utf8'));
  const historicalRoot=join(dir,'historical'),historicalStore=new ScratchRecoveryStore(historicalRoot,{windowSessionId:historical.record.header.windowSessionId});
  await historicalStore.beginJournal(historical.record.header);
  for(const frame of historical.record.frames)await historicalStore.appendJournal(frame);
  await historicalStore.releaseJournal(historical.record.header);
  const beforeHistorical=await Promise.all((await readdir(historicalRoot)).sort().map(async name=>[name,await readFile(join(historicalRoot,name),'utf8')]));
  const historicalDiscovery=await new ScratchRecoveryStore(historicalRoot).listJournals(historical.record.header.documentUri);
  assert.equal(historicalDiscovery.problems.length,0);assert.deepEqual(JSON.parse(JSON.stringify(historicalDiscovery.records)),[historical.record]);
  records.push(historicalDiscovery.records[0],historicalDiscovery.records[0]);
  const replay=join(dir,'durable-browser');await import('node:fs/promises').then(fs=>fs.mkdir(replay));
  await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-durable-recovery-browser.ts',import.meta.url))],outfile:join(replay,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
  await writeFile(join(replay,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script>window.addEventListener("error",e=>{const pre=document.createElement("pre");pre.id="scratch-error";pre.textContent=String(e.message);(document.body||document.documentElement).append(pre)});</script><script type="application/json" id="durable-formats">["markdown","markdown","markdown","markdown","plain-text"]</script><script type="application/json" id="durable-reference">'+JSON.stringify(historical.expectedMarkdown).replaceAll('<','\\u003c')+'</script><script type="application/json" id="durable-records">'+JSON.stringify(records).replaceAll('<','\\u003c')+'</script><script defer src="fixture.js"></script>');
  const recoveredOutput=await runScratchBrowser(chrome,replay),recoveredMatch=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(recoveredOutput);assert.ok(recoveredMatch,recoveredOutput);
  const copies=JSON.parse(recoveredMatch[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
  assert.equal(copies.length,5);assert.equal(copies[3].text,historical.expectedMarkdown,'original Enter/dash/Space journal yields the exact explicit copy');
  assert.equal(copies[3].checkpoint.draftSeq,3);
  assert.equal(copies[4].format,'plain-text');assert.equal(copies[4].plainReferenceExact,true);
  assert.deepEqual(await Promise.all((await readdir(historicalRoot)).sort().map(async name=>[name,await readFile(join(historicalRoot,name),'utf8')])),beforeHistorical,'recovery never rewrites or discards historical data');
  data.historicalRecovery={exactCopy:true,plainReferenceExact:true,originalRecordsUnchanged:true,codecFingerprint:historical.record.header.codecFingerprint,frames:3};
  for(const [index,row]of data.rows.entries()){
   assert.equal(copies[index].text,row.markdown,'fresh worker recovers exactly the reopened durable prefix, excluding newer live edits');
   assert.equal(copies[index].checkpoint.draftSeq,row.frames);row.durableRecovery=true;
   delete row.header;delete row.durableFrames;delete row.unpersistedTail;
  }
  const evidence=process.env['INSRC_COMPILE_EVIDENCE'];if(evidence)await writeFile(evidence,JSON.stringify(data,null,2));return data;
 }finally{await rm(dir,{recursive:true,force:true});}
}
const get=()=>result??=qualify();
test('ScratchDeferredCompile: actual configured workers mirror trusted rich edits without full Markdown work before explicit compilation',async()=>{const data=await get();assert.equal(data.rows.length,3);for(const row of data.rows){assert.ok(row.frames>=22);assert.equal(row.before.parse,1);assert.equal(row.before.serialize,0);assert.equal(row.before.intent,0);assert.equal(row.actualIntent,row.expectedIntent);assert.equal(row.hostProof,true);assert.equal(row.packaged,true);assert.equal(row.nonrepresentableRefused,true);}});
test('ScratchJournalRecovery: fresh configured workers replay exact rich LF CRLF and dated empty-marker prefixes into explicit copies',async()=>{const data=await get();for(const row of data.rows){assert.equal(row.recovery,true);assert.equal(row.durableRecovery,true);assert.equal(row.localRecovery,true);assert.ok(row.markdown.includes('codeTyped'));assert.ok(row.markdown.includes('tableTyped'));assert.equal(row.hostProof,true);}});

test('ScratchEmptyListRecovery: actual historical codec2 Enter dash Space journal produces an exact copy without changing its records',async()=>{const data=await get();assert.deepEqual(data.historicalRecovery,{exactCopy:true,plainReferenceExact:true,originalRecordsUnchanged:true,codecFingerprint:'bbf45a01d638b6ae071df2b13fbd0c610d3f86764405b72b505d39271b254e77',frames:3});});

test('ScratchExplicitFlush: actual Save expedites an uncompiled configured candidate and waits for proof and exact native acknowledgement',async()=>{const data=await get();for(const row of data.rows)assert.equal(row.explicitSave,true);});

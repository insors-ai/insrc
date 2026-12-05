import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {runScratchBrowser} from './fixtures/scratch-browser-runner.js';
import {nativeBrowserAction} from './fixtures/scratch-native-cdp.js';
import {scratchHostWorkerBytes} from './fixtures/scratch-host-worker-bundle.js';
import {ScratchDocumentController} from '../scratch-editor-provider.js';
import {ScratchRecoveryStore} from '../scratch-editor-recovery.js';
import {createScratchHostValidator} from '../scratch-validation-host.js';
import type {ScratchEditorToHost,ScratchHostToEditor} from '../scratch-editor-protocol.js';
const delay=(ms:number)=>new Promise(r=>setTimeout(r,ms));
let result:Promise<any>|undefined;
async function qualify(){
 const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);
 const dir=await mkdtemp(join(tmpdir(),'scratch-production-idle-'));
 let controller:ScratchDocumentController|undefined,host:ReturnType<typeof createScratchHostValidator>|undefined;
 try{
  await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-production-idle-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
  await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-compile-probe-worker.ts',import.meta.url))],outfile:join(dir,'compile-probe.js'),bundle:true,platform:'browser',conditions:['worker'],format:'iife',logLevel:'silent'});
  const probe=await readFile(join(dir,'compile-probe.js'),'utf8');
  await writeFile(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script type="application/json" id="scratch-compile-probe">'+JSON.stringify(probe).replaceAll('<','\\u003c')+'</script><script defer src="fixture.js"></script>');
  const worker=join(dir,'host.cjs');await writeFile(worker,await scratchHostWorkerBytes());host=createScratchHostValidator(worker);await host.client.ready;
  const source='# Notes\n\n## 2026-12-04\n\n### 2026-12-04T14:50:59.999+05:30\n\nBody paragraph.\n\n```text\ncodeValue\n```\n\n| Name | Value |\n| --- | --- |\n| row | cellValue |\n';
  let native={version:1,markdown:source},applies=0,holdAcks=false,proofs=0,lastAck:ScratchHostToEditor|undefined;const messages:ScratchHostToEditor[]=[],held:ScratchHostToEditor[]=[],warnings:string[]=[],posted:ScratchEditorToHost[]=[];
  const uri=pathToFileURL(join(dir,'note.md')).href,store=new ScratchRecoveryStore(join(dir,'recovery'),{windowSessionId:'production_window'}),validator=host.client;
  controller=new ScratchDocumentController({read:()=>native,retainDraft:d=>store.retain(uri,d),draftApplied:d=>store.clearApplied(uri,d),validation:validator,
   journal:{documentUri:uri,windowSessionId:'production_window',begin:h=>store.beginJournal(h),append:f=>store.appendJournal(f),release:h=>store.releaseJournal(h),clear:(h,c,owns)=>store.clearAppliedJournal(h,c,owns)},
   admit:(original,draft,base,identity)=>{proofs++;return validator.run({source:original,draft,baseKey:`${base.version}:${base.digest}`,identity});},warn:m=>warnings.push(m),
   applyEdit:async edit=>{applies++;native={version:native.version+1,markdown:native.markdown.slice(0,edit.start)+edit.text+native.markdown.slice(edit.end)};controller!.documentChanged();return true;},});
  controller.addPane('production_idle',message=>{if(message.type==='apply-ack')lastAck=message;if(holdAcks&&message.type==='apply-ack')held.push(message);else messages.push(message);},false);
  const output=await runScratchBrowser(chrome,dir,'scratch-result','',async port=>{
   const act=(selector:string,options:Parameters<typeof nativeBrowserAction>[2])=>nativeBrowserAction(port,selector,options);
   const observe=async(expression:string)=>(await act('body',{mode:'observe',expression})).value;
   let cursor=0;
   const pump=async()=>{
    if(!await observe('return typeof globalThis.productionReceive==="function";'))return;
    for(let rounds=0;rounds<20;rounds++){
     const batch=await observe(`return (globalThis.productionOutbound??[]).slice(${cursor});`) as {message:ScratchEditorToHost;at:number}[];cursor+=batch.length;
     for(const row of batch){const message=row.message;posted.push(message);if(['journal-negotiate','journal-open','journal-frame','journal-draft','draft'].includes(message.type))await controller!.receive('production_idle',message);else if(message.type==='validate-draft')await controller!.validate('production_idle',message.draftSeq,message.editId,message.baseVersion,message.baseDigest);}
     const deliver=messages.splice(0);for(const message of deliver)await act('body',{expression:`globalThis.productionReceive(${JSON.stringify(message)});return true;`});
     if(!batch.length&&!deliver.length)break;await delay(5);
    }
   };
   const until=async(check:()=>Promise<boolean>,label:string)=>{const end=Date.now()+25000;while(!await check()){await pump();assert.ok(Date.now()<end,label+' '+JSON.stringify(await observe('return globalThis.productionState?.();')));await delay(10);}};
   await until(async()=>await observe('return globalThis.productionReady===true;'),'production pane opening');await until(async()=>await observe('return globalThis.productionState().mapped;'),'dated projection ready');
   await act('body',{expression:'globalThis.productionInstrument();return true;'});
   await act('.ProseMirror > p',{click:true,keys:[{key:'End'}]});
   for(let i=0;i<20;i++){await act('.ProseMirror',{text:'x'});await pump();const state=await observe('return {counts:globalThis.productionCounts,events:globalThis.productionEvents};');assert.equal(state.events.some((e:any)=>e.type==='compile-start'),false,'no compilation during continuous typing');assert.deepEqual(state.counts,{serialize:0,parse:0,hash:0,proof:0});await delay(120);}
   await act('.milkdown-code-block',{expression:"el.scrollIntoView({block:'center'});return true;"});await act('.cm-content',{click:true,keys:[{key:'End'}],text:' codeTyped'});await pump();
   await act('.ProseMirror td p',{click:true,keys:[{key:'End'}],text:'tableTyped'});await pump();
   const richCounts=await observe('return globalThis.productionCounts;');assert.deepEqual(richCounts,{serialize:0,parse:0,hash:0,proof:0},'code/table input also performs no main-thread codec work');
   await act('body',{expression:'globalThis.productionHoldBegun=true;return true;'});
   assert.equal(applies,0);assert.equal(proofs,0);assert.equal(native.markdown,source);const records=await store.listJournals(uri);assert.equal(records.problems.length,0);assert.equal(records.records.length,1);assert.equal(records.records[0]!.durableThroughSeq,22,'real fsynced prefix before idle');
   const before=await observe('return {events:globalThis.productionEvents,audit:globalThis.productionAudits.at(-1),state:globalThis.productionState()};');assert.equal(before.audit.counts.serialize,0);assert.equal(before.audit.counts.intent,0);assert.equal(before.audit.counts.parse,1);assert.equal(before.state.pending,true);
   await until(async()=>{await pump();return applies===1&&await observe('return !globalThis.productionState().pending&&!globalThis.productionState().epochChanging&&globalThis.productionHeldBegun.length===1;');},'idle source acknowledgement with next worker base still opening');
   const idle=await observe("return {events:globalThis.productionEvents,counts:globalThis.productionCounts,audits:globalThis.productionAudits};");const first=idle.events.find((e:any)=>e.type==='compile-start'),last=idle.events.filter((e:any)=>e.type==='input').at(-1);assert.ok(first.at-last.at>=2000,'actual worker dispatch follows the full measured input gap');assert.equal(idle.events.filter((e:any)=>e.type==='compile-start').length,1);assert.equal(proofs,1);assert.equal(applies,1);assert.equal(idle.counts.serialize,0);assert.equal(idle.counts.parse,0);assert.equal(idle.counts.hash,0);assert.equal(idle.counts.proof,1);assert.ok(native.markdown.includes('x'.repeat(20)));assert.ok(native.markdown.includes('codeTyped'));assert.ok(native.markdown.includes('tableTyped'));
   // Replayed acknowledgements cannot replace the newly opened epoch or its
   // readiness waiter while the configured worker's base parse is still held.
   const opens=posted.filter(m=>m.type==='journal-open').length;assert.ok(lastAck);
   await act('body',{expression:`globalThis.productionReceive(${JSON.stringify(lastAck)});return true;`});await pump();
   assert.equal(posted.filter(m=>m.type==='journal-open').length,opens,'duplicate ack must not open another epoch');
   assert.equal((await observe('return globalThis.productionState();')).failed,false);
   // An explicit Save bypasses idle, while its actual native ack remains held.
   holdAcks=true;await act('.ProseMirror > p',{click:true,keys:[{key:'End'}],text:' explicit'});await act('.ProseMirror',{keys:[{key:'s',ctrl:true}]});
   await pump();const rollover=await observe('return {state:globalThis.productionState(),editable:document.querySelector(".ProseMirror").getAttribute("contenteditable"),held:globalThis.productionHeldBegun.length};');assert.equal(rollover.editable,'true');assert.equal(rollover.state.sequence,23,'trusted input is reserved while the worker base is opening');assert.equal(rollover.held,1);
   await act('body',{expression:'globalThis.productionReleaseBegun();return true;'});
   await until(async()=>{await pump();return held.length===1;},'explicit native application');assert.equal(posted.some(m=>m.type==='save'),false,'Save cannot overtake the held exact ack');assert.equal(applies,2);
   const explicit=await observe('return globalThis.productionEvents;'),second=explicit.filter((e:any)=>e.type==='compile-start')[1],input=explicit.filter((e:any)=>e.type==='input').at(-1);assert.ok(second.at-input.at<1500,'captured action compiles immediately');
   holdAcks=false;messages.push(...held.splice(0));await until(async()=>{await pump();return posted.some(m=>m.type==='save');},'Save after exact ack and durable next epoch');
   assert.equal(proofs,2);assert.equal(warnings.length,0,JSON.stringify(warnings));assert.equal(controller!.conflicted,false);await controller!.flush();
   await act('body',{expression:'return globalThis.productionFinish().then(()=>true);'});
  });
  const match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);const row=JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));row.applies=applies;row.proofs=proofs;row.explicitSave=true;row.rolloverTyping=true;row.durablePrefix=22;
  if(process.env['INSRC_PRODUCTION_IDLE_EVIDENCE'])await writeFile(process.env['INSRC_PRODUCTION_IDLE_EVIDENCE'],JSON.stringify(row,null,2));return row;
 }finally{await controller?.dispose();await host?.dispose();await rm(dir,{recursive:true,force:true});}
}
const get=()=>result??=qualify();
test('ScratchDeferredCompile: production pane waits for two-second silence with zero main-thread codec work and real durable native proof',async()=>{const row=await get();assert.equal(row.applies,2);assert.equal(row.proofs,2);assert.equal(row.durablePrefix,22);});
test('ScratchExplicitFlush: production Save expedites its reserved sequence and waits for real native acknowledgement',async()=>{const row=await get();assert.equal(row.explicitSave,true);});

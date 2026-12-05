import {activateNativeFind} from './scratch-native-find-controls.js';
/** Recorded-host probe: real native input, production validators, no delayed clocks. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { cpus, availableParallelism, totalmem, freemem, loadavg, release } from 'node:os';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { registerScratchEditor } from '../../scratch-editor-native.js';
import { createScratchStore } from '../../../chat/scratch-store.js';
import { ScratchRecoveryStore } from '../../scratch-editor-recovery.js';
import { ScratchLockPreference } from '../../scratch-editor-lock.js';
import { SCRATCH_NOTE_BYTES, SCRATCH_MESSAGE_BYTES } from '../../scratch-editor-protocol.js';
import { nativeBrowserAction } from './scratch-native-cdp.js';
import { fullBoundScratchSource } from './scratch-list-performance-data.js';
import { scratchIdleProbeAssets } from './scratch-idle-native-assets.js';
import { scratchProofProbe } from './scratch-proof-probe.js';

export function activate() {}
export async function run() {
  const root=process.env['INSRC_NATIVE_FIXTURE_ROOT']!,port=Number(process.env['INSRC_NATIVE_DEBUG_PORT']);
  const bytes=SCRATCH_NOTE_BYTES,count=20,findActive=process.env['INSRC_NATIVE_FIND_PERFORMANCE']==='1';
  const findActivity:unknown[]=[];
  const hardware={date:new Date().toISOString(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,availableParallelism:availableParallelism(),totalmem:totalmem(),freemem:freemem(),loadavg:loadavg(),os:process.platform,release:release(),vscode:vscode.version,electron:process.versions.electron,node:process.version,display:process.env['DISPLAY'],privateDisplay:process.env['INSRC_NATIVE_PRIVATE_DISPLAY']==='1'};
  // Observation-only fixed prefix in copied assets; no timer, result or production
  // bytes are replaced. The real worker still performs every fidelity check.
  const assets=await scratchIdleProbeAssets(process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!,root,'idle');
  const editorPath=join(assets.extensionPath,'out','scratch-editor','editor.js'),editor=await readFile(editorPath,'utf8');
  const prefix=`{const state=globalThis.__scratchPerfWorker={active:0,events:[],workers:0};const Parent=globalThis.Worker;globalThis.Worker=class extends Parent{constructor(...args){super(...args);this.ownedId=++state.workers;this.pending=new Set();this.addEventListener('message',event=>{if(event.data?.type==='result'&&this.pending.delete(event.data.requestId)){state.active--;state.events.push({kind:'result',workerId:this.ownedId,at:performance.now(),requestId:event.data.requestId,allowed:event.data.allowed});}});}postMessage(message,...args){if(message?.type==='compile'){const at=performance.now(),sample=globalThis.__scratchPerf?.samples[message.checkpoint.draftSeq-1];if(sample)sample.compileMs=at-sample.started;state.events.push({kind:'compile',workerId:this.ownedId,at,draftSeq:message.checkpoint.draftSeq});}if(message?.type==='validate'){this.pending.add(message.requestId);state.active++;state.events.push({kind:'start',workerId:this.ownedId,at:performance.now(),requestId:message.requestId});}return super.postMessage(message,...args);}terminate(){state.events.push({kind:'retire',workerId:this.ownedId,at:performance.now(),pending:[...this.pending]});state.active-=this.pending.size;this.pending.clear();return super.terminate();}};}\n`;
  await writeFile(editorPath,prefix+editor);
  const probe={...assets.evidence,observedEditor:createHash('sha256').update(prefix+editor).digest('hex'),observationOnly:true};
  const warnings:string[]=[],store=createScratchStore({root:process.env['INSRC_NATIVE_SAVED_SOURCE']??join(root,'scratches')}),recovery=new ScratchRecoveryStore(join(root,'recovery'));
  const proof=scratchProofProbe(()=>performance.now());
  const hostTimings:{phase:string;at:number;elapsedMs?:number;draftSeq?:number}[]=[];
  const retain=recovery.retain.bind(recovery);
  recovery.retain=async(...args)=>{const began=performance.now();try{return await retain(...args);}finally{hostTimings.push({phase:'recovery-retain',at:began,elapsedMs:performance.now()-began,draftSeq:args[1].draftSeq});}};
  const workspaceApi=new Proxy(vscode.workspace,{get(target,key){if(key==='applyEdit')return async(...args:Parameters<typeof target.applyEdit>)=>{const began=performance.now();try{return await target.applyEdit(...args);}finally{hostTimings.push({phase:'canonical-apply',at:began,elapsedMs:performance.now()-began});}};return Reflect.get(target,key,target);}});
  const api=new Proxy(vscode,{get(target,key){return key==='workspace'?workspaceApi:Reflect.get(target,key,target);}});
  const host=registerScratchEditor({api,extensionPath:assets.extensionPath,store,recovery,preference:new ScratchLockPreference({get:<T>()=>false as T,update:async()=>{}}),warn:m=>warnings.push(m)});
  const header='# Performance\n\n',unit='Readable scratchpad text with words and spaces. ';
  const source=fullBoundScratchSource();
  assert.equal(Buffer.byteLength(source),bytes);
  let result:Record<string,unknown>={passed:false,hardware,bytes,noteBound:SCRATCH_NOTE_BYTES,messageBound:SCRATCH_MESSAGE_BYTES,findActive,findActivity,warnings,probe,hostProof:proof.events,hostTimings,hostClock:'extension-host performance.now; compare local phase durations only, never subtract renderer timestamps'},doc:vscode.TextDocument|undefined;
  const selector='.scratch-pane .ProseMirror';
  let contextFence:string|undefined;
  const observe=async(target:string,expression:string)=>{
    const read=await nativeBrowserAction(port,target,{timeoutMs:60000,mode:'observe',...(contextFence?{contextFence}:{}),expression});
    contextFence=read.contextFence;return read.value;
  };
  const inspect=()=>observe(selector,'return {samples:window.__scratchPerf.samples,worker:window.__scratchPerfWorker};');
  const until=async(check:()=>Promise<boolean>,label:string)=>{const end=Date.now()+30000;while(Date.now()<end){if(await check())return;await new Promise(r=>setTimeout(r,20));}throw new Error(label);};
  const persist=async()=>{result={...result,...await inspect()};await writeFile(join(root,'performance-progress.json'),JSON.stringify(result,null,2));};
  let sequence=0;
  const type=async(group:string)=>{sequence++;const value=sequence%2?'x':'y';await nativeBrowserAction(port,selector,{timeoutMs:60000,expression:`el.focus();window.__scratchPerf.group=${JSON.stringify(group)};const node=document.createTreeWalker(el.querySelector('p'),NodeFilter.SHOW_TEXT).nextNode();const range=document.createRange();range.setStart(node,0);range.setEnd(node,1);getSelection().removeAllRanges();getSelection().addRange(range);document.dispatchEvent(new Event('selectionchange'));return true;`,text:value});return sequence;};
  const waitAck=async(id:number)=>{await until(async()=>{const s=await inspect();return Number.isFinite(s.samples[id-1]?.ackMs)&&Number.isFinite(s.samples[id-1]?.renderMs);},`Missing render/ack for sequence ${id}`);assert.equal(Buffer.byteLength(doc!.getText()),bytes);assert.equal(doc!.getText().slice(header.length,header.length+1),id%2?'x':'y');await persist();};
  try {
    const existingId=process.env['INSRC_NATIVE_PERF_NOTE_ID'];
    const note=existingId?{id:existingId}:await store.createScratch('Performance reference',source),resolved=await store.resolveScratch(note.id),uri=vscode.Uri.file(resolved.filePath);
    if(existingId)assert.equal(await readFile(resolved.filePath,'utf8'),source,'Concurrent typing uses one of the existing20full-bound notes');
    const opening=performance.now();await host.openDocument(note.id);result['openMs']=performance.now()-opening;result['sourcePath']=resolved.filePath;
    doc=await vscode.workspace.openTextDocument(uri);assert.equal(doc.getText(),source);assert.equal(doc.isDirty,false);assert.equal(await readFile(resolved.filePath,'utf8'),source);
    await observe(selector,`
      const state={samples:[],current:null,group:'ordinary'};window.__scratchPerf=state;
      document.addEventListener('beforeinput',event=>{if(!el.contains(event.target)||event.inputType!=='insertText')return;const sample={id:state.samples.length+1,group:state.group,started:performance.now(),renderMs:null,receiptMs:null,ackMs:null,trusted:event.isTrusted,visibility:document.visibilityState,documentFocus:document.hasFocus(),requested:false,workerActiveAtInput:window.__scratchPerfWorker.active};state.current=sample;state.samples.push(sample);},true);
      document.addEventListener('keydown',event=>{if(event.ctrlKey&&event.key.toLowerCase()==='s'&&state.current)state.current.actionAt=performance.now();},true);
      new MutationObserver(()=>{const sample=state.current;if(sample&&!sample.requested){sample.requested=true;requestAnimationFrame(()=>{sample.renderMs=performance.now()-sample.started;});}}).observe(el,{characterData:true,childList:true,subtree:true});
      window.addEventListener('message',event=>{const m=event.data,sample=state.samples[(m?.draftSeq??m?.durableThroughSeq)-1];if(!sample)return;if((m.type==='receipt'||m.type==='journal-receipt')&&sample.receiptMs===null)sample.receiptMs=performance.now()-sample.started;if(m.type==='apply-ack'){sample.ackMs=performance.now()-sample.started;if(sample.actionAt!==undefined)sample.actionAckMs=performance.now()-sample.actionAt;}});
      return true;`);
    if(findActive)findActivity.push(await activateNativeFind(port,'Readable'));
    for(let i=0;i<count;i++){
      const id=await type('ordinary');
      if(findActive&&i%5===0)findActivity.push(await activateNativeFind(port,i%2?'spaces':'words'));
      await waitAck(id);
      if(findActive){
        const before=await observe('.scratch-find-status','return el.textContent;'),parts=/^(\d+) of (\d+)$/.exec(before);assert.ok(parts,'Active Find remains ready during typing');
        const next=(Number(parts[1])%Number(parts[2])+1)+' of '+parts[2];await nativeBrowserAction(port,'.scratch-find-bar input',{click:true,keys:[{key:'Enter'}]});
        await until(async()=>await observe('.scratch-find-status','return el.textContent;')===next,'Actual active-Find navigation advances');findActivity.push({navigationAfterSequence:id,before,after:next});
      }
    }
    // Do not assert budgets until every scenario has been recorded, including
    // superseded edits. A missing/slow acknowledgement is never filtered out.
    for(const [group,edits,gap] of [['sustained',12,50],['burst',5,0]] as const){
      const before=(await inspect()).worker.events.filter((event:any)=>event.kind==='compile'||event.kind==='start').length;
      for(let i=0;i<edits;i++){await type(group);if(gap)await new Promise(r=>setTimeout(r,gap));}
      const during=await inspect();assert.equal(during.worker.events.filter((event:any)=>event.kind==='compile'||event.kind==='start').length,before,`${group}: no full compilation or validation during continuous typing`);
      await waitAck(sequence);
    }
    await type('resumed');await until(async()=>((await inspect()).worker.active)>0,'No actual running configured validator');
    await type('resumed');const resumed=await inspect();assert.ok(resumed.samples.at(-1).workerActiveAtInput>0,'Trusted input must occur during an actual running validator');await waitAck(sequence);
    await type('explicit-save');await nativeBrowserAction(port,selector,{keys:[{key:'s',ctrl:true}]});await waitAck(sequence);
    await until(async()=>!doc!.isDirty,'Explicit native Save did not save the acknowledged full-bound note');
    const captured=await inspect(),samples=captured.samples as any[];
    assert.equal(samples.length,count+12+5+2+1);assert.ok(samples.every(s=>s.visibility==='visible'&&s.documentFocus===true),'Every typing sample must be foreground; no hidden or unfocused sample is dropped');assert.ok(samples.every(s=>s.trusted&&Number.isFinite(s.renderMs)&&Number.isFinite(s.receiptMs)));
    const ordinary=samples.filter(s=>s.group==='ordinary');const renders=ordinary.map(s=>s.renderMs).sort((a,b)=>a-b),acks=ordinary.map(s=>s.ackMs).sort((a,b)=>a-b);
    const medianRenderMs=(renders[9]!+renders[10]!)/2,p95AckMs=acks[18]!;
    assert.ok(ordinary.every(s=>Number.isFinite(s.compileMs)&&s.compileMs>=2000),'Every ordinary compilation follows the real two-second input gap');
    const processing=ordinary.map(s=>s.ackMs-s.compileMs).sort((a,b)=>a-b),p95ProcessingMs=processing[18]!;
    const groups=['sustained','burst','resumed','explicit-save'].map(group=>{const rows=samples.filter(s=>s.group===group),latest=rows.at(-1)!;assert.ok(Number.isFinite(latest.ackMs));const superseded=rows.filter(s=>s!==latest&&s.ackMs===null).map(s=>s.id);assert.ok(Number.isFinite(latest.compileMs));return {group,latestSequence:latest.id,latestAckMs:latest.ackMs,latestProcessingMs:latest.ackMs-latest.compileMs,actionAckMs:latest.actionAckMs,superseded,allSamples:rows};});
    const budgetMet=medianRenderMs<=150&&p95ProcessingMs<=1200&&groups.filter(g=>g.group!=='explicit-save').every(g=>g.latestProcessingMs<=1200);
    result={...result,...captured,passed:budgetMet,budgetMet,groups,medianRenderMs,p95AckMs,p95ProcessingMs,targets:{medianRenderMs:150,deliberateIdleMs:2000,p95ProcessingMs:1200},previousTargets:{deliberateIdleMs:300,p95AckMs:1500},noteSizeRetained:true,noInitializationWrite:true,method:'Trusted native beforeinput to first ProseMirror DOM mutation requestAnimationFrame; same renderer clock to exact host apply-ack. Raw acknowledgement includes the actual two-second gap; processing subtracts the observed compiler-dispatch timestamp, preserving the prior1500ms acknowledgement allowance less its300ms deliberate gap (1200ms). No clock is altered. All superseded edits retained with null acknowledgements; explicit action clock starts at trusted Save keydown.'};
    await writeFile(join(root,'performance.json'),JSON.stringify(result,null,2));assert.ok(budgetMet,`Performance budget failed: median render ${medianRenderMs.toFixed(1)}ms; p95 processing ${p95ProcessingMs.toFixed(1)}ms (raw ack ${p95AckMs.toFixed(1)}ms)`);
  } catch(error) {try{await persist();}catch{/* Preserve original failure if renderer is unavailable. */}result={...result,error:String(error),stack:error instanceof Error?error.stack:undefined};await writeFile(join(root,'performance.json'),JSON.stringify(result,null,2));throw error;}
  finally {await host.dispose();proof.dispose();if(doc?.isDirty){await vscode.window.showTextDocument(doc,{preview:false});await vscode.commands.executeCommand('workbench.action.files.revert');}}
}

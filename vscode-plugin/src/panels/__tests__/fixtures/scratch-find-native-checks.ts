/** Trusted native S003 checks, invoked inside the existing authoring fixture. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import type {createScratchStore} from '../../../chat/scratch-store.js';
import type {registerScratchEditor} from '../../scratch-editor-native.js';
import type {nativeBrowserAction} from './scratch-native-cdp.js';
import type {scratchProofProbe} from './scratch-proof-probe.js';
const tick=(ms=30)=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check:()=>boolean|Promise<boolean>,label:string){const until=Date.now()+18000;while(!await check()){if(Date.now()>until)throw Error(label);await tick();}}
export async function nativeFindChecks(deps:{store:ReturnType<typeof createScratchStore>;native:ReturnType<typeof registerScratchEditor>;open(id:string):Promise<string>;act:typeof nativeBrowserAction extends(port:number,...args:infer A)=>any?(...args:A)=>Promise<any>:never;incoming:any[];proof:ReturnType<typeof scratchProofProbe>;prepareSend():Promise<void>;releaseSend():void;reveal(pane:string):void;submitted():number}){
 const {store,native,open,act,incoming,proof}=deps;
 // Earlier authoring cases leave four editor groups. Restore a normal editor
 // width through VS Code before the independent trusted Find scenario.
 await vscode.commands.executeCommand('workbench.action.joinAllGroups');
 const source='# release note\n\nProse release\n\n'+Array.from({length:45},(_,i)=>`Native padding ${i}.`).join('\n\n')+'\n\n```javascript\nfunction outer() {\n  function inner() {\n    const release = "alpha";\n    return release;\n  }\n  return inner();\n}\n```\n\n![hidden](data:image/png;base64,iVBORw0KGgo= "caption release")\n';
 const note=await store.createScratch('Native Find S003',source),resolved=await store.resolveScratch(note.id),uri=vscode.Uri.file(resolved.filePath),document=await vscode.workspace.openTextDocument(uri),pane=await open(note.id),query=`${pane} .scratch-find-bar input`;
 const fences=new Map<string,string>();
 const observe=async(selector:string,expression='return {text:el.textContent,value:el.value,focused:document.activeElement===el};')=>{
  const owner=selector.startsWith(pane)?pane:selector,fence=fences.get(owner);
  const read=await act(selector,{mode:'observe',...(fence?{contextFence:fence}:{}),expression});fences.set(owner,read.contextFence);return read.value;
 };
 const inspect=()=>observe(pane,`return {phase:el.querySelector('.scratch-find-bar').dataset.phase,count:el.querySelector('.scratch-find-status').textContent,query:el.querySelector('.scratch-find-bar input').value,focus:document.activeElement===el.querySelector('.scratch-find-bar input'),editable:el.querySelector('.ProseMirror').getAttribute('contenteditable'),ready:!el.querySelector('.scratch-find-bar input:not(:disabled)').disabled,text:el.querySelector('.ProseMirror').textContent.slice(0,120),marks:el.querySelectorAll('.scratch-find-current').length,cm:!!el.querySelector('.cm-editor')};`);
 if((await inspect()).editable==='true')await act(`${pane} [aria-label="Lock scratchpad"]`,{click:true});await until(async()=>(await inspect()).editable==='false','Find note initially locked');
 await until(async()=>(await inspect()).ready,'Native Find renderer initialized');
 const initialVersion=document.version,baseline=incoming.length,initiallyLazy=!(await inspect()).cm;
 await observe(pane,`const probe=globalThis.__scratchFindNativeProbe={events:[],scans:[],live:0};const events=['keydown','click','beforeinput','compositionstart','compositionend'];const observe=e=>{if(el.contains(e.target)){const row={type:e.type,target:e.target?.outerHTML?.slice(0,180),key:e.key??'',inputType:e.inputType??'',trusted:e.isTrusted,composing:e.isComposing??false,keyCode:e.keyCode??0,at:performance.now(),prevented:false};probe.events.push(row);setTimeout(()=>row.prevented=e.defaultPrevented,0);}};for(const type of events)document.addEventListener(type,observe,true);const Native=globalThis.Worker;class Observed extends Native{postMessage(m,...args){if(m?.channel==='scratch-find-v1'){if(!this.findWorker){this.findWorker=true;probe.live++;}if(m.kind==='scan')probe.scans.push({query:m.query,at:performance.now(),request:m.requestId});}return super.postMessage(m,...args);}terminate(){if(this.findWorker){this.findWorker=false;probe.live--;}return super.terminate();}}globalThis.Worker=Observed;probe.stop=()=>{for(const type of events)document.removeEventListener(type,observe,true);if(globalThis.Worker===Observed)globalThis.Worker=Native;};return true;`);
 const set=async(text:string)=>{await act(query,{click:true,keys:[{key:'a',ctrl:true}],text});};
 const count=async(text:string)=>until(async()=>(await inspect()).count===text,'Native Find count '+text);
 try{
  const clicked=await act(`${pane} .ProseMirror h1`,{click:true,afterInputExpression:'return {tag:document.activeElement?.tagName,cls:document.activeElement?.className,tab:el.closest(".ProseMirror").getAttribute("tabindex"),focused:document.activeElement===el.closest(".ProseMirror")};'});await act(`${pane} .ProseMirror`,{keys:[{key:'f',ctrl:true}]});await until(async()=>(await inspect()).focus,'Trusted CtrlF opens note Find');
  await set('release');await count('2 of 5');await act(query,{keys:[{key:'Enter'}]});await count('3 of 5');await until(async()=>!!await observe(`${pane} .cm-content`,'return !!el.querySelector(".scratch-find-current");'),'Native lazy code reveal');
  await act(query,{keys:[{key:'Escape'}]});await until(async()=>(await inspect()).phase==='closed','Native Escape close');
  const markers=()=>observe(`${pane} .cm-foldGutter`,`return [...el.querySelectorAll('[title="Fold line"]')].map(marker=>[...el.children].indexOf(marker.closest('.cm-gutterElement'))+1);`);
  await until(async()=>(await markers()).length>=2,'Native JavaScript fold controls');
  const markerRows=await markers();await act(`${pane} .cm-foldGutter .cm-gutterElement:nth-child(${markerRows[1]}) [title="Fold line"]`,{click:true});
  await until(async()=>!(await observe(`${pane} .cm-content`)).text.includes('release'),'Native inner fold hides matches');
  const outer=await markers();await act(`${pane} .cm-foldGutter .cm-gutterElement:nth-child(${outer[0]}) [title="Fold line"]`,{click:true});
  await until(async()=>!(await observe(`${pane} .cm-content`)).text.includes('inner'),'Native outer fold hides inner');
  await act(`${pane} .cm-content`,{click:true,keys:[{key:'f',ctrl:true}]});await until(async()=>(await inspect()).focus,'Trusted CM CtrlF opens whole note Find');
  await until(async()=>{const s=await inspect();return s.count.endsWith(' of 5')&&s.marks>0;},'Native retained complete count');
  // Source caret is at the folded header, so the first following match is code.
  await until(async()=>(await observe(`${pane} .cm-content`)).text.includes('release')&&!await observe(`${pane} .cm-content`,'return !!el.querySelector(".cm-foldPlaceholder");'),'Both native folds unfold through Find');
  await act(query,{keys:[{key:'Escape'}]});const focusRestored=await observe(`${pane} .cm-content`,'return document.activeElement===el;');assert.equal(focusRestored,true);
  await act(`${pane} .scratch-find-bar input:not(:disabled)`,{click:true});await count('3 of 5');await set('release');await count('3 of 5');
  await set('alpha');await count('1 of 1');const historyStart=incoming.length;
  await act(query,{keys:[{key:'z',ctrl:true}]});await until(async()=>(await inspect()).query==='release','Native query Undo');
  await act(query,{keys:[{key:'y',ctrl:true}]});await until(async()=>(await inspect()).query==='alpha','Native query Redo');await count('1 of 1');assert.equal(incoming.slice(historyStart).some(m=>m.type==='undo'||m.type==='redo'),false);
  const beforeIme=await observe(pane,'return globalThis.__scratchFindNativeProbe.scans.length;');
  await act(query,{keys:[{key:'a',ctrl:true}],imeText:'release'});await act(query,{keys:[{key:'Enter'},{key:'Escape'},{key:'ArrowDown'}]});await tick(150);const held=await inspect();assert.equal(held.count,'1 of 1');assert.equal(await observe(pane,'return globalThis.__scratchFindNativeProbe.scans.length;'),beforeIme);
  await act(query,{text:'release'});await until(async()=>(await inspect()).count.endsWith(' of 5'),'Native composition commit');
  assert.equal(document.getText(),source);assert.equal(document.version,initialVersion);assert.equal(document.isDirty,false);assert.equal(await readFile(resolved.filePath,'utf8'),source);
  assert.equal(incoming.slice(baseline).some(m=>['draft','journal-frame','journal-draft','validate-draft','save','undo','redo','send-selection'].includes(m.type)),false,'Find-only native operations have no document actions');
  await act(`${pane} .scratch-lock-toggle`,{click:true});await until(async()=>(await inspect()).editable==='true','Native editable Find');
  const proofStart=proof.events.length;proof.hold();const saveBefore=incoming.filter(m=>m.type==='save').length;
  await act(`${pane} .ProseMirror p`,{click:true,keys:[{key:'End'}],text:' live-only release'});
  await act(`${pane} .ProseMirror p`,{keys:[{key:'f',ctrl:true}]});await set('live-only');await count('1 of 1');
  await until(()=>proof.events.slice(proofStart).some(e=>e.phase==='result'&&e.allowed),'Actual independent result held');assert.equal(document.getText(),source);assert.equal(document.isDirty,false);
  await act(query,{keys:[{key:'s',ctrl:true}]});await tick(100);assert.equal(incoming.filter(m=>m.type==='save').length,saveBefore,'Pending Save waits for actual admission/ack');
  proof.release();await until(()=>incoming.filter(m=>m.type==='save').length===saveBefore+1&&!document.isDirty&&document.getText().includes('live-only'),'Native Save after held result');
  let saved=document.getText();assert.equal(await readFile(resolved.filePath,'utf8'),saved);
  await act(query,{keys:[{key:'Escape'}]});await act(`${pane} .ProseMirror p`,{click:true,keys:[{key:'z',ctrl:true}]});await until(()=>!document.getText().includes('live-only'),'Native source Undo');
  await act(`${pane} .ProseMirror p`,{click:true,keys:[{key:'y',ctrl:true}]});await until(()=>document.getText()===saved,'Native source Redo');
  const lockProofStart=proof.events.length;proof.hold();
  await act(`${pane} .ProseMirror p`,{click:true,keys:[{key:'End'}],text:' lock-only'});
  await act(`${pane} .ProseMirror p`,{keys:[{key:'f',ctrl:true}]});await set('lock-only');await count('1 of 1');
  await until(()=>proof.events.slice(lockProofStart).some(e=>e.phase==='result'&&e.allowed),'Actual pending Lock result held');
  const lockIncoming=incoming.length;await act(`${pane} [aria-label="Lock scratchpad"]`,{click:true});
  await until(()=>incoming.slice(lockIncoming).some(m=>m.type==='lock'),'Native pending Lock requested');await tick(100);
  assert.equal(document.getText(),saved,'Pending Lock cannot apply before independent admission');
  assert.equal(await observe(`${pane} [aria-label="Lock scratchpad"]`,'return el.disabled;'),true,'Mode confirmation waits for held result');
  proof.release();await until(async()=>(await inspect()).editable==='false'&&document.getText().includes('lock-only')&&await observe(`${pane} .scratch-lock-toggle`,'return !el.disabled;'),'Pending native Lock applies exact draft before confirmation');
  const beforeLockSave=saved;saved=document.getText();assert.equal(document.isDirty,true);assert.equal(await readFile(resolved.filePath,'utf8'),beforeLockSave,'Lock admits the draft without silently saving');
  await act(query,{click:true,keys:[{key:'s',ctrl:true}]});await until(()=>!document.isDirty,'Explicit Save after pending Lock');assert.equal(await readFile(resolved.filePath,'utf8'),saved);
  await act(`${pane} .scratch-lock-toggle`,{click:true});await until(async()=>(await inspect()).editable==='true','Unlock after admitted pending Lock');
  await act(query,{click:true,keys:[{key:'Escape'}]});
  // Actual native selection and explicit Send, then Find while chat is unready.
  await deps.prepareSend();deps.reveal(pane);
  await act(`${pane} .ProseMirror p`,{click:true,keys:[{key:'Home'},{key:'End',shift:true}]});
  const selected=await observe(pane,'return getSelection().toString();');assert.ok(selected.includes('release'));
  await act(`${pane} .scratch-selection-send`,{click:true});await until(()=>incoming.some(m=>m.type==='send-selection'&&pane.includes(m.paneSessionId)),'Native explicit Send captured');
  deps.reveal(pane);await act(`${pane} .scratch-find-bar input:not(:disabled)`,{click:true});deps.releaseSend();
  await until(async()=>(await observe('#insrc-input')).value===selected,'Pending explicit Send survives Find activation');assert.equal(deps.submitted(),0);
  deps.reveal(pane);await act(`${pane} [aria-label="Lock scratchpad"]`,{click:true});await until(async()=>(await inspect()).editable==='false','Native Find lock preserves source');assert.equal(document.getText(),saved);assert.equal(await readFile(resolved.filePath,'utf8'),saved);
  await act(query,{click:true,keys:[{key:'Escape'}]});
  const probe=await observe(pane,'const p=globalThis.__scratchFindNativeProbe;const result={events:p.events,scans:p.scans,live:p.live};p.stop();return result;');
  assert.equal(probe.live,0);assert.ok(probe.events.some((e:any)=>e.type==='keydown'&&e.key.toLowerCase()==='f'&&e.trusted&&e.prevented));assert.ok(probe.events.some((e:any)=>e.type==='compositionstart'&&e.trusted));assert.ok(probe.events.some((e:any)=>e.type==='compositionend'));assert.ok(probe.events.some((e:any)=>e.type==='keydown'&&e.composing&&e.key==='Escape'));assert.ok(probe.events.filter((e:any)=>e.type!=='compositionend').every((e:any)=>e.trusted));
  assert.equal(initiallyLazy,true);
  return{passed:true,diagnosticMode:'context-fenced-observe',initiallyLazy,lockedCompleteCount:5,focusRestored,queryUndoRedo:true,compositionHeld:true,compositionMethod:'Chromium Input.imeSetComposition + Input.insertText; raw event trust flags retained, no script-created events; no OS IME engine qualification claimed',liveBeforeAdmission:true,pendingSave:true,pendingLock:true,sourceUndoRedo:true,pendingExplicitSend:true,noAutomaticSubmit:true,sourceBytesPreserved:true,finalSourceSha256:createHash('sha256').update(saved).digest('hex'),originalSourceSha256:createHash('sha256').update(source).digest('hex'),probe};
 }catch(error){const state=await inspect().catch(()=>null),probe=await observe(pane,'const p=globalThis.__scratchFindNativeProbe;return {events:p?.events,scans:p?.scans,focus:document.activeElement?.outerHTML?.slice(0,300),phase:el.querySelector(".scratch-find-bar").dataset.phase,html:el.querySelector(".ProseMirror").innerHTML.slice(0,1200),headings:[...el.querySelectorAll("h1,h2,h3")].map(x=>({tag:x.tagName,r:JSON.stringify(x.getBoundingClientRect())})),viewport:[innerWidth,innerHeight],root:JSON.stringify(el.getBoundingClientRect())};').catch(()=>null);throw Error(String(error)+'; native Find diagnostic '+JSON.stringify({state,probe}));}finally{proof.release();deps.releaseSend();await observe(pane,'globalThis.__scratchFindNativeProbe?.stop();return true;').catch(()=>{});}
}

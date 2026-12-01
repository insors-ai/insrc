/** Trusted native day controls and live Find over actual production source. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { registerScratchEditor } from '../../scratch-editor-native.js';
import { createScratchStore } from '../../../chat/scratch-store.js';
import { ScratchLockPreference } from '../../scratch-editor-lock.js';
import { ScratchRecoveryStore } from '../../scratch-editor-recovery.js';
import { storeScratchImage } from '../../scratch-editor-assets.js';
import { nativeBrowserAction } from './scratch-native-cdp.js';
import { DATED_SEAMS_PNG } from './scratch-dated-seams-source.js';
export function activate() {}
export async function run(){
 const root=process.env['INSRC_NATIVE_FIXTURE_ROOT']!,port=Number(process.env['INSRC_NATIVE_DEBUG_PORT']),role=process.env['INSRC_NATIVE_ROLE']!;
 const source='# Native grouped\n\n## 2026-12-01\n\n### 2026-12-01T20:15:00.000+05:30\n\nneed**lepro**se.\n\n'+Array.from({length:80},(_,i)=>`Native padding ${i}.`).join('\n\n')+'\n\n```javascript\nfunction sample() {\n  const text = "needlecode";\n  return text;\n}\n```\n\n## 2026-11-30\n\n### 2026-11-30T18:30:00.000+05:30\n\n![alt](assets/dated-probe.png "needlecaption")\n\n## Undated\n\nLegacy body.\n';
 const incoming:string[]=[],warnings:string[]=[],modes:any[]=[];
 const windowApi=new Proxy(vscode.window,{get(target,key){if(key!=='registerCustomEditorProvider')return Reflect.get(target,key,target);return(type:string,provider:vscode.CustomTextEditorProvider,options:Parameters<typeof vscode.window.registerCustomEditorProvider>[2])=>vscode.window.registerCustomEditorProvider(type,{resolveCustomTextEditor:async(doc,panel,token)=>{
  const webview=new Proxy(panel.webview,{get(inner,name){if(name==='onDidReceiveMessage')return(listener:(m:any)=>unknown)=>inner.onDidReceiveMessage(m=>{incoming.push(m.type);return listener(m);});const value=Reflect.get(inner,name,inner);return typeof value==='function'?value.bind(inner):value;},set(inner,name,value){return Reflect.set(inner,name,value,inner);}});
  const wrapped=new Proxy(panel,{get(inner,name){if(name==='webview')return webview;const value=Reflect.get(inner,name,inner);return typeof value==='function'?value.bind(inner):value;}});await provider.resolveCustomTextEditor(doc,wrapped,token);
 }},options);}});
 const api=new Proxy(vscode,{get(target,key){return key==='window'?windowApi:Reflect.get(target,key,target);}}),store=createScratchStore({root:join(root,'scratches')});
 const host=registerScratchEditor({api,extensionPath:process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!,store,preference:new ScratchLockPreference({get:<T>()=>true as T,update:async()=>{}}),recovery:new ScratchRecoveryStore(join(root,'recovery')),warn:m=>warnings.push(m)});
 const act=(selector:string,options:Parameters<typeof nativeBrowserAction>[2])=>nativeBrowserAction(port,selector,{timeoutMs:15000,...options});
 let fence:string|undefined;const read=async(selector:string,expression:string)=>{const r=await act(selector,{mode:'observe',...(fence?{contextFence:fence}:{}),expression});fence=r.contextFence;return r.value;};
 const until=async(test:()=>Promise<boolean>,label:string)=>{const end=Date.now()+15000;while(!await test()){assert.ok(Date.now()<end,label);await new Promise(r=>setTimeout(r,30));}};
 const button=(day:string)=>`.scratch-day-toggle[data-day="${day}"]`;
 const expanded=(day:string)=>read(button(day),'return el.getAttribute("aria-expanded")==="true";');
 const setDay=async(day:string,value:boolean)=>{if(await expanded(day)!==value){await act(button(day),{click:true});await until(async()=>await expanded(day)===value,'Native day state '+day);}};
 const prepare=async()=>{await act('.ProseMirror h1',{click:true});for(const day of ['2026-12-01','2026-11-30'])await setDay(day,false);};
 const show=async(query:string,day:string,kind:'prose'|'caption'|'code')=>{
  await prepare();await act('[aria-label="Find in note"]',{click:true});
  await until(async()=>await read('.scratch-find-bar input','return document.activeElement===el&&el.selectionStart===0&&el.selectionEnd===el.value.length;'),'Find selects its query before native replacement');
  const before=await act('.scratch-find-bar input',{expression:'globalThis.__datedQueryRange=undefined;el.addEventListener("input",event=>{globalThis.__datedQueryRange={from:el.selectionStart,to:el.selectionEnd,trusted:event.isTrusted};},{once:true,capture:true});return true;',text:query,afterInputExpression:'return globalThis.__datedQueryRange;'});assert.equal(before.trusted,true);
  await until(async()=>await read('.scratch-find-bar','return el.dataset.phase==="ready"&&el.querySelector(".scratch-find-status").textContent==="1 of 1";'),'Native grouped full count');
  await until(async()=>await read('.scratch-pane',`const marker=el.querySelector(${JSON.stringify(kind==='code'?'.cm-content .scratch-find-current':'.scratch-find-'+kind+'.scratch-find-current')});return el.querySelector(${JSON.stringify(button(day))}).getAttribute('aria-expanded')==='true'&&!!marker;`),'Native grouped '+kind+' reveal');
  assert.equal(await expanded(day==='2026-12-01'?'2026-11-30':'2026-12-01'),false,'Only target day expands');
  const input=await read('.scratch-find-bar input','return {focused:document.activeElement===el,from:el.selectionStart,to:el.selectionEnd,value:el.value};');assert.equal(input.focused,true);assert.equal(input.value,query);assert.equal(input.from,before.from,JSON.stringify({query,before,after:input}));assert.equal(input.to,before.to,JSON.stringify({query,before,after:input}));
  const visible=await read('.scratch-pane',`const marker=el.querySelector(${JSON.stringify(kind==='code'?'.cm-content .scratch-find-current':'.scratch-find-'+kind+'.scratch-find-current')});const r=marker.getBoundingClientRect();return r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight;`);assert.equal(visible,true);
 };
 try{
  const note=await store.createScratch('Native grouped',source),resolved=await store.resolveScratch(note.id);await storeScratchImage(resolved.filePath,Buffer.from(DATED_SEAMS_PNG,'base64'),'image/png',()=> 'dated-probe');
  await host.openDocument(note.id);const doc=await vscode.workspace.openTextDocument(vscode.Uri.file(resolved.filePath)),version=doc.version;
  await until(async()=>await read('.scratch-pane','return el.querySelectorAll(".scratch-day-toggle").length===3;'),'Native grouped controls');
  const labels=await read('.scratch-pane','return [...el.querySelectorAll(".scratch-day-toggle")].map(b=>({day:b.dataset.day,label:b.getAttribute("aria-label"),expanded:b.getAttribute("aria-expanded")}));');
  for(const row of labels){assert.match(row.label,/^Collapse .+, 1 entry$/);assert.equal(row.expanded,'true');}
  const initiallyLazy=await read('.scratch-pane','return !el.querySelector(".cm-editor");');assert.equal(initiallyLazy,true,'Actual offscreen code is unmounted');
  await setDay('2026-12-01',false);await act(button('2026-12-01'),{keys:[{key:'Enter'}]});await until(async()=>await expanded('2026-12-01'),'Native Enter expand');
  await act(button('2026-12-01'),{keys:[{key:' '}]});await until(async()=>!await expanded('2026-12-01'),'Native Space collapse');
  await act(button('2026-12-01'),{keys:[{key:'Tab'}],screenshot:join(root,'grouped-collapsed.png')});
  assert.equal(await read('.scratch-pane','return !!document.activeElement?.closest(".scratch-day-hidden");'),false,'Tab skips inaccessible hidden content');
  for(const locked of [true,false]){
   if(!locked){await act('[aria-label="Edit scratchpad"]',{click:true});await until(async()=>await read('.ProseMirror','return el.getAttribute("contenteditable")==="true";'),'Native unlock grouped note');}
   await show('needleprose','2026-12-01','prose');
   await show('needlecaption','2026-11-30','caption');
   const precise=await read('.scratch-pane','const caption=el.querySelector(".scratch-owned-image figcaption"),range=document.createRange();range.selectNodeContents(caption);const a=range.getBoundingClientRect(),b=el.querySelector(".scratch-find-caption.scratch-find-current").getBoundingClientRect();return Math.abs(a.left-b.left)<1&&Math.abs(a.top-b.top)<1&&Math.abs(a.width-b.width)<1&&Math.abs(a.height-b.height)<1;');assert.equal(precise,true,'Native caption highlights the exact tail atom text');
   await show('needlecode','2026-12-01','code');
   await until(async()=>!!await read('.scratch-pane','return !!el.querySelector(".cm-foldGutter span[title=\\"Fold line\\"]");'),'Actual public code folding control');
   await act('.cm-foldGutter span[title="Fold line"]',{click:true});assert.equal(await read('.scratch-pane','return !!el.querySelector(".cm-foldPlaceholder");'),true,'Real fold hides code');
   await act('.scratch-find-bar input',{click:true,keys:[{key:'Enter'}]});
   await until(async()=>await read('.scratch-pane','return !el.querySelector(".cm-foldPlaceholder")&&el.querySelector(".cm-content .scratch-find-current")?.textContent==="needlecode";'),'Existing Find unfolds exact code target');
   assert.equal(await read('.scratch-find-bar input','return document.activeElement===el;'),true);
   // A real source gesture consumes permission. Readonly paint must not replay it.
   await act('.ProseMirror h1',{click:true});await setDay('2026-12-01',false);
   if(locked){await act('[aria-label="Edit scratchpad"]',{click:true});await act('[aria-label="Lock scratchpad"]',{click:true});}
   assert.equal(await expanded('2026-12-01'),false,'Source-cancelled reveal cannot expand on mode repaint');
   modes.push({locked,prose:true,captionTailAtom:true,captionPrecise:precise,lazyCode:true,nativeFold:true,unfold:true,inputFocus:true,cancelledModeReplay:true});
  }
  assert.equal(doc.version,version);assert.equal(doc.getText(),source);assert.equal(doc.isDirty,false);assert.equal(await readFile(resolved.filePath,'utf8'),source);
  assert.ok(!incoming.some(type=>['draft','validate-draft','save','undo','redo','send-selection'].includes(type)));assert.equal(warnings.length,0,warnings.join('\n'));
  await writeFile(join(root,role+'.json'),JSON.stringify({passed:true,vscode:vscode.version,platform:process.platform,initiallyLazy,labels,keyboard:true,tabSafe:true,modes,sourceUnchanged:true,nativeVersionUnchanged:true,noImplicitActions:true,incoming,warnings},null,2));
 }catch(error){await writeFile(join(root,role+'.json'),JSON.stringify({passed:false,error:String(error),stack:error instanceof Error?error.stack:undefined,modes,incoming,warnings},null,2));throw error;}
 finally{await host.dispose();}
}

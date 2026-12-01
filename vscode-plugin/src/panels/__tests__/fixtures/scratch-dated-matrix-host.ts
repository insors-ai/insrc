/** Additional S004 native creation cases; original lifecycle/timing fixtures stay intact. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { registerScratchEditor } from '../../scratch-editor-native.js';
import { createScratchStore } from '../../../chat/scratch-store.js';
import { ScratchLockPreference } from '../../scratch-editor-lock.js';
import { ScratchRecoveryStore } from '../../scratch-editor-recovery.js';
import { scratchProofProbe } from './scratch-proof-probe.js';
import { nativeBrowserAction } from './scratch-native-cdp.js';
import type { ScratchHostToEditor } from '../../scratch-editor-protocol.js';
export function activate() {}
export async function run() {
 const root=process.env['INSRC_NATIVE_FIXTURE_ROOT']!,port=Number(process.env['INSRC_NATIVE_DEBUG_PORT']),role=process.env['INSRC_NATIVE_ROLE']!;
 const proof=scratchProofProbe(),panels:vscode.WebviewPanel[]=[],frames:{uri:string;message:ScratchHostToEditor}[]=[],incoming:string[]=[],warnings:string[]=[],rows:any[]=[];
 let holdAck=false;const releases:(()=>void)[]=[];
 const windowApi=new Proxy(vscode.window,{get(target,key){
  if(key!=='registerCustomEditorProvider')return Reflect.get(target,key,target);
  return (type:string,provider:vscode.CustomTextEditorProvider,options:Parameters<typeof vscode.window.registerCustomEditorProvider>[2])=>vscode.window.registerCustomEditorProvider(type,{resolveCustomTextEditor:async(doc,panel,token)=>{
   panels.push(panel);const webview=new Proxy(panel.webview,{get(inner,name){
    if(name==='postMessage')return async(message:ScratchHostToEditor)=>{frames.push({uri:doc.uri.toString(),message});if(message.type==='apply-ack'&&holdAck)await new Promise<void>(resolve=>releases.push(resolve));return await inner.postMessage(message);};
    if(name==='onDidReceiveMessage')return(listener:(m:any)=>unknown)=>inner.onDidReceiveMessage(m=>{incoming.push(m.type);return listener(m);});
    const value=Reflect.get(inner,name,inner);return typeof value==='function'?value.bind(inner):value;
   },set(inner,name,value){return Reflect.set(inner,name,value,inner);}});
   const wrapped=new Proxy(panel,{get(inner,name){if(name==='webview')return webview;const value=Reflect.get(inner,name,inner);return typeof value==='function'?value.bind(inner):value;}});
   await provider.resolveCustomTextEditor(doc,wrapped,token);
  }},options);
 }});
 const api=new Proxy(vscode,{get(target,key){return key==='window'?windowApi:Reflect.get(target,key,target);}});
 const store=createScratchStore({root:join(root,'scratches')}),host=registerScratchEditor({api,extensionPath:process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!,store,preference:new ScratchLockPreference({get:<T>()=>true as T,update:async()=>{}}),recovery:new ScratchRecoveryStore(join(root,'recovery')),warn:m=>warnings.push(m)});
 const until=async(predicate:()=>boolean,label:string)=>{const end=Date.now()+20000;while(!predicate()){assert.ok(Date.now()<end,label);await new Promise(r=>setTimeout(r,20));}};
 try{
  for(const name of ['empty','title-only','legacy','existing-day']){
   const now=new Date(),pad=(n:number,width=2)=>String(n).padStart(width,'0');
   const day=`${pad(now.getFullYear(),4)}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`,offset=-now.getTimezoneOffset(),zone=`${offset<0?'-':'+'}${pad(Math.floor(Math.abs(offset)/60))}:${pad(Math.abs(offset)%60)}`;
   const originalStamp=`${day}T00:00:00.000${zone}`;
   const source=name==='empty'?'':name==='title-only'?'# Matrix title\n':name==='legacy'?'# Matrix legacy\n\n_legacy 🧪_\n':`# Matrix existing\n\n## ${day}\n\n### ${originalStamp}\n\nOriginal body.\n`;
   const note=await store.createScratch(name,source),resolved=await store.resolveScratch(note.id),uri=vscode.Uri.file(resolved.filePath);
   await host.openDocument(note.id);const doc=await vscode.workspace.openTextDocument(uri);assert.equal(doc.getText(),source);assert.equal(doc.isDirty,false);
   const initial=frames.filter(f=>f.uri===uri.toString()&&f.message.type==='document-state').at(-1)!.message;
   const base=`.scratch-pane[data-pane-session="${initial.paneSessionId}"]`;
   const act=(selector:string,options:Parameters<typeof nativeBrowserAction>[2])=>nativeBrowserAction(port,`${base} ${selector}`,options);
   let fence:string|undefined;const read=async(selector:string,expression:string)=>{const result=await act(selector,{mode:'observe',...(fence?{contextFence:fence}:{}),expression});fence=result.contextFence;return result.value;};
   const ready=async(count:number,body?:string)=>read('.ProseMirror',`return new Promise((resolve,reject)=>{const check=()=>!el.closest('.scratch-pane').classList.contains('scratch-dated-pending')&&el.querySelectorAll(':scope > h3').length===${count}${body!==undefined?`&&el.querySelector(':scope > p')?.textContent===${JSON.stringify(body)}`:''};if(check()){resolve(true);return;}const observer=new MutationObserver(()=>{if(check()){clearTimeout(timer);observer.disconnect();resolve(true);}});const timer=setTimeout(()=>{observer.disconnect();reject(Error('Native matrix current DOM missing'));},5000);observer.observe(el.closest('.scratch-pane'),{attributes:true,childList:true,subtree:true,characterData:true});});`);
   const count=(source.match(/^### /gm)??[]).length;await read('.scratch-new-entry:not(:disabled)','return true;');holdAck=true;
   // First activation uses real pointer/Enter/Space. Hold only actual ack
   // delivery, after native application, to exercise a second real busy click.
   if(name==='title-only'||name==='legacy')await act('.scratch-new-entry',{expression:'el.focus();return true;',keys:[{key:name==='title-only'?'Enter':' '}]});
   else await act('.scratch-new-entry',{click:true});
   await until(()=>releases.length===1&&doc.getText().includes('<br />'),'Native application held before ack');
   assert.equal(await read('.scratch-new-entry','return el.disabled;'),true);
   await act('.scratch-new-entry',{click:true});assert.equal((doc.getText().match(/^### /gm)??[]).length,count+1,'Busy repeated pointer cannot create twice');
   holdAck=false;for(const release of releases.splice(0))release();
   await read('.scratch-new-entry:not(:disabled)','return true;');await ready(count+1,'');
   const created=doc.getText(),stamp=/^### (.+)$/m.exec(created)![1]!;assert.ok(created.includes('<br />'));
   if(name==='empty')assert.ok(created.startsWith('## '));else assert.equal(created.split('\n')[0],source.split('\n')[0]);
   if(name==='legacy')assert.ok(created.endsWith('\n\n_legacy 🧪_\n'));
   if(name==='empty'||name==='title-only')assert.ok(!created.includes('## Undated'));
   if(name==='existing-day'){assert.ok(created.includes(originalStamp));assert.equal((created.match(/^## \d{4}-\d{2}-\d{2}$/gm)??[]).length,1,'Reuse the current original-day section');assert.notEqual(stamp,originalStamp);}
   const focus=await read('.ProseMirror',"const p=el.querySelector(':scope > p'),s=getSelection();return {focused:document.activeElement===el,inside:!!p&&(p===s?.anchorNode||p.contains(s?.anchorNode))};");assert.equal(focus.focused,true);assert.equal(focus.inside,true,'Creation focuses the actual top empty body');
   // No focus/selection setup between confirmation and real immediate typing.
   await act('.ProseMirror',{text:'Native immediate body'});
   await until(()=>doc.getText().includes('Native immediate body')&&proof.events.filter(e=>e.phase==='confirm'&&e.allowed&&e.identity?.paneSessionId===initial.paneSessionId).length>=2,'Native independent typing confirmation');
   const edited=doc.getText();assert.ok(edited.includes(stamp));assert.equal((edited.match(/^### /gm)??[]).length,count+1);assert.ok(!edited.includes('<br />'));
   await act('.ProseMirror',{keys:[{key:'z',ctrl:true}]});await until(()=>doc.getText()===created,'Immediate typing is a separate native Undo event');await ready(count+1,'');
   await act('.ProseMirror',{keys:[{key:'z',ctrl:true}]});await until(()=>doc.getText()===source,'Creation exact native inverse');await ready(count);
   await act('.ProseMirror',{keys:[{key:'Z',ctrl:true,shift:true}]});await until(()=>doc.getText()===created,'Creation exact native Redo');await ready(count+1,'');
   await act('.ProseMirror',{keys:[{key:'Z',ctrl:true,shift:true}]});await until(()=>doc.getText()===edited,'Typing exact native Redo');await ready(count+1,'Native immediate body');
   assert.equal(await readFile(resolved.filePath,'utf8'),source,'No implicit Save');assert.equal(doc.isDirty,true);
   rows.push({name,passed:true,original:source,created,edited,stamp,lockedCreation:true,keyboard:name==='title-only'||name==='legacy',busyRepeatedClick:true,topFocus:true,immediateTyping:true,independentProof:true,separateTypingHistory:true,exactUndoRedo:true,noImplicitSave:true});
  }
  assert.ok(!incoming.includes('save')&&!incoming.includes('send-selection'));assert.equal(warnings.length,0,warnings.join('\n'));
  await writeFile(join(root,role+'.json'),JSON.stringify({passed:true,vscode:vscode.version,platform:process.platform,rows,incoming,proofLifecycle:proof.events,warnings},null,2));
 }catch(error){await writeFile(join(root,role+'.json'),JSON.stringify({passed:false,error:String(error),stack:error instanceof Error?error.stack:undefined,rows,incoming,frames,proofLifecycle:proof.events,warnings},null,2));throw error;}
 finally{holdAck=false;for(const release of releases.splice(0))release();for(const panel of panels)panel.dispose();await host.dispose();proof.dispose();}
}

/** Genuine code input and native history; the renderer never supplies its own acceptance verdict. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createScratchStore } from '../../../chat/scratch-store.js';
import { registerScratchEditor } from '../../scratch-editor-native.js';
import { ScratchRecoveryStore } from '../../scratch-editor-recovery.js';
import { ScratchLockPreference } from '../../scratch-editor-lock.js';
import { nativeBrowserAction } from './scratch-native-cdp.js';
import { createNativeBrowserObserver } from './scratch-native-observation.js';
export function activate() {}
export async function run(){
 const root=process.env['INSRC_NATIVE_FIXTURE_ROOT']!,port=Number(process.env['INSRC_NATIVE_DEBUG_PORT']),source='# Native code\n\n```text\nalpha beta\n```\n\nAfter.\n';
 const store=createScratchStore({root:join(root,'scratches')}),warnings:string[]=[],checks:Record<string,unknown>={};
 const host=registerScratchEditor({api:vscode,extensionPath:process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!,store,recovery:new ScratchRecoveryStore(join(root,'recovery')),preference:new ScratchLockPreference({get:<T>()=>true as T,update:async()=>{}}),warn:message=>warnings.push(message)});
 const act=(selector:string,options:Parameters<typeof nativeBrowserAction>[2]={})=>nativeBrowserAction(port,selector,{timeoutMs:15000,...options});const read=createNativeBrowserObserver(act);
 const until=async(check:()=>Promise<boolean>|boolean,label:string)=>{const end=Date.now()+20000;while(!await check()){assert.ok(Date.now()<end,label);await new Promise(resolve=>setTimeout(resolve,20));}};
 const result:any={passed:false,vscode:vscode.version,checks,warnings};
 try{
  const note=await store.createScratch('Native code',source),resolved=await store.resolveScratch(note.id);await host.openDocument(note.id);const doc=await vscode.workspace.openTextDocument(vscode.Uri.file(resolved.filePath)),version=doc.version;
  const lockRows=[];
  for(const [name,locked] of [['initial',true],['unlock',false],['relock',true],['second-unlock',false]] as const){
   if(name!=='initial')await act(locked?'[aria-label="Lock scratchpad"]':'[aria-label="Edit scratchpad"]',{click:true});
   await until(async()=>await read('.scratch-pane','return el.dataset.locked;')===String(locked),'Lock acknowledgement '+name);
   await act('.scratch-pane .cm-content',{click:true,inputGuard:'focus',...(locked?{text:'FORBIDDEN'}:{})});
   await new Promise(resolve=>setTimeout(resolve,100));
   assert.equal(await read('.scratch-pane .cm-content','return el.textContent;'),'alpha beta');assert.equal(doc.getText(),source);assert.equal(doc.version,version);assert.equal(doc.isDirty,false);
   lockRows.push({name,locked,sourceAndVersionUnchanged:true});
  }
  checks['nativeCodeLock']=lockRows;
  await act('.scratch-pane .cm-content',{click:true,inputGuard:'focus',keys:[{key:'Home'},...Array.from({length:5},()=>({key:'ArrowRight'})),...Array.from({length:3},()=>({key:'ArrowLeft',shift:true}))]});
  const direction=await read('.scratch-pane .cm-content',`const s=getSelection();if(!s?.anchorNode||!s.focusNode||!el.contains(s.anchorNode)||!el.contains(s.focusNode))throw Error('Native code selection endpoints left content');const offset=(node,n)=>{const r=document.createRange();r.selectNodeContents(el);r.setEnd(node,n);return r.toString().length;};return {anchor:offset(s.anchorNode,s.anchorOffset),head:offset(s.focusNode,s.focusOffset)};`);
  assert.deepEqual(direction,{anchor:5,head:2});assert.equal(doc.getText(),source);assert.equal(doc.version,version);checks['nativeReverseSelection']={direction,sourceUnchanged:true};
  await read('.scratch-pane',`globalThis.__nativeCodeInput=[];for(const type of ['compositionstart','compositionupdate','compositionend','input'])document.addEventListener(type,event=>globalThis.__nativeCodeInput.push({type,trusted:event.isTrusted,target:event.target?.className}),true);return true;`);
  await act('.scratch-pane .cm-content',{click:true,inputGuard:'editable',keys:[{key:'Home'}],imeText:'漢字',text:'漢字'});
  const edited=source.replace('alpha beta','漢字alpha beta');await until(()=>doc.getText()===edited,'Independent host must accept exact native code IME draft');assert.ok(doc.isDirty);assert.equal(await readFile(resolved.filePath,'utf8'),source);
  const events=await read('.scratch-pane','return globalThis.__nativeCodeInput;');for(const type of ['compositionstart','compositionupdate','input'])assert.ok(events.some((e:any)=>e.type===type&&e.trusted&&e.target?.includes('cm-content')));assert.ok(events.some((e:any)=>e.type==='compositionend'));checks['codeIME']={events,exactNativeSource:true,noImplicitSave:true};
  await act('.scratch-pane .cm-content',{keys:[{key:'z',ctrl:true}]});await until(()=>doc.getText()===source,'Native code Undo exact source');
  await act('.scratch-pane .ProseMirror',{keys:[{key:'Z',ctrl:true,shift:true}]});await until(()=>doc.getText()===edited,'Native code Redo exact source');checks['nativeHistory']=true;
  await act('.scratch-pane .cm-content',{click:true,keys:[{key:'F',ctrl:true,shift:true}]});let stable=0;
  await until(async()=>{const focused=await read('.search-view','return el.getBoundingClientRect().width>0&&el.contains(document.activeElement);');if(!focused){stable=0;return false;}stable ||= Date.now();return Date.now()-stable>=500;},'Native Search retains focus after code IME/history');
  const external=edited.replace('After.','External after.'),edit=new vscode.WorkspaceEdit();edit.replace(doc.uri,new vscode.Range(doc.positionAt(0),doc.positionAt(doc.getText().length)),external);assert.equal(await vscode.workspace.applyEdit(edit),true);await until(()=>doc.getText()===external,'External canonical source');
  stable=Date.now();while(Date.now()-stable<500){assert.equal(await read('.search-view','return el.contains(document.activeElement);'),true,'Canonical update must not steal native Search');await new Promise(resolve=>setTimeout(resolve,20));}checks['canonicalWhileSearchFocused']=true;
  await vscode.commands.executeCommand('workbench.action.closeSidebar');await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
  await act('.scratch-pane .ProseMirror h1',{click:true,keys:[{key:'z',ctrl:true}]});await until(()=>doc.getText()===edited,'Native Undo after canonical change targets the same document');
  await act('.scratch-pane .ProseMirror h1',{keys:[{key:'s',ctrl:true}]});await until(()=>!doc.isDirty,'Explicit native Save');assert.equal(await readFile(resolved.filePath,'utf8'),edited);checks['currentCommandReturnAndSave']=true;
  assert.equal(warnings.length,0,warnings.join('\n'));result.passed=true;result.sourceTransitions={source,edited,external};
 }catch(error){result.error=String(error);result.stack=error instanceof Error?error.stack:undefined;throw error;}
 finally{await writeFile(join(root,'code-native-history.json'),JSON.stringify(result,null,2));await host.dispose();}
}

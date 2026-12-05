/** Real old-renderer refusal -> native text editor -> fresh current renderer. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { registerScratchEditor } from '../../scratch-editor-native.js';
import { createScratchStore } from '../../../chat/scratch-store.js';
import { ScratchRecoveryStore } from '../../scratch-editor-recovery.js';
import { ScratchLockPreference } from '../../scratch-editor-lock.js';
import { nativeBrowserAction } from './scratch-native-cdp.js';
import { datedRollbackSources } from './scratch-dated-rollback-source.js';
export function activate() {}
export async function run() {
 const root=process.env['INSRC_NATIVE_FIXTURE_ROOT']!,role=process.env['INSRC_NATIVE_ROLE']!,port=Number(process.env['INSRC_NATIVE_DEBUG_PORT']);
 const source=datedRollbackSources[1].source,draft=source+'\nComplete unsaved recovery draft 🧪.\n';
 const hash=(s:string|Uint8Array)=>createHash('sha256').update(s).digest('hex');
 const warnings:string[]=[],messages:unknown[]=[];
 const windowApi=new Proxy(vscode.window,{get(target,key){if(key==='showWarningMessage')return async(message:string)=>{warnings.push(message);return undefined;};const v=Reflect.get(target,key,target);return typeof v==='function'?v.bind(target):v;}});
 const api=new Proxy(vscode,{get(target,key){return key==='window'?windowApi:Reflect.get(target,key,target);}});
 const store=createScratchStore({root:join(root,'scratches')}),recoveryRoot=join(root,'recovery'),recovery=new ScratchRecoveryStore(recoveryRoot,{windowSessionId:'rollback_native'});
 const host=registerScratchEditor({api,extensionPath:process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!,store,recovery,preference:new ScratchLockPreference({get:<T>()=>true as T,update:async()=>{}}),warn:m=>warnings.push(m)});
 const wait=async(test:()=>boolean,label:string)=>{const end=Date.now()+15000;while(!test()){assert.ok(Date.now()<end,label);await new Promise(r=>setTimeout(r,30));}};
 const act=(selector:string,options:Parameters<typeof nativeBrowserAction>[2])=>nativeBrowserAction(port,selector,options);
 try {
  let id:string;
  if(role==='old-fallback'){
   const note=await store.createScratch('Portable fallback',source);id=note.id;
   const resolved=await store.resolveScratch(id),uri=vscode.Uri.file(resolved.filePath);
   await recovery.retain(uri.toString(),{type:'draft',paneSessionId:'retained_draft',draftSeq:1,editId:'edit_1',baseVersion:1,baseDigest:hash(source),apply:false,markdown:draft});
   const recoveryBytes=Object.fromEntries(await Promise.all((await readdir(recoveryRoot)).map(async name=>[name,(await readFile(join(recoveryRoot,name))).toString('base64')])));
   await writeFile(join(root,'rollback-state.json'),JSON.stringify({id,source,draft,recoveryBytes}));
  }else id=JSON.parse(await readFile(join(root,'rollback-state.json'),'utf8')).id;
  const resolved=await store.resolveScratch(id),uri=vscode.Uri.file(resolved.filePath),document=await vscode.workspace.openTextDocument(uri);
  const state=JSON.parse(await readFile(join(root,'rollback-state.json'),'utf8'));
  if(role==='old-fallback'){
   await assert.rejects(host.openDocument(id));
   const before=await act('.scratch-pane [aria-label="Open this file in the text editor"]',{mode:'observe',expression:"globalThis.__datedFallbackClicks=[];el.addEventListener('click',e=>globalThis.__datedFallbackClicks.push(e.isTrusted),{once:true});return {visible:!el.hidden,disabled:el.disabled};"});
   assert.equal(before.value.visible,true);assert.equal(before.value.disabled,false);
   await act('.scratch-pane [aria-label="Open this file in the text editor"]',{click:true});
   await wait(()=>vscode.window.activeTextEditor?.document.uri.toString()===uri.toString(),'Actual native text-editor fallback');
   assert.equal(vscode.window.activeTextEditor!.document.getText(),source);assert.equal(vscode.window.activeTextEditor!.document.isDirty,false);
  }else{
   await host.openDocument(id);
   const rendered=await act('.scratch-pane .ProseMirror',{mode:'observe',expression:"return el.textContent;"});
   assert.ok(rendered.value.includes('2026-12-01T20:15:00.000+05:30'));assert.ok(rendered.value.includes('Legacy release body.'));
  }
  assert.equal(document.getText(),source);assert.equal(document.isDirty,false);assert.equal(await readFile(resolved.filePath,'utf8'),source);
  const after=Object.fromEntries(await Promise.all((await readdir(recoveryRoot)).map(async name=>[name,(await readFile(join(recoveryRoot,name))).toString('base64')])));
  for(const [name,bytes]of Object.entries(state.recoveryBytes))assert.equal(after[name],bytes,'Exact original durable recovery bytes: '+name);
  const journals=await recovery.listJournals(uri.toString());assert.equal(journals.problems.length,0);
  assert.ok(journals.records.every(record=>record.frames.length===0&&record.durableThroughSeq===record.header.startSeq&&record.header.markdown===source),'Restore adds only clean canonical journal bases');
  for(const name of Object.keys(after).filter(name=>!Object.hasOwn(state.recoveryBytes,name))){const base=JSON.parse(Buffer.from(after[name]!,'base64').toString('utf8'));assert.equal(base.schemaVersion,2);assert.equal(base.type,'journal-open');assert.equal(base.startSeq,0);assert.equal(base.markdown,source);assert.equal(base.documentUri,uri.toString());}
  const records=await recovery.list(uri.toString());assert.equal(records.length,1);assert.equal(records[0]!.draft.markdown,draft);
  await writeFile(join(root,role+'.json'),JSON.stringify({passed:true,vscode:vscode.version,role,actualTextFallback:role==='old-fallback',currentRichRestore:role==='restored',sameSource:true,completeDraft:true,exactRecoveryBytes:true,sourceSha256:hash(source),draftSha256:hash(draft),warnings,messages},null,2));
 }catch(error){await writeFile(join(root,role+'.json'),JSON.stringify({passed:false,error:String(error),stack:error instanceof Error?error.stack:undefined,warnings},null,2));throw error;}
 finally{await host.dispose();}
}

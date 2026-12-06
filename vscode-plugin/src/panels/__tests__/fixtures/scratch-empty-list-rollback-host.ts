/** Original codec2/3 pending journals across current -> old -> current renderer. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { readFile,writeFile,readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { registerScratchEditor } from '../../scratch-editor-native.js';
import { createScratchStore } from '../../../chat/scratch-store.js';
import { ScratchRecoveryStore } from '../../scratch-editor-recovery.js';
import { ScratchLockPreference } from '../../scratch-editor-lock.js';
import type { ScratchJournalHeader,ScratchJournalFrame } from '../../scratch-pending-journal.js';
interface Input {record:{header:ScratchJournalHeader;frames:ScratchJournalFrame[];durableThroughSeq:number};expectedMarkdown:string}
interface Saved {codec:number;id:string;uri:string;source:string;expected:string;fingerprint:string;through:number}
export function activate() {}
export async function run() {
 const root=process.env['INSRC_NATIVE_FIXTURE_ROOT']!,role=process.env['INSRC_NATIVE_ROLE']!;
 assert.ok(['before','old','restored'].includes(role));assert.equal(process.env['INSRC_NATIVE_PRIVATE_DISPLAY'],'1');
 const store=createScratchStore({root:join(root,'scratches')}),recoveryRoot=join(root,'recovery'),recovery=new ScratchRecoveryStore(recoveryRoot);
 const warnings:string[]=[];let choose:(()=>void)|undefined;
 const windowApi=new Proxy(vscode.window,{get(target,key){
  if(key==='showWarningMessage')return(message:string)=>{warnings.push(message);if(message.startsWith('Pending scratchpad edits are available.'))return new Promise<string>(resolve=>{choose=()=>resolve('Open recovery copy');});return Promise.resolve(undefined);};
  const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
 }});
 const api=new Proxy(vscode,{get(target,key){return key==='window'?windowApi:Reflect.get(target,key,target);}});
 const host=registerScratchEditor({api,store,recovery,extensionPath:process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!,preference:new ScratchLockPreference({get:<T>()=>true as T,update:async()=>{}}),warn:m=>warnings.push(m)});
 const wait=async(test:()=>boolean,label:string,timeout=20000)=>{const deadline=Date.now()+timeout;while(!test()){assert.ok(Date.now()<deadline,label);await new Promise(r=>setTimeout(r,25));}};
 const bytes=async()=>Object.fromEntries(await Promise.all((await readdir(recoveryRoot)).sort().map(async name=>[name,(await readFile(join(recoveryRoot,name))).toString('base64')])));
 const checked:unknown[]=[];let failure:unknown;
 try{
  if(role==='before'){
   const saved:Saved[]=[];
   for(const [codec,path]of [[2,process.env['INSRC_ROLLBACK_LEGACY_INPUT']!],[3,process.env['INSRC_ROLLBACK_CURRENT_INPUT']!]] as const){
    const input=JSON.parse(await readFile(path,'utf8')) as Input;
    const note=await store.createScratch('Journal rollback '+codec,input.record.header.markdown),resolved=await store.resolveScratch(note.id),uri=vscode.Uri.file(resolved.filePath).toString();
    const header={...input.record.header,documentUri:uri,windowSessionId:recovery.windowSessionId};
    const {type:_type,markdown:_markdown,startSeq:_startSeq,...identity}=header;
    await recovery.beginJournal(header);
    for(const frame of input.record.frames)await recovery.appendJournal({...frame,...identity});
    await recovery.releaseJournal(header);
    saved.push({codec,id:note.id,uri,source:header.markdown,expected:input.expectedMarkdown,fingerprint:header.codecFingerprint,through:input.record.durableThroughSeq});
   }
   assert.notEqual(saved[0]!.fingerprint,saved[1]!.fingerprint);
   await writeFile(join(root,'journal-rollback-state.json'),JSON.stringify({saved,originalBytes:await bytes()}));
  }
  const state=JSON.parse(await readFile(join(root,'journal-rollback-state.json'),'utf8')) as {saved:Saved[];originalBytes:Record<string,string>};
  for(const item of state.saved){
   choose=undefined;const uri=vscode.Uri.parse(item.uri),document=await vscode.workspace.openTextDocument(uri);
   assert.equal(vscode.workspace.textDocuments.some(d=>d.isUntitled&&d.getText()===item.expected),false,'No implicit copy');
   let refusalKind:string|undefined;
   if(role==='old'){
    let openRejected=false;try{await host.openDocument(item.id);}catch{openRejected=true;}
    if(openRejected)refusalKind='open';
    else{
     // Compatible source can still render in the old client. Its missing
     // journal protocol must refuse the explicit pending-copy operation.
     await wait(()=>!!choose,'Old renderer still offers the native retained-prefix choice');
     const beforeWarnings=warnings.length;choose!();
     await wait(()=>warnings.slice(beforeWarnings).some(m=>m.startsWith('A Markdown copy could not be reconstructed.')),'Old client refuses unsupported journal recovery',30000);
     assert.equal(vscode.workspace.textDocuments.some(d=>d.isUntitled&&d.getText()===item.expected),false);
     refusalKind='recovery';
    }
   }
   else{
    await host.openDocument(item.id);await wait(()=>!!choose,'Actual native pending-journal choice');
    if(role==='restored'){
     choose!();await wait(()=>vscode.workspace.textDocuments.some(d=>d.isUntitled&&d.getText()===item.expected),'Exact explicit recovery copy after rollback');
    }
   }
   assert.equal(document.isDirty,false);assert.equal(document.getText(),item.source);assert.equal(await readFile(uri.fsPath,'utf8'),item.source);
   const reopened=await recovery.listJournals(item.uri);assert.equal(reopened.problems.length,0);
   assert.ok(reopened.records.some(r=>r.header.codecFingerprint===item.fingerprint&&r.durableThroughSeq===item.through&&r.frames.length===3),'Original versioned acknowledged prefix remains discoverable');
   const current=await bytes();for(const [name,original]of Object.entries(state.originalBytes))assert.equal(current[name],original,'Exact original journal bytes: '+name);
   checked.push({codec:item.codec,sourceUnchanged:true,journalBytesUnchanged:true,durableThroughSeq:item.through,mixedRuntimeRefused:!!refusalKind,refusalKind,explicitExactCopy:role==='restored'});
  }
  // Verify originals once more after orderly host shutdown, not just while panes live.
  await host.dispose();const final=await bytes();for(const [name,original]of Object.entries(state.originalBytes))assert.equal(final[name],original);
 }catch(error){failure=error;throw error;}
 finally{
  await host.dispose();await writeFile(join(root,role+'.json'),JSON.stringify({passed:!failure,vscode:vscode.version,role,checked,warnings,...(failure?{error:String(failure),stack:failure instanceof Error?failure.stack:undefined}:{})},null,2));
 }
}

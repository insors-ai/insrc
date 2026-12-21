import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { mkdirSync,readFileSync,rmSync,writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { qaOfflineFixture } from './qa-offline-fixture.js';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { publishQaGeneration } from '../qa-generation-publication.js';
import { selectQaHostGeneration,readQaVerifiedGeneration,resolveQaPublishedAttachment } from '../qa-generation-selection.js';
import { readQaCreatedGeneration,readQaOwnedGeneration } from '../qa-generation-ownership.js';
import { captureQaGenerationScope } from '../qa-generation-paths.js';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { createQaStorageRegistration } from '../qa-storage-inventory.js';
import { createQaGenerationImportAdmission,qaGenerationMayExecute,qaGenerationMayRestoreContext } from '../qa-import-guards.js';
import { createAttachmentStore } from '../attachment-store.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { createMergedChatSessionStore } from '../session-store.js';
import { createChatPanelHost } from '../chat-panel.js';
import type { ChatPanelChannel } from '../chat-panel.js';
import type { StreamAdapter } from '../cli-adapter.js';
const titles=['host routes only verified generation roots with profile isolation','legacy defaults born schema4 and retired-source refusal remain compatible'];
if(process.env['INSRC_QA_SELECTION_NAMESPACE']!=='1'){
  for(const title of titles)test(title,()=>{const env={...process.env,INSRC_QA_SELECTION_NAMESPACE:'1'};delete env['NODE_TEST_CONTEXT'];const child=spawnSync('unshare',['-U','--map-current-user','-pf','--mount-proc','--kill-child=SIGKILL',process.execPath,'--import','tsx','--test','--test-reporter=tap','--test-name-pattern='+title,fileURLToPath(import.meta.url)],{env,encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024});assert.equal(child.status,0,child.stdout+child.stderr);assert.match(child.stdout,/# fail 0/);});
}else{
const open=(p:string)=>new DatabaseSync(p) as unknown as SqliteDatabase;
test(titles[0]!,async()=>{
  const f=await qaOfflineFixture();
  try{
    const original=readFileSync(f.head);await publishQaGeneration(f.stage,f.snapshot,f.aliases);
    const selected=await selectQaHostGeneration(f.scope);assert.equal(selected.kind,'generation');if(selected.kind!=='generation')throw Error('native publication not selected');
    assert.throws(()=>readQaCreatedGeneration(selected.generation as never),'reopening is never another creation event');
    const first=readQaVerifiedGeneration(selected.generation),admission=createQaGenerationImportAdmission(selected.generation);
    assert.equal(qaGenerationMayExecute(admission,'s',true),false);assert.equal(qaGenerationMayRestoreContext(admission,'s'),false);
    const profile=join(f.root,'fresh-Code-profile');mkdirSync(profile);
    const otherInput={...f.input,globalStorageRoot:profile},otherScope=captureQaGenerationScope(otherInput),other=await selectQaHostGeneration(otherScope);assert.equal(other.kind,'generation');if(other.kind!=='generation')throw Error('other profile not selected');
    const second=readQaOwnedGeneration(other.generation);assert.equal(qaGenerationMayExecute(createQaGenerationImportAdmission(other.generation),'fresh-before-registration',true),false);assert.equal(first.paths.queuePath,second.paths.queuePath);assert.equal(first.paths.workspaceSessions,second.paths.workspaceSessions);assert.notEqual(first.paths.profileSessions,second.paths.profileSessions);
    // Registration occurs through the real queue constructor, before file writers.
    const a=createChatQueueStore({path:first.paths.queuePath,mode:'session-leases',qa:{},storageRegistration:createQaStorageRegistration({...f.input,generation:selected.generation}),pluginVersion:'host-selection',now:()=>1000,openDatabase:open});
    const b=createChatQueueStore({path:second.paths.queuePath,mode:'session-leases',qa:{},storageRegistration:createQaStorageRegistration({...otherInput,generation:other.generation}),pluginVersion:'host-selection',now:()=>1000,openDatabase:open});
    try{
      const store=(root:string)=>createFileChatSessionStore({root,lockRoot:first.paths.fileLocks,repoKey:f.identity.repoKey,writeGuard:()=>!!readQaVerifiedGeneration(selected.generation)});
      const shared=store(first.paths.workspaceSessions),privateA=store(first.paths.profileSessions),privateB=store(second.paths.profileSessions);
      const viewA=createMergedChatSessionStore(shared,privateA),viewB=createMergedChatSessionStore(shared,privateB);
      assert.equal(viewA.get('s')?.title,'kept');assert.equal(viewB.get('s')?.title,'kept');
      const onlyA=privateA.create('codex');onlyA.title='profile A draft';privateA.save(onlyA);assert.equal(viewB.get(onlyA.id),undefined);
      const onlyB=privateB.create('codex');onlyB.title='profile B draft';privateB.save(onlyB);assert.equal(viewA.get(onlyB.id),undefined);
      const fresh=shared.create('codex');fresh.title='shared fresh draft';shared.save(fresh);assert.equal(viewB.get(fresh.id)?.title,'shared fresh draft');
      assert.equal(qaGenerationMayExecute(createQaGenerationImportAdmission(other.generation),fresh.id,true),true);assert.equal(qaGenerationMayRestoreContext(admission,fresh.id),true);
      const raw=new DatabaseSync(first.paths.queuePath,{readOnly:true});try{const ref=JSON.parse(String(raw.prepare('SELECT ref_json FROM qa_attachment_aliases LIMIT 1').get()?.['ref_json']));const path=resolveQaPublishedAttachment(selected.generation,ref);assert.deepEqual(readFileSync(path),f.assetBytes);assert.notEqual(path,ref.path);assert.throws(()=>resolveQaPublishedAttachment(selected.generation,{...ref,path:join(f.root,ref.id)}));}finally{raw.close();}
      assert.deepEqual(readFileSync(f.head),original,'active routing never writes source archives');
      const attachments=createAttachmentStore({root:first.paths.attachmentRoot,writeGuard:()=>!!readQaVerifiedGeneration(selected.generation)});
      const pointer=readFileSync(first.paths.activePointer);rmSync(first.paths.activePointer);
      assert.equal((await selectQaHostGeneration(f.scope)).kind,'recovery');assert.equal(qaGenerationMayExecute(admission,fresh.id,true),false);assert.throws(()=>shared.save({...fresh,title:'must not write after withdrawal'}));await assert.rejects(()=>attachments.addBytes(fresh.id,{name:'blocked.png',mime:'image/png',bytes:Buffer.from('retained') }));
      writeFileSync(first.paths.activePointer,'broken');assert.equal((await selectQaHostGeneration(f.scope)).kind,'recovery');
      writeFileSync(first.paths.activePointer,pointer);assert.equal((await selectQaHostGeneration(f.scope)).kind,'generation');
    }finally{a.close();b.close();}
  }finally{f.close();}
});
test(titles[1]!,async()=>{
  const ordinary=qaQueueFixture();
  try{
    mkdirSync(ordinary.globalStorageRoot,{recursive:true});const scope=captureQaGenerationScope({insrcHome:ordinary.home,workspaceRoot:ordinary.workspaceRoot,globalStorageRoot:ordinary.globalStorageRoot});
    // A file that already exists is never given a retroactive birth. Actual
    // exclusive creation is observed before opening SQLite, and replacement refuses.
    for(const mode of ['existing','replaced'] as const){
      const workspaceRoot=join(ordinary.dir,mode);mkdirSync(workspaceRoot);assert.equal(spawnSync('git',['init','-q',workspaceRoot]).status,0);
      const registration=createQaStorageRegistration({insrcHome:ordinary.home,workspaceRoot,globalStorageRoot:ordinary.globalStorageRoot});
      if(mode==='existing')writeFileSync(registration.queuePath,'');
      const deps={path:registration.queuePath,mode:'session-leases' as const,storageRegistration:registration,pluginVersion:'native-host-birth',now:()=>1000,openDatabase(p:string){if(mode==='replaced')rmSync(p);return open(p);}};
      if(mode==='replaced')assert.throws(()=>createChatQueueStore(deps),/identity changed/);
      else {const queue=createChatQueueStore(deps);try{const raw=new DatabaseSync(registration.queuePath,{readOnly:true});try{assert.equal(raw.prepare("SELECT value FROM meta WHERE key='qa_storage_birth'").get(),undefined);}finally{raw.close();}}finally{queue.close();}}
    }
    assert.deepEqual(await selectQaHostGeneration(scope),{kind:'legacy',qa:false});const v4=ordinary.upgrade();try{assert.deepEqual(await selectQaHostGeneration(scope),{kind:'legacy',qa:true});}finally{v4.close();}
  }finally{ordinary.close();}
  const f=await qaOfflineFixture();
  try{
    await publishQaGeneration(f.stage,f.snapshot,f.aliases);rmSync(f.paths.activePointer);
    assert.equal((await selectQaHostGeneration(f.scope)).kind,'recovery');assert.throws(()=>f.prepared.run('old client write'),/retired/);
    // An independent real draft store and host remain usable without a queue.
    const recovery=createFileChatSessionStore({root:join(f.root,'private-recovery'),lockRoot:join(f.root,'recovery-locks')});const draft=recovery.create('codex');draft.title='recovery text';recovery.save(draft);
    let receive:((m:unknown)=>void)|undefined,runs=0;const posted:unknown[]=[];
    const channel:ChatPanelChannel={setHtml(){},postMessage(m){posted.push(m.payload);},onMessage(fn){receive=fn;},onDidDispose(){},reveal(){},dispose(){}};
    const adapter:StreamAdapter={async *run(){runs++;},async *resume(){runs++;},cancel(){},decide(){runs++;return{delivered:true};}};
    const attachmentStore=createAttachmentStore({root:join(f.root,'recovery-attachments')});
    const host=createChatPanelHost({createPanel:()=>channel,store:recovery,attachments:{store:attachmentStore,pickFiles:async()=>[],open(){}},providers:{available:['codex'],get:()=>adapter},cwd:()=>f.input.workspaceRoot,importAdmission:createQaGenerationImportAdmission(null)});
    try{host.open();receive?.({v:1,payload:{type:'ready'}});receive?.({v:1,payload:{type:'open-chat',chatId:draft.id}});receive?.({v:1,payload:{type:'attach-image',name:'recovery.png',mime:'image/png',dataBase64:Buffer.from('pending bytes').toString('base64')}});
      const deadline=Date.now()+2000;while(!posted.some(m=>(m as {type?:string;items?:unknown[]}).type==='attachments-pending'&&(m as {items:unknown[]}).items.length===1)){assert.ok(Date.now()<deadline,'actual attachment did not become pending');await new Promise(r=>setTimeout(r,5));}
      receive?.({v:1,payload:{type:'submit-turn',text:'retain without dispatch'}});await new Promise(resolve=>setTimeout(resolve,30));assert.ok(posted.some(m=>(m as {type?:string}).type==='insert-into-input'&&(m as {text?:string}).text==='retain without dispatch'),'refused Send restores the actual composer text');assert.equal((posted.filter(m=>(m as {type?:string}).type==='attachments-pending').at(-1) as {items:unknown[]}).items.length,1,'refused submission keeps the original pending chip');assert.equal(runs,0);assert.equal(recovery.get(draft.id)?.title,'recovery text');assert.deepEqual(host.submitExternal('external intent'),{kind:'unavailable',note:'the chat queue is not available in this window'});}
    finally{host.dispose();}
  }finally{f.close();}
});
}

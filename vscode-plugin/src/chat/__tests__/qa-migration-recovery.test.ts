import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {qaOfflineFixture} from './qa-offline-fixture.js';
import {publishQaGeneration} from '../qa-generation-publication.js';
import {selectQaHostGeneration} from '../qa-generation-selection.js';
import {createQaStorageRegistration,registerQaStorageFunction} from '../qa-storage-inventory.js';
import {createChatQueueStore} from '../chat-queue-store.js';
import type {SqliteDatabase} from '../chat-queue-store.js';
import {observeProcess} from '../session-lock.js';
import {createQaTransferPreparer} from '../qa-transfer-destination.js';
import type {QaMigrationAction} from '../qa-migration-recovery.js';
const title='migration recovery actions reject stale revision selection and duplicate action IDs';
if(process.env['INSRC_QA_MIGRATION_NAMESPACE']!=='1')test(title,()=>{const env={...process.env,INSRC_QA_MIGRATION_NAMESPACE:'1'};delete env['NODE_TEST_CONTEXT'];const child=spawnSync('unshare',['-U','--map-current-user','-pf','--mount-proc','--kill-child=SIGKILL',process.execPath,'--import','tsx','--test',fileURLToPath(import.meta.url)],{env,encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024});assert.equal(child.status,0,child.stdout+child.stderr);assert.match(child.stdout,/# fail 0/);});
else test(title,async()=>{
  for(const mode of ['normal','interrupted','changed'] as const){
    const f=await qaOfflineFixture();try{
      await publishQaGeneration(f.stage,f.snapshot,f.aliases);const selected=await selectQaHostGeneration(f.scope);assert.equal(selected.kind,'generation');if(selected.kind!=='generation')throw Error('publication unavailable');
      const q=createChatQueueStore({path:f.paths.queuePath,mode:'session-leases',qa:{},generation:selected.generation,storageRegistration:createQaStorageRegistration({...f.input,generation:selected.generation}),pluginVersion:'migration-actions',now:()=>1000,openDatabase:p=>new DatabaseSync(p) as unknown as SqliteDatabase});
      const raw=new DatabaseSync(f.paths.queuePath,{readOnly:true});try{
        const observed=observeProcess(process.pid);assert.equal(observed.kind,'present');if(observed.kind!=='present')throw Error('native owner unavailable');const owner={windowKey:'actual-window',pid:process.pid,pidStartedAt:observed.startedAt};q.presence(owner);
        const port=q.qaMigration!;assert.ok(port);const ledger=q.qaTransfers!;const intent={provider:'codex' as const,cwd:f.input.workspaceRoot,permissionMode:'manual' as const,runConfig:{}};
        const projection=port.project('s',1)!;assert.equal(port.bytes(projection.target,999,projection.retainedItems[0]!.key),undefined);assert.equal(port.bytes(projection.target,projection.revision,'0'.repeat(64)),undefined);assert.equal(projection.rows.length,2);const chosen=projection.rows.filter(r=>r.kind==='never-started').map(({seq,hash})=>({seq,hash}));assert.equal(chosen.length,1);
        const command:QaMigrationAction={type:'migration-action',target:projection.target,revision:projection.revision,actionId:randomUUID(),action:'resume',selected:chosen};
        const prepare=createQaTransferPreparer(ledger);assert.equal((await port.execute({...command,revision:999},owner,intent,prepare.run)).kind,'stale');assert.equal((await port.execute({...command,selected:[{seq:chosen[0]!.seq,hash:'0'.repeat(64)}]},owner,intent,prepare.run)).kind,'stale');
        if(mode==='changed'){
          // Negative corruption actor: native registration is genuine, but an
          // out-of-contract SQL edit cannot turn altered import bytes into intent.
          const actor=new DatabaseSync(f.paths.queuePath);try{actor.function('insrc_queue_v3_writer',()=>1);actor.function('insrc_queue_v4_writer',()=>1);registerQaStorageFunction(actor as unknown as SqliteDatabase,f.paths.queuePath,createQaStorageRegistration({...f.input,generation:selected.generation}));actor.prepare("UPDATE messages SET text='changed bytes must stay retained' WHERE seq=2").run();}finally{actor.close();}
          assert.equal((await port.execute(command,owner,intent,prepare.run)).kind,'stale');assert.equal(port.project('s',1)!.unavailableRows,1);assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM qa_transfers').get()?.['n'],0);assert.equal(raw.prepare('SELECT text FROM messages WHERE seq=2').get()?.['text'],'changed bytes must stay retained');continue;
        }
        const receipts=raw.prepare('SELECT * FROM qa_import_queue ORDER BY seq').all();
        if(mode==='interrupted'){
          const pointer=readFileSync(f.paths.activePointer);let reached=false;
          const cut=createQaTransferPreparer(ledger,{progress(phase){if(phase==='verifying'){reached=true;writeFileSync(f.paths.activePointer,'withdrawn');}}});
          assert.equal((await port.execute(command,owner,intent,cut.run)).kind,'retained');assert.equal(reached,true);assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM messages').get()?.['n'],2);
          writeFileSync(f.paths.activePointer,pointer);const view=port.project('s',2)!;assert.equal(view.pendingAction,command.actionId);
          const resumed=await port.execute({type:'migration-action',target:view.target,revision:view.revision,actionId:randomUUID(),action:'continue',operationId:command.actionId,selected:[]},owner,intent,prepare.run);assert.equal(resumed.kind,'committed');
        }else{
          const result=await port.execute(command,owner,intent,prepare.run);assert.equal(result.kind,'committed');if(result.kind!=='committed')throw Error(JSON.stringify(result));assert.ok(result.destinationSessionId);
          const before=raw.prepare('SELECT * FROM messages ORDER BY seq').all();assert.deepEqual(await port.execute(command,owner,intent,prepare.run),result);assert.deepEqual(raw.prepare('SELECT * FROM messages ORDER BY seq').all(),before);
          assert.equal((await port.execute({...command,selected:[]},owner,intent,prepare.run)).kind,'stale');
          const view=port.project('s',2)!;assert.equal(view.completedAction,command.actionId);const reopened=await port.execute({type:'migration-action',target:view.target,revision:view.revision,actionId:randomUUID(),action:'continue',operationId:command.actionId,selected:[]},owner,intent,prepare.run);assert.deepEqual(reopened,result,'a lost completion acknowledgement opens the same receipt without another send');const uncertain=view.rows.filter(r=>r.kind==='uncertain').map(({seq,hash})=>({seq,hash}));assert.equal(uncertain.length,1);
          const warning:QaMigrationAction={type:'migration-action',target:view.target,revision:view.revision,actionId:randomUUID(),action:'review-resend',selected:uncertain};
          assert.equal((await port.execute({...warning,action:'resume'},owner,intent,prepare.run)).kind,'stale');assert.equal((await port.execute(warning,owner,intent,prepare.run)).kind,'warning');
          assert.equal((await port.execute({...warning,actionId:randomUUID(),action:'confirm-resend'},owner,intent,prepare.run)).kind,'stale');
          const resend=await port.execute({...warning,actionId:randomUUID(),action:'confirm-resend',confirmation:warning.actionId},owner,intent,prepare.run);assert.equal(resend.kind,'committed');
          const rows=raw.prepare('SELECT session_id,state,attempts,attachments_json FROM messages ORDER BY seq').all();assert.equal(rows.length,2);assert.ok(rows.every(r=>r['session_id']!=='s'&&r['state']==='queued'&&r['attempts']===0));
          const refs=JSON.parse(String(rows[1]?.['attachments_json']));assert.deepEqual(readFileSync(refs[0].path),f.assetBytes,'uncertain resend copies the independent historical alias, never a caller path');
          assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM qa_import_rows WHERE state='released'").get()?.['n'],2);
        }
        assert.deepEqual(raw.prepare('SELECT * FROM qa_import_queue ORDER BY seq').all(),receipts,'all original state/counters/attachments remain immutable receipts');assert.deepEqual(readFileSync(f.head),f.headBytes,'source history is unchanged');
      }finally{raw.close();q.close();}
    }finally{f.close();}
  }
});

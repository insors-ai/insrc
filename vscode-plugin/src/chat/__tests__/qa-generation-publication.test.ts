import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { legacySnapshotFixture } from './qa-legacy-fixture.js';
import { captureQaLegacySnapshot } from '../qa-legacy-snapshot.js';
import { stageQaGeneration } from '../qa-generation-stage.js';
import { readQaCreatedGeneration } from '../qa-generation-ownership.js';
import { installQaImportedExecutionGuards,createQaGenerationImportAdmission,qaGenerationMayExecute } from '../qa-import-guards.js';
import { prepareQaAttachmentAliases } from '../qa-attachment-aliases.js';
import { publishQaGeneration,readQaSourceRetirement } from '../qa-generation-publication.js';
import { parseQaGenerationPointer,parseQaMigrationJournal,selectQaGenerationMetadata } from '../qa-migration-metadata.js';
const titles=['durable stage precedes source retirement and pointer publication','old open SQLite writers cannot bypass retirement fences','publication refuses live unknown writers damaged guards and changed custody'];
if(process.env['INSRC_QA_PUBLICATION_NAMESPACE']!=='1'){
  for(const title of titles)test(title,()=>{
    const env={...process.env,INSRC_QA_PUBLICATION_NAMESPACE:'1'};delete env['NODE_TEST_CONTEXT'];
    const child=spawnSync('unshare',['-U','--map-current-user','-pf','--mount-proc','--kill-child=SIGKILL',process.execPath,'--import','tsx','--test','--test-reporter=tap','--test-name-pattern='+title,fileURLToPath(import.meta.url)],{env,encoding:'utf8',timeout:90000,maxBuffer:4*1024*1024});
    assert.equal(child.status,0,child.stdout+child.stderr);assert.match(child.stdout,/# fail 0/);
  });
}else{
async function fixture(){
  const f=legacySnapshotFixture();
  // Construct an offline source, rather than fabricating absent observations for
  // the deliberately uncertain/live source used by the preservation tests.
  const head=JSON.parse(readFileSync(f.head,'utf8'));delete head.qaState;delete head.liveTurn;delete head.observerCheckpoint;
  Object.assign(head,{createdAt:'2026-12-07T00:00:00.000Z',updatedAt:'2026-12-07T00:00:00.000Z',savedAt:'2026-12-07T00:00:00.000Z',editMode:'manual',mode:'manual'});writeFileSync(f.head,JSON.stringify(head));
  const row=JSON.parse(readFileSync(f.rows,'utf8'));row.at='2026-12-07T00:00:00.000Z';writeFileSync(f.rows,JSON.stringify(row)+'\n');
  for(const name of ['orphan.rows.previous.ndjson','invalid.rows.ndjson'])rmSync(join(f.sessions,name));
  const old=new DatabaseSync(f.queue);old.exec('DELETE FROM presence; DELETE FROM session_leases');
  const prepared=old.prepare('UPDATE messages SET text=? WHERE seq=2');prepared.run('earlier queued text');
  const original=JSON.stringify(old.prepare('SELECT * FROM messages ORDER BY seq').all()),headBytes=readFileSync(f.head),assetBytes=readFileSync(f.asset);
  const snapshot=await captureQaLegacySnapshot(f.scope,randomUUID()),stage=await stageQaGeneration(f.scope,randomUUID(),snapshot);
  await installQaImportedExecutionGuards(stage);const aliases=await prepareQaAttachmentAliases(stage),{paths}=readQaCreatedGeneration(stage.generation);
  return {...f,old,prepared,original,headBytes,assetBytes,snapshot,stage,aliases,paths,close(){old.close();f.done();}};
}
test(titles[0]!,async()=>{
  const f=await fixture();try{
    const order:string[]=[],source=f.old,admission=createQaGenerationImportAdmission(f.stage.generation);
    const token=await publishQaGeneration(f.stage,f.snapshot,f.aliases,{checkpoint(point){
      order.push(point);
      if(point==='stage-synced'||point==='before-retirement'){
        assert.equal(readQaSourceRetirement(source),undefined);assert.equal(existsSync(f.paths.activePointer),false);
        const journal=parseQaMigrationJournal(readFileSync(join(f.paths.chatHome,'migration','journal.staged.json'),'utf8'),f.scope);assert.equal(journal.stage,'staged');
      }
      if(point==='source-retired'||point==='journal-synced'){
        assert.ok(readQaSourceRetirement(source));assert.equal(existsSync(f.paths.activePointer),false);
      }
    }});
    assert.deepEqual(order,['stage-synced','before-retirement','source-retired','journal-synced','pointer-published','destination-published']);
    const pointer=parseQaGenerationPointer(readFileSync(f.paths.activePointer,'utf8'),f.scope),rawJournal=readFileSync(join(f.paths.chatHome,'migration','journal.published.json'),'utf8');
    assert.equal(createHash('sha256').update(rawJournal).digest('hex'),pointer.journalHash);assert.equal(token.journalHash,pointer.journalHash);
    const journal=parseQaMigrationJournal(rawJournal,f.scope),retired=JSON.parse(readQaSourceRetirement(source)!.receipt);
    assert.equal(journal.migrationId,retired.migrationId);assert.equal(journal.destination.generationId,retired.generationId);assert.equal(journal.stageReceipt,retired.stageHash);
    assert.equal(selectQaGenerationMetadata(f.scope,{pointer:readFileSync(f.paths.activePointer,'utf8'),journal:rawJournal,sourceState:'retired'}).kind,'candidate');
    assert.equal(qaGenerationMayExecute(admission,'s',true),false,'imported work remains held after data publication');assert.equal(qaGenerationMayExecute(admission,'fresh',true),true,'native fresh data context requires actual matching publication');
    rmSync(f.paths.activePointer);assert.equal(qaGenerationMayExecute(admission,'fresh',true),false,'pointer withdrawal immediately removes launch admission');
    assert.equal(selectQaGenerationMetadata(f.scope,{pointer:undefined,journal:rawJournal,sourceState:'retired'}).kind,'resume','never reopen the retired source');
    assert.deepEqual(readFileSync(f.head),f.headBytes);assert.deepEqual(readFileSync(f.asset),f.assetBytes);
  }finally{f.close();}
});
test(titles[1]!,async()=>{
  const f=await fixture();try{
    await publishQaGeneration(f.stage,f.snapshot,f.aliases);
    assert.equal(f.old.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value'],'3');
    assert.equal(JSON.stringify(f.old.prepare('SELECT * FROM messages ORDER BY seq').all()),f.original);
    assert.throws(()=>f.prepared.run('late source overwrite'),/legacy chat source retired/,'statement prepared before retirement rechecks durable schema fences');
    const late=new DatabaseSync(f.queue);try{
      for(const db of [f.old,late]){
        assert.throws(()=>db.exec('DELETE FROM messages'),/legacy chat source retired/);
        assert.throws(()=>db.exec("INSERT INTO presence(window_key,pid,heartbeat_at) VALUES('late',1,1)"),/legacy chat source retired/);
        assert.throws(()=>db.exec("UPDATE meta SET value='4' WHERE key='schema_version'"),/legacy chat source retired/);
        assert.throws(()=>db.exec("UPDATE qa_source_retirement SET receipt='{}'"),/legacy chat source retired/);
        assert.throws(()=>db.exec('DELETE FROM qa_source_retirement'),/legacy chat source retired/);
      }
    }finally{late.close();}
    assert.equal(JSON.stringify(f.old.prepare('SELECT * FROM messages ORDER BY seq').all()),f.original);
    assert.equal(f.old.prepare("SELECT value FROM meta WHERE key='qa_native_birth'").get(),undefined,'source never receives fake native schema4 birth');
  }finally{f.close();}
});
test(titles[2]!,async()=>{
  for(const mode of ['live','unknown','guard','stage-fence','blob','source-drift','queue-link','snapshot-alternative'] as const){
    const f=await fixture();let supplied=f.snapshot;let child:ReturnType<typeof spawn>|undefined,closed:Promise<unknown>|undefined;
    try{
      if(mode==='live'){
        child=spawn(process.execPath,['-e',"process.stdout.write('ready');process.stdin.once('data',()=>process.exit(0))",'codex'],{stdio:['pipe','pipe','pipe']});closed=once(child,'close');await once(child.stdout!,'data');
      }else if(mode==='unknown')f.old.exec("INSERT INTO presence(window_key,pid,heartbeat_at) VALUES('unknown',123,1)");
      else if(mode==='guard'){const db=new DatabaseSync(f.paths.queuePath);try{db.exec('DROP TRIGGER qa_import_processing');}finally{db.close();}}
      else if(mode==='stage-fence'){const db=new DatabaseSync(f.paths.queuePath);try{db.exec('DROP TRIGGER qa_stage_messages_insert');}finally{db.close();}}
      else if(mode==='queue-link'){const {renameSync,symlinkSync}=await import('node:fs');renameSync(f.queue,f.queue+'.moved');symlinkSync(f.queue+'.moved',f.queue);}
      else if(mode==='snapshot-alternative'){f.old.exec("UPDATE messages SET text='newer source bytes' WHERE seq=2");supplied=await captureQaLegacySnapshot(f.scope,f.snapshot.migrationId);}
      else if(mode==='blob'){const db=new DatabaseSync(f.paths.queuePath,{readOnly:true});try{const row=db.prepare('SELECT key FROM qa_import_items LIMIT 1').get()!;writeFileSync(join(f.paths.chatHome,'migration','retained',String(row['key'])),'changed');}finally{db.close();}}
      else writeFileSync(join(f.sessions,'new-draft.json'),'{}');
      await assert.rejects(publishQaGeneration(f.stage,supplied,f.aliases),/refused|domain|outside|changed/);
      assert.equal(readQaSourceRetirement(f.old),undefined,mode+' cannot retire source');assert.equal(existsSync(f.paths.activePointer),false,mode+' cannot publish');
    }finally{if(child){child.stdin!.end('exit');await closed;}f.close();}
  }
});
}

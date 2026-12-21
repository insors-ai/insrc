import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn,spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { existsSync,mkdtempSync,mkdirSync,readFileSync,readdirSync,lstatSync,linkSync,rmSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { qaOfflineFixture as createOfflineFixture,qaMultipleSourceFixture as createMultipleFixture } from './qa-offline-fixture.js';
import { captureQaGenerationScope,qaGenerationPaths } from '../qa-generation-paths.js';
import { reconcileQaOfflineGeneration } from '../qa-offline-maintenance.js';
import { publishQaGeneration,readQaSourceRetirement } from '../qa-generation-publication.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { createQaStorageRegistration } from '../qa-storage-inventory.js';
import { registerQaGenerationStagingWriter } from '../qa-generation-ownership.js';
import { startQaOfflineMigration } from '../../qa-maintenance.js';
import { observeProcess } from '../session-lock.js';
import { qaNativeTemp } from './qa-native-temp.js';
import { createQaCandidateDomain } from '../qa-candidate-domain.js';
import { runNativeQualificationFile } from './qa-native-qualification-harness.js';
import { durable } from './qa-preservation-matrix.js';
const qaOfflineFixture=()=>createOfflineFixture(createQaCandidateDomain(qaNativeTemp('offline-retained-')),{retainEvidence:true});
const qaMultipleSourceFixture=()=>createMultipleFixture(createQaCandidateDomain(qaNativeTemp('offline-multi-retained-')),{retainEvidence:true});
const here=dirname(fileURLToPath(import.meta.url));
const titles=['interrupted retirement publication resumes same journal forward','prepublication abort refuses published used or advanced sources','offline helper refuses active or unknown writers without signalling them','shared source profiles retain read-only custody without assigning historical execution','every physical source queue must remain unchanged at publication and abort'];
if(process.env['INSRC_QA_CUTOVER_NAMESPACE']!=='1'){
  for(const title of titles)test(title,()=>{const {result,closure}=runNativeQualificationFile(fileURLToPath(import.meta.url),title);assert.equal(result.status,0,result.stdout+result.stderr);assert.equal(closure?.waitpidECHILD,true);assert.equal(closure?.rootExitCode,0);});
}else{
async function cold(point:string){
  const markerRoot=qaNativeTemp('offline-crash-retained-'),marker=join(markerRoot,'reached.json');
  const child=spawn(process.execPath,['--import','tsx',join(here,'qa-offline-crash-child.ts'),point,marker],{stdio:['ignore','pipe','pipe']}),closed=once(child,'close');let stderr='';child.stderr!.on('data',s=>stderr+=s);
  let evidence:{root:string;input:{insrcHome:string;workspaceRoot:string;globalStorageRoot:string};generationId:string;migrationId:string;source:string;reached:string;pid:number;startedAt:number}|undefined;
  try{
    const until=Date.now()+20000;while(!existsSync(marker)){if(child.exitCode!==null||Date.now()>until)throw Error('owned actor did not reach '+point+': '+stderr);await new Promise(r=>setTimeout(r,10));}
    evidence=JSON.parse(readFileSync(marker,'utf8'));assert.ok(evidence);assert.equal(evidence.reached,point);assert.equal(evidence.pid,child.pid);const actual=observeProcess(child.pid!);assert.equal(actual.kind,'present');if(actual.kind==='present')assert.equal(actual.startedAt,evidence.startedAt);
    assert.equal(child.kill('SIGKILL'),true);await closed;
    assert.equal(observeProcess(child.pid!).kind,'absent','kernel closure is observed before cold reconciliation');
    const scope=captureQaGenerationScope(evidence.input),paths=qaGenerationPaths(scope,evidence.generationId);
    return {...evidence,scope,paths,close(){durable(join(markerRoot,'closed.json'),{pid:child.pid,startedAt:evidence!.startedAt,closed:true,reached:point,retention:'explicit-after-recovery'});}};
  }catch(error){if(child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');await closed;}durable(join(markerRoot,'failed.json'),{pid:child.pid,closed:observeProcess(child.pid!).kind==='absent',reached:point,error:error instanceof Error?error.message:'unknown',retention:'explicit-after-recovery'});throw error;}
}
test(titles[0]!,async()=>{
  const ioPoints=['temp-created','temp-partial','temp-synced','linked','temp-unlinked','directory-synced'];
  for(const point of ['source-retired','journal-synced','pointer-published','destination-published',...['journal.retired.json','journal.published.json','pointer'].flatMap(name=>ioPoints.map(phase=>name+':'+phase))]){
    const f=await cold(point);try{
      let partial:{path:string;bytes:Buffer}|undefined;
      if(point.includes(':')){
        const [name,phase]=point.split(':'),final=name==='pointer'?f.paths.activePointer:join(f.paths.chatHome,'migration',name!);
        if(['temp-created','temp-partial','temp-synced'].includes(phase!)){
          assert.equal(existsSync(final),false,'an incomplete private write has no authoritative filename');
          const pending=readdirSync(dirname(final)).find(n=>n.startsWith('.'+final.split('/').pop()+'.')&&n.endsWith('.pending'));assert.ok(pending);
          partial={path:join(dirname(final),pending),bytes:readFileSync(join(dirname(final),pending))};
          if(phase==='temp-created')assert.equal(partial.bytes.length,0);
          if(phase==='temp-partial'){assert.ok(partial.bytes.length>0);assert.throws(()=>JSON.parse(partial!.bytes.toString('utf8')),'actual incomplete JSON bytes were reached');}
        }
        if(phase==='linked')assert.equal(lstatSync(final).nlink,2,'the actual atomic-link crash window was reached');
      }
      const result=await reconcileQaOfflineGeneration(f.scope,f.generationId,'resume',{expectedMigrationId:f.migrationId});assert.deepEqual(result,{state:'published',migrationId:f.migrationId,generationId:f.generationId});
      if(partial)assert.deepEqual(readFileSync(partial.path),partial.bytes,'independent partial metadata remains retained evidence');
      assert.equal(lstatSync(f.paths.activePointer).nlink,1,'matching atomic temporary aliases are completed without discarding authoritative bytes');
      assert.deepEqual(await reconcileQaOfflineGeneration(f.scope,f.generationId,'resume'),result,'same journal is idempotent');
      const db=new DatabaseSync(f.source,{readOnly:true});try{assert.ok(readQaSourceRetirement(db));assert.equal(db.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value'],'3');}finally{db.close();}
      // Real native session writes after publication survive missing-pointer
      // forward recovery. No original backup is restored over destination data.
      const sessions=createFileChatSessionStore({root:f.paths.workspaceSessions,lockRoot:f.paths.fileLocks,repairOnRead:()=>false});
      const chat=sessions.get('s');assert.ok(chat);chat.draft='new destination draft';sessions.save(chat);
      const head=readFileSync(join(f.paths.workspaceSessions,'s.head.json'));rmSync(f.paths.activePointer);
      await reconcileQaOfflineGeneration(f.scope,f.generationId,'resume');assert.deepEqual(readFileSync(join(f.paths.workspaceSessions,'s.head.json')),head);
      const conflict=JSON.stringify({version:1,repoKey:JSON.parse(readFileSync(f.paths.activePointer,'utf8')).repoKey,migrationId:f.migrationId,generationId:randomUUID(),journalHash:'a'.repeat(64)});writeFileSync(f.paths.activePointer,conflict);
      await assert.rejects(reconcileQaOfflineGeneration(f.scope,f.generationId,'resume'),/conflicting-active-pointer/);assert.equal(readFileSync(f.paths.activePointer,'utf8'),conflict);
      await assert.rejects(reconcileQaOfflineGeneration(f.scope,f.generationId,'abort'),/forward-recovery/);
    }finally{f.close();}
  }
});
test('shared source profiles retain read-only custody without assigning historical execution',async()=>{
  const f=await qaOfflineFixture();try{
    const profile=join(f.root,'another-profile');mkdirSync(profile);
    const second=captureQaGenerationScope({...f.input,globalStorageRoot:profile}),migrationId=randomUUID(),generationId=randomUUID();
    await startQaOfflineMigration(f.scope,migrationId,generationId,[f.scope,second]);
    const paths=qaGenerationPaths(f.scope,generationId),journal=JSON.parse(readFileSync(join(paths.chatHome,'migration','journal.published.json'),'utf8'));
    assert.equal(journal.sources.length,2,'both native profiles remain in the closed journal even with one physical queue');
    const db=new DatabaseSync(paths.queuePath,{readOnly:true});try{
      assert.equal(db.prepare('SELECT COUNT(*) n FROM messages').get()?.['n'],0,'shared historical rows are not adopted as active execution');
      assert.equal(db.prepare("SELECT COUNT(*) n FROM qa_import_queue WHERE disposition='read-only'").get()?.['n'],2);
    }finally{db.close();}
    await assert.rejects(reconcileQaOfflineGeneration(f.scope,generationId,'resume'),/metadata|scope|unavailable/,'omitting a native source profile cannot silently certify coverage');
    assert.equal((await reconcileQaOfflineGeneration(f.scope,generationId,'resume',{sourceScopes:[f.scope,second]})).state,'published');
  }finally{f.close();}
});
test(titles[1]!,async()=>{
  for(const phase of ['temp-created','temp-partial','temp-synced','linked','temp-unlinked','directory-synced']){
    const interrupted=await cold('journal.aborted.json:'+phase);try{
      const result=await reconcileQaOfflineGeneration(interrupted.scope,interrupted.generationId,'abort');assert.equal(result.state,'aborted');
      assert.equal(lstatSync(join(interrupted.paths.chatHome,'migration','journal.aborted.json')).nlink,1);
      assert.deepEqual(await reconcileQaOfflineGeneration(interrupted.scope,interrupted.generationId,'abort'),result);
      assert.equal(existsSync(interrupted.paths.activePointer),false);
    }finally{interrupted.close();}
  }
  const first=await cold('stage-synced');try{
    const filesBefore=readFileSync(join(first.paths.chatHome,'migration','source-snapshot.json'));
    await assert.rejects(reconcileQaOfflineGeneration(first.scope,first.generationId,'abort',{expectedMigrationId:randomUUID()}),/requested-migration-identity/);
    assert.equal(existsSync(join(first.paths.chatHome,'migration','journal.aborted.json')),false);
    const result=await reconcileQaOfflineGeneration(first.scope,first.generationId,'abort');assert.equal(result.state,'aborted');assert.deepEqual(await reconcileQaOfflineGeneration(first.scope,first.generationId,'abort'),result);
    assert.equal(existsSync(first.paths.activePointer),false);assert.deepEqual(readFileSync(join(first.paths.chatHome,'migration','source-snapshot.json')),filesBefore);
    await assert.rejects(reconcileQaOfflineGeneration(first.scope,first.generationId,'resume'),/aborted/);
    const fileStore=createFileChatSessionStore({root:first.paths.workspaceSessions,lockRoot:first.paths.fileLocks,genId:()=> 'after-abort'});fileStore.create('codex');
    await assert.rejects(reconcileQaOfflineGeneration(first.scope,first.generationId,'abort'),/destination-file-used/,'repeat abort must reprove absence of file-only use');
    assert.equal(existsSync(join(first.paths.workspaceSessions,'after-abort.head.json')),true);
  }finally{first.close();}
  for(const mode of ['used','retired-used','file-used','profile-file-used','temp-file-used','retired-file-used','metadata-link','retired-metadata-conflict','advanced','published'] as const){
    const f=await qaOfflineFixture();try{
      if(mode==='published')await publishQaGeneration(f.stage,f.snapshot,f.aliases);
      else await assert.rejects(publishQaGeneration(f.stage,f.snapshot,f.aliases,{checkpoint(point){if(point===(mode.startsWith('retired-')?'source-retired':'stage-synced'))throw Error('owned pause');}}),/owned pause/);
      let newFile:string|undefined,newBytes:Buffer|undefined;
      if(['file-used','profile-file-used','retired-file-used'].includes(mode)){
        let root=f.paths.workspaceSessions;
        if(mode==='profile-file-used'){
          const profile=join(f.root,'unregistered-profile');mkdirSync(profile);
          const nativeProfile=captureQaGenerationScope({...f.input,globalStorageRoot:profile});root=qaGenerationPaths(nativeProfile,f.paths.chatHome.split('/').pop()!).profileSessions;
        }
        const fileStore=createFileChatSessionStore({root,lockRoot:f.paths.fileLocks,genId:()=> 'file-only-draft'}),chat=fileStore.create('codex');chat.draft='keep this file-only draft';fileStore.save(chat);
        newFile=join(root,'file-only-draft.head.json');newBytes=readFileSync(newFile);
        const db=new DatabaseSync(f.paths.queuePath,{readOnly:true});try{assert.equal(db.prepare("SELECT value FROM meta WHERE key='qa_generation_used'").get(),undefined,'the refusal cannot rely on a future use marker');assert.equal(db.prepare('SELECT COUNT(*) n FROM messages').get()?.['n'],2,'all SQL message rows remain the original imported rows');}finally{db.close();}
      }
      if(mode==='metadata-link'){
        newFile=join(f.root,'unknown-metadata-alias');linkSync(join(f.paths.chatHome,'migration','journal.staged.json'),newFile);newBytes=readFileSync(newFile);
      }
      if(mode==='retired-metadata-conflict'){
        const retired=JSON.parse(readFileSync(join(f.paths.chatHome,'migration','journal.retired.json'),'utf8'));
        newFile=join(f.paths.chatHome,'migration','journal.published.json');newBytes=Buffer.from(JSON.stringify({...retired,migrationId:randomUUID(),stage:'published',publicationReceipt:'a'.repeat(64)}));writeFileSync(newFile,newBytes);
      }
      if(mode==='temp-file-used'){newFile=join(f.paths.workspaceSessions,'pending-draft.head.json.tmp');newBytes=Buffer.from('retained partial draft bytes');writeFileSync(newFile,newBytes);}
      if(mode==='advanced')f.prepared.run('advanced source text');
      if(mode==='used'||mode==='retired-used'){
        const queue=createChatQueueStore({path:f.paths.queuePath,mode:'session-leases',qa:{},now:()=>1000,pluginVersion:'native-unused-test',storageRegistration:createQaStorageRegistration({...f.input,generation:f.stage.generation}),openDatabase(path){const db=new DatabaseSync(path);registerQaGenerationStagingWriter(db as unknown as SqliteDatabase,f.stage.generation);return db as unknown as SqliteDatabase;}});
        try{assert.ok(queue.enqueue({key:'fresh::new',sessionId:'fresh',turnId:'new',windowKey:'A',origin:'typed',text:'keep destination write',attachments:[]}).ok);}finally{queue.close();}
      }
      await assert.rejects(reconcileQaOfflineGeneration(f.scope,f.paths.chatHome.split('/').pop()!,mode.startsWith('retired-')?'resume':'abort'),/used|advanced|forward-recovery|unknown-links|conflicting-durable-record/);
      if(mode==='used'||mode==='retired-used'){const db=new DatabaseSync(f.paths.queuePath,{readOnly:true});try{assert.equal(db.prepare("SELECT text FROM messages WHERE key='fresh::new'").get()?.['text'],'keep destination write');}finally{db.close();}}
      if(newFile){assert.deepEqual(readFileSync(newFile),newBytes,'refusal preserves destination bytes');assert.equal(existsSync(join(f.paths.chatHome,'migration','journal.aborted.json')),false);}
      assert.equal(existsSync(join(f.paths.chatHome,'migration','source-snapshot.json')),true);
    }finally{f.close();}
  }
});
test('every physical source queue must remain unchanged at publication and abort',async()=>{
  for(const mode of ['unchanged','before-abort','during-abort','busy-abort','before-publication','cold-resume','repeat-abort','scope-vector'] as const){
    const f=await qaMultipleSourceFixture();try{
      const options={sourceScopes:f.sourceScopes};
      if(mode==='before-publication'){
        await assert.rejects(publishQaGeneration(f.stage,f.snapshot,f.aliases,{...options,checkpoint(point){if(point==='stage-synced')f.secondary.exec("UPDATE messages SET text='advanced secondary' WHERE session_id='secondary'");}}),/source-advanced/);
        assert.equal(readQaSourceRetirement(f.old),undefined);
      }else{
        await assert.rejects(publishQaGeneration(f.stage,f.snapshot,f.aliases,{...options,checkpoint(point){if(point===(mode==='cold-resume'?'source-retired':'stage-synced'))throw Error('owned multi-source pause');}}),/owned multi-source pause/);
        if(mode==='unchanged')assert.equal((await reconcileQaOfflineGeneration(f.scope,f.paths.chatHome.split('/').pop()!,'abort',options)).state,'aborted');
        else if(mode==='scope-vector'){
          const profile=join(f.root,'unexpected-profile');mkdirSync(profile);const extra=captureQaGenerationScope({...f.input,globalStorageRoot:profile});
          await assert.rejects(reconcileQaOfflineGeneration(f.scope,f.paths.chatHome.split('/').pop()!,'abort',{sourceScopes:[...f.sourceScopes,extra]}),/source-scope-vector|source-vector/);
        }else{
          if(mode==='repeat-abort')await reconcileQaOfflineGeneration(f.scope,f.paths.chatHome.split('/').pop()!,'abort',options);
          if(mode==='busy-abort')f.secondary.exec('BEGIN IMMEDIATE');
          if(mode!=='during-abort')f.secondary.exec("UPDATE messages SET text='advanced secondary' WHERE session_id='secondary'");
          let reached=false;
          await assert.rejects(reconcileQaOfflineGeneration(f.scope,f.paths.chatHome.split('/').pop()!,mode==='cold-resume'?'resume':'abort',{...options,checkpoint(point){if(point==='before-abort'&&mode==='during-abort'){reached=true;f.secondary.exec("UPDATE messages SET text='advanced secondary' WHERE session_id='secondary'");}}}),mode==='busy-abort'?/locked|busy/:/source-advanced/);
          if(mode==='during-abort')assert.equal(reached,true,'secondary advancement actually occurs between initial inspection and final locked proof');
          assert.equal(f.secondary.prepare("SELECT text FROM messages WHERE session_id='secondary'").get()?.['text'],'advanced secondary','helper never restores the old secondary snapshot');
          if(mode==='busy-abort'){assert.equal(f.secondary.isTransaction,true,'the helper never rolls back an external writer');f.secondary.exec('ROLLBACK');}
          if(mode!=='repeat-abort')assert.equal(existsSync(join(f.paths.chatHome,'migration','journal.aborted.json')),false);
        }
      }
      assert.equal(readQaSourceRetirement(f.secondary),undefined,'another repository source is never implicitly retired');
      assert.equal(existsSync(f.paths.activePointer),false);
      assert.equal(f.secondary.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value'],'3');
    }finally{if(f.secondary.isTransaction)f.secondary.exec('ROLLBACK');f.close();}
  }
});
test(titles[2]!,async()=>{
  const f=await qaOfflineFixture(),out=qaNativeTemp('installed-helper-retained-');let child:ReturnType<typeof spawn>|undefined,closed:Promise<unknown>|undefined;
  try{
    const helper=join(out,'qa-maintenance.cjs');await build({entryPoints:[join(here,'../../qa-maintenance.ts')],outfile:helper,bundle:true,platform:'node',format:'cjs',target:'node22',logLevel:'silent',define:{'import.meta.url':'import_meta_url'},banner:{js:"const import_meta_url = require('url').pathToFileURL(__filename).href;"}});
    const operatorProfile=join(f.root,'Code','User','globalStorage','insors.insrc-vscode');mkdirSync(operatorProfile,{recursive:true});
    const args=['--home',f.input.insrcHome,'--workspace',f.input.workspaceRoot,'--profile-storage',operatorProfile,'--migration',f.stage.migrationId,'--generation',f.paths.chatHome.split('/').pop()!];
    const sourceBefore=JSON.stringify(f.old.prepare('SELECT * FROM messages ORDER BY seq').all()),head=readFileSync(f.head);
    const prepared=spawnSync(process.execPath,[helper,'--mode','prepare',...args],{encoding:'utf8',timeout:20000});assert.equal(prepared.status,0,prepared.stderr);const handoff=JSON.parse(prepared.stdout);assert.equal(handoff.state,'prepared');assert.equal(handoff.executable,process.execPath);assert.match(handoff.window,/including this chat/);assert.ok(handoff.args.includes('--helper-sha256'));
    assert.equal(JSON.stringify(f.old.prepare('SELECT * FROM messages ORDER BY seq').all()),sourceBefore);assert.deepEqual(readFileSync(f.head),head);assert.equal(existsSync(f.paths.activePointer),false);assert.equal(readQaSourceRetirement(f.old),undefined,'preparation performs no migration');
    child=spawn(process.execPath,['-e',"process.stdout.write('ready');process.stdin.once('data',()=>process.exit(0))",'codex'],{stdio:['pipe','pipe','pipe']});closed=once(child,'close');await once(child.stdout!,'data');
    const live=spawnSync(process.execPath,[helper,'--mode','preflight',...args],{encoding:'utf8',timeout:20000});assert.notEqual(live.status,0);assert.match(live.stderr,/live-supported-writer/);assert.equal(observeProcess(child.pid!).kind,'present','helper never signals the live writer');child.stdin!.end('exit');await closed;child=undefined;
    f.old.exec("INSERT INTO presence(window_key,pid,heartbeat_at) VALUES('unknown',123,1)");
    const unknown=spawnSync(process.execPath,[helper,'--mode','preflight',...args],{encoding:'utf8',timeout:20000});assert.notEqual(unknown.status,0);assert.match(unknown.stderr,/domain|unknown/);assert.equal(readQaSourceRetirement(f.old),undefined);assert.equal(existsSync(f.paths.activePointer),false);
    f.old.exec("DELETE FROM presence WHERE window_key='unknown'");
    const nextMigration=randomUUID(),nextGeneration=randomUUID(),nextArgs=args.map((v,i)=>args[i-1]==='--migration'?nextMigration:args[i-1]==='--generation'?nextGeneration:v);
    const candidate=spawnSync(process.execPath,[helper,'--mode','prepare',...nextArgs],{encoding:'utf8',timeout:20000});assert.equal(candidate.status,0,candidate.stderr);
    const run=spawnSync(process.execPath,JSON.parse(candidate.stdout).args,{encoding:'utf8',timeout:30000});assert.notEqual(run.status,0);assert.match(run.stderr,/domain/,'a nested PID namespace cannot claim writer coverage for an untracked source');
    assert.equal(readQaSourceRetirement(f.old),undefined);assert.equal(existsSync(qaGenerationPaths(f.scope,nextGeneration).activePointer),false);
    // A genuinely registered source is born with its actual native domain,
    // never retroactively relabeled. This permits a full real helper run in the
    // fixture namespace, with an ordinary Code profile path in its argv.
    const registered=qaQueueFixture();try{
      mkdirSync(registered.globalStorageRoot,{recursive:true});
      const native=captureQaGenerationScope({insrcHome:registered.home,workspaceRoot:registered.workspaceRoot,globalStorageRoot:registered.globalStorageRoot});
      const sessions=createFileChatSessionStore({root:registered.localRoot,lockRoot:join(registered.home,'chat-file-locks'),genId:()=> 'registered'});sessions.create('codex');
      assert.ok(registered.legacy.enqueue({key:'registered::queued',sessionId:'registered',turnId:'queued',windowKey:'A',origin:'typed',text:'genuine registered source',attachments:[]}).ok);
      const migration=randomUUID(),generation=randomUUID(),nativeArgs=['--home',registered.home,'--workspace',registered.workspaceRoot,'--profile-storage',registered.globalStorageRoot,'--migration',migration,'--generation',generation];
      const plan=spawnSync(process.execPath,[helper,'--mode','prepare',...nativeArgs],{encoding:'utf8',timeout:20000});assert.equal(plan.status,0,plan.stderr);
      const installed=spawnSync(process.execPath,JSON.parse(plan.stdout).args,{encoding:'utf8',timeout:30000});assert.equal(installed.status,0,installed.stderr);
      assert.deepEqual(JSON.parse(installed.stdout),{state:'published',migrationId:migration,generationId:generation});
      const nativePaths=qaGenerationPaths(native,generation),journal=JSON.parse(readFileSync(join(nativePaths.chatHome,'migration','journal.published.json'),'utf8'));
      assert.equal(journal.destination.releaseHash,JSON.parse(plan.stdout).helperHash,'actual executing bundled helper bytes remain bound');
      const source=new DatabaseSync(registered.path,{readOnly:true});try{assert.ok(readQaSourceRetirement(source));assert.equal(source.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.['value'],'3');}finally{source.close();}
    }finally{registered.legacy.close(); /* retained native source/generation evidence */ }
  }finally{if(child){child.stdin!.end('exit');await closed;}f.close();durable(join(out,'closed.json'),{closed:true,retention:'explicit-after-recovery'});}
});
}

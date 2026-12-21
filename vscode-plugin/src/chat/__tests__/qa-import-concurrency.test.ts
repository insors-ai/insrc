import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createQaCandidateDomain,readQaCandidateDomain} from '../qa-candidate-domain.js';
import {qaNativeTemp} from './qa-native-temp.js';
import {qaOfflineSourceFixture} from './qa-offline-fixture.js';
import {captureQaLegacySnapshot} from '../qa-legacy-snapshot.js';
import {stageQaGeneration,qaImportOriginalJson} from '../qa-generation-stage.js';
import {installQaImportedExecutionGuards} from '../qa-import-guards.js';
import {prepareQaAttachmentAliases} from '../qa-attachment-aliases.js';
import {publishQaGeneration} from '../qa-generation-publication.js';
import {readQaCreatedGeneration} from '../qa-generation-ownership.js';
import {selectQaHostGeneration} from '../qa-generation-selection.js';
import {createChatQueueStore} from '../chat-queue-store.js';
import type {SqliteDatabase} from '../chat-queue-store.js';
import {createQaStorageRegistration,registerQaStorageFunction} from '../qa-storage-inventory.js';
import {createFileChatSessionStore} from '../session-file-store.js';
import {observeProcess} from '../session-lock.js';
import {qaWait} from './qa-session-panel-fixture.js';
import {durable,digest} from './qa-preservation-matrix.js';
import {runNativeQualificationFile} from './qa-native-qualification-harness.js';
import {qaTransferEvictionSnapshot} from '../qa-transfer-retention.js';
import type {QaMigrationAction,QaMigrationProjection,QaMigrationResult} from '../qa-migration-recovery.js';
const titles=['Competing native profile claims and stale imported actions preserve no-overlap custody','Unknown attempted work never auto-reattaches retries or gains permissions'];
async function fixture(unknownProcessing=false){
 const parent=qaNativeTemp('import-concurrency-'),domain=createQaCandidateDomain(parent),roots=readQaCandidateDomain(domain),f=qaOfflineSourceFixture(domain,{retainEvidence:true});
 // Historical processing without a surviving owner receipt is uncertain, not
 // proof of either delivery or process exit. The native census remains real.
 if(unknownProcessing)f.old.prepare("UPDATE messages SET state='processing' WHERE seq=7").run();
 const head=JSON.parse(readFileSync(f.head,'utf8'));Object.assign(head,{mode:'auto',editMode:'auto',nativeSessionId:'unverified-historical-handle',queueSnapshot:{waiting:[],batches:[],ended:[],grants:['shell_exec']}});writeFileSync(f.head,JSON.stringify(head));
 const snapshot=await captureQaLegacySnapshot(f.scope,randomUUID()),stage=await stageQaGeneration(f.scope,randomUUID(),snapshot);await installQaImportedExecutionGuards(stage);const aliases=await prepareQaAttachmentAliases(stage);await publishQaGeneration(stage,snapshot,aliases);
 const selected=await selectQaHostGeneration(f.scope);if(selected.kind!=='generation')throw Error('Native publication unavailable');const {paths}=readQaCreatedGeneration(stage.generation);
 const queue=createChatQueueStore({generation:selected.generation,path:paths.queuePath,mode:'session-leases',qa:{},storageRegistration:createQaStorageRegistration({...f.input,generation:selected.generation}),pluginVersion:'native-concurrency-parent',now:()=>Date.now(),openDatabase:p=>new DatabaseSync(p) as unknown as SqliteDatabase});
 const profileB=join(roots.root,'second-profile');mkdirSync(profileB,{mode:0o700});
 const original=new DatabaseSync(paths.queuePath,{readOnly:true});const receipts=JSON.stringify(original.prepare('SELECT * FROM qa_import_queue ORDER BY seq').all());original.close();
 return {...f,original:JSON.stringify(f.old.prepare('SELECT * FROM messages ORDER BY seq').all()),parent,roots,paths,queue,generation:selected.generation,profileB,receipts,headDigest:digest(readFileSync(f.head)),close(){queue.close();f.close();}};
}
async function unknownProcessingWriterRefusesPublication(){
 const parent=qaNativeTemp('import-unknown-owner-'),domain=createQaCandidateDomain(parent),f=qaOfflineSourceFixture(domain,{retainEvidence:true});
 try{
  f.old.exec("UPDATE messages SET state='processing' WHERE seq=7; INSERT INTO presence(window_key,pid,heartbeat_at) VALUES('unverifiable',123,1); INSERT INTO session_leases(session_id,seq,epoch,window_key,pid,heartbeat_at) VALUES('s',7,'unverified-historical-epoch','unverifiable',123,1)");
  const before=JSON.stringify(f.old.prepare('SELECT * FROM messages ORDER BY seq').all()),leases=JSON.stringify(f.old.prepare('SELECT * FROM session_leases').all());
  assert.equal(f.old.prepare('SELECT pid_started_at FROM session_leases').get()?.['pid_started_at'],null,'historical PID has no verified lifetime');
  const snapshot=await captureQaLegacySnapshot(f.scope,randomUUID()),stage=await stageQaGeneration(f.scope,randomUUID(),snapshot);await installQaImportedExecutionGuards(stage);const aliases=await prepareQaAttachmentAliases(stage),{paths}=readQaCreatedGeneration(stage.generation);
  await assert.rejects(publishQaGeneration(stage,snapshot,aliases),/unknown-writer-lifetime/);
  assert.equal(existsSync(paths.activePointer),false);assert.equal(JSON.stringify(f.old.prepare('SELECT * FROM messages ORDER BY seq').all()),before);assert.equal(JSON.stringify(f.old.prepare('SELECT * FROM session_leases').all()),leases);
  const raw=new DatabaseSync(paths.queuePath,{readOnly:true});try{assert.equal(raw.prepare('SELECT state FROM messages WHERE seq=7').get()?.['state'],'processing');assert.equal(raw.prepare('SELECT state FROM qa_import_rows WHERE seq=7').get()?.['state'],'held');assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM session_leases').get()?.['n'],0);assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM qa_import_sessions WHERE context_verified<>0").get()?.['n'],0);}finally{raw.close();}
  durable(join(parent,'unknown-owner.json'),{passed:true,sourceState:'processing',historicalOwner:'unverifiable',publication:'refused',sourceRowsHash:digest(Buffer.from(before)),sourceLeasesHash:digest(Buffer.from(leases)),retained:true});
 }finally{f.close();}
}
async function actor(f:Awaited<ReturnType<typeof fixture>>,windowKey:string,profile:string){
 const child=spawn(process.execPath,['--import','tsx',fileURLToPath(new URL('./qa-import-profile-child.ts',import.meta.url)),JSON.stringify({...f.input,globalStorageRoot:profile,windowKey})],{stdio:['ignore','pipe','pipe','ipc']});
 const closed=once(child,'close');let error='',next=0;const events:Record<string,any>[]=[];const requests=new Map<number,{resolve:(v:any)=>void;reject:(e:Error)=>void}>();
 child.stdout!.resume();child.stderr!.on('data',b=>{if(error.length<65536)error+=String(b);});
 child.on('message',(m:any)=>{if(m.event)events.push(m);else{const request=requests.get(m.id);requests.delete(m.id);if(m.error)request?.reject(Error(m.error));else request?.resolve(m.value);}});
 child.on('close',()=>{for(const r of requests.values())r.reject(Error('Native owner closed'));requests.clear();});
 await qaWait(()=>events.some(e=>e.event==='ready')||child.exitCode!==null||child.signalCode!==null,'actual native profile ready');
 const ready=events.find(e=>e.event==='ready');assert.ok(ready,error);assert.equal(ready.pid,child.pid);const actual=observeProcess(child.pid!);assert.equal(actual.kind,'present');if(actual.kind==='present')assert.equal(actual.startedAt,ready.startedAt);
 const call=(op:string,args:Record<string,unknown>={})=>{const result=new Promise<any>((resolve,reject)=>{const id=++next;requests.set(id,{resolve,reject});child.send({id,op,...args});});void result.catch(()=>{});return result;};
 return {child,closed,events,ready,call,async close(){let failure:unknown;if(child.exitCode===null&&child.signalCode===null){try{await call('release');await qaWait(async()=>await call('busy')===0,'native accepted IO settled before close');await call('quit');}catch(error){failure=error;if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');}}await closed;assert.equal(observeProcess(child.pid!).kind,'absent');durable(join(f.parent,'owner-'+windowKey+'.json'),{...ready,closed:true,...(failure?{cleanupFailure:String(failure)}:{})});if(failure)throw failure;},async kill(){assert.equal(child.kill('SIGKILL'),true);await closed;assert.equal(observeProcess(child.pid!).kind,'absent');durable(join(f.parent,'owner-'+windowKey+'.json'),{...ready,closed:true,signal:'SIGKILL'});}};
}
const command=(view:QaMigrationProjection,action:QaMigrationAction['action'],selected=view.rows.filter(r=>r.kind==='never-started').map(({seq,hash})=>({seq,hash}))):QaMigrationAction=>({type:'migration-action',target:view.target,revision:view.revision,actionId:randomUUID(),action,selected});
function unchanged(f:Awaited<ReturnType<typeof fixture>>){const raw=new DatabaseSync(f.paths.queuePath,{readOnly:true});try{assert.equal(JSON.stringify(raw.prepare('SELECT * FROM qa_import_queue ORDER BY seq').all()),f.receipts);assert.equal(digest(readFileSync(f.head)),f.headDigest);}finally{raw.close();}}
if(process.env['INSRC_QA_CUTOVER_NAMESPACE']!=='1'){
 for(const title of titles)test(title,()=>{const {result,closure}=runNativeQualificationFile(fileURLToPath(import.meta.url),title);assert.equal(result.status,0,result.stdout+result.stderr);assert.equal(closure?.waitpidECHILD,true);assert.equal(closure?.rootExitCode,0);});
}else{
 test(titles[0]!,async()=>{
  const f=await fixture();let a:Awaited<ReturnType<typeof actor>>|undefined,b:typeof a;
  try{
   a=await actor(f,'A',f.input.globalStorageRoot);b=await actor(f,'B',f.profileB);assert.equal(a.ready.queuePath,b.ready.queuePath);assert.notEqual(a.ready.profileRoot,b.ready.profileRoot);
   assert.throws(()=>f.prepared.run('old prepared writer must not change retired source'),/retired|insrc_/);
   assert.throws(()=>f.old.prepare("INSERT INTO messages(key,session_id,turn_id,window_key,origin,text,attachments_json,state,attempts,created_at,updated_at) VALUES('older::new','s','older','old','typed','refused','[]','queued',0,1,1)").run(),/retired|insrc_/);
   assert.equal(JSON.stringify(f.old.prepare('SELECT * FROM messages ORDER BY seq').all()),f.original,'post-publication older writes preserve source rows');
   for(const p of [a,b]){const held=await p.call('held');assert.equal(held.ack,null);assert.equal(held.retry,false);assert.equal(held.resend.ok,false);assert.equal(held.attach,false);assert.equal(held.leases.length,0);}
   const sessions=createFileChatSessionStore({root:f.paths.workspaceSessions,lockRoot:f.paths.fileLocks,repoKey:f.identity.repoKey});const seqs:number[]=[];
   const owners=['A','B','A','B','A','A','B'];
   for(let i=0;i<7;i++){const s=sessions.create('codex'),row=f.queue.enqueue({key:s.id+'::first',sessionId:s.id,turnId:'first',windowKey:owners[i]!,origin:'typed',text:'fresh native capacity fixture',attachments:[]});assert.ok(row.ok);seqs.push(row.message.seq);}
   const first=f.queue.list().find(r=>r.seq===seqs[0])!;const younger=f.queue.enqueue({key:first.sessionId+'::second',sessionId:first.sessionId,turnId:'second',windowKey:'B',origin:'typed',text:'same-session FIFO',attachments:[]});assert.ok(younger.ok);
   const firstClaims=await Promise.all(seqs.slice(0,5).map((seq,i)=>(owners[i]==='A'?a!:b!).call('ack',{seq})));assert.ok(firstClaims.every(Boolean));
   assert.equal(await b.call('ack',{seq:younger.message.seq}),null,'same-session FIFO refuses overlap while capacity is available');
   const at=Date.now()+100,lastClaims=await Promise.all([a.call('ack',{seq:seqs[5],at}),b.call('ack',{seq:seqs[6],at})]);
   assert.equal(lastClaims.filter(Boolean).length,1,'native profile claims compete for the final shared slot');
   const leases=(await b.call('snapshot')).leases;assert.equal(leases.length,6);assert.equal(new Set(leases.map((l:any)=>l.sessionId)).size,6);
   assert.equal((await a.call('finish',{seq:seqs[0]})).kind,'applied');const loser=lastClaims[0]?6:5;assert.ok(await (loser===5?a:b).call('ack',{seq:seqs[loser]}));
   assert.equal(await b.call('ack',{seq:younger.message.seq}),null,'capacity still full');await a.call('finish',{seq:seqs[2]});assert.ok(await b.call('ack',{seq:younger.message.seq}));
   for(const i of [1,3,4,5,6])await (owners[i]==='A'?a:b).call('finish',{seq:seqs[i]});await b.call('finish',{seq:younger.message.seq});
   assert.deepEqual((await a.call('grant')).grants,['shell_exec']);assert.deepEqual((await b.call('snapshot')).grants,[]);
   const view=await a.call('project') as QaMigrationProjection,request=command(view,'resume');
   assert.equal((await a.call('execute',{action:{...request,target:{...request.target,generationId:randomUUID()}}})).kind,'stale','old generation cannot admit a migration action');
   await a.call('pause');
   const accepted=a.call('execute',{action:request});const observed=accepted.then(value=>({value}),error=>({error}));await qaWait(()=>a!.events.some(e=>e.event==='paused'),'native preparation paused after acceptance');
   const bv=await b.call('project') as QaMigrationProjection;assert.equal(bv.pendingAction,request.actionId);
   const continuation={...command(bv,'continue',[]),operationId:request.actionId};assert.equal((await b.call('execute',{action:continuation})).kind,'stale','live owner cannot be stolen after observer deadline');
   await assert.rejects(Promise.race([accepted,new Promise((_,reject)=>setTimeout(()=>reject(Error('observer request timed out')),25))]),/observer request timed out/);
   const retry=a.call('execute',{action:request}),retryObserved=retry.then(value=>({value}),error=>({error}));
   await qaWait(async()=>await a!.call('busy')===2,'explicit retry joins timed-out accepted IO');
   assert.equal(a.events.filter(e=>e.event==='paused').length,1,'retry does not start a second preparer');
   const staged=f.queue.qaTransfers!.status('s',request.actionId);assert.equal(staged?.kind,'prepared');if(staged?.kind!=='prepared')throw Error('Missing staged custody');
   const oldHead=join(a.ready.sessionRoot,staged.destinationSessionId+'.head.json'),oldBytes=readFileSync(oldHead);
   await a.kill();a=undefined;await observed;await retryObserved;
   const resumed=await b.call('execute',{action:continuation}) as QaMigrationResult;assert.equal(resumed.kind,'committed',JSON.stringify(resumed));
   if(resumed.kind==='committed'){const destination=join(b.ready.sessionRoot,resumed.destinationSessionId+'.head.json');assert.ok(readFileSync(destination).length>0,'taking-over profile can open its fresh recovered context');}
   assert.notEqual(resumed.kind==='committed'&&resumed.destinationSessionId,staged.destinationSessionId);
   assert.deepEqual(readFileSync(oldHead),oldBytes,'abandoned private staging remains byte-exact');
   assert.ok(f.queue.qaTransfers!.pinnedSessionIds().has(staged.destinationSessionId));
   assert.equal(qaTransferEvictionSnapshot(f.paths.fileLocks)(staged.destinationSessionId),false,'ordinary native eviction honors retained staging after commit');
   assert.deepEqual(await b.call('execute',{action:continuation}),resumed,'lost completion acknowledgment reopens exact receipt');
   const after=await b.call('project') as QaMigrationProjection;assert.equal(after.completedAction,request.actionId);assert.equal(after.rows.filter(r=>r.kind==='uncertain').length,1);
   assert.equal((await b.call('execute',{action:{...request,actionId:randomUUID()}})).kind,'stale');unchanged(f);
   const raw=new DatabaseSync(f.paths.queuePath,{readOnly:true});try{assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM qa_transfers').get()?.['n'],1);}finally{raw.close();}
   durable(join(f.parent,'concurrent.json'),{passed:true,profiles:[a?.ready??{closedOwnedActor:'A'},b.ready],sourceSchema:3,capacity:6,retained:true});
  }finally{const closed=await Promise.allSettled([a?.close(),b?.close()]);f.close();for(const r of closed)if(r.status==='rejected')throw r.reason;}
 });
 test(titles[1]!,async()=>{
 await unknownProcessingWriterRefusesPublication();
 for(const driftMode of ['source','destination'] as const){
  const f=await fixture(true);let a:Awaited<ReturnType<typeof actor>>|undefined,b:typeof a;
  try{
   a=await actor(f,'A',f.input.globalStorageRoot);b=await actor(f,'B',f.profileB);
   assert.equal(f.queue.list().find(row=>row.seq===7)?.state,'processing','orphan processing remains historical processing, not a fabricated failure');
   assert.equal(f.queue.leases().length,0,'unverifiable source processing has no inherited native owner');
   for(const profile of [a,b]){const held=await profile.call('held');assert.equal(held.ack,null);assert.equal(held.retry,false);assert.equal(held.resend.ok,false);assert.equal(held.attach,false);assert.equal(held.leases.length,0);}
   const view=await a.call('project') as QaMigrationProjection,uncertain=view.rows.filter(r=>r.kind==='uncertain').map(({seq,hash})=>({seq,hash}));assert.equal(uncertain.length,1);
   assert.equal((await a.call('execute',{action:command(view,'resume',uncertain)})).kind,'stale');
   const warn=command(view,'review-resend',uncertain),warning=await a.call('execute',{action:warn});assert.equal(warning.kind,'warning');
   assert.equal((await b.call('execute',{action:{...command(await b.call('project'),'confirm-resend',uncertain),confirmation:randomUUID()}})).kind,'stale');
   const confirmed={...command(view,'confirm-resend',uncertain),confirmation:warning.confirmation};const result=await a.call('execute',{action:confirmed});assert.equal(result.kind,'committed',JSON.stringify(result));
   const head=JSON.parse(readFileSync(join(a.ready.sessionRoot,result.destinationSessionId+'.head.json'),'utf8'));assert.equal(head.nativeSessionId,undefined);assert.equal(head.mode,'manual');assert.ok(!head.queueSnapshot?.grants?.includes('shell_exec'));
   assert.deepEqual(await a.call('execute',{action:confirmed}),result);
   const next=await a.call('project') as QaMigrationProjection;const selected=next.rows.filter(r=>r.kind==='never-started').map(({seq,hash})=>({seq,hash}));assert.equal(selected.length,1);
   const request=command(next,'resume',selected);await a.call('pause');const pending=a.call('execute',{action:request});await qaWait(()=>a!.events.some(e=>e.event==='paused'),'native drift boundary');
   let changedDestination:string|undefined,changedBytes:Buffer|undefined;
   if(driftMode==='source'){
    const corrupt=new DatabaseSync(f.paths.queuePath);try{corrupt.function('insrc_queue_v3_writer',()=>1);corrupt.function('insrc_queue_v4_writer',()=>1);registerQaStorageFunction(corrupt as unknown as SqliteDatabase,f.paths.queuePath,createQaStorageRegistration({...f.input,generation:f.generation}));corrupt.prepare('UPDATE messages SET text=? WHERE seq=?').run('negative corruption fixture',selected[0]!.seq);}finally{corrupt.close();}
   }else{
    const status=f.queue.qaTransfers!.status('s',request.actionId);assert.equal(status?.kind,'prepared');if(status?.kind!=='prepared')throw Error('Native destination not prepared');
    changedDestination=join(a.ready.sessionRoot,status.destinationSessionId+'.head.json');
    const value=JSON.parse(readFileSync(changedDestination,'utf8'));value.title='negative destination drift fixture';changedBytes=Buffer.from(JSON.stringify(value));writeFileSync(changedDestination,changedBytes);
   }
   await a.call('release');assert.equal((await pending).kind,'retained','late preparation cannot commit changed '+driftMode);
   // The existing profile may retain a cached preview, but cannot execute it.
   assert.equal((await b.call('execute',{action:{...request,target:(await b.call('project')).target,revision:(await b.call('project')).revision,actionId:randomUUID()}})).kind,'stale');
   await b.close();b=await actor(f,'B',f.profileB);
   const current=await b.call('project') as QaMigrationProjection;
   assert.equal(current.unavailableRows,driftMode==='source'?1:0);
   assert.equal((await b.call('execute',{action:{...request,target:current.target,revision:current.revision,actionId:randomUUID()}})).kind,'stale');
   if(changedDestination)assert.deepEqual(readFileSync(changedDestination),changedBytes,'changed destination is retained, never overwritten');
   unchanged(f);durable(join(f.parent,'uncertainty.json'),{passed:true,receipt:result,driftMode,driftRefused:true,oldContextRestored:false,retained:true});
  }finally{const closed=await Promise.allSettled([a?.close(),b?.close()]);f.close();for(const r of closed)if(r.status==='rejected')throw r.reason;}
 }
 });
}

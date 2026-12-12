import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, writeFileSync, rmSync, statSync, statfsSync, utimesSync, existsSync, mkdirSync } from 'node:fs';
import { release } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createFileChatSessionStore, nodeSessionFilesFs, sessionPaths } from '../session-file-store.js';
import type { SessionFilesFs } from '../session-file-store.js';
import { createQaFileBinding } from '../qa-session-store.js';
import { createQaWidgetController } from '../qa-widget-controller.js';
import { QaPublicationUncertain } from '../qa-session-files.js';
import { qaCanonicalJson } from '../../../../src/shared/chat-qa-validation.js';
import { qaNativeTemp, qaNativeParent } from './qa-native-temp.js';
import { qaPending, qaScope } from './qa-session-fixture.js';

async function fixture(admitted=true){
 const dir=qaNativeTemp('crash-'),root=join(dir,'sessions'),lockRoot=join(dir,'locks'),record=qaPending();
 const store=createFileChatSessionStore({root,lockRoot,repoKey:qaScope.repoKey,genId:()=>qaScope.sessionId});store.create('codex');
 const paths=sessionPaths(root,qaScope.sessionId),context={identity:record.identity,currentViewGeneration:()=>1,owns:()=>true,verifiesProducer:()=>true};
 const bind=(fs:SessionFilesFs=nodeSessionFilesFs)=>createQaFileBinding({root,lockRoot,paths,fs,context});
 if(admitted){const port=bind(),proof={originTurnId:'origin',nativeSessionId:'test-native',terminalObserved:true,processExitVerified:true};assert.ok((await port.commitHost({kind:'admit',identity:record.identity,request:record.request,proof})).ok);assert.ok((await port.commitHost({kind:'activate',identity:record.identity,expectedRevision:0,proof})).ok);}
 return {dir,root,lockRoot,store,paths,context,record,bind,bytes:()=>readFileSync(paths.head,'utf8'),close:()=>rmSync(dir,{recursive:true,force:true})};
}
async function child(dir:string,mode:string,point='none',value='false'){
 const proc=spawn(process.execPath,['--import','tsx',fileURLToPath(new URL('./qa-session-crash-child.ts',import.meta.url)),dir,mode,point,value],{stdio:['ignore','pipe','pipe']});
 const closed=once(proc,'close');let out='',err='';const lines:any[]=[];proc.stdout.on('data',b=>{out+=String(b);for(;;){const n=out.indexOf('\n');if(n<0)break;lines.push(JSON.parse(out.slice(0,n)));out=out.slice(n+1);}});proc.stderr.on('data',b=>{err+=String(b);});
 const wait=async(predicate:(line:any)=>boolean)=>{const end=Date.now()+15000;while(Date.now()<end){const found=lines.find(predicate);if(found)return found;if(proc.exitCode!==null||proc.signalCode!==null)throw new Error('Child exited before status: '+err);await new Promise(r=>setTimeout(r,10));}throw new Error('Child readiness timeout: '+err);};
 const stop=async()=>{if(proc.exitCode===null&&proc.signalCode===null)proc.kill('SIGKILL');const result=await closed;assert.ok(proc.exitCode!==null||proc.signalCode!==null);return result;};
 return {proc,lines,wait,stop,async done(){await wait(x=>x.done||x.read);const [code]=await closed;assert.equal(code,0,err);return lines.at(-1);}};
}
const target=(f:Awaited<ReturnType<typeof fixture>>,revision=1)=>({identity:f.record.identity,expectedRevision:revision,viewGeneration:1});
const resolve=(f:Awaited<ReturnType<typeof fixture>>)=>({kind:'resolve' as const,target:target(f),resolutionId:'resolution',outcome:{kind:'cancelled' as const}});
const recordDigest=(record:unknown)=>{if(record===undefined)return undefined;const canonical=qaCanonicalJson(record);assert.ok(canonical.ok);return createHash('sha256').update(canonical.value).digest('hex');};
const evidenceRoot=process.env['INSRC_QA_S003_EVIDENCE_DIR']??'docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence';

test('native crash boundaries preserve a complete Q&A revision and inseparable terminal intent',async()=>{
 const evidence:any[]=[];
 for(const mode of ['admit','resolve','metadata'])for(const point of mode==='admit'?['rows','rows-sync','temp','temp-sync','rename','directory','commit']:['temp','temp-sync','rename','directory','commit']){
  const f=await fixture(mode!=='admit');let c:Awaited<ReturnType<typeof child>>|undefined;
  try{
   if(mode==='metadata'){const port=f.bind(),r=await port.mutate({kind:'patch-draft',target:target(f),questionId:'q',answer:{questionId:'q',value:{type:'boolean',value:false}},activeQuestionId:'q'});assert.ok(r.ok);assert.ok((await port.mutate({...resolve(f),target:target(f,2)})).ok);}
   const before=f.bytes(),oldRecord=mode==='admit'?undefined:await f.bind().read(f.record.identity);c=await child(f.dir,mode,point);const pause=await c.wait(x=>x.paused===point);assert.equal(c.lines.some(x=>x.done),false,'no completion acknowledgement before kill');const exit=await c.stop();assert.equal(exit[1],'SIGKILL');
   const cold=await child(f.dir,'read');let restored;try{restored=await cold.done();}finally{await cold.stop();}
   const published=['rename','directory','commit'].includes(point);
   if(mode==='admit'){assert.equal(restored.kind,published?'supported':'legacy');if(published){assert.equal(restored.phase,'preparing');assert.equal(restored.revision,0);}}
   else if(mode==='resolve'){assert.equal(restored.phase,published?'resolved':'pending');assert.equal(restored.revision,published?2:1);assert.equal(restored.terminal,published);assert.equal(restored.delivery,published?'ready':undefined);}
   else{assert.equal(restored.phase,'resolved');assert.equal(restored.revision,3);assert.equal(restored.delivery,'ready');assert.deepEqual((await f.bind().read(f.record.identity))?.draft.answers,[{questionId:'q',value:{type:'boolean',value:false}}]);}
   let expected=oldRecord;
   if(published&&mode==='admit')expected={...f.record,revision:0,phase:'preparing'};
   if(published&&mode==='resolve'){
    const at=JSON.parse(f.bytes()).qaState.records[0].terminal.at;assert.ok(Number.isFinite(Date.parse(at)));
    expected={...f.record,revision:2,phase:'resolved',terminal:{resolutionId:'resolution',at,response:{version:1,requestId:f.record.identity.requestId,requestHash:f.record.identity.requestHash,resolutionId:'resolution',outcome:{kind:'cancelled'}}},delivery:{state:'ready',resolutionId:'resolution'}};
   }
   assert.equal(restored.recordSha256,recordDigest(expected),'fresh process reconstructs every request, identity, answer, tab, terminal and delivery field exactly');
   assert.equal(restored.capable,true);if(!published)assert.equal(f.bytes(),before);
   evidence.push({mode,point,child:pause.pid,closed:exit,restored,headSha256:createHash('sha256').update(f.bytes()).digest('hex')});
  }finally{await c?.stop();f.close();}
 }
 const points=['read-head','stat-backup','append-rows','sync-rows','sync-head-before','sync-dir-before','exclusive-before','exclusive-partial','sync-temp','rename-before','rename-after','read-head-after','sync-head-after','sync-dir-after','cleanup'];
 for(const point of points){
  const admitting=['append-rows','sync-rows'].includes(point),f=await fixture(!admitting);try{
   const before=f.bytes();let fail=true,published=false,renames=0,cleanupFailed=false,injected=0;
   const hit=(stage:string)=>{if(fail&&point===stage){injected++;throw new Error('Native I/O fault: '+stage);}};
   const fs:SessionFilesFs={...nodeSessionFilesFs,
    readText(p){if(p===f.paths.head)hit(published?'read-head-after':'read-head');return nodeSessionFilesFs.readText(p);},
    stat(p){if(p===f.paths.backup)hit('stat-backup');return nodeSessionFilesFs.stat(p);},
        appendText(p,data){nodeSessionFilesFs.appendText(p,data);hit('append-rows');},
    writeExclusive(p,data){hit('exclusive-before');if(fail&&point==='exclusive-partial'){injected++;nodeSessionFilesFs.writeExclusive!(p,data.slice(0,20));throw new Error('Partial exclusive write before close');}nodeSessionFilesFs.writeExclusive!(p,data);},
    syncFile(p){nodeSessionFilesFs.syncFile!(p);if(p===f.paths.rows)hit('sync-rows');else if(p.startsWith(f.paths.head+'.')){if(fail&&point==='cleanup')throw new Error('Temp sync fault before cleanup');hit('sync-temp');}else if(p===f.paths.head)hit(published?'sync-head-after':'sync-head-before');},
    rename(a,b){if(b===f.paths.head)hit('rename-before');nodeSessionFilesFs.rename(a,b);if(b===f.paths.head){published=true;renames++;hit('rename-after');}},
    syncDirectory(p){nodeSessionFilesFs.syncDirectory!(p);hit(published?'sync-dir-after':'sync-dir-before');},
    remove(p){if(fail&&point==='cleanup'){injected++;cleanupFailed=true;throw new Error('Cleanup unavailable');}nodeSessionFilesFs.remove(p);},
   };
   const port=f.bind(fs);let result:any,error:unknown;
   try{result=admitting?await port.commitHost({kind:'admit',identity:f.record.identity,request:f.record.request,proof:{originTurnId:'origin',nativeSessionId:'fixture',terminalObserved:false,processExitVerified:false}}):await port.mutate(resolve(f));}catch(e){error=e;}
   assert.ok(injected>0,'intended native boundary was actually reached: '+point);
   const uncertain=['rename-before','rename-after','read-head-after','sync-head-after','sync-dir-after'].includes(point);
   if(uncertain)assert.ok(error instanceof QaPublicationUncertain,point);else{assert.equal(error,undefined,point);assert.equal(result.ok,false,point);assert.ok(['storage','unsupported'].includes(result.code),point);}
   fail=false;const cold=await child(f.dir,'read');let recovered;try{recovered=await cold.done();}finally{await cold.stop();}
   if(published){assert.equal(recovered.phase,'resolved');assert.equal(recovered.delivery,'ready');const current=f.bytes();assert.ok((await port.mutate(resolve(f))).ok);assert.equal(renames,1,'idempotent retry does not publish again');assert.equal(f.bytes(),current);}
   else assert.equal(f.bytes(),before,'prepublication exception preserves exact canonical bytes');
   const at=published?JSON.parse(f.bytes()).qaState.records[0].terminal.at:undefined;
   const expected=published?{...f.record,revision:2,phase:'resolved',terminal:{resolutionId:'resolution',at,response:{version:1,requestId:f.record.identity.requestId,requestHash:f.record.identity.requestHash,resolutionId:'resolution',outcome:{kind:'cancelled'}}},delivery:{state:'ready',resolutionId:'resolution'}}:admitting?undefined:f.record;
   assert.equal(recovered.recordSha256,recordDigest(expected),'cold native fault recovery preserves the complete specified record');
   if(point==='exclusive-partial'||point==='cleanup')assert.equal(existsSync(f.paths.head+'.'+process.pid+'.tmp'),true,'uncertain or failed cleanup temp is retained');
   if(point==='cleanup')assert.equal(cleanupFailed,true);
   evidence.push({category:'native-exception',point,published,renames,resultCode:result?.code,errorType:error instanceof Error?error.name:undefined,recovered,headSha256:createHash('sha256').update(f.bytes()).digest('hex')});
  }finally{f.close();}
 }
 mkdirSync(evidenceRoot,{recursive:true});writeFileSync(join(evidenceRoot,'native-crash-boundaries.json'),JSON.stringify({node:process.version,os:process.platform,kernel:release(),filesystemType:statfsSync(qaNativeParent).type,filesystemPath:qaNativeParent,scope:'Owned-child SIGKILL process loss on this local filesystem; not physical power loss.',cases:evidence},null,2)+'\n');
});

test('independent file writers reject stale views and recover after proven owner exit',async()=>{
 const f=await fixture();const children:Awaited<ReturnType<typeof child>>[]=[];try{
  // Real independent processes race one expected revision under the actual shared lock.
  const a=await child(f.dir,'patch','none','false'),b=await child(f.dir,'patch','none','true');children.push(a,b);
  const ar=await a.done(),br=await b.done();assert.equal([ar,br].filter(r=>r.ok).length,1);assert.equal([ar,br].find(r=>!r.ok).code,'stale');assert.equal([ar,br].find(r=>!r.ok).current,2);
  const second=createFileChatSessionStore({root:f.root,lockRoot:f.lockRoot,repoKey:qaScope.repoKey});const p=await second.qa!.bind!(f.context);assert.equal((await p.read(f.record.identity))?.revision,2);
  const stale=await p.mutate({kind:'patch-draft',target:target(f),questionId:'q',answer:null,activeQuestionId:'q'});assert.equal(stale.ok,false);if(!stale.ok)assert.equal(stale.code,'stale');
  const terminal=await p.mutate({...resolve(f),target:target(f,2)});assert.ok(terminal.ok);const bytes=f.bytes(),stat=statSync(f.paths.head);const retry=await f.bind().mutate(resolve(f));assert.ok(retry.ok);assert.equal(f.bytes(),bytes);assert.equal(statSync(f.paths.head).mtimeMs,stat.mtimeMs);
  // A live child holds the physical lock. No contender steals it; after confirmed
  // exit, another independent file store reclaims it and reads complete old state.
  const g=await fixture();let owner:Awaited<ReturnType<typeof child>>|undefined;try{owner=await child(g.dir,'resolve','temp');children.push(owner);await owner.wait(x=>x.paused==='temp');const busy=await g.bind().mutate(resolve(g));assert.equal(busy.ok,false);if(!busy.ok)assert.equal(busy.code,'storage');await owner.stop();assert.ok((await g.bind().mutate(resolve(g))).ok);}finally{await owner?.stop();g.close();}
  const identity={...f.record.identity,originTurnId:'next-origin'},next=await second.qa!.bind!({...f.context,identity}),proof={originTurnId:identity.originTurnId,nativeSessionId:'next-native',terminalObserved:true,processExitVerified:true};
  assert.ok((await next.commitHost({kind:'admit',identity,request:f.record.request,proof})).ok);assert.ok((await next.commitHost({kind:'activate',identity,expectedRevision:0,proof})).ok);const history=f.bytes();
  const collision=await next.mutate({...resolve(f),target:{identity,expectedRevision:1,viewGeneration:1}});assert.equal(collision.ok,false);if(!collision.ok)assert.equal(collision.code,'stale');assert.equal(f.bytes(),history,'historical resolution IDs cannot be reused for a different record');
  assert.ok((await next.mutate({...resolve(f),target:{identity,expectedRevision:1,viewGeneration:1},resolutionId:'next-resolution'})).ok);
  // Reader cache keys are exact head bytes, even with equal byte size and mtime.
  const exact=f.bytes(),old=JSON.parse(exact);old.qaState.records[0].draft.answers=[{questionId:'q',value:{type:'boolean',value:!old.qaState.records[0].draft.answers[0].value.value}}];const changed=JSON.stringify(old);const length=Math.max(exact.length,changed.length)+64;
  writeFileSync(f.paths.head,exact.padEnd(length));const fixed=new Date('2026-12-01T00:00:00.000Z');utimesSync(f.paths.head,fixed,fixed);const reader=f.bind();await reader.read(f.record.identity);const st=statSync(f.paths.head);writeFileSync(f.paths.head,changed.padEnd(length));utimesSync(f.paths.head,st.atime,st.mtime);assert.equal(statSync(f.paths.head).size,length);assert.equal(statSync(f.paths.head).mtimeMs,st.mtimeMs);assert.deepEqual((await reader.read(f.record.identity))?.draft.answers,old.qaState.records[0].draft.answers);
 }finally{for(const c of children)await c.stop();f.close();}
});

test('postpublication uncertainty cannot acknowledge or silently reapply a changed mutation',async()=>{
 const f=await fixture();try{
  let renamed=false,fail=true,renames=0;
  const fs:SessionFilesFs={...nodeSessionFilesFs,rename(a,b){nodeSessionFilesFs.rename(a,b);if(b===f.paths.head){renamed=true;renames++;}},syncDirectory(p){nodeSessionFilesFs.syncDirectory!(p);if(renamed&&fail){fail=false;throw new Error('Injected after real publication');}}};
  const port=f.bind(fs);await assert.rejects(port.mutate(resolve(f)),QaPublicationUncertain);assert.equal(renames,1);const uncertain=f.bytes();const retry=await port.mutate(resolve(f));assert.ok(retry.ok);assert.equal(renames,1);assert.equal(f.bytes(),uncertain);
  const changed=await port.mutate({...resolve(f),outcome:{kind:'rejected'}});assert.equal(changed.ok,false);assert.equal(renames,1);assert.equal(f.bytes(),uncertain);
  // Exact-head replay backup recovers automatically; malformed backups are preserved.
  const rows=readFileSync(f.paths.rows,'utf8'),digest=createHash('sha256').update(f.bytes()).digest('hex');writeFileSync(f.paths.backup,digest+'\n'+rows);writeFileSync(f.paths.rows,'{"uncommitted":true}\n');
  assert.equal((await f.bind().read(f.record.identity))?.phase,'resolved');assert.equal(readFileSync(f.paths.rows,'utf8'),rows);assert.equal(existsSync(f.paths.backup),false);
  writeFileSync(f.paths.backup,'a'.repeat(64)+'\n'+rows);assert.equal((await f.bind().read(f.record.identity))?.phase,'resolved');assert.equal(readFileSync(f.paths.rows,'utf8'),rows);assert.equal(existsSync(f.paths.backup),false,'known obsolete backup never overrides current rows');
  writeFileSync(f.paths.backup,'unknown backup bytes');const preserved=f.bytes();await assert.rejects(f.bind().read(f.record.identity));assert.equal(f.bytes(),preserved);assert.equal(readFileSync(f.paths.backup,'utf8'),'unknown backup bytes');
  const s=f.store.get(qaScope.sessionId)!;s.title='must refuse';assert.throws(()=>f.store.save(s));assert.equal(readFileSync(f.paths.backup,'utf8'),'unknown backup bytes');
 }finally{f.close();}
 const g=await fixture();let controller:ReturnType<typeof createQaWidgetController>|undefined;
 try{
  let renamed=false,fail=true,renames=0;const messages:any[]=[];
  const fs:SessionFilesFs={...nodeSessionFilesFs,rename(a,b){nodeSessionFilesFs.rename(a,b);if(b===g.paths.head){renamed=true;renames++;}},syncDirectory(p){nodeSessionFilesFs.syncDirectory!(p);if(renamed&&fail){fail=false;throw new Error('Unconfirmed real draft');}}};
  const bound=g.bind(fs),initialRecord=(await bound.read(g.record.identity))!,view={...g.record.identity,viewGeneration:1};
  controller=createQaWidgetController({store:bound,initialRecord,currentTarget:()=>view,post:m=>{messages.push(m);}});
  const action={type:'qa-draft',target:view,expectedRevision:1,editId:'uncertain-native',questionId:'q',answer:{questionId:'q',value:{type:'boolean',value:false}},activeQuestionId:'q'};
  await controller.handle(action);assert.equal(renames,1);assert.equal((await g.bind().read(g.record.identity))?.revision,2);assert.equal(messages.some(m=>m.type==='qa-ack'),false);assert.equal(messages.some(m=>m.type==='qa-state'&&m.projection.issues.some((i:any)=>i.code==='storage-refused')),false);
  const bytes=g.bytes();await controller.handle(action);assert.equal(renames,1);assert.equal(g.bytes(),bytes);assert.equal(messages.some(m=>m.type==='qa-ack'),false,'a stale uncertain draft is never silently applied or acknowledged twice');
 }finally{controller?.dispose();g.close();}
});

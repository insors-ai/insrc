/** S004 T24: actual Chrome + v2 files + protected schema4, no memory timing. */
import { test } from 'node:test';
import { startQaBrowserRuntimeProbes } from './qa-browser-runtime-probes.js';
import { createQaGenerationImportAdmission, inspectQaGenerationImportAdmission } from '../qa-import-guards.js';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cpus, totalmem, release, arch } from 'node:os';
import { spawnSync } from 'node:child_process';
import { Session } from 'node:inspector';
import { randomUUID } from 'node:crypto';
import { QaRequestV1 } from '../../../../src/shared/chat-qa.js';
import type { QaAnswer, QaStore } from '../../../../src/shared/chat-qa.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { createFileChatSessionStore, nodeSessionFilesFs } from '../session-file-store.js';
import type { SessionFilesFs } from '../session-file-store.js';
import { createMergedChatSessionStore } from '../session-store.js';
import { createSessionQueueWorker } from '../chat-queue-worker.js';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { qaBrowserFixture, click, until } from './qa-widget-browser-fixture.js';
import { observe, p95, typeKey, saved, validateFrames } from './qa-widget-timing.js';
import { maximumAlternativeRequest, answersAtBytes } from './qa-reference-data.js';
import { sha256 } from './qa-widget-evidence.js';
import { runNativeQualificationFile } from './qa-native-qualification-harness.js';
const rollout=process.env['INSRC_QA_ROLLOUT_BROWSER']==='1';
const titles=rollout?['Fresh100-edit40-tab p95 meets100150500ms budgets with runtime probes and holds','Migrated browser holds and faults retain dirty text while owned runtime probes run']:['native v2 Q&A input tabs and durable acknowledgement meet reference budgets','recovery activity preserves immediate typing with retained raw latency evidence'];
if(process.env['INSRC_QA_CUTOVER_NAMESPACE']!=='1'){
 for(const title of titles)test(title,()=>{const {result,closure}=runNativeQualificationFile(fileURLToPath(import.meta.url),title);assert.equal(result.status,0,result.stdout+result.stderr);assert.equal(closure?.waitpidECHILD,true);assert.equal(closure?.rootExitCode,0);if(rollout){assert.match(result.stdout,/^# tests 1$/m);assert.match(result.stdout,/^# pass 1$/m);assert.match(result.stdout,/^# cancelled 0$/m);assert.match(result.stdout,/^# skipped 0$/m);}});
}else{
const out=join(process.env['INSRC_QA_T24_EVIDENCE_DIR']??'docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T24','run-'+(process.env['INSRC_TEST_RUN_ID']??randomUUID()));
const selector='#qa-reference-current',recovery='#qa-reference-recovery ';
const epoch=()=>performance.timeOrigin+performance.now();
function manifest(){const paths=['src/shared/__tests__/chat-qa-validation.test.ts',...readdirSync('vscode-plugin/src/chat').filter(n=>n.endsWith('.ts')).map(n=>'vscode-plugin/src/chat/'+n),...readdirSync('src/shared').filter(n=>n.endsWith('.ts')).map(n=>'src/shared/'+n),...['qa-recovery-performance.test.ts','qa-reference-data.ts','qa-session-performance.test.ts','qa-session-routing.test.ts','qa-outcome-fixture.ts','qa-queue-fixture.ts','qa-widget-browser-fixture.ts','qa-widget-timing.ts','qa-widget-evidence.ts','qa-native-temp.ts','qa-native-qualification-harness.ts','qa-native-namespace-owner.py','qa-runtime-fixture.ts','qa-browser-runtime-probes.ts','qa-migrated-queue-fixture.ts','qa-rollout-performance.test.ts'].map(n=>'vscode-plugin/src/chat/__tests__/'+n)];return Object.fromEntries(paths.sort().map(p=>[p,sha256(readFileSync(p))]));}
function retain(name:string,body:any){mkdirSync(out,{recursive:true});writeFileSync(join(out,name),JSON.stringify({at:new Date().toISOString(),node:process.version,reference:{os:process.platform,kernel:release(),arch:arch(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,ramBytes:totalmem(),vscode:spawnSync('code',['--version'],{encoding:'utf8',timeout:5000}).stdout.trim()},...body},null,2)+'\n');}
async function fixture(hold?:Promise<void>){
 const setupAt=epoch(),sources=manifest(),io:any[]=[],sql:any[]=[];let phase='seed',fault=false,renamed=false,entered=false;
 const record=(list:any[],kind:string,work:()=>any,extra:any={})=>{const at=epoch(),start=performance.now();let failed=false;try{return work();}catch(e){failed=true;throw e;}finally{list.push({phase,kind,at,ms:performance.now()-start,failed,...extra});}};
 const files:SessionFilesFs={...nodeSessionFilesFs,
  writeExclusive(p,b){return record(io,'write-and-fsync',()=>nodeSessionFilesFs.writeExclusive!(p,b),{bytes:Buffer.byteLength(b)});},
  syncFile(p){return record(io,'fsync-file',()=>nodeSessionFilesFs.syncFile!(p));},
  rename(a,b){return record(io,'rename',()=>{nodeSessionFilesFs.rename(a,b);if(fault&&b.endsWith('.head.json'))renamed=true;});},
  syncDirectory(p){return record(io,'fsync-directory',()=>{nodeSessionFilesFs.syncDirectory!(p);if(fault&&renamed){fault=false;throw Error('Private native postpublication fault');}});},
 };
 const database=(db:SqliteDatabase):SqliteDatabase=>new Proxy(db,{get(t,k){const value=Reflect.get(t,k,t);if(k==='prepare')return(query:string)=>{const stmt=t.prepare(query),tables=[...new Set(query.match(/\b(?:qa_(?:gates|controls|continuations|attempts|transfers)|messages|presence|session_leases)\b/g)??[])];return new Proxy(stmt,{get(s,p){const method=Reflect.get(s,p,s);return typeof method==='function'?(...args:any[])=>record(sql,String(p),()=>Reflect.apply(method,s,args),{sqlHash:sha256(query),tables}):method;}});};return typeof value==='function'?value.bind(t):value;}});
 const request=maximumAlternativeRequest(),requestHash=sha256(QaRequestV1.canonical(request)),resolutionId='history-resolution-0';
 const blank={version:1,requestId:request.id,requestHash,resolutionId,outcome:{kind:'submitted' as const,answers:[] as QaAnswer[],omittedQuestionIds:[]}},responseAnswers=answersAtBytes(request,262144-Buffer.byteLength(JSON.stringify(blank))+2),response={...blank,outcome:{...blank.outcome,answers:responseAnswers}};
 assert.equal(Buffer.byteLength(JSON.stringify(response)),262144);
 const draftAnswers=answersAtBytes(request,262144-110),n=await qaOutcomeFixture({migrated:rollout,resolve:false,request,productionGuard:true,files,database,history:{count:100,request,firstOutcome:response.outcome},draftAnswers});
 const fallback=createFileChatSessionStore({root:n.fallbackRoot,lockRoot:join(n.home,'chat-file-locks'),repoKey:n.identity.repoKey});
 const copy=join(n.dir,'recovery-copy.txt');let f:Awaited<ReturnType<typeof qaBrowserFixture>>;
 try{f=await qaBrowserFixture({native:{},persistState:true,...(rollout?{host:{importAdmission:createQaGenerationImportAdmission('generation' in n?n.generation:null)}}:{}),external:{retainEvidence:rollout,dir:n.dir,repoKey:n.identity.repoKey,cwd:n.workspaceRoot,sessionStore:createMergedChatSessionStore(n.sessions,fallback),chat:n.sessions.get('chat')!,record:n.record,port:n.bind,paths:n.paths,recoveryText:{async copy(text){writeFileSync(copy,text);},async export(text){writeFileSync(copy+'.export',text);return true;}},queue:runner=>{const {runQa:_dispatch,...ordinary}=runner;return createSessionQueueWorker({store:n.a,claim:n.claim,runner:ordinary,now:()=>Date.now(),timers:{setTimeout:()=>0,clearTimeout(){}},qaAdmission:{intent:()=>undefined,capability:n.sessions.qa!}});},close(){n.close();}},...(hold?{store:(p:QaStore)=>({read:i=>p.read(i),async mutate(c){if(c.kind==='patch-draft'){entered=true;await hold;}return p.mutate(c);}})}:{})});}catch(e){n.close();throw e;}
 try{
 const head=readFileSync(n.paths.head),raw=JSON.parse(head.toString());assert.equal(raw.qaState.version,2);assert.equal(raw.qaState.minimumQaReader,2);assert.equal(raw.qaState.records.length,101);assert.equal(raw.qaState.recoveryEvents.length,100);assert.equal(Buffer.byteLength(JSON.stringify(raw.qaState.records[0].terminal.response)),262144);assert.equal(String(n.raw.prepare("SELECT value FROM meta WHERE key='schema_version'").get()!['value']),'4');assert.ok(n.gitGuardChecks>0);assert.equal(statfsSync(n.dir).type,0xef53);
 await until(async()=>await f.evaluate(`(()=>{var w=Array.from(document.querySelectorAll('.insrc-qa')).find(n=>n.getAttribute('aria-label')==='Maximum-size structured questions'&&n.querySelector('button[title="Submit group"]:not(:disabled)'));if(!w)return false;var r=w.parentElement.querySelector('.insrc-qa-recovery');if(!r)return false;w.id='qa-reference-current';r.id='qa-reference-recovery';return !!r.querySelector('button[title="Check recovery status"]');})()`),'real current widget and recovery controls');
 if(rollout){
  const initialDraft=(await f.record()).draft;await f.reload();
  await until(async()=>await f.evaluate('Array.from(document.querySelectorAll(".insrc-qa")).some(n=>n.getAttribute("aria-label")==="Maximum-size structured questions"&&n.querySelector("textarea")?.value.length>0)'),'nonempty file-backed Q&A draft restores in migrated generation');
  assert.deepEqual((await f.record()).draft,initialDraft);
  await until(async()=>await f.evaluate(`(()=>{var w=Array.from(document.querySelectorAll('.insrc-qa')).find(n=>n.getAttribute('aria-label')==='Maximum-size structured questions'&&n.querySelector('button[title="Submit group"]:not(:disabled)'));if(!w)return false;w.id='qa-reference-current';var r=w.parentElement.querySelector('.insrc-qa-recovery');if(!r)return false;r.id='qa-reference-recovery';return true;})()`),'restored current recovery controls');
 }
 const setupMs=epoch()-setupAt;
 const importState=rollout?inspectQaGenerationImportAdmission(createQaGenerationImportAdmission('generation' in n?n.generation:null),'s'):undefined;
 if(rollout){assert.equal(importState?.reason,'held');assert.equal(n.raw.prepare("SELECT COUNT(*) AS n FROM qa_import_rows WHERE state='held'").get()?.['n'],2);}
 const probes=rollout?await startQaBrowserRuntimeProbes(()=>phase):undefined;
 let stop:ReturnType<NonNullable<typeof probes>['stop']>|undefined,probeEvidence:Awaited<NonNullable<typeof probes>['stop'] extends ()=>infer P?P:never>|undefined;
 const stopProbes=async()=>{if(probes){stop??=probes.stop();probeEvidence=await stop;}};
 return{f,n,io,sql,sources,head,copy,probes,async close(){try{await stopProbes();}finally{await f.close();}},get entered(){return entered;},setPhase(s:string){phase=s;},fault(){phase='fault';fault=true;renamed=false;},async finish(){await stopProbes();if(rollout)assert.ok(probes!.samples.filter(s=>s.phase==='measure'||s.phase==='held'||s.phase==='fault').length>=2,'actual runtime preparations overlap measured browser activity');assert.deepEqual(manifest(),sources);assert.equal(f.runs,0);assert.equal(f.decisions,0);assert.deepEqual(f.errors,[]);},metadata(){return{browser:f.version,setupMs,sources,importState,runtimeProbes:probeEvidence,writeGuardKind:rollout?'native-generation':'git-project-local',filesystem:{type:statfsSync(n.dir).type,name:spawnSync('findmnt',['-n','-o','FSTYPE','-T',n.dir],{encoding:'utf8'}).stdout.trim()},schema:4,qaVersion:2,history:100,recoveryEvents:100,questions:32,optionsPerChoice:32,components:{requestBytes:262144,historicResponseBytes:262144,initialDraftBytes:262034},headBefore:{bytes:head.length,sha256:sha256(head)},gitGuardChecks:n.gitGuardChecks};}};
 }catch(error){await f.close();throw error;}
}
/** Diagnostic-only CPU trace; profiled latency is never release evidence. */
async function startHostProfile():Promise<()=>Promise<void>>{
 if(process.env['INSRC_QA_PROFILE_HOST']!=='1')return async()=>{};
 const session=new Session();session.connect();
 const post=(method:string)=>new Promise<any>((resolve,reject)=>session.post(method,(error,result)=>error?reject(error):resolve(result)));
 try{await post('Profiler.enable');await post('Profiler.start');}catch(error){session.disconnect();throw error;}
 return async()=>{try{const {profile}=await post('Profiler.stop');retain('host.cpu-profile.json',{diagnosticOnly:true,profile});}finally{session.disconnect();}};
}
async function status(f:Awaited<ReturnType<typeof qaBrowserFixture>>){await click(f,recovery+'button[title="Check recovery status"]');await click(f,selector+' [role=tabpanel]:nth-child(1) textarea');}

test(titles[0]!,async()=>{
 const x=await fixture(),{f}=x;let stopProfile=async()=>{};
 try{
  stopProfile=await startHostProfile();
  x.setPhase('warmup');await observe(f);await click(f,selector+' [role=tabpanel]:nth-child(1) textarea');
  for(let i=1;i<=10;i++){await typeKey(f,i);await saved(f,selector);}
  await click(f,selector+' [role=tab]:nth-child(2)');await saved(f,selector);await click(f,selector+' [role=tab]:nth-child(1)');await saved(f,selector);await until(async()=>await f.evaluate('qaTiming.tabs.length')>=2,'warm tab frames');await click(f,selector+' [role=tabpanel]:nth-child(1) textarea');
  await f.evaluate('qaTiming.inputs=[];qaTiming.tabs=[];qaTiming.acks=[];');const start=f.mutationTimings.length;x.setPhase('measure');
  for(let i=1;i<=100;i++){if(i%5===0)await status(f);await typeKey(f,i);await saved(f,selector);}
  for(let i=1;i<=40;i++){await click(f,selector+' [role=tab]:nth-child('+((i%32)+1)+')');await until(async()=>await f.evaluate('qaTiming.tabs.length')>=i,'native tab paint');await saved(f,selector);}
  const raw=await f.evaluate('qaTiming'),mutations=f.mutationTimings.slice(start);x.setPhase('verify');assert.equal(raw.inputs.length,100);assert.equal(raw.tabs.length,40);assert.equal(raw.acks.length,140);assert.equal(mutations.length,140);
  const ack=mutations.map(m=>{const a=raw.acks.find((a:any)=>a.editId===m.editId),action=f.actionTimings.find(a=>a.editId===m.editId);assert.ok(a&&action);assert.equal(m.failed,false);return{...m,hostReceivedEpoch:action.receivedEpoch,browserReceivedEpoch:a.receivedEpoch,ms:a.receivedEpoch-m.startEpoch,hostToAckMs:a.receivedEpoch-action.receivedEpoch};});
  const disk=x.io.filter(s=>s.phase==='measure'),queue=x.sql.filter(s=>s.phase==='measure');assert.ok(disk.filter(s=>s.kind==='write-and-fsync').length>=140);assert.ok(disk.filter(s=>s.kind==='fsync-directory').length>=140);assert.ok(queue.some(s=>s.tables.includes('qa_gates')));assert.ok(queue.some(s=>s.tables.includes('qa_controls')));assert.ok(f.actions.filter(a=>a.type==='qa-recover'&&a.action==='check-status').length>=20);
  const record=await f.record(),after=readFileSync(x.n.paths.head),head=JSON.parse(after.toString());assert.equal(Buffer.byteLength(JSON.stringify(record.draft.answers)),262144);assert.equal(head.qaState.recoveryEvents.length,100);await x.finish();
  const p95Ms={inputPaint:p95(raw.inputs.map((s:any)=>s.ms)),tabPaint:p95(raw.tabs.map((s:any)=>s.ms)),durableMutationToAck:p95(ack.map(s=>s.ms)),fullHostToAck:p95(ack.map(s=>s.hostToAckMs))},pass=p95Ms.inputPaint<=100&&p95Ms.tabPaint<=150&&p95Ms.durableMutationToAck<=500&&p95Ms.fullHostToAck<=500;
  retain('healthy.json',{...x.metadata(),diagnosticProfile:process.env['INSRC_QA_PROFILE_HOST']==='1',result:pass?'pass':'fail',headAfter:{bytes:after.length,sha256:sha256(after)},finalDraftBytes:262144,warmup:{edits:10,tabs:2},budgetsMs:{inputPaint:100,tabPaint:150,durableAck:500},p95Ms,raw:{...raw,ack,disk,queue},definition:'Trusted native CDP event to second real rAF; actual file mutation and complete host arrival to matched browser ack. Atomic head rewrite/fsync/directory-sync, actual protected SQLite queue/control lookups and20status gestures included; no samples excluded. Nearest-rank p95.',limits:['Reference local ext4 machine, not universal hardware or installed VSCode GUI.','No vendor provider time or physical power-loss claim; delayed faults are separate.']});
  validateFrames(raw.inputs,100,100);validateFrames(raw.tabs,40,150);assert.ok(pass,JSON.stringify(p95Ms));
 }finally{try{await stopProfile();}finally{await x.close();}}
});
test(titles[1]!,async()=>{
 let releaseHold!:()=>void;const hold=new Promise<void>(r=>{releaseHold=r;});const x=await fixture(hold),{f}=x;
 try{
  x.setPhase('held');await observe(f);await click(f,selector+' [role=tabpanel]:nth-child(1) textarea');const before=await f.record(),base=(before.draft.answers.find(a=>a.questionId==='q0')!.value as {type:'text';text:string}).text.length,start=epoch();
  for(let i=1;i<=20;i++){if(i%5===0)await status(f);await typeKey(f,i);}
  await until(()=>x.entered,'actual held file mutation');const heldStart=f.mutationTimings[0]!.startEpoch,elapsed=epoch()-heldStart;if(elapsed<2400)await new Promise(r=>setTimeout(r,2400-elapsed));const held=await f.evaluate('qaTiming');assert.equal((await f.record()).revision,before.revision);assert.equal(held.acks.length,0);assert.equal(await f.evaluate('document.querySelector('+JSON.stringify(selector+' textarea')+').value.length'),base+20);assert.equal(await f.evaluate('document.querySelector('+JSON.stringify(selector+' .qa-status')+').textContent.includes("Saved in this session")'),false);validateFrames(held.inputs,20,100);
  const heldMs=epoch()-heldStart;assert.ok(heldMs>=2400);releaseHold();await until(()=>f.mutationTimings.some(m=>m.elapsedMs!>0),'held mutation actually settled');
  // A notification timeout is not confirmation; exercise the explicit retry
  // route rather than demanding an implicit resend of uncertain work.
  const retry=selector+' button[title="Retry saving"]';
  if(await f.evaluate('(()=>{var n=document.querySelector('+JSON.stringify(retry)+');return !!n&&!n.hidden&&!n.disabled;})()'))await click(f,retry);
  try{await until(async()=>{const r=await f.record();const v=r.draft.answers.find(a=>a.questionId==='q0')?.value;return v?.type==='text'&&v.text.length===base+20;},'all dirty text reaches native file after explicit retry');await saved(f,selector);}catch(error){retain('held-diagnostic.json',{...x.metadata(),canonical: {revision:(await f.record()).revision,firstLength:((await f.record()).draft.answers.find(a=>a.questionId==='q0')?.value as {text?:string})?.text?.length},local:await f.evaluate('({length:document.querySelector('+JSON.stringify(selector+' textarea')+').value.length,status:document.querySelector('+JSON.stringify(selector+' .qa-status')+').textContent})'),actions:f.actions.map(a=>({type:a.type,action:a.action,expectedRevision:a.expectedRevision,editId:a.editId})),states:f.posted.filter(m=>m.payload.type==='qa-state').map(m=>({revision:m.payload.projection.record.revision,save:m.payload.projection.saveState,editable:m.payload.projection.editable,issues:m.payload.projection.issues.map((i:any)=>i.code)})),mutations:f.mutationTimings});throw error;}
  await f.evaluate('qaTiming.inputs=[];qaTiming.acks=[];');x.fault();await click(f,selector+' [role=tabpanel]:nth-child(1) textarea');
  for(let i=1;i<=20;i++){if(i%5===0)await status(f);await typeKey(f,i);}
  await until(async()=>await f.evaluate('document.querySelector('+JSON.stringify(selector+' .qa-status')+').textContent.includes("Save not confirmed")'),'uncertain actual publication');const failed=await f.evaluate('qaTiming');assert.equal(failed.acks.length,0);assert.equal(await f.evaluate('document.querySelector('+JSON.stringify(selector+' textarea')+').value.length'),base+40);validateFrames(failed.inputs,20,100);assert.ok(x.io.some(s=>s.phase==='fault'&&s.kind==='fsync-directory'&&s.failed));
  await click(f,recovery+'button[title="Copy recovery text"]');await until(()=>{try{return readFileSync(x.copy,'utf8').includes('x'.repeat(base+40));}catch{return false;}},'actual recovery copy retains all dirty text');await x.finish();
  const queue=x.sql.filter(s=>s.phase==='held'||s.phase==='fault');assert.ok(queue.some(s=>s.tables.includes('qa_controls')));assert.ok(f.actions.filter(a=>a.type==='qa-recover'&&a.action==='check-status').length>=8);
  retain('delayed-fault.json',{...x.metadata(),result:'pass',heldMs,scenarioMs:epoch()-start,p95Ms:{heldInput:p95(held.inputs.map((s:any)=>s.ms)),faultInput:p95(failed.inputs.map((s:any)=>s.ms))},raw:{heldInputs:held.inputs,faultInputs:failed.inputs,queue,disk:x.io.filter(s=>s.phase==='held'||s.phase==='fault')},checks:{noPrematureAck:true,allReleasedEditsPersisted:true,uncertainWriteNeverAcknowledged:true,allDirtyTextCopied:true,realRecoveryStatusGestures:true},recoveryCopyHash:sha256(readFileSync(x.copy)),limits:['Intentional >2.4s hold and postpublication failure remain separate from healthy durable<=500ms budget.','No provider wait included and no unknown write is declared absent.']});
 }finally{releaseHold();await x.close();}
});
}

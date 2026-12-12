import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { QaRequestV1 } from '../../../../src/shared/chat-qa.js';
import type { QaAnswer, QaRequestV1 as Request } from '../../../../src/shared/chat-qa.js';
import { qaBrowserFixture, until, click } from './qa-widget-browser-fixture.js';
import { maximumQaRequest, qaSourceManifest, sha256 } from './qa-widget-evidence.js';
import { p95, observe, typeKey, saved as waitSaved, validateFrames } from './qa-widget-timing.js';

function maximumAlternativeRequest():Request{
 const r=structuredClone(maximumQaRequest()) as any;for(const q of r.questions)if(q.type==='multiple')q.feedback='alternative';
 let excess=Buffer.byteLength(JSON.stringify(r))-262144;for(const q of [...r.questions].reverse()){const cut=Math.min(q.prompt.length,excess);q.prompt=q.prompt.slice(0,q.prompt.length-cut);excess-=cut;}
 assert.equal(excess,0);assert.equal(Buffer.byteLength(QaRequestV1.canonical(r)),262144);return r;
}
function answersAtBytes(request:Request,bytes:number):QaAnswer[]{
 const answers:QaAnswer[]=request.questions.map(q=>({questionId:q.id,value:q.type==='text'?{type:'text',text:'x'.repeat(8000)}:{type:'alternative',text:'x'.repeat(8000)}}));
 const first=answers[0]!;assert.ok(first.value.type==='text');const remaining=bytes-Buffer.byteLength(JSON.stringify(answers));assert.ok(remaining>=0&&first.value.text.length+remaining<=16384);(first.value as {text:string}).text+='x'.repeat(remaining);assert.equal(Buffer.byteLength(JSON.stringify(answers)),bytes);return answers;
}

test('native durable Q&A input tab and acknowledgement meet reference performance budgets',async()=>{
 const selector='.insrc-qa[aria-label="Maximum-size structured questions"]';
 const request=maximumAlternativeRequest(),hash=sha256(QaRequestV1.canonical(request)),resolutionId='history-resolution-0';
 const blank={version:1,requestId:request.id,requestHash:hash,resolutionId,outcome:{kind:'submitted' as const,answers:[] as QaAnswer[],omittedQuestionIds:[]}};
 const responseAnswers=answersAtBytes(request,262144-Buffer.byteLength(JSON.stringify(blank))+2),response={...blank,outcome:{...blank.outcome,answers:responseAnswers}};assert.equal(Buffer.byteLength(JSON.stringify(response)),262144);
 const draftAnswers=answersAtBytes(request,262144-110),f=await qaBrowserFixture({request,native:{productionGuard:true,history:100,historicalOutcome:response.outcome,draftAnswers}});
 try{
  const headBefore=readFileSync(f.paths!.head),initial=JSON.parse(headBefore.toString());assert.equal(initial.qaState.records.length,101);assert.equal(initial.qaState.records.filter((r:any)=>r.phase==='resolved').length,100);assert.equal(statfsSync(f.dir).type,0xef53);assert.ok(f.gitGuardChecks>0);assert.equal(Buffer.byteLength(JSON.stringify(initial.qaState.records[0].terminal.response)),262144);
  await observe(f);await click(f,selector+' [role=tabpanel]:nth-child(1) textarea');
  for(let i=1;i<=10;i++){await typeKey(f,i);await waitSaved(f,selector);}
  await click(f,selector+' [role=tab]:nth-child(2)');await waitSaved(f,selector);await click(f,selector+' [role=tab]:nth-child(1)');await waitSaved(f,selector);await until(async()=>await f.evaluate('qaTiming.tabs.length')>=2,'warm native tab paints');
  await click(f,selector+' [role=tabpanel]:nth-child(1) textarea');await f.evaluate('qaTiming.inputs=[];qaTiming.tabs=[];qaTiming.acks=[];');const start=f.mutationTimings.length,guardStart=f.gitGuardChecks;
  for(let i=1;i<=100;i++){await typeKey(f,i);await waitSaved(f,selector);}
  for(let i=1;i<=40;i++){await click(f,selector+' [role=tab]:nth-child('+((i%32)+1)+')');await until(async()=>await f.evaluate('qaTiming.tabs.length')>=i,'native tab paint');await waitSaved(f,selector);}
  const raw=await f.evaluate('qaTiming'),mutations=f.mutationTimings.slice(start);assert.equal(raw.inputs.length,100);assert.equal(raw.tabs.length,40);assert.equal(mutations.length,140);
  const mutationToAck=mutations.map(m=>{const ack=raw.acks.find((a:any)=>a.editId===m.editId),action=f.actionTimings.find(a=>a.editId===m.editId);assert.ok(ack&&action,'each actual mutation links host arrival and browser receipt');assert.equal(m.failed,false);return {...m,hostReceivedEpoch:action.receivedEpoch,browserReceivedEpoch:ack.receivedEpoch,ms:ack.receivedEpoch-m.startEpoch,hostToAckMs:ack.receivedEpoch-action.receivedEpoch};});
  assert.equal(raw.acks.length,140);assert.ok(mutationToAck.every(m=>m.ms>=0&&m.hostToAckMs>=0));
  const final=await f.record(),headAfter=readFileSync(f.paths!.head);assert.equal(Buffer.byteLength(JSON.stringify(final.draft.answers)),262144);assert.ok(f.gitGuardChecks>guardStart);assert.equal(f.runs,0);assert.equal(f.decisions,0);assert.deepEqual(f.errors,[]);
  const nativeSources=['qa-history-key','qa-session-history','qa-session-state','qa-session-files','qa-session-store','qa-session-rows','qa-session-routing','qa-session-guards','session-row-backup','session-file-store','session-file-lock','session-store','project-local-store'].map(n=>'vscode-plugin/src/chat/'+n+'.ts');
  const sourceFiles=[...nativeSources,...['qa-session-performance.test','qa-widget-performance.test','qa-widget-timing','qa-native-temp','qa-widget-browser-fixture'].map(n=>'vscode-plugin/src/chat/__tests__/'+n+'.ts')];
  const sources={...qaSourceManifest(),...Object.fromEntries(sourceFiles.map(p=>[p,sha256(readFileSync(p))]))};
  const budgetPass=p95(raw.inputs.map((s:any)=>s.ms))<=100&&p95(raw.tabs.map((s:any)=>s.ms))<=150&&p95(mutationToAck.map(m=>m.ms))<=500&&p95(mutationToAck.map(m=>m.hostToAckMs))<=500;
  const body={result:budgetPass?'pass':'fail',browser:f.version,sources,filesystem:{path:f.dir,type:statfsSync(f.dir).type,name:spawnSync('findmnt',['-n','-o','FSTYPE','-T',f.dir],{encoding:'utf8'}).stdout.trim()},questions:32,optionsPerChoice:32,historicGroups:100,components:{requestBytes:262144,maximumHistoricResponseBytes:262144,initialDraftBytes:262034,finalDraftBytes:262144},headBytes:{before:headBefore.length,after:headAfter.length},headSha256:{before:sha256(headBefore),after:sha256(headAfter)},gitGuard:{implementation:'resolveProjectSessionsRoot with30second root-verdict cache, isLocalRootContractHeld and areSessionFilesIgnored on the actual session paths',checksBeforeMeasurement:guardStart,checksDuringMeasurement:f.gitGuardChecks-guardStart},warmup:{edits:10,tabs:2},definition:'Trusted CDP input/click to second real rAF; actual file-port mutation start and complete host action arrival to matching browser-received ack, epoch-aligned same machine. Native full-head rewrite, validation/cache behavior, real Git guards, fsync and directory sync are included. No samples excluded.',percentile:'nearest rank sorted[ceil(0.95*n)-1]',budgetsMs:{inputPaint:100,tabPaint:150,durableAck:500},p95Ms:{inputPaint:p95(raw.inputs.map((s:any)=>s.ms)),tabPaint:p95(raw.tabs.map((s:any)=>s.ms)),mutationToAck:p95(mutationToAck.map(m=>m.ms)),hostToAck:p95(mutationToAck.map(m=>m.hostToAckMs))},raw:{...raw,mutationToAck},limits:['Healthy uncontended local ext4 reference machine only; no universal hardware or installed VSCode GUI guarantee.','Delayed/fault behavior is separately qualified by native-browser-retries.json; no delayed samples mixed into healthy budgets.','No physical power-loss or provider delivery qualification.']};
  const out=process.env['INSRC_QA_S003_EVIDENCE_DIR']??'docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence';mkdirSync(out,{recursive:true});
  const os=await import('node:os');const reference={os:os.platform(),release:os.release(),arch:os.arch(),cpu:os.cpus()[0]?.model,logicalCpus:os.cpus().length,ramBytes:os.totalmem(),vscode:spawnSync('code',['--version'],{encoding:'utf8',timeout:5000}).stdout?.trim()||'unavailable'};
  writeFileSync(join(out,'native-performance.json'),JSON.stringify({at:new Date().toISOString(),node:process.version,reference,...body},null,2)+'\n');validateFrames(raw.inputs,100,100);validateFrames(raw.tabs,40,150);assert.ok(budgetPass,'All native healthy p95 budgets: '+JSON.stringify(body.p95Ms));
 }finally{await f.close();}
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { captureQaNativeChild, qaNativeChildReceipt } from '../qa-native-child.js';
import { qaMetadataJson } from '../qa-origin-binding.js';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { release } from 'node:os';
import { qaNativeParent } from './qa-native-temp.js';
import { mkdirSync, writeFileSync, readFileSync, existsSync, statfsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { qaProducerFixture } from './qa-producer-fixture.js';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { qaBrowserFixture, until, click, key, basicRequest } from './qa-widget-browser-fixture.js';
import { createFileChatSessionStore, nodeSessionFilesFs } from '../session-file-store.js';
import type { SessionFilesFs } from '../session-file-store.js';
import { createMergedChatSessionStore } from '../session-store.js';
import { createSessionQueueWorker } from '../chat-queue-worker.js';
import { createAttachmentStore } from '../attachment-store.js';
import { nativeQaTransferIo } from '../qa-transfer-destination.js';
import type { QaRequestV1, QaStore } from '../../../../src/shared/chat-qa.js';
const titles = ['real disk and queue browser recovery restores every actionable failure state','native browser recovery delays retain focus drafts exact counts and current generations'];
if(process.env['INSRC_QA_CUTOVER_NAMESPACE']!=='1') {
 for(const title of titles)test(title,()=>{const env={...process.env,INSRC_QA_CUTOVER_NAMESPACE:'1'};delete env['NODE_TEST_CONTEXT'];const r=spawnSync('unshare',['-Urpf','--mount-proc','--kill-child=SIGKILL',process.execPath,'--import','tsx','--test','--test-reporter=tap','--test-name-pattern='+title,fileURLToPath(import.meta.url)],{env,encoding:'utf8',timeout:480000,maxBuffer:4*1024*1024});assert.equal(r.status,0,r.stdout+r.stderr);assert.match(r.stdout,/# fail 0/);});
}else{
const root=process.env['INSRC_QA_T19_EVIDENCE_DIR']??'docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T19';
const textRequest:QaRequestV1={version:1,id:'NativeRecovery',title:'Native recovery questions',questions:[{id:'a',title:'First',prompt:'Keep text',required:true,type:'text'},{id:'b',title:'Second',prompt:'Optional',required:false,type:'text'}]};
let browserVersion='';
const platform=()=>({node:process.version,os:process.platform,kernel:release(),filesystemType:statfsSync(qaNativeParent).type,browser:browserVersion});
const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const sha=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex');
async function fixture(request=textRequest,wrap?: (p:QaStore)=>QaStore,phase?:'preparing'|'blocked'){
 let publications=0,failBefore=false,failAfter=false,renamed=false;
 const files:SessionFilesFs={...nodeSessionFilesFs,writeExclusive(p,b){if(failBefore&&p.includes('.head.json.')){failBefore=false;throw Error('Native prepublication write fault');}nodeSessionFilesFs.writeExclusive!(p,b);},rename(a,b){nodeSessionFilesFs.rename(a,b);if(b.endsWith('.head.json')){publications++;renamed=true;}},syncDirectory(p){nodeSessionFilesFs.syncDirectory!(p);if(failAfter&&renamed){failAfter=false;throw Error('Native postpublication directory fault');}}};
 const n=await qaOutcomeFixture({resolve:false,request,files,...(phase?{activate:false}:{})});
 if(phase==='blocked'){const head=JSON.parse(readFileSync(n.paths.head,'utf8'));head.qaState.records[0].phase='blocked';writeFileSync(n.paths.head,JSON.stringify(head));}
 const fallback=createFileChatSessionStore({root:n.fallbackRoot,lockRoot:join(n.home,'chat-file-locks'),repoKey:n.identity.repoKey});
 const queued=n.a.enqueue({key:'chat::retained',sessionId:'chat',turnId:'retained',windowKey:'A',origin:'review-pane',text:'Existing queued correction',attachments:[]});assert.ok(queued.ok);
 const copy=join(n.dir,'copy.txt'),exported=join(n.dir,'export.txt');let copies=0,exports=0;
 let f:Awaited<ReturnType<typeof qaBrowserFixture>>;
 try{f=await qaBrowserFixture({native:{},persistState:true,...(phase?{enabled:false}:{}),...(wrap?{store:wrap}:{}),external:{dir:n.dir,repoKey:n.identity.repoKey,cwd:n.workspaceRoot,sessionStore:createMergedChatSessionStore(n.sessions,fallback),chat:n.sessions.get('chat')!,record:n.record,port:n.bind,paths:n.paths,
 recoveryText:{async copy(text){copies++;writeFileSync(copy,text);},async export(text){exports++;writeFileSync(exported,text);return true;}},
 queue:runner=>{const {runQa:_dispatch,...ordinary}=runner;return createSessionQueueWorker({store:n.a,claim:n.claim,runner:ordinary,now:()=>Date.now(),timers:{setTimeout:()=>0,clearTimeout(){}},qaAdmission:{intent:()=>undefined,capability:n.sessions.qa!}});},close(){n.close();}}});}catch(e){throw e;}
 browserVersion=f.version;
 assert.equal(JSON.parse(readFileSync(n.paths.head,'utf8')).qaState.version,2);
 assert.equal(String(n.raw.prepare("SELECT value FROM meta WHERE key='schema_version'").get()!['value']),'4');
 return {n,f,copy,exported,queued:queued.message,get copies(){return copies;},get exports(){return exports;},get publications(){return publications;},failBefore(){failBefore=true;},failAfter(){renamed=false;failAfter=true;}};
}
type F=Awaited<ReturnType<typeof fixture>>;
const rec='.insrc-qa-anchor > .insrc-qa-recovery ';
async function restored(x:F){const old=x.f.generation;await x.f.reload();await until(()=>x.f.generation>old,'actual reload generation');await x.f.settle();}
async function composerAndCopy(x:F,label:string,expectedRuns=0){
 await click(x.f,'#insrc-input');await x.f.rpc('Input.insertText',{text:'Unsent '+label});
 assert.equal(await x.f.evaluate('document.getElementById("insrc-input").disabled'),false);
 const old=x.copies;await click(x.f,'.insrc-qa-recovery button[title="Copy recovery text"]');await until(()=>x.copies>old,'actual host copy for '+label);
 const text=readFileSync(x.copy,'utf8');assert.match(text,new RegExp('Unsent '+label));assert.match(text,/Existing queued correction/);
 assert.equal(x.f.runs,expectedRuns);assert.equal(x.f.decisions,0);
 return {label,copyHash:sha(text),composerUsable:true,nativeQueueRows:x.n.a.list().length,headHash:sha(readFileSync(x.n.paths.head))};
}
async function terminal(x:F,kind:'submitted'|'rejected'|'cancelled'){
 const label={submitted:'Submit group',rejected:'Reject group',cancelled:'Cancel group'}[kind];
 await click(x.f,'.insrc-qa button[title="'+label+'"]');await until(async()=>!!(await x.f.record()).terminal,'native '+kind);await x.f.settle();
 const record=await x.f.record();assert.equal(record.terminal!.response.outcome.kind,kind);return record;
}
async function closedBlocked(x:F,reason:'failed'|'unsupported'|'delivery-unknown'){
 const record=await x.f.record(),resolutionId=record.terminal!.resolutionId;
 assert.equal(x.n.a.qaOutcomes!.reconcile(await x.n.observe(),null).kind,'applied');
 const reserved=x.n.a.qaDispatch!.claim(await x.n.observe(),x.n.claim);assert.ok(reserved);const token=reserved.token;
 const scope=x.n.a.qaControls!.openExecution({sessionId:'chat',continuationKey:token.key,epoch:token.epoch});assert.ok(scope);scope.seal();const proof=scope.status().proof;assert.ok(proof);assert.equal(x.n.a.qaDispatch!.closure(token,proof),true);
 let result=await x.n.bind.commitHost({kind:'delivery-transition',identity:x.n.identity,expectedRevision:record.revision,resolutionId,next:{state:'launch-intent',resolutionId,attemptId:token.attemptId},ownershipToken:'owner'});assert.ok(result.ok);
 assert.equal(x.n.a.qaOutcomes!.reconcile(await x.n.observe(),token.attemptId).kind,'applied');assert.equal(x.n.a.qaDispatch!.launch(token,await x.n.observe()),true);
 result=await x.n.bind.commitHost({kind:'delivery-transition',identity:x.n.identity,expectedRevision:result.record.revision,resolutionId,next:{state:'blocked',resolutionId,reason,message:'Native qualification '+reason},ownershipToken:'owner'});assert.ok(result.ok);
 assert.equal(x.n.a.qaOutcomes!.reconcile(await x.n.observe(),token.attemptId).kind,'applied');
 await x.f.send({type:'open-chat',chatId:'chat'});await until(async()=>await x.f.evaluate('!!document.querySelector('+JSON.stringify(rec+'button[title="Skip delivery"]')+')'),'closed delivery recovery');return token;
}
async function nativeAttempt(x:F,complete:boolean){
 const before=await x.f.record(),resolutionId=before.terminal!.resolutionId;assert.equal(x.n.a.qaOutcomes!.reconcile(await x.n.observe(),null).kind,'applied');const r=x.n.a.qaDispatch!.claim(await x.n.observe(),x.n.claim);assert.ok(r);const token=r.token;
 const scope=x.n.a.qaControls!.openExecution({sessionId:'chat',continuationKey:token.key,epoch:token.epoch});assert.ok(scope);
 let current=await x.n.bind.commitHost({kind:'delivery-transition',identity:x.n.identity,expectedRevision:before.revision,resolutionId,next:{state:'launch-intent',resolutionId,attemptId:token.attemptId},ownershipToken:'owner'});assert.ok(current.ok);assert.equal(x.n.a.qaOutcomes!.reconcile(await x.n.observe(),token.attemptId).kind,'applied');assert.equal(x.n.a.qaDispatch!.launch(token,await x.n.observe()),true);
 await x.f.send({type:'open-chat',chatId:'chat'});await restored(x);assert.equal((await x.f.record()).delivery?.state,'launch-intent');await composerAndCopy(x,'launch-intent');
 const ticket=scope.reserveLaunch();assert.ok(ticket);assert.equal(scope.shouldSpawn(ticket),true);
 const child=spawn(process.execPath,['-e',"process.stdout.write('ready\\n');let text='';process.stdin.on('data',v=>text+=v);process.stdin.on('end',()=>{process.stdout.write(JSON.stringify({kind:'done',ok:true,sessionId:'actual-native',input:text})+'\\n');process.exit(0)});setInterval(()=>{},1000)"],{detached:true,stdio:['pipe','pipe','pipe']});const closed=once(child,'close');await once(child.stdout!,'data');
 const capability=captureQaNativeChild(child,true,{sessionId:'chat',turnId:token.turnId,generation:1,offset:0});assert.ok(capability);const receipt=qaNativeChildReceipt(capability)!;assert.equal(scope.attach(ticket,capability),true);assert.equal(x.n.a.qaDispatch!.attach(token,capability),true);
 current=await x.n.bind.commitHost({kind:'delivery-transition',identity:x.n.identity,expectedRevision:current.record.revision,resolutionId,next:{state:'running',resolutionId,attemptId:token.attemptId,continuationTurnId:token.turnId,pid:receipt.pid,startedAt:receipt.startedAt},ownershipToken:'owner'});assert.ok(current.ok);assert.equal(x.n.a.qaOutcomes!.reconcile(await x.n.observe(),token.attemptId).kind,'applied');
 try{
  if(complete){const wire=once(child.stdout!,'data');child.stdin!.end(qaMetadataJson(r.item.response));const [data]=await wire;const event=JSON.parse(String(data));assert.equal(event.input,qaMetadataJson(r.item.response));assert.equal(x.n.a.qaDispatch!.terminal(token,{kind:'done',ok:true,sessionId:event.sessionId,turnId:token.turnId},capability),true);await closed;scope.seal();const proof=scope.status().proof;assert.ok(proof);assert.equal(x.n.a.qaDispatch!.closure(token,proof),true);
   const done=await x.n.bind.commitHost({kind:'delivery-transition',identity:x.n.identity,expectedRevision:current.record.revision,resolutionId,next:{state:'completed',resolutionId,continuationTurnId:token.turnId},ownershipToken:'owner'});assert.ok(done.ok);assert.equal(x.n.a.qaOutcomes!.reconcile(await x.n.observe(),token.attemptId).kind,'applied');assert.equal(x.n.a.qaDispatch!.retire(token,await x.n.observe()),true);
   await x.f.send({type:'open-chat',chatId:'chat'});await restored(x);assert.match(await x.f.evaluate('document.querySelector(".insrc-qa .qa-status").textContent'),/delivery completed/);
  }else{
   await x.f.send({type:'open-chat',chatId:'chat'});await restored(x);assert.match(await x.f.evaluate('document.querySelector('+JSON.stringify(rec)+').textContent'),/still running/);await click(x.f,rec+'button[title="Stop and recover"]');await click(x.f,rec+'button[title="Confirm Stop and recover"]');await closed;
   await until(()=>x.n.a.qaControls!.read('chat')?.phase==='settled','actual owned Stop closes child');assert.equal((await x.f.record()).delivery?.state,'running','Stop itself never claims delivery or resend');assert.equal(x.n.a.snapshot(1000).internalLeases?.length,1);await composerAndCopy(x,'live-stop');
  }
  return {launchIntentObserved:true,nativeChildClosed:true,nativeReceipt:receipt,launches:1,exits:1,processState:scope.status().state,scopeHash:sha(JSON.stringify(scope.snapshot())),delivery:(await x.f.record()).delivery!.state,inputHash:complete?sha(qaMetadataJson(r.item.response)):undefined,terminalHash:sha(JSON.stringify(before.terminal))};
 }finally{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await closed;}
}
async function producerEscape(live:boolean){
 const n=await qaProducerFixture();let f:Awaited<ReturnType<typeof qaBrowserFixture>>|undefined;
 try{
  n.coordinator.hooks.event({...n.candidate,canonical:'{}'});
  if(!live){n.coordinator.hooks.event(n.terminal);await n.exit();}
  assert.equal(await n.coordinator.settle(live?{kind:'failed',error:'Owned invalid producer without terminal'}:{kind:'done'}),live?'waiting':'attention');
  const sessions=createFileChatSessionStore({root:n.localRoot,lockRoot:join(n.home,'locks'),repoKey:n.scope.repoKey});
  const port=await sessions.qa!.bind!({identity:n.pending.identity,currentViewGeneration:()=>-1,owns:()=>false,verifiesProducer:()=>false});
  const copy=join(n.dir,'producer-copy.txt'),headHash=sha(readFileSync(n.paths.head));
  f=await qaBrowserFixture({enabled:false,native:{},persistState:true,external:{dir:n.dir,repoKey:n.scope.repoKey,cwd:n.workspaceRoot,sessionStore:sessions,chat:sessions.get('chat')!,
   // Candidate metadata identifies this fixture only. It is never admitted or
   // mounted as a canonical question; the DOM/store assertions below prove it.
   record:n.pending,port,paths:n.paths,recoveryText:{async copy(text){writeFileSync(copy,text);},async export(text){writeFileSync(copy,text);return true;}},queue:runner=>{const {runQa:_dispatch,...ordinary}=runner;return createSessionQueueWorker({store:n.a,claim:n.owner,runner:ordinary,now:()=>Date.now(),timers:{setTimeout:()=>0,clearTimeout(){}},qaAdmission:{intent:()=>undefined,capability:sessions.qa!}});},close:()=>n.close()}});
  await until(async()=>await f!.evaluate('!!document.querySelector(".insrc-qa-source button[title="+JSON.stringify("Copy recovery text")+"]")'),'actual producer recovery UI');
  assert.equal(await f.evaluate('document.querySelectorAll(".insrc-qa").length'),0);assert.equal((await sessions.qa!.inspect!(n.scope)).records.length,0);
  await f.reload();await click(f,'#insrc-input');await f.rpc('Input.insertText',{text:'Unsent producer '+(live?'live':'invalid')});await click(f,'.insrc-qa-source button[title="Copy recovery text"]');await until(()=>existsSync(copy),'native producer clipboard');assert.match(readFileSync(copy,'utf8'),/Unsent producer/);
  const lease=n.a.lease('chat');assert.ok(lease);
  if(live){await click(f,'.insrc-qa-source button[title="Stop and recover"]');await click(f,'.insrc-qa-source button[title="Confirm Stop and recover"]');await until(()=>f!.actions.some(a=>a.type==='qa-source-recover'&&a.action==='stop-and-recover'),'actual source Stop accepted');await n.a.qaSourceRecovery!.pump(n.owner,sessions.qa!);await until(()=>n.a.qaSourceRecovery!.observe('chat',n.token.epoch).kind==='settled','actual producer scope closes after Stop');await click(f,'.insrc-qa-source button[title="Check recovery status"]');await until(async()=>await f!.evaluate('document.querySelector(".insrc-qa-source").textContent.includes("Owned work is closed")'),'source Stop status after actual closure');assert.equal(f.actions.filter(a=>a.type==='qa-source-recover'&&a.action==='stop-and-recover').length,1);}
  await click(f,'.insrc-qa-source button[title="Recover in a new chat"]');await until(async()=>await f!.evaluate('!document.querySelector('+JSON.stringify('.insrc-qa-source button[title="Open independent chat without moving messages"]')+').hidden'),'producer independent route');await click(f,'.insrc-qa-source button[title="Open independent chat without moving messages"]');await click(f,'.insrc-qa-source button[title="Confirm fresh-chat"]');await until(()=>f!.posted.some(m=>m.payload.type==='session-restored'&&m.payload.sessionId!=='chat'),'actual independent view');
  assert.equal(n.a.lease('chat')!.epoch,lease.epoch);assert.equal(sha(readFileSync(n.paths.head)),headHash);assert.equal(f.runs,0);assert.equal(f.decisions,0);assert.equal(n.a.list().length,2);return{invalidProducer:true,live,actualSourceStop:live,quarantinedLease:lease.epoch,noCanonicalQuestion:true,independentEscape:true,copyHash:sha(readFileSync(copy)),headHash};
 }finally{if(f)await f.close();else await n.close();}
}
async function themes(x:F,prefix="recovery"){
 const result:any[]=[];mkdirSync(root,{recursive:true});
 for(const [name,width,bg,fg]of[['dark',360,'#1e1e1e','#d4d4d4'],['light',1100,'#ffffff','#333333'],['high-contrast',1100,'#000000','#ffffff']]as const){
  await x.f.rpc('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
  await x.f.evaluate('(()=>{var c='+JSON.stringify({bg,fg})+';for(var e of Object.entries({"font-family":"system-ui","font-size":"13px","editor-font-family":"monospace","editor-background":c.bg,"editor-foreground":c.fg,foreground:c.fg,"input-background":c.bg,"input-foreground":c.fg,"descriptionForeground":c.fg,"panel-border":c.fg,"icon-foreground":c.fg,focusBorder:"#007acc"}))document.documentElement.style.setProperty("--vscode-"+e[0],e[1]);})()');
  assert.equal(await x.f.evaluate('Array.from(document.querySelectorAll(".insrc-qa-recovery button")).every(n=>n.title&&n.getAttribute("aria-label")&&!n.textContent.trim())'),true);
  assert.equal(await x.f.evaluate('Array.from(document.querySelectorAll(".insrc-qa-recovery button svg")).every(n=>n.getAttribute("stroke")==="currentColor"||n.querySelector("[stroke=currentColor]")!==null)'),true);
  const shot=await x.f.rpc('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});const path=join(root,prefix+'-'+name+'-'+width+'.png');writeFileSync(path,Buffer.from(shot.data,'base64'));result.push({name,width,path});
 }
 return result;
}
test(titles[0]!,async()=>{
 const cases:any[]=[];
 for(const kind of ['submitted','rejected','cancelled']as const){
  const x=await fixture(basicRequest);try{
   await click(x.f,'.insrc-qa input[type=radio]');await until(async()=>!!(await x.f.record()).draft.answers.length,'native radio');await click(x.f,'.insrc-qa [role=tab]:nth-child(2)');await key(x.f,'Tab','Tab',9);await key(x.f,' ','Space',32);await until(async()=>(await x.f.record()).draft.answers.length===2,'native checkbox');
   const draft=(await x.f.record()).draft;await restored(x);assert.deepEqual((await x.f.record()).draft,draft);assert.equal(await x.f.evaluate('document.querySelector(".insrc-qa [role=tab][aria-selected=true]").textContent'),'Choose options');
   const record=await terminal(x,kind),immutable=sha(JSON.stringify(record.terminal));await restored(x);assert.equal(sha(JSON.stringify((await x.f.record()).terminal)),immutable);
   const target={...x.f.identity,viewGeneration:x.f.generation};await x.f.send({type:'qa-recover',target:{...target,viewGeneration:target.viewGeneration-1},expectedRevision:record.revision,recoveryId:'stale',action:'skip-delivery',resolutionId:record.terminal!.resolutionId});assert.equal(sha(JSON.stringify((await x.f.record()).terminal)),immutable);
   assert.equal(await x.f.evaluate('Array.from(document.querySelectorAll(".insrc-qa button")).filter(n=>!n.disabled&&n.getClientRects().length).length'),0);
   cases.push({...await composerAndCopy(x,'terminal-'+kind),kind,terminalHash:immutable,savedTab:true,readonly:true});
  }finally{await x.f.close();}
 }
 for(const reason of ['failed','unsupported','delivery-unknown']as const){const x=await fixture();try{
  await terminal(x,'cancelled');await closedBlocked(x,reason);const before=(await x.f.record()).terminal;
  await restored(x);cases.push({...await composerAndCopy(x,'blocked-'+reason),reason});
  const statusBytes=readFileSync(x.n.paths.head);await click(x.f,rec+'button[title="Check recovery status"]');await x.f.settle();assert.deepEqual(readFileSync(x.n.paths.head),statusBytes);
  if(reason==='delivery-unknown')cases.push({themes:await themes(x)});
  await click(x.f,rec+'button[title="Skip delivery"]');await key(x.f,'Escape','Escape',27);assert.equal((await x.f.record()).delivery?.state,'blocked');
  await click(x.f,rec+'button[title="Skip delivery"]');await click(x.f,rec+'button[title="Confirm Skip delivery"]');await until(async()=>(await x.f.record()).delivery?.state==='skipped','native explicit skip');assert.deepEqual((await x.f.record()).terminal,before);assert.equal(x.f.runs,0);
 }finally{await x.f.close();}}
 for(const phase of ['claimed','checking','saving','stopping','unknown','failed']as const){const x=await fixture();try{
  const record=await terminal(x,'cancelled');const attempt=await closedBlocked(x,'failed'),latest=await x.f.record();
  const action={type:'qa-recover' as const,target:{...x.f.identity,viewGeneration:x.f.generation},expectedRevision:latest.revision,resolutionId:record.terminal!.resolutionId,expectedAttemptId:attempt.attemptId,recoveryId:'persisted-'+phase,action:'skip-delivery' as const};
  const held=x.n.a.qaControls!.claim(action,{target:action.target,record:latest,blockedAttemptId:attempt.attemptId},await x.n.observe(),x.n.claim);assert.equal(held.kind,'owned');if(held.kind!=='owned')throw Error('Native claim');if(phase!=='claimed'){assert.equal(x.n.a.qaControls!.begin(held.token,phase==='unknown'||phase==='failed'?'checking':phase),true);if(phase==='unknown'||phase==='failed')assert.equal(x.n.a.qaControls!.phase(held.token,phase),true);}
  await restored(x);cases.push({...await composerAndCopy(x,'control-'+phase),phase,epoch:held.token.epoch});assert.equal(x.n.a.qaControls!.read('chat')!.token.epoch,held.token.epoch);assert.equal(x.f.runs,0);
 }finally{await x.f.close();}}
 const unavailableInitializer=await fixture();try{
  await terminal(unavailableInitializer,'cancelled');await closedBlocked(unavailableInitializer,'failed');const immutable=sha(JSON.stringify((await unavailableInitializer.f.record()).terminal));await restored(unavailableInitializer);
  await click(unavailableInitializer.f,rec+'button[title="Restart agent session"]');await click(unavailableInitializer.f,rec+'button[title="Confirm Restart agent session"]');await until(()=>unavailableInitializer.n.a.qaControls!.read('chat')?.phase==='unknown','missing native initialization receipt stays unconfirmed');
  assert.equal(unavailableInitializer.f.runs,1,'one fixture adapter invocation, no authenticated CLI');assert.equal(unavailableInitializer.n.a.snapshot(1000).internalLeases?.length,1,'missing native receipt cannot refund execution occupancy');assert.equal(sha(JSON.stringify((await unavailableInitializer.f.record()).terminal)),immutable);await until(async()=>await unavailableInitializer.f.evaluate('document.querySelector('+JSON.stringify(rec)+').textContent.includes("Recovery is unconfirmed")'),'current initialization uncertainty is rendered');await unavailableInitializer.f.settle();cases.push({...await composerAndCopy(unavailableInitializer,'initializer-unavailable',1),initializerUnavailable:true,fixtureAdapterCalls:1,actualCliLaunches:0,terminalHash:immutable});
 }finally{await unavailableInitializer.f.close();}
 for(const phase of ['preparing','blocked']as const){const x=await fixture(textRequest,undefined,phase);try{
  await until(async()=>await x.f.evaluate('!!document.querySelector(".insrc-qa-recovery")'),'stalled canonical recovery');await restored(x);
  if(phase==='preparing'){const proof=x.n.raw.prepare('SELECT producer_proof_json FROM qa_gates WHERE session_id=?').get('chat')!['producer_proof_json'];x.n.raw.prepare('UPDATE qa_gates SET producer_proof_json=NULL WHERE session_id=?').run('chat');await restored(x);assert.equal(await x.f.evaluate('document.querySelector('+JSON.stringify(rec+'button[title="Cancel request"]')+').hidden'),true,'unverified stalled process cannot advertise cancellation');await composerAndCopy(x,'preparing-unknown');x.n.raw.prepare('UPDATE qa_gates SET producer_proof_json=? WHERE session_id=?').run(proof,'chat');await restored(x);}
  await until(async()=>await x.f.evaluate('Array.from(document.querySelectorAll('+JSON.stringify(rec+'button[title="Cancel request"]')+')).some(n=>!n.hidden&&!n.disabled)'),'stalled canonical request advertises supported cancellation');
  await click(x.f,rec+'button[title="Cancel request"]');await click(x.f,rec+'button[title="Confirm Cancel request"]');await until(async()=>!!(await x.f.record()).terminal,'stalled native cancellation');assert.equal((await x.f.record()).terminal!.response.outcome.kind,'cancelled');await until(async()=>await x.f.evaluate('document.querySelector(".insrc-qa .qa-status")?.textContent.includes("Outcome recorded")'),'stalled terminal projection acknowledged');await x.f.settle();cases.push({...await composerAndCopy(x,'canonical-'+phase),phase});
 }finally{await x.f.close();}}
 for(const complete of [false,true]){const x=await fixture();try{await terminal(x,'cancelled');cases.push({nativeLifetime:await nativeAttempt(x,complete),completed:complete});}finally{await x.f.close();}}
 const unavailable=await fixture();try{
  const before=readFileSync(unavailable.n.paths.head);unavailable.n.a.close();await unavailable.f.send({type:'ready'});await unavailable.f.settle();
  await click(unavailable.f,'.insrc-qa-recovery button[title="Recover in a new chat"]');await until(async()=>await unavailable.f.evaluate('document.querySelector(".insrc-qa-source").textContent.includes("Recovery storage is unavailable")'),'closed actual queue has explicit escape');
  await click(unavailable.f,'#insrc-input');await unavailable.f.rpc('Input.insertText',{text:'Unsent while queue unavailable'});await click(unavailable.f,'.insrc-qa-source button[title="Copy recovery text"]');await until(()=>existsSync(unavailable.copy),'closed queue still supports host clipboard');assert.match(readFileSync(unavailable.copy,'utf8'),/Unsent while queue unavailable/);
  await click(unavailable.f,'.insrc-qa-source button[title="Open independent chat without moving messages"]');await click(unavailable.f,'.insrc-qa-source button[title="Confirm fresh-chat"]');await until(()=>unavailable.f.posted.some(m=>m.payload.type==='session-restored'&&m.payload.sessionId!=='chat'),'closed queue independent chat actually opens');assert.deepEqual(readFileSync(unavailable.n.paths.head),before);assert.equal(unavailable.f.runs,0);assert.equal(unavailable.f.decisions,0);cases.push({queueUnavailable:true,copy:true,independentEscape:true,headHash:sha(before)});
 }finally{await unavailable.f.close();}
 for(const live of [false,true])cases.push(await producerEscape(live));
 for(const mode of ['full','busy']as const){const x=await fixture();let locked=false;try{
  if(mode==='full')for(let i=1;i<500;i++)assert.ok(x.n.a.enqueue({key:'chat::full-'+i,sessionId:'chat',turnId:'full-'+i,windowKey:'A',origin:'typed',text:'Queued '+i,attachments:[]}).ok);
  await x.f.send({type:'ready'});const count=x.n.a.list().length;if(mode==='busy'){x.n.raw.exec('BEGIN IMMEDIATE');locked=true;}
  await click(x.f,'#insrc-input');await x.f.rpc('Input.insertText',{text:'Unqueued '+mode});await key(x.f,'Enter','Enter',13);await until(()=>x.f.posted.some(m=>m.payload.type==='turn-event'&&m.payload.event?.kind==='assistant-delta'&&m.payload.event.text.includes(mode==='full'?'is full':'busy')),'actual queue refusal '+mode);
  await key(x.f,'ArrowUp','ArrowUp',38);assert.equal(await x.f.evaluate('document.getElementById("insrc-input").value'),'Unqueued '+mode,'normal prompt history retains a refused send');assert.equal(x.n.a.list().length,count);assert.equal(x.f.runs,0);cases.push({...await composerAndCopy(x,'queue-'+mode),mode,refusedTextRetained:true});
 }finally{if(locked)x.n.raw.exec('ROLLBACK');await x.f.close();}}
 for(const damage of ['future','malformed','orphan','prefix']as const){const x=await fixture();try{
  const raw=JSON.parse(readFileSync(x.n.paths.head,'utf8'));
  if(damage==='future'){raw.qaState.minimumQaReader=99;writeFileSync(x.n.paths.head,JSON.stringify(raw));}
  if(damage==='malformed')writeFileSync(x.n.paths.head,'{malformed-native-head');
  if(damage==='orphan')writeFileSync(x.n.paths.rows,readFileSync(x.n.paths.rows,'utf8')+'{"role":"assistant","text":"orphan"}\n');
  if(damage==='prefix'){const rows=readFileSync(x.n.paths.rows,'utf8').split('\n');rows[0]='{"role":"user","text":"damaged committed prefix"}';writeFileSync(x.n.paths.rows,rows.join('\n'));}
  const bytes=readFileSync(x.n.paths.head);await restored(x);cases.push({...await composerAndCopy(x,'storage-'+damage),damage});assert.deepEqual(readFileSync(x.n.paths.head),bytes);assert.equal(x.f.runs,0);
 }finally{await x.f.close();}}
 for(const fault of ['before','after']as const){const x=await fixture();try{
  fault==='before'?x.failBefore():x.failAfter();await click(x.f,'.insrc-qa textarea');await x.f.rpc('Input.insertText',{text:'Retained native fault '+fault});
  await until(async()=>await x.f.evaluate('document.querySelector(".insrc-qa .qa-status").textContent.includes("not confirmed")||document.querySelector(".insrc-qa .qa-status").textContent.includes("failed")'),'native publication error');cases.push({...await composerAndCopy(x,'write-'+fault),fault});assert.match(readFileSync(x.copy,'utf8'),/Retained native fault/);await restored(x);assert.equal(x.f.runs,0);
 }finally{await x.f.close();}}
 mkdirSync(root,{recursive:true});writeFileSync(join(root,'browser-failure-states.json'),JSON.stringify({platform:platform(),cases,scope:'Actual Chrome nonce shell, native v2 files and queue4; native process/provider delivery is separately qualified.'},null,2)+'\n');
});

test(titles[1]!,async()=>{
 let releaseDraft!:()=>void,releaseTerminal!:()=>void,drafts=0,terminals=0,draftSaved=false,terminalSaved=false;
 const draftWait=new Promise<void>(r=>{releaseDraft=r;}),terminalWait=new Promise<void>(r=>{releaseTerminal=r;});
 const x=await fixture(textRequest,p=>({read:i=>p.read(i),async mutate(c){if(c.kind==='patch-draft')drafts++;else terminals++;const result=await p.mutate(c);if(c.kind==='patch-draft'){draftSaved=true;await draftWait;}else{terminalSaved=true;await terminalWait;}return result;}}));
 const evidence:any[]=[];
 try{
  const writes=x.publications,generation=x.f.generation;await click(x.f,'.insrc-qa textarea');await x.f.evaluate('window.qaIme=[];document.activeElement.addEventListener("compositionstart",()=>qaIme.push("start"));document.activeElement.addEventListener("compositionend",()=>qaIme.push("end"));');
  await x.f.rpc('Input.imeSetComposition',{text:'に',selectionStart:1,selectionEnd:1});await x.f.rpc('Input.insertText',{text:'日本語'});await until(()=>draftSaved,'actual native draft published before delayed acknowledgement');
  await x.f.rpc('Input.insertText',{text:' retained overlay'});await click(x.f,'.insrc-qa button[title="Reject group"]');await click(x.f,'.insrc-qa [role=tab]:nth-child(2)');
  await pause(2400);assert.equal(drafts,1);assert.equal(terminals,0);assert.equal(x.publications-writes,1);assert.equal(x.f.generation,generation,'acknowledgement uncertainty must not reset the current pane');assert.deepEqual(await x.f.evaluate('({role:document.activeElement.getAttribute("role"),label:document.activeElement.getAttribute("role")=="tab"?document.activeElement.textContent:document.activeElement.tagName,selected:document.querySelector(".insrc-qa [aria-selected=true]")?.textContent})'),{role:'tab',label:'Second',selected:'Second'},JSON.stringify({actions:x.f.actions.map(a=>({type:a.type,questionId:a.questionId,expectedRevision:a.expectedRevision})),states:x.f.posted.filter(m=>m.payload.type==='qa-state').map(m=>({revision:m.payload.projection.record.revision,phase:m.payload.projection.record.phase,save:m.payload.projection.saveState,editable:m.payload.projection.editable,issues:m.payload.projection.issues}))}));assert.match(await x.f.evaluate('document.querySelector(".insrc-qa textarea").value'),/retained overlay/);assert.deepEqual(await x.f.evaluate('qaIme'),['start','end']);
  releaseDraft();await until(()=>terminalSaved,'actual native terminal before acknowledgement');await pause(2400);assert.equal(drafts,1);assert.equal(terminals,1);assert.equal(x.publications-writes,2);assert.ok(x.f.actions.filter(a=>a.type==='qa-resolve').length>=2,'browser deadline retry was actually reached');
  releaseTerminal();await x.f.settle();assert.deepEqual((await x.f.record()).terminal!.response.outcome,{kind:'rejected'});assert.deepEqual((await x.f.record()).draft.answers,[{questionId:'a',value:{type:'text',text:'日本語'}}]);
  evidence.push({nativeDrafts:drafts,nativeTerminals:terminals,publishedHeads:x.publications-writes,delayMs:2400,composer:await composerAndCopy(x,'delayed-ack'),ime:true,focusedTab:true,lateOverlayRetained:true});
  const terminalHash=sha(JSON.stringify((await x.f.record()).terminal));await restored(x);assert.equal(sha(JSON.stringify((await x.f.record()).terminal)),terminalHash);
 }finally{releaseDraft();releaseTerminal();await x.f.close();}
 let releaseCopy!:()=>void,copyHeld=false,copyWrites=0;
 const copied=new Promise<void>(r=>{releaseCopy=r;}),originalOpen=nativeQaTransferIo.open;
 const t=await fixture();
 try{
  const picked=join(t.n.dir,'picked.txt');writeFileSync(picked,Buffer.alloc(512*1024+29,66));const assets=createAttachmentStore({root:join(t.n.home,'chat-attachments')});const ref=await assets.addFile('chat',picked);
  const row=t.n.a.enqueue({key:'chat::with-file',sessionId:'chat',turnId:'with-file',windowKey:'A',origin:'typed',text:'Transfer exact bytes',attachments:[ref]});assert.ok(row.ok);
  await t.f.send({type:'ready'});await until(()=>t.f.posted.some(m=>m.payload.type==='qa-recovery-state'&&m.payload.target.viewGeneration===t.f.generation),'current ready recovery binding');await t.f.settle();
  nativeQaTransferIo.open=(async(...args:Parameters<typeof originalOpen>)=>{const fd=await originalOpen(...args),path=String(args[0]);if(path===ref.path||!path.endsWith(ref.id))return fd;return new Proxy(fd,{get(target,key){if(key==='write')return async(...values:unknown[])=>{const result=await(target.write as Function).apply(target,values);copyWrites++;if(!copyHeld){copyHeld=true;await copied;}return result;};const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});})as typeof originalOpen;
  await click(t.f,rec+'button[title="Recover in a new chat"]');await until(async()=>await t.f.evaluate('!!document.querySelector(".insrc-qa-source fieldset:not([hidden])")'),'native selector');await t.f.evaluate('document.querySelectorAll(".insrc-qa-source input[type=checkbox]")[1].focus()');await key(t.f,' ','Space',32);await click(t.f,'.insrc-qa-source button[title="Create independent chat with selected messages"]');await click(t.f,'.insrc-qa-source button[title="Confirm transfer"]');await until(()=>copyHeld,'actual copied chunk held with native descriptor open');
  const action=t.f.actions.findLast(a=>a.type==='qa-transfer')!;assert.ok(action);await pause(2400);assert.equal(copyWrites,1);assert.equal(t.n.a.qaTransfers!.receipt(action.recoveryId),undefined);assert.equal(t.n.a.qaTransfers!.operations('chat').operations.length,1);await themes(t,'transfer');await composerAndCopy(t,'delayed-copy');
  const old=t.f.generation;await restored(t);assert.ok(t.f.generation>old);releaseCopy();await until(()=>!!t.n.a.qaTransfers!.receipt(action.recoveryId),'one actual transfer commit');await t.f.settle();assert.equal(t.f.posted.filter(m=>m.payload.type==='session-restored').at(-1)!.payload.sessionId,'chat','old view completion cannot switch reloaded source');
  assert.equal(copyWrites,3);const receipt=t.n.a.qaTransfers!.receipt(action.recoveryId)!;assert.equal(receipt.moved.length,1);assert.equal(t.n.a.qaTransfers!.operations('chat').operations.length,1);assert.deepEqual(readFileSync(receipt.preparation.files[0]!.destination),readFileSync(ref.path));assert.equal(t.f.runs,0);assert.equal(t.f.decisions,0);assert.deepEqual(t.f.errors,[]);
  await click(t.f,'.insrc-qa-source button[title="Check transfer status"]');await until(async()=>await t.f.evaluate('!document.querySelector('+JSON.stringify('.insrc-qa-source button[title="Open recovered chat"]')+').hidden'),'explicit status finds durable receipt after reload');await click(t.f,'.insrc-qa-source button[title="Open recovered chat"]');await until(()=>t.f.posted.some(m=>m.payload.type==='session-restored'&&m.payload.sessionId===receipt.destinationSessionId),'explicit receipt-gated open');
  evidence.push({actualCopyWrites:copyWrites,delayMs:2400,oneTransfer:true,sourceRows:t.n.a.list().filter(r=>r.sessionId==='chat').length,destinationRows:t.n.a.list().filter(r=>r.sessionId===receipt.destinationSessionId).length,oldGenerationFenced:true,attachmentHash:receipt.preparation.files[0]!.hash});
 }finally{releaseCopy();nativeQaTransferIo.open=originalOpen;await t.f.close();}
 mkdirSync(root,{recursive:true});writeFileSync(join(root,'browser-delayed-native-operations.json'),JSON.stringify({platform:platform(),evidence},null,2)+'\n');
});
}

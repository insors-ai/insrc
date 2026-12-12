import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { qaBrowserFixture, until, click, key } from './qa-widget-browser-fixture.js';
import { createMergedChatSessionStore } from '../session-store.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { createSessionQueueWorker } from '../chat-queue-worker.js';
const title='recovery icons confirmation and transfer selection preserve accessibility and explicit intent';
if(process.env['INSRC_QA_CUTOVER_NAMESPACE']!=='1')test(title,()=>{
 const env={...process.env,INSRC_QA_CUTOVER_NAMESPACE:'1'};delete env['NODE_TEST_CONTEXT'];
 const run=spawnSync('unshare',['-Urpf','--mount-proc','--kill-child=SIGKILL',process.execPath,'--import','tsx','--test','--test-reporter=tap',fileURLToPath(import.meta.url)],{env,encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024});assert.equal(run.status,0,run.stdout+run.stderr);assert.match(run.stdout,/# fail 0/);
});else test(title,async()=>{
 const request={version:1 as const,id:'RecoveryUI',title:'Recovery questions',questions:[{id:'note',title:'Notes',prompt:'Keep local text',required:false,type:'text' as const},{id:'go',title:'Proceed',prompt:'Choose explicitly',required:false,type:'boolean' as const,feedback:'comment' as const}]};
 const native=await qaOutcomeFixture({resolve:false,request});let f:Awaited<ReturnType<typeof qaBrowserFixture>>|undefined,release!:()=>void,entered=false,transferUnreadable=false,cancelExport=true,copies=0,exports=0;let transferRelease!:()=>void,holdTransfer=false,transferHeld=false;const transferPause=new Promise<void>(resolve=>{transferRelease=resolve;});let other:ReturnType<typeof spawn>|undefined,otherClosed:Promise<unknown>|undefined;
 const pause=new Promise<void>(resolve=>{release=resolve;}),copied=join(native.dir,'copied.txt'),exported=join(native.dir,'exported.txt');
 try{
  const first=native.a.enqueue({key:'chat::first',sessionId:'chat',turnId:'first',windowKey:'A',origin:'typed',text:'First queued message',attachments:[]});assert.ok(first.ok);
  const second=native.a.enqueue({key:'chat::second',sessionId:'chat',turnId:'second',windowKey:'A',origin:'review-pane',text:'Second queued message',attachments:[]});assert.ok(second.ok);
  const fallback=createFileChatSessionStore({root:native.fallbackRoot,lockRoot:join(native.home,'chat-file-locks'),repoKey:native.identity.repoKey});
  const prepared=native.a.qaTransfers!.reserve({sourceSessionId:'chat',recoveryId:'retained-ui-operation',selected:native.a.qaTransfers!.select('chat').filter(row=>row.seq===first.message.seq),intent:{provider:'codex',cwd:native.workspaceRoot,permissionMode:'manual',runConfig:{model:'captured'}}},native.claim);assert.equal(prepared?.kind,'reserved');
  other=spawn(process.execPath,['--import','tsx',fileURLToPath(new URL('./qa-transfer-owner-child.ts',import.meta.url)),JSON.stringify({home:native.home,workspaceRoot:native.workspaceRoot,globalStorageRoot:native.globalStorageRoot,path:native.path,sourceSessionId:'chat',recoveryId:'other-live-host',empty:true})],{stdio:['ignore','pipe','pipe']});otherClosed=once(other,'close');let otherError='';other.stderr!.on('data',value=>{otherError+=String(value);});await Promise.race([once(other.stdout!,'data'),otherClosed.then(()=>{throw Error('Native owner exited before readiness: '+otherError);})]);
  for(let i=0;i<25;i++)assert.equal(native.a.qaTransfers!.reserve({sourceSessionId:'chat',recoveryId:'retained-page-'+i,selected:[],intent:{provider:'codex',cwd:native.workspaceRoot,permissionMode:'manual',runConfig:{}}},native.claim)?.kind,'reserved');
  f=await qaBrowserFixture({native:{},persistState:true,external:{dir:native.dir,repoKey:native.identity.repoKey,cwd:native.workspaceRoot,sessionStore:createMergedChatSessionStore(native.sessions,fallback),chat:native.sessions.get('chat')!,record:native.record,port:native.bind,paths:native.paths,
   recoveryText:{async copy(value){copies++;writeFileSync(copied,value);},async export(value){exports++;if(cancelExport)return false;writeFileSync(exported,value);return true;}},
   queue:runner=>{const {runQa:_dispatch,...rest}=runner;const worker=createSessionQueueWorker({store:native.a,claim:native.claim,runner:rest,now:()=>Date.now(),timers:{setTimeout:()=>0,clearTimeout(){}},qaAdmission:{intent:()=>undefined,capability:native.sessions.qa!}});return {...worker,async recoverNewChat(...args:Parameters<NonNullable<typeof worker.recoverNewChat>>){const result=await worker.recoverNewChat!(...args);if(holdTransfer){transferHeld=true;await transferPause;}return result;},recoveryTransferStatus(...args:Parameters<NonNullable<typeof worker.recoveryTransferStatus>>){if(transferUnreadable)throw Error('Unreadable native ledger');return worker.recoveryTransferStatus!(...args);}};},close(){native.close();}},
   store:p=>({read:i=>p.read(i),async mutate(command){if(command.kind==='patch-draft'){entered=true;await pause;}return p.mutate(command);}})});
  const recovery='.insrc-qa-anchor > .insrc-qa-recovery ';
  await until(async()=>await f!.evaluate('!!document.querySelector('+JSON.stringify('button[title="Check retained recovery retained-ui-operation"]')+')'),'native operation catalog');
  await f.reload();await until(async()=>await f!.evaluate('!!document.querySelector('+JSON.stringify('button[title="Check retained recovery retained-ui-operation"]')+')'),'reload restores native operation catalog');
  await click(f,'.insrc-qa-source .qr-operations > summary');assert.equal(await f.evaluate('Array.from(document.querySelectorAll(".qr-operations button")).filter(n=>n.title.startsWith("Check retained recovery ")).length'),20);
  await click(f,'.insrc-qa-source button[title="More retained recoveries"]');await until(async()=>await f!.evaluate('Array.from(document.querySelectorAll(".insrc-qa-source .qr-operations button")).filter(n=>n.title.startsWith("Check retained recovery ")).length')===7,'next native operation page');
  await click(f,'.insrc-qa-source button[title="First retained recoveries"]');await until(async()=>await f!.evaluate('Array.from(document.querySelectorAll(".qr-operations button")).filter(n=>n.title.startsWith("Check retained recovery ")).length')===20,'first native operation page');
  await click(f,'button[title="Check retained recovery other-live-host"]');await until(async()=>await f!.evaluate('document.querySelector(".insrc-qa-source").textContent.includes("Another live host")'),'foreign native owner status');
  assert.equal(await f.evaluate('document.querySelector('+JSON.stringify('.insrc-qa-source button[title="Resume the same recovery transfer"]')+').hidden'),true,'cannot advertise takeover of another live owner');

  await until(async()=>await f!.evaluate('Array.from(document.querySelectorAll('+JSON.stringify(recovery+'button[title="Cancel request"]')+')).some(n=>!n.hidden)'),'native recovery actions');
  await click(f,'.insrc-qa textarea');await f.rpc('Input.insertText',{text:'Local text before durable acknowledgement'});await until(()=>entered,'actual delayed draft');
  await click(f,'#insrc-input');await f.rpc('Input.insertText',{text:'Unsent normal chat'});
  await click(f,recovery+'button[title="Copy recovery text"]');await until(()=>existsSync(copied),'host copy callback');assert.equal(copies,1);
  const snapshot=readFileSync(copied,'utf8');assert.match(snapshot,/Chat recovery copy\n\nUnsent message\nUnsent normal chat/);assert.match(snapshot,/Local text before durable acknowledgement/);assert.match(snapshot,/Unsent normal chat/);assert.match(snapshot,/Second queued message/);assert.equal((await f.record()).revision,1);
  await click(f,recovery+'button[title="Export recovery text"]');await until(()=>f!.posted.some(m=>m.payload.type==='qa-preserve-text-state'&&m.payload.status==='cancelled'),'cancelled save dialog');assert.equal(existsSync(exported),false);
  assert.match(await f.evaluate('document.querySelector('+JSON.stringify(recovery+'textarea')+').value'),/Local text before durable acknowledgement/);
  cancelExport=false;await click(f,recovery+'button[title="Export recovery text"]');await until(()=>existsSync(exported),'export actual bytes');assert.match(readFileSync(exported,'utf8'),/Unsent normal chat/);assert.equal(exports,2);
  await click(f,recovery+'button[title="Cancel request"]');assert.equal((await f.record()).terminal,undefined,'opening confirmation is observational');
  await key(f,'Escape','Escape',27);assert.equal(f.actions.filter(a=>a.type==='qa-recover'&&a.action==='cancel-request').length,0);
  await click(f,recovery+'button[title="Cancel request"]');await click(f,recovery+'button[title="Confirm Cancel request"]');
  await until(async()=>!!(await f!.record()).terminal,'actual native cancellation');release();await f.settle();
  const terminal=structuredClone((await f.record()).terminal);assert.equal(terminal!.response.outcome.kind,'cancelled');
  await until(async()=>await f!.evaluate('document.querySelector(".insrc-qa-source textarea")?.value.includes("Local text before durable acknowledgement")'),'retained unacknowledged local copy after canonical restore');
  assert.equal(await f.evaluate('document.getElementById("insrc-input").value'),'Unsent normal chat');
  const resolved=await f.record(),reservation=native.a.qaDispatch!.claim(await native.observe(),native.claim);assert.ok(reservation);
  let result=await native.bind.commitHost({kind:'delivery-transition',identity:f.identity,expectedRevision:resolved.revision,resolutionId:terminal!.resolutionId,next:{state:'launch-intent',resolutionId:terminal!.resolutionId,attemptId:reservation.token.attemptId},ownershipToken:'owner'});assert.ok(result.ok);
  assert.equal(native.a.qaOutcomes!.reconcile(await native.observe(),reservation.token.attemptId).kind,'applied');assert.equal(native.a.qaDispatch!.launch(reservation.token,await native.observe()),true);
  const scope=native.a.qaControls!.openExecution({sessionId:'chat',continuationKey:reservation.token.key,epoch:reservation.token.epoch});assert.ok(scope);scope.seal();const proof=scope.status().proof;assert.ok(proof);assert.equal(native.a.qaDispatch!.closure(reservation.token,proof),true);
  result=await native.bind.commitHost({kind:'delivery-transition',identity:f.identity,expectedRevision:result.record.revision,resolutionId:terminal!.resolutionId,next:{state:'blocked',resolutionId:terminal!.resolutionId,reason:'failed',message:'Delivery failed before native launch.'},ownershipToken:'owner'});assert.ok(result.ok);
  assert.equal(native.a.qaOutcomes!.reconcile(await native.observe(),reservation.token.attemptId).kind,'applied');assert.equal(native.a.qaDispatch!.retire(reservation.token,await native.observe()),true);
  await f.send({type:'open-chat',chatId:'chat'});
  await until(async()=>await f!.evaluate('Array.from(document.querySelectorAll('+JSON.stringify(recovery+'button[title="Skip delivery"]')+')).some(n=>!n.hidden)'),'native closed blocked attempt allows recovery');
  await click(f,recovery+'button[title="Retry delivery"]');assert.equal(native.a.qaControls!.read('chat')?.action.action,'cancel-request','opening Retry confirmation has no dispatch effect');await key(f,'Escape','Escape',27);

  const last=f.posted.filter(m=>m.payload.type==='qa-recovery-state').at(-1)!.payload;
  await f.post({...last,publication:last.publication-1,recovery:{status:'available',actions:[],message:'stale status suppression'}});
  assert.doesNotMatch(await f.evaluate('document.querySelector('+JSON.stringify(recovery)+').textContent'),/stale status suppression/);
  await click(f,recovery+'button[title="Skip delivery"]');await click(f,recovery+'button[title="Confirm Skip delivery"]');
  await until(async()=>(await f!.record()).delivery?.state==='skipped','native skipped receipt');await f.settle();
  assert.deepEqual((await f.record()).terminal,terminal);assert.match(await f.evaluate('document.querySelector(".insrc-qa .qa-status").textContent'),/skipped by you/);assert.doesNotMatch(await f.evaluate('document.querySelector(".insrc-qa .qa-status").textContent'),/delivery completed/);
  const current=await f.record();await f.post({type:'qa-state',projection:{target:{...f.identity,viewGeneration:f.generation},record:{...current,phase:'pending'},editable:true,saveState:'saved',issues:[]}});
  assert.equal(await f.evaluate('Array.from(document.querySelectorAll(".insrc-qa button")).filter(n=>!n.disabled&&n.getClientRects().length).length'),0,'accepted answers cannot reopen');
  const evidenceRoot=process.env['INSRC_QA_RECOVERY_EVIDENCE_DIR']??'docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence';mkdirSync(evidenceRoot,{recursive:true});
  for(const [theme,width,bg,fg]of[['dark',360,'#1e1e1e','#d4d4d4'],['light',1100,'#ffffff','#333333'],['high-contrast',1100,'#000000','#ffffff']]as const){
   await f.rpc('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
   await f.evaluate('(()=>{var c='+JSON.stringify({bg,fg})+';for(var entry of Object.entries({"font-family":"system-ui","font-size":"13px","editor-font-family":"monospace","editor-foreground":c.fg,foreground:c.fg,"editor-background":c.bg,"input-background":c.bg,"input-foreground":c.fg,"panel-border":c.fg,focusBorder:"#007acc","icon-foreground":c.fg,descriptionForeground:c.fg})){document.documentElement.style.setProperty("--vscode-"+entry[0],entry[1]);}})()');
   const shot=await f.rpc('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});writeFileSync(join(evidenceRoot,'T15-'+theme+'-'+width+'.png'),Buffer.from(shot.data,'base64'));
   assert.equal(await f.evaluate('Array.from(document.querySelectorAll(".insrc-qa-recovery button")).every(n=>n.title&&n.getAttribute("aria-label")&&!n.textContent.trim())'),true);
  }
  await click(f,recovery+'button[title="Recover in a new chat"]');await until(async()=>await f!.evaluate('!!document.querySelector(".insrc-qa-source fieldset:not([hidden])")'),'native selector');assert.equal(await f.evaluate('document.querySelector(".insrc-qa-anchor > .insrc-qa-recovery").textContent.includes("Checking recovery storage")'),false,'one source selector owns its progress');
  assert.equal(await f.evaluate('document.querySelectorAll(".insrc-qa-source input:checked").length'),0,'no queued rows preselected');
  await f.evaluate('document.querySelectorAll(".insrc-qa-source input[type=checkbox]")[1].focus()');await key(f,' ','Space',32);
  await click(f,'.insrc-qa-source button[title="Create independent chat with selected messages"]');
  assert.equal(Number(native.raw.prepare("SELECT COUNT(*) n FROM qa_transfers WHERE state='prepared'").get()!['n']),27,'opening confirmation does not reserve or move');
  const transferShot=await f.rpc('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});writeFileSync(join(evidenceRoot,'T15-transfer-confirmation.png'),Buffer.from(transferShot.data,'base64'));
  holdTransfer=true;await click(f,'.insrc-qa-source button[title="Confirm transfer"]');
  await until(()=>f!.actions.some(a=>a.type==='qa-transfer'),'explicit transfer command');const command=f.actions.findLast(a=>a.type==='qa-transfer')!;assert.deepEqual(command.selected.map((s:any)=>s.seq),[second.message.seq]);
  await until(()=>!!native.a.qaTransfers!.receipt(command.recoveryId),'native durable transfer receipt');const receipt=native.a.qaTransfers!.receipt(command.recoveryId)!;
  await until(()=>transferHeld,'native commit before observer completion');const originalGeneration=f.generation;await f.reload();
  await until(async()=>await f!.evaluate('!document.querySelector('+JSON.stringify('.insrc-qa-source button[title="Open recovered chat"]')+').hidden'),'reload restores committed transfer route from actual native receipt');
  assert.ok(f.generation>originalGeneration);transferRelease();await f.settle();assert.equal(f.posted.filter(m=>m.payload.type==='session-restored').at(-1)!.payload.sessionId,'chat','old generation completion cannot hijack the reloaded source');
  assert.equal(native.a.qaTransfers!.operations('chat').operations.some(row=>row.recoveryId===command.recoveryId),false,'recent commit remains beyond first page');
  const committedPage=native.a.qaTransfers!.operations('chat',20);assert.ok(committedPage.operations.some(row=>row.recoveryId===command.recoveryId),'committed recovery is discoverable without webview state');
  await click(f,'.insrc-qa-source button[title="Open recovered chat"]');await until(()=>f!.posted.some(m=>m.payload.type==='session-restored'&&m.payload.sessionId===receipt.destinationSessionId),'explicit receipt-gated view switch after reload');await f.settle();
  assert.equal(native.a.list().find(row=>row.seq===first.message.seq)?.sessionId,'chat');assert.equal(native.a.list().filter(row=>row.sessionId===receipt.destinationSessionId).length,1);assert.equal(fallback.get(receipt.destinationSessionId)!.nativeSessionId,undefined);
  assert.match(await f.evaluate('document.querySelector(".insrc-qa-source textarea").value'),/Unsent normal chat/);
  await f.send({type:'open-chat',chatId:'chat'});await until(async()=>await f!.evaluate('!!document.querySelector(".qr-operations")'),'source retained catalog after first transfer');
  await click(f,'.insrc-qa-source .qr-operations > summary');await click(f,'button[title="Check retained recovery retained-ui-operation"]');
  await until(async()=>await f!.evaluate('!document.querySelector('+JSON.stringify('.insrc-qa-source button[title="Resume the same recovery transfer"]')+').hidden'),'own preparation resumes through explicit control');
  await click(f,'.insrc-qa-source button[title="Resume the same recovery transfer"]');await click(f,'.insrc-qa-source button[title="Confirm resume-transfer"]');
  await until(()=>!!native.a.qaTransfers!.receipt('retained-ui-operation'),'resumed exact native receipt');const resumed=native.a.qaTransfers!.receipt('retained-ui-operation')!;
  assert.equal(fallback.get(resumed.destinationSessionId)!.model,'captured','resume retains original captured intent');assert.equal(native.a.list().filter(row=>row.sessionId===resumed.destinationSessionId).length,1);
  await f.send({type:'open-chat',chatId:'chat'});
  const maximumText='\u0000'.repeat(4*1024*1024),textRequest={type:'qa-preserve-text',target:{repoKey:f.identity.repoKey,sessionId:'chat',viewGeneration:f.generation},operationId:'native-max-copy',kind:'copy',text:maximumText};
  await f.send(textRequest);await f.send(textRequest);await until(()=>copies===2,'native exact-limit copy coalesces identical operation');assert.equal(readFileSync(copied).length,4*1024*1024);
  await f.send({...textRequest,text:'conflicting reuse'});await f.send({...textRequest,operationId:'wrong-view',target:{...textRequest.target,viewGeneration:f.generation-1}});assert.equal(copies,2,'conflicting operation and stale view cannot invoke clipboard');
  transferUnreadable=true;await click(f,recovery+'button[title="Recover in a new chat"]');
  await until(async()=>await f!.evaluate('document.querySelector(".insrc-qa-source").textContent.includes("Recovery storage is unavailable")'),'unreadable ledger offers independent escape');
  await click(f,'.insrc-qa-source button[title="Open independent chat without moving messages"]');await click(f,'.insrc-qa-source button[title="Confirm fresh-chat"]');
  await until(()=>f!.actions.some(a=>a.type==='new-chat'),'explicit empty independent chat');assert.deepEqual((await f.record()).terminal,terminal);
  assert.equal(f.runs,0);assert.equal(f.decisions,0);assert.deepEqual(f.errors,[]);
 }finally{release();transferRelease();if(other&&other.exitCode===null&&other.signalCode===null)other.kill('SIGTERM');await otherClosed;if(f)await f.close();else native.close();}
});

/** Shared S004 authenticated native matrix. An unavailable case never becomes a fixture pass. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { nativeQualificationHarness, nativeRequest, nativeBudgets, runNativeQualificationFile, NativeQualificationBlocked } from './qa-native-qualification-harness.js';
import type { QaOutcome, QaRecord } from '../../../../src/shared/chat-qa.js';
import { codexPermissionReceipt } from './qa-codex-native-receipt.js';
import { qaMetadataJson } from '../qa-origin-binding.js';
export function registerNativeQaMatrix(provider:'claude'|'codex',fileUrl:string) {
const label=provider==='claude'?'Claude':'Codex';
const task=provider==='claude'?'T21':'T22';
const LIVE = process.env['INSRC_LIVE_TESTS'] === '1' && process.env['INSRC_QA_NATIVE_QUALIFY'] === '1';
const titles = [label+' native Q&A outcomes and recovery resume the exact originating session',label+' native interrupted recovery preserves ordering process proof and independent permissions'];
const sha = (v:string|Buffer) => createHash('sha256').update(v).digest('hex');
const pause = (ms:number) => new Promise(r=>setTimeout(r,ms));
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
 let blocked=false;
 for(const title of titles)test(title,{skip:!LIVE},()=>{
  assert.equal(blocked,false,'Prior native qualification is blocked; no additional provider was launched');
  const {result,budgets,closure,ownerReport}=runNativeQualificationFile(fileURLToPath(fileUrl),title);
  if(result.status!==0)blocked=true;
  assert.ok(budgets.effectiveFileMs<=nativeBudgets.fileMs);
  assert.equal(result.status,0,result.stdout+result.stderr);assert.equal(closure?.waitpidECHILD,true,'native namespace reaper closure: '+ownerReport);assert.equal(closure?.rootExitCode,0);assert.match(result.stdout,/# fail 0/);assert.match(result.stdout,/# skipped 0/);
 });
} else {
 const root=join(process.env['INSRC_QA_'+task+'_EVIDENCE_DIR']??('docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/'+task),'run-'+randomUUID());mkdirSync(root,{recursive:true});
 type H=Awaited<ReturnType<typeof nativeQualificationHarness>>;
 const options=(name:string)=>({provider,kind:'native' as const,...(provider==='codex'?{model:'gpt-6.1-sol',effort:'high'}:{}),evidencePath:join(root,name+'.json')});
 const prompt=(id:string=nativeRequest.id)=>'This is an isolated chat qualification. Do not use tools, read files, or change permissions/configuration. Output exactly this envelope, then end your turn. On receiving a structured Q&A response, reply with its response object as JSON only, preserving every field and value exactly. An ordinary correction says what marker to echo.\n```insrc:qa\n'+JSON.stringify({...nativeRequest,id})+'\n```';
 async function pending(h:H,id:string=nativeRequest.id){
  await h.wait(async()=>{
   if(h.evidence.status==='blocked')throw new NativeQualificationBlocked(h.evidence.blockedReason);
   const r=await h.record();return r?.phase==='pending'&&r.request.id===id;
  },'native-mixed-request-unavailable');
  const r=(await h.record())!;assert.deepEqual(r.request,{...nativeRequest,id});return r;
 }
 async function closed(h:H,count:number){await h.wait(()=>h.evidence.processes.length===count&&h.evidence.processes.every((p:any)=>p.state==='departed')&&h.evidence.requests.every((r:any)=>r.terminalOk===true),'native-terminals-or-closure-unavailable');}
 /** Inspect only the newly captured native session's own CLI transcript. Never
  * read another session or copy answer/auth bodies into review evidence. */
 function nativeUsers(id:string,expectedCommandHash?:string){
  if(!/^[a-f0-9-]{36}$/i.test(id))throw new NativeQualificationBlocked('native-id-unsupported');
  let files:string[]=[];
  if(provider==='claude'){
   const projects=join(process.env['CLAUDE_CONFIG_DIR']??join(homedir(),'.claude'),'projects');
   if(existsSync(projects))files=readdirSync(projects,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>join(projects,e.name,id+'.jsonl')).filter(existsSync);
  }else{
   const sessions=join(process.env['CODEX_HOME']??join(homedir(),'.codex'),'sessions');
   const walk=(path:string,depth:number)=>{if(depth>5||!existsSync(path))return;for(const e of readdirSync(path,{withFileTypes:true})){if(e.isDirectory())walk(join(path,e.name),depth+1);else if(e.isFile()&&e.name.endsWith(id+'.jsonl'))files.push(join(path,e.name));}};walk(sessions,0);
  }
  if(files.length!==1)throw new NativeQualificationBlocked('native-session-receipt-unavailable');
  const models=new Set<string>(),policies:string[]=[],policyTypes=new Set<string>(),commandHashes:string[]=[],users:string[]=[];const bytes=readFileSync(files[0]!);
  const rows:any[]=[];
  for(const line of bytes.toString('utf8').split('\n').filter(Boolean)){
   let row:any;try{row=JSON.parse(line);rows.push(row);}catch{continue;}
   if(provider==='claude'){
    if(row.type==='assistant'&&typeof row.message?.model==='string'&&/^[A-Za-z0-9._:-]{1,200}$/.test(row.message.model))models.add(row.message.model);
    if(row.type!=='user'||row.message?.role!=='user')continue;const c=row.message.content;users.push(typeof c==='string'?c:Array.isArray(c)?c.filter((v:any)=>v?.type==='text').map((v:any)=>v.text).join(''):'');
   }else{
    if(row.type==='response_item'&&row.payload?.role==='user'&&Array.isArray(row.payload.content))users.push(row.payload.content.filter((c:any)=>c?.type==='input_text'||c?.type==='text').map((c:any)=>c.text??'').join(''));
    if(row.type==='response_item'&&row.payload?.type==='function_call'&&typeof row.payload.arguments==='string'){let args:any;try{args=JSON.parse(row.payload.arguments);}catch{}if(typeof args?.cmd==='string')commandHashes.push(sha(args.cmd));}
    if(row.type==='turn_context'){if(typeof row.payload?.model==='string')models.add(row.payload.model);if(row.payload?.sandbox_policy){policies.push(sha(JSON.stringify(row.payload.sandbox_policy)));if(typeof row.payload.sandbox_policy.type==='string')policyTypes.add(row.payload.sandbox_policy.type);}}
   }
  }
  return{users,commandHashes,permission:expectedCommandHash?codexPermissionReceipt(rows,expectedCommandHash):undefined,fileHash:sha(bytes),models:[...models].sort(),policies,policyTypes:[...policyTypes].sort()};
 }

 function receipt(h:H,r:QaRecord,nativeId:string,marker?:string){
  const read=nativeUsers(nativeId),body=qaMetadataJson({version:1,kind:'insrc:qa-response',request:r.request,response:r.terminal!.response});
  const matches=read.users.flatMap((text,i)=>text.includes(body)?[i]:[]),queued=marker?read.users.flatMap((text,i)=>text.includes(marker)?[i]:[]):[];
  if(marker){assert.equal(queued.length,1,'exact native queued marker count');assert.ok(matches.length>0&&matches.at(-1)!<queued[0]!,'native outcome precedes queued marker');}
  h.evidence.nativeReceipts??=[];h.evidence.nativeReceipts.push({nativeSessionId:nativeId,nativeFileHash:read.fileHash,models:read.models,policyHashes:read.policies,policyTypes:read.policyTypes,canonicalInputHash:sha(body),matches,queued,markerHash:marker?sha(marker):undefined,terminalHash:sha(JSON.stringify(r.terminal))});return matches.length;
 }
 async function acknowledge(h:H,r:QaRecord,requestIndex:number){
  const req=h.evidence.requests[requestIndex],rows=h.sessions.get(h.sessionId)!.transcript;
  const answer=rows.filter(row=>row.role==='assistant'&&row.turnId===req.qa.originTurnId&&row.info!==true).map(row=>row.role==='assistant'?row.text:'').join('').trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,'');
  let value:unknown;try{value=JSON.parse(answer);}catch{throw new NativeQualificationBlocked('native-outcome-acknowledgement-not-json');}
  // Claude may echo the whole transport envelope; its response must still be exact.
  if(value&&typeof value==='object'&&'kind'in value&&(value as Record<string,unknown>)['kind']==='insrc:qa-response'){
   const envelope=value as Record<string,unknown>;assert.equal(envelope['version'],1);assert.equal(sha(qaMetadataJson(envelope['request'])),sha(qaMetadataJson(r.request)));value=envelope['response'];
  }
  // The full transport response was independently matched in the native input
  // by receipt() before this secondary semantic acknowledgement is checked.
  // Providers may echo either its response wrapper or its exact nested outcome.
  const scope=value&&typeof value==='object'&&'kind'in value&&(value as Record<string,unknown>)['kind']===r.terminal!.response.outcome.kind?'outcome':'response';
  const expected=scope==='outcome'?r.terminal!.response.outcome:r.terminal!.response;
  assert.equal(sha(qaMetadataJson(value)),sha(qaMetadataJson(expected)),'native result echoes the exact canonical '+scope);
  h.evidence.externalAcknowledgements??=[];h.evidence.externalAcknowledgements.push({turnId:req.qa.originTurnId,scope,acknowledgementHash:sha(qaMetadataJson(value)),outputHash:sha(answer)});
 }
 function response(kind:'submitted'|'rejected'|'cancelled'):QaOutcome {return kind==='submitted'?{kind,omittedQuestionIds:[],answers:[{questionId:'go',value:{type:'boolean',value:false},comment:'qualification'},{questionId:'one',value:{type:'single',optionId:'b'}},{questionId:'many',value:{type:'multiple',optionIds:['a','b']}},{questionId:'text',value:{type:'text',text:'NATIVE_ANSWER_'+randomUUID()+' 日本語 😀'}}]}:kind==='rejected'?{kind,feedback:'NATIVE_REJECT_'+randomUUID()+' 拒否 😀'}:{kind};}
 test(titles[0]!,async()=>{
  for(const kind of ['submitted','rejected','cancelled']as const){
   const opts=options(kind),h=await nativeQualificationHarness(opts);
   try{
    h.submit(prompt());const first=await pending(h);const nativeId=h.evidence.events.find((e:any)=>e.kind==='done'&&e.ok)?.nativeSessionId;assert.ok(nativeId);
    const generation=h.generation;h.disconnect();h.reattach();await h.wait(()=>h.generation>generation,'native-native-reattach-unavailable');assert.deepEqual((await h.record())!.request,first.request);
    const marker='NATIVE_CORRECTION_'+randomUUID();h.submit('Reply exactly '+marker);await pause(100);assert.equal(h.evidence.processes.length,1,'pending group gates ordinary native dispatch');
    await h.resolve(response(kind));await h.wait(async()=>(await h.record())?.delivery?.state==='completed','native-outcome-not-completed');await closed(h,3);
    const record=(await h.record())!;assert.equal(record.terminal!.response.outcome.kind,kind);assert.equal(h.evidence.decisions.length,0);assert.equal(receipt(h,record,nativeId,marker),1);await acknowledge(h,record,1);
    assert.equal(h.evidence.requests[1].resume.nativeSessionId,nativeId);assert.equal(h.evidence.requests[2].resume.nativeSessionId,nativeId);
    const terminalHash=sha(JSON.stringify(record.terminal));const secondId='NativeSecond';h.submit(prompt(secondId));await pending(h,secondId);await h.resolve({kind:'cancelled'});await h.wait(async()=>(await h.record())?.delivery?.state==='completed','native-second-group-not-completed');await closed(h,5);
    const history=await h.sessions.qa!.inspect!({repoKey:record.identity.repoKey,sessionId:h.sessionId});assert.equal(history.records.length,2);assert.equal(sha(JSON.stringify(history.records[0]!.terminal)),terminalHash);assert.equal(receipt(h,history.records[1]!,nativeId),1);
    h.evidence.matrixAssertions={outcome:kind,secondGroup:true,immutableFirstTerminal:true,exactNativeInput:true,independentPermissions:true};
   }finally{await h.close();}
   const evidence=JSON.parse(readFileSync(opts.evidencePath,'utf8'));assert.equal(evidence.status,'complete','actual native result must be complete');assert.equal(evidence.evidenceClass,'native');
  }
 });
 test(titles[1]!,async()=>{
  for(const action of ['retry-delivery','skip-delivery','restart-session','cancel-request']as const){
   const opts=options(action),h=await nativeQualificationHarness(opts);
   try{
    h.submit(prompt());const first=await pending(h),originalId=h.evidence.events.find((e:any)=>e.kind==='done'&&e.ok)?.nativeSessionId;assert.ok(originalId);
    const marker='NATIVE_RECOVERED_'+randomUUID();h.submit('Reply exactly '+marker);
    if(action==='cancel-request'){await h.recover(action);await h.wait(async()=>(await h.record())?.delivery?.state==='completed','native-request-cancel-not-delivered');await closed(h,3);assert.equal((await h.record())!.terminal!.response.outcome.kind,'cancelled');assert.equal(receipt(h,(await h.record())!,originalId,marker),1);}
    else {
     await h.resolve({kind:'cancelled'});await h.wait(()=>h.evidence.processes.length===2,'native-owned-delivery-not-launched');
     assert.equal(h.evidence.processes[1].state,'live','Stop requires a live owned CLI');const generation=h.generation;h.disconnect();h.reattach();await h.wait(()=>h.generation>generation,'native-live-reattach-unavailable');assert.equal(h.evidence.processes.length,2);
     const immutable=sha(JSON.stringify((await h.record())!.terminal));await h.recover('stop-and-recover');
     await h.wait(()=>h.evidence.processes.every((p:any)=>p.state==='departed'),'native-owned-stop-unconfirmed');await h.wait(()=>h.queue.qaControls?.read(h.sessionId)?.phase==='settled','native-stop-proof-not-settled',15_000);assert.ok(!['completed','skipped'].includes((await h.record())?.delivery?.state??''),'Stop is closure evidence, not a delivery verdict');
     assert.equal(h.evidence.processes.length,2,'Stop alone cannot resend or admit the marker');assert.equal(h.evidence.decisions.length,0);
     const prior=(await h.record())!;const baseline=receipt(h,prior,originalId);await pause(100);assert.equal(receipt(h,prior,originalId),baseline,'no automatic input repetition after Stop');
     const oldControl=h.queue.qaControls?.read(h.sessionId)?.token.recoveryId;await h.recover(action);await h.wait(()=>{const c=h.queue.qaControls?.read(h.sessionId);if(c?.token.recoveryId===oldControl)return false;if(c?.phase==='failed'||c?.phase==='unknown')throw new NativeQualificationBlocked('native-recovery-control-'+c.phase);return!!c;},'native-recovery-control-not-admitted',15_000);
     if(action==='restart-session'){await h.wait(()=>{const c=h.queue.qaControls?.read(h.sessionId);if(c?.phase==='failed'||c?.phase==='unknown')throw new NativeQualificationBlocked('native-restart-'+c.phase);return c?.phase==='settled';},'native-restart-native-receipt-unavailable');assert.equal(h.evidence.processes.length,3);await h.recover('retry-delivery');}
     await h.wait(async()=>(await h.record())?.delivery?.state===(action==='skip-delivery'?'skipped':'completed'),'native-explicit-recovery-not-completed');
     const count=action==='skip-delivery'?3:action==='restart-session'?5:4;await h.wait(()=>h.evidence.processes.length===count&&h.evidence.processes.every((p:any)=>p.state==='departed')&&h.evidence.requests.at(-1)?.terminalOk===true,'native-recovery-marker-not-closed');
     const latest=(await h.record())!;assert.equal(sha(JSON.stringify(latest.terminal)),immutable);
     const last=h.evidence.requests.at(-1),destinationId=last.resume.nativeSessionId;
     if(action==='skip-delivery'){assert.equal(destinationId,originalId);assert.equal(receipt(h,latest,originalId),baseline);}
     else {if(action==='restart-session')assert.notEqual(destinationId,originalId);else assert.equal(destinationId,originalId);assert.equal(receipt(h,latest,destinationId,marker),action==='restart-session'?1:baseline+1);}
     assert.ok(!(h.evidence.failures??[]).some((f:any)=>f.failureClass!=='provider-failed'),'no auth/quota/capability failure may masquerade as intentional Stop');
     h.evidence.matrixAssertions={action,ownedStop:true,liveReattach:true,explicitRecovery:true,immutableTerminalHash:immutable,priorExternalAcceptances:baseline,remoteExactlyOnceClaim:false};
    }
    assert.equal(h.evidence.decisions.length,0,'Q&A cannot grant tool/workflow permission');
   }finally{await h.close();}
  }
  // Actual manual permission denial is qualified separately from any Q&A action.
  // Record native turn-ended denial separately from an in-turn host decision.
  const opts=options('independent-permission'),h=await nativeQualificationHarness(opts);
  try{await h.denyNativePermissionProbe();const id=h.evidence.events.filter((e:any)=>e.kind==='done'&&e.nativeSessionId).at(-1)?.nativeSessionId;if(!id)throw new NativeQualificationBlocked('native-permission-session-unavailable');const receipt=nativeUsers(id,h.evidence.permissionProbe.expectedCommandHash);h.evidence.permissionProbe.nativeFileHash=receipt.fileHash;h.evidence.permissionProbe.models=receipt.models;h.evidence.permissionProbe.policyHashes=receipt.policies;h.evidence.permissionProbe.policyTypes=receipt.policyTypes;if(provider==='codex'){assert.ok(receipt.policyTypes.some(t=>t==='read-only'||t==='workspace-write'),'actual Codex policy remains independently restrictive; no builtin tool allowlist is claimed');assert.equal(receipt.permission?.attempts,1,'one exact native diagnostic command');assert.equal(receipt.permission?.denials,1,'paired native exit77 denial');h.evidence.permissionProbe.nativeTranscriptPermission=receipt.permission;h.evidence.permissionProbe.mechanism='observed-native-policy-denial';}}finally{await h.close();}
 });
}

}

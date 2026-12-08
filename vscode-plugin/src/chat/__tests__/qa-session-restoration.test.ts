import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { QaRequestV1 } from '../../../../src/shared/chat-qa.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { createChatPanelHost, type ChatPanelChannel } from '../chat-panel.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import type { ProviderRegistry } from '../cli-adapter.js';
import { qaSessionPanelFixture, qaWait } from './qa-session-panel-fixture.js';
import { qaScope, qaPending } from './qa-session-fixture.js';
const latest=(f:Awaited<ReturnType<typeof qaSessionPanelFixture>>)=>f.posted.findLast(m=>m.payload.type==='qa-state')?.payload.projection;
const pause=()=>new Promise(r=>setTimeout(r,40));

test('normal chat restoration binds saved Q&A drafts under a fresh owned view',async()=>{
 const seed=qaPending(),request={...seed.request,questions:[...seed.request.questions,{id:'notes',title:'Notes',prompt:'Optional',required:false,type:'text' as const}]};
 const record={...seed,request,identity:{...seed.identity,requestHash:createHash('sha256').update(QaRequestV1.canonical(request)).digest('hex')}};
 const f=await qaSessionPanelFixture({rows:230,record});try{
  await qaWait(()=>latest(f)?.editable===true,'native editable restore');const first=latest(f);
  assert.equal(f.posted.filter(m=>m.payload.type==='qa-history-notice').length,0,'empty initial draft is legacy, not missing Q&A');
  f.send({type:'qa-draft',target:first.target,expectedRevision:first.record.revision,editId:'saved-answer',questionId:'q',answer:{questionId:'q',value:{type:'boolean',value:false}},activeQuestionId:'notes'});
  await qaWait(()=>f.posted.some(m=>m.payload.type==='qa-ack'&&m.payload.editId==='saved-answer'),'durable draft ack');
  const saved=await f.port.read(f.identity);assert.equal(saved?.draft.activeQuestionId,'notes');assert.deepEqual(saved?.draft.answers,[{questionId:'q',value:{type:'boolean',value:false}}]);
  f.send({type:'ready',targetedActions:true});await qaWait(()=>latest(f)?.target.viewGeneration>first.target.viewGeneration&&latest(f)?.editable===true,'reload owned view');
  const fresh=latest(f);assert.deepEqual(fresh.record.draft,saved?.draft);
  f.send({type:'qa-draft',target:first.target,expectedRevision:fresh.record.revision,editId:'stale-view',questionId:'q',answer:{questionId:'q',value:{type:'boolean',value:true}},activeQuestionId:'q'});await pause();assert.deepEqual(await f.port.read(f.identity),saved);
  f.send({type:'new-chat',provider:'codex'});await pause();assert.equal(f.posted.filter(m=>m.payload.type==='qa-history-notice').length,0);f.send({type:'open-chat',chatId:qaScope.sessionId});await qaWait(()=>latest(f)?.target.viewGeneration>fresh.target.viewGeneration&&latest(f)?.editable===true,'switch back');assert.deepEqual(latest(f).record.draft,saved?.draft);
  // Fresh independent file-store + normal host: no daemon state participates.
  const cold=createFileChatSessionStore({root:f.root,lockRoot:f.dir+'/locks',repoKey:qaScope.repoKey}),messages:any[]=[];let listener:((m:unknown)=>void)|undefined;
  const channel:ChatPanelChannel={setHtml(){},postMessage(m){messages.push(m);},onMessage(fn){listener=fn;},onDidDispose(){},reveal(){},dispose(){}};
  const providers:ProviderRegistry={available:['codex'],get:()=>{throw new Error('Restore cannot invoke a provider');}};
  const host=createChatPanelHost({createPanel:()=>channel,store:cold,providers,qaRepoKey:qaScope.repoKey,cwd:()=>'/repo',deriveTitle:async()=>undefined});
  try{host.open();listener?.({v:1,payload:{type:'open-chat',chatId:qaScope.sessionId}});await qaWait(()=>messages.some(m=>m.payload.type==='qa-state'&&m.payload.projection.editable),'fresh host native restore');assert.deepEqual(messages.findLast(m=>m.payload.type==='qa-state').payload.projection.record.draft,saved?.draft);}finally{host.dispose();}
  assert.equal(f.runs,0);assert.equal(f.decisions,0);
 }finally{f.close();}
 // A delayed bind completes after switching away: it cannot mount or obtain a writable view.
 let release!:()=>void,started=false;const wait=new Promise<void>(r=>{release=r;});
 const delayed=await qaSessionPanelFixture({adapt:store=>({...store,qa:{...store.qa!,async bind(context){started=true;await wait;return store.qa!.bind!(context);}}})});try{
  await qaWait(()=>started,'bind entered');const oldGeneration=delayed.generation;delayed.send({type:'new-chat',provider:'codex'});release();await pause();assert.ok(delayed.generation>oldGeneration);assert.equal(delayed.posted.filter(m=>m.payload.type==='qa-state'&&m.payload.projection.target.viewGeneration===oldGeneration).length,0);
  assert.equal((await delayed.port.read(delayed.identity))?.revision,1);
 }finally{release();delayed.close();}
});

test('restored outcomes stay fixed and follow-up corrections enter the ordinary message path',async()=>{
 for(const kind of ['submitted','rejected','cancelled'] as const){
  const f=await qaSessionPanelFixture();try{
   await qaWait(()=>latest(f)?.editable===true,'pending restore');const p=latest(f),outcome=kind==='submitted'?{kind,answers:[{questionId:'q',value:{type:'boolean',value:true}}],omittedQuestionIds:[]}:{kind,feedback:'User feedback'};
   f.send({type:'qa-resolve',target:p.target,expectedRevision:p.record.revision,resolutionId:'terminal-'+kind,outcome});await qaWait(()=>latest(f)?.record.phase==='resolved','durable terminal');const terminal=await f.port.read(f.identity);
   f.send({type:'ready'});await qaWait(()=>latest(f)?.target.viewGeneration>p.target.viewGeneration,'terminal reload');assert.equal(latest(f).editable,false);assert.deepEqual(latest(f).record.terminal,terminal?.terminal);assert.equal(f.runs,0);
   f.send({type:'qa-resolve',target:latest(f).target,expectedRevision:terminal!.revision,resolutionId:'replacement',outcome:{kind:'cancelled'}});await pause();assert.deepEqual(await f.port.read(f.identity),terminal);
   // An explicit correction is an ordinary turn. S004 will own serial queue barriers.
   f.send({type:'submit-turn',text:'Correction: change my earlier answer.'});await qaWait(()=>f.runs===1,'ordinary correction turn');await qaWait(()=>f.store.get(qaScope.sessionId)?.transcript.some(r=>r.role==='user'&&r.text==='Correction: change my earlier answer.')===true,'separate correction row');assert.deepEqual((await f.port.read(f.identity))?.terminal,terminal?.terminal);assert.equal(f.decisions,0);
  }finally{f.close();}
 }
});

test('storage-only integration cannot enable authoring provider delivery or permissions',async()=>{
 const f=await qaSessionPanelFixture();try{
  await qaWait(()=>latest(f)?.editable===true,'saved group restore');const before=readFileSync(f.paths.head,'utf8'),p=latest(f);
  for(const type of ['qa-request-candidate','qa-admit','qa-activate','qa-delivery-transition','permission-decision','selection-decision'])f.send({type,target:p.target,request:p.record.request,requestId:'forged',decision:'approve',selected:['q']});await pause();assert.equal(readFileSync(f.paths.head,'utf8'),before);assert.equal(f.runs,0);assert.equal(f.decisions,0);
  const raw=JSON.parse(before);raw.qaState.minimumQaReader=2;writeFileSync(f.paths.head,JSON.stringify(raw));const unknown=readFileSync(f.paths.head,'utf8');f.send({type:'ready'});await qaWait(()=>latest(f)?.target.viewGeneration>p.target.viewGeneration,'unsupported reload');assert.equal(latest(f).editable,false);assert.equal(latest(f).issues[0].code,'snapshot-only');
  f.send({type:'qa-resolve',target:latest(f).target,expectedRevision:0,resolutionId:'cannot-write',outcome:{kind:'cancelled'}});await pause();assert.equal(readFileSync(f.paths.head,'utf8'),unknown);assert.equal(f.runs,0);assert.equal(f.decisions,0);
 }finally{f.close();}
});

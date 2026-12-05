import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { ScratchDocumentController, scratchDigest } from '../scratch-editor-provider.js';
import { ScratchRecoveryStore } from '../scratch-editor-recovery.js';
import { ScratchRendererState } from '../scratch-editor-state.js';
import { createScratchHostValidator } from '../scratch-validation-host.js';
import { scratchHostWorkerBytes } from './fixtures/scratch-host-worker-bundle.js';
import { parseScratchJournalFrame,type ScratchJournalHeader, type ScratchJournalFrame, type ScratchJournalCheckpoint } from '../scratch-pending-journal.js';
import { parseScratchEditorMessage, type ScratchHostToEditor, type ScratchDraftProposal } from '../scratch-editor-protocol.js';
const gate=()=>{let resolve!:()=>void;return{promise:new Promise<void>(r=>resolve=r),resolve:()=>resolve()};};
async function until(check:()=>boolean){const end=Date.now()+5000;while(!check()){assert.ok(Date.now()<end,'controller checkpoint');await new Promise(r=>setTimeout(r,5));}}
async function fixture(options:{appendGate?:Promise<void>;applyGate?:Promise<void>;dropReceipt?:boolean;admitGate?:Promise<void>;ackDeliveryGate?:Promise<void>;beginGate?:Promise<void>}={}){
 const dir=await mkdtemp(join(tmpdir(),'scratch-native-pending-')),uri=pathToFileURL(join(dir,'note.md')).href;
 const store=new ScratchRecoveryStore(join(dir,'recovery'),{windowSessionId:'window'});
 const worker=join(dir,'host.cjs');await writeFile(worker,await scratchHostWorkerBytes());const validator=createScratchHostValidator(worker);await validator.client.ready;
 let document={version:1,markdown:'A\n'},reads=0,applies=0,applying=false,validating=false;
 const messages:ScratchHostToEditor[]=[],drafts:ScratchDraftProposal[]=[],warnings:string[]=[];
 const state=new ScratchRendererState('pane',{...document,digest:scratchDigest(document.markdown)},d=>drafts.push(d));
 const controller=new ScratchDocumentController({read:()=>{reads++;return document;},retainDraft:d=>store.retain(uri,d),draftApplied:async d=>{await store.clearApplied(uri,d);},validation:validator.client,
  journal:{documentUri:uri,windowSessionId:'window',begin:async h=>{if(options.beginGate)await options.beginGate;return store.beginJournal(h);},append:async f=>{if(options.appendGate)await options.appendGate;return store.appendJournal(f);},release:h=>store.releaseJournal(h),clear:(h,c,owns)=>store.clearAppliedJournal(h,c,owns)},
  admit:async(source,draft,base,identity)=>{validating=true;if(options.admitGate)await options.admitGate;return validator.client.run({source,draft,baseKey:`${base.version}:${base.digest}`,identity});},warn:m=>warnings.push(m),
  applyEdit:async edit=>{applying=true;if(options.applyGate)await options.applyGate;applies++;document={version:document.version+1,markdown:document.markdown.slice(0,edit.start)+edit.text+document.markdown.slice(edit.end)};controller.documentChanged();return true;}});
 controller.addPane('pane',async m=>{messages.push(m);if(m.type==='journal-receipt'){state.receipt(m);return !options.dropReceipt;}state.receive(m);if(m.type==='apply-ack'&&options.ackDeliveryGate)await options.ackDeliveryGate;},false);
 const header:ScratchJournalHeader={type:'journal-open',schemaVersion:2,documentUri:uri,windowSessionId:'window',paneSessionId:'pane',epoch:'epoch',codecFingerprint:'f'.repeat(64),baseVersion:1,baseDigest:scratchDigest(document.markdown),markdown:document.markdown,startSeq:0};
 const identity=()=>{const{type:_,markdown:__,startSeq:___,...identity}=header;return identity;};
 const frame=(sequence:number):ScratchJournalFrame=>({...identity(),type:'journal-frame',fromSeq:sequence-1,toSeq:sequence,editId:`edit_${sequence}`,steps:[{stepType:'replace',from:1,to:1,slice:{content:[{type:'text',text:'x'}]}}]});
 const checkpoint=(sequence:number):ScratchJournalCheckpoint=>({...identity(),type:'journal-checkpoint',draftSeq:sequence,editId:`edit_${sequence}`,admissionVersion:document.version,admissionDigest:scratchDigest(document.markdown)});
 const open=async()=>{await controller.receive('pane',{type:'journal-negotiate',schemaVersion:2,paneSessionId:'pane',codecFingerprint:header.codecFingerprint});state.beginPendingEpoch(header);await controller.receive('pane',header);};
 const reserve=(sequence:number,doc:object)=>{const f=frame(sequence);state.reserve(f,doc);return controller.receive('pane',f);};
 const postDraft=(draft:ScratchDraftProposal)=>controller.receive('pane',{type:'journal-draft',paneSessionId:'pane',checkpoint:checkpoint(draft.draftSeq),draft});
 return{controller,state,store,recoveryPath:join(dir,'recovery'),header,frame,checkpoint,open,reserve,postDraft,drafts,messages,warnings,get document(){return document;},get reads(){return reads;},get applying(){return applying;},get validating(){return validating;},get applies(){return applies;},external:()=>{document={version:document.version+1,markdown:'External\n'};controller.documentChanged();},close:async()=>{await controller.dispose();await validator.dispose();await rm(dir,{recursive:true,force:true});}};
}

test('ScratchNativePendingOwnership: reserved edits and detached durable writes remain pending without full source reads',async()=>{
 const storage=gate(),f=await fixture({appendGate:storage.promise});try{
  await f.open();const reads=f.reads,jobs=[];
  for(let i=1;i<=20;i++)jobs.push(f.reserve(i,{sequence:i}));
  assert.equal(f.controller.hasPending,true);assert.equal(f.controller.latestSequence('pane'),20);assert.equal(f.state.hasPending,true);assert.equal(f.state.compiledMarkdown,undefined);assert.equal(f.reads,reads,'no full native source reads or hashes per frame');assert.equal(f.applies,0);
  f.controller.removePane('pane');assert.equal(f.controller.hasPending,true,'admitted IO still pending after detach');storage.resolve();await Promise.all(jobs);await f.controller.flush();
  const recovered=await new ScratchRecoveryStore(f.recoveryPath).listJournals(f.header.documentUri);
  assert.equal(recovered.records[0]?.durableThroughSeq,20);assert.equal(recovered.records[0]?.frames.length,20);assert.equal(f.controller.hasPending,true,'detached uncompiled edits remain pending after IO');assert.equal(f.applies,0);assert.equal(f.messages.some(m=>m.type==='apply-ack'),false);
 }finally{storage.resolve();await f.close();}
});

test('ScratchPendingJournalIdentity: native panes reject foreign identity gaps stale checkpoints and mixed capture protocols',async()=>{
 const f=await fixture();try{
  await f.open();
  for(const [key,value]of Object.entries({documentUri:'file:///other.md',windowSessionId:'other',paneSessionId:'other',epoch:'other',codecFingerprint:'a'.repeat(64),baseVersion:2,baseDigest:'a'.repeat(64),fromSeq:1,toSeq:2})){
   const bad={...f.frame(1),[key]:value};await assert.rejects(f.controller.receive('pane',bad),undefined,key);
  }
  assert.equal(f.controller.latestSequence('pane'),0);await f.reserve(1,{});
  const d:ScratchDraftProposal={type:'draft',paneSessionId:'pane',draftSeq:1,editId:'edit_1',baseVersion:1,baseDigest:f.header.baseDigest,markdown:'xA\n',apply:false};
  await assert.rejects(f.controller.receive('pane',d),/checkpoint/);
  await assert.rejects(f.controller.receive('pane',{type:'journal-draft',paneSessionId:'pane',draft:d,checkpoint:{...f.checkpoint(1),epoch:'foreign'}}),/checkpoint/);
  await assert.rejects(f.controller.receive('pane',{type:'journal-draft',paneSessionId:'pane',draft:d,checkpoint:{...f.checkpoint(1),admissionVersion:2}}));
  assert.equal(parseScratchEditorMessage({type:'journal-draft',paneSessionId:'pane',draft:{...d,extra:1},checkpoint:f.checkpoint(1)}),undefined);
  await assert.rejects(f.controller.receive('pane',{...f.header,epoch:'reset',startSeq:1}),/unapplied/);
  assert.equal(f.controller.hasPending,true);assert.equal(f.applies,0);
 }finally{await f.close();}
});

test('native exact journal checkpoints retain original history across an older apply ack and clear only a closed fully applied epoch',async()=>{
 const applying=gate(),f=await fixture({applyGate:applying.promise});try{
  await f.open();const doc1={};await f.reserve(1,doc1);assert.equal(f.state.checkpoint(f.checkpoint(1),doc1,'xA\n'),true);await f.postDraft(f.drafts.shift()!);
  assert.equal(f.applies,0);assert.equal(f.state.authorize(1,1,f.header.baseDigest,scratchDigest('xA\n')),true);await f.postDraft(f.drafts.shift()!);await until(()=>f.applying);
  const doc2={};await f.reserve(2,doc2);applying.resolve();await f.controller.flush();
  assert.equal(f.document.markdown,'xA\n');assert.equal(f.controller.hasPending,true);assert.equal(f.state.hasPending,true);assert.equal(f.state.compiledMarkdown,undefined);assert.equal(f.state.snapshot.version,2);
  const retained=await f.store.listJournals(f.header.documentUri);assert.equal(retained.records[0]?.frames.length,2);assert.equal(retained.records[0]?.header.baseVersion,1);
  await assert.rejects(f.postDraft({type:'draft',paneSessionId:'pane',draftSeq:1,editId:'edit_1',baseVersion:2,baseDigest:scratchDigest('xA\n'),markdown:'xA\n',apply:true}),/checkpoint/);
  assert.equal(f.state.checkpoint(f.checkpoint(2),doc2,'xxA\n'),true);await f.postDraft(f.drafts.shift()!);assert.equal(f.state.authorize(2,2,scratchDigest('xA\n'),scratchDigest('xxA\n')),true);await f.postDraft(f.drafts.shift()!);await f.controller.flush();
  assert.equal(f.document.markdown,'xxA\n');assert.equal(f.state.hasPending,false);assert.equal(f.controller.hasPending,false);assert.equal(f.applies,2);
  const next={...f.header,epoch:'next_epoch',startSeq:2,baseVersion:3,baseDigest:scratchDigest(f.document.markdown),markdown:f.document.markdown};
  f.state.beginPendingEpoch(next);await f.controller.receive('pane',next);
  const after=await f.store.listJournals(f.header.documentUri);assert.equal(after.records.length,1);assert.equal(after.records[0]?.header.epoch,'next_epoch');assert.equal(after.records[0]?.frames.length,0);
  // Native Undo/external replacement can close a clean, empty epoch. Its
  // previous applied checkpoint belongs to another stream and cannot clear it.
  f.external();const refreshed={...next,epoch:'external_epoch',baseVersion:f.document.version,baseDigest:scratchDigest(f.document.markdown),markdown:f.document.markdown};
  f.state.beginPendingEpoch(refreshed);await f.controller.receive('pane',refreshed);
  assert.equal(f.controller.conflicted,false);assert.equal(f.state.conflicted,false);assert.deepEqual(f.warnings,[]);
  const refreshRecords=await f.store.listJournals(f.header.documentUri);assert.equal(refreshRecords.problems.length,0);assert.ok(refreshRecords.records.some(record=>record.header.epoch==='external_epoch'));
  assert.ok(refreshRecords.records.every(record=>record.frames.length===0));
  assert.equal(f.messages.filter(m=>m.type==='apply-ack').length,2);assert.ok(f.messages.filter(m=>m.type==='journal-receipt').length>=3);
 }finally{applying.resolve();await f.close();}
});

test('native source races and dropped durable receipts freeze uncompiled edits without source application',async()=>{
 for(const dropped of [false,true]){const f=await fixture({dropReceipt:dropped});try{
  if(dropped){await assert.rejects(f.open(),/delivered/);assert.equal(f.controller.hasPending,false);continue;}
  await f.open();await f.reserve(1,{});f.external();assert.equal(f.controller.conflicted,true);assert.equal(f.controller.hasPending,true);assert.equal(f.state.conflicted,true);assert.equal(f.applies,0);assert.equal((await f.store.listJournals(f.header.documentUri)).records[0]?.frames.length,1);
 }finally{await f.close();}}
});


test('new uncompiled reservation supersedes older independent native proof without freezing or applying obsolete text',async()=>{
 const proof=gate(),f=await fixture({admitGate:proof.promise});try{
  await f.open();const doc={};await f.reserve(1,doc);assert.equal(f.state.checkpoint(f.checkpoint(1),doc,'xA\n'),true);await f.postDraft(f.drafts.shift()!);
  assert.equal(f.state.authorize(1,1,f.header.baseDigest,scratchDigest('xA\n')),true);await f.postDraft(f.drafts.shift()!);await until(()=>f.validating);
  await f.reserve(2,{});proof.resolve();await f.controller.flush();
  assert.equal(f.document.markdown,'A\n');assert.equal(f.applies,0);assert.equal(f.controller.hasPending,true);assert.equal(f.state.hasPending,true);assert.equal(f.state.conflicted,false);
  assert.ok(f.messages.some(m=>m.type==='admission-superseded'&&m.draftSeq===1));
  assert.equal((await f.store.listJournals(f.header.documentUri)).records[0]?.durableThroughSeq,2);
 }finally{proof.resolve();await f.close();}
});


test('ScratchExplicitFlush: native captured actions refuse immediately when newer uncompiled edits replace their sequence',async()=>{
 const f=await fixture();try{
  await f.open();await f.reserve(1,{});
  const captured=f.controller.waitForSequence('pane',1),refused=assert.rejects(captured,/changed/);
  await f.reserve(2,{});await refused;
  assert.equal(f.applies,0);assert.equal(f.controller.hasPending,true);assert.equal(f.state.compiledMarkdown,undefined);
 }finally{await f.close();}
});

test('ScratchNativePendingOwnership: rollover frames reserve immediately behind a delivered acknowledgement and persist after detach',async()=>{
 const delivery=gate(),f=await fixture({ackDeliveryGate:delivery.promise});
 try{
  await f.open();const doc1={};await f.reserve(1,doc1);assert.equal(f.state.checkpoint(f.checkpoint(1),doc1,'xA\n'),true);await f.postDraft(f.drafts.shift()!);
  assert.equal(f.state.authorize(1,1,f.header.baseDigest,scratchDigest('xA\n')),true);await f.postDraft(f.drafts.shift()!);await until(()=>!f.state.hasPending);
  assert.equal(f.document.markdown,'xA\n');
  const next={...f.header,epoch:'queued_epoch',startSeq:1,baseVersion:2,baseDigest:scratchDigest(f.document.markdown),markdown:f.document.markdown};f.state.beginPendingEpoch(next);
  const opening=f.controller.receive('pane',next),{type:_type,markdown:_markdown,startSeq:_startSeq,...identity}=next;
  const frame:ScratchJournalFrame={...identity,type:'journal-frame',fromSeq:1,toSeq:2,editId:'edit_2',steps:[{stepType:'replace',from:1,to:1,slice:{content:[{type:'text',text:'x'}]}}]};
  f.state.reserve(frame,{});const saved=f.controller.receive('pane',frame),duplicate=f.controller.receive('pane',frame);
  assert.equal(f.controller.latestSequence('pane'),2,'opening-epoch reservation is synchronous');assert.equal(f.controller.hasPending,true);assert.equal(f.applies,1);
  await assert.rejects(f.controller.receive('pane',{...frame,fromSeq:3,toSeq:4,editId:'edit_4'}),/gap/);
  f.controller.removePane('pane');delivery.resolve();await Promise.all([opening,saved,duplicate]);await f.controller.flush();
  const recovered=await new ScratchRecoveryStore(f.recoveryPath).listJournals(f.header.documentUri),record=recovered.records.find(r=>r.header.epoch==='queued_epoch');
  assert.equal(recovered.problems.length,0);assert.ok(record);assert.equal(record.header.markdown,'xA\n');assert.equal(record.durableThroughSeq,2);assert.equal(record.frames.length,1,'duplicate queued frame is inert');assert.deepEqual(record.frames[0],parseScratchJournalFrame(frame));
  assert.equal(f.document.markdown,'xA\n','uncompiled queued edit never applies');assert.equal(f.controller.hasPending,true,'detached queued text stays pending');
 }finally{delivery.resolve();await f.close();}
});

test('opening base IO and queued frames drain before controller disposal releases their recovery ownership',async()=>{
 const storage=gate(),f=await fixture({beginGate:storage.promise});
 try{
  await f.controller.receive('pane',{type:'journal-negotiate',schemaVersion:2,paneSessionId:'pane',codecFingerprint:f.header.codecFingerprint});f.state.beginPendingEpoch(f.header);
  const opening=f.controller.receive('pane',f.header),frame=f.frame(1);f.state.reserve(frame,{});const saved=f.controller.receive('pane',frame);
  assert.equal(f.controller.latestSequence('pane'),1);assert.equal(f.controller.hasPending,true);let disposed=false;
  const closing=f.controller.dispose().then(()=>{disposed=true;});await Promise.resolve();assert.equal(disposed,false,'disposal owns unfinished base and frame IO');storage.resolve();await Promise.all([opening,saved,closing]);
  const recovered=await new ScratchRecoveryStore(f.recoveryPath).listJournals(f.header.documentUri);assert.equal(recovered.problems.length,0);assert.equal(recovered.records[0]?.durableThroughSeq,1);assert.equal(recovered.records[0]?.frames.length,1);assert.equal(f.document.markdown,'A\n');assert.equal(f.applies,0);
 }finally{storage.resolve();await f.close();}
});

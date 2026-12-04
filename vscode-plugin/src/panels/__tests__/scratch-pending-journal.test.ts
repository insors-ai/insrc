import test from 'node:test';
import assert from 'node:assert/strict';
import { ScratchPendingJournal, SCRATCH_JOURNAL_BYTES, SCRATCH_JOURNAL_STEPS, parseScratchJournalHeader, parseScratchJournalFrame, parseScratchJournalReceipt, parseScratchJournalCapability, parseScratchJournalCheckpoint, type ScratchJournalHeader } from '../scratch-pending-journal.js';
import { ScratchRendererState } from '../scratch-editor-state.js';
import { parseScratchEditorMessage, SCRATCH_MESSAGE_BYTES, SCRATCH_NOTE_BYTES, scratchEditId, scratchUtf8Bytes, type ScratchDraftProposal } from '../scratch-editor-protocol.js';
const base = { version: 1, digest: 'a'.repeat(64), markdown: '# Note\n' };
const header: ScratchJournalHeader = { type:'journal-open', schemaVersion:2,documentUri:'file:///tmp/note.md',windowSessionId:'window_1',paneSessionId:'pane_1',epoch:'epoch_1',codecFingerprint:'b'.repeat(64),baseVersion:base.version,baseDigest:base.digest,startSeq:0,markdown:base.markdown };
const identity = () => { const { type:_,startSeq:__,markdown:___,...identity } = header; return identity; };
const frame = (toSeq=1, text='text') => ({ ...identity(),type:'journal-frame' as const,fromSeq:toSeq-1,toSeq,editId:scratchEditId(toSeq),steps:[{stepType:'replace',from:1,to:1,slice:{content:[{type:'text',text}]}}] });
const checkpoint = (draftSeq:number,admissionVersion=1,admissionDigest=base.digest) => ({...identity(),type:'journal-checkpoint',admissionVersion,admissionDigest,draftSeq,editId:scratchEditId(draftSeq)});
const ack = (draft:ScratchDraftProposal, version=2) => ({type:'apply-ack',paneSessionId:header.paneSessionId,draftSeq:draft.draftSeq,editId:draft.editId,version,digest:'c'.repeat(64),markdown:draft.markdown});

test('ScratchPendingJournalIdentity: exact stream identity contiguous immutable frames and capability versions stay recovery-only',()=>{
 const journal=new ScratchPendingJournal(header), first=frame();
 assert.equal(journal.admit(first),'accepted');first.steps[0]!.slice.content[0]!.text='mutated caller';
 assert.equal(journal.admit(frame()),'duplicate');
 assert.throws(()=>journal.admit(frame(1,'different')),/duplicate/);
 assert.throws(()=>journal.admit(frame(3)),/gap/);assert.equal(journal.throughSeq,1);
 for(const [key,value] of Object.entries({...identity(),schemaVersion:3,documentUri:'file:///tmp/other.md',windowSessionId:'foreign_window',paneSessionId:'foreign_pane',epoch:'foreign_epoch',codecFingerprint:'d'.repeat(64),baseVersion:2,baseDigest:'e'.repeat(64)}))assert.throws(()=>journal.admit({...frame(2),[key]:value}),key);
 const {epoch:_,baseVersion:__,baseDigest:___,...cap}=identity();
 assert.ok(parseScratchJournalCapability({...cap,type:'journal-capability'}));
 assert.equal(parseScratchJournalCapability({...cap,type:'journal-capability',schemaVersion:3}),undefined);
 assert.equal(parseScratchJournalFrame({...frame(),apply:true}),undefined);
 assert.equal(parseScratchEditorMessage(frame())?.type,'journal-frame','negotiated bridge recognizes recovery frames without treating them as drafts');
 assert.equal(parseScratchEditorMessage({...frame(),apply:true}),undefined,'a journal frame never carries apply authority');
 assert.ok(parseScratchJournalCheckpoint(checkpoint(1)));assert.equal(parseScratchJournalCheckpoint({...checkpoint(1),editId:'foreign'}),undefined);
 assert.ok(parseScratchJournalReceipt({...identity(),type:'journal-receipt',durableThroughSeq:1}));
 assert.equal(parseScratchJournalReceipt({...identity(),type:'journal-receipt',durableThroughSeq:1,apply:true}),undefined);
 assert.ok(Object.isFrozen(journal.header));assert.ok(Object.isFrozen(journal.getFrame(1)?.steps));
});

test('ScratchPendingJournalIdentity: old proof receipt and apply ack cannot clean or overwrite an uncompiled reserved Doc',()=>{
 const posts:ScratchDraftProposal[]=[],state=new ScratchRendererState(header.paneSessionId,base,draft=>posts.push(draft));
 state.beginPendingEpoch(header);const doc1=Object.freeze({id:1}),doc2=Object.freeze({id:2});
 assert.equal(state.reserve(frame(),doc1),1);assert.equal(state.hasPending,true);assert.equal(state.compiledMarkdown,undefined);assert.equal(posts.length,0);
 assert.equal(state.canStage('legacy'),false);assert.throws(()=>state.stage('legacy'),/mix/);
 assert.equal(state.authorize(1,1,base.digest),false,'no proof can authorize before checkpoint');
 assert.equal(state.checkpoint(checkpoint(1),doc2,'wrong doc'),false);
 assert.equal(state.checkpoint(checkpoint(1),doc1,'# First\n'),true);assert.equal(state.draftSeq,1);assert.equal(posts.length,1);assert.equal(state.checkpoint(checkpoint(1),doc1,'# Different\n'),false);assert.equal(state.checkpoint(checkpoint(1),doc1,'# First\n'),true);assert.equal(posts.length,1);assert.equal(posts[0]!.apply,false);
 assert.equal(state.validating(1,1,base.digest),true);assert.equal(state.authorize(1,1,base.digest,'c'.repeat(64)),true);const old=posts.at(-1)!;
 state.reserve(frame(2),doc2);assert.equal(state.checkpoint(checkpoint(1),doc1,'late compilation'),false);assert.equal(state.authorize(1,1,base.digest),false);
 assert.equal(state.receipt({...identity(),type:'journal-receipt',durableThroughSeq:3}),false);assert.equal(state.receipt({...identity(),type:'journal-receipt',durableThroughSeq:1}),true);
 assert.equal(state.hasPending,true);assert.equal(state.pendingDoc,doc2);assert.equal(state.compiledMarkdown,undefined);
 assert.deepEqual(state.receive(ack(old)),{revalidate:true});assert.equal(state.snapshot.version,2);assert.equal(state.pendingDoc,doc2);assert.equal(state.hasPending,true);assert.equal(state.compiledMarkdown,undefined);
 assert.deepEqual(state.receive(ack(old)),{});assert.equal(state.receipt({...identity(),type:'journal-receipt',durableThroughSeq:0}),false);
 assert.equal(state.checkpoint(checkpoint(2),doc2,'# Second\n'),false,'old admission base cannot fill current checkpoint');assert.equal(state.checkpoint(checkpoint(2,2,'c'.repeat(64)),doc2,'# Second\n'),true);assert.equal(state.draftSeq,2);assert.equal(posts.at(-1)!.baseVersion,2);
 assert.equal(state.authorize(2,2,'c'.repeat(64)),true);state.receive(ack(posts.at(-1)!,3));assert.equal(state.hasPending,false);assert.equal(state.compiledMarkdown,'# Second\n');
 assert.equal(state.journalHeader?.markdown,base.markdown,'original base retained until an explicit new clean epoch');
});

test('ScratchPendingJournalIdentity: reserved source conflict freezes local candidate and legacy staging remains supported',()=>{
 const state=new ScratchRendererState(header.paneSessionId,base,()=>{}),doc=Object.freeze({id:1});state.beginPendingEpoch(header);state.reserve(frame(),doc);
 assert.match(state.receive({type:'document-state',paneSessionId:header.paneSessionId,version:2,digest:'f'.repeat(64),markdown:'foreign',locked:false}).conflict!,/Source changed/);
 assert.equal(state.pendingDoc,doc);assert.equal(state.hasPending,true);assert.equal(state.compiledMarkdown,undefined);assert.equal(state.checkpoint(checkpoint(1),doc,'local'),false);assert.throws(()=>state.reserve(frame(2),{}));
 const clean=new ScratchRendererState(header.paneSessionId,base,()=>{});clean.beginPendingEpoch(header);clean.receive({type:'document-state',paneSessionId:header.paneSessionId,version:2,digest:'f'.repeat(64),markdown:'new source',locked:false});assert.throws(()=>clean.reserve(frame(),{}),/unavailable/);assert.equal(clean.canStage('legacy'),false,'source replacement cannot fall back to a mixed v1 epoch');
 const drafts:ScratchDraftProposal[]=[],legacy=new ScratchRendererState(header.paneSessionId,base,d=>drafts.push(d));assert.ok(legacy.canStage('legacy'));legacy.stage('legacy');assert.equal(legacy.compiledMarkdown,'legacy');assert.ok(parseScratchEditorMessage(drafts[0]));
 assert.throws(()=>legacy.beginPendingEpoch(header),/pending/);assert.throws(()=>new ScratchRendererState(header.paneSessionId,base,()=>{}).beginPendingEpoch({...header,markdown:'foreign'}),/base/);
});

test('ScratchPendingJournalBounds: note frame epoch step-count depth and malformed JSON refuse before admission',()=>{
 assert.ok(parseScratchJournalHeader({...header,markdown:'x'.repeat(SCRATCH_NOTE_BYTES)}));assert.equal(parseScratchJournalHeader({...header,markdown:'x'.repeat(SCRATCH_NOTE_BYTES+1)}),undefined);
 const small=frame().steps[0]!;assert.ok(parseScratchJournalFrame({...frame(),steps:Array.from({length:SCRATCH_JOURNAL_STEPS},()=>small)}));assert.equal(parseScratchJournalFrame({...frame(),steps:Array.from({length:SCRATCH_JOURNAL_STEPS+1},()=>small)}),undefined);
 for(const value of [{...frame(),steps:[]},{...frame(),steps:[{stepType:'execute',command:'bad'}]},{...frame(),steps:[{...small,extra:true}]},{...frame(),steps:[{stepType:'replace',from:4,to:1}]},{...frame(),steps:[{stepType:'attr',pos:1,attr:'x',value:Infinity}]}])assert.equal(parseScratchJournalFrame(value),undefined);
 const nested=(depth:number):unknown=>{let value:unknown='x';for(let i=0;i<depth;i++)value={nested:value};return value;};
 assert.ok(parseScratchJournalFrame({...frame(),steps:[{stepType:'attr',pos:1,attr:'x',value:nested(50)}]}));assert.equal(parseScratchJournalFrame({...frame(),steps:[{stepType:'attr',pos:1,attr:'x',value:nested(65)}]}),undefined);
 const cyclic:any={};cyclic.self=cyclic;assert.equal(parseScratchJournalFrame({...frame(),steps:[{stepType:'attr',pos:1,attr:'x',value:cyclic}]}),undefined);
 let invoked=false;const accessor={...frame()};Object.defineProperty(accessor,'steps',{enumerable:true,get(){invoked=true;return [];}});assert.equal(parseScratchJournalFrame(accessor),undefined);assert.equal(invoked,false);
 assert.equal(parseScratchJournalFrame(frame(1,'\ud800')),undefined);assert.equal(parseScratchJournalFrame({...frame(),steps:Array(1)}),undefined);
 const overhead=scratchUtf8Bytes(JSON.stringify(frame(1,''))),exact=frame(1,'x'.repeat(SCRATCH_MESSAGE_BYTES-overhead));assert.ok(parseScratchJournalFrame(exact));assert.equal(parseScratchJournalFrame(frame(1,'x'.repeat(SCRATCH_MESSAGE_BYTES-overhead+1))),undefined);
 const journal=new ScratchPendingJournal(header);for(let seq=1;seq<=3;seq++)journal.admit({...exact,fromSeq:seq-1,toSeq:seq,editId:scratchEditId(seq)});
 const before=journal.byteLength;assert.ok(before<SCRATCH_JOURNAL_BYTES);assert.throws(()=>journal.admit({...exact,fromSeq:3,toSeq:4,editId:scratchEditId(4)}),/epoch/);assert.equal(journal.byteLength,before);assert.equal(journal.throughSeq,3);assert.equal(journal.admit({...exact,toSeq:1,fromSeq:0,editId:scratchEditId(1)}),'duplicate');
});

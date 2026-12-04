import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Schema } from '@milkdown/kit/prose/model';
import { ScratchCompileClient, recoverScratchDurableJournal } from '../scratch-compile-client.js';
import { scratchCompileEngine } from '../scratch-compile-engine.js';
import { type ScratchJournalHeader } from '../scratch-pending-journal.js';
import { SCRATCH_MESSAGE_BYTES, scratchEditId } from '../scratch-editor-protocol.js';
const digest=(text:string)=>createHash('sha256').update(text).digest('hex');
const deferred=()=>{let resolve!:()=>void;const promise=new Promise<void>(r=>resolve=r);return{promise,resolve};};
function fixture(options:{intentGate?:Promise<void>}={}){
 const schema=new Schema({nodes:{doc:{content:'paragraph+'},paragraph:{content:'text*'},text:{}}});let parses=0,serializes=0,intents=0,terminated=0,receive!:(value:unknown)=>void,failed!:()=>void;
 const codec={schema,parse:(text:string)=>{parses++;return schema.node('doc',null,[schema.node('paragraph',null,text?schema.text(text):[])]);},serialize:(doc:ReturnType<Schema['node']>)=>{serializes++;return doc.textContent;},equivalent:(a:ReturnType<Schema['node']>,b:ReturnType<Schema['node']>)=>a.eq(b)};
 const requests:Record<string,unknown>[]=[],replies:Record<string,unknown>[]=[];
 const engine=scratchCompileEngine(async()=>codec,value=>{replies.push(value as Record<string,unknown>);queueMicrotask(()=>receive(value));},async doc=>{intents++;if(options.intentGate)await options.intentGate;return digest(doc.textContent);});
 const client=new ScratchCompileClient({post:value=>{requests.push(value as Record<string,unknown>);void engine(value).catch(()=>failed());},listen:(m,e)=>{receive=m;failed=e;return()=>{};},terminate:()=>{terminated++;}});
 const makeHeader=async(markdown='A'):Promise<ScratchJournalHeader>=>({schemaVersion:2,type:'journal-open',documentUri:'file:///unit.md',windowSessionId:'window',paneSessionId:'pane',epoch:'epoch',codecFingerprint:await client.ready,baseVersion:1,baseDigest:digest(markdown),startSeq:0,markdown});
 return{client,makeHeader,requests,replies,fail:()=>failed(),get counts(){return{parses,serializes,intents,terminated};}};
}
const identity=(h:ScratchJournalHeader)=>{const{type:_,markdown:__,startSeq:___,...identity}=h;return identity;};
const frame=(h:ScratchJournalHeader,toSeq:number,text='x')=>({...identity(h),type:'journal-frame' as const,fromSeq:toSeq-1,toSeq,editId:scratchEditId(toSeq),steps:[{stepType:'replace',from:1,to:1,slice:{content:[{type:'text',text}]}}]});
const checkpoint=(h:ScratchJournalHeader,draftSeq:number)=>({...identity(h),type:'journal-checkpoint' as const,draftSeq,editId:scratchEditId(draftSeq),admissionVersion:1,admissionDigest:h.baseDigest});

test('compiler mirrors changed steps without Markdown work and coalesces immutable superseded jobs',async()=>{
 const gate=deferred(),f=fixture({intentGate:gate.promise});try{
  const h=await f.makeHeader();await f.client.begin(h);for(let i=1;i<=20;i++)await f.client.mirror(frame(h,i));assert.deepEqual(f.counts,{parses:1,serializes:0,intents:0,terminated:0});
  const first=f.client.compile(checkpoint(h,20)).then(()=>{throw Error('old compile published');},error=>String(error));await new Promise(r=>setTimeout(r,0));assert.equal(f.counts.intents,1);
  await f.client.mirror(frame(h,21));const middle=f.client.compile(checkpoint(h,21)).then(()=>{throw Error('middle compile published');},error=>String(error));
  const latest=f.client.compile(checkpoint(h,21));gate.resolve();assert.match(await first,/superseded/);assert.match(await middle,/superseded/);const result=await latest;assert.equal(result.allowed,true);if(result.allowed)assert.equal(result.markdown,'x'.repeat(21)+'A');
  assert.equal(f.counts.serializes,2);assert.equal(f.counts.intents,2);assert.equal(f.requests.filter(r=>r.type==='compile').length,2);
 }finally{gate.resolve();f.client.dispose();}
});

test('compiler rejects wrong bases unsupported steps and worker failure without an apply authorization',async()=>{
 for(const fault of ['digest','fingerprint','step','crash'] as const){const f=fixture();try{
  const h=await f.makeHeader();if(fault==='digest'||fault==='fingerprint'){await assert.rejects(f.client.begin({...h,[fault==='digest'?'baseDigest':'codecFingerprint']:'f'.repeat(64)}),/mismatch/);continue;}
  await f.client.begin(h);if(fault==='step'){await assert.rejects(f.client.mirror({...frame(h,1),steps:[{stepType:'attr',pos:999,attr:'x',value:1}]}));assert.equal(f.client.available,false);}else{f.fail();await assert.rejects(f.client.mirror(frame(h,1)),/failed/);}
  assert.equal(f.requests.some(r=>r.type==='draft'||r.type==='accept'||r.type==='confirm'),false);assert.equal(f.counts.serializes,0);
 }finally{f.client.dispose();}}
});

test('compiler explicit recovery reconstructs bounded Unicode copies and disposal settles pending work',async()=>{
 const f=fixture();try{const h=await f.makeHeader();await f.client.begin(h);const text='文😀'.repeat(40_000);await f.client.mirror(frame(h,1,text));const copy=await f.client.recover(checkpoint(h,1),'plain-text');assert.equal(copy.text,text+'A');assert.equal(copy.format,'plain-text');assert.equal(f.counts.serializes,0);assert.ok(f.replies.filter(r=>r.type==='recovery-part').length>=2);}finally{f.client.dispose();}
 const gate=deferred(),pending=fixture({intentGate:gate.promise});const h=await pending.makeHeader();await pending.client.begin(h);await pending.client.mirror(frame(h,1));const result=pending.client.compile(checkpoint(h,1));pending.client.dispose();await assert.rejects(result,/disposed/);assert.equal(pending.counts.terminated,1);gate.resolve();
});

test('compiler disposal during an awaiting epoch open does not leave a control promise or timer behind',async()=>{
 const f=fixture(),h=await f.makeHeader();const opening=f.client.begin(h);f.client.dispose();await assert.rejects(opening,/disposed/);assert.equal(f.requests.some(r=>r.type==='begin'),false);assert.equal(f.counts.terminated,1);
});

test('compiler recovers an exact maximum-size journal frame without enlarging its payload bound',async()=>{
 const f=fixture();try{const h=await f.makeHeader();await f.client.begin(h);const overhead=Buffer.byteLength(JSON.stringify(frame(h,1,''))),text='x'.repeat(SCRATCH_MESSAGE_BYTES-overhead);await f.client.mirror(frame(h,1,text));const compiled=await f.client.compile(checkpoint(h,1));assert.equal(compiled.allowed,false);const copy=await f.client.recover(checkpoint(h,1),'plain-text');assert.equal(copy.text,text+'A');}finally{f.client.dispose();}
});


test('durable recovery refuses missing duplicate and unacknowledged tails before starting replay',async()=>{
 const f=fixture();try{
  const header=await f.makeHeader(),one=frame(header,1),two=frame(header,2);
  for(const record of [
   {header,frames:[one,two],durableThroughSeq:1},
   {header,frames:[one],durableThroughSeq:2},
   {header,frames:[one,one],durableThroughSeq:1},
   {header,frames:[two],durableThroughSeq:2},
  ])await assert.rejects(recoverScratchDurableJournal(f.client,record));
  assert.equal(f.requests.some(r=>r.type==='begin'),false);
  const recovered=await recoverScratchDurableJournal(f.client,{header,frames:[one],durableThroughSeq:1});
  assert.equal(recovered.text,'xA');assert.equal(recovered.checkpoint.draftSeq,1);
 }finally{f.client.dispose();}
});

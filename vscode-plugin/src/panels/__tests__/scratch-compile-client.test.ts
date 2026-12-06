import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Schema } from '@milkdown/kit/prose/model';
import { ScratchCompileClient, recoverScratchDurableJournal } from '../scratch-compile-client.js';
import { scratchCompileEngine } from '../scratch-compile-engine.js';
import { type ScratchJournalHeader } from '../scratch-pending-journal.js';
import { SCRATCH_MESSAGE_BYTES, scratchEditId } from '../scratch-editor-protocol.js';
import { scratchJournalCodecFingerprint } from '../scratch-markdown-codec.js';
const digest=(text:string)=>createHash('sha256').update(text).digest('hex');
const deferred=()=>{let resolve!:()=>void;const promise=new Promise<void>(r=>resolve=r);return{promise,resolve};};
function fixture(options:{intentGate?:Promise<void>; reply?:(value:Record<string,unknown>)=>Record<string,unknown>|undefined; timeoutMs?:number}={}){
 const schema=new Schema({nodes:{doc:{content:'paragraph+'},paragraph:{content:'text*'},text:{}}});let parses=0,serializes=0,intents=0,terminated=0,receive!:(value:unknown)=>void,failed!:()=>void;
 const codec={schema,parse:(text:string)=>{parses++;return schema.node('doc',null,[schema.node('paragraph',null,text?schema.text(text):[])]);},serialize:(doc:ReturnType<Schema['node']>)=>{serializes++;return doc.textContent;},equivalent:(a:ReturnType<Schema['node']>,b:ReturnType<Schema['node']>)=>a.eq(b)};
 const requests:Record<string,unknown>[]=[],replies:Record<string,unknown>[]=[];
 const engine=scratchCompileEngine(async()=>codec,value=>{replies.push(value as Record<string,unknown>);const reply=options.reply?options.reply(value as Record<string,unknown>):value;if(reply!==undefined)queueMicrotask(()=>receive(reply));},async doc=>{intents++;if(options.intentGate)await options.intentGate;return digest(doc.textContent);});
 const client=new ScratchCompileClient({post:value=>{requests.push(value as Record<string,unknown>);void engine(value).catch(()=>failed());},listen:(m,e)=>{receive=m;failed=e;return()=>{};},terminate:()=>{terminated++;}},options.timeoutMs);
 const makeHeader=async(markdown='A'):Promise<ScratchJournalHeader>=>({schemaVersion:2,type:'journal-open',documentUri:'file:///unit.md',windowSessionId:'window',paneSessionId:'pane',epoch:'epoch',codecFingerprint:await client.ready,baseVersion:1,baseDigest:digest(markdown),startSeq:0,markdown});
 return{client,makeHeader,requests,replies,engine,schema,fail:()=>failed(),get counts(){return{parses,serializes,intents,terminated};}};
}
const identity=(h:ScratchJournalHeader)=>{const{type:_,markdown:__,startSeq:___,...identity}=h;return identity;};
const frame=(h:ScratchJournalHeader,toSeq:number,text='x')=>({...identity(h),type:'journal-frame' as const,fromSeq:toSeq-1,toSeq,editId:scratchEditId(toSeq),steps:[{stepType:'replace',from:1,to:1,slice:{content:[{type:'text',text}]}}]});
const checkpoint=(h:ScratchJournalHeader,draftSeq:number)=>({...identity(h),type:'journal-checkpoint' as const,draftSeq,editId:scratchEditId(draftSeq),admissionVersion:1,admissionDigest:h.baseDigest});

test('ScratchRecoveryOnlyCodecCompatibility: actual legacy identity recovers copies but both ends refuse live compilation',async()=>{
 const f=fixture();try{
  const current=await f.makeHeader(),legacy=await scratchJournalCodecFingerprint(f.schema,2),h={...current,codecFingerprint:legacy};
  assert.notEqual(current.codecFingerprint,legacy);assert.deepEqual(f.replies[0]!.recoveryFingerprints,[legacy]);
  await assert.rejects(f.client.begin(h),/fingerprint mismatch/);
  await f.client.begin(h,{recoveryOnly:true});await f.client.mirror(frame(h,1));
  assert.equal((await f.client.recover(checkpoint(h,1))).text,'xA');
  for(const preferred of [undefined,'xA'])await assert.rejects(f.client.compile(checkpoint(h,1),preferred),/Recovery-only/);
  assert.equal(f.requests.some(r=>r.type==='compile'),false);
  const {codecVersion:_,...startup}=f.requests[0]!;
  for(const preferredMarkdown of [undefined,'xA']){
   await f.engine({...startup,type:'compile',requestId:100+f.replies.length,checkpoint:checkpoint(h,1),...(preferredMarkdown===undefined?{}:{preferredMarkdown})});
   assert.equal(f.replies.at(-1)!.type,'failure');assert.match(String(f.replies.at(-1)!.reason),/Recovery-only/);
  }
  await assert.rejects(f.client.begin({...current,epoch:h.epoch}),/immutable/);
  const next={...current,epoch:'editing_next'};await f.client.begin(next);await assert.rejects(f.client.mirror(frame(h,2)),/current compiler epoch/);
  await f.client.mirror(frame(next,1));assert.equal((await f.client.compile(checkpoint(next,1))).allowed,true);
 }finally{f.client.dispose();}
});

test('ScratchRecoveryOnlyCodecCompatibility: readiness is exact and contains at most one distinct valid legacy digest',async()=>{
 const corruptions:((m:Record<string,unknown>)=>Record<string,unknown>)[]=[
  m=>({...m,extra:true}),m=>{const{recoveryFingerprints:_,...old}=m;return old;},
  m=>({...m,codecVersion:2}),m=>({...m,recoveryFingerprints:['x']}),m=>({...m,recoveryFingerprints:[m.fingerprint]}),
  m=>({...m,recoveryFingerprints:['a'.repeat(64),'b'.repeat(64)]}),m=>({...m,recoveryFingerprints:'not-an-array'}),
  m=>({...m,recoveryFingerprints:Array(1)}),m=>({...m,recoveryFingerprints:[undefined]}),
  m=>({...m,recoveryFingerprints:Object.assign(['a'.repeat(64)],{extra:true})}),
  m=>({...m,recoveryFingerprints:Object.assign([],{extra:true})})];
 for(const corrupt of corruptions){const f=fixture({reply:m=>m.type==='ready'?corrupt(m):m});try{await assert.rejects(f.client.ready,/readiness/);assert.equal(f.counts.terminated,1);}finally{f.client.dispose();}}
});

test('ScratchRecoveryOnlyCodecCompatibility: forged downgraded and timed-out begin acknowledgements cannot grant editing',async()=>{
 for(const fault of ['purpose','missing','epoch','sequence','timeout'] as const){
  const f=fixture({timeoutMs:500,reply:m=>{
   if(m.type!=='begun')return m;
   if(fault==='timeout')return undefined;
   if(fault==='missing'){const{purpose:_,...old}=m;return old;}
   return {...m,...(fault==='purpose'?{purpose:'editing'}:fault==='epoch'?{epoch:'stale'}:{throughSeq:1})};
  }});
  try{const h=await f.makeHeader();await assert.rejects(f.client.begin(h,{recoveryOnly:true}),/mismatch|timed out/);await assert.rejects(f.client.compile(checkpoint(h,0)));assert.equal(f.client.available,false);assert.equal(f.requests.some(r=>r.type==='compile'),false);}finally{f.client.dispose();}
 }
});

test('ScratchRecoveryOnlyCodecCompatibility: failed raw resets and invalid identities retain recovery purpose',async()=>{
 const f=fixture();try{
  const h=await f.makeHeader();await f.client.begin(h,{recoveryOnly:true});await f.client.mirror(frame(h,1));
  const {codecVersion:_,...startup}=f.requests[0]!;
  for(const request of [
   {type:'begin',header:h,purpose:'editing'},
   {type:'begin',header:{...h,epoch:'next',codecFingerprint:'f'.repeat(64)},purpose:'editing'},
   {type:'begin',header:{...h,epoch:'next',baseDigest:'f'.repeat(64)},purpose:'editing'},
   {type:'begin',header:h,purpose:'unknown'},
   {type:'begin',header:h},
  ]){await f.engine({...startup,...request,requestId:100+f.replies.length});assert.equal(f.replies.at(-1)!.type,'failure');}
  await f.engine({...startup,type:'compile',requestId:999,checkpoint:checkpoint(h,1)});
  assert.match(String(f.replies.at(-1)!.reason),/Recovery-only/);
  await assert.rejects(f.client.begin({...h,epoch:'next',codecFingerprint:'f'.repeat(64)},{recoveryOnly:true}),/fingerprint mismatch/);
  await assert.rejects(f.client.compile(checkpoint(h,1)),/Recovery-only/);
  assert.equal((await f.client.recover(checkpoint(h,1),'plain-text')).text,'xA');
 }finally{f.client.dispose();}
});

test('ScratchRecoveryOnlyCodecCompatibility: active jobs prevent changing purpose and stale headers cannot cross epochs',async()=>{
 const gate=deferred(),f=fixture({intentGate:gate.promise});try{
  const h=await f.makeHeader();await f.client.begin(h);await f.client.mirror(frame(h,1));const compiling=f.client.compile(checkpoint(h,1));
  await assert.rejects(f.client.begin({...h,epoch:'recovery_next'},{recoveryOnly:true}),/unfinished/);
  const {codecVersion:_,...startup}=f.requests[0]!;
  await new Promise(r=>setTimeout(r,0));await f.engine({...startup,type:'begin',requestId:999,header:{...h,epoch:'recovery_next'},purpose:'recovery'});
  assert.match(String(f.replies.at(-1)!.reason),/cannot reset/);
  gate.resolve();assert.equal((await compiling).allowed,true);
  const next={...h,epoch:'recovery_next'};await f.client.begin(next,{recoveryOnly:true});
  await assert.rejects(f.client.mirror(frame(h,1)),/current compiler epoch/);
  await assert.rejects(f.client.compile(checkpoint(next,0),'A'),/Recovery-only/);
 }finally{gate.resolve();f.client.dispose();}
});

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

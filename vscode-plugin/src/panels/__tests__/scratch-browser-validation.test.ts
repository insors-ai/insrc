import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ScratchBrowserValidator, createScratchBrowserValidator } from '../scratch-browser-validation.js';
import { ScratchValidationClient, SCRATCH_CODEC_VERSION } from '../scratch-validation-client.js';
import type { ScratchValidationRequest } from '../scratch-validation-client.js';
import { ScratchIdleValidation } from '../scratch-idle-validation.js';
const settle = async (): Promise<void> => { for (let i=0;i<20;i++) await Promise.resolve(); };
const digest='a'.repeat(64), draftDigest='d'.repeat(64);
const request=(seq=1):ScratchValidationRequest=>({source:'# Base\n',draft:`# Draft ${seq}\n`,baseKey:`1:${digest}`,expectedIntent:digest,identity:{paneSessionId:'pane',draftSeq:seq,editId:`edit_${seq}`,baseVersion:1,baseDigest:digest}});
function harness() {
  const ports:Array<{client:ScratchValidationClient;messages:Record<string,unknown>[];receive(value:unknown):void;error():void;disposed:number;terminated:number;unlistened:number;throwAccept:boolean;throwControl:string}>=[];
  const facade=new ScratchBrowserValidator(failed=>{
    const p={messages:[] as Record<string,unknown>[],receive:(_v:unknown)=>{},error:()=>{},disposed:0,terminated:0,unlistened:0,throwAccept:false,throwControl:'',client:undefined as unknown as ScratchValidationClient};ports.push(p);
    p.client=new ScratchValidationClient({post:value=>{const m=value as Record<string,unknown>;if(p.throwAccept&&m['type']==='accept')throw new Error('accept delivery failed');if(p.throwControl===m['type'])throw new Error('control delivery failed');p.messages.push(m);},listen:(message,error)=>{p.receive=message;p.error=()=>{try{error();}finally{failed(new Error('Owned worker failed; draft retained.'));}};return()=>{p.unlistened++;};},terminate:()=>{p.terminated++;}});
    return {client:p.client,dispose:()=>{p.disposed++;p.client.dispose();}};
  });
  const ready=(i:number)=>{const p=ports[i]!;p.receive({type:'ready',epoch:p.messages[0]!['epoch'],codecVersion:SCRATCH_CODEC_VERSION});};
  const reply=(i:number)=>{const p=ports[i]!,m=p.messages.findLast(m=>m['type']==='validate')!;p.receive({type:'result',epoch:m['epoch'],requestId:m['requestId'],baseKey:m['baseKey'],allowed:true,candidateDigest:draftDigest});};
  return {facade,ports,ready,reply};
}
test('renderer retirement releases obsolete work and preserves latest idle deadline without worker churn',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});const h=harness();h.ready(0);await h.facade.ready;
  let now=0;const started:number[]=[],completed:number[]=[],failed:number[]=[];
  const scheduler=new ScratchIdleValidation<number,Awaited<ReturnType<typeof h.facade.run>>>({now:()=>now,source:()=>({version:1,digest,markdown:'# Base\n'}),eligible:()=>true,validate:n=>{started.push(n);return h.facade.run(request(n));},complete:n=>{completed.push(n);},failed:n=>{failed.push(n);},dispose:()=>h.facade.dispose()});
  const advance=async(ms:number)=>{now+=ms;t.mock.timers.tick(ms);await settle();};
  try {
    scheduler.stage(1);await advance(300);assert.deepEqual(started,[1]);assert.equal(h.ports[0]!.messages.at(-1)!['type'],'validate');
    h.facade.discardCandidate();scheduler.stage(2);await settle();assert.equal(h.ports[0]!.terminated,1);assert.equal(h.ports[0]!.unlistened,1);
    for(let i=3;i<30;i++){await advance(100);h.facade.discardCandidate();scheduler.stage(i);}assert.equal(h.ports.length,1);assert.deepEqual(started,[1]);
    await advance(299);assert.deepEqual(started,[1]);await advance(1);assert.deepEqual(started,[1,29]);assert.equal(h.ports.length,2);assert.equal(h.facade.available,false);
    // Initial ready is already fulfilled; replacement still cannot validate yet.
    assert.equal(h.ports[1]!.messages.length,1);h.ports[0]!.error();h.reply(0);await settle();assert.deepEqual(completed,[]);
    h.ready(1);await settle();h.reply(1);await settle();assert.deepEqual(completed,[29]);assert.deepEqual(failed,[]);
    h.facade.discardCandidate();assert.equal(h.ports[1]!.terminated,0,'An idle unaccepted candidate needs discard, not a worker restart');
  } finally {scheduler.dispose();}assert.equal(h.ports[1]!.disposed,1);
});
test('accepted renderer proof pins its exact owner through typing confirmation and queued base changes',async()=>{
 const h=harness();h.ready(0);await h.facade.ready;
 try {
  const first=h.facade.run(request());await settle();h.reply(0);const result=await first;assert.ok(result.ticket);const ticket=result.ticket;
  assert.equal(h.facade.acceptCandidate({...ticket}),false);assert.equal(h.facade.acceptCandidate(ticket),true);
  h.facade.discardCandidate();h.facade.discardCandidate(true,'foreign');assert.equal(h.ports[0]!.terminated,0);
  const stale=h.facade.run(request(2));const rejected=assert.rejects(stale,/superseded/);await settle();assert.equal(h.ports[0]!.messages.filter(m=>m['type']==='validate').length,1,'No validation can overwrite pinned proof');
  assert.equal(h.facade.confirmCandidate(ticket,{...ticket.identity,version:2,digest:draftDigest,markdown:request().draft}),true);await rejected;
  assert.equal(h.facade.acceptCandidate(ticket),false);assert.equal(h.facade.confirmCandidate(ticket,{...ticket.identity,version:2,digest:draftDigest,markdown:request().draft}),false);
  const newer={...request(3),source:request().draft,baseKey:`2:${draftDigest}`,identity:{...request(3).identity!,baseVersion:2,baseDigest:draftDigest}};
  const pending=h.facade.run(newer);await settle();h.reply(0);const fresh=await pending;assert.ok(fresh.ticket);assert.equal(h.facade.acceptCandidate(fresh.ticket),true);
  h.facade.discardCandidate(true);assert.equal(h.facade.confirmCandidate(fresh.ticket,{...fresh.ticket.identity,version:3,digest:draftDigest,markdown:newer.draft}),false);
 } finally {h.facade.dispose();}
});
test('replacement epochs startup errors timeouts and disposal fence stale callbacks and settle owned jobs',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const h=harness();h.ready(0);await h.facade.ready;
 const pending=h.facade.run(request());const old=assert.rejects(pending,/superseded/);await settle();h.facade.discardCandidate();await old;
 const next=h.facade.run(request(2));const failed=assert.rejects(next,/timed out/);await settle();assert.equal(h.ports.length,2);
 h.ready(0);h.reply(0);h.ports[0]!.error();assert.equal(h.ports[1]!.disposed,0);t.mock.timers.tick(15001);await failed;
 await assert.rejects(h.facade.run(request(3)),/timed out/);h.facade.dispose();assert.deepEqual(h.ports.map(p=>p.disposed),[1,1]);
 const start=harness();const readyFailure=assert.rejects(start.facade.ready,/failed/);const jobFailure=assert.rejects(start.facade.run(request()),/failed/);start.ports[0]!.error();await readyFailure;await jobFailure;start.facade.dispose();assert.equal(start.ports[0]!.disposed,1);
});
test('failed proof control delivery cannot accept or confirm a renderer candidate',async()=>{
 const h=harness();h.ready(0);await h.facade.ready;
 try {const job=h.facade.run(request());await settle();h.reply(0);const {ticket}=await job;assert.ok(ticket);h.ports[0]!.throwAccept=true;assert.equal(h.facade.acceptCandidate(ticket),false);assert.equal(h.facade.available,false);await assert.rejects(h.facade.run(request(2)),/control failed/);assert.equal(h.facade.confirmCandidate(ticket,{...ticket.identity,version:2,digest:draftDigest,markdown:request().draft}),false);}finally{h.facade.dispose();}
});
test('a crash while an accepted proof is pinned promptly rejects the newest queued caller',async()=>{
 const h=harness();h.ready(0);await h.facade.ready;
 try {const first=h.facade.run(request());await settle();h.reply(0);const {ticket}=await first;assert.ok(ticket);assert.equal(h.facade.acceptCandidate(ticket),true);
  const waiting=h.facade.run(request(2)),rejected=assert.rejects(waiting,/worker failed/);h.ports[0]!.error();await rejected;
  assert.equal(h.facade.available,false);assert.equal(h.ports[0]!.disposed,1);assert.equal(h.facade.confirmCandidate(ticket,{...ticket.identity,version:2,digest:draftDigest,markdown:request().draft}),false);
 } finally {h.facade.dispose();}
});
test('failed discard control cannot pin a dead client or leave later callers queued forever',async()=>{
 const h=harness();h.ready(0);await h.facade.ready;
 try {const first=h.facade.run(request());await settle();h.reply(0);const {ticket}=await first;assert.ok(ticket);assert.equal(h.facade.acceptCandidate(ticket),true);
  h.ports[0]!.throwControl='discard';h.facade.discardCandidate();let state='pending';
  const later=h.facade.run(request(2)).then(()=>{state='resolved';},()=>{state='rejected';});await settle();assert.equal(state,'rejected','A failed control must terminally reject new callers, not retain its dead pin');await later;
 }finally{h.facade.dispose();}
});
test('browser factory cleans partial startup and termination failures exactly once without replacement',async t=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'Worker');let mode='normal';const instances:FakeWorker[]=[];const created:string[]=[],revoked:string[]=[];
 class FakeWorker extends EventTarget {
  terminated=0;removed=0;
  constructor(_url:unknown){super();if(mode==='constructor')throw new Error('constructor failed');instances.push(this);}
  override addEventListener(...args:Parameters<EventTarget['addEventListener']>):void{super.addEventListener(...args);if(mode==='listen')throw new Error('listen failed');}
  override removeEventListener(...args:Parameters<EventTarget['removeEventListener']>):void{this.removed++;super.removeEventListener(...args);if(mode==='remove')throw new Error('remove failed');}
  postMessage(value:Record<string,unknown>):void {if(value['type']==='init')queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:{type:'ready',epoch:value['epoch'],codecVersion:SCRATCH_CODEC_VERSION}})));}
  terminate():void{this.terminated++;if(mode==='terminate')throw new Error('terminate failed');}
 }
 Object.defineProperty(globalThis,'Worker',{configurable:true,writable:true,value:FakeWorker});
 t.mock.method(URL,'createObjectURL',()=>{const url=`blob:owned-${created.length}`;created.push(url);return url;});t.mock.method(URL,'revokeObjectURL',(url:string)=>{revoked.push(url);if(mode==='revoke')throw new Error('revoke failed');});
 let settled=0;const originalRun=ScratchValidationClient.prototype.run;
 t.mock.method(ScratchValidationClient.prototype,'run',function(this:ScratchValidationClient,value:ScratchValidationRequest){const pending=originalRun.call(this,value);void pending.then(()=>{settled++;},()=>{settled++;});return pending;});
 try {
  mode='constructor';assert.throws(()=>createScratchBrowserValidator('fixed'),/constructor/);mode='listen';assert.throws(()=>createScratchBrowserValidator('fixed'),/listen/);
  for(const fault of ['terminate','remove','revoke']){mode='normal';const client=createScratchBrowserValidator('fixed');await client.ready;mode=fault;const job=client.run(request());const rejected=assert.rejects(job,/superseded/);await settle();client.discardCandidate();await rejected;await settle();assert.equal(settled,instances.length-1,'Cleanup failure must settle the fixed child run promise too');await assert.rejects(client.run(request(2)),new RegExp(fault+' failed'));client.dispose();}
  assert.deepEqual(revoked,created);assert.deepEqual(instances.map(w=>w.terminated),[1,1,1,1]);assert.deepEqual(instances.map(w=>w.removed),[3,3,3,3]);
 } finally {if(original)Object.defineProperty(globalThis,'Worker',original);else Reflect.deleteProperty(globalThis,'Worker');}
});

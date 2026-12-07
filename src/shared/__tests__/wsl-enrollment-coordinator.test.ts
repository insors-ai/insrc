/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createWslEnroller, WslEnrollmentTransactionError } from '../wsl-enrollment-coordinator.js';
import type { WslEnrollmentStage } from '../wsl-enrollment-coordinator.js';
import { WslLinuxAnchorStore } from '../wsl-enrollment.js';
import { wslHostPendingDigest } from '../wsl-host-profiles.js';
import type { WslEnrollmentFilesystemEvent } from '../wsl-enrollment-files.js';
import { enrollmentFixture } from './fixtures/wsl-enrollment.js';
import { hostProfileModel } from './fixtures/wsl-host-profile-model.js';

const native={skip:process.platform!=='linux'||process.getuid?.()===0};
const recovery=(e:unknown)=>e instanceof WslEnrollmentTransactionError;
const signal=()=>new AbortController().signal;

test('WSL enrollment fences concurrent and interrupted generations',native,async t=>{
 const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid),events:string[]=[];
 const enroll=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{},fault:p=>{events.push(p);}});
 const binding=await enroll(f.intent,signal());
 assert.equal(binding.profileId,f.intent.selection.profileId);assert.equal(binding.generation,1);
 assert.ok(events.indexOf('after-linux-reserve')<events.indexOf('before-host-prepare'));
 assert.ok(events.indexOf('after-host-readback')<events.indexOf('before-linux-commit'));
 assert.ok(events.indexOf('after-linux-commit')<events.indexOf('before-host-commit'));
 const committed=await f.store.inspectProfileCommit(f.intent);assert.equal(committed.currentGeneration,1);assert.equal(committed.commit?.binding.installationId,binding.installationId);
 assert.deepEqual(await enroll(f.intent,signal()),binding);
 const changed={...f.intent,enrollmentId:randomUUID()};await assert.rejects(enroll(changed,signal()),recovery);
 assert.deepEqual(readdirSync(join(f.scope.namespaceRoot,'anchors')),[binding.installationId]);
 const second={...f.intent,enrollmentId:randomUUID(),selection:{...f.intent.selection,generation:2}};
 const next=await enroll(second,signal());assert.equal(next.installationId,binding.installationId);assert.equal(next.generation,2);
 await assert.rejects(enroll(f.intent,signal()),recovery);
});

test('WSL preinstall enrollment needs no daemon and retains uncertain anchors',native,async t=>{
 const stages: WslEnrollmentStage[]=['host-inspect','host-initialize','host-intent','linux-lookup','linux-reserve','host-prepare','linux-readback','host-readback','linux-commit','host-commit','linux-final','host-final'];
 for(const stage of stages)for(const when of ['before','after'] as const) {
  const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid);let injected=false;
  const fault=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{},fault:p=>{if(!injected&&p===`${when}-${stage}`){injected=true;throw new Error('injected '+p);}}});
  await assert.rejects(fault(f.intent,signal()),recovery);assert.ok(injected,`${when}-${stage}`);
  const before=existsSync(join(f.scope.namespaceRoot,'anchors'))?readdirSync(join(f.scope.namespaceRoot,'anchors')):[];
  const healthy=createWslEnroller({host:h.host,linux:new WslLinuxAnchorStore(f.owner),authorize:async()=>{}});
  const binding=await healthy(f.intent,signal());
  if(before.length)assert.deepEqual(before,[binding.installationId]);
  assert.deepEqual(readdirSync(join(f.scope.namespaceRoot,'anchors')),[binding.installationId]);
  assert.deepEqual(readdirSync(binding.stateRoot),['anchor.v1.json']);
  const marker=JSON.parse(readFileSync(join(binding.stateRoot,'anchor.v1.json'),'utf8'));assert.deepEqual(marker.releasePins,[]);assert.equal(marker.selectedPayload,null);
 }
});

test('Cancellation after every enrollment boundary withholds a binding and joins only the same intent',native,async t=>{
 const stages: WslEnrollmentStage[]=['linux-reserve','host-prepare','linux-readback','host-readback','linux-commit','host-commit','linux-final','host-final'];
 for(const stage of stages) {
  const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid),controller=new AbortController();
  const canceled=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{},fault:p=>{if(p===`after-${stage}`)controller.abort();}});
  await assert.rejects(canceled(f.intent,controller.signal),recovery);
  const ids=readdirSync(join(f.scope.namespaceRoot,'anchors'));assert.equal(ids.length,1);
  const retry=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{}});
  assert.equal((await retry(f.intent,signal())).installationId,ids[0]);
 }
});

test('Lost native-host acknowledgements cannot publish or reallocate from one-sided progress',native,async t=>{
 for(const operation of ['prepare','commit']) {
  const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid);let lost=false;
  h.control.hook=(point)=>{if(point==='after-'+operation&&!lost){lost=true;throw new Error('lost host acknowledgement');}};
  const enroll=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{}});
  await assert.rejects(enroll(f.intent,signal()),recovery);
  const ids=readdirSync(join(f.scope.namespaceRoot,'anchors'));assert.equal(ids.length,1);
  h.control.hook=undefined;assert.equal((await enroll(f.intent,signal())).installationId,ids[0]);
 }
});

test('Concurrent enrollment IDs are fenced before a second installation or generation commit',native,async t=>{
 const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid);let ready!:()=>void,release!:()=>void;
 const reached=new Promise<void>(resolve=>{ready=resolve;}),blocked=new Promise<void>(resolve=>{release=resolve;});let paused=false;
 const first=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{if(!paused&&existsSync(join(f.scope.namespaceRoot,'operations',f.intent.enrollmentId+'.json'))){paused=true;ready();await blocked;}}});
 const active=first(f.intent,signal());await Promise.race([reached,active.then(()=>{throw new Error('missing contention gate');})]);
 const other=createWslEnroller({host:h.host,linux:new WslLinuxAnchorStore(f.owner),authorize:async()=>{}});
 try {await assert.rejects(other({...f.intent,enrollmentId:randomUUID()},signal()),recovery);}
 finally {release();}
 const binding=await active;assert.deepEqual(readdirSync(join(f.scope.namespaceRoot,'anchors')),[binding.installationId]);
});

test('Host intent fencing refuses competing Linux namespaces before allocating either replacement anchor',native,async t=>{
 const f=enrollmentFixture(t),g=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid);let ready!:()=>void,release!:()=>void,paused=false;
 const reached=new Promise<void>(resolve=>{ready=resolve;}),blocked=new Promise<void>(resolve=>{release=resolve;});
 const first=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{if(!paused&&existsSync(join(f.scope.namespaceRoot,'operations',f.intent.enrollmentId+'.json'))){paused=true;ready();await blocked;}}});
 const work=first(f.intent,signal());await Promise.race([reached,work.then(()=>{throw new Error('missing gate');})]);
 const otherIntent={...g.intent,selection:{...g.intent.selection,registrationIdentity:'other-registered-context'}};
 const other=createWslEnroller({host:h.host,linux:g.store,authorize:async()=>{}});
 try {await assert.rejects(other(otherIntent,signal()),recovery);assert.equal(existsSync(g.scope.namespaceRoot),false);}
 finally {release();}
 await work;
});

test('Linux profile commit stages are retained and reconciled without advancing the host early',native,async t=>{
 for(const point of ['profile-commit-staged','before-profile-commit-rename','after-profile-commit-rename','profile-commit-readback'] as const) {
  const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid),linux=new WslLinuxAnchorStore(f.owner,p=>{if(p===point)throw new Error('injected commit fault');});
  const enroll=createWslEnroller({host:h.host,linux,authorize:async()=>{}});
  await assert.rejects(enroll(f.intent,signal()),recovery);assert.equal(h.profiles.get(f.intent.selection.profileId)?.generation,0);
  const ids=readdirSync(join(f.scope.namespaceRoot,'anchors'));
  const retry=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{}});
  assert.equal((await retry(f.intent,signal())).installationId,ids[0]);
 }
});

test('Enrollment refuses legacy denied partial or missing recorded Linux state instead of guessing absence',native,async t=>{
 const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid);
 const enroll=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{},fault:p=>{if(p==='after-host-prepare')throw new Error('pause');}});
 await assert.rejects(enroll(f.intent,signal()),recovery);
 const file=join(f.scope.namespaceRoot,'operations',f.intent.enrollmentId+'.json'),before=readdirSync(join(f.scope.namespaceRoot,'anchors'));
 writeFileSync(file,'{',{mode:0o600});
 const retry=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{}});
 await assert.rejects(retry(f.intent,signal()),recovery);assert.equal(readFileSync(file,'utf8'),'{');
 assert.deepEqual(readdirSync(join(f.scope.namespaceRoot,'anchors')),before);assert.equal(h.profiles.get(f.intent.selection.profileId)?.generation,0);
});

test('Filesystem write flush rename and read-back faults or cancellation preserve evidence before host activation',native,async t=>{
 const actions=['directory-create','file-create','file-write','file-read','file-sync','directory-sync','rename'] as const;
 for(const action of actions)for(const when of ['before','after'] as const)for(const mode of ['fault','cancel'] as const) {
  const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid),controller=new AbortController();let hit=false;
  const event: WslEnrollmentFilesystemEvent=`${when}-${action}`;
  const linux=new WslLinuxAnchorStore(f.owner,undefined,p=>{if(p===event){hit=true;if(mode==='fault')throw new Error('injected '+event);controller.abort();}});
  const enroll=createWslEnroller({host:h.host,linux,authorize:async()=>{}});
  await assert.rejects(enroll(f.intent,controller.signal),recovery);assert.ok(hit,mode+' '+event);
  assert.equal(h.profiles.get(f.intent.selection.profileId)?.generation,0);
  const directory=join(f.scope.namespaceRoot,'anchors'),before=existsSync(directory)?readdirSync(directory):[];
  const retry=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{}});
  try {const binding=await retry(f.intent,signal());if(before.length)assert.deepEqual(before,[binding.installationId]);}
  catch(error){assert.ok(recovery(error));assert.equal(h.profiles.get(f.intent.selection.profileId)?.generation,0);}
  const after=existsSync(directory)?readdirSync(directory):[];if(before.length)assert.deepEqual(after,before);
 }
});

test('Independent profile histories may share an installation and stale committed generations cannot rebind',native,async t=>{
 const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid),enroll=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{}});
 const first=await enroll(f.intent,signal());
 const second={...f.intent,enrollmentId:randomUUID(),selection:{...f.intent.selection,profileId:'independent'}};
 // Explicit reuse is prepared by the trusted owner using the known anchor,
 // while the public sc1 call itself continues to take only intent + signal.
 await f.store.reserve(second,first.installationId);
 const shared=await enroll(second,signal());assert.equal(shared.installationId,first.installationId);assert.equal(shared.generation,1);
 const next={...f.intent,enrollmentId:randomUUID(),selection:{...f.intent.selection,generation:2}};
 assert.equal((await enroll(next,signal())).generation,2);
 assert.equal((await f.store.inspectProfileCommit(second)).currentGeneration,1);
 await assert.rejects(enroll(f.intent,signal()),recovery);
});

test('Fresh enrollment owners reobserve context without changing committed generation or retaining descriptors',native,async t=>{
 const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid);let observations=0;
 const factory=()=>createWslEnroller({host:h.host,linux:new WslLinuxAnchorStore({authorize:async()=>{observations++;return f.scope;}}),authorize:async()=>{observations++;}});
 const binding=await factory()(f.intent,signal()),before=observations;
 assert.deepEqual(await factory()(f.intent,signal()),binding);assert.ok(observations>before);
 const current=await f.store.inspectProfileCommit(f.intent);assert.equal(current.currentGeneration,1);
 const serialized=JSON.stringify(current);assert.ok(!serialized.includes('bootId'));assert.ok(!serialized.includes('mountId'));
});

test('Prepared Linux intent binds the exact future host pending digest before anchor creation',native,async t=>{
 const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid),linux=new WslLinuxAnchorStore(f.owner,p=>{if(p==='intent-published')throw new Error('stop before anchor');});
 const enroll=createWslEnroller({host:h.host,linux,authorize:async()=>{}});
 await assert.rejects(enroll(f.intent,signal()),recovery);
 const inspected=await f.store.lookup(f.intent);assert.equal(inspected.phase,'prepared');if(inspected.phase==='not-recorded')throw new Error('missing prepared intent');
 const {record}=inspected;
 assert.equal(record.hostPendingDigest,wslHostPendingDigest({expectedGeneration:0,intent:f.intent,binding:{...f.intent.selection,installationId:record.installationId,stateRoot:record.stateRoot}}));
 assert.deepEqual(readdirSync(join(f.scope.namespaceRoot,'anchors')),[]);assert.equal(h.profiles.get(f.intent.selection.profileId)?.generation,0);
});

test('Linux profile generations are scoped by Windows owner SID as well as profile ID',native,async t=>{
 const f=enrollmentFixture(t),first=hostProfileModel(f.intent.selection.windowsOwnerSid),a=createWslEnroller({host:first.host,linux:f.store,authorize:async()=>{}});
 const one=await a(f.intent,signal());
 const intent={...f.intent,enrollmentId:randomUUID(),selection:{...f.intent.selection,windowsOwnerSid:'S-1-5-21-4-5-6-1001'}};
 const other=hostProfileModel(intent.selection.windowsOwnerSid),b=createWslEnroller({host:other.host,linux:f.store,authorize:async()=>{}});
 const two=await b(intent,signal());assert.equal(two.generation,1);assert.notEqual(two.installationId,one.installationId);
 assert.equal((await f.store.inspectProfileCommit(f.intent)).currentGeneration,1);assert.equal((await f.store.inspectProfileCommit(intent)).currentGeneration,1);
});

test('Profile commit file creation write flush rename and read-back failures retain the original operation',native,async t=>{
 const points: WslEnrollmentFilesystemEvent[]=['before-file-create','after-file-create','before-file-write','after-file-write','before-file-sync','after-file-sync','before-rename','after-rename','before-file-read','after-file-read'];
 for(const point of points) {
  const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid);let active=false,written=false,reading=false,hit=false;
  const linux=new WslLinuxAnchorStore(f.owner,p=>{if(p==='after-profile-commit-rename')reading=true;},p=>{
   if(!active)return;
   if(p==='after-file-write')written=true;
   const eligible=point.includes('file-sync')?written:point.includes('file-read')?reading:true;
   if(eligible&&p===point){hit=true;throw new Error('profile commit '+point);}
  });
  const enroll=createWslEnroller({host:h.host,linux,authorize:async()=>{},fault:p=>{if(p==='before-linux-commit')active=true;}});
  await assert.rejects(enroll(f.intent,signal()),recovery);assert.ok(hit,point);assert.equal(h.profiles.get(f.intent.selection.profileId)?.generation,0);
  const before=readdirSync(join(f.scope.namespaceRoot,'anchors'));
  const retry=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{}});
  try{assert.equal((await retry(f.intent,signal())).installationId,before[0]);}
  catch(error){assert.ok(recovery(error));assert.equal(h.profiles.get(f.intent.selection.profileId)?.generation,0);}
  assert.deepEqual(readdirSync(join(f.scope.namespaceRoot,'anchors')),before);
 }
});

test('A known full host pending record joins the intent fence and cancellation leaves it inspectable',native,async t=>{
 const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid),reservation=await f.store.reserve(f.intent);
 const binding={...f.intent.selection,installationId:reservation.installationId,stateRoot:reservation.stateRoot};
 await h.host.execute({version:1,operation:'initialize',profileId:binding.profileId,payload:{}});
 await h.host.execute({version:1,operation:'prepare',profileId:binding.profileId,payload:{expectedGeneration:0,intent:f.intent,binding}});
 const controller=new AbortController(),canceled=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{},fault:p=>{if(p==='after-host-intent')controller.abort();}});
 await assert.rejects(canceled(f.intent,controller.signal),recovery);assert.equal(h.profiles.get(binding.profileId)?.generation,0);
 const retry=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{}});
 assert.deepEqual(await retry(f.intent,signal()),binding);
});

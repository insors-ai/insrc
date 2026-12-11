/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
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
 for(const kind of ['legacy','denied','partial','missing-record','missing-namespace']) {
  const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid);
  const retry=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{}});
  if(kind==='legacy') {
   mkdirSync(f.scope.namespaceRoot,{mode:0o700});const sentinel=join(f.scope.namespaceRoot,'legacy-store');writeFileSync(sentinel,'retain me',{mode:0o600});
   await assert.rejects(retry(f.intent,signal()),recovery);assert.equal(readFileSync(sentinel,'utf8'),'retain me');assert.deepEqual(readdirSync(f.scope.namespaceRoot),['legacy-store']);
  } else {
   const enroll=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{},fault:p=>{if(p==='after-host-prepare')throw new Error('pause');}});
   await assert.rejects(enroll(f.intent,signal()),recovery);
   const file=join(f.scope.namespaceRoot,'operations',f.intent.enrollmentId+'.json'),before=readdirSync(join(f.scope.namespaceRoot,'anchors'));
   const saved=readFileSync(file),away=join(f.stage,'offline-evidence');
   if(kind==='denied')chmodSync(file,0);
   if(kind==='partial')writeFileSync(file,'{');
   if(kind==='missing-record')renameSync(file,away);
   if(kind==='missing-namespace')renameSync(f.scope.namespaceRoot,away);
   try {await assert.rejects(retry(f.intent,signal()),recovery);if(kind==='missing-namespace')assert.equal(existsSync(f.scope.namespaceRoot),false);}
   finally {if(kind==='denied')chmodSync(file,0o600);if(kind==='missing-record')renameSync(away,file);if(kind==='missing-namespace')renameSync(away,f.scope.namespaceRoot);}
   assert.deepEqual(readdirSync(join(f.scope.namespaceRoot,'anchors')),before);
   assert.deepEqual(readFileSync(file),kind==='partial'?Buffer.from('{'):saved);
  }
  assert.equal(h.profiles.get(f.intent.selection.profileId)?.generation,0,kind);
 }
});

test('Filesystem write flush rename and read-back faults or cancellation preserve evidence before host activation',native,async t=>{
 // Record the entire healthy execution, then interrupt EVERY event occurrence,
 // including repeated reads/flushes and final inspection after host commit.
 const baseline=enrollmentFixture(t),peer=hostProfileModel(baseline.intent.selection.windowsOwnerSid),trace:WslEnrollmentFilesystemEvent[]=[];
 const recording=new WslLinuxAnchorStore(baseline.owner,undefined,p=>{trace.push(p);});
 await createWslEnroller({host:peer.host,linux:recording,authorize:async()=>{}})(baseline.intent,signal());
 assert.ok(trace.length>200);
 for(const mode of ['fault','cancel'] as const)for(let occurrence=0;occurrence<trace.length;occurrence++) {
  const f=enrollmentFixture(t),h=hostProfileModel(f.intent.selection.windowsOwnerSid),controller=new AbortController();let seen=0,hit=false;
  const linux=new WslLinuxAnchorStore(f.owner,undefined,p=>{
   assert.equal(p,trace[seen],`trace ${mode}/${occurrence}/${seen}`);
   if(seen++===occurrence){hit=true;if(mode==='fault')throw new Error('injected '+p);controller.abort();}
  });
  const enroll=createWslEnroller({host:h.host,linux,authorize:async()=>{}});
  await assert.rejects(enroll(f.intent,controller.signal),recovery);assert.ok(hit,mode+' '+occurrence);
  const directory=join(f.scope.namespaceRoot,'anchors'),before=existsSync(directory)?readdirSync(directory):[],generation=h.profiles.get(f.intent.selection.profileId)?.generation;
  const retry=createWslEnroller({host:h.host,linux:f.store,authorize:async()=>{}});
  try {const binding=await retry(f.intent,signal());if(before.length)assert.deepEqual(before,[binding.installationId]);}
  catch(error){assert.ok(recovery(error));assert.equal(h.profiles.get(f.intent.selection.profileId)?.generation,generation);}
  if(before.length)assert.deepEqual(readdirSync(directory),before);
 }
 t.diagnostic(`Interrupted all ${trace.length} persistence/read-back event occurrences with faults and cancellation (${trace.length*2} runs)`);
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
 const f=enrollmentFixture(t);
 // A separate process gives real handle non-reuse. Only its kernel boot-id
 // observation is virtualized to exercise a reboot; actual VM reboot is t16.
 const child=String.raw`
  import fs from 'node:fs';import {syncBuiltinESMExports} from 'node:module';import {randomUUID} from 'node:crypto';import assert from 'node:assert/strict';
  import {WslLinuxAnchorStore} from './src/shared/wsl-enrollment.ts';
  import {createWslEnroller} from './src/shared/wsl-enrollment-coordinator.ts';
  import {hostProfileModel} from './src/shared/__tests__/fixtures/wsl-host-profile-model.ts';
  const {scope,intent}=JSON.parse(fs.readFileSync(0,'utf8')),read=fs.readFileSync;let epoch=scope.bootId;
  fs.readFileSync=function(path,...args){return path==='/proc/sys/kernel/random/boot_id'?epoch+'\n':read(path,...args);};syncBuiltinESMExports();
  const h=hostProfileModel(intent.selection.windowsOwnerSid),oldOwner={authorize:async()=>scope};let changed=false;
  const first=createWslEnroller({host:h.host,linux:new WslLinuxAnchorStore(oldOwner),authorize:async()=>{},fault:p=>{if(p==='after-linux-reserve'&&!changed){changed=true;epoch=randomUUID();}}});
  await assert.rejects(first(intent,new AbortController().signal));assert.ok(changed);
  const nextScope={...scope,bootId:epoch};let observations=0;
  const fresh=()=>createWslEnroller({host:h.host,linux:new WslLinuxAnchorStore({authorize:async()=>{observations++;return nextScope;}}),authorize:async()=>{observations++;}});
  const binding=await fresh()(intent,new AbortController().signal),before=observations;
  assert.deepEqual(await fresh()(intent,new AbortController().signal),binding);assert.ok(observations>before);assert.equal(binding.generation,1);
  const commit=await new WslLinuxAnchorStore({authorize:async()=>nextScope}).inspectProfileCommit(intent);
  assert.equal(commit.currentGeneration,1);assert.ok(!JSON.stringify(commit).includes('bootId'));assert.ok(!JSON.stringify(commit).includes('mountId'));
  // Enrollment owns pins to its ancestors, plus every file/directory under its
  // private fixture. Other runtime files below HOME are not enrollment handles.
  const stage=scope.namespaceRoot.slice(0,scope.namespaceRoot.lastIndexOf('/')),ancestors=new Set(['/']);
  let ancestor='';for(const component of stage.split('/').filter(Boolean)){ancestor+='/'+component;ancestors.add(ancestor);}
  const retainedDescriptors=()=>fs.readdirSync('/proc/self/fd').flatMap(fd=>{try{const target=fs.readlinkSync('/proc/self/fd/'+fd);return ancestors.has(target)||target.startsWith(stage+'/')?[{fd,target}]:[];}catch{return [];}});
  const unrelated=fs.openSync('./package.json','r');
  try {
   assert.deepEqual(retainedDescriptors(),[],'unrelated runtime files are not enrollment leaks');
   const control=fs.openSync(scope.namespaceRoot,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY);
   try {assert.ok(retainedDescriptors().some(entry=>entry.fd===String(control)),'the check must detect a retained enrollment pin');}
   finally {fs.closeSync(control);}
  } finally {fs.closeSync(unrelated);}
  const retained=retainedDescriptors();assert.deepEqual(retained,[]);fs.readFileSync=read;syncBuiltinESMExports();
  process.stdout.write(JSON.stringify({pid:process.pid,changedBoot:true,generation:binding.generation,retainedEnrollmentDescriptors:retained.length,leakControlVerified:true}));
 `;
 const result=JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',child],{input:JSON.stringify({scope:f.scope,intent:f.intent}),encoding:'utf8',timeout:30000,maxBuffer:16384}));
 assert.notEqual(result.pid,process.pid);assert.equal(result.changedBoot,true);assert.equal(result.generation,1);assert.equal(result.retainedEnrollmentDescriptors,0);assert.equal(result.leakControlVerified,true);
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

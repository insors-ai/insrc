/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { canonicalJson } from '../../design/corpus/canonical.js';
import { WslLinuxAnchorStore, WslLinuxEnrollmentError, wslLinuxEnrollmentIntentDigest } from '../wsl-enrollment.js';
import type { WslEnrollmentFaultPoint, WslEnrollmentIntentV1, WslLinuxEnrollmentScope, WslLinuxReservationRecordV1 } from '../wsl-enrollment.js';

const native = { skip: process.platform!=='linux' || process.getuid?.()===0 };
function fixture(t: TestContext) {
 const user=userInfo(), stage=mkdtempSync(join(user.homedir,'.insrc-wsl-enrollment-test-'));
 const stageIdentity=lstatSync(stage,{bigint:true});
 t.after(()=>{const current=lstatSync(stage,{bigint:true});assert.equal(current.dev,stageIdentity.dev);assert.equal(current.ino,stageIdentity.ino);rmSync(stage,{recursive:true,force:true});});
 const home=openSync(user.homedir,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
 let device: string,mountId: string;
 try { device=String(fstatSync(home,{bigint:true}).dev);mountId=/^mnt_id:\s*([0-9]+)$/m.exec(readFileSync(`/proc/self/fdinfo/${home}`,'utf8'))![1]!; } finally {closeSync(home);}
 const scope: WslLinuxEnrollmentScope={home:user.homedir,uid:user.uid,user:user.username,bootId:readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim(),device,mountId,filesystemUuid:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  namespaceRoot:join(stage,'state'),bootstrapArtifactDigest:'a'.repeat(64),purpose:'qualification',qualification:{harnessFingerprint:'b'.repeat(64),fixtureNamespaceDigest:'c'.repeat(64)}};
 const intent: WslEnrollmentIntentV1={version:1,enrollmentId:randomUUID(),bootstrapArtifactDigest:scope.bootstrapArtifactDigest,installationPurpose:'qualification',
  selection:{version:1,profileId:'first',generation:1,windowsOwnerSid:'S-1-5-21-1-2-3-1001',distributionName:'Ubuntu',registrationIdentity:'test-context',linuxUser:user.username,linuxUid:user.uid,linuxHome:user.homedir,filesystemPolicy:'wsl-linux'}};
 const owner={authorize:async()=>scope};
 return {stage,scope,intent,owner,store:new WslLinuxAnchorStore(owner)};
}
const recovery = (e: unknown) => e instanceof WslLinuxEnrollmentError && e.reason==='recovery';

test('Empty Linux anchor reservation never adopts legacy content or opens product stores', native, async t=>{
 const f=fixture(t), reserved=await f.store.reserve(f.intent);
 assert.equal(reserved.phase,'reserved');assert.equal(reserved.intentDigest,wslLinuxEnrollmentIntentDigest(f.intent));
 assert.deepEqual(Object.keys(reserved.anchorIdentity!).sort(),['filesystemUuid','inode']);
 assert.deepEqual(readdirSync(reserved.stateRoot),['anchor.v1.json']);
 const marker=JSON.parse(readFileSync(join(reserved.stateRoot,'anchor.v1.json'),'utf8'));
 assert.deepEqual(marker.releasePins,[]);assert.equal(marker.selectedPayload,null);assert.equal(marker.purpose,'qualification');
 assert.equal(lstatSync(reserved.stateRoot).mode&0o777,0o700);
 assert.deepEqual(readdirSync(f.scope.namespaceRoot).sort(),['anchors','enrollment.lock','enrollment.v1.json','operations']);
 assert.equal((await f.store.inspect(f.intent)).phase,'reserved');
 assert.deepEqual(await f.store.reserve(f.intent),reserved);
 assert.deepEqual(readdirSync(join(f.scope.namespaceRoot,'anchors')),[reserved.installationId]);
 await assert.rejects(f.store.reserve({...f.intent,enrollmentId:randomUUID()}),recovery);
 const unknown={...f.intent,enrollmentId:randomUUID()};assert.equal((await f.store.inspect(unknown)).phase,'not-recorded');
});

test('Linux enrollment rejects legacy empty partial symlink and foreign-mount namespaces without adoption',native,async t=>{
 for (const kind of ['legacy','empty','partial','symlink','mount'] as const) {
  const f=fixture(t);
  if(kind==='mount') { f.scope={...f.scope,mountId:String(BigInt(f.scope.mountId)+1n)}; }
  else if(kind==='symlink') {const target=join(f.stage,'target');mkdirSync(target,0o700);writeFileSync(join(target,'sentinel'),'retain');symlinkSync(target,f.scope.namespaceRoot);}
  else {mkdirSync(f.scope.namespaceRoot,0o700);if(kind!=='empty')writeFileSync(join(f.scope.namespaceRoot,kind==='partial'?'enrollment.v1.json':'sentinel'),kind==='partial'?'{':'retain',{mode:0o600});}
  const store=new WslLinuxAnchorStore({authorize:async()=>f.scope});
  await assert.rejects(store.reserve(f.intent));
  if(kind==='mount')assert.equal(existsSync(f.scope.namespaceRoot),false);
  else if(kind==='symlink')assert.equal(readFileSync(join(f.stage,'target','sentinel'),'utf8'),'retain');
  else assert.deepEqual(readdirSync(f.scope.namespaceRoot),kind==='empty'?[]:[kind==='partial'?'enrollment.v1.json':'sentinel']);
 }
});

test('Linux intent retries bind bootstrap context generation purpose and explicit installation target',native,async t=>{
 const f=fixture(t), reserved=await f.store.reserve(f.intent), path=join(f.scope.namespaceRoot,'operations',f.intent.enrollmentId+'.json');
 const before=readFileSync(path,'utf8');
 for(const changed of [ {...f.intent,bootstrapArtifactDigest:'f'.repeat(64)}, {...f.intent,selection:{...f.intent.selection,generation:2}}, {...f.intent,selection:{...f.intent.selection,registrationIdentity:'replaced'}}, {...f.intent,installationPurpose:'production' as const} ]) await assert.rejects(f.store.reserve(changed));
 await assert.rejects(f.store.reserve(f.intent,reserved.installationId));
 assert.equal(readFileSync(path,'utf8'),before);
 const second={...f.intent,enrollmentId:randomUUID(),selection:{...f.intent.selection,profileId:'second',generation:9}};
 const shared=await f.store.reserve(second,reserved.installationId);
 assert.equal(shared.installationId,reserved.installationId);assert.equal(shared.intent.selection.generation,9);
 assert.deepEqual(readdirSync(join(f.scope.namespaceRoot,'anchors')),[reserved.installationId]);
 assert.equal((await f.store.inspect(second,reserved.installationId)).phase,'reserved');
});

test('Linux reservation preserves exact pending UUID across every persistence interruption',native,async t=>{
 const points: WslEnrollmentFaultPoint[]=['intent-published','anchor-created','anchor-flushed','reserved-staged','before-reserved-rename','after-reserved-rename','reserved-readback'];
 for(const point of points) {
  const f=fixture(t), faulty=new WslLinuxAnchorStore(f.owner,hit=>{if(hit===point)throw new Error('injected '+point);});
  await assert.rejects(faulty.reserve(f.intent),recovery);
  const inspected=await f.store.inspect(f.intent);assert.notEqual(inspected.phase,'not-recorded');
  if(inspected.phase==='not-recorded')throw new Error('missing intent');
  const id=inspected.record.installationId;
  if(point==='anchor-created') {await assert.rejects(f.store.reserve(f.intent),recovery);assert.deepEqual(readdirSync(inspected.record.stateRoot),[]);}
  else {const retried=await f.store.reserve(f.intent);assert.equal(retried.installationId,id);assert.equal(retried.phase,'reserved');}
  assert.deepEqual(readdirSync(join(f.scope.namespaceRoot,'anchors')),[id]);
 }
});

test('Linux namespace initialization uncertainty and anchor substitution retain recovery evidence',native,async t=>{
 const f=fixture(t), faulty=new WslLinuxAnchorStore(f.owner,hit=>{if(hit==='namespace-created')throw new Error('injected initialization');});
 await assert.rejects(faulty.reserve(f.intent),recovery);await assert.rejects(f.store.reserve(f.intent),recovery);
 assert.deepEqual(readdirSync(f.scope.namespaceRoot),[]);
 const g=fixture(t), corrupted=new WslLinuxAnchorStore(g.owner,hit=>{if(hit==='anchor-flushed'){const anchors=join(g.scope.namespaceRoot,'anchors'),id=readdirSync(anchors)[0]!;writeFileSync(join(anchors,id,'sentinel'),'retain',{mode:0o600});throw new Error('injected unknown content');}});
 await assert.rejects(corrupted.reserve(g.intent),recovery);await assert.rejects(g.store.reserve(g.intent),recovery);
 const inspected=await g.store.inspect(g.intent);if(inspected.phase==='not-recorded')throw new Error('missing operation');
 assert.equal(readFileSync(join(inspected.record.stateRoot,'sentinel'),'utf8'),'retain');
});

test('Linux kernel exclusion refuses a competing enrollment and releases only the retained descriptor',native,async t=>{
 const f=fixture(t);let calls=0,ready!:()=>void,release!:()=>void;
 const reached=new Promise<void>(resolve=>{ready=resolve;}), blocked=new Promise<void>(resolve=>{release=resolve;});
 const first=new WslLinuxAnchorStore({authorize:async()=>{if(++calls===3){ready();await blocked;}return f.scope;}});
 const work=first.reserve(f.intent);await Promise.race([reached,work.then(()=>{throw new Error('enrollment finished before the contention gate');})]);
 try {await assert.rejects(f.store.reserve({...f.intent,enrollmentId:randomUUID(),selection:{...f.intent.selection,profileId:'competing'}}),e=>e instanceof WslLinuxEnrollmentError&&e.reason==='busy');}
 finally {release();}
 const reserved=await work;assert.equal((await f.store.reserve(f.intent)).installationId,reserved.installationId);
});

test('Linux partial journals and foreign staged records fence new effects instead of replay or overwrite',native,async t=>{
 const f=fixture(t), reserved=await f.store.reserve(f.intent), operations=join(f.scope.namespaceRoot,'operations');
 const orphan=randomUUID()+'.next.json';writeFileSync(join(operations,orphan),'{',{mode:0o600});
 await assert.rejects(f.store.reserve({...f.intent,enrollmentId:randomUUID()}),recovery);
 assert.equal(readFileSync(join(operations,orphan),'utf8'),'{');assert.deepEqual(readdirSync(join(f.scope.namespaceRoot,'anchors')),[reserved.installationId]);
 const g=fixture(t), guarded=new WslLinuxAnchorStore(g.owner,hit=>{if(hit==='before-reserved-rename'){writeFileSync(join(g.scope.namespaceRoot,'operations',g.intent.enrollmentId+'.json'),'foreign sentinel',{mode:0o600});}});
 await assert.rejects(guarded.reserve(g.intent),recovery);
 assert.equal(readFileSync(join(g.scope.namespaceRoot,'operations',g.intent.enrollmentId+'.json'),'utf8'),'foreign sentinel');
});

test('Linux enrollment capacity is checked before adding an intent or an anchor',native,async t=>{
 const f=fixture(t), original=await f.store.reserve(f.intent), operations=join(f.scope.namespaceRoot,'operations');
 for(let i=0;i<256;i++) {
  const intent={...f.intent,enrollmentId:randomUUID(),selection:{...f.intent.selection,profileId:'p'+i}};
  const pending: WslLinuxReservationRecordV1={...original,intent,intentDigest:wslLinuxEnrollmentIntentDigest(intent),installationId:randomUUID(),phase:'prepared',anchorIdentity:null};
  const value={...pending,stateRoot:join(f.scope.namespaceRoot,'anchors',pending.installationId)};
  writeFileSync(join(operations,intent.enrollmentId+'.json'),canonicalJson(value),{mode:0o600});
 }
 const next={...f.intent,enrollmentId:randomUUID(),selection:{...f.intent.selection,profileId:'overflow'}};
 await assert.rejects(f.store.reserve(next),e=>e instanceof WslLinuxEnrollmentError&&e.reason==='capacity');
 assert.equal(existsSync(join(operations,next.enrollmentId+'.json')),false);assert.deepEqual(readdirSync(join(f.scope.namespaceRoot,'anchors')),[original.installationId]);
});

test('Linux enrollment refuses stale live context before creation and never turns denied metadata into absence',native,async t=>{
 const f=fixture(t);
 for(const scope of [ {...f.scope,bootstrapArtifactDigest:'f'.repeat(64)}, {...f.scope,bootId:randomUUID()}, {...f.scope,uid:f.scope.uid+1} ]) {
  await assert.rejects(new WslLinuxAnchorStore({authorize:async()=>scope}).reserve(f.intent));assert.equal(existsSync(f.scope.namespaceRoot),false);
 }
 const reserved=await f.store.reserve(f.intent), file=join(f.scope.namespaceRoot,'operations',f.intent.enrollmentId+'.json');
 chmodSync(file,0o000);
 try {await assert.rejects(f.store.inspect(f.intent),recovery);}
 finally {chmodSync(file,0o600);}
 const foreign={...f.scope,filesystemUuid:'ffffffff-1111-2222-3333-444444444444'};
 await assert.rejects(new WslLinuxAnchorStore({authorize:async()=>foreign}).reserve(f.intent),recovery);
 assert.equal((await f.store.reserve(f.intent)).installationId,reserved.installationId);
});

test('Linux inspection retains its original intent when caller objects change across authorization',native,async t=>{
 const f=fixture(t);await f.store.reserve(f.intent);
 const mutable=structuredClone(f.intent), original=mutable.enrollmentId;
 const store=new WslLinuxAnchorStore({authorize:async()=>{(mutable as {enrollmentId:string}).enrollmentId=randomUUID();return f.scope;}});
 const inspected=await store.inspect(mutable);
 assert.equal(inspected.enrollmentId,original);assert.equal(inspected.phase,'reserved');
});

test('Known reserved anchors remain metadata references after an application owner populates them',native,async t=>{
 const f=fixture(t), reserved=await f.store.reserve(f.intent), sentinel=join(reserved.stateRoot,'graph.lmdb');
 writeFileSync(sentinel,'application-owned sentinel; never read by enrollment',{mode:0o000});
 try {
  assert.equal((await f.store.inspect(f.intent)).phase,'reserved');
  assert.equal((await f.store.reserve(f.intent)).installationId,reserved.installationId);
  const other={...f.intent,enrollmentId:randomUUID(),selection:{...f.intent.selection,profileId:'other'}};
  assert.equal((await f.store.reserve(other,reserved.installationId)).installationId,reserved.installationId);
  assert.equal(lstatSync(sentinel).mode&0o777,0o000);
 } finally {chmodSync(sentinel,0o600);}
 assert.equal(readFileSync(sentinel,'utf8'),'application-owned sentinel; never read by enrollment');
});

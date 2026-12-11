/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Explicit native cross-host qualification cases, not production controls.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** IDs/outcomes are stable; the controller freezes fresh intent UUIDs into the
 * measured harness before issuing any installer grants. Separate steps permit
 * fresh short-lived trust without editing a live verification transaction. */
export function planWslEnrollmentNativeCases(){
 const cases=[];
 const one=(id,extra={})=>({id,intents:[{label:'first',enrollmentId:randomUUID(),profileSuffix:id,generation:1}],...extra});
 const enroll={id:'enroll',action:'enroll',intent:'first'};
 const pair=()=>[{id:'inject',action:'inject',intent:'first'},{id:'reconcile',action:'reconcile',intent:'first'}];
 cases.push(one('fresh-empty',{steps:[enroll,{id:'retry',action:'enroll',intent:'first'}]}));
 cases.push({id:'independent-profiles',intents:[
  {label:'a1',enrollmentId:randomUUID(),profileSuffix:'history-a',generation:1},
  {label:'a2',enrollmentId:randomUUID(),profileSuffix:'history-a',generation:2},
  {label:'b1',enrollmentId:randomUUID(),profileSuffix:'history-b',generation:1},
 ],steps:[{id:'a1',action:'enroll',intent:'a1'},{id:'a2',action:'enroll',intent:'a2'},
  {id:'b1',action:'enroll-shared',intent:'b1'},{id:'stale-a1',action:'stale',intent:'a1'}]});
 const concurrent=one('concurrent-intents');
 concurrent.intents.push({...concurrent.intents[0],label:'contender',enrollmentId:randomUUID()});
 concurrent.steps=[{id:'contend',action:'concurrent',intent:'first'}];cases.push(concurrent);
 for(const operation of ['prepare','commit'])cases.push(one('lost-ack-'+operation,{fault:{kind:'lost-ack',operation},steps:pair()}));
 for(const stage of ['linux-reserve','host-prepare','linux-readback','host-readback','linux-commit','host-commit']){
  for(const when of ['before','after']){
   const id=when+'-'+stage,fault={kind:'coordinator',point:id,mode:'fault'};
   cases.push(one(id,{fault,steps:pair()}));
  }
 }
 for(const stage of ['linux-reserve','host-prepare','linux-commit','host-commit']){
  cases.push(one('cancel-'+stage,{fault:{kind:'coordinator',point:'after-'+stage,mode:'cancel'},steps:pair()}));
 }
 for(const point of ['intent-published','anchor-flushed','before-reserved-rename','after-reserved-rename','reserved-readback',
  'profile-commit-staged','after-profile-commit-rename','profile-commit-readback']){
  cases.push(one('linux-'+point,{fault:{kind:'linux',point},steps:pair()}));
 }
 for(const action of ['directory-create','file-create','file-write','file-read','file-sync','directory-sync','rename']){
  for(const when of ['before','after']){
   const point=when+'-'+action;cases.push(one('fs-'+point,{fault:{kind:'filesystem',point},steps:pair()}));
  }
 }
 for(const point of ['before-stream-write','after-stream-write','before-file-flush','after-file-flush','after-write','after-flush','after-readback']){
  cases.push(one('host-'+point,{fault:{kind:'host',operation:'prepare',point,occurrence:0,mode:'fault'},steps:pair()}));
 }
 const ids=new Set();
 for(const c of cases){
  assert.match(c.id,/^[a-z][a-z0-9-]{0,43}$/);assert.ok(!ids.has(c.id));ids.add(c.id);
  assert.ok(c.steps.length>0&&c.intents.length>0);
  for(const i of c.intents)assert.ok(i.profileSuffix.length<=43);
 }
 return cases;
}

/** Supplemental immutable-state sentinels use the same actual stores and fixed
 * installer authority. Existing private data is retained across every refusal. */
export function planWslEnrollmentNativeSentinels(){
 const independent=planWslEnrollmentNativeCases().find(c=>c.id==='independent-profiles');
 assert.ok(independent);
 return [independent,...['legacy','empty-existing','partial','denied','missing-record'].map(kind=>({
  id:'sentinel-'+kind,sentinel:kind,
  intents:[{label:'first',enrollmentId:randomUUID(),profileSuffix:'sentinel-'+kind,generation:1}],
  steps:[{id:'refuse',action:'sentinel',intent:'first'}],
 }))];
}

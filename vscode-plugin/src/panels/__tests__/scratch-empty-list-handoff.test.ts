import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
const story='docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001';
const read=async(p:string)=>JSON.parse(await readFile(join(root,p),'utf8'));
const hash=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
test('ScratchEmptyListQualification: source-bound BUILD handoff and critical self-review',async()=>{
 const base=join(root,story),manifest=await read(story+'/build-evidence/t7/final-source-manifest.json');
 assert.equal(Object.keys(manifest.sources).length,407);
 for(const [p,h]of Object.entries(manifest.sources))assert.equal(await hash(join(root,p)),h,p);
 assert.equal(await hash(manifest.archive.path),manifest.archive.sha256,'Exact tested archive');
 const proof=await read(story+'/build-evidence/t7/self-check-evidence.json');
 assert.equal(await hash(join(base,'BUILD-HANDOFF.md')),proof.handoffSha256);
 assert.equal(await hash(join(base,'build-evidence/t7/final-source-manifest.json')),proof.sourceManifestSha256);
 for(const [p,h]of Object.entries(proof.evidence))assert.equal(await hash(join(root,p)),h,p);
 const expected=Array.from({length:7},(_,i)=>'t'+(i+1));
 const plan=await read('.insrc/artifacts/PLAN-1ff6ce85c7138330-s1.json'),tasks=await read('.insrc/artifacts/TASKS-1ff6ce85c7138330-s1.json');
 assert.equal(plan.meta.lifecycle.status,'approved');assert.equal(plan.meta.lifecycle.revision.number,2);
 assert.deepEqual(plan.body.tasks.map((t:{id:string})=>t.id),expected);assert.deepEqual(tasks.body.taskIds,expected);
 const build=await read('.insrc/artifacts/BUILD-1ff6ce85c7138330-s1.json');
 for(const id of expected.slice(0,6))assert.ok(build.body.tasks.some((t:{id:string;passed:boolean})=>t.id===id&&t.passed),id);
 assert.ok(build.body.tasks.every((t:{id:string;passed:boolean})=>expected.includes(t.id)&&(t.id==='t7'||t.passed)),'No unaccounted task or failed predecessor');
 // The registered gate records t7 only after its verdict. Never invent its pass
 // or human approval as a prerequisite for this test running at that gate.
 const presented=await read(story+'/build-evidence/t7/presentation-before-final-validation.json');
 assert.deepEqual(presented.presented,['BUILD-1ff6ce85c7138330-s1']);assert.deepEqual(presented.notPending,[]);
 const t5=await read(story+'/build-evidence/t5/qualification.json');assert.equal(t5.passed,true);
 for(const stage of ['offline','current','floor']){
  const cohort=t5.cohorts[stage],dir=story+'/build-evidence/t5/raw/'+stage+'/'+cohort.runId;
  const result=await read(dir+'/results.json'),closure=await read(dir+'/cleanup.json');
  assert.equal(result.incomplete,false);assert.equal(closure.confirmedClosed,true);
  const sum={pass:0,fail:0,skipped:0,cancelled:0};
  for(const row of result.results){assert.equal(row.code,0);for(const key of Object.keys(sum) as (keyof typeof sum)[])sum[key]+=row.coverage.counts[key];}
  assert.equal(sum.pass,cohort.counts.pass);assert.deepEqual([sum.fail,sum.skipped,sum.cancelled],[0,0,0]);
 }
 for(const path of ['build-evidence/t6/coordinator','build-evidence/t6/journal-rollback/final']){
  const result=await read(story+'/'+path+'/results.json'),closure=await read(story+'/'+path+'/cleanup.json');
  assert.equal(result.incomplete,false);assert.equal(closure.confirmedClosed,true);
  assert.ok(result.results.every((r:{code:number;timedOut:boolean;coverage:{counts:{fail:number;skipped:number}}})=>r.code===0&&!r.timedOut&&r.coverage.counts.fail===0&&r.coverage.counts.skipped===0));
 }
 const t6=await read(story+'/build-evidence/t6/qualification.json');assert.equal(t6.passed,true);assert.equal(t6.cpuProfiles,40);assert.equal(t6.coupledJournalRollback.pass,2);
 const lld=await read('.insrc/artifacts/LLD-1ff6ce85c7138330-s1.json');assert.equal(lld.meta.lifecycle.status,'approved');assert.equal(lld.meta.lifecycle.revision.number,2);
});

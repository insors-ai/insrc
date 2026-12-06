import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const folder='docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/';
const read=(path:string)=>readFileSync(join(root,path));
const json=(path:string)=>JSON.parse(read(path).toString('utf8'));
const digest=(path:string)=>createHash('sha256').update(read(path)).digest('hex');

test('final eleven-task audit binds unique named coverage current qualification and disclosed human exception',()=>{
  const snapshot=json(folder+'T11-AUTHORITATIVE-INPUTS.json');
  const plan=snapshot.PLAN.record, lld=snapshot.LLD.record;
  assert.equal(plan.meta.revision,4); assert.equal(lld.meta.revision,6);
  const tasks=plan.body.tasks;
  assert.deepEqual(tasks.map((t:any)=>t.id),Array.from({length:11},(_,i)=>`t${i+1}`));
  const names=tasks.flatMap((t:any)=>t.tests.map((x:any)=>x.name));
  assert.equal(names.length,36); assert.equal(new Set(names).size,36);
  assert.deepEqual(new Set(plan.body.testStrategyCoverage.map((x:any)=>x.lldStrategyItem)),new Set(names));
  const recorded=snapshot.TESTS.record.body.tasks;
  const q=json(folder+'T10-CONSOLIDATED-QUALIFICATION.json');
  const qualified=q.qualificationDirectory??folder+'consolidated-final-qualification';
  const logs=readLogs(join(root,qualified));
  const renamed: Record<string,string> = {
    'empty body exception never admits HTML aliases or nested and inline markers':
      'empty body exception retains HTML alias inline and non-list nesting guards alongside canonical list carriers',
    'caption rectangle fallback survives scroll resize and clears stale document generations and disposal':
      'caption rectangle fallback survives scroll resize and retains source-edit paint only as searching until fresh results or disposal',
  };
  for(const task of tasks.slice(0,10)){
    const result=recorded.find((t:any)=>t.taskId===task.id); assert.ok(result,task.id);
    assert.equal(result.testsPassed,true,`${task.id}: tests, not judge verdict`);
    assert.deepEqual(new Set(result.tests.map((x:any)=>x.name)),new Set(task.tests.map((x:any)=>x.name)),task.id);
    for(const group of result.tests){
      for(const c of group.cases??[]){
        assert.equal(c.result,'pass',`${task.id}: ${c.title}`);
        const current=renamed[c.title]??c.title;
        assert.ok(logs.includes(`# Subtest: ${current}\n`),`${task.id}: exact current TAP case ${current}`);
        assert.ok(read(c.file).toString('utf8').includes(current),`${task.id}: tracked case still exists`);
      }
      if(group.reported)assert.equal(group.reported.result,'pass');
      assert.ok((group.cases?.length??0)>0||group.reported,group.name);
    }
  }
  for(const table of [q.sourceSha256,q.unchangedAuthoritySha256,q.frozenBuildInputs])
    for(const [path,hash] of Object.entries(table))assert.equal(digest(path),hash,`frozen qualification source ${path}`);
  let evidenceCount=0;
  for(const [stage,result] of Object.entries(q.finalQualification) as [string,any][]){
    assert.equal(result.passed,true,stage);
    for(const entry of result.evidence??[]){assert.equal(digest(entry.path),entry.sha256,entry.path);evidenceCount++;}
  }
  assert.ok(evidenceCount>50,'actual logs and results, not a summary-only audit');
  const offline=json(qualified+'/offline/results.json');
  assert.equal(offline.incomplete,false); assert.ok(offline.results.length>=60);
  assert.equal(offline.results.length,q.finalQualification.offline.files);
  for(const result of offline.results){assert.equal(result.code,0,result.file); assert.equal(result.timedOut,false); assert.equal(result.coverageIncomplete,false); assert.equal(result.coverage.counts.skipped,0);}
  assert.ok(q.finalQualification.offline.counts.pass>=285);
  assert.equal(offline.results.reduce((sum:number,row:any)=>sum+row.coverage.counts.pass,0),q.finalQualification.offline.counts.pass); assert.equal(q.finalQualification.offline.counts.skipped,0);
  const nativeTargets=new Set<string>();
  assert.equal(q.qualifiedAssetBindings.length,12);
  for(const binding of q.qualifiedAssetBindings){
    assert.equal(digest(binding.evidence),binding.sha256);
    const native=json(binding.evidence), result=native.result;
    assert.equal(native.passed??result?.passed,true,binding.evidence);
    nativeTargets.add(native.version??result?.vscode);
    if(binding.stage.endsWith('Native'))assert.ok(native.toolHashes&&native.corpus&&native.sourceHashes,'native tool/corpus/source identity retained');
    else if(binding.stage.endsWith('Performance')){
      assert.ok(native.toolHashes&&native.sourceHashes&&result.runtimeAssets);
      assert.equal(result.bytes,1048576,'original full-bound corpus');
    }else assert.ok(result.sourceSha256&&result.runtimeAssets&&result.privateDisplay,'native edges identity retained');
  }
  assert.deepEqual(nativeTargets,new Set(['1.141.0','1.148.0']));
  assert.equal(snapshot.humanException.task10FormalVerdict,'missing; not represented as passed');
  assert.match(snapshot.humanException.instruction,/move on to task11/);
  assert.equal(snapshot.deferredIssue.record.meta.lifecycle.status,'approved','separate framework issue approved');
  // A future human override is not a formal task10 pass or final BUILD approval.
  assert.equal(snapshot.humanException.finalBuildApproval,'pending; future override intent is not approval');
});

function readLogs(dir:string):string {
  return readdirSync(dir,{withFileTypes:true}).map(entry=>{
    const path=join(dir,entry.name);
    return entry.isDirectory()?readLogs(path):entry.name.endsWith('.tap.txt')?readFileSync(path,'utf8'):'';
  }).join('\n');
}

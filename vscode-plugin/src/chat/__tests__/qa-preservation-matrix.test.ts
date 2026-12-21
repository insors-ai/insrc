import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, readdirSync, lstatSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { qaNativeTemp } from './qa-native-temp.js';
import { observeProcess } from '../session-lock.js';
import { runNativeQualificationFile } from './qa-native-qualification-harness.js';
import { durable, digest, preservationPoints } from './qa-preservation-matrix.js';
import type { MatrixSetup } from './qa-preservation-matrix.js';
const here=dirname(fileURLToPath(import.meta.url));
const titles=['Reached-boundary SIGKILL and I/O matrix retains snapshots and reconciles publication','Cold readers verify exact item mappings and native helper closure'];
const pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
async function runCase(parent:string,point:string,fault:MatrixSetup['fault']){
  const control=join(parent,String(readdirSync(parent).length).padStart(4,'0'));mkdirSync(control,{mode:0o700});
  const child=spawn(process.execPath,['--import','tsx',join(here,'qa-preservation-crash-child.ts'),control,point,fault],{stdio:['ignore','pipe','pipe']});
  const closed=once(child,'close');let stderr='';child.stderr!.on('data',b=>{if(stderr.length<65536)stderr+=b.toString();});child.stdout!.resume();
  let setup:MatrixSetup|undefined,settled=false;
  try{
    const marker=join(control,'reached.json'),until=Date.now()+30000;
    while(!existsSync(marker)){
      if(child.exitCode!==null||child.signalCode!==null)throw Error('Boundary not reached '+point+': '+stderr+(existsSync(join(control,'outcome.json'))?readFileSync(join(control,'outcome.json'),'utf8'):''));
      assert.ok(Date.now()<until,'Owned actor boundary deadline: '+point);await pause(5);
    }
    setup=JSON.parse(readFileSync(join(control,'setup.json'),'utf8'));assert.ok(setup);
    const reached=JSON.parse(readFileSync(marker,'utf8'));assert.equal(reached.point,point);assert.equal(reached.fault,fault);assert.equal(reached.pid,child.pid);
    assert.equal(setup.pid,child.pid);assert.equal(setup.startedAt,reached.startedAt);
    if(point.endsWith(':partial')){assert.ok(reached.event.bytes>0);assert.equal(lstatSync(reached.event.path).size,reached.event.bytes);assert.ok(lstatSync(reached.event.source).size>reached.event.bytes);}
    if(point.endsWith(':temp-partial')||point.endsWith(':temp-created')){
      const prefix='.'+basename(reached.event.path)+'.',pending=readdirSync(dirname(reached.event.path)).filter(n=>n.startsWith(prefix)&&n.endsWith('.pending'));assert.equal(pending.length,1);
      const bytes=readFileSync(join(dirname(reached.event.path),pending[0]!));if(point.endsWith(':temp-created'))assert.equal(bytes.length,0);else{assert.ok(bytes.length>0);assert.throws(()=>JSON.parse(bytes.toString('utf8')));}
    }
    if(point.endsWith(':linked'))assert.equal(lstatSync(reached.event.path).nlink,2,'actual atomic link window');
    if(fault==='SIGKILL'){
      const actor=observeProcess(child.pid!);assert.equal(actor.kind,'present');if(actor.kind==='present')assert.equal(actor.startedAt,setup.startedAt);
      assert.equal(child.kill('SIGKILL'),true);const [code,signal]=await closed;settled=true;assert.equal(code,null);assert.equal(signal,'SIGKILL');
    }else{
      const [code,signal]=await closed;settled=true;assert.equal(code,0,stderr);assert.equal(signal,null);
      assert.equal(JSON.parse(readFileSync(join(control,'outcome.json'),'utf8')).kind,'injected-refusal');
    }
    assert.equal(observeProcess(child.pid!).kind,'absent','Actual child close before any cold reader');
    // Cold inspection cannot edit/delete a previously retained partial file.
    const pending:{path:string;sha256:string;bytes:number}[]=[];
    const scan=(path:string)=>{for(const name of readdirSync(path)){const file=join(path,name),s=lstatSync(file);if(s.isDirectory())scan(file);else if(s.nlink===1&&(name.endsWith('.pending')||file.includes('/chat-migrations/')||file.includes('/migration/retained/')||file.includes('/migration/source-manifest/')||name==='source-snapshot.json')){const b=readFileSync(file);pending.push({path:file,bytes:b.length,sha256:digest(b)});}}};scan(setup.root);
    const cold=spawnSync(process.execPath,['--import','tsx',join(here,'qa-preservation-cold-reader.ts'),control,'--retry-incomplete'],{encoding:'utf8',timeout:30000,maxBuffer:1024*1024});
    assert.equal(cold.status,0,point+' '+fault+': '+cold.stdout+cold.stderr);assert.equal(cold.signal,null);assert.ok(cold.pid);assert.equal(observeProcess(cold.pid!).kind,'absent');
    for(const file of pending){assert.equal(readFileSync(file.path).length,file.bytes);assert.equal(digest(readFileSync(file.path)),file.sha256,'Independent partial bytes retained');}
    const readback=JSON.parse(readFileSync(join(control,'cold.json'),'utf8'));
    const receipt={point,fault,actor:{pid:child.pid,startedAt:setup.startedAt,closed:true},reader:{pid:cold.pid,closed:true},readback,retainedFilesVerified:pending.length,
      custody:'retained-private-fixture',control};durable(join(control,'receipt.json'),receipt);return receipt;
  }finally{
    if(!settled){if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await closed;}
    // Deliberately no recursive removal, including failures. Actual production
    // paths are never supplied; private source/archive/stage evidence remains.
  }
}
if(process.env['INSRC_QA_CUTOVER_NAMESPACE']!=='1'){
  for(const title of titles)test(title,()=>{const {result,closure}=runNativeQualificationFile(fileURLToPath(import.meta.url),title);assert.equal(result.status,0,result.stdout+result.stderr);assert.equal(closure?.waitpidECHILD,true);assert.equal(closure?.rootExitCode,0);});
}else{
  test(titles[0]!,async()=>{
    const parent=qaNativeTemp('preservation-matrix-'),receipts:Awaited<ReturnType<typeof runCase>>[]=[];
    assert.equal(new Set(preservationPoints).size,preservationPoints.length);
    durable(join(parent,'progress.json'),{completed:0,total:preservationPoints.length*2});
    for(const point of preservationPoints)for(const fault of ['SIGKILL','EIO'] as const){receipts.push(await runCase(parent,point,fault));durable(join(parent,'progress.json'),{completed:receipts.length,total:preservationPoints.length*2,last:{point,fault}});}
    assert.equal(receipts.length,preservationPoints.length*2);
    assert.ok(receipts.every(r=>r.readback.state==='published'&&r.readback.mappings>0&&r.readback.aliases>0),'Every reached boundary must complete verified recovery');
    assert.ok(receipts.some(r=>r.readback.recovery==='fresh-import-after-incomplete-refusal'));
    assert.ok(receipts.some(r=>r.readback.recovery==='same-journal'));
    durable(join(parent,'matrix.json'),{version:1,complete:true,points:preservationPoints,receipts,retention:'explicit-after-recovery; no automatic deletion',hardwarePowerLoss:false});
  });
  test(titles[1]!,async()=>{
    const parent=qaNativeTemp('preservation-cold-'),receipts=[];
    for(const point of ['snapshot:copy:partial','stage:copy:partial','publication:journal.staged.json:linked','publication:source-transaction-ready','publication:source-committed','publication:before-destination-commit','publication:destination-published'])
      receipts.push(await runCase(parent,point,'ENOSPC'));
    assert.ok(receipts.every(r=>r.readback.state==='published'));assert.ok(receipts.some(r=>r.readback.recovery==='fresh-import-after-incomplete-refusal'));
    assert.ok(receipts.filter(r=>r.readback.recovery==='fresh-import-after-incomplete-refusal').every(r=>r.readback.generationId!==r.readback.originalGenerationId&&r.readback.migrationId!==r.readback.originalMigrationId));
    assert.ok(receipts.filter(r=>r.readback.state==='published').every(r=>r.readback.mappings>0&&r.readback.aliases>0));
    durable(join(parent,'matrix.json'),{version:1,complete:true,kind:'cold-readers-and-space-faults',receipts,retention:'explicit-after-recovery; no automatic deletion'});
  });
}

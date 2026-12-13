/** Review diagnostic: a passing test confirms a defect, not product qualification. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { qaOutcomeFixture } from '../../../../../../vscode-plugin/src/chat/__tests__/qa-outcome-fixture.js';
import { runNativeQualificationFile } from '../../../../../../vscode-plugin/src/chat/__tests__/qa-native-qualification-harness.js';
import { createSessionQueueWorker } from '../../../../../../vscode-plugin/src/chat/chat-queue-worker.js';
import type { QueuedTurnRunner } from '../../../../../../vscode-plugin/src/chat/chat-queue-worker.js';
import type { TurnOutcome } from '../../../../../../vscode-plugin/src/chat/chat-queue-store.js';
import { captureQaNativeChild, qaNativeChildReceipt, qaNativeChildStatus } from '../../../../../../vscode-plugin/src/chat/qa-native-child.js';
import { readQaHeadObservation } from '../../../../../../vscode-plugin/src/chat/qa-queue-outcomes.js';
const title='review diagnostic: disposed worker strands an otherwise successful native delivery';
if(process.env['INSRC_QA_CUTOVER_NAMESPACE']!=='1') {
 test(title,()=>{const {result,closure}=runNativeQualificationFile(fileURLToPath(import.meta.url),title);assert.equal(result.status,0,result.stdout+result.stderr);assert.equal(closure?.waitpidECHILD,true);assert.equal(closure?.rootExitCode,0);});
} else {
 test(title,async()=>{
  const f=await qaOutcomeFixture();let resolve!: (outcome:TurnOutcome)=>void;
  let hooks:any,packet:any,calls=0,ordinaryCalls=0;const result=new Promise<TurnOutcome>(r=>{resolve=r;});
  const callbacks=new Map<number,()=>void>();let sequence=0;
  const timers={setTimeout(fn:()=>void,_ms:number){const id=++sequence;callbacks.set(id,fn);return id;},clearTimeout(id:unknown){callbacks.delete(Number(id));}};
  const runner:QueuedTurnRunner={async run(){ordinaryCalls++;return {kind:'done'};},runQa(p,h){packet=p;hooks=h;calls++;return result;}};
  const make=()=>createSessionQueueWorker({store:f.a,claim:f.claim,runner,now:()=>1000,timers,qaAdmission:{intent:()=>undefined,capability:f.sessions.qa!}});
  let first=make(),second:ReturnType<typeof make>|undefined,child:ReturnType<typeof spawn>|undefined,closed:Promise<unknown>|undefined;
  const cycle=async(n:number)=>{for(let i=0;i<n;i++){const work=[...callbacks.values()];callbacks.clear();for(const fn of work)fn();await new Promise(r=>setTimeout(r,10));}};
  try{
   for(let i=0;i<50&&!hooks;i++)await cycle(1);assert.equal(calls,1);assert.ok(hooks&&packet);
   assert.equal(hooks.shouldSpawn(packet.token.turnId),true);
   child=spawn(process.execPath,['-e',"process.stdout.write('ready');process.stdin.once('data',()=>process.exit(0))"],{detached:true,stdio:['pipe','pipe','pipe']});
   closed=once(child,'close');await once(child.stdout!,'data');
   const native=captureQaNativeChild(child,true,{sessionId:'chat',turnId:packet.token.turnId,generation:1,offset:0});assert.ok(native);const receipt=qaNativeChildReceipt(native)!;
   hooks.spawn({qaChild:native,pid:receipt.pid,startedAt:receipt.startedAt,exited:closed.then(()=>{})});await cycle(3);
   const before=readQaHeadObservation(await f.observe())!.record!;assert.equal(before.delivery?.state,'running');
   assert.ok(first.submit({sessionId:'chat',text:'ordinary after accepted outcome',origin:'typed',attachments:[]}).ok);await cycle(2);assert.equal(ordinaryCalls,0);
   first.dispose();
   hooks.event({kind:'done',turnId:packet.token.turnId,ok:true,sessionId:'actual-native'});child.stdin!.end('exit');await closed;resolve({kind:'done'});await cycle(10);
   const afterDispose=readQaHeadObservation(await f.observe())!.record!;
   second=make();await cycle(20);
   const afterReplacement=readQaHeadObservation(await f.observe())!.record!;
   const nativeState=qaNativeChildStatus(native),evidence=f.a.qaDispatch!.evidence(packet.token);
   assert.equal(nativeState,'departed');assert.ok(evidence.terminals.some(t=>t.event.ok===true&&t.event.sessionId==='actual-native'));
   const queued=f.a.list().find(r=>r.text==='ordinary after accepted outcome');assert.equal(queued?.state,'queued');assert.equal(ordinaryCalls,0);
   const proof={diagnosticOnly:true,confirmsDefect:true,calls,ordinaryCalls,queuedState:queued?.state,actualNativeState:nativeState,terminalReceipts:evidence.terminals,before:before.delivery,afterDispose:afterDispose.delivery,afterReplacement:afterReplacement.delivery,gate:f.a.qa!.read('chat'),internalLeases:f.a.snapshot(1000).internalLeases};
   writeFileSync(new URL('dispose-repro-'+process.env['INSRC_TEST_RUN_ID']+'.json',import.meta.url),JSON.stringify(proof,null,2)+'\n');
   assert.equal(afterDispose.delivery?.state,'running','defect witness: known success is never reconciled after disposal');
   assert.equal(afterReplacement.delivery?.state,'running','replacement worker cannot finish the same live host owner');assert.equal(calls,1,'no unsafe replay');
  }finally{first.dispose();second?.dispose();if(child&&child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await closed;callbacks.clear();f.close();}
 });
}

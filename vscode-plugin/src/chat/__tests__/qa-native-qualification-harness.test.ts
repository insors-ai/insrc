import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { nativeQualificationHarness, nativePrompt, NativeQualificationBlocked, nativeBudgets, runNativeQualificationFile, qaClaudeMcpConfigHash } from './qa-native-qualification-harness.js';
const titles = ['native provider qualification harness enforces serial owned runs and complete evidence', 'native qualification timeouts retain actual process ownership until verified closure'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
 for (const title of titles) test(title, () => {
  const {result:run,budgets,closure}=runNativeQualificationFile(fileURLToPath(import.meta.url),title);
  assert.equal(budgets.effectiveFileMs,nativeBudgets.fileMs);assert.ok(budgets.remainingRunMs>nativeBudgets.fileMs);
  assert.equal(run.status, 0, run.stdout + run.stderr); assert.equal(closure?.waitpidECHILD,true); assert.equal(closure?.rootExitCode,0); assert.ok(closure.adopted.length>0,'real orphan descendants are reaped while the native scope waits for group departure'); assert.match(run.stdout, /# fail 0/);
 });
} else {
 const root = join(process.env['INSRC_QA_T20_EVIDENCE_DIR'] ?? 'docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T20', 'run-' + randomUUID());
 mkdirSync(root, { recursive: true });
 const fixtureScript = fileURLToPath(new URL('./qa-native-qualification-child.mjs', import.meta.url));
 const options = (name: string) => ({ kind:'fixture' as const, provider:'codex' as const, fixtureScript, evidencePath:join(root,name+'.json') });
 test(titles[0]!, async () => {
  const config={numStartups:1,mcpServers:{owned:{command:'node',args:['server.js']}},projects:{'/fixture':{mcpServers:{},enabledMcpjsonServers:[],disabledMcpjsonServers:[]}}};
  const original=qaClaudeMcpConfigHash(JSON.stringify(config));assert.equal(qaClaudeMcpConfigHash(JSON.stringify({...config,numStartups:2,projects:{...config.projects,'/new':{mcpServers:{},disabledMcpjsonServers:[]}}})),original);
  assert.notEqual(qaClaudeMcpConfigHash(JSON.stringify({...config,mcpServers:{owned:{command:'false'}}})),original);
  assert.notEqual(qaClaudeMcpConfigHash(JSON.stringify({...config,disabledMcpjsonServers:['owned']})),original);
  assert.notEqual(qaClaudeMcpConfigHash(JSON.stringify({...config,enableAllProjectMcpServers:false})),original);
  const old = process.env['INSRC_QA_NATIVE_QUALIFY']; delete process.env['INSRC_QA_NATIVE_QUALIFY'];
  try { await assert.rejects(nativeQualificationHarness({ provider:'codex', kind:'native', evidencePath:join(root,'opt-in-blocked.json') }), (e: unknown) => e instanceof NativeQualificationBlocked && e.reason === 'explicit-native-opt-in-required'); }
  finally { if (old !== undefined) process.env['INSRC_QA_NATIVE_QUALIFY'] = old; }
  const savedEnv={path:process.env['PATH'],live:process.env['INSRC_LIVE_TESTS'],native:process.env['INSRC_QA_NATIVE_QUALIFY']};
  try { process.env['PATH']='';process.env['INSRC_LIVE_TESTS']='1';process.env['INSRC_QA_NATIVE_QUALIFY']='1';await assert.rejects(nativeQualificationHarness({provider:'claude',kind:'native',evidencePath:join(root,'missing-binary.json')}),/binary-unavailable/); }
  finally {for(const [key,value]of [['PATH',savedEnv.path],['INSRC_LIVE_TESTS',savedEnv.live],['INSRC_QA_NATIVE_QUALIFY',savedEnv.native]] as const){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
  for(const [suffix,reason]of [['AUTH','authentication-unavailable'],['QUOTA','quota-unavailable'],['CAPABILITY','capability-unavailable'],['DONE_FALSE','provider-failed'],['NO_QA','native-terminal-without-qa']]as const){
   const opts=options('negative-'+suffix),h=await nativeQualificationHarness(opts);
   try{h.submit('NATIVE_FAILURE_'+suffix);
    if(suffix==='NO_QA'){await assert.rejects(h.pending(),/native-terminal-without-qa/);assert.equal(h.evidence.observerTimeout,undefined,'actual settled closure fails without consuming the observer deadline');}
    else await h.wait(()=>h.evidence.processes.length===1&&h.evidence.processes[0].state==='departed'&&h.evidence.events.some((e:any)=>e.kind==='done'||e.kind==='error'),'negative-child-not-closed',10_000);
   }finally{await h.close();}
   const e=JSON.parse(readFileSync(opts.evidencePath,'utf8'));assert.equal(e.status,'blocked');assert.equal(e.blockedReason,reason);assert.equal(e.finalProcesses[0].state,'departed');
   if(suffix==='DONE_FALSE')assert.ok(e.events.some((v:any)=>v.kind==='done'&&v.ok===false));
  }
  const incompleteOptions=options('negative-incomplete'),incomplete=await nativeQualificationHarness(incompleteOptions);
  try{incomplete.submit();await incomplete.wait(async()=>(await incomplete.record())?.phase==='pending','incomplete-producer-not-ready',10_000);}finally{await incomplete.close();}
  assert.equal(JSON.parse(readFileSync(incompleteOptions.evidencePath,'utf8')).blockedReason,'qualification-incomplete');
  for (const kind of ['submitted','rejected','cancelled'] as const) {
   const opts = options(kind), h = await nativeQualificationHarness(opts);
   try {
    await assert.rejects(nativeQualificationHarness(options(kind+'-concurrent')), /serial-owner-retained/);
    const original=readFileSync(opts.evidencePath,'utf8');await assert.rejects(nativeQualificationHarness(opts),/evidence-path-already-reserved/);assert.equal(readFileSync(opts.evidencePath,'utf8'),original);
    h.submit(); await h.wait(async () => (await h.record())?.phase === 'pending', 'canonical-question-unavailable', 20_000);
    const first = (await h.record())!; assert.equal(first.request.questions.length,4); assert.equal(h.evidence.processes.length,1);
    h.disconnect(); h.reattach(); await h.wait(() => h.generation > 1, 'reattach-generation-unavailable', 5000); assert.deepEqual((await h.record())!.request,first.request);
    h.submit('FIFO_NATIVE_MARKER'); await new Promise(r=>setTimeout(r,100)); assert.equal(h.evidence.processes.length,1,'ordinary correction remains queued');
    await h.resolve(kind === 'submitted' ? { kind, omittedQuestionIds:[], answers:[{questionId:'go',value:{type:'boolean',value:true}},{questionId:'one',value:{type:'single',optionId:'a'}},{questionId:'many',value:{type:'multiple',optionIds:['a','b']}},{questionId:'text',value:{type:'text',text:'Native fixed qualification'}}] } : {kind});
    await h.wait(async () => (await h.record())?.delivery?.state === 'completed', 'native-outcome-not-completed', 20_000);
    await h.wait(() => h.evidence.processes.length === 3 && h.evidence.processes.every((p:any)=>p.state==='departed') && h.evidence.requests.every((r:any)=>r.terminalOk===true), 'fifo-correction-not-closed', 20_000);
    const final = (await h.record())!; assert.equal(final.terminal!.response.outcome.kind,kind); assert.equal(h.evidence.decisions.length,0); assert.equal(h.evidence.requests[1].replyHash,createHash('sha256').update('NATIVE_ACK').digest('hex'));
    assert.equal(h.evidence.requests[1].resume.nativeSessionId,h.evidence.events.find((e:any)=>e.nativeSessionId)?.nativeSessionId);
    assert.equal(h.evidence.requests[2].resume.nativeSessionId,h.evidence.requests[1].resume.nativeSessionId);
    assert.ok(h.evidence.actions.some((a:any)=>a.type==='observe-session-output') || h.evidence.actions.some((a:any)=>a.type==='disconnect'));
   } finally { await h.close(); }
   const e = JSON.parse(readFileSync(opts.evidencePath,'utf8')); assert.equal(e.status,'complete'); assert.equal(e.queueSettledBeforeDispose,true); assert.equal(e.evidenceClass,'fixture'); assert.equal(e.binary.path,process.execPath); assert.equal(e.binary.version,process.version); assert.equal(e.finalProcesses.length,3); assert.ok(e.finalProcesses.every((p:any)=>p.state==='departed'&&p.receipt.startedAt)); assert.ok(Object.keys(e.outputHashes).length>0); assert.deepEqual(e.sources,e.sourcesAfter); assert.ok(e.processes.every((p:any)=>p.argvHash.length===64&&p.argv.every((a:any)=>a.sha256.length===64))); assert.ok(!JSON.stringify(e).includes('Native fixed qualification')); assert.equal(e.globalConfigMutation,false);
  }
  const endedOptions=options('completed-then-no-qa'),ended=await nativeQualificationHarness(endedOptions);
  try{
   ended.submit();await ended.pending();await ended.resolve({kind:'cancelled'});
   await ended.wait(async()=>(await ended.record())?.delivery?.state==='completed'&&ended.evidence.processes.every((p:any)=>p.state==='departed'),'initial decision settles before a later no-QA turn',10_000);
   const original=JSON.stringify((await ended.record())!.terminal);
   ended.submit('NATIVE_FAILURE_NO_QA');await assert.rejects(ended.pending(),/native-terminal-without-qa/);
   assert.equal(ended.evidence.observerTimeout,undefined);assert.equal(JSON.stringify((await ended.record())!.terminal),original);
  }finally{await ended.close();}
  assert.equal(JSON.parse(readFileSync(endedOptions.evidencePath,'utf8')).blockedReason,'native-terminal-without-qa');
  for (const action of ['retry-delivery','skip-delivery','restart-session','cancel-request'] as const) {
   const opts=options(action),h=await nativeQualificationHarness(opts);
   try {
    h.submit();await h.wait(async()=>(await h.record())?.phase==='pending','recovery-request-unavailable',10_000);
    if(action==='cancel-request') {
     await h.recover(action);await h.wait(async()=>(await h.record())?.terminal?.response.outcome.kind==='cancelled','cancel-request-not-persisted',10_000);
     await h.wait(async()=>(await h.record())?.delivery?.state==='completed','cancel-request-outcome-not-completed',10_000);
    } else {
     writeFileSync(join(h.evidence.requests[0].cwd,'fixture-fail-next-delivery'),'owned');await h.resolve({kind:'cancelled'});
     await h.wait(async()=>(await h.record())?.delivery?.state==='blocked','deliberate-native-error-not-blocked',10_000);
     const before=JSON.stringify((await h.record())!.terminal);await h.recover(action);
     if(action==='restart-session') {
      await h.wait(()=>h.queue.qaControls?.read(h.sessionId)?.phase==='settled','restart-receipt-not-settled',15_000);
      const r=(await h.record())!;assert.equal(JSON.stringify(r.terminal),before);await h.recover('retry-delivery');
     }
     await h.wait(async()=>(await h.record())?.delivery?.state===(action==='skip-delivery'?'skipped':'completed'),'explicit-recovery-not-settled',15_000);
     assert.equal(JSON.stringify((await h.record())!.terminal),before);
    }
    assert.equal(h.evidence.decisions.length,0);
   } finally {await h.close();}
  }
 });
 test(titles[1]!, async () => {
  const opts = options('observer-timeout'), h = await nativeQualificationHarness(opts);
  try {
   h.submit('HOLD_NATIVE_FIXTURE'); await h.wait(()=>h.evidence.processes.length===1&&existsSync(join(h.evidence.requests[0].cwd,'fixture-orphan-spawned')),'fixture-spawn-unavailable',10_000);
   await assert.rejects(h.wait(()=>false,'deliberate-observer-timeout',50),/deliberate-observer-timeout/);
   assert.equal(h.evidence.observerTimeout.nativeStates[0],'live'); assert.ok(h.queue.snapshot(Date.now()).leases.some(l=>l.sessionId===h.sessionId));
   await assert.rejects(nativeQualificationHarness(options('timeout-concurrent')),/serial-owner-retained/);
   assert.ok(existsSync(h.dir)); assert.equal(h.evidence.processes.length,1); h.stop();
   await h.wait(()=>h.evidence.processes[0].state==='departed','actual-stop-not-closed',10_000);
  } finally { await h.close(); }
  const e = JSON.parse(readFileSync(opts.evidencePath,'utf8')); assert.equal(e.status,'blocked'); assert.equal(e.blockedReason,'deliberate-observer-timeout'); assert.equal(e.finalProcesses[0].state,'departed'); assert.equal(e.budgets.observerMs,nativeBudgets.observerMs); assert.ok(e.budgets.observerMs>300_000);
  const next=await nativeQualificationHarness(options('after-positive-closure'));await next.close();
 });
}

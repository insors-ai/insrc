import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { nativeQualificationHarness, nativePrompt, NativeQualificationBlocked, nativeBudgets } from './qa-native-qualification-harness.js';
const titles = ['native provider qualification harness enforces serial owned runs and complete evidence', 'native qualification timeouts retain actual process ownership until verified closure'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
 for (const title of titles) test(title, () => {
  const env: NodeJS.ProcessEnv = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
  const run = spawnSync('unshare', ['-U','--map-current-user','-pf','--mount-proc','--kill-child=SIGKILL',process.execPath,'--import','tsx','--test','--test-reporter=tap','--test-name-pattern='+title,fileURLToPath(import.meta.url)], { env, encoding:'utf8', timeout:180_000, maxBuffer:4*1024*1024 });
  assert.equal(run.status, 0, run.stdout + run.stderr); assert.match(run.stdout, /# fail 0/);
 });
} else {
 const root = join(process.env['INSRC_QA_T20_EVIDENCE_DIR'] ?? 'docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T20', 'run-' + randomUUID());
 mkdirSync(root, { recursive: true });
 const fixtureScript = fileURLToPath(new URL('./qa-native-qualification-child.mjs', import.meta.url));
 const options = (name: string) => ({ kind:'fixture' as const, provider:'codex' as const, fixtureScript, evidencePath:join(root,name+'.json') });
 test(titles[0]!, async () => {
  const old = process.env['INSRC_QA_NATIVE_QUALIFY']; delete process.env['INSRC_QA_NATIVE_QUALIFY'];
  try { await assert.rejects(nativeQualificationHarness({ provider:'codex', kind:'native', evidencePath:join(root,'opt-in-blocked.json') }), (e: unknown) => e instanceof NativeQualificationBlocked && e.reason === 'explicit-native-opt-in-required'); }
  finally { if (old !== undefined) process.env['INSRC_QA_NATIVE_QUALIFY'] = old; }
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
    await h.wait(() => h.evidence.processes.length === 3 && h.evidence.processes.every((p:any)=>p.state==='departed'), 'fifo-correction-not-closed', 20_000);
    const final = (await h.record())!; assert.equal(final.terminal!.response.outcome.kind,kind); assert.equal(h.evidence.decisions.length,0); assert.equal(h.evidence.requests[1].replyHash,createHash('sha256').update('NATIVE_ACK').digest('hex'));
    assert.equal(h.evidence.requests[1].resume.nativeSessionId,h.evidence.events.find((e:any)=>e.nativeSessionId)?.nativeSessionId);
    assert.equal(h.evidence.requests[2].resume.nativeSessionId,h.evidence.requests[1].resume.nativeSessionId);
    assert.ok(h.evidence.actions.some((a:any)=>a.type==='observe-session-output') || h.evidence.actions.some((a:any)=>a.type==='disconnect'));
   } finally { await h.close(); }
   const e = JSON.parse(readFileSync(opts.evidencePath,'utf8')); assert.equal(e.status,'complete'); assert.equal(e.evidenceClass,'fixture'); assert.equal(e.binary.path,process.execPath); assert.equal(e.binary.version,process.version); assert.equal(e.finalProcesses.length,3); assert.ok(e.finalProcesses.every((p:any)=>p.state==='departed'&&p.receipt.startedAt)); assert.ok(Object.keys(e.outputHashes).length>0); assert.deepEqual(e.sources,e.sourcesAfter); assert.ok(e.processes.every((p:any)=>p.argvHash.length===64&&p.argv.every((a:any)=>a.sha256.length===64))); assert.ok(!JSON.stringify(e).includes('Native fixed qualification')); assert.equal(e.globalConfigMutation,false);
  }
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
   h.submit('HOLD_NATIVE_FIXTURE'); await h.wait(()=>h.evidence.processes.length===1,'fixture-spawn-unavailable',10_000);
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

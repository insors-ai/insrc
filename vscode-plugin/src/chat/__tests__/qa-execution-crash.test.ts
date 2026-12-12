import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, writeFileSync, existsSync, rmSync, mkdirSync, statfsSync, statSync } from 'node:fs';
import { join, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { release } from 'node:os';
import { createHash } from 'node:crypto';
import { qaNativeParent } from './qa-native-temp.js';
import { qaMetadataHash } from '../qa-origin-binding.js';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { qaWait } from './qa-session-panel-fixture.js';
import { observeProcess } from '../session-lock.js';
import { captureQaNativeChild, qaNativeChildReceipt } from '../qa-native-child.js';
import { createQaRecoveryControl } from '../qa-recovery-control.js';
import { createQaRecoveryBridge } from '../qa-recovery-bridge.js';
import type { QaRecoverAction } from '../qa-recovery-protocol.js';

const titles = ['native recovery execution crash boundaries preserve decisions without duplicate dispatch', 'independent recovery owner races retain occupancy and reject late callbacks'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const result = spawnSync('unshare', ['-Urpf', '--mount-proc', '--kill-child=SIGKILL', process.execPath, '--import', 'tsx', '--test', '--test-reporter=tap', '--test-name-pattern=' + title, fileURLToPath(import.meta.url)], { env, encoding: 'utf8', timeout: 480000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(result.status, 0, result.stdout + result.stderr); assert.match(result.stdout, /# fail 0/);
  });
} else {
const evidenceRoot = process.env['INSRC_QA_T17_EVIDENCE_DIR'] ?? 'docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T17';
const digest = (path: string) => existsSync(path) ? { bytes: statSync(path).size, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') } : null;
async function actor(input: unknown, script = './qa-execution-crash-child.ts') {
  const proc = spawn('/bin/bash', ['-c', 'exec "$@" > >(cat)', 't17-owned-actor', process.execPath, '--import', 'tsx', fileURLToPath(new URL(script, import.meta.url)), JSON.stringify(input)], { stdio: ['pipe', 'pipe', 'pipe'] });
  const closed = once(proc, 'close'); let stderr = '', pending = ''; const lines: any[] = [];
  proc.stdout!.on('data', chunk => { pending += String(chunk); for (;;) { const end = pending.indexOf('\n'); if (end < 0) break; const text = pending.slice(0, end); pending = pending.slice(end + 1); if (text) lines.push(JSON.parse(text)); } }); proc.stderr!.on('data', chunk => { stderr += String(chunk); });
  return { proc, lines, closed, async wait(predicate: (value: any) => boolean) { await qaWait(() => lines.some(predicate) || proc.exitCode !== null || proc.signalCode !== null, 'owned native actor status'); const found = lines.find(predicate); assert.ok(found, stderr + '\n' + JSON.stringify(lines)); return found; },
    async stopOwner(){if(proc.exitCode===null&&proc.signalCode===null){const exited=once(proc,'exit');proc.kill('SIGKILL');await exited;}},
    async close(releaseFile?: string) { if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL'); if (releaseFile) writeFileSync(releaseFile, 'exit'); let timer: ReturnType<typeof setTimeout> | undefined; try { return await Promise.race([closed, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error('Owned native actor descriptors did not close: ' + stderr)), 10000); })]); } finally { if (timer) clearTimeout(timer); } },
  };
}
function expectedRecord(data: any, record: any) {
  const before = data.before, expected = structuredClone(before);
  if (data.mode.startsWith('normal-')) {
    if (record.revision === before.revision) return expected;
    const kind = data.mode.slice(7); assert.ok(['submitted', 'rejected', 'cancelled'].includes(kind));
    const at = record.terminal?.at; assert.ok(Number.isFinite(Date.parse(at))); assert.ok(Date.parse(at) >= data.startedAt - 1000 && Date.parse(at) <= Date.now() + 1000);
    const outcome = kind === 'submitted' ? { kind, answers: [{ questionId: 'q', value: { type: 'boolean', value: false } }], omittedQuestionIds: [] } : { kind };
    return { ...expected, revision: before.revision + 1, phase: 'resolved', terminal: { resolutionId: 'normal-decision', at, response: { version: 1, requestId: before.identity.requestId, requestHash: before.identity.requestHash, resolutionId: 'normal-decision', outcome } }, delivery: { state: 'ready', resolutionId: 'normal-decision' } };
  }
  if (data.mode === 'dispatch') {
    // Allowed physical heads are complete transitions, never a partial response.
    const state = record.delivery.state; assert.ok(['ready', 'launch-intent', 'running', 'completed'].includes(state));
    const increments = { ready: 0, 'launch-intent': 1, running: 2, completed: 3 } as const;
    expected.revision += increments[state as keyof typeof increments];
    if (state !== 'ready') { assert.ok(data.token); expected.delivery = state === 'launch-intent' ? { state, resolutionId: 'decision', attemptId: data.token.attemptId } : state === 'running' ? { state, resolutionId: 'decision', attemptId: data.token.attemptId, continuationTurnId: data.token.turnId, pid: data.receiver.pid, startedAt: data.receiver.startedAt } : { state, resolutionId: 'decision', continuationTurnId: data.token.turnId }; }
    return expected;
  }
  if (record.revision === before.revision) return expected;
  const prepared = data.prepared; assert.equal(prepared?.kind, 'recover'); const authorization = prepared.authorization;
  expected.revision++; expected.phase = 'resolved';
  if (data.mode === 'cancel') { const resolutionId = authorization.cancellationResolutionId; assert.ok(resolutionId); expected.terminal = { resolutionId, at: authorization.at, response: { version: 1, requestId: before.identity.requestId, requestHash: before.identity.requestHash, resolutionId, outcome: { kind: 'cancelled' } } }; expected.delivery = { state: 'ready', resolutionId }; }
  else expected.delivery = data.mode === 'skip' ? { state: 'skipped', resolutionId: 'decision', recoveryId: 't17-recovery', at: authorization.at } : { state: 'launch-intent', resolutionId: 'decision', attemptId: authorization.nextAttemptId };
  return expected;
}
async function runBoundary(mode: string, point: string, fault = false) {
  const child = await actor({ mode, point, fault }); let data: any, cold: Awaited<ReturnType<typeof actor>> | undefined;
  try {
    const admitted = await child.wait(value => value.admitted); const metadata = admitted.metadata;
    assert.ok(resolve(metadata).startsWith(resolve(qaNativeParent) + sep));
    const reached = await child.wait(value => value.reached === point || value.done); assert.equal(reached.reached, point, 'declared boundary must actually execute: ' + mode + '/' + point+' '+(reached.error??''));
    data = JSON.parse(readFileSync(metadata, 'utf8')); assert.equal(dirname(metadata), data.dir); assert.ok(data.reached.includes(point));
    if (point.endsWith('-transaction')) assert.equal(reached.insideTransaction, true, 'actual pre-commit native write witness');
    if (fault) await child.wait(value => value.done);
    await child.stopOwner();assert.ok(child.proc.exitCode !== null || child.proc.signalCode !== null);
    const live=mode==='dispatch'&&data.receiver&&!existsSync(data.release)||mode==='restart'&&point==='initialization-terminal';
    if(live){const pid=mode==='dispatch'?data.receiver.pid:data.initializationPid;assert.equal(observeProcess(pid).kind,'present','actual native receiver stays live after its owner has exited');}
    const rawBefore = Object.fromEntries([data.paths.head, data.paths.rows, data.path, data.path + '-wal', data.path + '-shm'].map(path => [path, digest(path)]));
    const effectsBefore = existsSync(data.effect) ? readFileSync(data.effect, 'utf8') : '';
    cold = await actor({ mode: 'cold', metadata }); const restored = await cold.wait(value => value.cold); await cold.closed;
    assert.equal(cold.proc.exitCode, 0); assert.equal(restored.headKind, 'verified');
    if(live){assert.equal(restored.snapshot.internalLeases?.length,1,'owner loss with live native work retains actual execution occupancy');assert.equal(restored.calls,0,'cold dispatcher cannot repeat live external work');}
    const closed=await child.close(data.release);if(!fault)assert.equal(closed[1],'SIGKILL','actual process-loss signal must be observed');const started=child.lines.filter(value=>value.nativeStarted).map(value=>value.nativeStarted),ended=child.lines.filter(value=>value.nativeClosed).map(value=>value.nativeClosed);assert.deepEqual(ended.sort(),started.sort(),'every actual receiver closed its retained lifetime descriptor');
    if(mode.startsWith('normal-')&&fault)assert.equal(child.lines.some(value=>value.acknowledged),false,'uncertain native publication cannot produce a saved acknowledgement');
    if(mode!=='dispatch'&&!fault&&['head-sync-before','head-directory-before','head-temp','head-temp-sync','head-rename-before'].includes(point))assert.equal(restored.record.revision,data.before.revision,'pre-publication witness preserves the old complete head');
    if(mode==='dispatch'){const launch=['launch-head:head-rename-after','launch-head','launch-reconcile-transaction','launch-reconcile','launch-receipt-transaction','launch-receipt','spawn-reservation-transaction','spawn-reservation','spawn-grant','spawned-before-receipt','scope-child-receipt-transaction','scope-child-receipt','dispatch-child-receipt-transaction','dispatch-child-receipt'];const running=['running-head','running-reconcile','native-terminal-transaction','native-terminal','native-exit','scope-sealed-transaction','scope-sealed','closure-receipt-transaction','closure-receipt','completed-head:head-temp'];const completed=['completed-head:head-rename-after','completed-head','completed-reconcile-transaction','completed-reconcile','dispatch-retired-transaction','dispatch-retired','completed-cleanup'];assert.equal(restored.record.delivery.state,completed.includes(point)?'completed':running.includes(point)?'running':launch.includes(point)?'launch-intent':'ready','cold head matches the explicitly reached dispatch stage');}
    if(mode!=='dispatch'&&!fault){const published=['head-rename-after','head-sync-after','head-directory-after','ack-before','ack-after','control-settled','control-settled-transaction','recovery-closure','recovery-closure-transaction','recovery-ack-before','recovery-ack-after'].includes(point);if(published)assert.equal(restored.record.revision,data.before.revision+1,'post-publication witness requires the complete new head');}
    const expected = expectedRecord(data, restored.record); assert.deepEqual(restored.record, expected); assert.equal(restored.recordHash, qaMetadataHash(expected));
    assert.equal(existsSync(data.effect) ? readFileSync(data.effect, 'utf8') : '', effectsBefore, 'cold reconciliation cannot repeat an external effect');
    const effects = effectsBefore.trim() ? effectsBefore.trim().split('\n').map((line: string) => JSON.parse(line)) : [];
    assert.ok(effects.length <= 1); if (mode === 'dispatch' && effects.length) assert.equal(effects[0].hash, data.responseHash, 'one exact immutable canonical outcome reached the real receiver');
    if (mode === 'dispatch' && restored.priorAttempts.some((value: any) => value.native_receipts_json || value.dispatch_receipt_json)) assert.equal(restored.calls, 0, 'uncertain prior reservation/receipt is never blindly reissued');
    if (restored.record.terminal && data.before.terminal) assert.deepEqual(restored.record.terminal, data.before.terminal);
    assert.ok(restored.projection?.recovery.actions.includes('check-status')); assert.ok(restored.projection?.recovery.actions.includes('recover-new-chat'));
    return { mode, point, fault, reached: data.reached, insideTransaction: reached.insideTransaction, ownerClosed: closed, liveNativeAfterOwnerExit:!!live,nativeStarts: started.length, nativeLifetimeClosures: ended.length, coldProcessClosed: true, recordHash: restored.recordHash, expectedHash: qaMetadataHash(expected), delivery: restored.record.delivery?.state, controlPhases: restored.controls.map((value: any) => value.state), attemptStates: restored.attempts.map((value: any) => value.state), retainedInternalOccupancy: restored.snapshot.internalLeases?.length ?? 0, coldDispatchCalls: restored.calls, externalEffects: effects.map((value: any) => ({ hash: value.hash, initialization: value.initialization })), rawBefore, rawAfter: Object.fromEntries(Object.keys(rawBefore).map(path => [path, digest(path)])) };
  } finally { if (data) await child.close(data.release); else await child.close(); if (cold) await cold.close(); if (data) rmSync(data.dir, { recursive: true, force: true }); }
}
test(titles[0]!, async () => {
  const cases: any[] = [];
  const heads = ['head-sync-before', 'head-directory-before', 'head-temp', 'head-temp-sync', 'head-rename-before', 'head-rename-after', 'head-sync-after', 'head-directory-after'];
  const matrix: Array<{ mode: string; points: string[] }> = [
    ...['normal-submitted', 'normal-rejected', 'normal-cancelled'].map(mode => ({ mode, points: [...heads, 'ack-before', 'ack-after'] })),
    ...['skip', 'retry', 'cancel', 'restart'].map(mode => ({ mode, points: ['control-claim-transaction', 'control-claim', 'control-checking-transaction', 'control-checking', 'recovery-prepare-transaction', 'recovery-prepared', 'control-saving-transaction', 'control-saving', ...heads, 'recovery-closure-transaction', 'recovery-closure', 'control-settled-transaction', 'control-settled', 'recovery-ack-before', 'recovery-ack-after', ...(mode === 'restart' ? ['initialization-reserved', 'initialization-granted', 'initialization-spawned', 'initialization-receipt', 'initialization-terminal', 'initialization-completed'] : [])] })),
    { mode: 'dispatch', points: ['ready-head', 'outcome-upsert-transaction', 'outcome-upsert', 'dispatch-claim-transaction', 'dispatch-claim', 'execution-scope-transaction', 'execution-scope', 'launch-head:head-temp', 'launch-head:head-rename-after', 'launch-head', 'launch-reconcile-transaction', 'launch-reconcile', 'launch-receipt-transaction', 'launch-receipt', 'spawn-reservation-transaction', 'spawn-reservation', 'spawn-grant', 'spawned-before-receipt', 'scope-child-receipt-transaction', 'scope-child-receipt', 'dispatch-child-receipt-transaction', 'dispatch-child-receipt', 'running-head', 'running-reconcile', 'native-terminal-transaction', 'native-terminal', 'native-exit', 'scope-sealed-transaction', 'scope-sealed', 'closure-receipt-transaction', 'closure-receipt', 'completed-head:head-temp', 'completed-head:head-rename-after', 'completed-head', 'completed-reconcile-transaction', 'completed-reconcile', 'dispatch-retired-transaction', 'dispatch-retired', 'completed-cleanup'] },
  ];
  for (const item of matrix) for (const point of item.points) cases.push(await runBoundary(item.mode, point));
  for (const mode of ['normal-cancelled', 'skip']) for (const point of heads) cases.push(await runBoundary(mode, point, true));
  mkdirSync(evidenceRoot, { recursive: true }); writeFileSync(join(evidenceRoot, 'native-execution-boundaries.json'), JSON.stringify({ node: process.version, os: process.platform, kernel: release(), filesystemType: statfsSync(qaNativeParent).type, declared: matrix, declaredFaults: { modes: ['normal-cancelled', 'skip'], points: heads }, cases, scope: 'Reached native process-loss/I/O-exception witnesses on this filesystem. Node receiver stand-ins; no authenticated CLI or physical power-loss claim.' }, null, 2) + '\n');
});
async function lateNativeStop() {
  const f=await qaOutcomeFixture();let receiver:ReturnType<typeof spawn>|undefined,closed:Promise<unknown>|undefined,other:Awaited<ReturnType<typeof actor>>|undefined;
  try {
    assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(),null).kind,'applied');const reservation=f.a.qaDispatch!.claim(await f.observe(),f.claim);assert.ok(reservation);const token=reservation.token;
    const scope=f.a.qaControls!.openExecution({sessionId:'chat',continuationKey:token.key,epoch:token.epoch});assert.ok(scope);
    const binding=await f.sessions.qa!.bind!({identity:f.identity,qaVersion:2,currentViewGeneration:()=>-1,owns:value=>value===token.epoch&&f.a.qaDispatch!.owns(token),verifiesProducer:()=>false});
    let record=(await f.bind.read(f.identity))!;assert.ok((await binding.commitHost({kind:'delivery-transition',identity:f.identity,expectedRevision:record.revision,resolutionId:'decision',next:{state:'launch-intent',resolutionId:'decision',attemptId:token.attemptId},ownershipToken:token.epoch})).ok);assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(),token.attemptId).kind,'applied');assert.equal(f.a.qaDispatch!.launch(token,await f.observe()),true);
    const ticket=scope.reserveLaunch();assert.ok(ticket);assert.equal(scope.shouldSpawn(ticket),true);const stopping=join(f.dir,'stopping');
    receiver=spawn(process.execPath,['-e',"process.on('SIGTERM',()=>{require('node:fs').writeFileSync("+JSON.stringify(stopping)+",'observed');setTimeout(()=>process.exit(0),700)});process.stdout.write('ready');setInterval(()=>{},1000)"],{detached:true,stdio:['ignore','pipe','pipe']});closed=once(receiver,'close');await once(receiver.stdout!,'data');const capability=captureQaNativeChild(receiver,true,{sessionId:'chat',turnId:token.turnId,generation:1,offset:0});assert.ok(capability);const receipt=qaNativeChildReceipt(capability)!;assert.equal(scope.attach(ticket,capability),true);assert.equal(f.a.qaDispatch!.attach(token,capability),true);
    record=(await f.bind.read(f.identity))!;assert.ok((await binding.commitHost({kind:'delivery-transition',identity:f.identity,expectedRevision:record.revision,resolutionId:'decision',next:{state:'running',resolutionId:'decision',attemptId:token.attemptId,continuationTurnId:token.turnId,pid:receipt.pid,startedAt:receipt.startedAt},ownershipToken:token.epoch})).ok);assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(),token.attemptId).kind,'applied');record=(await f.bind.read(f.identity))!;
    const target={...f.identity,viewGeneration:1},action:QaRecoverAction={type:'qa-recover',target,expectedRevision:record.revision,resolutionId:'decision',expectedAttemptId:token.attemptId,recoveryId:'actual-late-stop',action:'stop-and-recover'};
    other=await actor({home:f.home,workspaceRoot:f.workspaceRoot,globalStorageRoot:f.globalStorageRoot,localRoot:f.localRoot,action},'./qa-control-owner-child.ts');const remote=await other.wait(value=>value.token&&value.owner);
    const control=createQaRecoveryControl({store:f.a,capability:f.sessions.qa!,owner:f.claim,currentView:()=>target});const pending=control.request(action);
    await qaWait(()=>existsSync(stopping),'actual native SIGTERM handler before delayed exit');assert.equal(f.b.qaControls!.read('chat')?.phase,'stopping');const old=f.a.qaControls!.read('chat')!.token;
    const handed=f.a.qaControls!.handoff(old,remote.owner);assert.equal(handed.kind,'observe');assert.equal(handed.current?.phase,'unknown');const current=handed.current!.token;
    const scopeBytes=String(f.raw.prepare("SELECT process_scope_json FROM session_leases WHERE session_id='chat'").get()?.['process_scope_json']);
    await pending;await closed;assert.equal(f.a.qaControls!.read('chat')?.token.epoch,current.epoch);assert.equal(f.a.qaControls!.read('chat')?.phase,'unknown','actual late Stop completion cannot settle a newer owner');assert.equal(f.a.qaControls!.phase(old,'settled'),false);assert.equal(f.a.snapshot(1000).internalLeases?.length,1,'late callback cannot refund actual occupancy');assert.equal(String(f.raw.prepare("SELECT process_scope_json FROM session_leases WHERE session_id='chat'").get()?.['process_scope_json']),scopeBytes);assert.deepEqual((await f.bind.read(f.identity))!.terminal,record.terminal);
    return {nativeStopObserved:true,nativeReceiverClosed:true,oldEpoch:old.epoch,currentEpoch:current.epoch,latePromiseSettledWithoutReplacingCurrent:true,retainedInternalOccupancy:1,scopeHash:qaMetadataHash(scopeBytes),terminalHash:qaMetadataHash(record.terminal)};
  }finally{if(receiver&&receiver.exitCode===null&&receiver.signalCode===null)receiver.kill('SIGKILL');await closed;await other?.close();f.close();}
}
test(titles[1]!, async () => {
  const late=await lateNativeStop();
  const f = await qaOutcomeFixture(); const children: Awaited<ReturnType<typeof actor>>[] = [];
  try {
    const before = readFileSync(f.paths.head, 'utf8');
    const action: QaRecoverAction = { type: 'qa-recover', target: { ...f.identity, viewGeneration: 1 }, expectedRevision: f.record.revision, resolutionId: 'decision', recoveryId: 'first-native-owner', action: 'skip-delivery' };
    const first = await actor({ home: f.home, workspaceRoot: f.workspaceRoot, globalStorageRoot: f.globalStorageRoot, localRoot: f.localRoot, action }, './qa-control-owner-child.ts'); children.push(first); const original = await first.wait(value => value.token && value.owner);
    assert.equal(f.a.qaControls!.reclaim(original.token, f.claim).kind, 'refresh', 'a live owner never expires on a presentation deadline');
    const second = await actor({ home: f.home, workspaceRoot: f.workspaceRoot, globalStorageRoot: f.globalStorageRoot, localRoot: f.localRoot, action: { ...action, recoveryId: 'competing-native-owner' } }, './qa-control-owner-child.ts'); children.push(second); await second.closed; assert.notEqual(second.proc.exitCode, 0, 'independent writer cannot replace an unsettled control');
    await first.close(); const reclaimed = f.a.qaControls!.reclaim(original.token, f.claim); assert.equal(reclaimed.kind, 'observe'); assert.equal(reclaimed.current?.phase, 'unknown'); assert.notEqual(reclaimed.current?.token.epoch, original.token.epoch);
    assert.equal(f.a.qaControls!.phase(original.token, 'settled'), false, 'dead-owner callback cannot settle a new epoch');
    const head = await f.observe(); assert.equal(f.a.qaRecovery!.prepare(original.token, head, { kind: 'qa-process-proof' }), undefined, 'serialized proof cannot recreate native authority');
    assert.equal(f.a.qaDispatch!.claim(head, f.claim), undefined, 'unknown control keeps ordinary outcome dispatch fenced');
    const bridge = createQaRecoveryBridge({ store: f.a, capability: f.sessions.qa!, owner: f.claim, changed() {} }).bindHost(() => action.target);
    const status = await bridge.project(action.target); assert.ok(status?.recovery.actions.includes('check-status')); assert.ok(status?.recovery.actions.includes('recover-new-chat')); bridge.dispose();
    assert.equal(readFileSync(f.paths.head, 'utf8'), before); assert.equal(observeProcess(first.proc.pid).kind, 'absent');
    mkdirSync(evidenceRoot, { recursive: true }); writeFileSync(join(evidenceRoot, 'native-owner-races.json'), JSON.stringify({ node: process.version, actualLateStop:late,originalEpoch: original.token.epoch, newEpoch: reclaimed.current?.token.epoch, independentlyRejectedWriter: true, ownerClosed: true, immutableHeadHash: qaMetadataHash(before), uncertainControlRetained: true, staleCallbackRefused: true, observationalEscape: status?.recovery.actions }, null, 2) + '\n');
  } finally { for (const child of children) await child.close(); f.close(); }
});
}

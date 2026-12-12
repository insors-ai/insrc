/** Owned T17 actor. All faults wrap real native operations; stdout carries hashes/status only. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, writeFileSync, writeSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { nodeSessionFilesFs, createFileChatSessionStore } from '../session-file-store.js';
import type { SessionFilesFs } from '../session-file-store.js';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { DatabaseSync } from 'node:sqlite';
import { createQaStorageRegistration } from '../qa-storage-inventory.js';
import { observeProcess } from '../session-lock.js';
import { observeQaOutcome, readQaHeadObservation } from '../qa-queue-outcomes.js';
import { createQaDispatcher } from '../qa-dispatch-coordinator.js';
import { createQaRecoveryBridge } from '../qa-recovery-bridge.js';
import { qaMetadataHash, qaMetadataJson } from '../qa-origin-binding.js';
import { captureQaNativeChild, qaNativeChildReceipt } from '../qa-native-child.js';
import { createQaWidgetController } from '../qa-widget-controller.js';
import { createQaRecoveryActions } from '../qa-recovery-actions.js';
import { initializeQaRestart } from '../qa-restart-initializer.js';
import { createProviderRegistry, nodeSpawner } from '../cli-adapter.js';
import { createSessionOutput } from '../session-output.js';
import type { QaRecoverAction } from '../qa-recovery-protocol.js';

const input = JSON.parse(process.argv[2]!);
const status = (value: unknown) => writeSync(1, JSON.stringify(value) + '\n');
if (input.mode === 'cold') {
  const data = JSON.parse(readFileSync(input.metadata, 'utf8'));
  const registration = createQaStorageRegistration({ insrcHome: data.home, workspaceRoot: data.workspaceRoot, globalStorageRoot: data.globalStorageRoot });
  const queue = createChatQueueStore({ path: data.path, openDatabase: path => new DatabaseSync(path) as unknown as SqliteDatabase, now: () => Date.now(), mode: 'session-leases', pluginVersion: 't17-cold', protectLegacyWriters: true, storageRegistration: registration, qa: {} });
  const actual = observeProcess(process.pid); assert.equal(actual.kind, 'present'); if (actual.kind !== 'present') throw Error('native reader identity');
  const owner = { windowKey: 'cold', pid: process.pid, pidStartedAt: actual.startedAt }; queue.presence(owner);
  const sessions = createFileChatSessionStore({ root: data.localRoot, lockRoot: join(data.home, 'chat-file-locks'), repoKey: data.identity.repoKey });
  const inspection = await sessions.qa!.inspect!(data.identity); assert.equal(inspection.kind, 'supported');
  const record = inspection.records.find((value: any) => value.identity.requestHash === data.identity.requestHash)!; assert.ok(record);
  const head = await observeQaOutcome(sessions.qa!, data.identity);
  const target = { ...data.identity, viewGeneration: 99 };
  const bridge = createQaRecoveryBridge({ store: queue, capability: sessions.qa!, owner, changed() {} }).bindHost(() => target);
  const projection = await bridge.project(target);
  const raw = new DatabaseSync(data.path);const priorAttempts=raw.prepare('SELECT attempt_id,state,dispatch_receipt_json,native_receipts_json FROM qa_attempts').all();
  let calls = 0;
  const dispatcher = createQaDispatcher({ store: queue, capability: sessions.qa!, owner, changed() {}, runner: { async run() { throw Error('not an ordinary row'); }, async runQa() { calls++; return { kind: 'failed', error: 'Cold probe does not execute external work', acted: false }; } } });
  for (let i = 0; i < 3; i++) await dispatcher.pump();
  status({ cold: true, record, events: readQaHeadObservation(head)?.events, recordHash: qaMetadataHash(record), priorAttempts, headKind: readQaHeadObservation(head)?.status, calls, projection, snapshot: queue.snapshot(Date.now()),
    controls: raw.prepare('SELECT recovery_id,state,owner_epoch,operation_json,restart_preparation_json FROM qa_controls').all(),
    attempts: raw.prepare('SELECT attempt_id,state,dispatch_receipt_json,native_receipts_json,closure_proof_json,result_receipt_json FROM qa_attempts').all() });
  dispatcher.dispose(); bridge.dispose(); raw.close(); queue.close();
} else {
  let armed = false, operation = '', fired = false, renamed = false, inTransaction = false;
  let metadata: any, metadataPath = '';
  const freeze = new Int32Array(new SharedArrayBuffer(4));
  const reached: string[] = [];
  const checkpoint = (point: string) => {
    if (!armed || input.point !== point || fired) return;
    fired = true; reached.push(point);
    metadata.reached=[...reached];metadata.inTransaction=inTransaction;writeFileSync(metadataPath, JSON.stringify(metadata));
    status({ reached: point, metadata: metadataPath, insideTransaction: inTransaction });
    if (input.fault) throw Error('Reached native T17 fault: ' + point);
    Atomics.wait(freeze, 0, 0);
  };
  const database = (db: SqliteDatabase): SqliteDatabase => ({
    exec(sql) { db.exec(sql); if (/^BEGIN/i.test(sql)) inTransaction = true; if (/^(COMMIT|ROLLBACK)/i.test(sql)) inTransaction = false; },
    function(name, fn) { db.function!(name, fn); }, close() { db.close(); },
    prepare(sql) { const statement = db.prepare(sql); return { get: (...args) => statement.get(...args), all: (...args) => statement.all(...args), run(...args) {
      const value = statement.run(...args);
      if (armed && /^(INSERT|UPDATE|DELETE)/i.test(sql.trim()) && operation) { assert.ok(inTransaction, 'the witness is inside the actual SQLite write transaction'); checkpoint(operation + '-transaction'); }
      return value;
    } }; },
  });
  const headPath = (path: string) => metadata && path === metadata.paths.head;
  const temporary = (path: string) => metadata && path.startsWith(metadata.paths.head + '.') && path.endsWith('.tmp');
  const fsPoint=(point:string)=>{const stack=new Error().stack??'';if(!stack.includes('publishQaHead'))return;if(metadata)metadata.publicationWitness=stack.split('\n').slice(1,9);if(operation)checkpoint(operation+':'+point);checkpoint(point);};
  const files: SessionFilesFs = { ...nodeSessionFilesFs,
    writeExclusive(path, bytes) { nodeSessionFilesFs.writeExclusive!(path, bytes); if (temporary(path)) fsPoint('head-temp'); },
    syncFile(path) { nodeSessionFilesFs.syncFile!(path); if (temporary(path)) fsPoint('head-temp-sync'); else if (headPath(path)) fsPoint(renamed ? 'head-sync-after' : 'head-sync-before'); },
    rename(from, to) { if (headPath(to)) fsPoint('head-rename-before'); nodeSessionFilesFs.rename(from, to); if (headPath(to)) { renamed = true; fsPoint('head-rename-after'); } },
    syncDirectory(path) { nodeSessionFilesFs.syncDirectory!(path); if (metadata && path === dirname(metadata.paths.head)) fsPoint(renamed ? 'head-directory-after' : 'head-directory-before'); },
  };
  const normal = input.mode.startsWith('normal-'), cancelling = input.mode === 'cancel';
  const f = await qaOutcomeFixture({ resolve: !normal && !cancelling, retainProducerLease: cancelling, files, database });
  if (input.mode === 'normal-submitted') { const record = (await f.bind.read(f.identity))!; assert.ok((await f.bind.mutate({ kind: 'patch-draft', target: { identity: f.identity, viewGeneration: 1, expectedRevision: record.revision }, questionId: 'q', answer: { questionId: 'q', value: { type: 'boolean', value: false } }, activeQuestionId: 'q' })).ok); }
  let priorAttemptId:string|undefined;
  if(['skip','retry','restart'].includes(input.mode)){
    assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(),null).kind,'applied');const held=f.a.qaDispatch!.claim(await f.observe(),f.claim);assert.ok(held);priorAttemptId=held.token.attemptId;
    const scope=f.a.qaControls!.openExecution({sessionId:held.token.sessionId,continuationKey:held.token.key,epoch:held.token.epoch});assert.ok(scope);
    const binding=await f.sessions.qa!.bind!({identity:f.identity,qaVersion:2,currentViewGeneration:()=>-1,owns:value=>value===held.token.epoch&&f.a.qaDispatch!.owns(held.token),verifiesProducer:()=>false});
    let record=(await f.bind.read(f.identity))!;assert.ok((await binding.commitHost({kind:'delivery-transition',identity:f.identity,expectedRevision:record.revision,resolutionId:'decision',next:{state:'launch-intent',resolutionId:'decision',attemptId:held.token.attemptId},ownershipToken:held.token.epoch})).ok);
    assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(),held.token.attemptId).kind,'applied');assert.equal(f.a.qaDispatch!.launch(held.token,await f.observe()),true);
    scope.seal();const closure=scope.status().proof;assert.ok(closure);assert.equal(f.a.qaDispatch!.closure(held.token,closure),true);
    record=(await f.bind.read(f.identity))!;assert.ok((await binding.commitHost({kind:'delivery-transition',identity:f.identity,expectedRevision:record.revision,resolutionId:'decision',next:{state:'blocked',resolutionId:'decision',reason:'failed',message:'Native pre-launch failure with positive no-child proof.'},ownershipToken:held.token.epoch})).ok);assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(),held.token.attemptId).kind,'applied');
    assert.equal(f.a.snapshot(1000).internalLeases?.length,1,'retain the actual closed execution until recovery retires it');
  }
  const before = (await f.bind.read(f.identity))!;
  metadataPath = join(f.dir, 't17-metadata.json');
  metadata = { dir: f.dir, home: f.home, workspaceRoot: f.workspaceRoot, globalStorageRoot: f.globalStorageRoot, localRoot: f.localRoot, path: f.path, paths: f.paths, identity: f.identity, before,
    mode: input.mode, point: input.point, startedAt: Date.now(), release: join(f.dir, 'release-native'), effect: join(f.dir, 'external-effects.jsonl'), nativeReady: join(f.dir, 'native-ready.json'),bootstrap:join(f.dir,'native-bootstrap.json') };
  writeFileSync(metadataPath, JSON.stringify(metadata)); status({ admitted: true, metadata: metadataPath }); armed = true;
  const step = async <T>(name: string, work: () => T | Promise<T>): Promise<T> => { operation = name; const result = await work(); operation = ''; checkpoint(name); return result; };
  // Lifetime fd duplicates this owned actor's stdout. Its parent cannot observe
  // descriptor closure until every actual native receiver has exited too.
  const receiverScript = (initialization: boolean) => `const fs=require('node:fs'),crypto=require('node:crypto');const lifetime=fs.openSync('/proc/'+process.ppid+'/fd/1','w');fs.writeSync(lifetime,JSON.stringify({nativeStarted:process.pid})+'\\n');fs.writeFileSync(${JSON.stringify(metadata.bootstrap)},String(process.pid));let text='';process.stdin.setEncoding('utf8');process.stdin.on('data',v=>text+=v);process.stdin.on('end',()=>{if(!text){fs.writeSync(lifetime,JSON.stringify({nativeClosed:process.pid,noInput:true})+'\\n');process.exit(0);}const event={pid:process.pid,hash:crypto.createHash('sha256').update(text).digest('hex'),initialization:${initialization}};const fd=fs.openSync(${JSON.stringify(metadata.effect)},'a');fs.writeSync(fd,JSON.stringify(event)+'\\n');fs.fsyncSync(fd);fs.closeSync(fd);fs.writeFileSync(${JSON.stringify(metadata.nativeReady)},JSON.stringify(event));process.stdout.write(${JSON.stringify(initialization ? JSON.stringify({ type: 'thread.started', thread_id: 'new-t17-native' }) + '\n' + JSON.stringify({ type: 'turn.completed' }) + '\n' : JSON.stringify({ kind: 'done', ok: true, sessionId: 'actual-native' }) + '\n')});const timer=setInterval(()=>{if(fs.existsSync(${JSON.stringify(metadata.release)})){clearInterval(timer);fs.writeSync(lifetime,JSON.stringify({nativeClosed:process.pid})+'\\n');process.exit(0)}},5);});`;
  try {
    if (normal) {
      const outcome = input.mode === 'normal-submitted' ? { kind: 'submitted' as const, answers: [{ questionId: 'q', value: { type: 'boolean' as const, value: false } }], omittedQuestionIds: [] } : { kind: input.mode === 'normal-rejected' ? 'rejected' as const : 'cancelled' as const };
      const target = { ...f.identity, viewGeneration: 1 };
      const controller = createQaWidgetController({ store: f.bind, initialRecord: before, currentTarget: () => target, post(message) { if (message.type === 'qa-state' && message.projection.record.terminal && message.projection.saveState === 'saved') { checkpoint('ack-before'); status({ acknowledged: true, recordHash: qaMetadataHash(message.projection.record) }); checkpoint('ack-after'); } } });
      await controller.handle({ type: 'qa-resolve', target, expectedRevision: before.revision, resolutionId: 'normal-decision', outcome }); controller.dispose();
    } else if (input.mode === 'dispatch') {
      checkpoint('ready-head'); assert.equal((await step('outcome-upsert', async () => f.a.qaOutcomes!.reconcile(await f.observe(), null))).kind, 'applied');
      const reservation=await step('dispatch-claim',async()=>f.a.qaDispatch!.claim(await f.observe(),f.claim));assert.ok(reservation);
      metadata.token=reservation.token;metadata.responseHash=qaMetadataHash(reservation.item.response);writeFileSync(metadataPath,JSON.stringify(metadata));
      const token=reservation.token,scope=await step('execution-scope',()=>f.a.qaControls!.openExecution({sessionId:token.sessionId,continuationKey:token.key,epoch:token.epoch}));assert.ok(scope);
      const publish=async(next:any)=>{const observed=readQaHeadObservation(await f.observe());assert.ok(observed?.record);const binding=await f.sessions.qa!.bind!({identity:f.identity,qaVersion:2,currentViewGeneration:()=>-1,owns:candidate=>candidate===token.epoch&&f.a.qaDispatch!.owns(token),verifiesProducer:()=>false});const result=await binding.commitHost({kind:'delivery-transition',identity:f.identity,expectedRevision:observed.record.revision,resolutionId:'decision',next,ownershipToken:token.epoch});assert.ok(result.ok);return result;};
      await step('launch-head',()=>publish({state:'launch-intent',resolutionId:'decision',attemptId:token.attemptId}));
      assert.equal((await step('launch-reconcile',async()=>f.a.qaOutcomes!.reconcile(await f.observe(),token.attemptId))).kind,'applied');
      assert.equal(await step('launch-receipt',async()=>f.a.qaDispatch!.launch(token,await f.observe())),true);
      const ticket=await step('spawn-reservation',()=>scope.reserveLaunch());assert.ok(ticket);assert.equal(await step('spawn-grant',()=>scope.shouldSpawn(ticket)),true);
      const native=spawn(process.execPath,['-e',receiverScript(false)],{detached:true,stdio:['pipe','pipe','pipe']});const closed=once(native,'close');native.stderr!.resume();native.stdin!.on('error',()=>{});
      const actual=captureQaNativeChild(native,true,{sessionId:'chat',turnId:token.turnId,generation:1,offset:0});assert.ok(actual);metadata.receiver=qaNativeChildReceipt(actual);writeFileSync(metadataPath,JSON.stringify(metadata));
      const terminal=once(native.stdout!,'data');native.stdin!.end(qaMetadataJson(reservation.item.response));const [wire]=await terminal;const event=JSON.parse(String(wire));assert.equal(event.ok,true);checkpoint('spawned-before-receipt');
      assert.equal(await step('scope-child-receipt',()=>scope.attach(ticket,actual)),true);assert.equal(await step('dispatch-child-receipt',()=>f.a.qaDispatch!.attach(token,actual)),true);
      await step('running-head',()=>publish({state:'running',resolutionId:'decision',attemptId:token.attemptId,continuationTurnId:token.turnId,pid:metadata.receiver.pid,startedAt:metadata.receiver.startedAt}));
      assert.equal((await step('running-reconcile',async()=>f.a.qaOutcomes!.reconcile(await f.observe(),token.attemptId))).kind,'applied');
      assert.equal(await step('native-terminal',()=>f.a.qaDispatch!.terminal(token,{...event,turnId:token.turnId},actual)),true);assert.equal(scope.status().proof,undefined);
      writeFileSync(metadata.release,'exit');await closed;checkpoint('native-exit');await step('scope-sealed',()=>scope.seal());const proof=scope.status().proof;assert.ok(proof);
      assert.equal(await step('closure-receipt',()=>f.a.qaDispatch!.closure(token,proof)),true);
      await step('completed-head',()=>publish({state:'completed',resolutionId:'decision',continuationTurnId:token.turnId}));
      assert.equal((await step('completed-reconcile',async()=>f.a.qaOutcomes!.reconcile(await f.observe(),token.attemptId))).kind,'applied');
      assert.equal(await step('dispatch-retired',async()=>f.a.qaDispatch!.retire(token,await f.observe())),true);
      await step('completed-cleanup',async()=>f.a.qaOutcomes!.reconcile(await f.observe(),token.attemptId));
    } else {
      const action: QaRecoverAction = { type: 'qa-recover', target: { ...f.identity, viewGeneration: 1 }, expectedRevision: before.revision, recoveryId: 't17-recovery', action: cancelling ? 'cancel-request' : input.mode === 'retry' ? 'retry-delivery' : input.mode === 'restart' ? 'restart-session' : 'skip-delivery', ...(before.terminal ? { resolutionId: before.terminal.resolutionId } : {}),...(priorAttemptId?{expectedAttemptId:priorAttemptId}:{}) };
      const selection = { provider: 'codex' as const, cwd: f.workspaceRoot, permissionMode: 'manual' as const, runConfig: { model: 'original', effort: 'high' } };
      const observed = await f.observe(); const claim = await step('control-claim', () => f.a.qaControls!.claim(action, { target: action.target, record: before,...(priorAttemptId?{blockedAttemptId:priorAttemptId}:{}) }, observed, f.claim, input.mode === 'restart' ? selection : undefined)); assert.equal(claim.kind, 'owned'); if (claim.kind !== 'owned') throw Error('native control not owned');
      metadata.control = claim.token; writeFileSync(metadataPath, JSON.stringify(metadata));
      await step('control-checking', () => f.a.qaControls!.begin(claim.token, 'checking'));
      const controls = { ...f.a.qaControls!, phase(...args: Parameters<NonNullable<typeof f.a.qaControls>['phase']>) { operation = 'control-' + args[1]; const result = f.a.qaControls!.phase(...args); operation = ''; if (result) checkpoint('control-' + args[1]); return result; } };
      const recovery = { ...f.a.qaRecovery!, prepare(...args: Parameters<NonNullable<typeof f.a.qaRecovery>['prepare']>) { operation = 'recovery-prepare'; const result = f.a.qaRecovery!.prepare(...args); operation = ''; if (result) { metadata.prepared = result; writeFileSync(metadataPath, JSON.stringify(metadata)); checkpoint('recovery-prepared'); } return result; }, closure(...args: Parameters<NonNullable<typeof f.a.qaRecovery>['closure']>) { operation = 'recovery-closure'; const result = f.a.qaRecovery!.closure(...args); operation = ''; if (result) checkpoint('recovery-closure'); return result; } };
      const providers = createProviderRegistry({ isInstalled: id => id === 'codex', sessionOutput: createSessionOutput({ root: join(f.dir, 'output'), pollMs: 5 }), spawn(_binary, _args, options) { const child = nodeSpawner(process.execPath, ['-e', receiverScript(true)], options); metadata.initializationPid = child.pid;const until=Date.now()+5000;while(!existsSync(metadata.bootstrap)&&Date.now()<until)Atomics.wait(freeze,0,0,5);assert.equal(existsSync(metadata.bootstrap),true,'actual initialization receiver retains lifetime fd before owner loss'); writeFileSync(metadataPath, JSON.stringify(metadata)); checkpoint('initialization-spawned'); return child; } });
      const wrappedProviders = { available: providers.available, get(id: Parameters<typeof providers.get>[0]) { const adapter = providers.get(id); return { ...adapter, async *run(request: Parameters<typeof adapter.run>[0], options: Parameters<typeof adapter.run>[1]) { const actual = { ...options, shouldSpawn(turnId: string) { const result = options!.shouldSpawn!(turnId); if (result) checkpoint('initialization-granted'); return result; }, onSpawn(child: any) { options!.onSpawn!(child); metadata.initializationReceipt = child.qaChild ? qaNativeChildReceipt(child.qaChild) : undefined; writeFileSync(metadataPath, JSON.stringify(metadata)); checkpoint('initialization-receipt'); } }; for await (const event of adapter.run(request, actual)) { if (event.kind === 'done') { checkpoint('initialization-terminal'); writeFileSync(metadata.release, 'exit'); } yield event; } } }; } };
      const actions = createQaRecoveryActions({ store: { ...f.a, qaControls: controls, qaRecovery: recovery }, capability: f.sessions.qa!, currentView: () => action.target, initializeRestart: async permit => { checkpoint('initialization-reserved');const watch=setInterval(()=>{const output=join(f.dir,'output','chat.ndjson');if(metadata.initializationPid&&existsSync(metadata.nativeReady)&&existsSync(output)&&readFileSync(output,'utf8').includes('\"type\":\"turn.completed\"')){checkpoint('initialization-terminal');writeFileSync(metadata.release,'exit');}},5);try { const fresh = await initializeQaRestart(wrappedProviders, permit); checkpoint('initialization-completed'); return fresh; }catch(error){metadata.initializationError=error instanceof Error?error.message:String(error);writeFileSync(metadataPath,JSON.stringify(metadata));throw error;}finally{clearInterval(watch);} } });
      const result = await actions.perform(action, claim.token, await f.observe()); if(result.status==='settled')checkpoint('recovery-ack-before'); status({ recoveryResult: result.status }); if(result.status==='settled')checkpoint('recovery-ack-after');
    }
    status({ done: true, reached, record: await f.bind.read(f.identity) });
  } catch (error) { status({ done: true, reached, error: error instanceof Error ? error.name+': '+error.message : 'unknown' }); }
  finally { armed = false; writeFileSync(metadata.release, 'exit'); f.raw.close();f.a.close();f.b.close();f.legacy.close(); }
}

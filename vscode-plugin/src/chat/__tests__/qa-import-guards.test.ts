import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { legacySnapshotFixture } from './qa-legacy-fixture.js';
import { captureQaLegacySnapshot } from '../qa-legacy-snapshot.js';
import { stageQaGeneration } from '../qa-generation-stage.js';
import { readQaCreatedGeneration, registerQaGenerationStagingWriter, bindQaGenerationProfile } from '../qa-generation-ownership.js';
import { captureQaGenerationScope } from '../qa-generation-paths.js';
import { createQaStorageRegistration, registerQaStorageFunction } from '../qa-storage-inventory.js';
import { inspectQaGenerationImportAdmission, installQaImportedExecutionGuards, verifyQaImportGuards, qaGenerationMayExecute, qaGenerationMayRestoreContext, createQaGenerationImportAdmission } from '../qa-import-guards.js';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase, NewMessage } from '../chat-queue-store.js';
import { observeProcess } from '../session-lock.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { createChatPanelHost } from '../chat-panel.js';
import type { ChatPanelChannel, ChatPanelHostDeps } from '../chat-panel.js';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { createSessionQueueWorker } from '../chat-queue-worker.js';
import type { QueuedTurnRunner } from '../chat-queue-worker.js';
import { readQaDispatchGrant, takeQaDispatchGrant } from '../qa-dispatch-ledger.js';
import { readQaRestartPermit } from '../qa-restart-binding.js';
import type { QaRecoverAction } from '../qa-recovery-protocol.js';
import { createApprovalQueue } from '../approval-queue.js';
import type { StreamAdapter, ProviderRegistry } from '../cli-adapter.js';

const titles = ['all imported execution paths remain held before launch', 'transactional FIFO capacity6 and independent permissions survive migration', 'imported native Q&A dispatch and restart grants cannot launch or grant permission'];
if (process.env['INSRC_QA_IMPORT_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_IMPORT_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const child = spawnSync('unshare', ['-U','--map-current-user','-pf','--mount-proc','--kill-child=SIGKILL',process.execPath,'--import','tsx','--test','--test-reporter=tap','--test-name-pattern='+title,fileURLToPath(import.meta.url)], { env, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(child.status, 0, child.stdout + child.stderr); assert.match(child.stdout, /# fail 0/);
  });
} else for (const title of titles) test(title, async () => {
  if (title === titles[2]) return migratedQaPaths();
  const f = legacySnapshotFixture();
  try {
    const head = JSON.parse(readFileSync(f.head, 'utf8')); delete head.qaState;
    Object.assign(head, { createdAt: '2026-12-07T00:00:00.000Z', updatedAt: '2026-12-07T00:00:00.000Z', savedAt: '2026-12-07T00:00:00.000Z', editMode: 'auto', mode: 'auto', nativeSessionId: 'unverified-old-native-handle', queueSnapshot: { waiting: [], batches: [], ended: [], grants: ['shell_exec'] } });
    writeFileSync(f.head, JSON.stringify(head));
    const row = JSON.parse(readFileSync(f.rows, 'utf8')); row.at = '2026-12-07T00:00:00.000Z'; writeFileSync(f.rows, JSON.stringify(row)+'\n');
    const source = new DatabaseSync(f.queue); try { source.prepare("UPDATE messages SET turn_id='never',key='s::never' WHERE seq=2").run(); } finally { source.close(); }
    const before = readFileSync(f.head), snapshot = await captureQaLegacySnapshot(f.scope, randomUUID()), stage = await stageQaGeneration(f.scope, randomUUID(), snapshot);
    await installQaImportedExecutionGuards(stage); await installQaImportedExecutionGuards(stage);
    const { paths } = readQaCreatedGeneration(stage.generation), admission = createQaGenerationImportAdmission(stage.generation);
    assert.equal(qaGenerationMayExecute(admission, 's', true), false);
    assert.equal(inspectQaGenerationImportAdmission(admission,'s')?.reason,'held');
    assert.equal(qaGenerationMayRestoreContext(admission, 's'), false);
    assert.equal(qaGenerationMayExecute({ ...admission }, 'fresh', true), false);
    assert.equal(qaGenerationMayExecute(createQaGenerationImportAdmission(null), 's', true), false);
    const registration = createQaStorageRegistration({ ...f.input, generation: stage.generation });
    const deps = { path: paths.queuePath, mode: 'session-leases' as const, qa: {}, pluginVersion: 'native-import-qualification', now: () => 1000, storageRegistration: registration,
      openDatabase(p: string): SqliteDatabase { const db = new DatabaseSync(p); registerQaGenerationStagingWriter(db as unknown as SqliteDatabase, stage.generation); return db as unknown as SqliteDatabase; } };
    const otherProfile = join(f.root,'second-profile'); mkdirSync(otherProfile);
    const otherScope = captureQaGenerationScope({...f.input,globalStorageRoot:otherProfile}), otherGeneration = bindQaGenerationProfile(stage.generation,otherScope), otherRegistration = createQaStorageRegistration({...f.input,globalStorageRoot:otherProfile,generation:otherGeneration});
    assert.equal(otherRegistration.queuePath,paths.queuePath);
    const a = createChatQueueStore(deps), b = createChatQueueStore({...deps,storageRegistration:otherRegistration,openDatabase(p){const db=new DatabaseSync(p);registerQaGenerationStagingWriter(db as unknown as SqliteDatabase,otherGeneration);return db as unknown as SqliteDatabase;}}), raw = new DatabaseSync(paths.queuePath, { readOnly: true });
    try {
      assert.ok(verifyQaImportGuards(raw as unknown as SqliteDatabase));
      assert.deepEqual(raw.prepare('SELECT seq,class,state FROM qa_import_rows ORDER BY seq').all().map(r => [r['seq'],r['class'],r['state']]), [[2,'never-started','held'],[7,'attempted','held']]);
      const identity = observeProcess(process.pid); assert.equal(identity.kind, 'present'); if (identity.kind !== 'present') throw Error('Native owner unavailable');
      const A = { windowKey: 'A', pid: process.pid, pidStartedAt: identity.startedAt }, B = { ...A, windowKey: 'B' }, old = { ...A, windowKey: 'old' };
      a.presence(A); b.presence(B); a.presence(old);
      assert.equal(a.head('old',1000), undefined); assert.equal(a.acknowledge(2,old), undefined); assert.equal(a.retryNow(7), false); assert.equal(a.cancel(2), false); assert.equal(a.resendFrom(7,'resend','A').ok, false);
      assert.equal(a.attachCli({ sessionId:'s',seq:7,epoch:'old-epoch' }, { pid:123,startedAt:1 }), false);
      const guarded = deps.openDatabase(paths.queuePath);
      try {
        guarded.function!('insrc_queue_v3_writer',()=>1); guarded.function!('insrc_queue_v4_writer',()=>1); registerQaStorageFunction(guarded,paths.queuePath,registration);
        assert.throws(()=>guarded.prepare("INSERT INTO qa_gates(session_id,origin_turn_id,stage,updated_at) VALUES('s','old','needs-attention',1000)").run(),/imported execution held/);
        assert.throws(()=>guarded.prepare("UPDATE messages SET state='processing' WHERE seq=2").run(),/imported execution held/);
        assert.throws(()=>guarded.prepare("INSERT INTO session_leases(session_id,seq,epoch,window_key,pid,heartbeat_at) VALUES('s',2,'new','A',?,1000)").run(process.pid),/imported execution held/);
        assert.throws(()=>guarded.prepare("UPDATE qa_import_sessions SET state='released',context_verified=1 WHERE session_id='s'").run(),/insrc_generation_import_action_writer/);
        assert.throws(()=>guarded.prepare("INSERT OR REPLACE INTO qa_import_sessions VALUES('s','forged','released',1,1)").run(),/immutable import custody/);
        assert.throws(()=>guarded.prepare("UPDATE qa_import_queue SET original_json='{}' WHERE seq=2").run(),/immutable import receipt/);
      } finally { guarded.close(); }
      if (title === titles[1]) {
        const put = (sessionId: string, turnId: string, windowKey: string) => { const m: NewMessage = { key: sessionId+'::'+turnId, sessionId,turnId,windowKey,origin:'typed',text:'fresh queued text',attachments:[] }; const r = a.enqueue(m); assert.ok(r.ok); return r.message; };
        const fresh = Array.from({length:7},(_,i)=>put('fresh'+i,'first',i===6?'B':'A')), younger=put('fresh0','second','B');
        const first = a.acknowledge(fresh[0]!.seq,A); assert.ok(first);
        assert.equal(b.acknowledge(younger.seq,B),undefined,'same-session FIFO refuses overlap with five slots still free');
        const tokens = [first,...fresh.slice(1,6).map(m=>{const token=a.acknowledge(m.seq,A);assert.ok(token);return token;})];
        assert.equal(b.acknowledge(fresh[6]!.seq,B), undefined,'capacity6 is shared across connections');
        assert.equal(b.acknowledge(younger.seq,B), undefined,'same-session FIFO/no overlap');
        assert.equal(a.finish(tokens[0]!,{kind:'done'}).kind,'applied');
        assert.ok(b.acknowledge(fresh[6]!.seq,B));
        assert.equal(a.finish(tokens[1]!,{kind:'done'}).kind,'applied'); assert.ok(b.acknowledge(younger.seq,B));
        // Permission queues remain independent even while native capacity is shared.
        const approvalsA=createApprovalQueue(), approvalsB=createApprovalQueue();
        const permission={requestId:'permission',turnId:'first',title:'Shell',detail:'Explicit approval required',toolName:'shell_exec',blockKind:'tool-gate' as const,resolution:'turn-ended' as const};
        approvalsA.enqueue(permission); approvalsB.enqueue({...permission,requestId:'other'});
        assert.equal(approvalsA.decide('permission','approve').ok,true);
        assert.deepEqual(approvalsA.grantChain(),['shell_exec']);
        assert.deepEqual(approvalsB.grantChain(),[]);
        assert.equal(approvalsB.decide('permission','approve').ok,false);
        assert.equal(approvalsB.head()?.request.requestId,'other');
        assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM qa_import_sessions WHERE context_verified=1").get()?.['n'],0,'a tool decision cannot approve native import release or verify a workflow artifact');
        assert.equal(a.attachCli(tokens[0]!,{pid:123}),false,'stale epoch never binds a process');
        assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM qa_import_sessions WHERE state='released'").get()?.['n'],0,'fresh claims never release imported work');
      } else {
        let runs=0,resumes=0,decisions=0,registered=0,stops=0,listener:((m:unknown)=>void)|undefined;
        const posted: unknown[] = [], adapter: StreamAdapter = {async *run(){runs++;yield{kind:'done',turnId:'never',ok:true};},async *resume(){resumes++;},cancel(){stops++;},async stopTurnVerified(){stops++;return true;},decide(){decisions++;return{delivered:true};},registerPending(){registered++;},capabilities:{resume:true}};
        const providers: ProviderRegistry = {available:['codex'],get:()=>adapter};
        const store = createFileChatSessionStore({root:paths.workspaceSessions,lockRoot:paths.fileLocks,repoKey:f.identity.repoKey,repairOnRead:()=>false,writeGuard:()=>false});
        const channel: ChatPanelChannel = {setHtml(){},postMessage(m){posted.push(m);},onMessage(fn){listener=fn;},onDidDispose(){},reveal(){},dispose(){}};
        const sessionOutput = new Proxy({}, {get(){resumes++;throw Error('Imported output must not be observed');}}) as NonNullable<ChatPanelHostDeps['sessionOutput']>;
        let externalRunner:QueuedTurnRunner|undefined,reviewTick:(()=>void)|undefined;
        const host = createChatPanelHost({createPanel:()=>channel,providers,store,cwd:()=>f.input.workspaceRoot,importAdmission:admission,deriveTitle:async()=>undefined,sessionOutput,observerTimerMs:10,
          queue:runner=>{externalRunner=runner;return createSessionQueueWorker({store:a,claim:A,runner,now:()=>1000,timers:{setTimeout:fn=>{reviewTick=fn;return 0;},clearTimeout(){}}});}});
        try {
          host.open(); listener?.({v:1,payload:{type:'ready'}}); listener?.({v:1,payload:{type:'open-chat',chatId:'s'}});
          listener?.({v:1,payload:{type:'submit-turn',text:'queued intent must not direct dispatch'}});
          listener?.({v:1,payload:{type:'permission-decision',requestId:'old',decision:'approve'}});
          listener?.({v:1,payload:{type:'cancel-turn'}});
          await new Promise(resolve=>setTimeout(resolve,50));
          assert.ok(externalRunner,'review submission has the actual native queue worker');
          const review=host.submitExternal('Review decision: approved fixture-artifact');
          assert.equal(review,'queued','review text is preserved while imported execution remains held');
          reviewTick?.();
          await new Promise(resolve=>setTimeout(resolve,30));
          const external=a.list().find(r=>r.origin==='review-pane'&&r.text==='Review decision: approved fixture-artifact');assert.ok(external);
          assert.equal(external.sessionId,'s');assert.equal(external.state,'queued');assert.equal(a.acknowledge(external.seq,A),undefined);
          assert.ok(posted.length>0,'chat remains usable for history/recovery');
          assert.deepEqual([runs,resumes,decisions,registered,stops],[0,0,0,0,0]);
        } finally { host.dispose(); }
        const damaged = deps.openDatabase(paths.queuePath);
        try { damaged.exec('DROP TRIGGER qa_import_processing'); } finally { damaged.close(); }
        assert.equal(verifyQaImportGuards(raw as unknown as SqliteDatabase),false);
        assert.equal(qaGenerationMayExecute(admission,'fresh-damaged',true),false,'failed guard integrity cannot become a fresh context');
        const pending = a.enqueue({key:'fresh-damaged::never',sessionId:'fresh-damaged',turnId:'never',windowKey:'A',origin:'typed',text:'retained',attachments:[]}); assert.ok(pending.ok);
        assert.equal(a.acknowledge(pending.message.seq,A),undefined,'native queue refuses fresh claims after guard corruption');
      }
      assert.deepEqual(readFileSync(f.head),before,'legacy context/grants stay evidence, not rewritten');
    } finally { raw.close(); a.close(); b.close(); }
    const heldFile = paths.queuePath; rmSync(heldFile);
    assert.equal(qaGenerationMayExecute(admission,'s',true),false,'missing queue cannot become a fresh execution context');
  } finally { f.done(); }
});

/** Valid source capabilities are obtained from actual native custody. Neither a
 * structural fake nor an absent queue can be the reason these launches fail. */
async function migratedQaPaths() {
  for (const mode of ['dispatch','restart'] as const) {
    const f=await qaOutcomeFixture();
    let host: ReturnType<typeof createChatPanelHost> | undefined, queue: ReturnType<typeof createChatQueueStore> | undefined;
    try {
      mkdirSync(f.globalStorageRoot,{recursive:true});
      const scope=captureQaGenerationScope({insrcHome:f.home,workspaceRoot:f.workspaceRoot,globalStorageRoot:f.globalStorageRoot});
      const snapshot=await captureQaLegacySnapshot(scope,randomUUID()),stage=await stageQaGeneration(scope,randomUUID(),snapshot);
      await installQaImportedExecutionGuards(stage);
      const {paths}=readQaCreatedGeneration(stage.generation),admission=createQaGenerationImportAdmission(stage.generation);
      assert.deepEqual(inspectQaGenerationImportAdmission(admission,'chat'),{imported:true,allowed:false,reason:'held'});
      assert.equal(inspectQaGenerationImportAdmission(admission,'fresh')?.reason,'unpublished');
      const registration=createQaStorageRegistration({insrcHome:f.home,workspaceRoot:f.workspaceRoot,globalStorageRoot:f.globalStorageRoot,generation:stage.generation});
      queue=createChatQueueStore({path:paths.queuePath,mode:'session-leases',qa:{},now:()=>1000,pluginVersion:'import-native-qa',storageRegistration:registration,openDatabase(path){const db=new DatabaseSync(path);registerQaGenerationStagingWriter(db as unknown as SqliteDatabase,stage.generation);return db as unknown as SqliteDatabase;}});
      const store=createFileChatSessionStore({root:paths.workspaceSessions,lockRoot:paths.fileLocks,repoKey:f.identity.repoKey,repairOnRead:()=>false,writeGuard:()=>false});
      assert.ok(store.qa,'real file-store Q&A capability exists'); assert.ok(store.get('chat'),'actual native Q&A head was imported');
      let runner: QueuedTurnRunner | undefined, receive: ((m:unknown)=>void)|undefined,runs=0,decisions=0,registered=0,stops=0;
      const posted: any[]=[];
      const adapter: StreamAdapter={async *run(){runs++;},async *resume(){runs++;},cancel(){stops++;},async stopTurnVerified(){stops++;return true;},decide(){decisions++;return {delivered:true};},registerPending(){registered++;},capabilities:{resume:true}};
      const channel:ChatPanelChannel={setHtml(){},postMessage(m){posted.push(m.payload);},onMessage(fn){receive=fn;},onDidDispose(){},reveal(){},dispose(){}};
      host=createChatPanelHost({createPanel:()=>channel,providers:{available:['codex'],get:()=>adapter},store,qaRepoKey:f.identity.repoKey,cwd:()=>f.workspaceRoot,importAdmission:admission,
        queue:r=>{runner=r;return createSessionQueueWorker({store:queue!,claim:f.claim,runner:r,now:()=>1000,timers:{setTimeout:()=>0,clearTimeout(){}},qaAdmission:{intent:()=>undefined,capability:store.qa!}});}});
      host.open(); receive?.({v:1,payload:{type:'ready'}}); receive?.({v:1,payload:{type:'open-chat',chatId:'chat'}});
      assert.ok(runner?.runQa); assert.ok(runner.initializeQaRestart);
      if(mode==='dispatch'){
        const observed=await f.observe(); assert.equal(f.a.qaOutcomes!.reconcile(observed,null).kind,'applied');
        const grant=f.a.qaDispatch!.claim(observed,f.claim); assert.ok(grant);
        const execution=f.a.qaControls!.openExecution({sessionId:grant.token.sessionId,continuationKey:grant.token.key,epoch:grant.token.epoch}); assert.ok(execution);
        await f.transition({state:'launch-intent',resolutionId:'decision',attemptId:grant.token.attemptId});
        const launch=await f.observe(); assert.equal(f.a.qaOutcomes!.reconcile(launch,grant.token.attemptId).kind,'applied'); assert.equal(f.a.qaDispatch!.launch(grant.token,launch),true);
        assert.ok(readQaDispatchGrant(grant)?.current(),'source grant is valid, not forged');
        const result=await runner.runQa(grant,{originTurnId:grant.token.turnId,intent:{...grant.binding.intent,resumeSessionId:grant.binding.nativeSessionId},shouldSpawn:()=>true,spawn(){runs++;},event(){runs++;}});
        assert.deepEqual(result,{kind:'failed',error:'Imported execution is held',acted:false});
        assert.ok(takeQaDispatchGrant(grant)?.current(),'refused migration launch did not consume the actual one-use source grant');
        execution.seal(); assert.ok(execution.status().proof);
      } else {
        const observed=await f.observe(),intent=f.a.qaRecovery!.originIntent(observed); assert.ok(intent);
        const action:QaRecoverAction={type:'qa-recover',target:{...f.identity,viewGeneration:1},expectedRevision:f.record.revision,resolutionId:'decision',recoveryId:randomUUID(),action:'restart-session'};
        const claimed=f.a.qaControls!.claim(action,{target:action.target,record:f.record},observed,f.claim,intent); assert.equal(claimed.kind,'owned'); if(claimed.kind!=='owned')throw Error(JSON.stringify(claimed));
        assert.equal(f.a.qaControls!.begin(claimed.token,'checking'),true);
        const permit=f.a.qaRecovery!.restart(claimed.token,observed,intent,f.nativeProducerProof); assert.ok(permit); assert.ok(readQaRestartPermit(permit),'source restart has actual closed native producer proof');
        await assert.rejects(runner.initializeQaRestart(permit),/Imported execution is held/);
      }
      receive?.({v:1,payload:{type:'permission-decision',requestId:'old',decision:'approve'}});
      receive?.({v:1,payload:{type:'qa-recover',target:{...f.identity,viewGeneration:1},expectedRevision:f.record.revision,resolutionId:'decision',recoveryId:'browser-import',action:'restart-session'}});
      await new Promise(resolve=>setTimeout(resolve,30));
      assert.deepEqual([runs,decisions,registered,stops],[0,0,0,0]);
      assert.equal(posted.some(m=>m.type==='permission-request'),false,'old grants are not restored as interactive native tool authority');
      // A forged SQL publication flag alone cannot admit a fresh context.
      const raw=new DatabaseSync(paths.queuePath);
      try { registerQaGenerationStagingWriter(raw as unknown as SqliteDatabase,stage.generation);raw.function('insrc_queue_v3_writer',()=>1);raw.function('insrc_queue_v4_writer',()=>1);registerQaStorageFunction(raw as unknown as SqliteDatabase,paths.queuePath,registration);raw.exec("UPDATE meta SET value='published' WHERE key='qa_migration_stage'"); } finally {raw.close();}
      assert.equal(qaGenerationMayExecute(admission,'fresh',true),false,'missing active pointer refuses fresh execution even with published SQL flag');
      mkdirSync(join(f.home,'chat-queue'),{recursive:true});
      writeFileSync(paths.activePointer,JSON.stringify({version:1,repoKey:f.identity.repoKey,migrationId:stage.migrationId,generationId:randomUUID(),journalHash:'a'.repeat(64)}));
      assert.equal(qaGenerationMayExecute(admission,'fresh',true),false,'another native generation pointer is never authority for this host');
      writeFileSync(paths.activePointer,JSON.stringify({version:1,repoKey:f.identity.repoKey,migrationId:stage.migrationId,generationId:readQaCreatedGeneration(stage.generation).generationId,journalHash:'a'.repeat(64)}));
      assert.equal(qaGenerationMayExecute(admission,'fresh',true),false,'pointer without the exact native publication journal stamp is refused');
      assert.equal(qaGenerationMayExecute(admission,'chat',false),false,'failed native queue cannot fall through');
    } finally {host?.dispose();queue?.close();f.close();}
  }
}

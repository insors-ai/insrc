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
import { installQaImportedExecutionGuards, verifyQaImportGuards, qaGenerationMayExecute, qaGenerationMayRestoreContext, createQaGenerationImportAdmission } from '../qa-import-guards.js';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase, NewMessage } from '../chat-queue-store.js';
import { observeProcess } from '../session-lock.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { createChatPanelHost } from '../chat-panel.js';
import type { ChatPanelChannel, ChatPanelHostDeps } from '../chat-panel.js';
import type { StreamAdapter, ProviderRegistry } from '../cli-adapter.js';

const titles = ['all imported execution paths remain held before launch', 'transactional FIFO capacity6 and independent permissions survive migration'];
if (process.env['INSRC_QA_IMPORT_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_IMPORT_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const child = spawnSync('unshare', ['-U','--map-current-user','-pf','--mount-proc','--kill-child=SIGKILL',process.execPath,'--import','tsx','--test','--test-reporter=tap','--test-name-pattern='+title,fileURLToPath(import.meta.url)], { env, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(child.status, 0, child.stdout + child.stderr); assert.match(child.stdout, /# fail 0/);
  });
} else for (const title of titles) test(title, async () => {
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
        const tokens = fresh.slice(0,6).map(m=>{const token=a.acknowledge(m.seq,A);assert.ok(token);return token;});
        assert.equal(b.acknowledge(fresh[6]!.seq,B), undefined,'capacity6 is shared across connections');
        assert.equal(b.acknowledge(younger.seq,B), undefined,'same-session FIFO/no overlap');
        assert.equal(a.finish(tokens[0]!,{kind:'done'}).kind,'applied');
        assert.ok(b.acknowledge(fresh[6]!.seq,B));
        assert.equal(a.finish(tokens[1]!,{kind:'done'}).kind,'applied'); assert.ok(b.acknowledge(younger.seq,B));
        assert.equal(a.attachCli(tokens[0]!,{pid:123}),false,'stale epoch never binds a process');
        assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM qa_import_sessions WHERE state='released'").get()?.['n'],0,'fresh claims never release imported work');
      } else {
        let runs=0,resumes=0,decisions=0,registered=0,stops=0,listener:((m:unknown)=>void)|undefined;
        const posted: unknown[] = [], adapter: StreamAdapter = {async *run(){runs++;yield{kind:'done',turnId:'never',ok:true};},async *resume(){resumes++;},cancel(){stops++;},async stopTurnVerified(){stops++;return true;},decide(){decisions++;return{delivered:true};},registerPending(){registered++;},capabilities:{resume:true}};
        const providers: ProviderRegistry = {available:['codex'],get:()=>adapter};
        const store = createFileChatSessionStore({root:paths.workspaceSessions,lockRoot:paths.fileLocks,repoKey:f.identity.repoKey,repairOnRead:()=>false,writeGuard:()=>false});
        const channel: ChatPanelChannel = {setHtml(){},postMessage(m){posted.push(m);},onMessage(fn){listener=fn;},onDidDispose(){},reveal(){},dispose(){}};
        const sessionOutput = new Proxy({}, {get(){resumes++;throw Error('Imported output must not be observed');}}) as NonNullable<ChatPanelHostDeps['sessionOutput']>;
        const host = createChatPanelHost({createPanel:()=>channel,providers,store,cwd:()=>f.input.workspaceRoot,importAdmission:admission,deriveTitle:async()=>undefined,sessionOutput,observerTimerMs:10});
        try {
          host.open(); listener?.({v:1,payload:{type:'ready'}}); listener?.({v:1,payload:{type:'open-chat',chatId:'s'}});
          listener?.({v:1,payload:{type:'submit-turn',text:'queued intent must not direct dispatch'}});
          listener?.({v:1,payload:{type:'permission-decision',requestId:'old',decision:'approve'}});
          listener?.({v:1,payload:{type:'cancel-turn'}});
          await new Promise(resolve=>setTimeout(resolve,50));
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

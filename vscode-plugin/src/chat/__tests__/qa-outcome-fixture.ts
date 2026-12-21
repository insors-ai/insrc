/** Native canonical head/queue fixture; run inside the admitted PID namespace. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { basename, join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { QaAnswer, QaMutationResult, QaOutcome, QaRequestV1, QaRecord, QaRecoveryAuthorization, QaRecoveryCommit } from '../../../../src/shared/chat-qa.js';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { qaMigratedQueueFixture } from './qa-migrated-queue-fixture.js';
import { readQaVerifiedGeneration } from '../qa-generation-selection.js';
import { qaPending } from './qa-session-fixture.js';
import { createChatQueueStore, QUEUE_RECORD_BOUND, sessionQueueWait } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import type { SessionFilesFs } from '../session-file-store.js';
import { createFileChatSessionStore, nodeSessionFilesFs, sessionPaths } from '../session-file-store.js';
import { createQaV2FileBinding } from '../qa-session-store.js';
import { captureQaNativeChild } from '../qa-native-child.js';
import { observeProcess } from '../session-lock.js';
import { registerQaStorageFunction } from '../qa-storage-inventory.js';
import { resolveProjectSessionsRoot, isLocalRootContractHeld, areSessionFilesIgnored } from '../project-local-store.js';
import { spawnSync } from 'node:child_process';
import { qaMetadataHash } from '../qa-origin-binding.js';
import type { QaProducerIntent } from '../qa-origin-binding.js';
import { observeQaOutcome, qaOutcomeKey } from '../qa-queue-outcomes.js';

function saved(r: QaMutationResult): QaRecord { assert.ok(r.ok, JSON.stringify(r)); return r.record; }
export async function runningChild() {
  const child = spawn(process.execPath, ['-e', "process.stdout.write('ready');process.stdin.once('data',()=>process.exit(0))"], { stdio: ['pipe', 'pipe', 'pipe'] });
  const closed = once(child, 'close'); await once(child.stdout!, 'data'); assert.ok(child.pid);
  const observation = observeProcess(child.pid); assert.equal(observation.kind, 'present'); if (observation.kind !== 'present') throw Error('native child unavailable');
  return { pid: child.pid, startedAt: observation.startedAt, async exit() { if (child.exitCode === null) child.stdin!.end('exit'); await closed; } };
}
export async function qaOutcomeFixture(options: { migrated?: boolean; activate?: boolean; resolve?: boolean; productionGuard?: boolean; history?: {count:number; request:QaRequestV1; firstOutcome:QaOutcome}; draftAnswers?:readonly QaAnswer[]; outcome?: QaOutcome; request?: QaRequestV1; retainProducerLease?: boolean | undefined; files?: SessionFilesFs | undefined; database?: ((db: SqliteDatabase) => SqliteDatabase) | undefined } = {}) {
  const f = options.migrated ? await qaMigratedQueueFixture(options.database) : qaQueueFixture(true, options.database), a = f.upgrade(), b = createChatQueueStore({ ...f.deps, qa: {} });
  let gitGuardChecks=0,rootAt=Date.now(),rootSafe=true;
  if(options.productionGuard&&!options.migrated){assert.equal(spawnSync('git',['init','--quiet',f.workspaceRoot],{encoding:'utf8'}).status,0);assert.equal(resolveProjectSessionsRoot(f.workspaceRoot,f.fallbackRoot),f.localRoot);}
  const writeGuard=(id:string)=>{if(!options.productionGuard)return true;gitGuardChecks++;if('generation' in f){readQaVerifiedGeneration(f.generation);return true;}if(Date.now()-rootAt>=30000){rootAt=Date.now();rootSafe=resolveProjectSessionsRoot(f.workspaceRoot,f.fallbackRoot)===f.localRoot;}return rootSafe&&isLocalRootContractHeld(f.workspaceRoot)&&areSessionFilesIgnored(f.workspaceRoot,id);};
  const observed = observeProcess(process.pid); assert.equal(observed.kind, 'present'); if (observed.kind !== 'present') throw Error('native owner unavailable');
  const claim = { windowKey: 'A', pid: process.pid, pidStartedAt: observed.startedAt }; a.presence(claim);
  const pending = qaPending({ repoKey: basename(f.path, '.sqlite'), sessionId: 'chat' }), identity = { ...pending.identity, ...(options.request ? { requestId: options.request.id, requestHash: qaMetadataHash(options.request) } : {}) };
  const intent: QaProducerIntent = { provider: 'codex', cwd: f.workspaceRoot, runConfig: { model: 'original', effort: 'high' }, permissionMode: 'manual' }, hash = qaMetadataHash(intent);
  const row = a.enqueue({ key: 'chat::origin', sessionId: 'chat', turnId: 'origin', windowKey: 'A', origin: 'typed', text: 'ask', attachments: [] }); assert.ok(row.ok);
  const token = a.acknowledge(row.message.seq, claim, hash); assert.ok(token);
  assert.equal(a.qa!.captureOrigin(token, { ...intent, runConfig: { model: 'changed' } }), false);
  assert.equal(a.qa!.captureOrigin(token, intent), true);
  (intent.runConfig as { model: string }).model = 'changed-after-capture'; // a mutable caller object is not the persisted binding
  const producerScope = a.qaControls!.openExecution(token); assert.ok(producerScope);
  const producerTicket = producerScope.reserveLaunch(); assert.ok(producerTicket);
  const child = spawn(process.execPath, ['-e', "process.stdout.write('ready');process.stdin.once('data',()=>process.exit(0))"], { detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
  const closed = once(child, 'close'); await once(child.stdout!, 'data'); assert.ok(child.pid);
  const capability = captureQaNativeChild(child, true, { sessionId: 'chat', turnId: 'origin', generation: 1, offset: 42 }); assert.ok(capability);
  assert.equal(producerScope.attach(producerTicket, capability), true);
  const native = observeProcess(child.pid); assert.equal(native.kind, 'present'); if (native.kind !== 'present') throw Error('native child unavailable');
  assert.equal(a.attachCli(token, { pid: child.pid, startedAt: native.startedAt }), true);
  assert.equal(a.qa!.captureOrigin(token, { ...intent, runConfig: { model: 'original', effort: 'high' } }), false, 'origin configuration cannot be captured after spawn');
  child.stdin!.end('exit'); await closed;
  producerScope.seal(); const nativeProducerProof = producerScope.status().proof; assert.ok(nativeProducerProof);
  assert.equal(a.qaRecovery!.producerProof(token, nativeProducerProof), true);
  const root = f.localRoot, lockRoot = join(f.home, 'chat-file-locks');
  let created = 0;
  const sessions = createFileChatSessionStore({ root, lockRoot, repoKey: identity.repoKey, ...(options.files ? { fs: options.files } : {}),writeGuard, genId: () => created++ === 0 ? identity.sessionId : 'draft-' + created }); sessions.create('codex');
  const paths = sessionPaths(root, identity.sessionId), auth = new Map<string, QaRecoveryAuthorization>(), commands = new Map<string, QaRecoveryCommit>();
  const bind = createQaV2FileBinding({ root, lockRoot, paths, writeGuard:()=>writeGuard(identity.sessionId), fs: options.files ?? nodeSessionFilesFs, context: {
    identity, qaVersion: 2, currentViewGeneration: () => 1, owns: t => t === 'owner', verifiesProducer: () => true,
    authorizeRecovery: r => auth.get(r.recoveryId),
  }, recoveryHistory: () => ({ commands, attemptIds: a.qaOutcomes!.read(qaOutcomeKey(identity, 'decision'))?.attempts.map(x => x.attemptId) ?? [] }) });
  for(let i=0;i<(options.history?.count??0);i++){
    const request=i===0?options.history!.request:{version:1 as const,id:'History',title:'Earlier decision',questions:[{id:'h',title:'Earlier',prompt:'?',required:false,type:'boolean' as const,feedback:'none' as const}]};
    const historic={...identity,originTurnId:'history-'+i,requestId:request.id,requestHash:qaMetadataHash(request)},resolutionId='history-resolution-'+i,recoveryId='history-skip-'+i;
    const h=createQaV2FileBinding({root,lockRoot,paths,fs:options.files??nodeSessionFilesFs,writeGuard:()=>writeGuard(identity.sessionId),context:{identity:historic,qaVersion:2,currentViewGeneration:()=>1,owns:t=>t==='owner',verifiesProducer:()=>true,authorizeRecovery:r=>auth.get(r.recoveryId)},recoveryHistory:()=>({commands,attemptIds:[]})});
    const proof={originTurnId:historic.originTurnId,nativeSessionId:'historical-fixture-'+i,terminalObserved:true,processExitVerified:true};
    let past=saved(await h.commitHost({kind:'admit',identity:historic,request,proof}));past=saved(await h.commitHost({kind:'activate',identity:historic,expectedRevision:past.revision,proof}));
    const outcome=i===0?options.history!.firstOutcome:{kind:'cancelled' as const};
    if(outcome.kind==='submitted')for(const answer of outcome.answers)past=saved(await h.mutate({kind:'patch-draft',target:{identity:historic,expectedRevision:past.revision,viewGeneration:1},questionId:answer.questionId,answer,activeQuestionId:answer.questionId}));
    past=saved(await h.mutate({kind:'resolve',target:{identity:historic,expectedRevision:past.revision,viewGeneration:1},resolutionId,outcome}));
    const command:QaRecoveryCommit={kind:'recover',request:{identity:historic,expectedRevision:past.revision,resolutionId,recoveryId,action:'skip-delivery'},proof:{authorizationId:'history-auth-'+i,ownershipToken:'owner',processProofRef:'history-no-child-'+i}};
    auth.set(recoveryId,{request:command.request,proof:command.proof,at:'2026-12-12T00:00:00.000Z',priorProcess:'no-child-proven'});commands.set(recoveryId,command);saved(await h.commitHost(command));
  }
  const proof = { originTurnId: 'origin', nativeSessionId: 'actual-native', terminalObserved: true, processExitVerified: true };
  let record = saved(await bind.commitHost({ kind: 'admit', identity, request: options.request ?? pending.request, proof }));
  if (options.activate !== false) record = saved(await bind.commitHost({ kind: 'activate', identity, expectedRevision: 0, proof }));
  for(const answer of options.draftAnswers??[])record=saved(await bind.mutate({kind:'patch-draft',target:{identity,expectedRevision:record.revision,viewGeneration:1},questionId:answer.questionId,answer,activeQuestionId:options.request?.questions[0]?.id??answer.questionId}));
  const terminal = { kind: 'done' as const, turnId: 'origin', sessionId: 'actual-native', ok: true };
  assert.equal(a.qa!.settleProducer(token, hash, { kind: 'pending', identity, proof, terminal }), false, 'a captured origin requires its actual source cursor');
  assert.equal(a.qa!.settleProducer(token, hash, { kind: 'pending', identity, proof, terminal, cursor: { sessionId: 'chat', turnId: 'origin', generation: 1, offset: 42 } }), true);
  if (!options.retainProducerLease) assert.equal(a.finish(token, { kind: 'done' }).kind, 'applied');
  if (options.resolve !== false && options.activate !== false) {
    if (options.outcome?.kind === 'submitted') for (const answer of options.outcome.answers) record = saved(await bind.mutate({ kind: 'patch-draft', target: { identity, expectedRevision: record.revision, viewGeneration: 1 }, questionId: answer.questionId, answer, activeQuestionId: answer.questionId }));
    record = saved(await bind.mutate({ kind: 'resolve', target: { identity, expectedRevision: record.revision, viewGeneration: 1 }, resolutionId: 'decision', outcome: options.outcome ?? { kind: 'cancelled' } }));
  }
  const raw = new DatabaseSync(f.path); raw.function('insrc_queue_v3_writer', () => 1); raw.function('insrc_queue_v4_writer', () => 1);
  registerQaStorageFunction(raw as unknown as SqliteDatabase, f.path, f.storageRegistration);
  const observe = () => observeQaOutcome(sessions.qa!, identity), key = qaOutcomeKey(identity, 'decision');
  const transition = async (next: NonNullable<QaRecord['delivery']>) => {
    const current = await bind.read(identity); assert.ok(current); record = current;
    record = saved(await bind.commitHost({ kind: 'delivery-transition', identity, expectedRevision: record.revision, resolutionId: 'decision', next, ownershipToken: 'owner' }));
  };
  const recover = async (action: 'retry-delivery' | 'skip-delivery', recoveryId: string, priorAttemptId?: string) => {
    const current = await bind.read(identity); assert.ok(current); record = current;
    const c: QaRecoveryCommit = { kind: 'recover', request: { identity, expectedRevision: record.revision, resolutionId: 'decision', recoveryId, action,
      ...(priorAttemptId ? { expectedAttemptId: priorAttemptId } : {}) }, proof: { authorizationId: 'auth-' + recoveryId, ownershipToken: 'owner', processProofRef: 'proof-' + recoveryId } };
    auth.set(recoveryId, { request: c.request, proof: c.proof, at: '2026-12-12T00:00:00.000Z', priorProcess: 'exit-proven', ...(priorAttemptId ? { priorAttemptId } : {}),
      ...(action === 'retry-delivery' ? { nextAttemptId: 'attempt-' + recoveryId, bindingHash: qaMetadataHash(a.qaOutcomes!.read(key)!.binding) } : {}) });
    commands.set(recoveryId, c); record = saved(await bind.commitHost(c));
  };
  let closedFixture=false;
  return { ...f, a, b, raw, claim, sessions, producerScope, nativeProducerProof, paths, bind, identity, key, observe, get gitGuardChecks(){return gitGuardChecks;}, transition, recover, get record() { return record; }, close() { if(closedFixture)return;closedFixture=true;raw.close(); a.close(); b.close(); f.close(); } };
}

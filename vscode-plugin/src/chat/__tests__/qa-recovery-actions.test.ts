import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import type { QaRecord, QaOutcome } from '../../../../src/shared/chat-qa.js';
import { DatabaseSync } from 'node:sqlite';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { registerQaStorageFunction } from '../qa-storage-inventory.js';
import { basename, join } from 'node:path';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { observeProcess } from '../session-lock.js';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { createQaRecoveryActions } from '../qa-recovery-actions.js';
import { createQaRecoveryControl } from '../qa-recovery-control.js';
import { captureQaNativeChild } from '../qa-native-child.js';
import { registerQaRestartChild, completeQaRestartBinding } from '../qa-restart-binding.js';
import type { QaRestartPermit } from '../qa-restart-binding.js';
import type { QaProducerIntent } from '../qa-origin-binding.js';
import { qaMetadataJson, qaMetadataHash } from '../qa-origin-binding.js';
import type { QaRecoverAction } from '../qa-recovery-protocol.js';
import { qaOutcomeKey } from '../qa-queue-outcomes.js';
import { waitFor } from './fixtures.js';
const titles = ['explicit retry skip restart and cancellation preserve immutable Q&A outcomes', 'conflicting recovery commands and stale generations cannot create a second attempt'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const r = spawnSync('unshare', ['-Urpf', '--mount-proc', '--kill-child=SIGKILL', process.execPath, '--import', 'tsx', '--test', '--test-reporter=tap', '--test-name-pattern=' + title, fileURLToPath(import.meta.url)],
      { env, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /# fail 0/);
  });
} else {
const answered: QaOutcome = { kind: 'submitted', answers: [{ questionId: 'q', value: { type: 'boolean', value: false } }], omittedQuestionIds: [] };
async function freshContext(permit: QaRestartPermit, afterRegister?: () => Promise<void> | undefined) {
  // Native stand-in emits its newly created handle; this is lifetime/provenance
  // coverage, not Claude/Codex/Vibe live qualification.
  assert.equal(permit.shouldSpawn(), true, 'native initialization is granted under the owned execution scope');
  const child = spawn(process.execPath, ['-e', "const {randomUUID}=require('node:crypto');process.stdout.write(JSON.stringify({sessionId:randomUUID()}));process.stdin.once('data',()=>process.exit(0))"], { detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
  const closed = once(child, 'close'), [line] = await once(child.stdout!, 'data');
  const native = captureQaNativeChild(child, true, { sessionId: permit.sessionId, turnId: permit.turnId, generation: 1, offset: 0 }); assert.ok(native);
  registerQaRestartChild(permit, native);
  const { sessionId } = JSON.parse(String(line)) as { sessionId: string };
  await afterRegister?.();
  if (child.exitCode === null && child.signalCode === null) child.stdin!.end('exit'); await closed;
  return completeQaRestartBinding(permit, native, { kind: 'done', turnId: permit.turnId, ok: true, sessionId });
}
async function fixture(options: { activate?: boolean; resolve?: boolean } = {}) {
  const f = await qaOutcomeFixture({ ...options, outcome: answered });
  let view = { ...f.identity, viewGeneration: 1 }, selection: QaProducerIntent = { provider: 'codex', cwd: f.workspaceRoot, permissionMode: 'manual', runConfig: { model: 'explicit-new', effort: 'medium' } };
  let initializations = 0, registered = 0, pause: Promise<void> | undefined, childPause: Promise<void> | undefined;
  const actions = createQaRecoveryActions({ store: f.a, capability: f.sessions.qa!, currentView: () => view,
    restartSelection: () => selection, initializeRestart: async permit => { initializations++; await pause; return freshContext(permit, () => { registered++; return childPause; }); } });
  const controller = createQaRecoveryControl({ store: f.a, capability: f.sessions.qa!, owner: f.claim, currentView: () => view, actions });
  const record = async () => { const r = await f.bind.read(f.identity); assert.ok(r); return r; };
  const command = async (action: QaRecoverAction['action'], recoveryId: string): Promise<QaRecoverAction> => {
    const r = await record(), delivery = r.delivery;
    const attempt = delivery && 'attemptId' in delivery ? delivery.attemptId : r.terminal ? f.a.qaOutcomes!.read(qaOutcomeKey(f.identity, r.terminal.resolutionId))?.attemptId : undefined;
    return { type: 'qa-recover', target: view, expectedRevision: r.revision, recoveryId, action,
      ...(action === 'stop-and-recover' && f.a.qaControls!.read('chat') ? { expectedRecovery: { recoveryId: f.a.qaControls!.read('chat')!.token.recoveryId, controlEpoch: f.a.qaControls!.read('chat')!.token.epoch } } : {}),
      ...(action === 'cancel-request' ? {} : { resolutionId: r.terminal!.resolutionId, ...(attempt ? { expectedAttemptId: attempt } : {}) }) };
  };
  const reserveEmpty = async (id: string) => {
    const r = await record(); assert.ok(r.terminal && r.delivery && 'attemptId' in r.delivery);
    const key = qaOutcomeKey(f.identity, r.terminal.resolutionId), epoch = 'scope-' + id;
    f.raw.prepare('UPDATE qa_continuations SET continuation_turn_id=?,claim_epoch=? WHERE key=?').run(id, epoch, key);
    f.raw.prepare('INSERT INTO session_leases(session_id,continuation_key,epoch,window_key,pid,pid_started_at,heartbeat_at) VALUES (?,?,?,?,?,?,?)')
      .run('chat', key, epoch, 'A', f.claim.pid, f.claim.pidStartedAt, 1000);
    const scope = f.a.qaControls!.openExecution({ sessionId: 'chat', continuationKey: key, epoch }); assert.ok(scope); scope.seal(); assert.equal(scope.status().state, 'no-child'); return scope;
  };
  return { ...f, actions, controller, record, command, reserveEmpty, get initializations() { return initializations; }, get registered() { return registered; }, set childPause(value: Promise<void> | undefined) { childPause = value; },
    set selection(value: QaProducerIntent) { selection = value; }, get selection() { return selection; }, set pause(value: Promise<void> | undefined) { pause = value; },
    setView(generation: number) { view = { ...view, viewGeneration: generation }; } };
}
const terminal = (record: QaRecord) => qaMetadataJson(record.terminal);
test(titles[0]!, async () => {
  const retry = await fixture();
  try {
    const before = terminal(await retry.record()), first = await retry.command('retry-delivery', 'retry-once');
    assert.equal((await retry.controller.request(first)).status, 'settled');
    const next = await retry.record(); assert.equal(terminal(next), before); assert.equal(next.delivery?.state, 'launch-intent');
    assert.ok(next.delivery && 'attemptId' in next.delivery); const attempt = next.delivery.attemptId;
    assert.equal((await retry.actions.reconcile(retry.a.qaControls!.read('chat')!.token)).status, 'refresh', 'settled controls are not republished');
    assert.equal(retry.a.qaOutcomes!.read(retry.key)?.attemptId, attempt); assert.equal(retry.initializations, 0);
    const bytes = readFileSync(retry.paths.head, 'utf8');
    assert.equal((await retry.controller.request(first)).status, 'refresh'); assert.equal(readFileSync(retry.paths.head, 'utf8'), bytes);
    await retry.reserveEmpty('never-started');
    const skip = await retry.command('skip-delivery', 'skip-after-retry');
    assert.equal((await retry.controller.request(skip)).status, 'settled');
    assert.equal((await retry.record()).delivery?.state, 'skipped'); assert.equal(terminal(await retry.record()), before);
    assert.equal(retry.a.qaOutcomes!.read(retry.key)?.stage, 'skipped'); assert.equal(retry.a.qa!.read('chat'), undefined);
    assert.equal(retry.a.snapshot(1000).internalLeases?.length, 0); assert.equal(retry.initializations, 0);
    const audit = JSON.parse(readFileSync(retry.paths.head, 'utf8')).qaState.recoveryEvents;
    assert.equal(audit.length, 2); assert.equal(audit[0].nextAttemptId, attempt); assert.equal(audit[1].priorAttemptId, attempt);
  } finally { retry.close(); }
  const restart = await fixture();
  try {
    const before = terminal(await restart.record()), original = restart.a.qa!.read('chat')!.providerBindingHash;
    const requested = await restart.command('restart-session', 'fresh-context');
    assert.equal((await restart.controller.request(requested)).status, 'settled');
    const r = await restart.record(); assert.ok(r.delivery && 'attemptId' in r.delivery);
    const binding = restart.a.qaOutcomes!.binding(restart.key)!;
    assert.notEqual(binding.nativeSessionId, 'actual-native'); assert.equal(binding.intent.runConfig.model, 'explicit-new'); assert.equal(binding.intent.permissionMode, 'manual');
    assert.equal(restart.a.qaOutcomes!.read(restart.key)?.binding.nativeSessionId, 'actual-native', 'original binding remains auditable');
    assert.equal(restart.a.qa!.read('chat')!.providerBindingHash, original); assert.equal(terminal(r), before); assert.equal(restart.initializations, 1);
    const event = JSON.parse(readFileSync(restart.paths.head, 'utf8')).qaState.recoveryEvents[0];
    assert.equal(event.bindingHash, qaMetadataHash(binding)); assert.equal(event.nextAttemptId, r.delivery.attemptId);
    assert.equal(restart.a.snapshot(1000).internalLeases?.length, 0, 'verified initialization closes its execution occupancy');
    const freshId = binding.nativeSessionId;
    await restart.reserveEmpty('fresh-empty');
    assert.equal((await restart.controller.request(await restart.command('retry-delivery', 'retry-fresh'))).status, 'settled');
    assert.equal(restart.a.qaOutcomes!.binding(restart.key)?.nativeSessionId, freshId, 'retry resumes the actual new binding');
    const control = restart.raw.prepare('SELECT recovery_id FROM qa_controls WHERE recovery_id=?').get('fresh-context')!;
    assert.equal(JSON.parse(String(restart.raw.prepare('SELECT restart_preparation_json FROM qa_controls WHERE recovery_id=?').get(control['recovery_id'])?.['restart_preparation_json'])).stage, 'completed');
  } finally { restart.close(); }
  for (const activate of [true, false]) {
    const cancel = await fixture({ resolve: false, activate });
    try {
      const r = await cancel.record(); assert.equal(r.terminal, undefined);
      assert.equal((await cancel.controller.request(await cancel.command('cancel-request', 'cancel-' + activate))).status, 'settled');
      const after = await cancel.record(); assert.equal(after.terminal?.response.outcome.kind, 'cancelled'); assert.equal(after.delivery?.state, 'ready');
      assert.equal(cancel.initializations, 0); assert.equal((await cancel.controller.request(await cancel.command('cancel-request', 'second-cancel'))).status, 'refresh');
    } finally { cancel.close(); }
  }
  const staging = qaQueueFixture(), store = staging.upgrade();
  try {
    const native = observeProcess(process.pid); assert.equal(native.kind, 'present'); if (native.kind !== 'present') throw Error('owner');
    const owner = { windowKey: 'A', pid: process.pid, pidStartedAt: native.startedAt }; store.presence(owner);
    const intent: QaProducerIntent = { provider: 'codex', cwd: staging.workspaceRoot, runConfig: {}, permissionMode: 'manual' };
    const queued = store.enqueue({ key: 'invalid::origin', sessionId: 'invalid', turnId: 'origin', windowKey: 'A', origin: 'typed', text: 'ask', attachments: [] }); assert.ok(queued.ok);
    const token = store.acknowledge(queued.message.seq, owner, qaMetadataHash(intent)); assert.ok(token);
    assert.ok(store.qa!.captureOrigin(token, intent));
    const scope = store.qaControls!.openExecution(token); assert.ok(scope); scope.seal(); const proof = scope.status().proof; assert.ok(proof);
    assert.ok(store.qaRecovery!.producerProof(token, proof));
    const stagingDb = new DatabaseSync(staging.path);
    try {
      stagingDb.function('insrc_queue_v3_writer', () => 1); stagingDb.function('insrc_queue_v4_writer', () => 1);
      registerQaStorageFunction(stagingDb as unknown as SqliteDatabase, staging.path, staging.storageRegistration);
      const invalid = { malformedQuestion: 'invalid staging must never become a cancelled QaRecord' };
      stagingDb.prepare('UPDATE qa_gates SET candidate_json=?,candidate_hash=? WHERE session_id=?').run(qaMetadataJson(invalid), qaMetadataHash(invalid), token.sessionId);
    } finally { stagingDb.close(); }
    assert.equal(store.qa!.read('invalid')?.hasCandidate, true);
    const sessions = createFileChatSessionStore({ root: staging.localRoot, lockRoot: join(staging.home, 'locks'), repoKey: basename(staging.path, '.sqlite'), genId: () => 'invalid' }); sessions.create('codex');
    assert.equal((await store.qaDiscard!.discard(token, sessions.qa!, proof)).kind, 'discarded');
    assert.equal((await store.qaDiscard!.discard(token, sessions.qa!, proof)).kind, 'discarded', 'exact receipt is idempotent');
    assert.equal((await store.qaDiscard!.discard({ ...token, seq: token.seq + 1 }, sessions.qa!, proof)).kind, 'stale');
    assert.equal(store.qa!.read('invalid'), undefined); assert.equal(store.snapshot(1000).leases.length, 0);
    const inspection = await sessions.qa!.inspect({ repoKey: basename(staging.path, '.sqlite'), sessionId: 'invalid' });
    assert.equal(inspection.kind, 'legacy', 'discard creates no canonical response');
  } finally { store.close(); staging.close(); }

});
test(titles[1]!, async () => {
  const f = await fixture(); let release!: () => void;
  try {
    f.pause = new Promise<void>(r => { release = r; });
    const command = await f.command('restart-session', 'held-init'), actual = f.controller.request(command);
    await waitFor(() => f.initializations === 1, 5000);
    const during = JSON.parse(readFileSync(f.paths.head, 'utf8')); assert.equal(during.qaState.recoveryEvents.length, 0, 'binding precedes canonical restart');
    assert.equal(f.controller.request(command), actual);
    f.selection = { provider: 'claude', cwd: f.workspaceRoot, runConfig: { model: 'later-mutable-controls' }, permissionMode: 'auto' };
    assert.equal((await f.controller.request({ ...command, action: 'retry-delivery' })).status, 'refresh');
    assert.equal((await f.controller.request(await f.command('retry-delivery', 'conflicting'))).status, 'refresh');
    f.setView(2); assert.equal((await f.controller.request(command)).status, 'refresh');
    release(); assert.equal((await actual).status, 'settled'); assert.equal(f.initializations, 1);
    assert.equal(f.a.qaOutcomes!.binding(f.key)?.intent.provider, 'codex'); assert.equal(f.a.qaOutcomes!.binding(f.key)?.intent.runConfig.model, 'explicit-new');
    assert.equal(JSON.parse(readFileSync(f.paths.head, 'utf8')).qaState.recoveryEvents.length, 1);
    assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM qa_attempts').get()?.['n'], 1);
  } finally { release?.(); f.close(); }
  const denied = await fixture();
  try {
    denied.selection = { ...denied.selection, permissionMode: 'auto' };
    const before = readFileSync(denied.paths.head, 'utf8');
    assert.equal((await denied.controller.request(await denied.command('restart-session', 'no-grant'))).status, 'refresh');
    assert.equal(denied.initializations, 0); assert.equal(readFileSync(denied.paths.head, 'utf8'), before);
    assert.equal(denied.a.qaControls!.read('chat')?.phase, 'failed');
    assert.equal((await denied.actions.reconcile(denied.a.qaControls!.read('chat')!.token)).status, 'refresh');
    assert.equal((await denied.controller.request(await denied.command('retry-delivery', 'after-refusal'))).status, 'settled', 'a known pre-effect refusal remains actionable');
  } finally { denied.close(); }
  const stopped = await fixture(); let unblock!: () => void;
  try {
    stopped.pause = new Promise<void>(r => { unblock = r; });
    const before = readFileSync(stopped.paths.head, 'utf8'), running = stopped.controller.request(await stopped.command('restart-session', 'stop-init'));
    await waitFor(() => stopped.initializations === 1, 5000);
    assert.equal(stopped.a.snapshot(1000).internalLeases?.length, 1, 'fresh bootstrap owns a global slot');
    assert.equal((await stopped.controller.request(await stopped.command('stop-and-recover', 'stop-bootstrap'))).status, 'settled');
    assert.equal(stopped.a.snapshot(1000).internalLeases?.length, 0, 'only an unissued native ticket proves no child');
    unblock(); assert.equal((await running).status, 'refresh');
    assert.equal(readFileSync(stopped.paths.head, 'utf8'), before, 'a fenced bootstrap cannot publish a restart');
    assert.equal((await stopped.controller.request(await stopped.command('retry-delivery', 'retry-stopped'))).status, 'settled');
  } finally { unblock?.(); stopped.close(); }
  const live = await fixture(); let finishChild!: () => void;
  try {
    live.childPause = new Promise<void>(r => { finishChild = r; });
    const before = readFileSync(live.paths.head, 'utf8'), running = live.controller.request(await live.command('restart-session', 'live-init'));
    await waitFor(() => live.registered === 1, 5000);
    assert.equal(live.a.qaControls!.inspectSession(live.identity), 'live');
    const stop = await live.controller.request(await live.command('stop-and-recover', 'stop-real-child'));
    assert.equal(stop.status, 'settled'); assert.equal(stop.processState, 'departed');
    finishChild(); assert.equal((await running).status, 'refresh');
    assert.equal(readFileSync(live.paths.head, 'utf8'), before); assert.equal(live.a.snapshot(1000).internalLeases?.length, 0);
  } finally { finishChild?.(); live.close(); }
  const forwarded = await fixture();
  try {
    assert.equal((await forwarded.controller.request(await forwarded.command('retry-delivery', 'before-forward'))).status, 'settled');
    await forwarded.reserveEmpty('forward-owner');
    const ownerB = { ...forwarded.claim, windowKey: 'B' }; forwarded.b.presence(ownerB);
    const chosen: QaProducerIntent = { provider: 'codex', cwd: forwarded.workspaceRoot, runConfig: { model: 'selected-in-B' }, permissionMode: 'manual' };
    const actionsB = createQaRecoveryActions({ store: forwarded.b, capability: forwarded.sessions.qa!, currentView: () => ({ ...forwarded.identity, viewGeneration: 1 }), restartSelection: () => chosen });
    const controllerB = createQaRecoveryControl({ store: forwarded.b, capability: forwarded.sessions.qa!, owner: ownerB, currentView: () => ({ ...forwarded.identity, viewGeneration: 1 }), actions: actionsB });
    const request = await forwarded.command('restart-session', 'forwarded-init');
    assert.equal((await controllerB.request(request)).status, 'forward');
    (chosen.runConfig as { model: string }).model = 'later-controls';
    const actionsA = createQaRecoveryActions({ store: forwarded.a, capability: forwarded.sessions.qa!, currentView: () => undefined,
      restartSelection: () => { throw Error('owner selection must never retarget accepted work'); }, initializeRestart: freshContext });
    const controllerA = createQaRecoveryControl({ store: forwarded.a, capability: forwarded.sessions.qa!, owner: forwarded.claim, currentView: () => undefined, actions: actionsA });
    assert.equal((await controllerA.resumeAccepted(forwarded.a.qaControls!.read('chat')!.token)).status, 'settled');
    assert.equal(forwarded.a.qaOutcomes!.binding(forwarded.key)?.intent.runConfig.model, 'selected-in-B');
  } finally { forwarded.close(); }
  const full = await fixture();
  try {
    for (let i = 0; i < 6; i++) full.raw.prepare('INSERT INTO session_leases(session_id,continuation_key,epoch,window_key,pid,pid_started_at,heartbeat_at) VALUES (?,?,?,?,?,?,?)').run('other-' + i, 'key-' + i, 'epoch-' + i, 'A', full.claim.pid, full.claim.pidStartedAt, 1000);
    assert.equal((await full.controller.request(await full.command('restart-session', 'full'))).status, 'busy');
    assert.equal(full.initializations, 0); assert.equal(full.a.qaControls!.read('chat')?.phase, 'failed');
  } finally { full.close(); }
  for (const boundary of ['before', 'after'] as const) {
    const partial = await fixture(), capability = partial.sessions.qa!, nativeBind = capability.bind!;
    try {
      let calls = 0;
      capability.bind = async context => {
        const binding = await nativeBind(context);
        return { ...binding, async commitHost(command) {
          if (command.kind !== 'recover') return binding.commitHost(command);
          calls++;
          if (boundary === 'before') throw Error('publication interrupted before canonical commit');
          await binding.commitHost(command); throw Error('acknowledgement lost after canonical commit');
        } };
      };
      const before = terminal(await partial.record());
      const result = await partial.controller.request(await partial.command('retry-delivery', 'partial-' + boundary));
      assert.equal(result.status, boundary === 'before' ? 'unknown' : 'settled');
      const token = partial.a.qaControls!.read('chat')!.token;
      const prepared = partial.a.qaRecovery!.read(token); assert.ok(prepared && prepared.kind === 'recover');
      const attempt = prepared.authorization.nextAttemptId;
      capability.bind = nativeBind;
      if (boundary === 'before') assert.equal((await partial.actions.reconcile(token)).status, 'settled');
      assert.equal(calls, 1); assert.equal(partial.initializations, 0);
      const record = await partial.record(); assert.equal(terminal(record), before);
      assert.ok(record.delivery && 'attemptId' in record.delivery); assert.equal(record.delivery.attemptId, attempt);
      assert.equal(JSON.parse(readFileSync(partial.paths.head, 'utf8')).qaState.recoveryEvents.length, 1, 'reconciliation publishes one original durable command');
      assert.equal(partial.raw.prepare('SELECT COUNT(*) n FROM qa_attempts').get()?.['n'], 1);
    } finally { capability.bind = nativeBind; partial.close(); }
  }
  const uncertain = await fixture();
  try {
    const actions = createQaRecoveryActions({ store: uncertain.a, capability: uncertain.sessions.qa!, currentView: () => ({ ...uncertain.identity, viewGeneration: 1 }),
      restartSelection: () => uncertain.selection, initializeRestart: async () => { throw Error('unknown native initialization'); } });
    const controller = createQaRecoveryControl({ store: uncertain.a, capability: uncertain.sessions.qa!, owner: uncertain.claim, currentView: () => ({ ...uncertain.identity, viewGeneration: 1 }), actions });
    const command = await uncertain.command('restart-session', 'uncertain-init'); assert.equal((await controller.request(command)).status, 'unknown');
    const token = uncertain.a.qaControls!.read('chat')!.token;
    assert.equal((await actions.reconcile(token)).status, 'unknown'); assert.equal(uncertain.a.qaRecovery!.hasRestartReservation(token), true);
    assert.equal(JSON.parse(readFileSync(uncertain.paths.head, 'utf8')).qaState.recoveryEvents.length, 0);
    assert.equal(uncertain.a.qaControls!.read('chat')?.phase, 'unknown');
  } finally { uncertain.close(); }
});
}

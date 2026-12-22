import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { createChatPanelHost } from '../chat-panel.js';
import type { ChatPanelChannel } from '../chat-panel.js';
import { createSessionQueueWorker } from '../chat-queue-worker.js';
import type { ProviderRegistry } from '../cli-adapter.js';
import { qaWait } from './qa-session-panel-fixture.js';
import { qaMetadataJson } from '../qa-origin-binding.js';
import { initializeQaRestart } from '../qa-restart-initializer.js';
import type { QaRestartPermit } from '../qa-restart-binding.js';
import { createProviderRegistry, nodeSpawner } from '../cli-adapter.js';
import type { TurnRequest } from '../cli-adapter.js';
import { createSessionOutput } from '../session-output.js';
import { dirname, join } from 'node:path';
import { existsSync, writeFileSync, readFileSync } from 'node:fs';
import { createQaRecoveryBridge } from '../qa-recovery-bridge.js';
import { qaProducerFixture } from './qa-producer-fixture.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { createMergedChatSessionStore } from '../session-store.js';
import { DatabaseSync } from 'node:sqlite';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { registerQaStorageFunction } from '../qa-storage-inventory.js';
const titles = ['host recovery controls and statuses are scoped to current view record and operation', 'observational recovery and forged actions cannot mutate delivery or grant approvals'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const run = spawnSync('unshare', ['-Urpf', '--mount-proc', '--kill-child=SIGKILL', process.execPath, '--import', 'tsx', '--test', '--test-reporter=tap', '--test-name-pattern=' + title, fileURLToPath(import.meta.url)], { env, encoding: 'utf8', timeout: 90000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(run.status, 0, run.stdout + run.stderr); assert.match(run.stdout, /# fail 0/);
  });
} else {
async function fixture(native?: 'success' | 'stop' | 'permission') {
  const f = await qaOutcomeFixture();
  let listener: ((m: unknown) => void) | undefined, disposal: (() => void) | undefined, generation = 0, runs = 0, decisions = 0, cwd = f.workspaceRoot;
  const posted: any[] = [];
  const channel: ChatPanelChannel = { setHtml() {}, postMessage(m) { posted.push(m.payload); if (m.payload.type === 'session-restored') generation = m.payload.viewGeneration ?? 0; }, onMessage(fn) { listener = fn; }, onDidDispose(fn) { disposal = fn; }, reveal() {}, dispose() { disposal?.(); } };
  const providers: ProviderRegistry = { available: ['codex'], get: () => ({ async *run() { runs++; }, async *resume() { runs++; }, cancel() {}, decide() { decisions++; return { delivered: true }; }, capabilities: { resume: true } }) };
  let initializationError = '', initializations = 0, initialized = false, initializationPause: Promise<void> | undefined;
  let starts = 0, worker: ReturnType<typeof createSessionQueueWorker> | undefined;
  const release = join(f.dir, 'release-init'), input = join(f.dir, 'init-input'), exits: Promise<unknown>[] = [], requests: TurnRequest[] = [];
  const registry = native ? createProviderRegistry({ isInstalled: id => id === 'codex', sessionOutput: createSessionOutput({ root: join(f.dir, 'output'), pollMs: 5 }), spawn(_bin, args, options) {
    starts++; assert.equal(args.includes('resume'), false, 'initialization cannot resume the uncertain source handle');
    assert.ok(f.a.snapshot(Date.now()).internalLeases?.length, 'durable recovery occupancy precedes native spawn');
    const rows: unknown[] = [{ type: 'thread.started', thread_id: 'fresh-native' }];
    if (native === 'permission') rows.push({ type: 'exec_approval_request', request_id: 'no-grant', tool_name: 'Bash', detail: 'not authorized' });
    rows.push({ type: 'turn.completed' });
    const script = "let text='';process.stdin.setEncoding('utf8');process.stdin.on('data',s=>text+=s);process.stdin.on('end',()=>{require('node:fs').writeFileSync(" + JSON.stringify(input) + ",text);process.stdout.write(" + JSON.stringify(rows.map(row => JSON.stringify(row)).join('\n') + '\n') + ");setInterval(()=>{if(require('node:fs').existsSync(" + JSON.stringify(release) + "))process.exit(0)},10)});";
    const process = nodeSpawner(globalThis.process.execPath, ['-e', script], options); exits.push(process.exit); return process;
  } }) : undefined;
  const served: ProviderRegistry = registry ? { available: registry.available, get(id) { const adapter = registry.get(id); return { ...adapter, async *run(request, options) { requests.push(request); yield* adapter.run(request, options); }, decide() { decisions++; return { delivered: false }; } }; } } : providers;
  const timers = new Map<number, () => void>(); let timerSeq = 0;
  const host = createChatPanelHost({ createPanel: () => channel, providers: served, store: f.sessions, qaRepoKey: f.identity.repoKey, cwd: () => cwd,
    queue: runner => {
      // Keep automatic outcome dispatch disabled in this initializer-focused
      // harness; actual native outcome dispatch is independently qualified T11.
      const { runQa: _dispatch, ...rest } = runner;
      const recoveryRunner = { ...rest, async initializeQaRestart(permit: QaRestartPermit) { initializations++; try { const value = await runner.initializeQaRestart!(permit); initialized = true; await initializationPause; return value; } catch (error) { initializationError = String(error); throw error; } } };
      worker = createSessionQueueWorker({ store: f.a, claim: f.claim, runner: native ? recoveryRunner : runner, now: () => Date.now(), timers: { setTimeout(fn) { const id = ++timerSeq; timers.set(id, fn); return id; }, clearTimeout(id) { timers.delete(id as number); } }, qaAdmission: { intent: () => undefined, capability: f.sessions.qa! } }); return worker;
    },
  });
  const send = (payload: unknown) => listener?.({ v: 1, payload });
  host.open(); send({ type: 'open-chat', chatId: 'chat' });
  await qaWait(() => posted.some(m => m.type === 'qa-recovery-state' && m.target.viewGeneration === generation), 'initial targeted recovery state');
  const command = async (action: string, recoveryId: string) => { const record = (await f.bind.read(f.identity))!, control = f.a.qaControls!.read('chat'); return { type: 'qa-recover', target: { ...f.identity, viewGeneration: generation }, expectedRevision: record.revision, recoveryId, action, resolutionId: record.terminal!.resolutionId, ...(action === 'stop-and-recover' && control && !['settled','failed'].includes(control.phase) ? { expectedRecovery: { recoveryId: control.token.recoveryId, controlEpoch: control.token.epoch } } : {}) }; };
  return { ...f, host, posted, providers: served, command, send, requests, input, get initialized() { return initialized; }, holdInitialization(value: Promise<void>) { initializationPause = value; }, setCwd(value: string) { cwd = value; }, get worker() { return worker!; }, get starts() { return starts; }, diagnostic() { const row = f.raw.prepare('SELECT restart_selection_json,restart_preparation_json,result_json FROM qa_controls WHERE current_session_id=?').get('chat'); return JSON.stringify({ starts, initializations, requests: requests.length, initializationError, control: f.a.qaControls!.read('chat')?.phase, row }); }, release() { writeFileSync(release, 'exit'); }, flushTimers() { const pending = [...timers.values()]; timers.clear(); for (const run of pending) run(); }, get generation() { return generation; }, get runs() { return runs; }, get decisions() { return decisions; }, async closeAll() { writeFileSync(release, 'cleanup'); await Promise.all(exits); host.dispose(); timers.clear(); await new Promise(resolve => setTimeout(resolve, 20)); f.close(); } };
}
async function overlappingTransfers() {
  const f = await qaProducerFixture(); let releaseFirst!: () => void, releaseSecond!: () => void;
  const firstWait = new Promise<void>(resolve => { releaseFirst = resolve; }), secondWait = new Promise<void>(resolve => { releaseSecond = resolve; });
  let firstReady = false, secondReady = false, firstReturned = false, current = '', generation = 0, receive: ((m: unknown) => void) | undefined, calls = 0;
  let host: ReturnType<typeof createChatPanelHost> | undefined;
  try {
    f.coordinator.hooks.event({ ...f.candidate, canonical: '{}' }); f.coordinator.hooks.event(f.terminal); await f.exit(); assert.equal(await f.coordinator.settle({ kind: 'done' }), 'attention');
    assert.ok(f.a.enqueue({ key: 'chat::third', sessionId: 'chat', turnId: 'third', windowKey: 'A', origin: 'typed', text: 'second selected text', attachments: [] }).ok);
    const fallback = createFileChatSessionStore({ root: f.fallbackRoot, lockRoot: join(f.home, 'chat-file-locks'), repoKey: f.scope.repoKey });
    const channel: ChatPanelChannel = { setHtml() {}, postMessage(m) { if (m.payload.type === 'session-restored') { current = m.payload.sessionId; generation = m.payload.viewGeneration ?? 0; } }, onMessage(fn) { receive = fn; }, onDidDispose() {}, reveal() {}, dispose() {} };
    host = createChatPanelHost({ createPanel: () => channel, store: createMergedChatSessionStore(f.sessions, fallback), qaRepoKey: f.scope.repoKey, cwd: () => f.workspaceRoot,
      providers: { available: ['codex'], get: () => ({ async *run() { calls++; }, async *resume() { calls++; }, cancel() {}, decide() { calls++; return { delivered: false }; }, capabilities: { resume: true } }) },
      queue: runner => {
        const worker = createSessionQueueWorker({ store: f.a, claim: f.owner, runner, now: () => Date.now(), timers: { setTimeout: () => 0, clearTimeout() {} }, qaAdmission: { intent: () => undefined, capability: f.sessions.qa! } });
        return { ...worker, async recoverNewChat(repo, command) {
          const result = await worker.recoverNewChat!(repo, command); assert.equal(result?.kind, 'committed');
          if (command.recoveryId === 'older-transfer') { firstReady = true; await firstWait; firstReturned = true; }
          else { secondReady = true; await secondWait; }
          return result;
        } };
      },
    });
    host.open(); receive?.({ v: 1, payload: { type: 'open-chat', chatId: 'chat' } });
    const selected = f.a.qaTransfers!.select('chat').map(({ seq, hash }) => ({ seq, hash })); assert.equal(selected.length, 2);
    const command = { type: 'qa-transfer', target: { ...f.scope, viewGeneration: generation } };
    receive?.({ v: 1, payload: { ...command, recoveryId: 'older-transfer', selected: [selected[0]] } }); await qaWait(() => firstReady, 'first exact transfer receipt held before view switch');
    receive?.({ v: 1, payload: { ...command, recoveryId: 'newer-transfer', selected: [selected[1]] } }); await qaWait(() => secondReady, 'second disjoint exact transfer receipt held');
    releaseFirst(); await qaWait(() => firstReturned, 'older receipt returned'); await new Promise(resolve => setImmediate(resolve));
    assert.equal(current, 'chat', 'older completion cannot switch away from the newer accepted operation');
    releaseSecond(); const receipt = f.a.qaTransfers!.receipt('newer-transfer')!;
    await qaWait(() => current === receipt.destinationSessionId, 'latest operation switches only its exact receipt');
    assert.notEqual(current, f.a.qaTransfers!.receipt('older-transfer')!.destinationSessionId); assert.equal(calls, 0);
  } finally { releaseFirst(); releaseSecond(); host?.dispose(); await f.close(); }
}
async function sourceCommandGenerations() {
  const f = await qaProducerFixture();
  const raw = new DatabaseSync(f.path); raw.function('insrc_queue_v4_writer', () => 1); raw.function('insrc_queue_v3_writer', () => 1); registerQaStorageFunction(raw as unknown as SqliteDatabase, f.path, f.storageRegistration);
  try {
    f.coordinator.hooks.event({ ...f.candidate, canonical: '{}' }); f.coordinator.hooks.event(f.terminal); await f.exit(); assert.equal(await f.coordinator.settle({ kind: 'done' }), 'attention');
    const a = { type: 'qa-source-recover' as const, target: { ...f.scope, viewGeneration: 1 }, sourceEpoch: f.token.epoch, recoveryId: 'source-A', action: 'stop-and-recover' as const };
    const acceptedA = f.a.qaSourceRecovery!.request(a, f.owner); assert.equal(acceptedA.kind, 'stopping');
    // Persisted operation uncertainty, without inventing process closure or handles.
    const row = raw.prepare("SELECT key,value FROM meta WHERE key GLOB 'qa_source_control/*'").get()!;
    raw.prepare('UPDATE meta SET value=? WHERE key=?').run(qaMetadataJson({ ...JSON.parse(String(row['value'])), phase: 'unknown' }), row['key']);
    const b = { ...a, recoveryId: 'source-B', action: 'cancel-request' as const, expectedControlEpoch: acceptedA.controlEpoch };
    const acceptedB = f.a.qaSourceRecovery!.request(b, f.owner); assert.equal(acceptedB.kind, 'stopping'); assert.notEqual(acceptedB.controlEpoch, acceptedA.controlEpoch);
    assert.equal(f.a.qaSourceRecovery!.request(a, f.owner).kind, 'stale', 'old source A cannot reclaim B by replaying its recovery ID');
    assert.equal(f.a.qaSourceRecovery!.request({ ...a, recoveryId: 'source-C' }, f.owner).kind, 'stale', 'new command must observe an unsettled control');
    assert.equal(f.a.qaSourceRecovery!.request(b, f.owner).controlEpoch, acceptedB.controlEpoch, 'accepted B retries retain their original command and nonce');
    assert.equal(raw.prepare('SELECT control_epoch FROM qa_gates WHERE session_id=?').get('chat')!['control_epoch'], acceptedB.controlEpoch);
  } finally { raw.close(); await f.close(); }
}
async function supersededSourceDiscard() {
  const f = await qaProducerFixture();
  const raw = new DatabaseSync(f.path); raw.function('insrc_queue_v4_writer', () => 1); raw.function('insrc_queue_v3_writer', () => 1); registerQaStorageFunction(raw as unknown as SqliteDatabase, f.path, f.storageRegistration);
  let release!: () => void;
  try {
    f.coordinator.hooks.event({ ...f.candidate, canonical: '{}' }); f.coordinator.hooks.event(f.terminal); await f.exit();
    assert.equal(await f.coordinator.settle({ kind: 'done' }), 'attention');
    const scope = f.a.qaControls!.peekExecution(f.token)!; assert.ok(scope);
    const stop = scope.stop.bind(scope); let waiting = false;
    const barrier = new Promise<void>(resolve => { release = resolve; });
    scope.stop = async owns => { const result = await stop(owns); waiting = true; await barrier; return result; };
    const action = { type: 'qa-source-recover' as const, target: { ...f.scope, viewGeneration: 1 }, sourceEpoch: f.token.epoch, recoveryId: 'superseded-discard', action: 'cancel-request' as const };
    const accepted = f.a.qaSourceRecovery!.request(action, f.owner); assert.equal(accepted.kind, 'stopping');
    await f.a.qaSourceRecovery!.pump(f.owner, f.sessions.qa!); await qaWait(() => waiting, 'actual Stop held before discard');
    raw.prepare('UPDATE qa_gates SET control_epoch=? WHERE session_id=?').run('newer-control', 'chat');
    release(); await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(raw.prepare('SELECT control_epoch FROM qa_gates WHERE session_id=?').get('chat')!['control_epoch'], 'newer-control');
    assert.equal(f.a.qaSourceRecovery!.request(action, f.owner).kind, 'stale', 'old source request cannot revive a superseded nonce');
    assert.ok(f.a.lease('chat')); assert.equal((await f.a.qaDiscard!.discard(f.token, f.sessions.qa!, undefined, accepted.controlEpoch)).kind, 'stale');
    assert.equal(raw.prepare('SELECT control_epoch FROM qa_gates WHERE session_id=?').get('chat')!['control_epoch'], 'newer-control');
    // Even an attention-stage canonical group must never be fenced by source discard.
    raw.prepare('UPDATE qa_gates SET identity_json=? WHERE session_id=?').run(qaMetadataJson({ ...f.scope, originTurnId: 'origin', requestId: f.pending.request.id }), 'chat');
    assert.equal((await f.a.qaDiscard!.discard(f.token, f.sessions.qa!, undefined, 'newer-control')).kind, 'canonical');
    assert.equal(raw.prepare('SELECT control_epoch FROM qa_gates WHERE session_id=?').get('chat')!['control_epoch'], 'newer-control');
  } finally { release?.(); raw.close(); await f.close(); }
}
async function detachedCancellation() {
  const f = await qaProducerFixture();
  const raw = new DatabaseSync(f.path); raw.function('insrc_queue_v4_writer', () => 1); raw.function('insrc_queue_v3_writer', () => 1); registerQaStorageFunction(raw as unknown as SqliteDatabase, f.path, f.storageRegistration);
  try {
    f.coordinator.hooks.event(f.candidate); f.coordinator.hooks.event(f.terminal); await f.exit();
    assert.equal(await f.coordinator.settle({ kind: 'done' }), 'pending');
    const record = (await f.sessions.qa!.inspect!(f.scope)).records[0]!;
    // A qualified reload lost the old in-memory capability and closure receipt.
    // Cancel is data-only; this fault cannot authorize signaling or free occupancy.
    raw.prepare('UPDATE qa_gates SET producer_proof_json=NULL WHERE session_id=?').run('chat');
    const action = { type: 'qa-recover', target: { ...record.identity, viewGeneration: 9 }, expectedRevision: record.revision, recoveryId: 'detached-pending-cancel', action: 'cancel-request' };
    const child = spawn(process.execPath, ['--import','tsx',fileURLToPath(new URL('./qa-recovery-forward-child.ts', import.meta.url)),JSON.stringify({ home: f.home, workspaceRoot: f.workspaceRoot, globalStorageRoot: f.globalStorageRoot, path: f.path, root: dirname(f.paths.head), lockRoot: join(f.home, 'locks'), action })], { stdio: ['ignore','pipe','pipe'] });
    const closed = once(child, 'close'); let output = '', errors = ''; child.stdout!.on('data', data => { output += String(data); }); child.stderr!.on('data', data => { errors += String(data); });
    try { const [code] = await closed; assert.equal(code, 0, errors); assert.equal(JSON.parse(output).status, 'forward'); }
    finally { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await closed; }
    const owner = createQaRecoveryBridge({ store: f.b, capability: f.sessions.qa!, owner: f.owner, changed() {} });
    await owner.pump();
    await qaWait(async () => !!(await f.sessions.qa!.inspect!(f.scope)).records[0]?.terminal, 'accepted pending cancellation survives the owning view');
    const after = (await f.sessions.qa!.inspect!(f.scope)).records[0]!;
    assert.equal(after.terminal!.response.outcome.kind, 'cancelled'); assert.ok(f.a.lease('chat'), 'data-only Cancel never releases unknown native occupancy');
    assert.equal(f.a.list().filter(row => row.state === 'queued').length, 1);
  } finally { raw.close(); await f.close(); }
}
test(titles[0]!, async () => {
  await overlappingTransfers();
  const f = await fixture();
  try {
    const before = (await f.bind.read(f.identity))!, terminal = qaMetadataJson(before.terminal);
    const status = await f.command('check-status', 'observe'); f.send(status);
    await qaWait(() => f.posted.filter(m => m.type === 'qa-recovery-state').length >= 2, 'status reply');
    assert.deepEqual(await f.bind.read(f.identity), before, 'status is observational');
    f.send(await f.command('recover-new-chat', 'fresh-selector'));
    await qaWait(() => f.posted.some(m => m.type === 'qa-transfer-state' && m.recoveryId === 'fresh-selector'), 'explicit new-chat selector');
    assert.equal(f.a.qaTransfers!.status('chat', 'fresh-selector'), undefined, 'opening a selector cannot move messages');
    const skip = await f.command('skip-delivery', 'skip-once'); f.send(skip);
    await qaWait(async () => (await f.bind.read(f.identity))?.delivery?.state === 'skipped', 'canonical skip');
    await qaWait(() => f.posted.some(m => m.type === 'qa-state' && m.projection.record.delivery?.state === 'skipped'), 'normal terminal projection');
    const after = (await f.bind.read(f.identity))!;
    assert.equal(qaMetadataJson(after.terminal), terminal); assert.equal(f.runs, 0); assert.equal(f.decisions, 0);
    const shown = f.posted.filter(m => m.type === 'qa-state').at(-1); assert.equal(shown.projection.editable, false);
    const revision = after.revision; f.send(skip); await new Promise(resolve => setTimeout(resolve, 30)); assert.equal((await f.bind.read(f.identity))!.revision, revision, 'stale generation cannot repeat the action');
  } finally { await f.closeAll(); }
  const native = await fixture('success'); let finishInitialization!: () => void; native.holdInitialization(new Promise<void>(resolve => { finishInitialization = resolve; }));
  try {
    const before = (await native.bind.read(native.identity))!; native.setCwd('/different-workspace');
    const action = await native.command('restart-session', 'native-restart');
    native.send(action); try { await qaWait(() => native.starts === 1 && existsSync(native.input), 'actual initialization stdin'); } catch { throw Error(native.diagnostic()); }
    assert.match(readFileSync(native.input, 'utf8'), /fresh empty conversation/); assert.equal(native.requests[0]!.resume, undefined); assert.equal(native.requests[0]!.cwd, native.workspaceRoot, 'workspace changes cannot redirect the source context');
    assert.deepEqual(await native.bind.read(native.identity), before, 'native terminal before actual exit cannot publish a fresh binding');
    native.send(action); await new Promise(resolve => setTimeout(resolve, 10)); assert.equal(native.starts, 1, 'observer retry shares actual initialization');
    native.release(); await qaWait(() => native.initialized, 'actual fresh binding completed before canonical publication');
    native.send(await native.command('check-status', 'after-initialization'));
    await qaWait(() => native.posted.some(m => m.type === 'qa-recovery-state' && m.recovery.recoveryId === 'native-restart' && !m.recovery.actions.includes('stop-and-recover')), 'completed initialization cannot advertise an unsupported interruption');
    const completed = native.a.qaControls!.read('chat')!;
    assert.equal(native.a.qaRecovery!.requestInitializationStop(completed.token, await native.command('stop-and-recover', 'too-late-stop'), await native.observe(), native.claim), false);
    finishInitialization(); await qaWait(async () => (await native.bind.read(native.identity))!.delivery?.state === 'launch-intent', 'verified new native binding');
    assert.equal(qaMetadataJson((await native.bind.read(native.identity))!.terminal), qaMetadataJson(before.terminal));
    await qaWait(() => native.a.qaControls!.read('chat')?.phase === 'settled', 'restart reconciliation finished');
    assert.equal(native.a.qaOutcomes!.binding(native.key)!.nativeSessionId, 'fresh-native'); assert.equal(native.starts, 1); assert.equal(native.decisions, 0);
  } finally { finishInitialization(); await native.closeAll(); }
  const generations = await fixture('stop');
  try {
    const before = (await generations.bind.read(generations.identity))!;
    generations.send(await generations.command('restart-session', 'restart-A'));
    await qaWait(() => generations.starts === 1, 'restart A native launch');
    const delayed = await generations.command('stop-and-recover', 'delayed-stop-A');
    generations.send(await generations.command('stop-and-recover', 'stop-A'));
    await qaWait(() => generations.a.qaControls!.read('chat')?.phase === 'failed', 'restart A actual closure');
    generations.send(await generations.command('restart-session', 'restart-B'));
    await qaWait(() => generations.starts === 2 && generations.a.qaControls!.read('chat')?.token.recoveryId === 'restart-B', 'restart B same record and view');
    const current = generations.a.qaControls!.read('chat')!;
    await qaWait(() => generations.a.qaControls!.initialization(current.token)?.status().state === 'live', 'restart B actual native scope');
    const valid = await generations.command('stop-and-recover', 'valid-stop-B');
    const { expectedRecovery: _observed, ...unscoped } = valid;
    for (const invalid of [{ ...delayed, target: valid.target }, { ...unscoped, recoveryId: 'missing-operation' }, { ...valid, recoveryId: 'wrong-operation-id', expectedRecovery: { ...valid.expectedRecovery!, recoveryId: 'restart-A' } }, { ...valid, recoveryId: 'wrong-operation-epoch', expectedRecovery: { ...valid.expectedRecovery!, controlEpoch: 'old' } }]) {
      const count = generations.posted.filter(m => m.type === 'qa-recovery-state').length; generations.send(invalid);
      await qaWait(() => generations.posted.filter(m => m.type === 'qa-recovery-state').length > count, 'stale Stop refreshed without interrupting B');
      assert.equal(generations.a.qaRecovery!.initializationCancelled(current.token), false);
      assert.equal(generations.a.qaControls!.initialization(current.token)!.status().state, 'live');
      assert.equal(generations.a.qaControls!.read('chat')!.token.epoch, current.token.epoch);
    }
    assert.equal(generations.a.qaRecovery!.requestInitializationStop(current.token, { ...delayed, target: valid.target }, await generations.observe(), generations.claim), false, 'native SQL interruption independently rejects the stale observed operation');
    assert.deepEqual(await generations.bind.read(generations.identity), before); assert.equal(generations.starts, 2); assert.equal(generations.decisions, 0);
    generations.send(valid); await qaWait(() => generations.a.qaControls!.read('chat')?.phase === 'failed', 'current observed Stop closes B');
    assert.equal(generations.a.snapshot(Date.now()).internalLeases?.length, 0);
  } finally { await generations.closeAll(); }
  const denied = await fixture('permission');
  try {
    const before = (await denied.bind.read(denied.identity))!, action = await denied.command('restart-session', 'denied-initialization');
    denied.send(action); await qaWait(() => denied.a.qaControls!.read('chat')?.phase === 'unknown', 'permission request cannot initialize a context');
    assert.equal(denied.starts, 1); assert.equal(denied.decisions, 0); assert.deepEqual(await denied.bind.read(denied.identity), before);
    denied.send(action); await new Promise(resolve => setTimeout(resolve, 20)); assert.equal(denied.starts, 1, 'unknown initialization is never automatically relaunched');
    denied.send(await denied.command('stop-and-recover', 'stop-denied-initialization'));
    await qaWait(() => denied.a.qaControls!.read('chat')?.phase === 'failed', 'positive owned cleanup of denied initialization');
    assert.equal(denied.a.snapshot(Date.now()).internalLeases?.length, 0); assert.equal(denied.decisions, 0); assert.deepEqual(await denied.bind.read(denied.identity), before);
  } finally { await denied.closeAll(); }
});
test(titles[1]!, async () => {
  await detachedCancellation();
  await supersededSourceDiscard();
  await sourceCommandGenerations();
  const f = await fixture();
  try {
    const before = (await f.bind.read(f.identity))!, action = await f.command('skip-delivery', 'forged');
    for (const invalid of [{ ...action, grant: true }, { ...action, expectedRevision: before.revision + 1 }, { ...action, target: { ...action.target, repoKey: 'other' } }, { ...action, target: { ...action.target, viewGeneration: f.generation - 1 } }, { ...action, nativePid: process.pid }, { ...action, ownershipToken: 'invented' }]) f.send(invalid);
    await new Promise(resolve => setTimeout(resolve, 30)); assert.deepEqual(await f.bind.read(f.identity), before);
    await assert.rejects(initializeQaRestart(f.providers, { kind: 'qa-restart-permit', sessionId: 'chat', turnId: 'forged', intent: { provider: 'codex', cwd: f.workspaceRoot, permissionMode: 'auto', runConfig: {} }, shouldSpawn: () => true } as QaRestartPermit), /native permit/);
    assert.equal(f.runs, 0); assert.equal(f.decisions, 0);
    f.send(await f.command('stop-and-recover', 'stop-only'));
    await qaWait(() => f.a.qaControls!.read('chat')?.phase === 'settled', 'native saved producer closure settles observational Stop');
    assert.deepEqual(await f.bind.read(f.identity), before, 'Stop never authorizes retry or changes delivery');
    f.send({ type: 'qa-transfer', target: { repoKey: 'other', sessionId: 'chat', viewGeneration: f.generation }, recoveryId: 'foreign', selected: [] });
    assert.equal(f.a.qaTransfers!.status('chat', 'foreign'), undefined);
    assert.equal(f.runs, 0); assert.equal(f.decisions, 0);
  } finally { await f.closeAll(); }
  const blocked = await fixture();
  try {
    assert.equal(blocked.a.qaOutcomes!.reconcile(await blocked.observe(), null).kind, 'applied');
    const reservation = blocked.a.qaDispatch!.claim(await blocked.observe(), blocked.claim); assert.ok(reservation);
    const attemptId = reservation.token.attemptId;
    await blocked.transition({ state: 'launch-intent', resolutionId: 'decision', attemptId });
    assert.equal(blocked.a.qaOutcomes!.reconcile(await blocked.observe(), attemptId).kind, 'applied');
    assert.equal(blocked.a.qaDispatch!.launch(reservation.token, await blocked.observe()), true);
    const scope = blocked.a.qaControls!.openExecution({ sessionId: 'chat', epoch: reservation.token.epoch, continuationKey: reservation.token.key }); assert.ok(scope); scope.seal();
    const proof = scope.status().proof; assert.ok(proof); assert.equal(blocked.a.qaDispatch!.closure(reservation.token, proof), true);
    await blocked.transition({ state: 'blocked', resolutionId: 'decision', reason: 'failed', message: 'failed before native launch' });
    assert.equal(blocked.a.qaOutcomes!.reconcile(await blocked.observe(), attemptId).kind, 'applied');
    blocked.send({ type: 'open-chat', chatId: 'chat' });
    await qaWait(() => blocked.posted.some(m => m.type === 'qa-recovery-state' && m.target.viewGeneration === blocked.generation && m.expectedAttemptId === attemptId), 'blocked attempt is available as bounded command metadata');
    const status = blocked.posted.filter(m => m.type === 'qa-recovery-state').at(-1);
    blocked.send({ ...await blocked.command('skip-delivery', 'skip-visible-attempt'), expectedAttemptId: status.expectedAttemptId });
    await qaWait(async () => (await blocked.bind.read(blocked.identity))?.delivery?.state === 'skipped', 'advertised blocked action executes with projected attempt');
    assert.equal(blocked.runs, 0); assert.equal(blocked.decisions, 0);
  } finally { await blocked.closeAll(); }
  const displaced = await fixture();
  try {
    displaced.raw.prepare('UPDATE qa_gates SET identity_json=? WHERE session_id=?').run(qaMetadataJson({ ...displaced.identity, requestId: 'newer-question' }), 'chat');
    displaced.send(await displaced.command('check-status', 'displaced-gate'));
    await qaWait(() => displaced.posted.some(m => m.type === 'qa-recovery-state' && /does not own/.test(m.recovery.message)), 'displaced question offers only executable escape actions');
    assert.deepEqual(displaced.posted.filter(m => m.type === 'qa-recovery-state').at(-1).recovery.actions, ['check-status','recover-new-chat']);
    assert.equal(displaced.runs, 0); assert.equal(displaced.decisions, 0);
  } finally { await displaced.closeAll(); }
  const damaged = await fixture();
  try {
    const check = await damaged.command('check-status', 'unreadable-check'), escape = await damaged.command('recover-new-chat', 'unreadable-escape'), skip = await damaged.command('skip-delivery', 'unreadable-skip');
    writeFileSync(damaged.paths.head, '{became unreadable after display'); damaged.send(check);
    await qaWait(() => damaged.posted.some(m => m.type === 'qa-recovery-state' && m.recovery.status === 'failed' && /no longer be verified/.test(m.recovery.message)), 'displayed canonical head failure is actionable');
    const status = damaged.posted.filter(m => m.type === 'qa-recovery-state').at(-1);
    assert.deepEqual(status.recovery.actions, ['check-status', 'recover-new-chat']);
    damaged.send(escape); await qaWait(() => damaged.posted.some(m => m.type === 'qa-transfer-state' && m.recoveryId === 'unreadable-escape'), 'unreadable displayed head still opens the independent selector');
    damaged.send(skip); await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(readFileSync(damaged.paths.head, 'utf8'), '{became unreadable after display'); assert.equal(damaged.runs, 0); assert.equal(damaged.decisions, 0);
  } finally { await damaged.closeAll(); }
  const uncertain = await fixture();
  try {
    const action = await uncertain.command('skip-delivery', 'uncertain-storage');
    const claim = uncertain.a.qaControls!.claim(action, { target: action.target, record: (await uncertain.bind.read(uncertain.identity))! }, await uncertain.observe(), uncertain.claim);
    assert.equal(claim.kind, 'owned'); if (claim.kind !== 'owned') throw Error('native recovery owner');
    assert.equal(uncertain.a.qaControls!.phase(claim.token, 'unknown'), true);
    uncertain.send(await uncertain.command('check-status', 'observe-uncertain'));
    await qaWait(() => uncertain.posted.some(m => m.type === 'qa-recovery-state' && m.recovery.recoveryId === action.recoveryId), 'uncertain operation projection');
    const status = uncertain.posted.filter(m => m.type === 'qa-recovery-state').at(-1);
    assert.deepEqual(status.recovery.actions, ['check-status', 'recover-new-chat'], 'storage-only uncertainty offers working observation and independent escape, never an unsupported Stop');
    assert.doesNotMatch(status.recovery.message, /stop/i);
    const before = (await uncertain.bind.read(uncertain.identity))!;
    uncertain.send(await uncertain.command('recover-new-chat', 'escape-uncertain'));
    await qaWait(() => uncertain.posted.some(m => m.type === 'qa-transfer-state' && m.recoveryId === 'escape-uncertain'), 'available independent escape still works');
    uncertain.send(await uncertain.command('stop-and-recover', 'forged-unsupported-stop'));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(uncertain.a.qaControls!.read('chat')!.token.epoch, claim.token.epoch);
    assert.deepEqual(await uncertain.bind.read(uncertain.identity), before); assert.equal(uncertain.runs, 0); assert.equal(uncertain.decisions, 0);
    // Canonical publication can finish before queue/control reconciliation.
    await uncertain.recover('skip-delivery', action.recoveryId);
    uncertain.send({ type: 'open-chat', chatId: 'chat' });
    await qaWait(() => uncertain.posted.some(m => m.type === 'qa-recovery-state' && m.target.viewGeneration === uncertain.generation && m.recovery.recoveryId === action.recoveryId), 'completed canonical group retains its unsettled recovery row');
    uncertain.send(await uncertain.command('recover-new-chat', 'escape-after-partial-publication'));
    await qaWait(() => uncertain.posted.some(m => m.type === 'qa-transfer-state' && m.recoveryId === 'escape-after-partial-publication'), 'partial publication retains working independent escape');
  } finally { await uncertain.closeAll(); }
  const native = await fixture('stop');
  try {
    const before = (await native.bind.read(native.identity))!, action = await native.command('restart-session', 'interrupted-native');
    native.send(action); try { await qaWait(() => native.starts === 1 && existsSync(native.input), 'native initialization before detach'); } catch { throw Error(native.diagnostic()); }
    native.host.dispose();
    const target = { ...native.identity, viewGeneration: 9 };
    const child = spawn(process.execPath, ['--import','tsx',fileURLToPath(new URL('./qa-recovery-forward-child.ts', import.meta.url)), JSON.stringify({ home: native.home, workspaceRoot: native.workspaceRoot, globalStorageRoot: native.globalStorageRoot, path: native.path, root: dirname(native.paths.head), lockRoot: join(native.home, 'chat-file-locks'), action: { ...await native.command('stop-and-recover', 'forwarded-stop'), target } })], { stdio: ['ignore','pipe','pipe'] });
    const closed = once(child, 'close'); let output = '', errors = ''; child.stdout!.on('data', data => { output += String(data); }); child.stderr!.on('data', data => { errors += String(data); });
    try {
      const [code] = await closed; assert.equal(code, 0, errors); const result = JSON.parse(output);
      assert.equal(result.status, 'forward', 'another window cannot synthesize native signal authority');
      for (let i = 0; i < 8 && native.a.qaControls!.read('chat')?.phase !== 'failed'; i++) { native.flushTimers(); await new Promise(resolve => setTimeout(resolve, 30)); }
      await qaWait(() => native.a.qaControls!.read('chat')?.phase === 'failed', 'disposed owner retains recovery-only Stop drain');
      assert.equal(native.a.snapshot(Date.now()).internalLeases?.length, 0, 'actual native closure retires initialization occupancy');
      assert.deepEqual(await native.bind.read(native.identity), before, 'Stop never fabricates a restart or decision'); assert.equal(native.decisions, 0); assert.equal(native.starts, 1);
    } finally { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await closed; }
  } finally { await native.closeAll(); }
  const producer = await qaProducerFixture();
  let host: ReturnType<typeof createChatPanelHost> | undefined;
  try {
    producer.coordinator.hooks.event({ kind: 'qa-diagnostic', turnId: 'origin', code: 'invalid-request', message: 'invalid group' });
    producer.coordinator.hooks.event(producer.terminal); await producer.exit(); assert.equal(await producer.coordinator.settle({ kind: 'done' }), 'attention');
    let receive: ((m: unknown) => void) | undefined, generation = 0, calls = 0;
    const posted: any[] = [], timers: (() => void)[] = [];
    const channel: ChatPanelChannel = { setHtml() {}, postMessage(m) { posted.push(m.payload); if (m.payload.type === 'session-restored') generation = m.payload.viewGeneration ?? 0; }, onMessage(fn) { receive = fn; }, onDidDispose() {}, reveal() {}, dispose() {} };
    const fallback = createFileChatSessionStore({ root: producer.fallbackRoot, lockRoot: join(producer.home, 'chat-file-locks'), repoKey: producer.scope.repoKey });
    host = createChatPanelHost({ createPanel: () => channel, store: createMergedChatSessionStore(producer.sessions, fallback), qaRepoKey: producer.scope.repoKey, cwd: () => producer.workspaceRoot,
      providers: { available: ['codex'], get: () => ({ async *run() { calls++; }, async *resume() { calls++; }, cancel() {}, decide() { calls++; return { delivered: false }; }, capabilities: { resume: true } }) },
      queue: runner => createSessionQueueWorker({ store: producer.a, claim: producer.owner, runner, now: () => Date.now(), timers: { setTimeout(fn) { timers.push(fn); return fn; }, clearTimeout() {} }, qaAdmission: { intent: () => undefined, capability: producer.sessions.qa! } }),
    });
    host.open(); receive?.({ v: 1, payload: { type: 'open-chat', chatId: 'chat' } });
    assert.ok(posted.some(m => m.type === 'qa-source-recovery-state' && m.sourceEpoch === producer.token.epoch));
    const originalHead = readFileSync(producer.paths.head, 'utf8'); writeFileSync(producer.paths.head, '{corrupt source evidence');
    receive?.({ v: 1, payload: { type: 'qa-transfer', target: { ...producer.scope, viewGeneration: generation }, recoveryId: 'corrupt-source-escape', selected: producer.a.qaTransfers!.select('chat').map(({ seq, hash }) => ({ seq, hash })) } });
    await qaWait(() => !!producer.a.qaTransfers!.receipt('corrupt-source-escape'), 'explicit wire recovery from corrupt source');
    const receipt = producer.a.qaTransfers!.receipt('corrupt-source-escape')!;
    await qaWait(() => posted.some(m => m.type === 'session-restored' && m.sessionId === receipt.destinationSessionId), 'merged-store fallback receipt-gated switch');
    assert.equal(readFileSync(producer.paths.head, 'utf8'), '{corrupt source evidence'); assert.equal(fallback.get(receipt.destinationSessionId)!.nativeSessionId, undefined); assert.equal(calls, 0);
    // External fixture repair permits exercising the separate source-discard
    // command afterwards; the application never rewrites the damaged head.
    writeFileSync(producer.paths.head, originalHead); receive?.({ v: 1, payload: { type: 'open-chat', chatId: 'chat' } });
    const action = { type: 'qa-source-recover', target: { ...producer.scope, viewGeneration: generation }, recoveryId: 'discard-malformed', sourceEpoch: producer.token.epoch, action: 'cancel-request' };
    receive?.({ v: 1, payload: { ...action, sourceEpoch: 'forged' } }); assert.ok(producer.a.qa!.read('chat'));
    receive?.({ v: 1, payload: { ...action, action: 'stop-and-recover', recoveryId: 'stop-malformed' } });
    for (const run of timers.splice(0)) run();
    await qaWait(() => producer.a.qaSourceRecovery!.observe('chat', producer.token.epoch).kind === 'settled', 'native source Stop closure');
    assert.ok(producer.a.qa!.read('chat'), 'observational source Stop cannot discard the request');
    const child = spawn(process.execPath, ['--import','tsx',fileURLToPath(new URL('./qa-recovery-forward-child.ts', import.meta.url)), JSON.stringify({ home: producer.home, workspaceRoot: producer.workspaceRoot, globalStorageRoot: producer.globalStorageRoot, path: producer.path, root: dirname(producer.paths.head), lockRoot: join(producer.home, 'locks'), action })], { stdio: ['ignore','pipe','pipe'] });
    const closed = once(child, 'close'); let output = '', errors = ''; child.stdout!.on('data', data => { output += String(data); }); child.stderr!.on('data', data => { errors += String(data); });
    try { const [code] = await closed; assert.equal(code, 0, errors); assert.equal(JSON.parse(output).kind, 'forward'); }
    finally { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await closed; }
    // Disposal drains already accepted native recovery. An idle disposed host
    // must not poll forever awaiting future commands (covered by recovery-idle).
    host.dispose();
    for (const run of timers.splice(0)) run();
    await qaWait(() => producer.a.qa!.read('chat') === undefined, 'native malformed-producer discard');
    assert.equal((await producer.sessions.qa!.inspect!(producer.scope)).records.length, 0, 'discard never invents a question or decision');
    assert.equal(producer.a.list().filter(row => row.state === 'queued').length, 1, 'newly typed queued text stays available'); assert.equal(calls, 0);
    receive?.({ v: 1, payload: action }); assert.equal(calls, 0, 'stale source command cannot relaunch the producer');
  } finally { host?.dispose(); await producer.close(); }
});
}

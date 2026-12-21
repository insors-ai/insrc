import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { waitFor } from './fixtures.js';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { createQaRecoveryControl } from '../qa-recovery-control.js';
import { captureQaNativeChild, stopQaNativeChild } from '../qa-native-child.js';
import { nodeSpawner } from '../cli-adapter.js';
import { createSessionOutput } from '../session-output.js';
import { join } from 'node:path';
import { observeProcess } from '../session-lock.js';
import { observeQaOutcome } from '../qa-queue-outcomes.js';
import type { QaRecoverAction } from '../qa-recovery-protocol.js';
import type { QaControlToken } from '../qa-queue-controls.js';
const titles = ['recovery control retries retain actual execution occupancy and current ownership', 'scoped status and Stop cannot grant resend or target an unrelated process'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const r = spawnSync('unshare', ['-Urpf', '--mount-proc', '--kill-child=SIGKILL', process.execPath, '--import', 'tsx', '--test', '--test-reporter=tap', '--test-name-pattern=' + title, fileURLToPath(import.meta.url)],
      { env, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /# fail 0/);
  });
} else {
async function fixture() {
  const f = await qaOutcomeFixture();
  assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(), null).kind, 'applied');
  await f.transition({ state: 'launch-intent', resolutionId: 'decision', attemptId: 'attempt' });
  assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(), null).kind, 'applied');
  f.raw.prepare("UPDATE qa_continuations SET continuation_turn_id='continue' WHERE key=?").run(f.key);
  f.raw.prepare('INSERT INTO session_leases(session_id,continuation_key,epoch,window_key,pid,pid_started_at,heartbeat_at) VALUES (?,?,?,?,?,?,?)')
    .run('chat', f.key, 'execution', 'A', f.claim.pid, f.claim.pidStartedAt, 1000);
  const scope = f.a.qaControls!.openExecution({ sessionId: 'chat', continuationKey: f.key, epoch: 'execution' }); assert.ok(scope);
  let view = { ...f.identity, viewGeneration: 1 };
  const control = createQaRecoveryControl({ store: f.a, capability: f.sessions.qa!, owner: f.claim, currentView: () => view });
  const action = (recoveryId: string, action: QaRecoverAction['action'] = 'stop-and-recover'): QaRecoverAction =>
    ({ type: 'qa-recover', target: view, expectedRevision: f.record.revision, resolutionId: 'decision', expectedAttemptId: 'attempt', recoveryId, action });
  return { ...f, scope, control, action, setView(generation: number) { view = { ...view, viewGeneration: generation }; } };
}
async function nativeChild(turn = 'continue', delay = 150) {
  const child = spawn(process.execPath, ['-e', `process.on('SIGTERM',()=>setTimeout(()=>process.exit(0),${delay}));process.stdout.write('ready');setInterval(()=>{},1000)`], { detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const closed = once(child, 'close'); await once(child.stdout!, 'data'); assert.ok(child.pid);
  const native = captureQaNativeChild(child, true, { sessionId: 'chat', turnId: turn, generation: 1, offset: 0 }); assert.ok(native);
  const observation = observeProcess(child.pid); assert.equal(observation.kind, 'present');
  return { child, native, closed, async dispose() { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await closed; } };
}
test(titles[0]!, async () => {
  const f = await fixture(), ticket = f.scope.reserveLaunch(); assert.ok(ticket); assert.equal(f.scope.shouldSpawn(ticket), true);
  const child = await nativeChild();
  try {
    assert.equal(f.scope.attach(ticket, child.native), true);
    const canonicalBefore = readFileSync(f.paths.head, 'utf8');
    const composer = { text: 'retain my unsent draft', attachments: ['attachment'] }, before = structuredClone(composer);
    const command = f.action('stop-once'), actual = f.control.request(command);
    await waitFor(() => f.b.qaControls!.read('chat')?.phase === 'stopping', 5000);
    const observed = await Promise.race([actual, new Promise<'notification-deadline'>(r => setTimeout(() => r('notification-deadline'), 5))]);
    assert.equal(observed, 'notification-deadline');
    assert.equal(f.control.request(command), actual, 'observer timeout does not replace the actual operation promise');
    assert.equal(f.b.snapshot(1000).internalLeases?.length, 1);
    assert.equal(f.b.qaControls!.read('chat')?.phase, 'stopping');
    const otherOwner = { ...f.claim, windowKey: 'B' }; f.b.presence(otherOwner);
    const forwarded = createQaRecoveryControl({ store: f.b, capability: f.sessions.qa!, owner: otherOwner, currentView: () => command.target });
    assert.equal((await forwarded.request(command)).status, 'forward');
    assert.equal((await f.control.request({ ...command, action: 'check-status' })).status, 'refresh', 'conflicting same recoveryId has no second effect');
    const controlEpoch = f.b.qaControls!.read('chat')!.token.epoch;
    assert.equal((await f.control.request(f.action('observe-active', 'check-status'))).resendAuthorized, false);
    assert.equal(f.b.qaControls!.read('chat')!.token.epoch, controlEpoch, 'status cannot replace actual Stop work');
    const stopped = await actual; assert.equal(stopped.status, 'settled'); assert.equal(stopped.processState, 'departed'); assert.equal(stopped.resendAuthorized, false);
    assert.equal(readFileSync(f.paths.head, 'utf8'), canonicalBefore, 'Stop cannot mutate canonical questions or accepted decisions');
    assert.equal(stopped.escape, 'independent-chat'); assert.equal(stopped.composer, 'preserve'); assert.deepEqual(composer, before);
    assert.equal(f.b.snapshot(1000).internalLeases?.length, 1, 'Stop does not refund the original execution slot');
    assert.ok(f.b.qaControls!.read('chat')?.processProof);
    f.setView(2);
    assert.equal((await f.control.request(command)).status, 'refresh', 'a completed recoveryId cannot bypass the current view check');
    assert.equal((await f.control.request(f.action('stop-once'))).status, 'refresh', 'a valid new view refreshes the durable completion instead of receiving cached presentation state');
    assert.equal(f.scope.reserveLaunch(), undefined); assert.equal(f.scope.shouldSpawn(ticket), false);
    assert.equal(f.a.qaControls!.phase({ sessionId: 'chat', recoveryId: 'stop-once', epoch: 'old' }, 'settled'), false);
    const stale = { ...f.action('stale-view', 'check-status'), target: { ...command.target, viewGeneration: 99 } };
    assert.equal((await f.control.request(stale)).status, 'refresh');
    assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM qa_controls').get()?.['n'], 1);
    assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(), 'attempt').kind, 'applied');
    assert.equal(f.a.snapshot(1000).internalLeases?.length, 1);
  } finally { await child.dispose(); f.close(); }
  const handed = await fixture(), handTicket = handed.scope.reserveLaunch(); assert.ok(handTicket);
  const handChild = await nativeChild('continue', 500);
  try {
    assert.equal(handed.scope.attach(handTicket, handChild.native), true);
    const command = handed.action('handoff-during-stop'), actual = handed.control.request(command);
    await waitFor(() => handed.b.qaControls!.read('chat')?.phase === 'stopping', 5000);
    const owner = { ...handed.claim, windowKey: 'B' }; handed.b.presence(owner);
    const original = handed.a.qaControls!.read('chat')!.token;
    assert.equal(handed.a.qaControls!.handoff(original, owner).kind, 'observe');
    assert.equal((await handed.control.request(command)).status, 'refresh', 'cached work cannot bypass a changed control epoch');
    assert.equal(handed.b.qaControls!.read('chat')?.phase, 'unknown');
    await actual;
    assert.equal(handed.b.snapshot(1000).internalLeases?.length, 1);
    assert.equal(handed.b.qaControls!.read('chat')?.phase, 'unknown', 'late old-owner completion cannot settle the new generation');
  } finally { await handChild.dispose(); handed.close(); }
  const g = await fixture();
  try {
    const command = g.action('owner-death');
    const child = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('./qa-control-owner-child.ts', import.meta.url)), JSON.stringify({ home: g.home, workspaceRoot: g.workspaceRoot,
      globalStorageRoot: g.globalStorageRoot, localRoot: g.localRoot, action: command })], { stdio: ['pipe', 'pipe', 'pipe'] });
    const closed = once(child, 'close'); let error = ''; child.stderr!.on('data', b => { error += String(b); });
    try {
      const [data] = await Promise.race([once(child.stdout!, 'data'), closed.then(() => { throw Error('independent owner failed: ' + error); })]); const receipt = JSON.parse(String(data)) as { token: QaControlToken; owner: typeof g.claim };
      const handed = g.a.qaControls!.handoff(receipt.token, receipt.owner); assert.equal(handed.kind, 'observe'); assert.equal(handed.current?.phase, 'unknown');
      const handedToken = handed.current!.token;
      assert.equal(g.a.qaControls!.phase(receipt.token, 'settled'), false, 'live handoff fences prior callbacks');
      const oldScope = String(g.raw.prepare("SELECT process_scope_json FROM session_leases WHERE session_id='chat'").get()?.['process_scope_json']);
      assert.equal(g.a.qaControls!.reclaim(handedToken, g.claim).kind, 'refresh', 'live owner is not expired by a deadline');
      child.kill('SIGKILL'); await closed; assert.ok(error === '' || error.includes('ExperimentalWarning'));
      const reclaimed = g.a.qaControls!.reclaim(handedToken, g.claim); assert.equal(reclaimed.kind, 'observe');
      assert.equal(reclaimed.current?.phase, 'unknown'); assert.notEqual(reclaimed.current?.token.epoch, handedToken.epoch);
      assert.equal(g.a.qaControls!.phase(receipt.token, 'settled'), false);
      assert.equal(String(g.raw.prepare("SELECT process_scope_json FROM session_leases WHERE session_id='chat'").get()?.['process_scope_json']), oldScope);
      assert.equal(g.b.snapshot(1000).internalLeases?.length, 1);
      assert.equal((await g.control.request(command)).status, 'refresh', 'reclaim observes uncertain old work rather than repeating it');
      assert.equal(g.scope.reserveLaunch(), undefined, 'handoff fences old execution generation');
      assert.ok(readFileSync(g.paths.head, 'utf8').includes('decision'));
    } finally { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await closed; }
  } finally { g.close(); }
});
test(titles[1]!, async () => {
  const f = await fixture(), ticket = f.scope.reserveLaunch(); assert.ok(ticket);
  const owned = await nativeChild(), unrelated = await nativeChild('unrelated', 0);
  try {
    assert.equal(f.scope.attach(ticket, unrelated.native), false, 'another turn cannot be attached as a scoped process');
    assert.equal(f.scope.attach(ticket, owned.native), true);
    assert.equal((await f.control.request({ ...f.action('wrong-hash'), target: { ...f.identity, requestHash: 'f'.repeat(64), viewGeneration: 1 } })).status, 'refresh');
    assert.equal(observeProcess(unrelated.child.pid).kind, 'present');
    const kill = process.kill;
    try {
      process.kill = ((pid: number, signal?: string | number) => { if (pid === owned.child.pid && signal === 0) throw Object.assign(Error('denied'), { code: 'EPERM' }); return kill(pid, signal); }) as typeof process.kill;
      assert.equal(await stopQaNativeChild(owned.native, () => true, 10), 'unknown', 'EPERM grants no signal or exit proof');
    } finally { process.kill = kill; }
    assert.equal(observeProcess(owned.child.pid).kind, 'present'); assert.equal(observeProcess(unrelated.child.pid).kind, 'present');
    const forged = { kind: 'qa-native-child' as const };
    assert.equal(await stopQaNativeChild(forged, () => true, 10), 'unknown');
    const stopped = await f.control.request(f.action('scoped-stop')); assert.equal(stopped.resendAuthorized, false); assert.equal(stopped.processState, 'departed');
    assert.equal(observeProcess(unrelated.child.pid).kind, 'present', 'scoped Stop never targets another process');
    const restore = createQaRecoveryControl({ store: f.b, capability: f.sessions.qa!, owner: { ...f.claim, windowKey: 'B' }, currentView: () => f.action('x').target }); f.b.presence({ ...f.claim, windowKey: 'B' });
    const unknown = await restore.request(f.action('restored-status', 'check-status'));
    assert.equal(unknown.status, 'settled');
    assert.equal(unknown.processState, 'departed', 'restore can read a previously saved positive scope proof without acquiring signal authority'); assert.equal(unknown.escape, 'independent-chat'); assert.equal(unknown.resendAuthorized, false);
    assert.equal(f.b.snapshot(1000).internalLeases?.length, 1, 'reading durable departure proof still does not refund execution occupancy');
    // A verified no-child fact needs a scope sealed before any launch permission.
    f.raw.prepare("DELETE FROM qa_controls").run(); f.raw.prepare("UPDATE qa_gates SET control_epoch=NULL WHERE session_id='chat'").run();
    assert.equal(f.a.qaControls!.phase({ sessionId: 'chat', recoveryId: 'forged', epoch: 'forged' }, 'settled', {}, { kind: 'qa-process-proof' }), false);
  } finally { await owned.dispose(); await unrelated.dispose(); f.close(); }
  const uncertain = await fixture();
  try {
    const owner = { ...uncertain.claim, windowKey: 'B' }; uncertain.b.presence(owner);
    const restored = createQaRecoveryControl({ store: uncertain.b, capability: uncertain.sessions.qa!, owner, currentView: () => uncertain.action('x').target });
    const ticket = uncertain.scope.reserveLaunch(); assert.ok(ticket);
    const epoch = uncertain.raw.prepare("SELECT control_epoch FROM qa_gates WHERE session_id='chat'").get()?.['control_epoch'];
    const status = await restored.request(uncertain.action('no-receipt', 'check-status'));
    assert.equal(status.status, 'unknown'); assert.equal(status.processState, 'unknown', 'an open empty restored scope is not no-child proof');
    assert.equal(uncertain.scope.shouldSpawn(ticket), true, 'a read-only status query must not fence a valid launch reservation');
    assert.equal(uncertain.raw.prepare("SELECT control_epoch FROM qa_gates WHERE session_id='chat'").get()?.['control_epoch'], epoch);
    assert.equal(uncertain.a.qaControls!.read('chat'), undefined);
    assert.equal(uncertain.b.snapshot(1000).internalLeases?.length, 1);
  } finally { uncertain.close(); }
  const empty = await fixture();
  try {
    empty.scope.seal(); assert.equal(empty.scope.status().state, 'no-child');
    const noChild = await empty.control.request(empty.action('no-child', 'check-status'));
    assert.equal(noChild.status, 'settled'); assert.equal(noChild.processState, 'no-child'); assert.equal(noChild.resendAuthorized, false);
    assert.equal(empty.scope.reserveLaunch(), undefined); assert.equal(empty.b.snapshot(1000).internalLeases?.length, 1);
    const action = empty.action('proof-boundary');
    const admitted = empty.a.qaControls!.claim(action, { target: action.target, record: empty.record }, await empty.observe(), empty.claim); assert.equal(admitted.kind, 'owned');
    if (admitted.kind !== 'owned') throw Error('native fixture control not admitted');
    assert.equal(empty.a.qaControls!.phase(admitted.token, 'settled', {}, { kind: 'qa-process-proof' }), false, 'a structurally valid forged process proof cannot settle a real owned control');
    assert.equal((await empty.control.request(action)).processState, 'no-child');
    assert.equal(empty.b.snapshot(1000).internalLeases?.length, 1);
  } finally { empty.close(); }
  const production = await fixture(), productionTicket = production.scope.reserveLaunch(); assert.ok(productionTicket);
  const output = createSessionOutput({ root: join(production.dir, 'output'), pollMs: 5 });
  const segment = await output.beginTurn('chat', 'continue');
  const proc = nodeSpawner(process.execPath, ['-e', "process.on('SIGTERM',()=>process.exit(0));process.stdout.write('ready\\n');setInterval(()=>{},1000)"], {
    cwd: production.workspaceRoot, closeInput: true, output: { ...segment, tail: (cursor, finished) => output.tail(cursor, { finished }), errTail: () => output.errTail('chat') },
  });
  try {
    assert.equal(await proc.spawnError, undefined); assert.ok(proc.qaChild, 'production spawner captures actual native authority');
    await waitFor(() => readFileSync(segment.outPath, 'utf8').includes('ready'), 5000);
    assert.equal(production.scope.attach(productionTicket, proc.qaChild), true);
    const stopped = await production.control.request(production.action('production-spawner-stop'));
    assert.equal(stopped.status, 'settled'); assert.equal(stopped.processState, 'departed'); assert.equal(stopped.resendAuthorized, false);
    await proc.exit;
  } finally { if (proc.qaChild) await stopQaNativeChild(proc.qaChild, () => true); await proc.exit; production.close(); }
});
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { captureQaNativeChild, qaNativeChildReceipt } from '../qa-native-child.js';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { qaMetadataJson } from '../qa-origin-binding.js';
const titles = ['internal outcome reservations require canonical launch authority and cannot be replayed', 'internal outcome claims enforce native ownership capacity and opaque physical observations', 'completed canonical heads repair only matching saved native closure without a new launch'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const run = spawnSync('unshare', ['-Urpf', '--mount-proc', '--kill-child=SIGKILL', process.execPath, '--import', 'tsx', '--test', '--test-reporter=tap', '--test-name-pattern=' + title, fileURLToPath(import.meta.url)], { env, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(run.status, 0, run.stdout + run.stderr); assert.match(run.stdout, /# fail 0/);
  });
} else {
test(titles[0]!, async () => {
  const f = await qaOutcomeFixture();
  try {
    const observed = await f.observe(); assert.equal(f.a.qaOutcomes!.reconcile(observed, null).kind, 'applied');
    const before = readFileSync(f.paths.head, 'utf8'), messages = f.raw.prepare('SELECT COUNT(*) n FROM messages').get()?.['n'];
    const dispatch = f.a.qaDispatch!, reserved = dispatch.claim(observed, f.claim); assert.ok(reserved);
    const { token } = reserved;
    assert.equal(reserved.item.kind, 'qa-continuation'); assert.equal(reserved.item.providerSessionId, 'actual-native'); assert.equal(qaMetadataJson(reserved.item.response), qaMetadataJson(f.record.terminal!.response));
    assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM messages').get()?.['n'], messages, 'no ordinary message carries the accepted response');
    assert.equal(readFileSync(f.paths.head, 'utf8'), before, 'claim does not pretend canonical launch-intent was written');
    assert.equal(dispatch.canSpawn(token), false);
    assert.equal(dispatch.claim(observed, f.claim), undefined);
    const ownerB = { ...f.claim, windowKey: 'B' }; f.b.presence(ownerB);
    assert.equal(f.b.qaDispatch!.claim(observed, ownerB), undefined, 'independent native owner cannot repeat the broker reservation');
    assert.equal(f.a.snapshot(1000).leases.length, 0); assert.equal(f.a.snapshot(1000).internalLeases?.length, 1);
    const scope = f.a.qaControls!.openExecution({ sessionId: token.sessionId, continuationKey: token.key, epoch: token.epoch }); assert.ok(scope);
    await f.transition({ state: 'launch-intent', resolutionId: 'decision', attemptId: token.attemptId });
    const launched = await f.observe(); assert.equal(f.a.qaOutcomes!.reconcile(launched, token.attemptId).kind, 'applied');
    assert.equal(dispatch.launch(token, launched), true); assert.equal(dispatch.canSpawn(token), true);
    assert.equal(f.b.qaDispatch!.claim(launched, ownerB), undefined, 'a missing process receipt never makes an issued reservation replayable');
    scope.seal(); const proof = scope.status().proof; assert.ok(proof); assert.equal(dispatch.closure(token, proof), true);
    await f.transition({ state: 'blocked', resolutionId: 'decision', reason: 'delivery-unknown', message: 'Stopped before a provider launch' });
    const blocked = await f.observe(); assert.equal(f.a.qaOutcomes!.reconcile(blocked, token.attemptId).kind, 'applied');
    assert.equal(dispatch.canSpawn(token), false); assert.equal(dispatch.retire(token, blocked), true);
    assert.equal(f.a.snapshot(1000).internalLeases?.length, 0); assert.equal(f.a.qa!.read('chat')?.stage, 'needs-attention');
    assert.equal(f.b.qaDispatch!.claim(blocked, ownerB), undefined);
  } finally { f.close(); }
});
test('completed canonical heads repair only matching saved native closure without a new launch', async () => {
  const f = await qaOutcomeFixture();
  let child: ReturnType<typeof spawn> | undefined, closed: Promise<unknown> | undefined;
  try {
    const initial = await f.observe(); f.a.qaOutcomes!.reconcile(initial, null);
    const reservation = f.a.qaDispatch!.claim(initial, f.claim); assert.ok(reservation); const { token } = reservation;
    const scope = f.a.qaControls!.openExecution({ sessionId: token.sessionId, continuationKey: token.key, epoch: token.epoch }); assert.ok(scope);
    await f.transition({ state: 'launch-intent', resolutionId: 'decision', attemptId: token.attemptId });
    const intent = await f.observe(); f.a.qaOutcomes!.reconcile(intent, token.attemptId); assert.equal(f.a.qaDispatch!.launch(token, intent), true);
    const ticket = scope.reserveLaunch(token.turnId); assert.ok(ticket); assert.equal(scope.shouldSpawn(ticket), true);
    child = spawn(process.execPath, ['-e', "process.stdout.write('ready');process.stdin.once('data',()=>process.exit(0))"], { detached: true, stdio: ['pipe','pipe','pipe'] });
    closed = once(child, 'close'); await once(child.stdout!, 'data');
    const cap = captureQaNativeChild(child, true, { sessionId: 'chat', turnId: token.turnId, generation: 1, offset: 0 }); assert.ok(cap);
    assert.equal(scope.attach(ticket, cap), true); assert.equal(f.a.qaDispatch!.attach(token, cap), true);
    const receipt = qaNativeChildReceipt(cap)!;
    await f.transition({ state: 'running', resolutionId: 'decision', attemptId: token.attemptId, continuationTurnId: token.turnId, pid: receipt.pid, startedAt: receipt.startedAt });
    f.a.qaOutcomes!.reconcile(await f.observe(), token.attemptId);
    child.stdin!.end('exit'); await closed; scope.seal(); const proof = scope.status().proof; assert.ok(proof);
    await f.transition({ state: 'completed', resolutionId: 'decision', continuationTurnId: token.turnId });
    const complete = await f.observe(); f.a.qaOutcomes!.reconcile(complete, token.attemptId);
    assert.equal(f.b.qaDispatch!.repairCompleted(complete, f.claim), false, 'absence of a saved proof never authorizes cleanup');
    assert.equal(f.a.qaDispatch!.closure(token, proof), true);
    const nativeOwnerB = { ...f.claim, windowKey: 'B' }; f.b.presence(nativeOwnerB);
    assert.equal(f.b.qaDispatch!.repairCompleted({ kind: 'qa-head-observation' }, nativeOwnerB), false);
    assert.equal(f.b.qaDispatch!.repairCompleted(complete, nativeOwnerB), true, 'saved positive group closure authorizes metadata-only repair from another observer');
    f.b.qaOutcomes!.reconcile(complete, token.attemptId); assert.equal(f.b.qa!.read('chat'), undefined); assert.equal(f.b.snapshot(1000).internalLeases?.length, 0);
    assert.equal(f.b.qaDispatch!.claim(complete, nativeOwnerB), undefined);
  } finally { if (child?.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await closed; f.close(); }
});
test(titles[1]!, async () => {
  const f = await qaOutcomeFixture();
  try {
    const observed = await f.observe(); assert.equal(f.a.qaOutcomes!.reconcile(observed, null).kind, 'applied');
    assert.equal(f.a.qaDispatch!.claim({ kind: 'qa-head-observation' }, f.claim), undefined);
    assert.equal(f.a.qaDispatch!.claim(observed, { ...f.claim, pidStartedAt: f.claim.pidStartedAt + 1 }), undefined);
    for (let i = 0; i < 6; i++) f.raw.prepare('INSERT INTO session_leases(session_id,continuation_key,epoch,window_key,pid,pid_started_at,heartbeat_at) VALUES (?,?,?,?,?,?,?)').run('occupied-' + i, 'key-' + i, 'epoch-' + i, 'A', f.claim.pid, f.claim.pidStartedAt, 1000);
    assert.equal(f.a.qaDispatch!.claim(observed, f.claim), undefined);
    assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM qa_attempts').get()?.['n'], 0, 'capacity refusal grants no attempt or native launch');
  } finally { f.close(); }
});
}

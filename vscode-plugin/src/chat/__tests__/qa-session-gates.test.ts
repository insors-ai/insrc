import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { createChatQueueStore, REPO_TURN_CAPACITY, sessionQueueWait } from '../chat-queue-store.js';
import type { LeaseToken, NewMessage, SessionQueueStore, SqliteDatabase } from '../chat-queue-store.js';
import { registerQaStorageFunction } from '../qa-storage-inventory.js';
import { observeProcess } from '../session-lock.js';
import { projectSessionOutbox } from '../chat-outbox.js';
import { createSessionQueueWorker } from '../chat-queue-worker.js';
import { waitFor } from './fixtures.js';

const titles = ['transactional Q&A gates preserve same-session FIFO and cross-session capacity', 'stale eligibility snapshots cannot bypass a new Q&A gate'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const result = spawnSync('unshare', ['-Urpf', '--mount-proc', '--kill-child=SIGKILL', process.execPath, '--import', 'tsx', '--test', '--test-reporter=tap',
      '--test-name-pattern=' + title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), fileURLToPath(import.meta.url)], { env, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(result.status, 0, result.stdout + result.stderr); assert.match(result.stdout, /# fail 0/);
  });
} else {
const binding = 'a'.repeat(64), otherBinding = 'b'.repeat(64);
const message = (sessionId: string, turnId: string, windowKey = 'A', origin: NewMessage['origin'] = 'typed'): NewMessage =>
  ({ sessionId, turnId, windowKey, origin, key: sessionId + '::' + turnId, text: turnId, attachments: [] });
function fixture() {
  const f = qaQueueFixture(), a = f.upgrade(), b = createChatQueueStore({ ...f.deps, qa: {} });
  const observation = observeProcess(process.pid); assert.equal(observation.kind, 'present');
  if (observation.kind !== 'present') throw Error('native owner unavailable');
  const A = { windowKey: 'A', pid: process.pid, pidStartedAt: observation.startedAt }, B = { ...A, windowKey: 'B' };
  a.presence(A); b.presence(B);
  const raw = new DatabaseSync(f.path); raw.function('insrc_queue_v3_writer', () => 1); raw.function('insrc_queue_v4_writer', () => 1);
  registerQaStorageFunction(raw as unknown as SqliteDatabase, f.path, f.storageRegistration);
  const identity = (token: LeaseToken) => ({ repoKey: basename(f.path, '.sqlite'), sessionId: token.sessionId, originTurnId: a.list().find(m => m.seq === token.seq)!.turnId,
    requestId: 'question', requestHash: 'c'.repeat(64) });
  return { ...f, a, b, A, B, raw, identity, close() { raw.close(); a.close(); b.close(); f.close(); } };
}
function put(store: SessionQueueStore, m: NewMessage) { const r = store.enqueue(m); assert.ok(r.ok); return r.message; }
async function exitedChild() {
  const child = spawn(process.execPath, ['-e', "process.stdout.write('ready');process.stdin.once('data',()=>process.exit(0))"], { stdio: ['pipe', 'pipe', 'pipe'] });
  const closed = once(child, 'close'); await once(child.stdout!, 'data'); assert.ok(child.pid);
  const observed = observeProcess(child.pid); assert.equal(observed.kind, 'present');
  if (observed.kind !== 'present') throw Error('native child unavailable');
  return { child, closed, receipt: { pid: child.pid, startedAt: observed.startedAt }, async exit() { child.stdin!.end('exit'); await closed; } };
}
test(titles[0]!, async () => {
  const f = fixture(), proc = await exitedChild();
  try {
    const first = put(f.a, message('chat', 'producer')), next = put(f.a, message('chat', 'review', 'B', 'review-pane'));
    const token = f.a.acknowledge(first.seq, f.A, binding); assert.ok(token);
    assert.equal(f.a.qa!.read('chat')?.stage, 'producer');
    assert.equal(f.a.qa!.reserveProducer(token, binding), true, 'same reservation is idempotent');
    assert.equal(f.a.qa!.reserveProducer(token, otherBinding), false);
    assert.equal(f.b.acknowledge(next.seq, f.B), undefined);
    assert.equal(f.a.finish(token, { kind: 'done' }).kind, 'gated');
    assert.equal(f.a.lease('chat')?.epoch, token.epoch, 'ordinary finish cannot release an unresolved producer');
    assert.equal(f.a.attachCli(token, proc.receipt), true);
    const proof = { originTurnId: first.turnId, nativeSessionId: 'native', terminalObserved: true, processExitVerified: true };
    const terminal = { kind: 'done' as const, turnId: first.turnId, sessionId: 'native', ok: true };
    assert.equal(f.a.qa!.settleProducer(token, binding, { kind: 'pending', identity: f.identity(token), proof, terminal }), false, 'a live process is not an exit proof');
    await proc.exit();
    for (const bad of [{ ...terminal, ok: false }, { ...terminal, replayUnsafe: true as const }, { ...terminal, turnId: 'old-turn' }, { ...terminal, sessionId: 'other-native' }])
      assert.equal(f.a.qa!.settleProducer(token, binding, { kind: 'no-request', proof, terminal: bad }), false, 'terminal success must correlate with this producer/native binding');
    assert.equal(f.a.qa!.settleProducer({ ...token, epoch: 'stale' }, binding, { kind: 'no-request', proof, terminal }), false);
    assert.equal(f.a.qa!.settleProducer(token, otherBinding, { kind: 'no-request', proof, terminal }), false);
    assert.equal(f.a.qa!.settleProducer(token, binding, { kind: 'pending', identity: { ...f.identity(token), requestHash: 'invalid' }, proof, terminal }), false);
    const identity = f.identity(token);
    assert.equal(f.a.qa!.settleProducer(token, binding, { kind: 'pending', identity, proof, terminal }), true);
    assert.equal(f.a.qa!.settleProducer(token, binding, { kind: 'pending', identity: { requestHash: identity.requestHash, requestId: identity.requestId, originTurnId: identity.originTurnId, sessionId: identity.sessionId, repoKey: identity.repoKey }, proof, terminal }), true, 'identity property order is not a new handoff');
    assert.equal(f.a.qa!.settleProducer(token, binding, { kind: 'no-request', proof, terminal }), false, 'no-request cannot erase pending transfer');
    assert.equal(f.a.attachCli(token, { pid: f.A.pid, startedAt: f.A.pidStartedAt }), false, 'late spawn callbacks cannot replace a handed-off receipt');
    f.raw.prepare("UPDATE session_leases SET cli_pid=?,cli_started_at=? WHERE session_id='chat'").run(f.A.pid, f.A.pidStartedAt);
    assert.equal(f.a.finish(token, { kind: 'done' }).kind, 'gated', 'pending handoff does not waive a current live process');
    f.raw.prepare("UPDATE session_leases SET cli_pid=?,cli_started_at=? WHERE session_id='chat'").run(proc.receipt.pid, proc.receipt.startedAt);
    assert.equal(f.a.finish(token, { kind: 'done' }).kind, 'applied');
    assert.equal(f.a.lease('chat'), undefined); assert.equal(f.a.qa!.read('chat')?.stage, 'pending');
    const otherTokens: LeaseToken[] = [];
    for (let i = 0; i < REPO_TURN_CAPACITY; i++) {
      const row = put(f.b, message('other-' + i, 'run', 'B')); const lease = f.b.acknowledge(row.seq, f.B); assert.ok(lease); otherTokens.push(lease);
    }
    const extra = put(f.b, message('overflow', 'run', 'B'));
    assert.equal(f.b.acknowledge(extra.seq, f.B), undefined, 'capacity remains six');
    for (const lease of otherTokens) f.b.finish(lease, { kind: 'done' });
    assert.ok(f.b.acknowledge(extra.seq, f.B), 'pending chat does not consume an execution slot');
    for (const stage of ['pending', 'delivery', 'needs-attention', 'recovering'] as const) {
      f.raw.prepare('UPDATE qa_gates SET stage=? WHERE session_id=?').run(stage, 'chat');
      f.raw.prepare("UPDATE messages SET state='retrying',next_attempt_at=1000 WHERE seq=?").run(next.seq);
      assert.equal(f.b.retryNow(next.seq), true);
      assert.equal(f.b.acknowledge(next.seq, f.B), undefined, stage);
      const view = projectSessionOutbox(f.b.snapshot(1000), 'chat', { titleOf: () => 'chat' });
      assert.equal(view.rows[0]?.waitReason, stage === 'needs-attention' ? 'qa-blocked' : 'qa-' + stage);
    }
    assert.equal(f.a.qa!.settleProducer(token, binding, { kind: 'no-request', proof, terminal }), false, 'late original callback cannot clear a newer gate stage');
    const failed = put(f.a, message('chat', 'failed', 'B'));
    f.raw.prepare("UPDATE messages SET state='failed' WHERE seq=?").run(failed.seq);
    const resent = f.b.resendFrom(failed.seq, 'resent', 'B'); assert.ok(resent.ok);
    assert.equal(f.b.acknowledge(resent.message.seq, f.B), undefined, 'resend still uses the current same-session barrier');
  } finally { if (proc.child.exitCode === null) { proc.child.kill('SIGKILL'); await proc.closed; } f.close(); }
});

test(titles[1]!, async () => {
  const f = fixture(), proc = await exitedChild();
  try {
    const first = put(f.a, message('chat', 'producer')), next = put(f.a, message('chat', 'next', 'B'));
    const token = f.a.acknowledge(first.seq, f.A); assert.ok(token);
    const stale = f.b.snapshot(1000); assert.deepEqual(stale.qaGates, []);
    assert.equal(f.a.qa!.reserveProducer(token, binding), true);
    f.a.attachCli(token, proc.receipt); await proc.exit();
    const proof = { originTurnId: first.turnId, nativeSessionId: 'native', terminalObserved: true, processExitVerified: true };
    const terminal = { kind: 'done' as const, turnId: first.turnId, sessionId: 'native', ok: true };
    assert.equal(f.a.qa!.settleProducer(token, binding, { kind: 'pending', identity: f.identity(token), proof, terminal }), true);
    assert.equal(f.a.finish(token, { kind: 'done' }).kind, 'applied');
    const staleProjection = { ...stale, rows: [next], leases: [] };
    assert.equal(sessionQueueWait(next, staleProjection), undefined, 'old projection can now incorrectly appear eligible');
    assert.equal(f.b.acknowledge(next.seq, f.B), undefined, 'actual claim uses the current gate');
    assert.equal(f.b.snapshot(1000).leases.length, 0);
    // A malformed gate stays closed for its own session without hiding another chat.
    f.raw.prepare("UPDATE qa_gates SET identity_json='{}' WHERE session_id='chat'").run();
    assert.equal(f.b.acknowledge(next.seq, f.B), undefined);
    assert.equal(projectSessionOutbox(f.b.snapshot(1000), 'chat', { titleOf: () => 'chat' }).rows[0]?.waitReason, 'qa-blocked');
    const other = put(f.b, message('unaffected', 'run', 'B')); assert.ok(f.b.acknowledge(other.seq, f.B));
  } finally { if (proc.child.exitCode === null) { proc.child.kill('SIGKILL'); await proc.closed; } f.close(); }
  const workerFixture = fixture(); let launches = 0;
  const worker = createSessionQueueWorker({ store: workerFixture.a, claim: workerFixture.A, now: () => 1000, qaProducer: () => binding,
    runner: { async run(m, onSpawn) {
      const gate = workerFixture.b.qa!.read(m.sessionId); assert.equal(gate?.stage, 'producer');
      const lease = workerFixture.a.lease(m.sessionId)!; assert.equal(gate?.producerEpoch, lease.epoch); launches++;
      const child = await exitedChild(); onSpawn({ ...child.receipt, exited: child.closed.then(() => {}) });
      await child.exit();
      assert.equal(workerFixture.a.qa!.settleProducer(lease, binding, { kind: 'no-request', proof: {
        originTurnId: m.turnId, nativeSessionId: 'worker-native', terminalObserved: true, processExitVerified: true,
      }, terminal: { kind: 'done', turnId: m.turnId, sessionId: 'worker-native', ok: true } }), true);
      return { kind: 'done' };
    } } });
  try {
    put(workerFixture.a, message('worker', 'first')); put(workerFixture.a, message('worker', 'second'));
    await waitFor(() => launches === 2 && workerFixture.a.list().length === 0, 5000);
    assert.equal(workerFixture.a.qa!.read('worker'), undefined);
    assert.equal(workerFixture.a.leases().length, 0);
  } finally { worker.dispose(); workerFixture.close(); }
});
}

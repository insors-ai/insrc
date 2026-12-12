import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { basename, join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import type { QaMutationResult, QaRecord, QaRecoveryAuthorization, QaRecoveryCommit } from '../../../../src/shared/chat-qa.js';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { qaPending } from './qa-session-fixture.js';
import { createChatQueueStore, QUEUE_RECORD_BOUND, sessionQueueWait } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { createFileChatSessionStore, nodeSessionFilesFs, sessionPaths } from '../session-file-store.js';
import { createQaV2FileBinding } from '../qa-session-store.js';
import { observeProcess } from '../session-lock.js';
import { registerQaStorageFunction } from '../qa-storage-inventory.js';
import { qaMetadataHash } from '../qa-origin-binding.js';
import type { QaProducerIntent } from '../qa-origin-binding.js';
import { observeQaOutcome, qaOutcomeKey } from '../qa-queue-outcomes.js';

import { qaOutcomeFixture as fixture, runningChild } from './qa-outcome-fixture.js';

const titles = ['one logical Q&A outcome reconciles unique current attempts without ordinary message replay', 'completed skipped and uncertain heads reconcile queue receipts conservatively'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const r = spawnSync('unshare', ['-Urpf', '--mount-proc', '--kill-child=SIGKILL', process.execPath, '--import', 'tsx', '--test', '--test-reporter=tap', '--test-name-pattern=' + title, fileURLToPath(import.meta.url)],
      { env, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /# fail 0/);
  });
} else {
test(titles[0]!, async () => {
  const f = await fixture();
  try {
    const head = await f.observe();
    assert.equal(f.a.qaOutcomes!.reconcile(head, null).kind, 'applied');
    assert.equal(f.b.qaOutcomes!.reconcile(head, null).kind, 'applied');
    assert.equal(f.a.qaOutcomes!.read(f.key)?.binding.intent.runConfig.model, 'original');
    assert.equal(f.a.qaOutcomes!.read(f.key)?.binding.nativeSessionId, 'actual-native');
    assert.equal(qaOutcomeKey({ requestHash: f.identity.requestHash, requestId: f.identity.requestId, originTurnId: f.identity.originTurnId, sessionId: f.identity.sessionId, repoKey: f.identity.repoKey }, 'decision'), f.key);
    assert.notEqual(qaOutcomeKey({ ...f.identity, requestHash: 'f'.repeat(64) }, 'decision'), f.key);
    await f.transition({ state: 'launch-intent', resolutionId: 'decision', attemptId: 'first' });
    const launch = await f.observe(); assert.equal(f.b.qaOutcomes!.reconcile(launch, null).kind, 'applied');
    assert.equal(f.a.qaOutcomes!.reconcile(launch, null).kind, 'stale');
    assert.equal(f.a.qaOutcomes!.reconcile(launch, 'first').kind, 'applied');
    assert.equal(f.a.qaOutcomes!.reconcile(head, 'first').kind, 'stale');
    await f.transition({ state: 'blocked', resolutionId: 'decision', reason: 'failed', message: 'failed' });
    assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(), 'first').kind, 'applied');
    await f.recover('retry-delivery', 'retry', 'first');
    const retry = await f.observe(); assert.equal(f.b.qaOutcomes!.reconcile(retry, 'first').kind, 'applied');
    assert.equal(f.a.qaOutcomes!.reconcile(retry, 'first').kind, 'stale');
    assert.equal(f.a.qaOutcomes!.reconcile(retry, 'attempt-retry').kind, 'applied');
    const canonical = readFileSync(f.paths.head, 'utf8'), changedLedger = JSON.parse(canonical);
    changedLedger.qaState.recoveryEvents[0].bindingHash = 'f'.repeat(64);
    writeFileSync(f.paths.head, JSON.stringify(changedLedger));
    assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(), 'attempt-retry').kind, 'conflict', 'same revision with changed recovery authority is conflicting evidence');
    writeFileSync(f.paths.head, canonical);
    assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(), 'attempt-retry').kind, 'applied');
    const outcome = f.a.qaOutcomes!.read(f.key)!;
    assert.deepEqual(outcome.attempts.map(a => a.attemptId), ['first', 'attempt-retry']);
    assert.equal(outcome.attempts[1]?.recoveryId, 'retry');
    assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM qa_continuations').get()?.['n'], 1);
    for (let i = 0; i < QUEUE_RECORD_BOUND; i++) assert.ok(f.a.enqueue({ key: 'full-' + i, sessionId: 'full', turnId: 'turn-' + i, windowKey: 'A', origin: 'typed', text: 'queued', attachments: [] }).ok);
    assert.equal(f.a.qaOutcomes!.reconcile(retry, 'attempt-retry').kind, 'applied', 'ordinary outbox capacity never drops accepted internal work');
    assert.equal(f.a.cancel(f.key as unknown as number), false); assert.equal(f.a.dismiss(f.key as unknown as number), false);
    assert.equal(f.a.retryNow(f.key as unknown as number), false); assert.equal(f.a.resend(f.key as unknown as number, 'replay').ok, false);
    assert.equal(f.a.list().length, QUEUE_RECORD_BOUND);
    assert.equal(f.b.qaOutcomes!.read(f.key)?.attempts.length, 2);
    assert.equal(f.a.qaOutcomes!.reconcile({ kind: 'qa-head-observation' }, 'attempt-retry').kind, 'unknown');
    await f.recover('skip-delivery', 'skip-after-retry', 'attempt-retry');
    assert.equal(f.b.qaOutcomes!.reconcile(await f.observe(), 'attempt-retry').kind, 'applied');
    assert.deepEqual(f.a.qaOutcomes!.read(f.key)?.attempts, outcome.attempts, 'skip retains every prior attempt and does not relabel dispatched history');
  } finally { f.close(); }
});
test(titles[1]!, async () => {
  const f = await fixture(), continuation = await runningChild();
  try {
    assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(), null).kind, 'applied');
    const readyBytes = readFileSync(f.paths.head, 'utf8');
    await f.transition({ state: 'launch-intent', resolutionId: 'decision', attemptId: 'first' });
    assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(), null).kind, 'applied');
    await f.transition({ state: 'running', resolutionId: 'decision', attemptId: 'first', continuationTurnId: 'continue', pid: continuation.pid, startedAt: continuation.startedAt });
    assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(), 'first').kind, 'applied');
    await f.transition({ state: 'completed', resolutionId: 'decision', continuationTurnId: 'continue' });
    const complete = await f.observe();
    // An internal execution lease must never masquerade as ordinary seq=0.
    f.raw.prepare('INSERT INTO session_leases(session_id,continuation_key,epoch,window_key,pid,pid_started_at,heartbeat_at) VALUES (?,?,?,?,?,?,?)')
      .run('chat', f.key, 'internal', 'A', f.claim.pid, f.claim.pidStartedAt, 1000);
    assert.equal(f.a.qaOutcomes!.reconcile(complete, 'first').kind, 'applied');
    assert.equal(f.a.qa!.read('chat')?.stage, 'needs-attention', 'head completion cannot refund live occupancy');
    assert.equal(f.a.lease('chat'), undefined); assert.deepEqual(f.a.leases(), []);
    assert.equal(f.a.snapshot(1000).internalLeases?.length, 1);
    for (let n = 0; n < 5; n++) {
      const row = f.a.enqueue({ key: 'other-' + n, sessionId: 'other-' + n, turnId: 'run', windowKey: 'A', origin: 'typed', text: 'run', attachments: [] }); assert.ok(row.ok);
      assert.ok(f.a.acknowledge(row.message.seq, f.claim));
    }
    const seventh = f.a.enqueue({ key: 'seventh', sessionId: 'seventh', turnId: 'run', windowKey: 'A', origin: 'typed', text: 'run', attachments: [] }); assert.ok(seventh.ok);
    assert.equal(f.b.acknowledge(seventh.message.seq, f.claim), undefined, 'one internal plus five ordinary leases exhausts capacity six');

    assert.equal(f.a.finish({ sessionId: 'chat', seq: 0, epoch: 'internal' }, { kind: 'done' }).kind, 'stale');
    assert.equal(f.a.qaOutcomes!.read(f.key)?.attempts[0]?.state, 'completed');
    f.raw.prepare("DELETE FROM session_leases WHERE session_id='chat'").run();
    assert.equal(f.b.qaOutcomes!.reconcile(complete, 'first').kind, 'applied');
    assert.equal(f.a.qa!.read('chat')?.stage, 'needs-attention', 'missing lease is not proof that a retained child exited');
    await continuation.exit();
    assert.equal(f.b.qaOutcomes!.reconcile(complete, 'first').kind, 'applied'); assert.equal(f.a.qa!.read('chat'), undefined);
    const receipt = f.raw.prepare('SELECT completion_receipt_json FROM qa_continuations').get()?.['completion_receipt_json'];
    assert.ok(receipt);
    writeFileSync(f.paths.head, readyBytes); // older physical snapshot cannot regress accepted completion
    assert.equal(f.a.qaOutcomes!.reconcile(await f.observe(), 'first').kind, 'stale');
    assert.equal(f.a.qaOutcomes!.read(f.key)?.stage, 'completed');
  } finally { await continuation.exit(); f.close(); }
  const orphan = await fixture();
  try {
    orphan.raw.prepare("DELETE FROM qa_gates WHERE session_id='chat'").run();
    assert.equal(orphan.a.qaOutcomes!.reconcile(await orphan.observe(), null).kind, 'unbound');
    const blocked = orphan.raw.prepare('SELECT producer_epoch,provider_binding_hash,origin_binding_json FROM qa_gates').get();
    assert.deepEqual({ ...blocked }, { producer_epoch: null, provider_binding_hash: null, origin_binding_json: null });
    assert.equal(orphan.a.snapshot(1000).qaGates?.[0]?.stage, 'unknown');
    const next = orphan.a.enqueue({ key: 'chat::next', sessionId: 'chat', turnId: 'next', windowKey: 'A', origin: 'typed', text: 'next', attachments: [] }); assert.ok(next.ok);
    assert.equal(orphan.b.acknowledge(next.message.seq, orphan.claim), undefined);
    assert.equal(orphan.a.qaOutcomes!.read(orphan.key), undefined);
  } finally { orphan.close(); }
  const g = await fixture();
  try {
    assert.equal(g.a.qaOutcomes!.reconcile(await g.observe(), null).kind, 'applied');
    const original = readFileSync(g.paths.head, 'utf8');
    const originJson = g.raw.prepare('SELECT origin_binding_json FROM qa_continuations').get()?.['origin_binding_json'];
    const altered = JSON.parse(String(originJson)); altered.intent.runConfig.model = 'wrong-provider-config';
    g.raw.prepare('UPDATE qa_continuations SET origin_binding_json=?').run(JSON.stringify(altered));
    assert.equal(g.a.qaOutcomes!.reconcile(await g.observe(), null).kind, 'conflict');
    assert.equal(g.a.qa!.read('chat')?.stage, 'needs-attention');
    g.raw.prepare('UPDATE qa_continuations SET origin_binding_json=?').run(originJson);

    const missing = JSON.parse(original); missing.qaState.records = []; writeFileSync(g.paths.head, JSON.stringify(missing));
    // The committed anchor still exists, so a contradictory head is uncertain, never empty.
    assert.ok(['unknown', 'missing'].includes(g.a.qaOutcomes!.reconcile(await g.observe(), null).kind));
    assert.equal(g.a.qa!.read('chat')?.stage, 'needs-attention');
    writeFileSync(g.paths.head, original);
    const fake = { presence: () => 'present' as const, inspect: () => g.bind.inspect() };
    assert.equal(g.a.qaOutcomes!.reconcile(await observeQaOutcome(fake, g.identity), null).kind, 'unknown');
    g.raw.prepare("DELETE FROM qa_gates WHERE session_id='chat'").run();
    const rows = readFileSync(g.paths.rows, 'utf8'); writeFileSync(g.paths.rows, '{broken\n');
    assert.equal(g.a.qaOutcomes!.reconcile(await g.observe(), null).kind, 'unknown');
    assert.equal(g.a.snapshot(1000).qaGates?.[0]?.stage, 'unknown', 'lost gate is restored conservatively from existing outcome metadata');
    assert.equal(g.a.qaOutcomes!.read(g.key)?.attempts.length, 0); writeFileSync(g.paths.rows, rows);
    assert.equal(g.a.qaOutcomes!.reconcile(await g.observe(), null).kind, 'applied');
    await g.recover('skip-delivery', 'skip');
    assert.equal(g.b.qaOutcomes!.reconcile(await g.observe(), null).kind, 'applied');
    assert.equal(g.a.qaOutcomes!.read(g.key)?.stage, 'skipped'); assert.equal(g.a.qa!.read('chat'), undefined);
    assert.deepEqual(g.a.qaOutcomes!.read(g.key)?.attempts, [], 'skip fabricates no dispatch/process attempt');
    const ordinary = g.a.enqueue({ key: 'chat::after', sessionId: 'chat', turnId: 'after', windowKey: 'A', origin: 'typed', text: 'next', attachments: [] }); assert.ok(ordinary.ok);
    const newToken = g.a.acknowledge(ordinary.message.seq, g.claim, 'd'.repeat(64)); assert.ok(newToken);
    assert.equal(g.a.qaOutcomes!.reconcile(await g.observe(), null).kind, 'stale');
    assert.equal(g.a.qa!.read('chat')?.producerEpoch, newToken.epoch, 'old completion cannot clear a new producer');
    assert.equal(sessionQueueWait(ordinary.message, g.a.snapshot(1000)), 'qa-producer');
  } finally { g.close(); }
  for (const final of ['blocked', 'completed', 'skipped'] as const) {
    const missed = await fixture(), priorChild = await runningChild();
    try {
      assert.equal(missed.a.qaOutcomes!.reconcile(await missed.observe(), null).kind, 'applied');
      await missed.transition({ state: 'launch-intent', resolutionId: 'decision', attemptId: 'A' });
      assert.equal(missed.a.qaOutcomes!.reconcile(await missed.observe(), null).kind, 'applied');
      await missed.transition({ state: 'running', resolutionId: 'decision', attemptId: 'A', continuationTurnId: 'A-turn', pid: priorChild.pid, startedAt: priorChild.startedAt });
      assert.equal(missed.a.qaOutcomes!.reconcile(await missed.observe(), 'A').kind, 'applied');
      await priorChild.exit();
      await missed.transition({ state: 'blocked', resolutionId: 'decision', reason: 'failed', message: 'A failed' });
      assert.equal(missed.a.qaOutcomes!.reconcile(await missed.observe(), 'A').kind, 'applied');
      await missed.recover('retry-delivery', 'B', 'A');
      // The queue misses BOTH the new attempt and its process state.
      if (final === 'completed') {
        await missed.transition({ state: 'running', resolutionId: 'decision', attemptId: 'attempt-B', continuationTurnId: 'B-turn', pid: process.pid, startedAt: missed.claim.pidStartedAt });
        await missed.transition({ state: 'completed', resolutionId: 'decision', continuationTurnId: 'B-turn' });
      } else if (final === 'blocked') await missed.transition({ state: 'blocked', resolutionId: 'decision', reason: 'failed', message: 'B failed' });
      else await missed.recover('skip-delivery', 'skip-B', 'attempt-B');
      const latest = await missed.observe();
      assert.equal(missed.b.qaOutcomes!.reconcile(latest, 'A').kind, 'applied', final);
      assert.equal(missed.a.qaOutcomes!.reconcile(latest, 'A').kind, 'stale');
      assert.equal(missed.a.qaOutcomes!.reconcile(latest, 'attempt-B').kind, 'applied');
      const outcome = missed.a.qaOutcomes!.read(missed.key)!;
      assert.equal(outcome.attemptId, 'attempt-B'); assert.equal(outcome.stage, final);
      assert.equal(outcome.attempts[0]?.attemptId, 'A'); assert.equal(outcome.attempts[0]?.state, 'failed', 'completion must never be attributed to A');
      assert.equal(outcome.attempts[1]?.attemptId, 'attempt-B');
      const root = missed.raw.prepare('SELECT process_receipt_json,continuation_turn_id,claim_epoch FROM qa_continuations WHERE key=?').get(missed.key);
      assert.equal(root?.['process_receipt_json'], null, 'A process receipt cannot become B process evidence');
      assert.equal(root?.['continuation_turn_id'], final === 'completed' ? 'B-turn' : null);
      assert.ok(missed.raw.prepare('SELECT process_receipt_json FROM qa_attempts WHERE attempt_id=?').get('A')?.['process_receipt_json'], 'A process receipt remains in history');
      assert.equal(outcome.attempts[1]?.state, final === 'completed' ? 'completed' : final === 'blocked' ? 'failed' : 'unknown');
      assert.equal(missed.a.qa!.read('chat')?.stage, 'needs-attention', 'missing B process receipt cannot prove departure or no child');
    } finally { await priorChild.exit(); missed.close(); }
  }
});
}

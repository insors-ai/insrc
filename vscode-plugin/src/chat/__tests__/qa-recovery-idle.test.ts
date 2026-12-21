import { test } from 'node:test';
import assert from 'node:assert/strict';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { createQaRecoveryBridge } from '../qa-recovery-bridge.js';
import { qaMetadataHash } from '../qa-origin-binding.js';
import { observeProcess } from '../session-lock.js';
import { runNativeQualificationFile } from './qa-native-qualification-harness.js';

const title = 'failed ordinary producer retains its lease without inventing accepted recovery work';
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  test(title, () => {
    const run = runNativeQualificationFile(fileURLToPath(import.meta.url), title);
    assert.equal(run.result.status, 0, run.result.stdout + run.result.stderr);
    assert.equal(run.closure?.rootExitCode, 0); assert.equal(run.closure?.waitpidECHILD, true);
  });
} else test(title, () => {
  const f = qaQueueFixture(), store = f.upgrade();
  try {
    const native = observeProcess(process.pid); assert.equal(native.kind, 'present');
    if (native.kind !== 'present') throw Error('Native owner unavailable');
    const owner = { windowKey: 'failed-producer-owner', pid: process.pid, pidStartedAt: native.startedAt };
    const sessions = createFileChatSessionStore({ root: f.localRoot, lockRoot: join(f.home, 'locks'), repoKey: basename(f.path, '.sqlite'), genId: () => 'failed-producer' });
    sessions.create('codex'); store.presence(owner);
    const row = store.enqueue({ key: 'failed-producer-turn', sessionId: 'failed-producer', turnId: 'original', windowKey: owner.windowKey, origin: 'typed', text: 'retained', attachments: [] });
    assert.ok(row.ok);
    const intent = { provider: 'codex' as const, cwd: f.workspaceRoot, permissionMode: 'auto' as const, runConfig: {} };
    const token = store.acknowledge(row.message.seq, owner, qaMetadataHash(intent)); assert.ok(token);
    assert.ok(store.qa!.captureOrigin(token, intent));
    store.qaProducer!.attention(token, 'provider-failed');
    const lease = store.lease('failed-producer'); assert.ok(lease);
    assert.equal(store.qa!.read('failed-producer')?.stage, 'needs-attention');
    const bridge = createQaRecoveryBridge({ store, capability: sessions.qa!, owner, changed() {} });
    assert.equal(bridge.running(), false);
    assert.deepEqual(store.lease('failed-producer'), lease, 'observing idle recovery cannot release retained occupancy');
    assert.equal(store.qa!.read('failed-producer')?.stage, 'needs-attention');
  } finally { store.close(); f.close(); }
});

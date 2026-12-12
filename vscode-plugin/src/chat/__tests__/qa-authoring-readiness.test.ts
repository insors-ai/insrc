import { test } from 'node:test';
import assert from 'node:assert/strict';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createQaAuthoringReadiness } from '../qa-authoring-readiness.js';
import type { QaInstalledTuple, QaAuthoringQualification } from '../qa-authoring-readiness.js';
import { createQueueFactory } from '../chat-queue-setup.js';
import { qaMetadataHash } from '../qa-origin-binding.js';
import type { QaProducerIntent } from '../qa-origin-binding.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { observeProcess } from '../session-lock.js';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { qaWait } from './qa-session-panel-fixture.js';
import { runNativeQualificationFile } from './qa-native-qualification-harness.js';
const titles = ['production Q&A authoring requires explicit flag and current qualified capabilities', 'disabled or lost authoring capability preserves supported restoration and recovery'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const { result, closure } = runNativeQualificationFile(fileURLToPath(import.meta.url), title);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(closure?.waitpidECHILD, true); assert.equal(closure?.rootExitCode, 0);
  });
} else {
  test(titles[0]!, async () => {
    const f = qaQueueFixture(), queue = f.upgrade();
    try {
      const native = observeProcess(process.pid); assert.equal(native.kind, 'present'); if (native.kind !== 'present') throw Error('owner unknown');
      const claim = { windowKey: 'A', pid: process.pid, pidStartedAt: native.startedAt }; queue.presence(claim);
      const sessions = createFileChatSessionStore({ root: f.localRoot, lockRoot: join(f.home, 'locks'), repoKey: basename(f.path, '.sqlite'), genId: () => 'chat' }); sessions.create('codex');
      const intent: QaProducerIntent = { provider: 'codex', cwd: f.workspaceRoot, permissionMode: 'manual', runConfig: { model: 'qualified', effort: 'high' } };
      const row = queue.enqueue({ key: 'origin', sessionId: 'chat', turnId: 'origin', windowKey: 'A', origin: 'typed', text: 'ask', attachments: [] }); assert.ok(row.ok);
      const token = queue.acknowledge(row.message.seq, claim, qaMetadataHash(intent)); assert.ok(token); assert.ok(queue.qa!.captureOrigin(token, intent));
      const tuple: QaInstalledTuple = { provider: 'codex', binaryPath: '/owned/native/codex', version: 'test', artifactHashes: { launcher: 'a'.repeat(64), executable: 'b'.repeat(64) }, runConfig: intent.runConfig, permissionMode: 'manual' };
      let enabled = false, source = 'c'.repeat(64), installed = structuredClone(tuple);
      let qualifications: readonly QaAuthoringQualification[] = [{ tuple: structuredClone(tuple), sourceHash: source, qualificationHash: 'd'.repeat(64), humanBuildApproval: 'synthetic-test-only' }];
      const readiness = createQaAuthoringReadiness(queue, sessions.qa!, { enabled: () => enabled, sourceHash: () => source, installed: () => installed, qualifications: () => qualifications });
      assert.equal(await createQaAuthoringReadiness(queue, sessions.qa!).ready(token, intent), false, 'production default is disabled');
      assert.equal(await readiness.ready(token, intent), false); enabled = true;
      assert.equal(await readiness.ready(token, intent), true, 'real native storage and fenced schema4 with current native owner');
      assert.equal(await readiness.ready({ ...token, epoch: 'stale' }, intent), false);
      assert.equal(await readiness.ready(token, { ...intent, permissionMode: 'auto' }), false);
      installed = { ...tuple, artifactHashes: { ...tuple.artifactHashes, executable: 'e'.repeat(64) } }; assert.equal(readiness.current(token, intent), false);
      installed = structuredClone(tuple); source = 'f'.repeat(64); assert.equal(readiness.current(token, intent), false); source = 'c'.repeat(64);
      const qualified = qualifications; qualifications = qualified.map(q => ({ ...q, humanBuildApproval: '' })); assert.equal(readiness.current(token, intent), false); qualifications = qualified;
      assert.equal(await createQaAuthoringReadiness(queue, { ...sessions.qa! }, { enabled: () => true, sourceHash: () => source, installed: () => installed, qualifications: () => qualifications }).ready(token, intent), false, 'patched inspect callback cannot confer native storage authority');
      enabled = false; assert.equal(readiness.current(token, intent), false); enabled = true;
      const raw = new DatabaseSync(f.path); try { raw.exec('DROP TRIGGER queue_v4_messages_insert'); assert.equal(readiness.current(token, intent), false, 'fresh fence verification, not cached generation'); } finally { raw.close(); }
    } finally { queue.close(); f.close(); }
  });
  test(titles[1]!, async () => {
    const f = await qaOutcomeFixture({ resolve: false }); let worker: ReturnType<NonNullable<ReturnType<typeof createQueueFactory>>> | undefined;
    try {
      const before = readFileSync(f.paths.head, 'utf8'); let intents = 0, runs = 0, enabled = false;
      const factory = createQueueFactory({ ...f.deps, qa: {}, claim: f.claim, isAlive: () => true,
        log: { warn() {}, error() {} }, notify(message) { assert.fail(message); },
        qaAuthoring: { enabled: () => enabled, sourceHash: () => 'c'.repeat(64), qualifications: () => [], installed: () => undefined },
        qaAdmission: { capability: f.sessions.qa!, intent() { intents++; return { provider: 'codex', cwd: f.workspaceRoot, permissionMode: 'manual', runConfig: {} }; } },
      }); assert.ok(factory);
      worker = factory({ async run(_message, _cli, _wait, hooks) { assert.equal(hooks, undefined); runs++; return { kind: 'done' }; } });
      const target = { ...f.identity, viewGeneration: 1 }, port = worker.bindQaRecovery?.(() => target); assert.ok(port);
      for (let i = 0; i < 2; i++) {
        enabled = i === 1; // on but unqualified is capability loss, not a recovery kill switch
        const state = await port.project(target); assert.ok(state); assert.ok(state.recovery.actions.includes('check-status')); assert.ok(state.recovery.actions.includes('cancel-request'));
        const record = await f.bind.read(f.identity); assert.equal(record?.phase, 'pending');
        assert.deepEqual(record?.draft, f.record.draft);
      }
      assert.equal(readFileSync(f.paths.head, 'utf8'), before, 'default-off does not strip or migrate saved state');
      const newSession = f.sessions.create('codex');
      assert.ok(worker.submit({ sessionId: newSession.id, text: 'unqualified authoring attempt', origin: 'typed', attachments: [] }).ok);
      await qaWait(() => f.a.qa!.read(newSession.id)?.stage === 'needs-attention', 'unqualified authoring retained before native launch');
      assert.equal(runs, 0); assert.equal(intents, 1);
      assert.ok(await port.project(target), 'saved recovery survives failed new authoring');
      const sourceEpoch = f.a.qa!.read(newSession.id)!.producerEpoch!;
      await qaWait(() => worker!.sourceRecoveryStatus?.(f.identity.repoKey, newSession.id)?.processState === 'no-child', 'actual no-child producer closure');
      const cancelled = worker.recoverSource?.({ type: 'qa-source-recover', target: { repoKey: f.identity.repoKey, sessionId: newSession.id, viewGeneration: 1 }, sourceEpoch, recoveryId: 'cancel-unqualified', action: 'cancel-request' });
      assert.ok(cancelled);
      await qaWait(() => worker!.sourceRecoveryStatus?.(f.identity.repoKey, newSession.id, sourceEpoch)?.kind === 'settled', 'explicit source cancellation settles retained gate');
      assert.equal(f.a.qa!.read(newSession.id), undefined);
      enabled = false;
      const submitted = worker.submit({ sessionId: 'independent-chat', text: 'ordinary composer remains available', origin: 'typed', attachments: [] }); assert.ok(submitted.ok);
      await qaWait(() => runs === 1, 'ordinary chat executes with authoring disabled'); assert.equal(intents, 1, 'disabled policy never consults authoring intent');
      assert.equal(f.a.qa!.read('chat')?.stage, 'pending', 'ordinary chat never bypasses saved request barrier');
      port.dispose();
    } catch (error) {
      const out = 'docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T25'; mkdirSync(out, { recursive: true });
      writeFileSync(join(out, 'diagnostic-' + process.env['INSRC_TEST_RUN_ID'] + '.json'), JSON.stringify({ error: String(error), stack: error instanceof Error ? error.stack : undefined, resources: process.getActiveResourcesInfo() }, null, 2));
      throw error;
    } finally { worker?.dispose(); await new Promise(resolve => setTimeout(resolve, 50)); f.close(); }
  });
}

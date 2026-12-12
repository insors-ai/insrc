/** Native producer fixture shared by admission and host recovery qualification. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { basename, join } from 'node:path';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { qaPending } from './qa-session-fixture.js';
import { createChatQueueStore } from '../chat-queue-store.js';
import { createFileChatSessionStore, sessionPaths } from '../session-file-store.js';
import { createQaProducerCoordinator } from '../qa-producer-coordinator.js';
import { captureQaNativeChild, qaNativeChildReceipt } from '../qa-native-child.js';
import { qaMetadataHash, qaMetadataJson } from '../qa-origin-binding.js';
import type { QaProducerIntent } from '../qa-origin-binding.js';
import type { TurnEvent } from '../stream-events.js';
import { observeProcess } from '../session-lock.js';
export async function qaProducerFixture() {
  const f = qaQueueFixture(), a = f.upgrade(), b = createChatQueueStore({ ...f.deps, qa: {} });
  const native = observeProcess(process.pid); assert.equal(native.kind, 'present'); if (native.kind !== 'present') throw Error('native owner');
  const owner = { windowKey: 'A', pid: process.pid, pidStartedAt: native.startedAt }; a.presence(owner);
  const scope = { repoKey: basename(f.path, '.sqlite'), sessionId: 'chat' }, pending = qaPending(scope);
  const intent: QaProducerIntent = { provider: 'codex', cwd: f.workspaceRoot, permissionMode: 'manual', runConfig: { model: 'captured' }, resumeSessionId: 'actual-native' };
  const message = a.enqueue({ key: 'chat::origin', sessionId: 'chat', turnId: 'origin', windowKey: 'A', origin: 'typed', text: 'ask', attachments: [] }); assert.ok(message.ok);
  const next = a.enqueue({ key: 'chat::next', sessionId: 'chat', turnId: 'next', windowKey: 'A', origin: 'review-pane', text: 'queued', attachments: [] }); assert.ok(next.ok);
  const token = a.acknowledge(message.message.seq, owner, qaMetadataHash(intent)); assert.ok(token);
  const sessions = createFileChatSessionStore({ root: f.localRoot, lockRoot: join(f.home, 'locks'), repoKey: scope.repoKey, genId: () => scope.sessionId }); sessions.create('codex');
  const coordinator = createQaProducerCoordinator({ store: a, token, intent, capability: sessions.qa!, originTurnId: 'origin' });
  assert.equal(coordinator.hooks.shouldSpawn('origin'), true);
  const child = spawn(process.execPath, ['-e', "process.stdout.write('ready');process.stdin.once('data',()=>process.exit(0))"], { detached: true, stdio: ['pipe','pipe','pipe'] });
  const closed = once(child, 'close'); await once(child.stdout!, 'data');
  const capability = captureQaNativeChild(child, true, { sessionId: 'chat', turnId: 'origin', generation: 1, offset: 42 }); assert.ok(capability);
  const receipt = qaNativeChildReceipt(capability)!;
  coordinator.hooks.spawn({ qaChild: capability, pid: receipt.pid, startedAt: receipt.startedAt, exited: closed.then(() => {}) });
  assert.equal(a.attachCli(token, { pid: receipt.pid, startedAt: receipt.startedAt }), true);
  const candidate: Extract<TurnEvent, {kind:'qa-request-candidate'}> = { kind: 'qa-request-candidate', turnId: 'origin', requestId: pending.request.id, request: pending.request, canonical: qaMetadataJson(pending.request) };
  const terminal = { kind: 'done' as const, turnId: 'origin', ok: true, sessionId: 'actual-native' };
  const paths = sessionPaths(f.localRoot, 'chat');
  return { ...f, a, b, owner, scope, pending, intent, token, next: next.message, sessions, coordinator, capability, candidate, terminal, paths,
    async exit() { if (child.exitCode === null && child.signalCode === null) child.stdin!.end('exit'); await closed; },
    async close() { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await closed; a.close(); b.close(); f.close(); } };
}

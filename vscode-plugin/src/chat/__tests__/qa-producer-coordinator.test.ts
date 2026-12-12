import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { qaPending } from './qa-session-fixture.js';
import { createChatPanelHost } from '../chat-panel.js';
import type { ChatPanelChannel } from '../chat-panel.js';
import { createProviderRegistry, nodeSpawner } from '../cli-adapter.js';
import { createSessionOutput } from '../session-output.js';
import { createSessionQueueWorker } from '../chat-queue-worker.js';
import { waitFor } from './fixtures.js';
import { createChatQueueStore } from '../chat-queue-store.js';
import { createFileChatSessionStore, sessionPaths } from '../session-file-store.js';
import { createQaProducerCoordinator } from '../qa-producer-coordinator.js';
import { captureQaNativeChild, qaNativeChildReceipt } from '../qa-native-child.js';
import { qaMetadataHash, qaMetadataJson } from '../qa-origin-binding.js';
import type { QaProducerIntent } from '../qa-origin-binding.js';
import type { TurnEvent } from '../stream-events.js';
import { observeProcess } from '../session-lock.js';
import { createQaRecoveryActions } from '../qa-recovery-actions.js';
import { observeQaOutcome } from '../qa-queue-outcomes.js';
import { createQaRecoveryControl } from '../qa-recovery-control.js';
const titles = ['producer proof installs pending Q&A without an eligibility gap', 'invalid stalled and replayed candidates retain supported cancellation and recovery'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const run = spawnSync('unshare', ['-Urpf', '--mount-proc', '--kill-child=SIGKILL', process.execPath, '--import', 'tsx', '--test', '--test-reporter=tap', '--test-name-pattern=' + title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), fileURLToPath(import.meta.url)], { env, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(run.status, 0, run.stdout + run.stderr); assert.match(run.stdout, /# fail 0/);
  });
} else {
async function fixture() {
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
test(titles[0]!, async () => {
  const f = await fixture();
  try {
    assert.equal(f.b.acknowledge(f.next.seq, f.owner), undefined);
    f.coordinator.hooks.event(f.candidate); f.coordinator.hooks.event(f.candidate);
    assert.equal(f.a.qa!.read('chat')?.hasCandidate, true);
    assert.equal((await f.sessions.qa!.inspect!(f.scope)).kind, 'legacy', 'candidate is private and nonactionable');
    f.coordinator.hooks.event(f.terminal);
    assert.equal(await f.coordinator.settle({ kind: 'done' }), 'waiting', 'terminal is not process closure');
    assert.equal(f.a.finish(f.token, { kind: 'done' }).kind, 'gated');
    assert.equal(f.b.acknowledge(f.next.seq, f.owner), undefined);
    await f.exit();
    const capability = f.sessions.qa!, nativeBind = capability.bind!;
    let publications = 0;
    capability.bind = async context => {
      const binding = await nativeBind(context);
      return { ...binding, async commitHost(command) {
        assert.equal(f.b.acknowledge(f.next.seq, f.owner), undefined, 'independent connection remains fenced before canonical IO');
        const saved = await binding.commitHost(command); publications++;
        assert.equal(f.b.acknowledge(f.next.seq, f.owner), undefined, 'independent connection remains fenced after canonical IO'); return saved;
      } };
    };
    assert.equal(await f.coordinator.settle({ kind: 'done' }), 'pending'); capability.bind = nativeBind;
    assert.equal(publications, 2); assert.equal(f.a.qa!.read('chat')?.stage, 'pending');
    const inspection = await f.sessions.qa!.inspect!(f.scope); assert.equal(inspection.records.length, 1); assert.equal(inspection.records[0]?.phase, 'pending');
    assert.equal(f.a.qa!.read('chat')?.identity?.requestHash, qaMetadataHash(f.candidate.request));
    assert.equal(f.a.finish(f.token, { kind: 'done' }).kind, 'applied');
    assert.equal(f.a.lease('chat'), undefined); assert.equal(f.b.acknowledge(f.next.seq, f.owner), undefined, 'releasing original work never opens the question barrier');
    assert.equal(f.a.qaProducer!.stage(f.token, f.candidate, f.capability), false, 'completed source cannot replay');
    assert.equal(JSON.parse(readFileSync(f.paths.head, 'utf8')).qaState.version, 2);
  } finally { await f.close(); }
  const plain = await fixture();
  try {
    plain.coordinator.hooks.event(plain.terminal); await plain.exit();
    assert.equal(await plain.coordinator.settle({ kind: 'done' }), 'cleared');
    assert.equal(plain.a.qa!.read('chat'), undefined); assert.ok(plain.b.acknowledge(plain.next.seq, plain.owner));
  } finally { await plain.close(); }
  const native = qaQueueFixture(), store = native.upgrade();
  const releaseFile = join(native.dir, 'release-output'), nativeExits: Promise<unknown>[] = [];
  let worker: ReturnType<typeof createSessionQueueWorker> | undefined, host: ReturnType<typeof createChatPanelHost> | undefined;
  try {
    const processOwner = observeProcess(process.pid); assert.equal(processOwner.kind, 'present'); if (processOwner.kind !== 'present') throw Error('native owner');
    const owner = { windowKey: 'A', pid: process.pid, pidStartedAt: processOwner.startedAt };
    const repoKey = basename(native.path, '.sqlite');
    let created = 0;
    const sessions = createFileChatSessionStore({ root: native.localRoot, lockRoot: join(native.home, 'locks'), repoKey, genId: () => created++ === 0 ? 'native' : 'draft-' + created }); sessions.create('codex');
    const output = createSessionOutput({ root: join(native.dir, 'output'), pollMs: 5 });
    const request = qaPending({ repoKey, sessionId: 'native' }).request;
    const lines = [{ type: 'thread.started', thread_id: 'native-thread' }, { type: 'item.completed', item: { id: 'one', type: 'agent_message', text: '```insrc:qa\n' + JSON.stringify(request) + '\n```' } }, { type: 'turn.completed' }];
    let starts = 0, pending = 0, followedCandidates = 0;
    const registry = createProviderRegistry({ isInstalled: () => true, sessionOutput: output,
      spawn: (_bin, _args, options) => { starts++; const proc = nodeSpawner(process.execPath, ['-e', 'process.stdout.write(' + JSON.stringify(JSON.stringify(lines[0]) + '\n') + ');const poll=setInterval(()=>{if(!require("node:fs").existsSync(' + JSON.stringify(releaseFile) + '))return;clearInterval(poll);process.stdout.write(' + JSON.stringify(lines.slice(1).map(line => JSON.stringify(line)).join('\n') + '\n') + ');setTimeout(()=>process.exit(0),150)},10)' ], options); nativeExits.push(proc.exit); return proc; } });
    const adapter = registry.get('codex');
    const providers = { available: registry.available, get: (id: Parameters<typeof registry.get>[0]) => id === 'codex' ? { ...adapter, async *resume(...args: Parameters<NonNullable<typeof adapter.resume>>) { for await (const event of adapter.resume!(...args)) { if (event.kind === 'qa-request-candidate') followedCandidates++; yield event; } } } : registry.get(id) };
    const intent: QaProducerIntent = { provider: 'codex', cwd: native.workspaceRoot, permissionMode: 'manual', runConfig: {} };
    const posted: unknown[] = []; let listener: ((message: unknown) => void) | undefined, disposeView: (() => void) | undefined;
    const channel: ChatPanelChannel = { setHtml() {}, postMessage(message) { posted.push(message); }, onMessage(fn) { listener = fn; }, onDidDispose(fn) { disposeView = fn; }, reveal() {}, dispose() { disposeView?.(); } };
    host = createChatPanelHost({ createPanel: () => channel, store: sessions, providers, qaRepoKey: repoKey, observerTimerMs: 10, observerTickBudgetMs: 100, cwd: () => native.workspaceRoot, sessionOutput: output,
      deriveTitle: async () => undefined, queue: runner => {
        worker = createSessionQueueWorker({ store, claim: owner, now: () => 1000, qaAdmission: { intent: () => intent, capability: sessions.qa! }, newTurnId: () => 'origin',
          runner: { ...runner, qaPending(message) { pending++; runner.qaPending?.(message); } } }); return worker;
      } });
    host.open(); listener?.({ v: 1, payload: { type: 'ready' } }); listener?.({ v: 1, payload: { type: 'open-chat', chatId: 'native' } });
    assert.ok(worker);
    assert.ok(worker.submit({ sessionId: 'native', text: 'ask', origin: 'typed', attachments: [] }).ok);
    const next = store.enqueue({ key: 'native::next', sessionId: 'native', turnId: 'next', windowKey: 'A', origin: 'typed', text: 'queued', attachments: [] }); assert.ok(next.ok);
    await waitFor(() => sessions.get('native')?.liveTurn?.decoder?.qa !== undefined, 5000);
    channel.dispose();
    await waitFor(() => sessions.get('native')?.liveTurn?.ownerHostPid === 0, 5000);
    host.open(); listener?.({ v: 1, payload: { type: 'ready' } }); listener?.({ v: 1, payload: { type: 'open-chat', chatId: 'native' } });
    await waitFor(() => sessions.get('native')?.liveTurn?.ownerHostPid === process.pid, 5000);
    writeFileSync(releaseFile, 'continue');
    try { await waitFor(() => store.qa!.read('native')?.stage === 'pending' && store.lease('native') === undefined, 10000); }
    catch {
      const lease = store.lease('native'), state = lease ? store.qaProducer!.read({ sessionId: 'native', epoch: lease.epoch, seq: lease.seq }) : undefined;
      throw Error(JSON.stringify({ gate: store.qa!.read('native'), lease: !!lease, issue: state?.issue, candidate: !!state?.candidate, terminal: state?.terminal, followedCandidates,
        head: (await sessions.qa!.inspect!({ repoKey, sessionId: 'native' })).records.map(r => ({ phase: r.phase, revision: r.revision })), live: sessions.get('native')?.liveTurn?.cursor }));
    }
    assert.equal(starts, 1); assert.equal(pending, 1); assert.equal(followedCandidates, 1, 'the foreground-follow path actually observes the private candidate'); assert.equal(store.list().find(row => row.seq === next.message.seq)?.state, 'queued');
    const head = await sessions.qa!.inspect!({ repoKey, sessionId: 'native' }); assert.equal(head.records[0]?.identity.originTurnId, 'origin'); assert.equal(head.records[0]?.phase, 'pending');
    const payloads = () => posted.map(message => (message as { payload: { type: string; event?: {kind:string}; projection?: { record?: { phase: string } } } }).payload);
    await waitFor(() => payloads().some(payload => payload.type === 'qa-state' && payload.projection?.record?.phase === 'pending'), 5000);
    assert.equal(payloads().some(payload => payload.type === 'turn-event' && payload.event?.kind === 'qa-request-candidate'), false, 'the normal host never presents the private candidate');
  } finally { writeFileSync(releaseFile, 'cleanup'); await Promise.all(nativeExits); host?.dispose(); worker?.dispose(); store.close(); native.close(); }

});
test(titles[1]!, async () => {
  for (const error of ['invalid', 'conflict', 'native-mismatch', 'wrong-turn'] as const) {
    const f = await fixture();
    try {
      if (error === 'invalid') f.coordinator.hooks.event({ ...f.candidate, canonical: '{}' });
      else if (error === 'conflict') {
        f.coordinator.hooks.event(f.candidate);
        const request = { ...f.candidate.request, title: 'conflicting replacement' };
        f.coordinator.hooks.event({ ...f.candidate, request, canonical: qaMetadataJson(request) });
        assert.equal(f.a.qaProducer!.read(f.token)?.candidate?.request.title, f.candidate.request.title);
      } else f.coordinator.hooks.event({ ...f.candidate, ...(error === 'wrong-turn' ? { turnId: 'replayed-turn' } : {}) });
      f.coordinator.hooks.event({ ...f.terminal, ...(error === 'native-mismatch' ? { sessionId: 'wrong-native' } : {}) });
      await f.exit(); assert.equal(await f.coordinator.settle({ kind: 'done' }), 'attention');
      assert.equal((await f.sessions.qa!.inspect!(f.scope)).kind, 'legacy');
      assert.equal(f.a.finish(f.token, { kind: 'done' }).kind, 'gated');
      assert.equal(f.b.acknowledge(f.next.seq, f.owner), undefined);
      assert.equal((await f.a.qaDiscard!.discard(f.token, f.sessions.qa!)).kind, 'discarded');
      assert.equal((await f.a.qaDiscard!.discard(f.token, f.sessions.qa!)).kind, 'discarded');
    } finally { await f.close(); }
  }
  const detached = await fixture();
  try {
    detached.coordinator.hooks.event(detached.candidate); await detached.exit();
    assert.equal(await detached.coordinator.settle({ kind: 'detached-ended' }), 'waiting', 'actual work can end before an observer catches its terminal');
    detached.coordinator.hooks.event(detached.terminal);
    assert.equal(await detached.coordinator.settle({ kind: 'detached-ended' }), 'pending', 'the original paired observer can complete admission without another provider call');
  } finally { await detached.close(); }
  const fenced = await fixture();
  try {
    fenced.coordinator.hooks.event(fenced.candidate); fenced.coordinator.hooks.event(fenced.terminal); await fenced.exit();
    const capability = fenced.sessions.qa!, nativeBind = capability.bind!;
    capability.bind = async context => { const binding = await nativeBind(context); return { ...binding, async commitHost(command) {
      const saved = await binding.commitHost(command);
      if (command.kind === 'activate' && saved.ok) {
        const target = { ...saved.record.identity, viewGeneration: 1 };
        const action = { type: 'qa-recover' as const, target, expectedRevision: saved.record.revision, recoveryId: 'fence-admission', action: 'stop-and-recover' as const };
        const claim = fenced.a.qaControls!.claim(action, { target, record: saved.record }, await observeQaOutcome(capability, saved.record.identity), fenced.owner);
        assert.equal(claim.kind, 'owned');
      }
      return saved;
    } }; };
    assert.equal(await fenced.coordinator.settle({ kind: 'done' }), 'attention'); capability.bind = nativeBind;
    assert.equal(fenced.a.qa!.read('chat')?.stage, 'producer', 'late producer cannot cross a recovery fence');
    assert.equal(fenced.b.acknowledge(fenced.next.seq, fenced.owner), undefined);
  } finally { await fenced.close(); }
  const stalled = await fixture();
  try {
    stalled.coordinator.hooks.event(stalled.candidate); stalled.coordinator.hooks.event(stalled.terminal); await stalled.exit();
    const capability = stalled.sessions.qa!, nativeBind = capability.bind!;
    capability.bind = async context => { const binding = await nativeBind(context); return { ...binding, async commitHost(command) { if (command.kind === 'activate') throw Error('activation interrupted'); return binding.commitHost(command); } }; };
    assert.equal(await stalled.coordinator.settle({ kind: 'done' }), 'attention'); capability.bind = nativeBind;
    const record = (await capability.inspect!(stalled.scope)).records[0]!; assert.equal(record.phase, 'preparing');
    assert.equal(stalled.a.qa!.read('chat')?.identity?.requestHash, record.identity.requestHash);
    const view = { ...record.identity, viewGeneration: 1 };
    const actions = createQaRecoveryActions({ store: stalled.a, capability, currentView: () => view });
    const recovery = createQaRecoveryControl({ store: stalled.a, capability, owner: stalled.owner, currentView: () => view, actions });
    assert.equal((await recovery.request({ type: 'qa-recover', target: view, expectedRevision: record.revision, recoveryId: 'cancel-stalled', action: 'cancel-request' })).status, 'settled');
    assert.equal((await capability.inspect!(stalled.scope)).records[0]?.terminal?.response.outcome.kind, 'cancelled');
    assert.equal(stalled.b.acknowledge(stalled.next.seq, stalled.owner), undefined, 'cancellation queues a typed outcome before ordinary chat');
  } finally { await stalled.close(); }
});
}

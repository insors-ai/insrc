import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createChatPanelHost } from '../chat-panel.js';
import type { ChatPanelChannel } from '../chat-panel.js';
import type { QueuedTurnRunner } from '../chat-queue-worker.js';
import { createProviderRegistry, nodeSpawner } from '../cli-adapter.js';
import type { TurnRequest } from '../cli-adapter.js';
import { createSessionOutput } from '../session-output.js';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { qaPending } from './qa-session-fixture.js';
import { createQaDispatcher } from '../qa-dispatch-coordinator.js';
import type { QaProducerHooks } from '../qa-producer-coordinator.js';
import type { QaDispatchReservation } from '../qa-dispatch-ledger.js';
import { readQaDispatchGrant } from '../qa-dispatch-ledger.js';
import { captureQaNativeChild, qaNativeChildReceipt } from '../qa-native-child.js';
import { qaMetadataJson } from '../qa-origin-binding.js';
import { observeQaOutcome, readQaHeadObservation } from '../qa-queue-outcomes.js';
import { waitFor } from './fixtures.js';
import type { TurnOutcome } from '../chat-queue-store.js';
const titles = ['serialized Q&A dispatch preserves origin binding and verified process completion', 'uncertain native dispatch and new question handoff never release or bypass the current gate'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const run = spawnSync('unshare', ['-Urpf', '--mount-proc', '--kill-child=SIGKILL', process.execPath, '--import', 'tsx', '--test', '--test-reporter=tap', '--test-name-pattern=' + title, fileURLToPath(import.meta.url)], { env, encoding: 'utf8', timeout: 90000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(run.status, 0, run.stdout + run.stderr); assert.match(run.stdout, /# fail 0/);
  });
} else {
async function nativeChild(hooks: QaProducerHooks, turnId: string) {
  assert.equal(hooks.shouldSpawn(turnId), true);
  const child = spawn(process.execPath, ['-e', "process.stdout.write('ready');process.stdin.once('data',()=>process.exit(0))"], { detached: true, stdio: ['pipe','pipe','pipe'] });
  const closed = once(child, 'close'); await once(child.stdout!, 'data');
  const capability = captureQaNativeChild(child, true, { sessionId: 'chat', turnId, generation: 1, offset: 0 }); assert.ok(capability);
  const receipt = qaNativeChildReceipt(capability)!;
  hooks.spawn({ qaChild: capability, pid: receipt.pid, startedAt: receipt.startedAt, exited: closed.then(() => {}) });
  return { capability, receipt, async exit() { if (child.exitCode === null && child.signalCode === null) child.stdin!.end('exit'); await closed; }, async kill() { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await closed; } };
}
async function fixture(allowNew = true) {
  const f = await qaOutcomeFixture(), children: Awaited<ReturnType<typeof nativeChild>>[] = [];
  let hooks: QaProducerHooks | undefined, packet: QaDispatchReservation | undefined, calls = 0, finish!: (outcome: TurnOutcome) => void;
  const result = new Promise<TurnOutcome>(resolve => { finish = resolve; });
  const dispatcher = createQaDispatcher({ store: f.a, capability: f.sessions.qa!, owner: f.claim, authoringReady: async () => allowNew, changed() {}, runner: {
    async run() { throw Error('internal response must not use an ordinary row'); },
    runQa(reservation, source) { calls++; packet = reservation; hooks = source; return result; },
  } });
  const queued = f.a.enqueue({ key: 'chat::next', sessionId: 'chat', turnId: 'next', windowKey: 'A', origin: 'typed', text: 'ordinary', attachments: [] }); assert.ok(queued.ok);
  return { ...f, dispatcher, finish, get hooks() { assert.ok(hooks); return hooks; }, get packet() { assert.ok(packet); return packet; }, get calls() { return calls; }, next: queued.message,
    async start(turnId?: string) { const child = await nativeChild(this.hooks, turnId ?? this.packet.token.turnId); children.push(child); return child; },
    async closeAll() { for (const child of children) await child.kill(); dispatcher.dispose(); f.close(); },
  };
}
async function head(f: Awaited<ReturnType<typeof fixture>>) { return readQaHeadObservation(await f.observe())!.record!; }
async function start(f: Awaited<ReturnType<typeof fixture>>) { await f.dispatcher.pump(); await waitFor(() => f.calls === 1, 1000); }
const terminal = (hooks: QaProducerHooks, turnId = hooks.originTurnId, ok = true) => hooks.event({ kind: 'done', turnId, ok, sessionId: 'actual-native' });
async function nativeHostDispatch(withFollowup = false, rejectInput = false) {
  const request = { ...qaPending().request, questions: Array.from({ length: withFollowup ? 1 : 20 }, (_, i) => ({ ...qaPending().request.questions[0]!, id: 'q' + i, feedback: 'comment' as const, prompt: 'x'.repeat(withFollowup ? 10 : 8000) })) };
  const outcome = { kind: 'submitted' as const, answers: request.questions.map(q => ({ questionId: q.id, value: { type: 'boolean' as const, value: false }, comment: 'answer'.repeat(withFollowup ? 1 : 1300) })), omittedQuestionIds: [] };
  const f = await qaOutcomeFixture({ request, outcome }), nativeExits: Promise<unknown>[] = [];
  const release = join(f.dir, 'release'), input = join(f.dir, 'input');
  let host: ReturnType<typeof createChatPanelHost> | undefined, dispatcher: ReturnType<typeof createQaDispatcher> | undefined;
  try {
    let starts = 0, runner: QueuedTurnRunner | undefined, listener: ((message: unknown) => void) | undefined;
    let actualOutcome: TurnOutcome | undefined, issued: QaDispatchReservation | undefined, issuedHooks: QaProducerHooks | undefined;
    const requests: TurnRequest[] = [], argv: readonly string[][] = [], wires: unknown[] = [];
    const session = f.sessions.get('chat')!; session.model = 'mutable-other'; session.effort = 'low'; session.nativeSessionId = 'mutable-other-native'; f.sessions.save(session);
    const registry = createProviderRegistry({ isInstalled: () => true, sessionOutput: createSessionOutput({ root: join(f.dir, 'output'), pollMs: 5 }),
      spawn(_bin, args, options) {
        starts++; (argv as string[][]).push([...args]);
        assert.equal(f.a.qaOutcomes!.read(f.key)?.stage, starts === 1 ? 'launch-intent' : 'running', 'durable canonical launch before native spawn');
        assert.equal(f.a.snapshot(1000).internalLeases?.length, 1, 'reservation before native spawn');
        const nextRequest = { ...qaPending().request, id: 'native-next' };
        const rows: unknown[] = [{ type: 'thread.started', thread_id: 'actual-native' }];
        if (withFollowup) rows.push(starts === 1 ? { type: 'exec_approval_request', request_id: 'native-permission', tool_name: 'Bash', detail: 'Permission required' }
          : { type: 'item.completed', item: { id: 'native-question', type: 'agent_message', text: '```insrc:qa\n' + JSON.stringify(nextRequest) + '\n```' } });
        rows.push({ type: 'turn.completed' });
        const script = "let text='';process.stdin.setEncoding('utf8');process.stdin.on('data',v=>text+=v);process.stdin.on('end',()=>{require('node:fs').writeFileSync(" + JSON.stringify(input + '-' + starts) + ",text);process.stdout.write(" + JSON.stringify(rows.map(row => JSON.stringify(row)).join('\n') + '\n') + ");" + (withFollowup && starts === 1 ? "setTimeout(()=>process.exit(0),50)" : "const timer=setInterval(()=>{if(require('node:fs').existsSync(" + JSON.stringify(release) + ")){clearInterval(timer);process.exit(0)}},10)") + "});";
        const proc = nodeSpawner(process.execPath, ['-e', script], options); nativeExits.push(proc.exit); return rejectInput ? { ...proc, write: () => false } : proc;
      } });
    const adapter = registry.get('codex');
    host = createChatPanelHost({ createPanel: () => ({ setHtml() {}, postMessage(value) { wires.push(value); }, onMessage(fn) { listener = fn; }, onDidDispose() {}, reveal() {}, dispose() {} } satisfies ChatPanelChannel),
      store: f.sessions, qaRepoKey: f.identity.repoKey, cwd: () => '/mutable-workspace', deriveTitle: async () => { throw Error('internal outcome must not derive a title'); },
      providers: { available: registry.available, get: id => id === 'codex' ? { ...adapter, async *run(req, opts) { requests.push(req); yield* adapter.run(req, opts); } } : registry.get(id) },
      queue: value => { runner = value; return { submit() { throw Error('not an ordinary submission'); }, act() { return { ok: false, note: 'not used' }; }, running: () => false, liveSessionIds: () => new Set(), onChange: () => ({ dispose() {} }), dispose() {} }; } });
    host.open(); listener?.({ v: 1, payload: { type: 'ready' } }); listener?.({ v: 1, payload: { type: 'open-chat', chatId: 'chat' } }); assert.ok(runner?.runQa);
    await waitFor(() => wires.some(value => { const p = (value as {payload?: {type?: string; sessionId?: string}}).payload; return p?.type === 'session-restored' && p.sessionId === 'chat'; }), 5000);
    // A forged wire copy cannot reach the provider, even with permissive hooks.
    const hooks: QaProducerHooks = { originTurnId: 'forged', intent: { provider: 'codex', cwd: f.workspaceRoot, runConfig: {}, permissionMode: 'manual' }, shouldSpawn: () => true, spawn() {}, event() {} };
    assert.equal((await runner.runQa({} as QaDispatchReservation, hooks)).kind, 'failed'); assert.equal(starts, 0);
    dispatcher = createQaDispatcher({ store: f.a, capability: f.sessions.qa!, owner: f.claim, runner: { ...runner, async runQa(packet, hooks) { issued = packet; issuedHooks = hooks; actualOutcome = await runner!.runQa!(packet, hooks); return actualOutcome; } }, changed() {} });
    await dispatcher.pump();
    if (rejectInput) {
      await waitFor(() => starts === 1, 5000); await Promise.all(nativeExits);
      for (let i = 0; i < 20; i++) { await dispatcher.pump(); if (!dispatcher.running()) break; await new Promise(resolve => setTimeout(resolve, 20)); }
      const attempt = f.raw.prepare('SELECT native_receipts_json,closure_proof_json FROM qa_attempts').get();
      assert.equal(JSON.parse(String(attempt?.['native_receipts_json'])).length, 1, 'actual native custody is saved before the input write can fail');
      assert.ok(attempt?.['closure_proof_json']); assert.equal(readQaHeadObservation(await f.observe())?.record?.delivery?.state, 'blocked');
      assert.equal(f.a.qa!.read('chat')?.stage, 'needs-attention'); assert.equal(f.a.snapshot(1000).internalLeases?.length, 0, 'only positive closure retires the native slot; the session gate stays closed');
      for (let i = 0; i < 3; i++) await dispatcher.pump(); assert.equal(starts, 1, 'input failure never replays the response'); return;
    }
    try { await waitFor(() => existsSync(input + '-1'), 5000); } catch { throw Error(JSON.stringify({ starts, requests: requests.length, actualOutcome, delivery: readQaHeadObservation(await f.observe())?.record?.delivery, live: !!f.sessions.get('chat')?.liveTurn, messages: f.sessions.get('chat')?.transcript.filter(row => row.kind === 'error').map(row => row.text) })); }
    const sent = readFileSync(input + '-1', 'utf8'); if (!withFollowup) assert.ok(Buffer.byteLength(sent) > 262144, 'request and answer retain independent component budgets'); if (!withFollowup) assert.ok(Buffer.byteLength(sent) > 131072, 'valid grouped request exceeds a Linux single argv string');
    assert.match(sent, /not a tool permission or artifact approval/); assert.match(sent, /"value":false/);
    assert.equal(argv[0]?.at(-1), '-'); assert.equal(argv[0]?.some(arg => arg.includes('insrc:qa-response')), false);
    assert.equal(requests[0]?.resume?.nativeSessionId, 'actual-native'); assert.equal(requests[0]?.model, 'original'); assert.equal(requests[0]?.effort, 'high'); assert.equal(requests[0]?.cwd, f.workspaceRoot); assert.equal(requests[0]?.permissionMode, 'manual'); assert.equal(requests[0]?.allowedTools, undefined);
    assert.ok(issued && issuedHooks); assert.equal((await runner.runQa(issued, issuedHooks)).kind, 'failed', 'the exact original packet also grants only one host invocation');
    await dispatcher.pump(); assert.notEqual(readQaHeadObservation(await f.observe())?.record?.delivery?.state, 'completed');
    if (withFollowup) {
      await nativeExits[0];
      await waitFor(() => wires.some(value => (value as {payload?: {event?: {kind?: string}}}).payload?.event?.kind === 'approval-request'), 5000);
      listener?.({ v: 1, payload: { type: 'permission-decision', requestId: 'native-permission', decision: 'approve' } });
      await waitFor(() => existsSync(input + '-2'), 5000);
      assert.equal(requests.length, 2); assert.equal(requests[1]?.resume?.nativeSessionId, 'actual-native'); assert.equal(requests[1]?.model, 'original'); assert.equal(requests[1]?.qa?.stdin, true);
      await dispatcher.pump();
    }
    writeFileSync(release, 'exit'); await Promise.all(nativeExits);
    for (let i = 0; i < 20; i++) { await dispatcher.pump(); if (!dispatcher.running()) break; await new Promise(resolve => setTimeout(resolve, 20)); }
    assert.equal(readQaHeadObservation(await f.observe())?.record?.delivery?.state, 'completed'); assert.equal(starts, withFollowup ? 2 : 1);
    if (withFollowup) { assert.equal(f.a.qa!.read('chat')?.stage, 'pending'); assert.equal(f.a.qa!.read('chat')?.identity?.requestId, 'native-next'); assert.equal(f.a.snapshot(1000).internalLeases?.length, 0); }
    const actual = (await f.sessions.qa!.inspect!({ repoKey: f.identity.repoKey, sessionId: 'chat' })).records[0]!;
    assert.deepEqual(actual.terminal?.response.outcome, outcome); assert.equal(f.sessions.get('chat')?.transcript.some(row => row.role === 'user' && row.text.includes('insrc:qa-response')), false);
    assert.equal(wires.some(value => (value as {payload?: {type?: string}}).payload?.type === 'user-row'), false);
  } finally { writeFileSync(release, 'cleanup'); await Promise.all(nativeExits); dispatcher?.dispose(); host?.dispose(); f.close(); }
}
test(titles[0]!, async () => {
  const f = await fixture();
  try {
    await start(f);
    assert.equal((await head(f)).delivery?.state, 'launch-intent');
    assert.equal(f.packet.binding.nativeSessionId, 'actual-native'); assert.equal(f.hooks.intent.resumeSessionId, 'actual-native');
    assert.deepEqual(f.hooks.intent.runConfig, { model: 'original', effort: 'high' }); assert.equal(f.hooks.intent.permissionMode, 'manual');
    assert.deepEqual(f.packet.item.response.outcome, { kind: 'cancelled' });
    assert.ok(readQaDispatchGrant(f.packet)?.current()); assert.equal(readQaDispatchGrant(structuredClone(f.packet)), undefined);
    assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM messages').get()?.['n'], 1, 'no typed response is an ordinary message');
    const child = await f.start(); await f.dispatcher.pump();
    assert.equal((await head(f)).delivery?.state, 'running');
    terminal(f.hooks); f.finish({ kind: 'done' }); await Promise.resolve(); await f.dispatcher.pump();
    assert.equal((await head(f)).delivery?.state, 'running', 'native terminal while process lives cannot complete');
    assert.equal(f.b.acknowledge(f.next.seq, f.claim), undefined);
    for (let i = 0; i < 3; i++) await f.dispatcher.pump(); assert.equal(f.calls, 1);
    await child.exit(); await f.dispatcher.pump();
    assert.equal((await head(f)).delivery?.state, 'completed'); assert.equal(f.a.qa!.read('chat'), undefined);
    assert.equal(f.a.snapshot(1000).internalLeases?.length, 0); assert.ok(f.b.acknowledge(f.next.seq, f.claim));
    assert.equal(f.hooks.shouldSpawn('late'), false); await f.dispatcher.pump(); assert.equal(f.calls, 1);
  } finally { await f.closeAll(); }
  // Permission followups retain the same internal operation and require closure
  // of every actual native child, including a child whose terminal was denied.
  const chain = await fixture();
  try {
    await start(chain); const first = await chain.start(); terminal(chain.hooks, chain.packet.token.turnId, false); await first.exit();
    const follow = await chain.start('permission-followup'); terminal(chain.hooks, 'permission-followup');
    chain.finish({ kind: 'done' }); await Promise.resolve(); await chain.dispatcher.pump();
    assert.equal((await head(chain)).delivery?.state, 'running');
    await follow.exit(); await chain.dispatcher.pump(); assert.equal((await head(chain)).delivery?.state, 'completed');
    assert.equal(chain.calls, 1); assert.equal(JSON.parse(String(chain.raw.prepare('SELECT native_receipts_json FROM qa_attempts').get()?.['native_receipts_json'])).length, 2);
  } finally { await chain.closeAll(); }
  await nativeHostDispatch();
  await nativeHostDispatch(true);
});
test(titles[1]!, async () => {
  await nativeHostDispatch(false, true);
  for (const kind of ['missing-receipt', 'eof', 'observer-deadline'] as const) {
    const f = await fixture();
    try {
      await start(f);
      if (kind === 'missing-receipt') { assert.equal(f.hooks.shouldSpawn(f.packet.token.turnId), true); f.finish({ kind: 'failed', error: 'receipt unavailable', acted: true }); }
      else if (kind === 'eof') { const child = await f.start(); await child.exit(); f.finish({ kind: 'detached-ended' }); }
      else await f.start();
      await Promise.resolve(); for (let i = 0; i < 4; i++) await f.dispatcher.pump();
      assert.equal(f.calls, 1); assert.equal(f.a.snapshot(1000).internalLeases?.length, 1); assert.equal(f.b.acknowledge(f.next.seq, f.claim), undefined);
      const other = createQaDispatcher({ store: f.b, capability: f.sessions.qa!, owner: f.claim, changed() {}, runner: { async run() { throw Error('ordinary'); }, async runQa() { throw Error('must never resend'); } } });
      await other.pump(); other.dispose(); assert.equal(f.calls, 1);
      assert.notEqual((await head(f)).delivery?.state, 'completed');
      if (kind === 'eof') { terminal(f.hooks); await f.dispatcher.pump(); assert.equal((await head(f)).delivery?.state, 'completed', 'the paired observer may catch up without another send'); }
    } finally { await f.closeAll(); }
  }
  for (const mode of ['valid', 'invalid', 'disabled'] as const) {
    const invalid = mode === 'invalid', disabled = mode === 'disabled';
    const f = await fixture(!disabled);
    try {
      await start(f); const child = await f.start();
      const request = { ...qaPending().request, id: 'next-request' }, turnId = f.packet.token.turnId;
      f.hooks.event({ kind: 'qa-request-candidate', turnId, requestId: request.id, request, canonical: invalid ? '{}' : qaMetadataJson(request) });
      terminal(f.hooks); f.finish({ kind: 'done' }); await Promise.resolve(); await child.exit();
      const bind = f.sessions.qa!.bind!, cap = f.sessions.qa!;
      cap.bind = async context => { const port = await bind(context); return { ...port, async commitHost(command) {
        assert.equal(f.b.acknowledge(f.next.seq, f.claim), undefined, 'old/new barrier stays closed before canonical IO');
        const saved = await port.commitHost(command);
        assert.equal(f.b.acknowledge(f.next.seq, f.claim), undefined, 'old/new barrier stays closed after canonical IO'); return saved;
      } }; };
      for (let i = 0; i < 4; i++) await f.dispatcher.pump(); cap.bind = bind;
      assert.equal((await head(f)).delivery?.state, 'completed'); assert.equal(f.b.acknowledge(f.next.seq, f.claim), undefined); assert.equal(f.calls, 1);
      if (!invalid && !disabled) {
        const gate = f.a.qa!.read('chat'); assert.equal(gate?.stage, 'pending'); assert.equal(gate?.identity?.originTurnId, turnId);
        assert.equal(f.a.snapshot(1000).internalLeases?.length, 0);
        f.hooks.event({ kind: 'done', turnId, ok: true, sessionId: 'actual-native' }); await f.dispatcher.pump();
        assert.deepEqual(f.a.qa!.read('chat')?.identity, gate.identity, 'late old completion cannot clear the next group');
      } else {
        assert.equal(f.a.qa!.read('chat')?.stage, 'needs-attention');
        assert.equal((await f.sessions.qa!.inspect!({ repoKey: f.identity.repoKey, sessionId: 'chat' })).records.length, 1, 'invalid or disabled authoring retains staging without a second canonical question');
        const discarded = await f.a.qaDiscard!.discard({ sessionId: 'chat', epoch: f.packet.token.epoch, continuationKey: f.key, originTurnId: turnId }, cap);
        assert.equal(discarded.kind, 'discarded'); await f.dispatcher.pump(); assert.ok(f.b.acknowledge(f.next.seq, f.claim));
      }
    } finally { await f.closeAll(); }
  }
});
}

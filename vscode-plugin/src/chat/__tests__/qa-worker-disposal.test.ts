import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { qaOutcomeFixture } from './qa-outcome-fixture.js';
import { runNativeQualificationFile } from './qa-native-qualification-harness.js';
import { createSessionQueueWorker } from '../chat-queue-worker.js';
import type { QueuedTurnRunner } from '../chat-queue-worker.js';
import type { TurnOutcome } from '../chat-queue-store.js';
import type { QaProducerHooks } from '../qa-producer-coordinator.js';
import type { QaDispatchReservation } from '../qa-dispatch-ledger.js';
import { captureQaNativeChild, qaNativeChildReceipt, qaNativeChildStatus } from '../qa-native-child.js';
import { readQaHeadObservation } from '../qa-queue-outcomes.js';
import { waitForSessionFileLock } from '../session-file-lock.js';

const titles = [
  'disposed worker completes accepted native delivery before replacement FIFO resumes',
  'disposed worker retains failed delivery barriers without replay',
  'disposed worker retains completion through held or uncertain publication',
  'disposed dispatcher cannot claim after an asynchronous head inspection',
];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const { result, closure } = runNativeQualificationFile(fileURLToPath(import.meta.url), title);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(closure?.waitpidECHILD, true); assert.equal(closure?.rootExitCode, 0);
  });
} else {
  async function fixture(publication: 'normal' | 'held' | 'uncertain' = 'normal') {
    const f = await qaOutcomeFixture();
    let resolve!: (outcome: TurnOutcome) => void, release!: () => void;
    const result = new Promise<TurnOutcome>(r => { resolve = r; });
    const hold = new Promise<void>(r => { release = r; });
    let hooks: QaProducerHooks | undefined, packet: QaDispatchReservation | undefined;
    let calls = 0, ordinaryCalls = 0, held = false;
    const bind = f.sessions.qa!.bind!;
    f.sessions.qa!.bind = async context => {
      const port = await bind(context);
      return { ...port, async commitHost(command) {
        const completed = command.kind === 'delivery-transition' && command.next.state === 'completed';
        if (completed && publication === 'held') { held = true; await hold; }
        const saved = await port.commitHost(command);
        if (completed && publication === 'uncertain') throw Error('Injected post-publication observer failure');
        return saved;
      } };
    };
    const callbacks = new Map<number, () => void>(); let sequence = 0;
    const timers = {
      setTimeout(fn: () => void, _ms: number) { const id = ++sequence; callbacks.set(id, fn); return id; },
      clearTimeout(id: unknown) { callbacks.delete(Number(id)); },
    };
    const runner: QueuedTurnRunner = {
      async run() { ordinaryCalls++; return { kind: 'done' }; },
      runQa(p, h) { packet = p; hooks = h; calls++; return result; },
    };
    const make = () => createSessionQueueWorker({ store: f.a, claim: f.claim, runner, now: () => 1000, timers,
      qaAdmission: { intent: () => undefined, capability: f.sessions.qa! } });
    const first = make(); let second: ReturnType<typeof make> | undefined;
    let child: ReturnType<typeof spawn> | undefined, closed: Promise<unknown> | undefined;
    const cycle = async (count = 1) => {
      for (let i = 0; i < count; i++) {
        const work = [...callbacks.values()]; callbacks.clear(); for (const fn of work) fn();
        await new Promise(r => setTimeout(r, 10));
      }
    };
    const until = async (check: () => boolean | Promise<boolean>) => {
      for (let i = 0; i < 100; i++) { if (await check()) return; await cycle(); }
      assert.fail('disposal reconciliation did not reach its required state');
    };
    const record = async () => readQaHeadObservation(await f.observe())!.record!;
    return { ...f, first, cycle, until, record, release,
      get calls() { return calls; }, get ordinaryCalls() { return ordinaryCalls; }, get held() { return held; },
      async start() {
        await until(() => !!hooks); assert.ok(hooks && packet); assert.equal(calls, 1);
        assert.equal(hooks.shouldSpawn(packet.token.turnId), true);
        child = spawn(process.execPath, ['-e', "process.stdout.write('ready');process.stdin.once('data',()=>process.exit(0))"], { detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
        closed = once(child, 'close'); await once(child.stdout!, 'data');
        const native = captureQaNativeChild(child, true, { sessionId: 'chat', turnId: packet.token.turnId, generation: 1, offset: 0 }); assert.ok(native);
        const receipt = qaNativeChildReceipt(native)!;
        hooks.spawn({ qaChild: native, pid: receipt.pid, startedAt: receipt.startedAt, exited: closed.then(() => {}) });
        await until(async () => (await record()).delivery?.state === 'running');
        assert.ok(first.submit({ sessionId: 'chat', text: 'queued correction', origin: 'typed', attachments: [] }).ok);
        return { async finish(ok: boolean) {
          hooks!.event({ kind: 'done', turnId: packet!.token.turnId, ok, sessionId: 'actual-native' });
          child!.stdin!.end('exit'); await closed; assert.equal(qaNativeChildStatus(native), 'departed');
          resolve(ok ? { kind: 'done' } : { kind: 'failed', error: 'native failure', acted: true });
        } };
      },
      replace() { second = make(); return second; },
      async closeAll() {
        release(); first.dispose(); second?.dispose();
        if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
        await closed; resolve({ kind: 'failed', error: 'fixture cleanup', acted: true });
        await cycle(10); callbacks.clear(); f.close();
      },
    };
  }
  test(titles[0]!, async () => {
    const f = await fixture();
    try {
      const child = await f.start(), terminal = (await f.record()).terminal;
      f.first.dispose(); await child.finish(true);
      await f.until(async () => (await f.record()).delivery?.state === 'completed');
      assert.deepEqual((await f.record()).terminal, terminal); assert.equal(f.ordinaryCalls, 0);
      // File publication and protected queue reconciliation are separate durable
      // boundaries. Seeing the completed head does not mean SQL already settled.
      await f.until(() => f.a.qa!.read('chat') === undefined && f.a.snapshot(1000).internalLeases?.length === 0);
      assert.equal(f.a.qa!.read('chat'), undefined); assert.equal(f.a.snapshot(1000).internalLeases?.length, 0);
      f.replace(); await f.until(() => f.ordinaryCalls === 1); assert.equal(f.calls, 1);
    } finally { await f.closeAll(); }
  });
  test(titles[1]!, async () => {
    const f = await fixture();
    try {
      const child = await f.start(); f.first.dispose(); await child.finish(false);
      await f.until(async () => (await f.record()).delivery?.state === 'blocked');
      await f.until(() => f.a.snapshot(1000).internalLeases?.length === 0);
      assert.equal(f.a.qa!.read('chat')?.stage, 'needs-attention');
      assert.equal(f.a.snapshot(1000).internalLeases?.length, 0);
      f.replace(); await f.cycle(10); assert.equal(f.ordinaryCalls, 0); assert.equal(f.calls, 1);
    } finally { await f.closeAll(); }
  });
  test(titles[2]!, async () => {
    for (const mode of ['held', 'uncertain'] as const) {
      const f = await fixture(mode);
      try {
        const child = await f.start(); f.first.dispose(); await child.finish(true);
        if (mode === 'held') {
          await f.until(() => f.held); await f.cycle(5);
          assert.equal((await f.record()).delivery?.state, 'running'); assert.equal(f.ordinaryCalls, 0);
          assert.equal(f.a.snapshot(1000).internalLeases?.length, 1); f.release();
        }
        await f.until(async () => (await f.record()).delivery?.state === 'completed');
        await f.until(() => f.a.snapshot(1000).internalLeases?.length === 0);
        f.replace(); await f.until(() => f.ordinaryCalls === 1); assert.equal(f.calls, 1);
      } finally { await f.closeAll(); }
    }
  });
  test(titles[3]!, async () => {
    const f = await fixture();
    const unlock = await waitForSessionFileLock(join(f.home, 'chat-file-locks'), f.localRoot, 'chat'); assert.ok(unlock);
    try {
      await f.cycle(3); assert.equal(f.calls, 0); f.first.dispose(); unlock(); await f.cycle(10);
      assert.equal(f.calls, 0); assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM qa_attempts').get()?.['n'], 0);
      assert.equal(f.a.snapshot(1000).internalLeases?.length, 0);
    } finally { unlock(); await f.closeAll(); }
  });
}

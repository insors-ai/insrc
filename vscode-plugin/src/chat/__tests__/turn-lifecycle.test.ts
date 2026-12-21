/**
 * Story E202610108ca7382b:S001 — the chat turn lifecycle (turn-lifecycle.ts), without a panel.
 *
 * Memory session locks, a scripted StreamAdapter whose turns the test feeds event by event (each
 * turn reports a fake CLI process through onSpawn), an in-memory store and a recording sink.
 *
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/turn-lifecycle.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTurnLifecycle, CURSOR_SAVE_MS, trySaveSession, type FollowSink, type TurnLifecycle, type TurnSink } from '../turn-lifecycle.js';
import { createMemorySessionLocks, type SessionLocks } from '../session-lock.js';
import type { ProviderRegistry, ResumeRequest, RunOptions, StreamAdapter, TurnProcess, TurnRequest } from '../cli-adapter.js';
import type { ChatSession, LiveTurn } from '../session-store.js';
import type { TurnEvent } from '../stream-events.js';
import { fakeLiveProc, tick, waitFor, type FakeLiveProc } from './fixtures.js';
import { formatOwnerIdentity, processAliveCheck } from '../chat-queue-setup.js';

/** An event channel the test pushes into and a turn reads from. */
interface Feed {
  push(ev: TurnEvent): void;
  end(): void;
  next(): Promise<IteratorResult<TurnEvent>>;
}
function feed(): Feed {
  const queue: TurnEvent[] = [];
  let ended = false;
  let wake: (() => void) | undefined;
  return {
    push(ev) {
      queue.push(ev);
      wake?.();
    },
    end() {
      ended = true;
      wake?.();
    },
    async next() {
      for (;;) {
        const ev = queue.shift();
        if (ev !== undefined) return { done: false, value: ev };
        if (ended) return { done: true, value: undefined };
        await new Promise<void>((r) => (wake = r));
        wake = undefined;
      }
    },
  };
}

type Proc = FakeLiveProc & { cursor?: TurnProcess['cursor'] };
interface Resume {
  readonly req: ResumeRequest;
  readonly proc: Proc;
  readonly feed: Feed;
  /** E202611031bd72813:S001 t5: report decoder progress to the follow's onDecoderState. */
  readonly decoderState?: ((ds: { selectionSeq: number; selectionBuffer: string }) => void) | undefined;
}
interface Run {
  readonly turnId: string;
  readonly proc: Proc;
  readonly feed: Feed;
  readonly req: TurnRequest;
}

/**
 * Each run starts a fake CLI process (with a session-file cursor unless `pipe`), then yields what
 * the test feeds; the turn's output ends when its process exits.
 */
function scriptedAdapter(opts: { pipe?: boolean; noSpawn?: boolean; cancelThrows?: boolean; stopThrows?: boolean; resumeThrows?: boolean } = {}): {
  adapter: StreamAdapter;
  runs: Run[];
  cancels: string[];
  resumes: Resume[];
} {
  const runs: Run[] = [];
  const cancels: string[] = [];
  const resumes: Resume[] = [];
  const adapter: StreamAdapter = {
    async *run(req: TurnRequest, o?: RunOptions): AsyncIterable<TurnEvent> {
      const turnId = `t${runs.length + 1}`;
      const proc: Proc = fakeLiveProc(1000 + runs.length + 1);
      if (opts.pipe !== true) proc.cursor = { sessionId: o?.sessionId ?? '', turnId, generation: 1, offset: 0 };
      if (opts.stopThrows === true) {
        proc.stop = async () => {
          proc.signals.push('stop');
          throw new Error('not signalable');
        };
      }
      const f = feed();
      void proc.exit.then(() => f.end());
      runs.push({ turnId, proc, feed: f, req });
      if (opts.noSpawn !== true) o?.onSpawn?.(proc);
      let offset = 0;
      for (;;) {
        const r = await f.next();
        if (r.done === true) return;
        yield r.value;
        offset += 10;
        o?.onProgress?.({ sessionId: o.sessionId ?? '', turnId, generation: 1, offset });
      }
    },
    async *resume(req, o): AsyncIterable<TurnEvent> {
      if (opts.resumeThrows === true) throw new Error('segment unreadable');
      const proc: Proc = fakeLiveProc(2000 + resumes.length + 1);
      const f = feed();
      void proc.exit.then(() => f.end());
      o?.signal?.addEventListener('abort', () => f.end());
      resumes.push({ req, proc, feed: f, decoderState: (ds) => o?.onDecoderState?.(ds) });
      o?.onAttach?.(proc);
      let offset = req.cursor.offset;
      for (;;) {
        const r = await f.next();
        if (r.done === true) return;
        yield r.value;
        offset += 10;
        o?.onProgress?.({ ...req.cursor, offset });
      }
    },
    cancel: async (turnId) => {
      cancels.push(turnId);
      if (opts.cancelThrows === true) throw new Error('provider gone');
    },
    decide: () => ({ delivered: true }),
    capabilities: { resume: true },
  };
  return { adapter, runs, cancels, resumes };
}

function registry(adapter: StreamAdapter): ProviderRegistry {
  return { get: () => adapter, available: ['claude'] };
}

/** A sink that records what it was told, in order. */
function recSink(over: Partial<TurnSink> = {}): { sink: TurnSink; calls: string[] } {
  const calls: string[] = [];
  const sink: TurnSink = {
    onWaiting: () => calls.push('waiting'),
    beforeRun: async () => {
      calls.push('beforeRun');
    },
    onEvent: (ev) => calls.push(`event:${ev.kind}`),
    onTerminal: (ev) => calls.push(`terminal:${ev.kind}`),
    onError: (message, turnId) => calls.push(`error:${message}|${turnId}`),
    ...over,
  };
  return { sink, calls };
}

interface Harness {
  readonly lc: TurnLifecycle;
  readonly session: ChatSession;
  /** liveTurn as it was at each save. */
  readonly saves: Array<LiveTurn | undefined>;
  open: boolean;
}
function harness(o: { providers: ProviderRegistry; locks?: SessionLocks; isAlive?: (pid: number, startedAt?: number, identity?: string) => boolean; warnings?: string[]; hostStartedAt?: string }): Harness {
  const saves: Array<LiveTurn | undefined> = [];
  const h: Harness = {
    open: true,
    saves,
    session: { id: 'sess-1', provider: 'claude', createdAt: 't', title: '', editMode: 'auto', transcript: [] },
    lc: undefined as unknown as TurnLifecycle,
  };
  (h as { lc: TurnLifecycle }).lc = createTurnLifecycle({
    providers: o.providers,
    store: { save: (s) => void saves.push(s.liveTurn === undefined ? undefined : { ...s.liveTurn }) },
    locks: o.locks ?? createMemorySessionLocks({ graceMs: 50 }),
    lockTimeoutMs: () => 60_000,
    hostPid: 7,
    ...(o.hostStartedAt !== undefined ? { hostStartedAt: o.hostStartedAt } : {}),
    processStartTime: (pid) => pid + 1,
    isAlive: o.isAlive ?? (() => true),
    isOpen: () => h.open,
    logger: { warn: (m) => void o.warnings?.push(m), error: () => {} },
  });
  return h;
}

const REQ: TurnRequest = { provider: 'claude', prompt: 'hi', cwd: '/' };
const delta = (turnId: string, text = 'x'): TurnEvent => ({ kind: 'assistant-delta', turnId, text });
const done = (turnId: string, sessionId?: string): TurnEvent => ({ kind: 'done', turnId, ok: true, ...(sessionId !== undefined ? { sessionId } : {}) });

test('start waits for the session lease, reports waiting, runs, and releases the lease when the process exits', async () => {
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  const a = recSink();
  const first = h.lc.start(h.session, REQ, a.sink);
  await waitFor(() => runs.length === 1);
  runs[0]!.feed.push(delta('t1'));
  runs[0]!.feed.push(done('t1'));
  await first;
  assert.deepEqual(a.calls, ['beforeRun', 'event:assistant-delta', 'event:done', 'terminal:done']);
  assert.equal(runs[0]!.proc.exited(), false, 'the CLI keeps running after its answer');

  const b = recSink();
  const second = h.lc.start(h.session, REQ, b.sink);
  await waitFor(() => b.calls.includes('waiting'));
  await tick(20);
  assert.equal(runs.length, 1, 'the second turn waits while the first process is alive (the lease is not released at done)');
  assert.deepEqual(runs[0]!.proc.signals, [], 'the first process is not stopped');

  runs[0]!.proc.exitNow();
  await waitFor(() => runs.length === 2);
  runs[1]!.feed.push(done('t2'));
  await second;
  assert.deepEqual(b.calls, ['waiting', 'beforeRun', 'event:done', 'terminal:done']);
});

// Epic E20261014613abdb3 Story S001: the newest message no longer wins. (Was: 'a second start
// drops a turn still waiting for its lease'.)
test('a start made while another waits for its lease runs after it instead of dropping it', async () => {
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  const first = h.lc.start(h.session, { ...REQ, prompt: 'first' }, recSink().sink);
  await waitFor(() => runs.length === 1);
  runs[0]!.feed.push(done('t1'));
  await first;

  const b = recSink();
  const second = h.lc.start(h.session, { ...REQ, prompt: 'second' }, b.sink);
  await waitFor(() => b.calls.includes('waiting'));
  const c = recSink();
  const third = h.lc.start(h.session, { ...REQ, prompt: 'third' }, c.sink);
  assert.deepEqual(c.calls, ['waiting'], 'the third waits behind the second');

  runs[0]!.proc.exitNow();
  await waitFor(() => runs.length === 2);
  assert.equal(runs[1]!.req.prompt, 'second', 'the second was not dropped');
  runs[1]!.feed.push(done('t2'));
  await second;
  assert.deepEqual(b.calls, ['waiting', 'beforeRun', 'event:done', 'terminal:done']);
  runs[1]!.proc.exitNow();
  await waitFor(() => runs.length === 3);
  assert.equal(runs[2]!.req.prompt, 'third');
  runs[2]!.feed.push(done('t3'));
  await third;
  // It waited twice: behind the second turn, then for the session lease while the second's process ran.
  assert.deepEqual(c.calls, ['waiting', 'waiting', 'beforeRun', 'event:done', 'terminal:done']);
  runs[2]!.proc.exitNow();
});

// Epic E20261014613abdb3 Story S001: a later start no longer silences the turn being read. (Was:
// 'a superseded turn reports nothing, reads to its end and clears its cursor'.)
test('a turn being read when another start is made keeps reporting to its end and clears its cursor', async () => {
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  const a = recSink();
  const first = h.lc.start(h.session, REQ, a.sink);
  await waitFor(() => runs.length === 1);
  runs[0]!.feed.push(delta('t1'));
  await waitFor(() => a.calls.includes('event:assistant-delta'));
  assert.equal(h.session.liveTurn?.cursor.turnId, 't1');

  const b = recSink();
  const second = h.lc.start(h.session, REQ, b.sink); // waits for the first turn
  await waitFor(() => b.calls.includes('waiting'));
  runs[0]!.feed.push(delta('t1', 'late'));
  runs[0]!.feed.push(done('t1'));
  await first;
  assert.deepEqual(a.calls, ['beforeRun', 'event:assistant-delta', 'event:assistant-delta', 'event:done', 'terminal:done'], 'the first turn reports to its end');
  assert.equal(h.session.liveTurn, undefined, "the first turn's cursor is cleared at its terminal event");
  runs[0]!.proc.exitNow();
  await waitFor(() => runs.length === 2);
  runs[1]!.feed.push(done('t2'));
  await second;
  runs[1]!.proc.exitNow();
});

test('a lease granted after the turn stopped being current is released', async () => {
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  const first = h.lc.start(h.session, REQ, recSink().sink);
  await waitFor(() => runs.length === 1);
  runs[0]!.feed.push(done('t1'));
  await first;

  const b = recSink();
  const second = h.lc.start(h.session, REQ, b.sink);
  await waitFor(() => b.calls.includes('waiting'));
  h.lc.invalidate(); // a chat switch: the waiting turn is no longer current
  runs[0]!.proc.exitNow();
  await Promise.race([second, tick(100)]);
  assert.equal(runs.length, 1, 'the no-longer-current turn did not run');
  assert.deepEqual(b.calls, ['waiting']);

  const c = recSink();
  const third = h.lc.start(h.session, REQ, c.sink);
  await waitFor(() => runs.length === 2);
  assert.ok(!c.calls.includes('waiting'), 'the released lease is free at once');
  runs[1]!.feed.push(done('t2'));
  await third;
  runs[1]!.proc.exitNow();
});

test('a lock failure and a missing adapter are reported through onError', async () => {
  const locks: SessionLocks = { acquire: async () => Promise.reject(new Error('disk full')) };
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter), locks });
  const a = recSink();
  await h.lc.start(h.session, REQ, a.sink);
  assert.deepEqual(a.calls, ['error:could not lock chat session: disk full|none']);
  assert.equal(runs.length, 0);

  const noAdapter: ProviderRegistry = {
    get: () => {
      throw new Error('not installed');
    },
    available: [],
  };
  const h2 = harness({ providers: noAdapter });
  const b = recSink();
  await h2.lc.start(h2.session, REQ, b.sink);
  assert.deepEqual(b.calls, ['error:no adapter for provider claude|none']);
});

test('a beforeRun failure is reported, the session saved and the lease released', async () => {
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  const a = recSink({
    beforeRun: async () => {
      throw new Error('baseline failed');
    },
  });
  await h.lc.start(h.session, REQ, a.sink);
  assert.deepEqual(a.calls, ['error:baseline failed|none']);
  assert.equal(h.saves.length, 1, 'the session is saved after the error');
  assert.equal(runs.length, 0, 'no CLI started');

  // The lease was released: a turn whose adapter never attaches a process does not wait either.
  const { adapter: noSpawn, runs: noSpawnRuns } = scriptedAdapter({ noSpawn: true });
  const h3 = harness({ providers: registry(noSpawn) });
  const b = recSink();
  const p = h3.lc.start(h3.session, REQ, b.sink);
  await waitFor(() => noSpawnRuns.length === 1);
  noSpawnRuns[0]!.feed.push(done('t1'));
  await p;
  const c = recSink();
  const q = h3.lc.start(h3.session, REQ, c.sink);
  await waitFor(() => noSpawnRuns.length === 2);
  assert.ok(!c.calls.includes('waiting'), 'a turn that attached no process released its lease on return');
  noSpawnRuns[1]!.feed.push(done('t2'));
  await q;

  const d = recSink();
  const r = h.lc.start(h.session, REQ, d.sink);
  await waitFor(() => runs.length === 1);
  assert.ok(!d.calls.includes('waiting'), 'the lease of the failed turn was released');
  runs[0]!.feed.push(done('t1'));
  await r;
  runs[0]!.proc.exitNow();
});

test('the cursor is saved on spawn, throttled on progress and cleared before onTerminal', async () => {
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  let atTerminal: { liveTurn: LiveTurn | undefined; nativeSessionId: string | undefined } | undefined;
  const a = recSink({
    onTerminal: () => {
      atTerminal = { liveTurn: h.session.liveTurn, nativeSessionId: h.session.nativeSessionId };
    },
  });
  const p = h.lc.start(h.session, REQ, a.sink);
  await waitFor(() => runs.length === 1);
  assert.deepEqual(h.saves, [{ cursor: { turnId: 't1', generation: 1, offset: 0 }, ownerHostPid: 7, pid: 1001, startedAt: 1002, transcriptLen: 0, turnStartLen: 0 }], 'saved at spawn, owned by this host, stamped with the transcript lengths');

  for (let i = 0; i < 5; i++) runs[0]!.feed.push(delta('t1'));
  await waitFor(() => h.session.liveTurn?.cursor.offset === 50);
  assert.equal(h.saves.length, 1, `progress within ${CURSOR_SAVE_MS} ms of the last save is not saved again`);
  await tick(CURSOR_SAVE_MS + 20);
  runs[0]!.feed.push(delta('t1'));
  await waitFor(() => h.saves.length === 2);
  assert.equal(h.saves[1]?.cursor.offset, 60, 'progress after the throttle window is saved');

  runs[0]!.feed.push(done('t1', 'native-9'));
  await p;
  assert.deepEqual(atTerminal, { liveTurn: undefined, nativeSessionId: 'native-9' }, 'cursor cleared and nativeSessionId set before onTerminal');
  runs[0]!.proc.exitNow();
});

test('invalidate and a closed panel suppress all sink calls; live names the turn being read', async () => {
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  const a = recSink();
  const p = h.lc.start(h.session, REQ, a.sink);
  await waitFor(() => runs.length === 1);
  assert.equal(h.lc.live, undefined, 'no live turn before its first event');
  runs[0]!.feed.push(delta('t1'));
  await waitFor(() => a.calls.includes('event:assistant-delta'));
  assert.deepEqual(h.lc.live, { provider: 'claude', turnId: 't1' });

  h.lc.invalidate();
  runs[0]!.feed.push(delta('t1'));
  runs[0]!.feed.push(done('t1'));
  await p;
  assert.deepEqual(a.calls, ['beforeRun', 'event:assistant-delta'], 'nothing is reported after invalidate');

  // A closed panel: a turn queued behind t1's live process is not told it waits, and once the
  // lease comes it is released without running.
  h.open = false;
  const b = recSink();
  const q = h.lc.start(h.session, REQ, b.sink);
  await tick(20);
  runs[0]!.proc.exitNow();
  await q;
  assert.deepEqual(b.calls, [], 'a closed panel is told nothing');
  assert.equal(runs.length, 1, 'nothing runs for a closed panel');
});

test('a panel closed while a turn is read is told nothing more', async () => {
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  const a = recSink();
  const p = h.lc.start(h.session, REQ, a.sink);
  await waitFor(() => runs.length === 1);
  h.open = false;
  runs[0]!.feed.push(delta('t1'));
  runs[0]!.feed.push(done('t1'));
  await p;
  assert.deepEqual(a.calls, ['beforeRun']);
  assert.equal(h.session.liveTurn, undefined, 'its cursor is still cleared at the terminal event');
  runs[0]!.proc.exitNow();
});

test('stop cancels the provider turn and stops the live process; idempotent with nothing running', async () => {
  const { adapter, runs, cancels } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  const a = recSink();
  const p = h.lc.start(h.session, REQ, a.sink);
  await waitFor(() => runs.length === 1);
  runs[0]!.feed.push(delta('t1'));
  await waitFor(() => h.lc.live !== undefined);
  await h.lc.stop();
  assert.deepEqual(cancels, ['t1'], "the provider's turn is cancelled");
  assert.deepEqual(runs[0]!.proc.signals, ['SIGTERM']);
  assert.equal(runs[0]!.proc.exited(), true, 'stop resolves once the process has exited');
  assert.equal(h.lc.live, undefined);
  await p;

  await h.lc.stop(); // nothing running now
  const idle = harness({ providers: registry(scriptedAdapter().adapter) });
  await idle.lc.stop();
  assert.equal(idle.lc.live, undefined);
});

test('stop and detach drop a turn waiting for its lease', async () => {
  for (const end of ['stop', 'detach'] as const) {
    const { adapter, runs } = scriptedAdapter();
    const h = harness({ providers: registry(adapter) });
    const first = h.lc.start(h.session, REQ, recSink().sink);
    await waitFor(() => runs.length === 1);
    runs[0]!.feed.push(done('t1'));
    await first; // its process keeps running after the answer
    const b = recSink();
    const second = h.lc.start(h.session, REQ, b.sink);
    await waitFor(() => b.calls.includes('waiting'));
    await h.lc[end]();
    await second;
    await tick(20);
    assert.deepEqual(b.calls, ['waiting'], `${end}: the waiting turn is dropped silently`);
    assert.equal(runs.length, 1, `${end}: the waiting turn never runs`);
    runs[0]!.proc.exitNow();
  }

  // Detaching from a session-file turn that is still being read drops a turn queued behind it too.
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  void h.lc.start(h.session, REQ, recSink().sink);
  await waitFor(() => runs.length === 1);
  runs[0]!.feed.push(delta('t1'));
  await waitFor(() => h.lc.live !== undefined);
  const b = recSink();
  const second = h.lc.start(h.session, REQ, b.sink);
  await waitFor(() => b.calls.includes('waiting'));
  await h.lc.detach();
  await Promise.race([second, tick(50)]);
  runs[0]!.proc.exitNow();
  await tick(20);
  assert.deepEqual(b.calls, ['waiting'], 'detach from a reading turn: the waiting turn is dropped');
  assert.equal(runs.length, 1);
});

test('detach leaves a session-file turn running with its cursor saved and stops a pipe turn', async () => {
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  const a = recSink();
  const p = h.lc.start(h.session, REQ, a.sink);
  await waitFor(() => runs.length === 1);
  runs[0]!.feed.push(delta('t1'));
  await waitFor(() => h.lc.live !== undefined);
  const savesBefore = h.saves.length;
  await h.lc.detach();
  assert.deepEqual(runs[0]!.proc.signals, [], 'the session-file turn keeps running');
  assert.equal(h.lc.live, undefined);
  assert.ok(h.saves.length > savesBefore, 'the cursor is saved at detach');
  assert.deepEqual(h.saves.at(-1)?.cursor, { turnId: 't1', generation: 1, offset: 10 });
  assert.equal(h.session.liveTurn?.cursor.turnId, 't1', 'the cursor stays saved for a later follow');
  runs[0]!.feed.push(delta('t1'));
  await p; // the read in flight at detach ends with the next line, unreported
  assert.deepEqual(a.calls, ['beforeRun', 'event:assistant-delta'], 'nothing is reported after detach');

  // The lease stays with the running process: the next turn waits for it.
  const b = recSink();
  const q = h.lc.start(h.session, REQ, b.sink);
  await waitFor(() => b.calls.includes('waiting'));
  runs[0]!.proc.exitNow();
  await waitFor(() => runs.length === 2);
  runs[1]!.feed.push(done('t2'));
  await q;
  runs[1]!.proc.exitNow();

  // A pipe turn cannot be resumed: detach stops it.
  const pipe = scriptedAdapter({ pipe: true });
  const h2 = harness({ providers: registry(pipe.adapter) });
  const r = h2.lc.start(h2.session, REQ, recSink().sink);
  await waitFor(() => pipe.runs.length === 1);
  pipe.runs[0]!.feed.push(delta('t1'));
  await waitFor(() => h2.lc.live !== undefined);
  await h2.lc.detach();
  await r;
  assert.deepEqual(pipe.runs[0]!.proc.signals, ['SIGTERM'], 'the pipe turn is stopped');
  assert.equal(pipe.runs[0]!.proc.exited(), true);
  assert.deepEqual(pipe.cancels, ['t1']);
});

test('stop continues past a failing cancel or process stop', async () => {
  const { adapter, runs, cancels } = scriptedAdapter({ cancelThrows: true, stopThrows: true });
  const h = harness({ providers: registry(adapter) });
  const p = h.lc.start(h.session, REQ, recSink().sink);
  await waitFor(() => runs.length === 1);
  runs[0]!.feed.push(delta('t1'));
  await waitFor(() => h.lc.live !== undefined);
  await h.lc.stop(); // never rejects
  assert.deepEqual(cancels, ['t1'], 'cancel was tried');
  assert.deepEqual(runs[0]!.proc.signals, ['stop'], 'the process stop was still tried after cancel failed');
  assert.equal(h.lc.live, undefined);
  runs[0]!.proc.exitNow();
  await p;
});

/** A follow sink recording events, and the session's cursor as it was at onEnd. */
function followSink(h: Harness): { sink: FollowSink; calls: string[]; cursorAtEnd: Array<LiveTurn | undefined> } {
  const calls: string[] = [];
  const cursorAtEnd: Array<LiveTurn | undefined> = [];
  return {
    calls,
    cursorAtEnd,
    sink: {
      onEvent: (ev) => calls.push(`event:${ev.kind}`),
      onEnd: (outcome) => {
        calls.push(outcome === 'failed' ? 'end:failed' : 'end');
        cursorAtEnd.push(h.session.liveTurn);
      },
    },
  };
}
const savedTurn = (ownerHostPid: number): LiveTurn => ({ cursor: { turnId: 'old', generation: 2, offset: 100 }, ownerHostPid, pid: 900, startedAt: 5 });

test('follow skips a running turn, a turn already followed and a turn owned by a live host', async () => {
  // No saved turn.
  const none = scriptedAdapter();
  const h0 = harness({ providers: registry(none.adapter) });
  h0.lc.follow(h0.session, followSink(h0).sink);
  // Owned by another extension host that is still alive.
  const other = scriptedAdapter();
  const h1 = harness({ providers: registry(other.adapter), isAlive: (pid) => pid === 99 });
  h1.session.liveTurn = savedTurn(99);
  h1.lc.follow(h1.session, followSink(h1).sink);
  await tick(10);
  assert.equal(none.resumes.length, 0, 'no saved turn: nothing to follow');
  assert.equal(other.resumes.length, 0, "another live window's turn is not followed");
  assert.equal(h1.session.liveTurn?.ownerHostPid, 99, 'ownership is not taken from a live host');

  // Already followed: a second follow of the same session does not resume it again.
  const twice = scriptedAdapter();
  const h2 = harness({ providers: registry(twice.adapter), isAlive: () => false });
  h2.session.liveTurn = savedTurn(99);
  h2.lc.follow(h2.session, followSink(h2).sink);
  h2.lc.follow(h2.session, followSink(h2).sink);
  await waitFor(() => twice.resumes.length === 1);
  await tick(10);
  assert.equal(twice.resumes.length, 1, 'a session already followed is not followed twice');
  await h2.lc.stop();

  // A turn this host is running live is read by start, not followed.
  const live = scriptedAdapter();
  const h3 = harness({ providers: registry(live.adapter) });
  const p = h3.lc.start(h3.session, REQ, recSink().sink);
  await waitFor(() => live.runs.length === 1);
  assert.equal(h3.session.liveTurn?.cursor.turnId, 't1');
  h3.lc.follow(h3.session, followSink(h3).sink);
  await tick(10);
  assert.equal(live.resumes.length, 0, 'a turn running in this host is not followed');
  live.runs[0]!.feed.push(done('t1'));
  await p;
  live.runs[0]!.proc.exitNow();
});

test('follow takes ownership from a dead host, reports every event, clears the cursor and calls onEnd', async () => {
  const { adapter, resumes } = scriptedAdapter();
  const h = harness({ providers: registry(adapter), isAlive: () => false });
  h.session.liveTurn = savedTurn(99);
  const f = followSink(h);
  h.lc.follow(h.session, f.sink);
  await waitFor(() => resumes.length === 1);
  assert.deepEqual(resumes[0]!.req, { cursor: { sessionId: 'sess-1', turnId: 'old', generation: 2, offset: 100 }, pid: 900, startedAt: 5 }, 'resumed from the saved cursor');
  assert.equal(h.saves[0]?.ownerHostPid, 7, 'ownership is taken (and saved) before reading');

  resumes[0]!.feed.push(delta('old'));
  resumes[0]!.feed.push(delta('old'));
  resumes[0]!.feed.push(done('old', 'native-3'));
  await waitFor(() => f.calls.includes('end'));
  assert.deepEqual(f.calls, ['event:assistant-delta', 'event:assistant-delta', 'event:done', 'end']);
  assert.deepEqual(f.cursorAtEnd, [undefined], 'the cursor is cleared before onEnd');
  assert.equal(h.saves.at(-1), undefined, 'and the cleared session saved');
  assert.equal(h.session.nativeSessionId, 'native-3');
});

test('a failing resume keeps the cursor saved', async () => {
  const warnings: string[] = [];
  const { adapter } = scriptedAdapter({ resumeThrows: true });
  const h = harness({ providers: registry(adapter), isAlive: () => false, warnings });
  h.session.liveTurn = savedTurn(99);
  const f = followSink(h);
  h.lc.follow(h.session, f.sink);
  await waitFor(() => warnings.length === 1);
  assert.match(warnings[0]!, /could not resume turn old: segment unreadable/);
  assert.equal(h.session.liveTurn?.cursor.turnId, 'old', 'the cursor stays saved');
  assert.deepEqual(f.calls, ['end:failed'], 'the end is reported as failed');
  // Following has been released: a later follow tries again.
  h.lc.follow(h.session, f.sink);
  await waitFor(() => warnings.length === 2);
});

test("stop ends a followed turn's process; detach leaves it running", async () => {
  const { adapter, resumes } = scriptedAdapter();
  const h = harness({ providers: registry(adapter), isAlive: () => false });
  h.session.liveTurn = savedTurn(99);
  const f = followSink(h);
  h.lc.follow(h.session, f.sink);
  await waitFor(() => resumes.length === 1);
  await h.lc.stop();
  assert.deepEqual(resumes[0]!.proc.signals, ['SIGTERM'], "Stop ends the followed turn's process");
  assert.equal(resumes[0]!.proc.exited(), true);
  await tick(10);
  assert.deepEqual(f.calls, [], 'a stopped follow does not end the turn');

  const d = scriptedAdapter();
  const h2 = harness({ providers: registry(d.adapter), isAlive: () => false });
  h2.session.liveTurn = savedTurn(99);
  const g = followSink(h2);
  h2.lc.follow(h2.session, g.sink);
  await waitFor(() => d.resumes.length === 1);
  await h2.lc.detach();
  await tick(10);
  assert.deepEqual(d.resumes[0]!.proc.signals, [], 'detach leaves the followed process running');
  assert.deepEqual(g.calls, [], 'and does not end the turn');
  assert.equal(h2.session.liveTurn?.ownerHostPid, 0, 'E202611031bd72813:S001 t5: detach orphans the FOLLOWED turn too, so the background observer reconciles it');
  assert.equal(h2.session.liveTurn?.cursor.turnId, 'old', 'its cursor stays saved');
  h2.lc.follow(h2.session, g.sink);
  await waitFor(() => d.resumes.length === 2);
  d.resumes[1]!.proc.exitNow();
  d.resumes[0]!.proc.exitNow();
});

test('unverified resumed Stop preserves the saved cursor and reattaches', async () => {
  const { adapter, resumes } = scriptedAdapter();
  const wrapped: StreamAdapter = {
    ...adapter,
    resume: (req, opts) => adapter.resume(req, {
      ...opts,
      onAttach: (proc) => opts?.onAttach?.({ ...proc, stopVerified: async () => false }),
    }),
  };
  const h = harness({ providers: registry(wrapped), isAlive: () => false });
  h.session.liveTurn = savedTurn(99);
  const sink = followSink(h);
  h.lc.follow(h.session, sink.sink);
  await waitFor(() => resumes.length === 1);
  assert.equal(await h.lc.stop(h.session), false);
  assert.equal(h.lc.busy(), true);
  assert.deepEqual(resumes[0]!.proc.signals, []);
  resumes[0]!.feed.push(delta('old'));
  await waitFor(() => h.session.liveTurn?.cursor.offset === 110);
  await h.lc.detach();
  h.lc.follow(h.session, sink.sink);
  await waitFor(() => resumes.length === 2);
  assert.equal(resumes[1]!.req.cursor.offset, 110);
  await h.lc.detach();
});

test('a detached session-file turn is resumed by follow', async () => {
  const { adapter, runs, resumes } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  const p = h.lc.start(h.session, REQ, recSink().sink);
  await waitFor(() => runs.length === 1);
  runs[0]!.feed.push(delta('t1'));
  await waitFor(() => h.lc.live !== undefined);
  await h.lc.detach();
  runs[0]!.feed.push(delta('t1'));
  await p;

  const f = followSink(h);
  h.lc.follow(h.session, f.sink);
  await waitFor(() => resumes.length === 1);
  assert.deepEqual(resumes[0]!.req.cursor, { sessionId: 'sess-1', turnId: 't1', generation: 1, offset: 10 }, 'followed from where the detach left it');
  assert.equal(resumes[0]!.req.pid, 1001, "the turn's own process");
  resumes[0]!.feed.push(done('t1'));
  await waitFor(() => f.calls.includes('end'));
  assert.equal(h.session.liveTurn, undefined);
  runs[0]!.proc.exitNow();
  resumes[0]!.proc.exitNow();
});

test('trySaveSession logs a failing save and never throws', () => {
  const warnings: string[] = [];
  const session = { id: 'sess-9', provider: 'claude', createdAt: 't', title: '', editMode: 'auto', transcript: [] } as ChatSession;
  const failing = {
    save: () => {
      throw new Error('quota exceeded');
    },
  };
  assert.doesNotThrow(() => trySaveSession(failing, { warn: (m) => warnings.push(m), error: () => {} }, session));
  assert.deepEqual(warnings, ['[chat] session sess-9 not saved: quota exceeded']);
  const saved: string[] = [];
  trySaveSession({ save: (s) => void saved.push(s.id) }, { warn: (m) => warnings.push(m), error: () => {} }, session);
  assert.deepEqual(saved, ['sess-9'], 'a working save is passed through');
  assert.equal(warnings.length, 1);
});

test("a generator whose cleanup throws when the turn finishes it is not an unhandled rejection", async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown): void => void unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const proc = fakeLiveProc(3001);
    const f = feed();
    void proc.exit.then(() => f.end());
    const adapter: StreamAdapter = {
      async *run(_req, o): AsyncIterable<TurnEvent> {
        o?.onSpawn?.(proc);
        try {
          for (;;) {
            const r = await f.next();
            if (r.done === true) return;
            yield r.value;
          }
        } finally {
          // eslint-disable-next-line no-unsafe-finally
          throw new Error('cleanup failed');
        }
      },
      async *resume(): AsyncIterable<TurnEvent> {},
      cancel: async () => {},
      decide: () => ({ delivered: true }),
      capabilities: { resume: true },
    };
    const h = harness({ providers: registry(adapter) });
    const a = recSink();
    const p = h.lc.start(h.session, REQ, a.sink);
    f.push(delta('t1'));
    f.push(done('t1')); // the terminal event: the turn returns the generator while it is parked at a yield
    await p;
    await tick(20);
    assert.deepEqual(a.calls, ['beforeRun', 'event:assistant-delta', 'event:done', 'terminal:done']);
    assert.deepEqual(unhandled, [], 'the rejected return() is handled');
    proc.exitNow();
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

// Epic E20261014613abdb3 Story S001: a start made while the first sets up waits for it and runs
// after it. (Was: 'a turn superseded or stopped while beforeRun runs starts no CLI'.)
test('a start made while beforeRun runs waits for that turn; a turn stopped while beforeRun runs starts no CLI', async () => {
  let releaseA!: () => void;
  const gateA = new Promise<void>((r) => (releaseA = r));
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  const pa = h.lc.start(h.session, { ...REQ, prompt: 'first' }, recSink({ beforeRun: () => gateA }).sink);
  await tick(10); // the first turn holds the lease and is in beforeRun
  const b = recSink();
  const pb = h.lc.start(h.session, { ...REQ, prompt: 'second' }, b.sink);
  await waitFor(() => b.calls.includes('waiting'));
  releaseA();
  await waitFor(() => runs.length === 1);
  assert.equal(runs[0]!.req.prompt, 'first', 'the first turn starts its CLI');
  runs[0]!.feed.push(done('t1'));
  await pa;
  runs[0]!.proc.exitNow();
  await waitFor(() => runs.length === 2);
  assert.equal(runs[1]!.req.prompt, 'second', 'then the second');
  runs[1]!.feed.push(done('t2'));
  await pb;
  runs[1]!.proc.exitNow();

  let releaseC!: () => void;
  const gateC = new Promise<void>((r) => (releaseC = r));
  const c = scriptedAdapter();
  const h2 = harness({ providers: registry(c.adapter) });
  const pc = h2.lc.start(h2.session, REQ, recSink({ beforeRun: () => gateC }).sink);
  await tick(10);
  await h2.lc.stop(); // Stop while the turn sets up
  releaseC();
  await Promise.race([pc, tick(100)]);
  await tick(10);
  assert.equal(c.runs.length, 0, 'a turn stopped during beforeRun starts no CLI');
  const d = recSink();
  const pd = h2.lc.start(h2.session, REQ, d.sink);
  await waitFor(() => c.runs.length === 1);
  assert.ok(!d.calls.includes('waiting'), "the stopped turn's lease was released");
  c.runs[0]!.feed.push(done('t1'));
  await pd;
  c.runs[0]!.proc.exitNow();
});

// Epic E20261014613abdb3 Story S001. (Was: "a superseded turn's end saves its cleared cursor ...".)
test("a turn's end with another start waiting saves its cleared cursor and keeps its native session; Stop drops the waiting start", async () => {
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  const pa = h.lc.start(h.session, REQ, recSink().sink);
  await waitFor(() => runs.length === 1);
  runs[0]!.feed.push(delta('t1'));
  await waitFor(() => h.session.liveTurn?.cursor.offset === 10);
  const b = recSink();
  const pb = h.lc.start(h.session, REQ, b.sink);
  await waitFor(() => b.calls.includes('waiting'));
  runs[0]!.feed.push(done('t1', 'native-A'));
  await pa;
  // The turn is current to its end, so its cursor is cleared as any turn's is (the panel saves it).
  assert.equal(h.session.liveTurn, undefined, 'the cursor is cleared');
  assert.equal(h.session.nativeSessionId, 'native-A');
  await h.lc.stop(); // drops the waiting turn and ends the first process
  await pb;
  assert.equal(runs.length, 1, 'the waiting start never ran');
});

test('a throwing onTerminal is logged, still finishes the generator and is not a turn error', async () => {
  const warnings: string[] = [];
  const proc = fakeLiveProc(3101);
  const f = feed();
  let cleanedUp = false;
  const adapter: StreamAdapter = {
    async *run(_req, o): AsyncIterable<TurnEvent> {
      o?.onSpawn?.(proc);
      try {
        for (;;) {
          const r = await f.next();
          if (r.done === true) return;
          yield r.value;
        }
      } finally {
        cleanedUp = true;
      }
    },
    async *resume(): AsyncIterable<TurnEvent> {},
    cancel: async () => {},
    decide: () => ({ delivered: true }),
    capabilities: { resume: true },
  };
  const h = harness({ providers: registry(adapter), warnings });
  const a = recSink({
    onTerminal: () => {
      throw new Error('history refresh failed');
    },
  });
  const p = h.lc.start(h.session, REQ, a.sink);
  f.push(done('t1'));
  await p;
  await tick(10);
  assert.deepEqual(a.calls, ['beforeRun', 'event:done'], 'a finished turn is not reported as an error');
  assert.equal(cleanedUp, true, "the adapter's generator is finished");
  assert.match(warnings.join('\n'), /after turn t1 ended: history refresh failed/);
  proc.exitNow();
});

test("an aborted follow unwinding late does not drop the next follow's process, so Stop still ends it", async () => {
  const procA = fakeLiveProc(4001);
  const procB = fakeLiveProc(4002);
  let releaseA!: () => void;
  const gateA = new Promise<void>((r) => (releaseA = r));
  const attached: number[] = [];
  const adapter: StreamAdapter = {
    async *run(): AsyncIterable<TurnEvent> {},
    async *resume(req, o): AsyncIterable<TurnEvent> {
      const proc = req.cursor.sessionId === 'A' ? procA : procB;
      o?.onAttach?.(proc);
      attached.push(proc.pid);
      if (proc === procA) {
        await gateA; // A unwinds only when the test lets it, after B attached
        return;
      }
      await proc.exit;
    },
    cancel: async () => {},
    decide: () => ({ delivered: true }),
    capabilities: { resume: true },
  };
  const h = harness({ providers: registry(adapter), isAlive: () => false });
  const sessionA: ChatSession = { ...h.session, id: 'A', liveTurn: savedTurn(99) };
  const sessionB: ChatSession = { ...h.session, id: 'B', liveTurn: savedTurn(99) };
  h.lc.follow(sessionA, followSink(h).sink);
  await waitFor(() => attached.includes(4001));
  await h.lc.detach(); // a chat switch: A is no longer followed (its loop has not unwound yet)
  h.lc.follow(sessionB, followSink(h).sink);
  await waitFor(() => attached.includes(4002));
  releaseA();
  await tick(10);
  await h.lc.stop();
  assert.deepEqual(procB.signals, ['SIGTERM'], "Stop ends the followed session's process");
  assert.deepEqual(procA.signals, [], "the detached session's process is left running");
  procA.exitNow();
});

test("a throwing onEvent is reported and the turn's generator is finished", async () => {
  const proc = fakeLiveProc(3201);
  const f = feed();
  let cleanedUp = false;
  const adapter: StreamAdapter = {
    async *run(_req, o): AsyncIterable<TurnEvent> {
      o?.onSpawn?.(proc);
      try {
        for (;;) {
          const r = await f.next();
          if (r.done === true) return;
          yield r.value;
        }
      } finally {
        cleanedUp = true;
      }
    },
    async *resume(): AsyncIterable<TurnEvent> {},
    cancel: async () => {},
    decide: () => ({ delivered: true }),
    capabilities: { resume: true },
  };
  const h = harness({ providers: registry(adapter) });
  const a = recSink({
    onEvent: () => {
      throw new Error('post failed');
    },
  });
  const p = h.lc.start(h.session, REQ, a.sink);
  f.push(delta('t1'));
  await p;
  await tick(10);
  assert.deepEqual(a.calls, ['beforeRun', 'error:post failed|t1'], 'the failure is reported against the turn');
  assert.equal(cleanedUp, true, 'the abandoned turn has its generator finished');
  proc.exitNow();
});

test('a failing onError report is logged and start never rejects', async () => {
  const warnings: string[] = [];
  const locks: SessionLocks = { acquire: async () => Promise.reject(new Error('disk full')) };
  const h = harness({ providers: registry(scriptedAdapter().adapter), locks, warnings });
  const sink = recSink({
    onError: () => {
      throw new Error('webview gone');
    },
  }).sink;
  await assert.doesNotReject(h.lc.start(h.session, REQ, sink));
  assert.match(warnings.join('\n'), /could not report "could not lock chat session: disk full": webview gone/);

  // A missing adapter is not reported to a closed panel.
  const noAdapter: ProviderRegistry = {
    get: () => {
      throw new Error('not installed');
    },
    available: [],
  };
  const h2 = harness({ providers: noAdapter });
  h2.open = false;
  const b = recSink();
  await h2.lc.start(h2.session, REQ, b.sink);
  assert.deepEqual(b.calls, [], 'a closed panel is told nothing');
});

test('a failing follow onEvent is logged and the follow still ends the turn', async () => {
  const warnings: string[] = [];
  const { adapter, resumes } = scriptedAdapter();
  const h = harness({ providers: registry(adapter), isAlive: () => false, warnings });
  h.session.liveTurn = savedTurn(99);
  const calls: string[] = [];
  h.lc.follow(h.session, {
    onEvent: (ev) => {
      calls.push(`event:${ev.kind}`);
      if (ev.kind === 'assistant-delta') throw new Error('append failed');
    },
    onEnd: () => calls.push('end'),
  });
  await waitFor(() => resumes.length === 1);
  resumes[0]!.feed.push(delta('old'));
  resumes[0]!.feed.push(done('old'));
  await waitFor(() => calls.includes('end'));
  assert.deepEqual(calls, ['event:assistant-delta', 'event:done', 'end']);
  assert.equal(h.session.liveTurn, undefined, 'the cursor is cleared, so the turn is never replayed');
  assert.match(warnings.join('\n'), /turn old: an event was not handled: append failed/);
});

test('a turn whose output ends without a done or error event ends as an error', async () => {
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  const a = recSink();
  const p = h.lc.start(h.session, REQ, a.sink);
  await waitFor(() => runs.length === 1);
  runs[0]!.feed.push(delta('t1'));
  await waitFor(() => a.calls.includes('event:assistant-delta'));
  runs[0]!.proc.exitNow(); // the output ends with no terminal event
  await p;
  assert.deepEqual(a.calls, ['beforeRun', 'event:assistant-delta', 'event:error', 'terminal:error'], 'the panel is told the turn ended');
  assert.equal(h.session.liveTurn, undefined, 'its cursor is cleared, so a reload does not follow it');

  // Epic E20261014613abdb3 Story S001: a turn whose output ends that way while another start waits
  // still reports its error, and the waiting turn runs after it. (Was: a superseded turn, unreported.)
  const s2 = scriptedAdapter();
  const h2 = harness({ providers: registry(s2.adapter) });
  const b = recSink();
  const pb = h2.lc.start(h2.session, REQ, b.sink);
  await waitFor(() => s2.runs.length === 1);
  s2.runs[0]!.feed.push(delta('t1'));
  await waitFor(() => h2.session.liveTurn?.cursor.offset === 10);
  const c = recSink();
  const pc = h2.lc.start(h2.session, REQ, c.sink);
  await waitFor(() => c.calls.includes('waiting'));
  s2.runs[0]!.proc.exitNow();
  await pb;
  assert.deepEqual(b.calls, ['beforeRun', 'event:assistant-delta', 'event:error', 'terminal:error']);
  assert.equal(h2.session.liveTurn, undefined, 'its cursor is cleared');
  await waitFor(() => s2.runs.length === 2);
  s2.runs[1]!.feed.push(done('t2'));
  await pc;
  s2.runs[1]!.proc.exitNow();
});

// ---------------------------------------------------------------------------
// Story E202610138d4b90c9:S001 t5 — busy(), and a follow that fails reports its end
// ---------------------------------------------------------------------------

test('turn lifecycle: busy is true while a started turn waits, sets up or is read and while a follow is read; false after the terminal event is handed over, after a follow ends, after stop and detach, and when follow returns without following; a chained turn keeps it true', async () => {
  // A started turn: setting up, being read, and its terminal event.
  {
    const { adapter, runs } = scriptedAdapter();
    const h = harness({ providers: registry(adapter) });
    assert.equal(h.lc.busy(), false, 'nothing has started');
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const seen: string[] = [];
    const a = recSink({
      beforeRun: async () => {
        seen.push(`beforeRun:${h.lc.busy()}`);
        await held;
      },
      onEvent: (ev) => seen.push(`event:${ev.kind}:${h.lc.busy()}`),
      onTerminal: (ev) => seen.push(`terminal:${ev.kind}:${h.lc.busy()}`),
    });
    const first = h.lc.start(h.session, REQ, a.sink);
    assert.equal(h.lc.busy(), true, 'from the call on');
    await waitFor(() => seen.length === 1);
    assert.equal(h.lc.busy(), true, 'while it sets up');
    release();
    await waitFor(() => runs.length === 1);
    runs[0]!.feed.push(delta('t1'));
    await waitFor(() => seen.length === 2);
    assert.equal(h.lc.busy(), true, 'while it is read');
    runs[0]!.feed.push(done('t1'));
    await first;
    assert.deepEqual(seen, ['beforeRun:true', 'event:assistant-delta:true', 'event:done:true', 'terminal:done:false'], 'false once the terminal event is handed over, before onTerminal');
    assert.equal(h.lc.busy(), false);

    // Waiting for its lease behind the first turn's process, with a third start chained behind it
    // (Epic E20261014613abdb3 Story S001: no longer superseded; both run, in order).
    const b = recSink();
    const second = h.lc.start(h.session, REQ, b.sink);
    await waitFor(() => b.calls.includes('waiting'));
    assert.equal(h.lc.busy(), true, 'while it waits for its lease');
    const c = recSink();
    const third = h.lc.start(h.session, REQ, c.sink);
    runs[0]!.proc.exitNow();
    await waitFor(() => runs.length === 2);
    assert.equal(h.lc.busy(), true);
    runs[1]!.feed.push(done('t2'));
    await second;
    runs[1]!.proc.exitNow();
    await waitFor(() => runs.length === 3);
    assert.equal(h.lc.busy(), true, 'the chained turn keeps it true');
    runs[2]!.feed.push(done('t3'));
    await third;
    assert.equal(h.lc.busy(), false);
    runs[2]!.proc.exitNow();
  }

  // A turn with another start chained behind it while it is read: its end does not make busy false.
  {
    const { adapter, runs } = scriptedAdapter({ pipe: true });
    const h = harness({ providers: registry(adapter) });
    const first = h.lc.start(h.session, REQ, recSink().sink);
    await waitFor(() => runs.length === 1);
    runs[0]!.feed.push(delta('t1'));
    await waitFor(() => h.lc.live !== undefined);
    const b = recSink();
    const second = h.lc.start(h.session, REQ, b.sink);
    await waitFor(() => b.calls.includes('waiting'));
    runs[0]!.feed.push(done('t1')); // the first turn ends
    await first;
    assert.equal(h.lc.busy(), true, 'the first turn ended; the chained one is still in progress');
    runs[0]!.proc.exitNow();
    await waitFor(() => runs.length === 2);
    runs[1]!.feed.push(done('t2'));
    await second;
    assert.equal(h.lc.busy(), false);
    runs[1]!.proc.exitNow();
  }

  // stop, detach and a chat switch (detach with invalidate), while a turn is read and while one waits.
  for (const end of ['stop', 'detach'] as const) {
    const { adapter, runs } = scriptedAdapter();
    const h = harness({ providers: registry(adapter) });
    const first = h.lc.start(h.session, REQ, recSink().sink);
    await waitFor(() => runs.length === 1);
    runs[0]!.feed.push(delta('t1'));
    await waitFor(() => h.lc.live !== undefined);
    assert.equal(h.lc.busy(), true);
    const ended = h.lc[end]();
    if (end === 'detach') h.lc.invalidate();
    assert.equal(h.lc.busy(), false, `${end}: false as soon as it is called`);
    await ended;
    assert.equal(h.lc.busy(), false, `${end}: and after it has taken effect`);
    runs[0]!.proc.exitNow();
    await Promise.race([first, tick(50)]);
    assert.equal(h.lc.busy(), false);

    const b = recSink();
    const second = h.lc.start(h.session, REQ, b.sink);
    assert.equal(h.lc.busy(), true, `${end}: a later turn is in progress again`);
    await waitFor(() => runs.length === 2);
    runs[1]!.feed.push(done('t2'));
    await second;
    assert.equal(h.lc.busy(), false);
    runs[1]!.proc.exitNow();
  }
  for (const end of ['stop', 'detach'] as const) {
    const { adapter, runs } = scriptedAdapter();
    const h = harness({ providers: registry(adapter) });
    const first = h.lc.start(h.session, REQ, recSink().sink);
    await waitFor(() => runs.length === 1);
    runs[0]!.feed.push(done('t1'));
    await first;
    const b = recSink();
    const second = h.lc.start(h.session, REQ, b.sink);
    await waitFor(() => b.calls.includes('waiting'));
    assert.equal(h.lc.busy(), true);
    await h.lc[end]();
    assert.equal(h.lc.busy(), false, `${end}: a waiting turn that was dropped is not in progress`);
    await second;
    assert.equal(h.lc.busy(), false);
    runs[0]!.proc.exitNow();
  }

  // A turn that cannot start is not in progress once start has returned.
  {
    const h = harness({ providers: { get: () => { throw new Error('no adapter'); }, available: [] } });
    await h.lc.start(h.session, REQ, recSink().sink);
    assert.equal(h.lc.busy(), false, 'no adapter');
    const { adapter } = scriptedAdapter();
    const h2 = harness({ providers: registry(adapter) });
    await h2.lc.start(h2.session, REQ, recSink({ beforeRun: async () => { throw new Error('setup failed'); } }).sink);
    assert.equal(h2.lc.busy(), false, 'a failed setup');
  }

  // A follow: true while it is read, false before onEnd.
  {
    const { adapter, resumes } = scriptedAdapter();
    const h = harness({ providers: registry(adapter), isAlive: () => false });
    h.session.liveTurn = savedTurn(99);
    const seen: string[] = [];
    h.lc.follow(h.session, {
      onEvent: (ev) => seen.push(`event:${ev.kind}:${h.lc.busy()}`),
      onEnd: (outcome) => seen.push(`end:${outcome}:${h.lc.busy()}`),
    });
    assert.equal(h.lc.busy(), true, 'from the call on');
    await waitFor(() => resumes.length === 1);
    resumes[0]!.feed.push(delta('old'));
    await waitFor(() => seen.length === 1);
    assert.equal(h.lc.busy(), true, 'while the follow is read');
    resumes[0]!.feed.push(done('old'));
    await waitFor(() => seen.length === 3);
    assert.deepEqual(seen, ['event:assistant-delta:true', 'event:done:true', 'end:ended:false'], 'false once the follow has ended, before onEnd');
    assert.equal(h.lc.busy(), false);
  }

  // Detach ends the follow immediately. Stop waits for verified departure.
  for (const end of ['stop', 'detach'] as const) {
    const { adapter, resumes } = scriptedAdapter();
    const h = harness({ providers: registry(adapter), isAlive: () => false });
    h.session.liveTurn = savedTurn(99);
    const f = followSink(h);
    h.lc.follow(h.session, f.sink);
    await waitFor(() => resumes.length === 1);
    assert.equal(h.lc.busy(), true);
    const ended = h.lc[end]();
    if (end === 'detach') assert.equal(h.lc.busy(), false);
    await ended;
    await tick(20);
    assert.equal(h.lc.busy(), false);
    assert.deepEqual(f.calls, [], `${end}: its end is not reported`);
    resumes[0]!.proc.exitNow();
  }

  // follow returns without following: no saved turn, a turn owned by a live host, no adapter.
  {
    const { adapter } = scriptedAdapter();
    const h = harness({ providers: registry(adapter), isAlive: () => true });
    const f = followSink(h);
    h.lc.follow(h.session, f.sink);
    assert.equal(h.lc.busy(), false, 'no saved turn');
    h.session.liveTurn = savedTurn(99);
    h.lc.follow(h.session, f.sink);
    assert.equal(h.lc.busy(), false, "another live window's turn");
    const h2 = harness({ providers: { get: () => { throw new Error('no adapter'); }, available: [] }, isAlive: () => false });
    h2.session.liveTurn = savedTurn(99);
    h2.lc.follow(h2.session, f.sink);
    assert.equal(h2.lc.busy(), false, 'no adapter');
    await tick(10);
    assert.deepEqual(f.calls, [], 'and no end is reported for a follow that did not begin');
  }
});

test('turn lifecycle: a follow whose resume fails calls its end callback exactly once, and busy is false when it is called', async () => {
  const warnings: string[] = [];
  const { adapter } = scriptedAdapter({ resumeThrows: true });
  const h = harness({ providers: registry(adapter), isAlive: () => false, warnings });
  h.session.liveTurn = savedTurn(99);
  const ends: Array<{ outcome: string; busy: boolean; cursor: string | undefined }> = [];
  const events: string[] = [];
  h.lc.follow(h.session, {
    onEvent: (ev) => events.push(ev.kind),
    onEnd: (outcome) => ends.push({ outcome, busy: h.lc.busy(), cursor: h.session.liveTurn?.cursor.turnId }),
  });
  assert.equal(h.lc.busy(), true, 'in progress until the resume has failed');
  await waitFor(() => ends.length === 1);
  await tick(20);
  assert.deepEqual(ends, [{ outcome: 'failed', busy: false, cursor: 'old' }], 'once, as failed, not in progress, the cursor still saved');
  assert.deepEqual(events, []);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0]!, /could not resume turn old: segment unreadable/);
  assert.equal(h.lc.busy(), false);

  // A resume that fails part-way, after an event, is reported once too.
  const failing: StreamAdapter = {
    ...adapter,
    async *resume(): AsyncIterable<TurnEvent> {
      yield delta('old');
      throw new Error('segment truncated');
    },
  };
  const h2 = harness({ providers: registry(failing), isAlive: () => false, warnings });
  h2.session.liveTurn = savedTurn(99);
  const f2 = followSink(h2);
  h2.lc.follow(h2.session, f2.sink);
  await waitFor(() => f2.calls.includes('end:failed'));
  await tick(20);
  assert.deepEqual(f2.calls, ['event:assistant-delta', 'end:failed']);
  assert.equal(h2.lc.busy(), false);

  // A throwing end callback is logged, and the follow is released: a later follow tries again.
  const h3 = harness({ providers: registry(adapter), isAlive: () => false, warnings });
  h3.session.liveTurn = savedTurn(99);
  let calls = 0;
  const throwing: FollowSink = {
    onEvent: () => {},
    onEnd: () => {
      calls += 1;
      throw new Error('panel gone');
    },
  };
  const before = warnings.length;
  h3.lc.follow(h3.session, throwing);
  await waitFor(() => warnings.length === before + 2);
  assert.match(warnings.at(-1)!, /after the follow of turn old failed: panel gone/);
  assert.equal(h3.lc.busy(), false);
  h3.lc.follow(h3.session, throwing);
  await waitFor(() => calls === 2);

  // A missing process handle cannot verify Stop or suppress a later observation failure.
  let rejectResume!: (e: Error) => void;
  const pending: StreamAdapter = {
    ...adapter,
    // eslint-disable-next-line require-yield
    async *resume(): AsyncIterable<TurnEvent> {
      await new Promise<void>((_, rej) => (rejectResume = rej));
    },
  };
  const h4 = harness({ providers: registry(pending), isAlive: () => false, warnings });
  h4.session.liveTurn = savedTurn(99);
  const f4 = followSink(h4);
  h4.lc.follow(h4.session, f4.sink);
  await waitFor(() => rejectResume !== undefined);
  assert.equal(await h4.lc.stop(), false);
  rejectResume(new Error('read aborted'));
  await tick(20);
  assert.deepEqual(f4.calls, ['end:failed']);
});

test('turn lifecycle: busy is false when a turn\'s error is reported', async () => {
  // A failing setup, a missing adapter and a failing adapter: each is over when onError is called.
  const seen: string[] = [];
  const errSink = (h: Harness, over: Partial<TurnSink> = {}): TurnSink =>
    recSink({ onError: (message) => seen.push(`${message}:${h.lc.busy()}`), ...over }).sink;

  const { adapter } = scriptedAdapter();
  const a = harness({ providers: registry(adapter) });
  await a.lc.start(a.session, REQ, errSink(a, { beforeRun: async () => { throw new Error('setup failed'); } }));

  const b = harness({ providers: { get: () => { throw new Error('gone'); }, available: [] } });
  await b.lc.start(b.session, REQ, errSink(b));

  const throwing: StreamAdapter = {
    ...adapter,
    // eslint-disable-next-line require-yield
    async *run(): AsyncIterable<TurnEvent> {
      throw new Error('spawn failed');
    },
  };
  const c = harness({ providers: registry(throwing) });
  await c.lc.start(c.session, REQ, errSink(c));

  assert.deepEqual(seen, ['setup failed:false', 'no adapter for provider claude:false', 'spawn failed:false']);
});

// ---------------------------------------------------------------------------
// Epic E20261014613abdb3 Story S001 t3 — chained starts, and the CLI process reported to the sinks.
// ---------------------------------------------------------------------------

test('turn lifecycle: a second start runs after the first ends instead of superseding it, and a start waiting in that chain is dropped by Stop and by detach and never spawns; onSpawn reports the CLI with an exit promise for a live and a followed turn, also after detach', async () => {
  // A second start while the first is read: the first reports to its end, then the second runs.
  {
    const { adapter, runs } = scriptedAdapter();
    const h = harness({ providers: registry(adapter) });
    const a = recSink();
    const first = h.lc.start(h.session, { ...REQ, prompt: 'first' }, a.sink);
    await waitFor(() => runs.length === 1);
    runs[0]!.feed.push(delta('t1'));
    const b = recSink();
    const second = h.lc.start(h.session, { ...REQ, prompt: 'second' }, b.sink);
    assert.deepEqual(b.calls, ['waiting'], 'it waits, and says so');
    runs[0]!.feed.push(done('t1'));
    await first;
    assert.deepEqual(a.calls, ['beforeRun', 'event:assistant-delta', 'event:done', 'terminal:done'], 'the first turn was not superseded');
    runs[0]!.proc.exitNow();
    await waitFor(() => runs.length === 2);
    assert.equal(runs[1]!.req.prompt, 'second');
    runs[1]!.feed.push(done('t2'));
    await second;
    runs[1]!.proc.exitNow();
  }

  // A start waiting in the chain is dropped by Stop and by detach, and never spawns.
  for (const end of ['stop', 'detach', 'invalidate'] as const) {
    const { adapter, runs } = scriptedAdapter({ pipe: end === 'stop' });
    const h = harness({ providers: registry(adapter) });
    const first = h.lc.start(h.session, REQ, recSink().sink);
    await waitFor(() => runs.length === 1);
    runs[0]!.feed.push(delta('t1'));
    const b = recSink();
    const chained = h.lc.start(h.session, REQ, b.sink);
    assert.deepEqual(b.calls, ['waiting']);
    if (end === 'invalidate') h.lc.invalidate();
    else await h.lc[end]();
    runs[0]!.feed.push(done('t1'));
    runs[0]!.proc.exitNow();
    await Promise.race([first, tick(50)]);
    await chained;
    await tick(20);
    assert.equal(runs.length, 1, `${end}: the chained start never spawned`);
    assert.deepEqual(b.calls, ['waiting'], `${end}: and was told nothing more`);
  }

  // onSpawn: a live turn's CLI with its pid, start time and an exit promise that survives detach.
  {
    const { adapter, runs } = scriptedAdapter();
    const h = harness({ providers: registry(adapter) });
    const spawned: { pid?: number; startedAt?: number; exited: Promise<void> }[] = [];
    const a = recSink({ onSpawn: (cli) => void spawned.push(cli) });
    void h.lc.start(h.session, REQ, a.sink);
    await waitFor(() => runs.length === 1);
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0]!.pid, runs[0]!.proc.pid);
    assert.equal(typeof spawned[0]!.startedAt, 'number');
    runs[0]!.feed.push(delta('t1'));
    await waitFor(() => h.lc.live !== undefined);
    await h.lc.detach(); // a session-file turn: its process keeps running
    let exited = false;
    void spawned[0]!.exited.then(() => (exited = true));
    await tick(20);
    assert.equal(exited, false, 'still running after detach');
    runs[0]!.proc.exitNow();
    await spawned[0]!.exited;
    assert.equal(exited, true, 'the exit is seen after detach');
  }

  // A process without a pid is still reported, with no pid.
  {
    const { adapter, runs } = scriptedAdapter();
    const h = harness({ providers: registry(adapter) });
    const spawned: { pid?: number }[] = [];
    const realRun = adapter.run.bind(adapter);
    adapter.run = (req, o) => realRun(req, { ...o, onSpawn: (proc) => o?.onSpawn?.(Object.assign(proc, { pid: undefined })) });
    void h.lc.start(h.session, REQ, recSink({ onSpawn: (cli) => void spawned.push(cli) }).sink);
    await waitFor(() => runs.length === 1);
    assert.equal(spawned.length, 1, 'reported');
    assert.equal('pid' in spawned[0]!, false, 'with no pid');
    runs[0]!.feed.push(done('t1'));
    runs[0]!.proc.exitNow();
  }

  // A followed turn's CLI is reported when the resume attaches to it.
  {
    const { adapter, resumes } = scriptedAdapter();
    const h = harness({ providers: registry(adapter), isAlive: () => false });
    h.session.liveTurn = savedTurn(99);
    const spawned: { pid?: number; exited: Promise<void> }[] = [];
    const f = followSink(h);
    h.lc.follow(h.session, { ...f.sink, onSpawn: (cli) => void spawned.push(cli) });
    await waitFor(() => resumes.length === 1);
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0]!.pid, resumes[0]!.proc.pid);
    resumes[0]!.feed.push(done('t1'));
    resumes[0]!.proc.exitNow();
    await spawned[0]!.exited;
  }
});

test('E202611031bd72813:S001 t2: an output-read failure ends the follow as observation-failed and keeps the cursor', async () => {
  const { adapter, resumes } = scriptedAdapter();
  const h = harness({ providers: registry(adapter), isAlive: () => false });
  h.session.liveTurn = savedTurn(99);
  const calls: string[] = [];
  h.lc.follow(h.session, {
    onEvent: (ev) => calls.push(`event:${ev.kind}`),
    onEnd: (outcome) => calls.push(`end:${outcome}`),
  });
  await waitFor(() => resumes.length === 1);
  resumes[0]!.feed.push(delta('old'));
  resumes[0]!.feed.push({ kind: 'error', turnId: 'old', message: 'the output of this turn could not be read: x', observationFailure: true });
  await waitFor(() => calls.some((c) => c.startsWith('end:')));
  assert.deepEqual(calls, ['event:assistant-delta', 'event:error', 'end:observation-failed']);
  assert.notEqual(h.session.liveTurn, undefined, 'the cursor stays saved for a later follow');
  // a later follow retries: a new resume is started
  h.lc.follow(h.session, { onEvent: () => {}, onEnd: () => {} });
  await waitFor(() => resumes.length === 2);
});

test('E202611031bd72813:S001 t5: starting a new turn clears the observer checkpoint (it is turn-scoped)', async () => {
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  h.session.observerCheckpoint = { turnId: 'old-turn', generation: 2, offset: 100, selectionSeq: 3 };
  const a = recSink();
  const p = h.lc.start(h.session, REQ, a.sink);
  await waitFor(() => runs.length === 1);
  assert.equal(h.session.liveTurn?.cursor.turnId, 't1', 'the new turn owns the cursor');
  assert.equal(h.session.observerCheckpoint, undefined, 'the old turn\'s observer checkpoint is invalidated on the new turn');
  runs[0]!.feed.push(done('t1'));
  await p;
  runs[0]!.proc.exitNow();
});

test('E202611031bd72813:S001 t5: detach orphans the saved turn (ownerHostPid 0) so the background observer reconciles it', async () => {
  const { adapter, runs } = scriptedAdapter();
  const h = harness({ providers: registry(adapter) });
  const p = h.lc.start(h.session, REQ, recSink().sink);
  await waitFor(() => runs.length === 1);
  assert.equal(h.session.liveTurn?.ownerHostPid, 7, 'owned by this host while running');
  await h.lc.detach();
  runs[0]!.feed.push(delta('t1')); // the read in flight at detach ends with the next line
  await p;
  const live = h.session.liveTurn;
  assert.ok(live !== undefined, 'the cursor stays saved after detach');
  assert.equal(live!.ownerHostPid, 0, 'orphaned: owner 0 = no live window, any observer may follow');
  runs[0]!.proc.exitNow();
});

test('E202611031bd72813:S001 t5: follow() restores the follow cursor\'s OWN decoder state into the resume and saves it back as it advances (reattach between marker fragments loses nothing)', async () => {
  const { adapter, resumes } = scriptedAdapter();
  const h = harness({ providers: registry(adapter), isAlive: () => false });
  h.session.liveTurn = { cursor: { turnId: 'old', generation: 2, offset: 100 }, ownerHostPid: 99, pid: 900, startedAt: 5, decoder: { selectionSeq: 4, selectionBuffer: '```insrc:selec' } };
  const f = followSink(h);
  h.lc.follow(h.session, f.sink);
  await waitFor(() => resumes.length === 1);
  assert.deepEqual(resumes[0]!.req.decoderState, { selectionSeq: 4, selectionBuffer: '```insrc:selec' }, 'the saved decoder state is restored into the resume (not started empty)');
  // decoder progress is stamped onto the liveTurn ATOMICALLY with the next cursor offset (one save)
  resumes[0]!.decoderState?.({ selectionSeq: 5, selectionBuffer: 'more' });
  assert.equal(h.session.liveTurn?.decoder?.selectionSeq, 4, 'held, not saved ahead of the offset (still the seeded seq 4)');
  resumes[0]!.feed.push(delta('old'));
  await waitFor(() => h.session.liveTurn?.decoder?.selectionSeq === 5);
  assert.deepEqual(h.session.liveTurn!.decoder, { selectionSeq: 5, selectionBuffer: 'more' }, 'advanced decoder state saved together with the cursor offset');
  assert.ok(h.session.liveTurn!.cursor.offset > 100, 'and the offset advanced in the same save');
  resumes[0]!.feed.push(done('old', 'n1'));
  await waitFor(() => f.calls.includes('end'));
});

// ISSUE-056392991699e275 (LLD-ef5bf06eac921582-s1 t3): owner identity in the turn lifecycle.
const OLD_OWNER = formatOwnerIdentity(99, 'linux:old-boot:3200038');
const SELF = formatOwnerIdentity(7, 'linux:this-boot:4242');
/** pid 99 is present (the bare probe would say alive) and now carries `current99` as its identity. */
const identityAlive = (current99: string | undefined) => processAliveCheck(() => true, () => undefined, (pid) => (pid === 99 ? current99 : undefined));

test('turn-lifecycle: follow takes over a turn whose owner pid now carries a different identity', async () => {
  const { adapter, resumes } = scriptedAdapter();
  // the crash case: pid 99 was reused (by another process or a thread id) after the owner died
  const h = harness({ providers: registry(adapter), isAlive: identityAlive('linux:this-boot:12'), hostStartedAt: SELF });
  h.session.liveTurn = { ...savedTurn(99), ownerHostStartedAt: OLD_OWNER };
  h.lc.follow(h.session, followSink(h).sink);
  await waitFor(() => resumes.length === 1);
  assert.equal(h.saves[0]?.ownerHostPid, 7, 'ownership is taken from the departed owner');
  assert.equal(h.saves[0]?.ownerHostStartedAt, SELF, "and stamped with this window's identity");
  resumes[0]!.proc.exitNow();
});

test('turn-lifecycle: follow still skips a turn whose owner identity matches a live window', async () => {
  const { adapter, resumes } = scriptedAdapter();
  const h = harness({ providers: registry(adapter), isAlive: identityAlive('linux:old-boot:3200038'), hostStartedAt: SELF });
  h.session.liveTurn = { ...savedTurn(99), ownerHostStartedAt: OLD_OWNER };
  h.lc.follow(h.session, followSink(h).sink);
  await tick(20);
  assert.equal(resumes.length, 0, "a live window's turn is not followed");
  assert.equal(h.session.liveTurn?.ownerHostPid, 99);
  assert.equal(h.session.liveTurn?.ownerHostStartedAt, OLD_OWNER, 'its ownership is untouched');
  // ac6: an identity bound to another pid (a pre-fix window wrote its own pid beside it) is ignored;
  // the bare probe (alive) decides, so the live pre-fix owner is not taken over
  const legacy = harness({ providers: registry(adapter), isAlive: identityAlive('linux:anything:1'), hostStartedAt: SELF });
  legacy.session.liveTurn = { ...savedTurn(99), ownerHostStartedAt: formatOwnerIdentity(98, 'linux:old-boot:1') };
  legacy.lc.follow(legacy.session, followSink(legacy).sink);
  await tick(20);
  assert.equal(resumes.length, 0, 'a mismatched identity never makes a live owner look departed');
});

test("turn-lifecycle: start and follow claim write ownerHostPid with this window's identity, overwriting a stale one", async () => {
  const live = scriptedAdapter();
  const h = harness({ providers: registry(live.adapter), hostStartedAt: SELF });
  const p = h.lc.start(h.session, REQ, recSink().sink);
  await waitFor(() => live.runs.length === 1);
  assert.equal(h.session.liveTurn?.ownerHostPid, 7);
  assert.equal(h.session.liveTurn?.ownerHostStartedAt, SELF, 'start writes pid and identity together');
  live.runs[0]!.feed.push(done('t1'));
  await p;
  live.runs[0]!.proc.exitNow();

  // follow claim over a dead owner: the previous owner's identity never survives beside the new pid
  const f = scriptedAdapter();
  const h2 = harness({ providers: registry(f.adapter), isAlive: () => false, hostStartedAt: SELF });
  h2.session.liveTurn = { ...savedTurn(99), ownerHostStartedAt: OLD_OWNER };
  h2.lc.follow(h2.session, followSink(h2).sink);
  await waitFor(() => f.resumes.length === 1);
  assert.equal(h2.session.liveTurn?.ownerHostStartedAt, SELF);
  f.resumes[0]!.proc.exitNow();

  // a window that could not read its identity claims without one: the stale identity is dropped
  const g = scriptedAdapter();
  const h3 = harness({ providers: registry(g.adapter), isAlive: () => false });
  h3.session.liveTurn = { ...savedTurn(99), ownerHostStartedAt: OLD_OWNER };
  h3.lc.follow(h3.session, followSink(h3).sink);
  await waitFor(() => g.resumes.length === 1);
  assert.equal(h3.session.liveTurn?.ownerHostPid, 7);
  assert.equal('ownerHostStartedAt' in (h3.session.liveTurn ?? {}), false, 'no stale identity beside the new pid');
  g.resumes[0]!.proc.exitNow();
});

test('turn-lifecycle: detach orphans the turn without ownerHostStartedAt', async () => {
  // detach of a turn this window started
  const live = scriptedAdapter();
  const h = harness({ providers: registry(live.adapter), hostStartedAt: SELF });
  void h.lc.start(h.session, REQ, recSink().sink);
  await waitFor(() => live.runs.length === 1 && h.session.liveTurn !== undefined);
  live.runs[0]!.feed.push(delta('t1'));
  await waitFor(() => h.session.liveTurn?.ownerHostStartedAt === SELF);
  await h.lc.detach();
  assert.equal(h.session.liveTurn?.ownerHostPid, 0, 'orphaned');
  assert.equal('ownerHostStartedAt' in (h.session.liveTurn ?? {}), false, 'with no owner identity');
  live.runs[0]!.proc.exitNow();

  // detach of a FOLLOWED turn
  const d = scriptedAdapter();
  const h2 = harness({ providers: registry(d.adapter), isAlive: () => false, hostStartedAt: SELF });
  h2.session.liveTurn = { ...savedTurn(99), ownerHostStartedAt: OLD_OWNER };
  h2.lc.follow(h2.session, followSink(h2).sink);
  await waitFor(() => d.resumes.length === 1);
  await h2.lc.detach();
  assert.equal(h2.session.liveTurn?.ownerHostPid, 0, 'orphaned');
  assert.equal('ownerHostStartedAt' in (h2.session.liveTurn ?? {}), false, 'with no owner identity');
  d.resumes[0]!.proc.exitNow();
});

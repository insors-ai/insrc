/**
 * ISSUE-6062cafbcac5d979 t4: on the Vibe route the turn's output is raced against Vibe's
 * session journal, live (run) and on reattach (resume), so a tool call shows while it runs.
 *
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/vibe-journal-race.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProviderRegistry, type AdapterDeps, type ProviderId, type SpawnedProcess, type TurnRequest } from '../cli-adapter.js';
import { createSessionOutput, parseMarker, type SegmentCursor } from '../session-output.js';
import type { ReadVibeJournalOptions, VibeToolStart } from '../vibe-journal.js';
import type { TurnEvent } from '../stream-events.js';
import { CLAUDE_TEXT_TURN, CODEX_TEXT_TURN, makeFakeSpawner } from './fixtures.js';

const here = (name: string): string => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const RECORDED = readFileSync(here('vibe-3.2.9-effects.jsonl'), 'utf8').split('\n').filter((l) => l.trim() !== '');
const EFFECT = RECORDED[0]!; // bash `sleep 2 && echo ok`, call ujboNDU5m, completed
const effect = JSON.parse(EFFECT) as { sessionId: string; turnId: string; toolCallId: string };
/** A row Vibe writes first: it names the session and Vibe's turn. */
const REASONING = JSON.stringify({ type: 'reasoning', sessionId: effect.sessionId, turnId: effect.turnId });
const START: VibeToolStart = { callId: effect.toolCallId, toolName: 'file_system.bash', input: { command: 'sleep 2 && echo ok', timeout_seconds: 30 } };
const REQ = (provider: ProviderId): TurnRequest => ({ prompt: 'hi', cwd: '/repo', provider });

/** A fake session-journal reader the test feeds; it records each reader's options and abort. */
function fakeJournal(mode: 'feed' | 'reject' | 'end' | 'throw' | 'next-throws' = 'feed') {
  const opened: ReadVibeJournalOptions[] = [];
  const queue: VibeToolStart[] = [];
  let wake: (() => void) | undefined;
  const push = (s: VibeToolStart): void => { queue.push(s); wake?.(); };
  const read = (o: ReadVibeJournalOptions): AsyncIterable<VibeToolStart> => {
    if (mode === 'throw') throw new Error('reader could not start');
    opened.push(o);
    if (mode === 'next-throws') return { [Symbol.asyncIterator]: () => ({ next: () => { throw new Error('next threw'); } }) };
    return (async function* () {
      if (mode === 'reject') throw new Error('journal unreadable');
      if (mode === 'end') return;
      while (!o.signal.aborted) {
        const next = queue.shift();
        if (next !== undefined) { yield next; continue; }
        await new Promise<void>((r) => { wake = r; o.signal.addEventListener('abort', () => r(), { once: true }); });
      }
    })();
  };
  return { read, opened, push };
}

/** A Vibe process whose stdout pauses after `before` until the test releases it. */
function pausedVibe(before: readonly string[], after: readonly string[], opts: { failAfter?: boolean; cursor?: { c: SegmentCursor | undefined } } = {}) {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  let settle!: (v: { code: number | null; signal: string | null }) => void;
  const exit = new Promise<{ code: number | null; signal: string | null }>((r) => { settle = r; });
  const proc: SpawnedProcess = {
    async *lines() {
      for (const l of before) yield l;
      await gate;
      for (const l of after) yield l;
      if (opts.failAfter === true) throw Object.assign(new Error('EPIPE: stdout stream error'), { code: 'EPIPE' });
      settle({ code: 0, signal: null });
    },
    stderr: () => '',
    exit,
    spawnError: Promise.resolve(undefined),
    kill: (signal = 'SIGTERM') => { release(); settle({ code: null, signal }); },
    write: () => true,
    endInput: () => {},
  };
  // a test-controlled read position (proc.cursor), as a session-output reader reports it
  if (opts.cursor !== undefined) Object.defineProperty(proc, 'cursor', { get: () => opts.cursor!.c });
  return { spawn: (() => proc) as AdapterDeps['spawn'], release };
}

function vibeDeps(spawn: AdapterDeps['spawn'], read: AdapterDeps['readVibeJournal'], extra: Partial<AdapterDeps> = {}): AdapterDeps {
  return {
    spawn,
    isInstalled: () => true,
    logger: { warn: () => {}, error: () => {} },
    readVibeExportFile: async () => JSON.stringify({ outcome: 'finished', stop_reason: null }),
    readVibeJournal: read,
    vibeHome: '/vh',
    ...extra,
  };
}

const rows = (events: readonly TurnEvent[]): string[] =>
  events.filter((e) => e.kind === 'tool-call' || e.kind === 'tool-result').map((e) => `${e.kind}:${(e as { callId?: string }).callId ?? ''}`);
const tick = (ms = 10): Promise<void> => new Promise((r) => setTimeout(r, ms));

test('run() yields the journal-started tool-call before the stdout effect, then only its tool-result', async () => {
  const journal = fakeJournal();
  const vibe = pausedVibe([REASONING], [EFFECT]);
  const snapshots: Array<{ startedCalls?: readonly string[] | undefined }> = [];
  const it = createProviderRegistry(vibeDeps(vibe.spawn, journal.read)).get('vibe').run(REQ('vibe'), { onDecoderState: (d) => snapshots.push(structuredClone(d)) })[Symbol.asyncIterator]();
  const events: TurnEvent[] = [];
  events.push((await it.next()).value as TurnEvent); // the reasoning row's thinking status
  // stdout is paused (the tool is running); the journal shows the call starting
  const pending = it.next();
  await tick();
  assert.equal(journal.opened.length, 1, 'the reader starts once the session and Vibe turn are known');
  assert.equal(journal.opened[0]!.sessionId, effect.sessionId);
  assert.equal(journal.opened[0]!.vibeTurnId, effect.turnId);
  assert.equal(journal.opened[0]!.vibeHome, '/vh');
  journal.push(START);
  const call = (await pending).value as Extract<TurnEvent, { kind: 'tool-call' }>;
  events.push(call);
  assert.equal(call.kind, 'tool-call', 'the row opens during the pause');
  assert.equal(call.callId, effect.toolCallId);
  assert.equal(call.command, 'sleep 2 && echo ok');
  // once the row is handed over (the consumer asks for more), the checkpoint records it as
  // started, still before the effect arrives
  const afterCall = it.next();
  await tick();
  assert.deepEqual(snapshots.at(-1)?.startedCalls, [effect.toolCallId], 'the decoder checkpoint records the opened row before the effect arrives');
  // the same call reported again by the journal never opens a second row
  journal.push(START);
  vibe.release();
  for (let r = await afterCall; r.done !== true; r = await it.next()) events.push(r.value);
  assert.deepEqual(rows(events), [`tool-call:${effect.toolCallId}`, `tool-result:${effect.toolCallId}`]);
  assert.equal(events.at(-1)?.kind, 'done');
  assert.equal((events.at(-1) as { ok: boolean }).ok, true);
  assert.equal(journal.opened[0]!.signal.aborted, true);
});

/** Writes a finished Vibe turn to a session output and resumes it with the given decoder state. */
async function resumeVibe(lines: readonly string[], read: AdapterDeps['readVibeJournal'], decoderState: Record<string, unknown>, onFirst?: () => void): Promise<TurnEvent[]> {
  const root = mkdtempSync(join(tmpdir(), 'vibe-race-'));
  try {
    const output = createSessionOutput({ root, pollMs: 2 });
    const segment = await output.beginTurn('session', 'turn');
    appendFileSync(segment.outPath, lines.join('\n') + '\n');
    await output.endTurn('session', 'turn', { code: 0, signal: null, vibeOutcome: 'ok' } as never);
    const adapter = createProviderRegistry(vibeDeps(makeFakeSpawner({ lines: [] }).spawn, read, { sessionOutput: output, isAlive: () => false, livenessPollMs: 2 })).get('vibe');
    const events: TurnEvent[] = [];
    for await (const ev of adapter.resume!({ cursor: segment.cursor, pid: undefined, startedAt: null, decoderState: { selectionSeq: 0, ...decoderState } }, {})) {
      events.push(ev);
      if (events.length === 1) onFirst?.();
    }
    return events;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('reattached Vibe turn yields only results and re-opens no completed call', async () => {
  // reattach: the turn is still running (its process is alive), so the read follows the file
  const journal = fakeJournal();
  const root = mkdtempSync(join(tmpdir(), 'vibe-race-'));
  try {
    const output = createSessionOutput({ root, pollMs: 2 });
    const segment = await output.beginTurn('session', 'turn');
    appendFileSync(segment.outPath, [REASONING, EFFECT].join('\n') + '\n');
    const adapter = createProviderRegistry(vibeDeps(makeFakeSpawner({ lines: [] }).spawn, journal.read, { sessionOutput: output, isAlive: () => true, livenessPollMs: 2 })).get('vibe');
    const events: TurnEvent[] = [];
    const it = adapter.resume!({ cursor: segment.cursor, pid: 4242, startedAt: null, decoderState: {
      selectionSeq: 0, sessionId: effect.sessionId, vibeTurnId: effect.turnId, startedCalls: [effect.toolCallId], vibeDoneCalls: ['done-before-reload'],
    } }, {})[Symbol.asyncIterator]();
    // the decoded file first: the started call closes with only its result
    for (let r = await it.next(); r.done !== true; r = await it.next()) {
      events.push(r.value);
      if (r.value.kind === 'tool-result') break;
    }
    // then the journal reports the started call, one finished before the reload, and a new one
    const pending = it.next();
    journal.push(START);
    journal.push({ ...START, callId: 'done-before-reload' });
    journal.push({ ...START, callId: 'opened-after-reload', input: { command: 'make x' } });
    const opened = (await pending).value as Extract<TurnEvent, { kind: 'tool-call' }>;
    events.push(opened);
    assert.equal(opened.kind, 'tool-call');
    assert.equal(opened.callId, 'opened-after-reload', 'only the new call opens a row');
    assert.equal(opened.command, 'make x');
    const r = rows(events);
    assert.deepEqual(r, [`tool-result:${effect.toolCallId}`, 'tool-call:opened-after-reload']);
    await it.return!(undefined);
    assert.equal(journal.opened.length, 1);
    assert.equal(journal.opened[0]!.signal.aborted, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  // live: a journal start is checkpointed at the last DECODED line, never at a read position a
  // pending read has already moved past the effect line, so a reload cannot skip that effect
  {
    const live = fakeJournal();
    const C1: SegmentCursor = { sessionId: 's', turnId: 't', generation: 1, offset: 100 };
    const C2: SegmentCursor = { sessionId: 's', turnId: 't', generation: 1, offset: 900 };
    const box: { c: SegmentCursor | undefined } = { c: C1 };
    const vibe = pausedVibe([REASONING], [EFFECT], { cursor: box });
    const progress: SegmentCursor[] = [];
    const snaps: Array<{ startedCalls?: readonly string[] | undefined }> = [];
    const it = createProviderRegistry(vibeDeps(vibe.spawn, live.read)).get('vibe').run(REQ('vibe'), { onProgress: (c) => progress.push(c), onDecoderState: (d) => snaps.push(structuredClone(d)) })[Symbol.asyncIterator]();
    await it.next(); // the reasoning row, decoded at C1
    const pending = it.next();
    await tick();
    box.c = C2; // the pending read has taken the effect line but it is not decoded yet
    live.push(START);
    assert.equal(((await pending).value as TurnEvent).kind, 'tool-call');
    const after = it.next();
    await tick();
    assert.deepEqual(snaps.at(-1)?.startedCalls, [effect.toolCallId]);
    assert.deepEqual(progress.at(-1), C1, 'the started row is checkpointed at the last decoded line');
    vibe.release();
    for (let r = await after; r.done !== true; r = await it.next()) void r;
  }
});

/** One full live turn with the given journal reader, written to a real session output:
 *  its events, dispatch states, export.json outcome and the turn-end marker endTurn writes. */
async function liveTurn(read: AdapterDeps['readVibeJournal']) {
  const root = mkdtempSync(join(tmpdir(), 'vibe-race-live-'));
  try {
    const vibe = pausedVibe([REASONING], [EFFECT]);
    const states: string[] = [];
    const outcomes: string[] = [];
    const events: TurnEvent[] = [];
    const deps = vibeDeps(vibe.spawn, read, { sessionOutput: createSessionOutput({ root, pollMs: 2 }) });
    const it = createProviderRegistry(deps).get('vibe').run(REQ('vibe'), { sessionId: 'sess-race', onDispatchState: (s) => states.push(s), onVibeOutcome: (o: string) => outcomes.push(o) } as never)[Symbol.asyncIterator]();
    const first = await it.next();
    if (first.done !== true) events.push(first.value);
    setTimeout(() => vibe.release(), 20);
    for (;;) { const r = await it.next(); if (r.done === true) break; events.push(r.value); }
    const file = join(root, 'sess-race.ndjson');
    let marker: Record<string, unknown> | undefined;
    for (let i = 0; i < 200 && marker === undefined; i++) {
      if (existsSync(file)) marker = readFileSync(file, 'utf8').split('\n').filter(Boolean).map(parseMarker).find((m) => m?.kind === 'turn-end') as Record<string, unknown> | undefined;
      if (marker === undefined) await tick(10);
    }
    // the parts of the marker that do not vary with time or the generated turn id
    const { at: _at, turnId: _turnId, ...stable } = marker ?? {};
    return { events, states, outcomes, marker: marker === undefined ? undefined : stable };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('a failing reader leaves the turn\'s events and outcome unchanged', async () => {
  const baseline = await liveTurn(fakeJournal('end').read); // a reader with nothing to report: today's turn
  assert.deepEqual(rows(baseline.events), [`tool-call:${effect.toolCallId}`, `tool-result:${effect.toolCallId}`]);
  assert.ok(baseline.marker !== undefined, 'endTurn wrote the turn-end marker');
  assert.equal(baseline.marker['vibeOutcome'], 'ok');
  assert.equal(baseline.marker['vibeDispatchState'], 'accepted');
  for (const mode of ['reject', 'throw', 'next-throws'] as const) {
    const t = await liveTurn(fakeJournal(mode).read);
    // the generated turn id differs per run; everything else is the same
    const norm = (evs: readonly TurnEvent[]): string => JSON.stringify(evs.map((e) => ({ ...e, turnId: 'T' })));
    assert.equal(norm(t.events), norm(baseline.events), `${mode}: the same events`);
    assert.deepEqual(t.states, baseline.states, `${mode}: the same dispatch states`);
    assert.deepEqual(t.outcomes, baseline.outcomes, `${mode}: the same export.json outcome`);
    assert.deepEqual(t.marker, baseline.marker, `${mode}: the same turn-end marker from endTurn`);
  }
  assert.deepEqual(baseline.states, ['possibly-sent', 'accepted']);
  assert.deepEqual(baseline.outcomes, ['ok']);
  assert.equal((baseline.events.at(-1) as { ok: boolean }).ok, true);
});

test('the reader is aborted on every loop exit', async () => {
  // normal end
  {
    const journal = fakeJournal();
    await liveTurn(journal.read);
    assert.equal(journal.opened.length, 1);
    assert.equal(journal.opened[0]!.signal.aborted, true, 'normal end');
  }
  // a stdout error
  {
    const journal = fakeJournal();
    const vibe = pausedVibe([REASONING], [], { failAfter: true });
    const it = createProviderRegistry(vibeDeps(vibe.spawn, journal.read)).get('vibe').run(REQ('vibe'))[Symbol.asyncIterator]();
    await it.next();
    setTimeout(() => vibe.release(), 20);
    const events: TurnEvent[] = [];
    for (;;) { const r = await it.next(); if (r.done === true) break; events.push(r.value); }
    assert.equal((events.at(-1) as { ok?: boolean }).ok, false, 'the stream error ends the turn');
    assert.equal(journal.opened[0]!.signal.aborted, true, 'error');
  }
  // the consumer stops reading while the tool runs
  {
    const journal = fakeJournal();
    const vibe = pausedVibe([REASONING], [EFFECT]);
    const it = createProviderRegistry(vibeDeps(vibe.spawn, journal.read)).get('vibe').run(REQ('vibe'))[Symbol.asyncIterator]();
    await it.next();
    const pending = it.next();
    await tick();
    journal.push(START);
    assert.equal(((await pending).value as TurnEvent).kind, 'tool-call');
    await it.return!(undefined);
    assert.equal(journal.opened[0]!.signal.aborted, true, 'consumer return');
    vibe.release();
  }
  // a detach while the turn is idle: return() is called with a read still pending
  {
    const journal = fakeJournal();
    const vibe = pausedVibe([REASONING], [EFFECT]);
    const it = createProviderRegistry(vibeDeps(vibe.spawn, journal.read)).get('vibe').run(REQ('vibe'))[Symbol.asyncIterator]();
    await it.next();
    const pending = it.next(); // waits on both the output and the journal
    await tick();
    assert.equal(journal.opened.length, 1);
    const ret = it.return!(undefined); // queued behind the pending read
    await tick();
    assert.equal(journal.opened[0]!.signal.aborted, true, 'idle detach stops the reader at once');
    vibe.release();
    await pending;
    await ret;
  }
  // an idle reattach whose caller aborts its signal
  {
    const journal = fakeJournal();
    const root = mkdtempSync(join(tmpdir(), 'vibe-race-sig-'));
    try {
      const output = createSessionOutput({ root, pollMs: 2 });
      const segment = await output.beginTurn('session', 'turn');
      appendFileSync(segment.outPath, REASONING + '\n');
      const adapter = createProviderRegistry(vibeDeps(makeFakeSpawner({ lines: [] }).spawn, journal.read, { sessionOutput: output, isAlive: () => true, livenessPollMs: 2 })).get('vibe');
      const ac = new AbortController();
      const it = adapter.resume!({ cursor: segment.cursor, pid: 4242, startedAt: null, decoderState: { selectionSeq: 0 } }, { signal: ac.signal })[Symbol.asyncIterator]();
      const first = await it.next(); // the reasoning row; the reader starts after it
      assert.equal(first.done, false);
      const pending = it.next();
      await tick(30);
      assert.equal(journal.opened.length, 1);
      ac.abort();
      await tick();
      assert.equal(journal.opened[0]!.signal.aborted, true, 'aborting the reattach stops the reader at once');
      await pending;
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
  // an idle reattach whose consumer returns with a read pending (no signal)
  {
    const journal = fakeJournal();
    const root = mkdtempSync(join(tmpdir(), 'vibe-race-idle-'));
    try {
      const output = createSessionOutput({ root, pollMs: 2 });
      const segment = await output.beginTurn('session', 'turn');
      appendFileSync(segment.outPath, REASONING + '\n');
      const adapter = createProviderRegistry(vibeDeps(makeFakeSpawner({ lines: [] }).spawn, journal.read, { sessionOutput: output, isAlive: () => true, livenessPollMs: 2 })).get('vibe');
      const it = adapter.resume!({ cursor: segment.cursor, pid: 4242, startedAt: null, decoderState: { selectionSeq: 0 } }, {})[Symbol.asyncIterator]();
      await it.next();
      const pending = it.next();
      await tick(30);
      assert.equal(journal.opened.length, 1);
      const ret = it.return!(undefined); // queued behind the pending read
      await tick();
      assert.equal(journal.opened[0]!.signal.aborted, true, 'idle reattach return stops the reader at once');
      await output.endTurn('session', 'turn', { code: 0, signal: null });
      await Promise.race([Promise.all([pending, ret]), tick(2000)]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
  // a reattach whose consumer stops at its first event
  {
    const journal = fakeJournal();
    let stop = false;
    const root = mkdtempSync(join(tmpdir(), 'vibe-race-ret-'));
    try {
      const output = createSessionOutput({ root, pollMs: 2 });
      const segment = await output.beginTurn('session', 'turn');
      appendFileSync(segment.outPath, [REASONING, EFFECT].join('\n') + '\n');
      const adapter = createProviderRegistry(vibeDeps(makeFakeSpawner({ lines: [] }).spawn, journal.read, { sessionOutput: output, isAlive: () => true, livenessPollMs: 2 })).get('vibe');
      for await (const ev of adapter.resume!({ cursor: segment.cursor, pid: 4242, startedAt: null, decoderState: { selectionSeq: 0, sessionId: effect.sessionId, vibeTurnId: effect.turnId } }, {})) {
        if (ev.kind === 'tool-result') { stop = true; break; }
      }
      assert.equal(stop, true);
      assert.equal(journal.opened[0]!.signal.aborted, true, 'reattach consumer return');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

test('Claude and Codex runs start no journal reader', async () => {
  const journal = fakeJournal();
  for (const [provider, lines] of [['claude', CLAUDE_TEXT_TURN], ['codex', CODEX_TEXT_TURN]] as const) {
    const events: TurnEvent[] = [];
    const deps = vibeDeps(makeFakeSpawner({ lines }).spawn, journal.read);
    for await (const ev of createProviderRegistry(deps).get(provider).run(REQ(provider))) events.push(ev);
    assert.equal(events.at(-1)?.kind, 'done', `${provider} turn completes`);
    // and on reattach
    const root = mkdtempSync(join(tmpdir(), 'vibe-race-other-'));
    try {
      const output = createSessionOutput({ root, pollMs: 2 });
      const segment = await output.beginTurn('session', 'turn');
      appendFileSync(segment.outPath, lines.join('\n') + '\n');
      await output.endTurn('session', 'turn', { code: 0, signal: null });
      const adapter = createProviderRegistry({ ...deps, sessionOutput: output, isAlive: () => false, livenessPollMs: 2 }).get(provider);
      for await (const ev of adapter.resume!({ cursor: segment.cursor, pid: undefined, startedAt: null, decoderState: { selectionSeq: 0 } }, { drain: true })) void ev;
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
  assert.equal(journal.opened.length, 0, 'no reader for Claude or Codex');
});

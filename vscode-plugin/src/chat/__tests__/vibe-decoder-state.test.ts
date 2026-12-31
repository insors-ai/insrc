/**
 * ISSUE-6062cafbcac5d979 t3: the Vibe decoder remembers Vibe's own turn id and the calls
 * whose effect line it has decoded, carries both (with startedCalls) through the decoder
 * checkpoint, and closes a call already opened from the session journal with only its
 * tool-result. Replay of a finished stdout file is unchanged.
 *
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/vibe-decoder-state.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProviderRegistry, vibeMapper, type RunOptions, type TurnState } from '../cli-adapter.js';
import { createSessionOutput } from '../session-output.js';
import type { TurnEvent } from '../stream-events.js';
import { makeFakeSpawner } from './fixtures.js';

type Snapshot = Parameters<NonNullable<RunOptions['onDecoderState']>>[0];

const here = (name: string): string => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const lines = (name: string): string[] => readFileSync(here(name), 'utf8').split('\n').filter((l) => l.trim() !== '');
/** Four effect lines recorded from vibe 3.2.9 and what the decoder made of them before t1/t3. */
const RECORDED = lines('vibe-3.2.9-effects.jsonl');
const PINNED = lines('vibe-3.2.9-effects.expected.jsonl');
const VIBE_TURN = 'turn-890e1a2f833563c1f11d7a4e45de6e8b';

/** Replays raw Vibe stdout lines through the real adapter's resume. */
async function replay(raw: readonly string[], decoderState?: Record<string, unknown>): Promise<{ events: TurnEvent[]; state: Snapshot | undefined }> {
  const root = mkdtempSync(join(tmpdir(), 'vibe-decoder-'));
  try {
    const output = createSessionOutput({ root, pollMs: 2 });
    const segment = await output.beginTurn('session', 'turn');
    appendFileSync(segment.outPath, raw.join('\n') + '\n');
    await output.endTurn('session', 'turn', { code: 0, signal: null });
    const adapter = createProviderRegistry({ spawn: makeFakeSpawner({ lines: [] }).spawn, isInstalled: () => true, sessionOutput: output, isAlive: () => false, livenessPollMs: 2 }).get('vibe');
    const events: TurnEvent[] = [];
    let state: Snapshot | undefined;
    for await (const ev of adapter.resume!({ cursor: segment.cursor, pid: undefined, startedAt: null, ...(decoderState !== undefined ? { decoderState } : {}) }, {
      drain: true,
      onDecoderState: (s) => { state = structuredClone(s); },
    })) events.push(ev);
    return { events, state };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const rows = (events: readonly TurnEvent[]): string[] =>
  events.filter((e) => e.kind === 'tool-call' || e.kind === 'tool-result').map((e) => `${e.kind}:${(e as { callId?: string }).callId ?? ''}`);

test('a started Vibe effect yields only its tool-result', () => {
  const state: TurnState = { startedCalls: ['ujboNDU5m'], toolCommands: { ujboNDU5m: 'sleep 2 && echo ok' } };
  const events = vibeMapper.mapLine(RECORDED[0]!, 'T1', state);
  const pinned = JSON.parse(PINNED[0]!) as TurnEvent[];
  // exactly the pinned tool-result, with no second tool-call for the row the journal already opened
  assert.equal(JSON.stringify(events), JSON.stringify([pinned[1]]));
  assert.deepEqual(state.startedCalls, [], 'the closed call is no longer tracked as started');
  // a failed started call closes as an error, still without a tool-call
  const failed = vibeMapper.mapLine(RECORDED[2]!, 'T1', { startedCalls: [(JSON.parse(RECORDED[2]!) as { toolCallId: string }).toolCallId] });
  assert.deepEqual(failed.map((e) => e.kind), ['tool-result']);
  assert.equal((failed[0] as { isError?: boolean }).isError, true);
  // a non-terminal effect for a started call leaves the row open and emits nothing
  const running = JSON.parse(RECORDED[0]!) as Record<string, unknown>;
  running['state'] = { status: 'running' };
  const open: TurnState = { startedCalls: ['ujboNDU5m'] };
  assert.deepEqual(vibeMapper.mapLine(JSON.stringify(running), 'T1', open), []);
  assert.deepEqual(open.startedCalls, ['ujboNDU5m']);
  // a call that was never started still yields tool-call plus tool-result (unchanged)
  assert.equal(JSON.stringify(vibeMapper.mapLine(RECORDED[0]!, 'T1', {})), PINNED[0]);
});

test('mapLine records vibeTurnId and vibeDoneCalls', () => {
  const state: TurnState = {};
  for (const line of RECORDED) vibeMapper.mapLine(line, 'T1', state);
  assert.equal(state.vibeTurnId, VIBE_TURN, "Vibe's own turn id from the stdout rows");
  const ids = RECORDED.map((l) => (JSON.parse(l) as { toolCallId: string }).toolCallId);
  assert.deepEqual(state.vibeDoneCalls, ids, 'every terminal effect is recorded once, in order');
  // decoding the same effect again does not duplicate it; the first turn id is kept
  const again = JSON.parse(RECORDED[0]!) as Record<string, unknown>;
  again['turnId'] = 'turn-other';
  vibeMapper.mapLine(JSON.stringify(again), 'T1', state);
  assert.deepEqual(state.vibeDoneCalls, ids);
  assert.equal(state.vibeTurnId, VIBE_TURN);
  // a non-terminal effect is not done
  const running = JSON.parse(RECORDED[1]!) as Record<string, unknown>;
  running['state'] = { status: 'running' };
  const fresh: TurnState = {};
  vibeMapper.mapLine(JSON.stringify(running), 'T1', fresh);
  assert.equal(fresh.vibeDoneCalls, undefined);
  assert.equal(fresh.vibeTurnId, running['turnId'], 'the turn id is taken from any row, terminal or not');
});

test('vibeTurnId, vibeDoneCalls and startedCalls survive the decoder checkpoint', async () => {
  // a first pass decodes the first effect: its snapshot carries the turn id and done call
  const first = await replay([RECORDED[0]!]);
  assert.equal(first.state?.vibeTurnId, VIBE_TURN);
  assert.deepEqual(first.state?.vibeDoneCalls, ['ujboNDU5m']);
  // a decoder restored from a checkpoint holding a journal-started call closes it with only
  // its result, and reports all three fields in its own snapshot
  const startedId = (JSON.parse(RECORDED[1]!) as { toolCallId: string }).toolCallId;
  const resumed = await replay([RECORDED[1]!], { selectionSeq: 0, vibeTurnId: VIBE_TURN, vibeDoneCalls: ['ujboNDU5m'], startedCalls: [startedId, 'still-running'] });
  assert.deepEqual(rows(resumed.events), [`tool-result:${startedId}`], 'no duplicate tool-call after the re-attach');
  assert.equal(resumed.state?.vibeTurnId, VIBE_TURN);
  assert.deepEqual(resumed.state?.vibeDoneCalls, ['ujboNDU5m', startedId]);
  assert.deepEqual(resumed.state?.startedCalls, ['still-running'], 'a call still running stays tracked');
  // unset fields are omitted from the snapshot
  const plain = await replay([JSON.stringify({ type: 'reasoning' })]);
  assert.ok(plain.state !== undefined);
  for (const k of ['vibeTurnId', 'vibeDoneCalls', 'startedCalls']) assert.equal(k in plain.state!, false, `${k} omitted when unset`);
});

test('replay of a finished Vibe stdout file yields the same events as before', async () => {
  const { events } = await replay(RECORDED);
  // the resumed decoder uses the segment's turn id; otherwise the events are the pinned ones
  const expected = PINNED.flatMap((l) => JSON.parse(l) as TurnEvent[]).map((e) => ({ ...e, turnId: 'turn' }));
  const toolEvents = events.filter((e) => e.kind === 'tool-call' || e.kind === 'tool-result');
  assert.equal(JSON.stringify(toolEvents), JSON.stringify(expected));
});

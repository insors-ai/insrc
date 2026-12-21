/**
 * ISSUE-516707441b5dc636 (show running tool progress for every provider): the adapter side.
 *
 * t2: the decoder checkpoint carries startedCalls / taskCalls like toolCommands.
 *
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProviderRegistry, type ProviderId, type RunOptions } from '../cli-adapter.js';
import { createSessionOutput } from '../session-output.js';
import type { TurnEvent } from '../stream-events.js';
import { makeFakeSpawner } from './fixtures.js';

type Snapshot = Parameters<NonNullable<RunOptions['onDecoderState']>>[0];

/** Replays recorded provider lines through a real adapter's resume, returning its events and last decoder snapshot. */
export async function replay(
  provider: ProviderId,
  lines: readonly unknown[],
  decoderState?: Record<string, unknown>,
): Promise<{ events: TurnEvent[]; state: Snapshot | undefined }> {
  const root = mkdtempSync(join(tmpdir(), 'cli-progress-'));
  try {
    const output = createSessionOutput({ root, pollMs: 2 });
    const segment = await output.beginTurn('session', 'turn');
    appendFileSync(segment.outPath, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    await output.endTurn('session', 'turn', { code: 0, signal: null });
    const adapter = createProviderRegistry({ spawn: makeFakeSpawner({ lines: [] }).spawn, isInstalled: () => true, sessionOutput: output, isAlive: () => false, livenessPollMs: 2 }).get(provider);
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

test('ISSUE-516707441b5dc636 t2: the decoder checkpoint snapshot carries startedCalls and taskCalls and a decoder restored from it holds them', async () => {
  const text = { type: 'assistant', message: { id: 'm1', content: [{ type: 'text', text: 'hello' }] } };
  const restored = await replay('claude', [text], { selectionSeq: 0, startedCalls: ['item_7'], taskCalls: { bu1: 'toolu_1' } });
  assert.deepEqual(restored.state?.startedCalls, ['item_7'], 'the restored decoder reports startedCalls in its snapshot');
  assert.deepEqual(restored.state?.taskCalls, { bu1: 'toolu_1' }, 'and taskCalls');
  const fresh = await replay('claude', [text]);
  assert.ok(fresh.state !== undefined);
  assert.equal('startedCalls' in fresh.state!, false, 'an unset field is omitted from the snapshot');
  assert.equal('taskCalls' in fresh.state!, false, 'an unset field is omitted from the snapshot');
});

// Line shapes copied from docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/evidence/claude-stream-sample.md
const heartbeat = (n: number) => ({ type: 'tool_progress', tool_name: 'Agent', tool_use_id: `toolu_01F5-heartbeat-${n}`, parent_tool_use_id: 'toolu_01F5', elapsed_time_seconds: 30 * (n + 1), description: 'Verify vendor model pages', heartbeat: true, session_id: 'sid' });
const progressOf = (events: TurnEvent[]) => events.filter((e): e is Extract<TurnEvent, { kind: 'tool-progress' }> => e.kind === 'tool-progress');

test('ISSUE-516707441b5dc636 t3: claude tool_progress maps to tool-progress keyed by parent_tool_use_id with elapsedMs and description', async () => {
  const { events } = await replay('claude', [heartbeat(0), heartbeat(1)]);
  assert.deepEqual(progressOf(events), [
    { kind: 'tool-progress', turnId: 'turn', callId: 'toolu_01F5', state: 'running', elapsedMs: 30_000, description: 'Verify vendor model pages' },
    { kind: 'tool-progress', turnId: 'turn', callId: 'toolu_01F5', state: 'running', elapsedMs: 60_000, description: 'Verify vendor model pages' },
  ]);
  // without a parent id the heartbeat's own id is used with its '-heartbeat-N' suffix removed
  const orphan = await replay('claude', [{ type: 'tool_progress', tool_use_id: 'toolu_9-heartbeat-3', elapsed_time_seconds: 'x' }]);
  assert.deepEqual(progressOf(orphan.events), [{ kind: 'tool-progress', turnId: 'turn', callId: 'toolu_9', state: 'running' }], 'a wrong-typed elapsed time is omitted, not coerced');
  assert.equal(events.some((e) => e.kind === 'status'), false, 'heartbeats are no longer silent noise nor a generic status');
});

test('ISSUE-516707441b5dc636 t3: claude task_started / task_updated / task_notification map to background and terminal tool-progress', async () => {
  const { events, state } = await replay('claude', [
    { type: 'system', subtype: 'task_started', task_id: 'bu1', tool_use_id: 'toolu_bg', description: 'Run new Ollama server', is_backgrounded: true, task_type: 'local_bash' },
    { type: 'system', subtype: 'task_started', task_id: 'bu2', tool_use_id: 'toolu_fg', description: 'Locate artifacts', is_backgrounded: false },
    { type: 'system', subtype: 'task_updated', task_id: 'bu1', patch: { status: 'running' } },
    { type: 'system', subtype: 'task_updated', task_id: 'bu1', patch: { status: 'killed', end_time: 1 } },
    { type: 'system', subtype: 'task_notification', task_id: 'bu2', tool_use_id: 'toolu_fg', status: 'completed', summary: 'Locate artifacts', duration_ms: 3199 },
    { type: 'system', subtype: 'task_started', task_id: 'bu3', tool_use_id: 'toolu_x', description: 'Will fail', is_backgrounded: true },
  ]);
  assert.deepEqual(progressOf(events), [
    { kind: 'tool-progress', turnId: 'turn', callId: 'toolu_bg', state: 'running', description: 'Run new Ollama server', background: true },
    { kind: 'tool-progress', turnId: 'turn', callId: 'toolu_fg', state: 'running', description: 'Locate artifacts' },
    { kind: 'tool-progress', turnId: 'turn', callId: 'toolu_bg', state: 'stopped' },
    { kind: 'tool-progress', turnId: 'turn', callId: 'toolu_fg', state: 'completed', description: 'Locate artifacts' },
    { kind: 'tool-progress', turnId: 'turn', callId: 'toolu_x', state: 'running', description: 'Will fail', background: true },
  ], 'a non-terminal task_updated emits nothing; killed maps to stopped');
  assert.deepEqual(state?.taskCalls, { bu3: 'toolu_x' }, 'taskCalls records running tasks and forgets finished ones');
  assert.equal(events.some((e) => e.kind === 'status'), false, 'task lines no longer collapse to a thinking status');
  const failed = await replay('claude', [{ type: 'system', subtype: 'task_updated', task_id: 'bu3', patch: { status: 'failed' } }], { selectionSeq: 0, taskCalls: { bu3: 'toolu_x' } });
  assert.deepEqual(progressOf(failed.events), [{ kind: 'tool-progress', turnId: 'turn', callId: 'toolu_x', state: 'failed' }], 'task_updated resolves its row through a restored taskCalls');
});

test('ISSUE-516707441b5dc636 t3: claude permission_denied and other system subtypes are unchanged and id-less lines emit nothing', async () => {
  const { events } = await replay('claude', [
    { type: 'system', subtype: 'init', session_id: 'sid' },
    { type: 'system', subtype: 'background_tasks_changed' },
    { type: 'system', subtype: 'permission_denied', tool_name: 'Bash', tool_use_id: 'toolu_p', message: 'Bash needs your permission', command: 'rm -rf build' },
    { type: 'tool_progress', elapsed_time_seconds: 30 },
    { type: 'system', subtype: 'task_started', task_id: 'bu9', description: 'no tool id' },
    { type: 'system', subtype: 'task_updated', task_id: 'unknown', patch: { status: 'completed' } },
    { type: 'rate_limit_event' },
  ]);
  assert.deepEqual(events.filter((e) => e.kind !== 'done' && e.kind !== 'error').map((e) => e.kind), ['status', 'status', 'approval-request'], 'init and other subtypes keep the thinking status; permission_denied keeps the approval card; id-less progress lines emit nothing');
  const card = events.find((e) => e.kind === 'approval-request') as Extract<TurnEvent, { kind: 'approval-request' }>;
  assert.equal(card.requestId, 'toolu_p');
  assert.equal(card.command, 'rm -rf build');
  assert.equal(progressOf(events).length, 0);
});

// Item shapes as docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/evidence/codex-stream-sample.md
const cmdStarted = (id: string) => ({ type: 'item.started', item: { id, type: 'command_execution', command: 'sleep 600', aggregated_output: '', exit_code: null, status: 'in_progress' } });
const cmdCompleted = (id: string) => ({ type: 'item.completed', item: { id, type: 'command_execution', command: 'sleep 600', aggregated_output: 'done', exit_code: 0, status: 'completed' } });
const rowsOf = (events: TurnEvent[]) => events.filter((e) => e.kind === 'tool-call' || e.kind === 'tool-result').map((e) => `${e.kind}:${(e as { callId?: string }).callId ?? '-'}`);

test('ISSUE-516707441b5dc636 t4: codex item.started draws the tool-call and the matching item.completed yields only the result', async () => {
  const { events, state } = await replay('codex', [cmdStarted('item_1'), { type: 'item.started', item: { id: 'item_2', type: 'tool_call', tool: 'web_search' } }, cmdCompleted('item_1')]);
  assert.deepEqual(rowsOf(events), ['tool-call:item_1', 'tool-call:item_2', 'tool-result:item_1'], 'one row per call, drawn at start; the completion adds only its result');
  const call = events.find((e) => e.kind === 'tool-call') as Extract<TurnEvent, { kind: 'tool-call' }>;
  assert.equal(call.command, 'sleep 600');
  const result = events.find((e) => e.kind === 'tool-result') as Extract<TurnEvent, { kind: 'tool-result' }>;
  assert.deepEqual([result.output, result.exitCode, result.command], ['done', 0, 'sleep 600'], 'the result keeps its shape');
  assert.deepEqual(state?.startedCalls, ['item_2'], 'a completed item is forgotten; a running one stays tracked');
  const quiet = await replay('codex', [{ type: 'item.started', item: { id: 'item_3', type: 'tool_call', tool: 'web_search' } }, { type: 'item.completed', item: { id: 'item_3', type: 'tool_call', tool: 'web_search', status: 'completed' } }]);
  assert.deepEqual(rowsOf(quiet.events), ['tool-call:item_3', 'tool-result:item_3'], 'an output-less completion of a started item still closes its row');
  assert.equal((quiet.events.find((e) => e.kind === 'tool-result') as { output: string }).output, '');
});

test('ISSUE-516707441b5dc636 t4: codex item.completed without a start, file_change and mcp present declaration keep their mapping', async () => {
  const unstarted = await replay('codex', [cmdCompleted('item_9'), { type: 'item.started', item: { type: 'command_execution', command: 'no id' } }, { type: 'item.completed', item: { type: 'command_execution', command: 'no id', aggregated_output: 'x' } }]);
  assert.deepEqual(rowsOf(unstarted.events), ['tool-call:item_9', 'tool-result:item_9', 'tool-call:-', 'tool-result:-'], 'without a start (or an id to pair) the completion draws the row as before');
  const patch = await replay('codex', [{ type: 'item.started', item: { id: 'p1', type: 'file_change', changes: [{ path: 'a.ts' }] } }, { type: 'item.completed', item: { id: 'p1', type: 'file_change', changes: [{ path: 'a.ts' }], status: 'completed' } }]);
  assert.deepEqual(patch.events.filter((e) => e.kind === 'file-edit').map((e) => (e as { path: string }).path), ['a.ts'], 'file_change still maps once, at completion');
  const mcpItem = { id: 'm1', type: 'mcp_tool_call', server: 'insrc', tool: 'insrc_present', arguments: { documents: ['LLD-1-s1'] } };
  const mcp = await replay('codex', [{ type: 'item.started', item: mcpItem }, { type: 'item.completed', item: { ...mcpItem, status: 'completed' } }]);
  const declared = mcp.events.filter((e) => e.kind === 'tool-call') as Extract<TurnEvent, { kind: 'tool-call' }>[];
  assert.equal(declared.length, 1, 'the MCP call is drawn once');
  assert.deepEqual(declared[0]!.present, ['LLD-1-s1'], 'and declares its documents once');
  assert.deepEqual(rowsOf(mcp.events), ['tool-call:m1', 'tool-result:m1'], 'a started MCP call is closed by its result');
  const ok = await replay('codex', [{ type: 'item.started', item: mcpItem }, { type: 'item.completed', item: { ...mcpItem, status: 'completed', result: { content: [{ type: 'text', text: 'presented' }] } } }]);
  assert.deepEqual(ok.events.filter((e) => e.kind === 'tool-result').map((e) => [(e as { output: string }).output, (e as { isError?: true }).isError]), [['presented', undefined]]);
  const failed = await replay('codex', [{ type: 'item.started', item: mcpItem }, { type: 'item.completed', item: { ...mcpItem, status: 'failed', result: null, error: { message: 'needs approval' } } }]);
  assert.deepEqual(failed.events.filter((e) => e.kind === 'tool-result').map((e) => [(e as { output: string }).output, (e as { isError?: true }).isError]), [['needs approval', true]]);
  const unstartedMcp = await replay('codex', [{ type: 'item.completed', item: { ...mcpItem, status: 'completed' } }]);
  assert.deepEqual(rowsOf(unstartedMcp.events), ['tool-call:m1'], 'an MCP completion whose start was not seen keeps today\'s single tool-call');
});

test('ISSUE-516707441b5dc636 t4: codex decoder restored with startedCalls emits no duplicate row', async () => {
  const resumed = await replay('codex', [cmdCompleted('item_1')], { selectionSeq: 0, startedCalls: ['item_1'] });
  assert.deepEqual(rowsOf(resumed.events), ['tool-result:item_1'], 'the restored decoder knows the row was drawn before the re-attach');
  assert.equal(resumed.state === undefined || resumed.state.startedCalls === undefined || resumed.state.startedCalls.length === 0, true, 'and forgets the id after its completion');
});

test('ISSUE-516707441b5dc636 t4: vibe completed effect still maps to tool-call plus tool-result', async () => {
  // shaped as docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/evidence/vibe-streaming-capture.md
  const { events } = await replay('vibe', [{ type: 'effect', toolCallId: 'bGIgTygkK', title: 'file_system.bash', createdAt: 1797070028103, updatedAt: 1797070103192, detail: { toolName: 'file_system.bash', input: { command: 'sleep 75; echo done' } }, state: { status: 'completed', outputText: 'done', output: 'done', durationMs: 0 } }]);
  assert.deepEqual(rowsOf(events), ['tool-call:bGIgTygkK', 'tool-result:bGIgTygkK']);
  assert.equal(events.some((e) => e.kind === 'tool-progress'), false, 'vibe streams no progress, so none is invented');
});

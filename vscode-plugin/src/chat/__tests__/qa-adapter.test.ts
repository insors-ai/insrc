import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProviderRegistry, nodeSpawner } from '../cli-adapter.js';
import type { ProviderId, TurnRequest, RunOptions, TurnCursor, TurnProcess } from '../cli-adapter.js';
import type { TurnEvent } from '../stream-events.js';
import { makeFakeSpawner, waitFor } from './fixtures.js';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createSessionOutput } from '../session-output.js';
import { QaRequestV1, QA_REQUEST_SCHEMA } from '../../../../src/shared/chat-qa.js';
import { markerFor } from '../markers.js';

const request = { version: 1, id: 'decide', title: 'Decision', questions: [{ id: 'q', type: 'boolean', title: 'Proceed?', prompt: 'Continue?', required: true, feedback: 'comment' }] };
const envelope = '```insrc:qa\n' + JSON.stringify(request) + '\n```';
const line = (value: unknown) => JSON.stringify(value);
const terminal = (provider: ProviderId) => provider === 'claude' ? [line({ type: 'result', user_message_uuid: '__REQUEST_UUID__', is_error: false })] : provider === 'codex' ? [line({ type: 'turn.completed' })] : [];
const assistant = (provider: ProviderId, text: string, id = 'message') => provider === 'claude' ? line({ type: 'assistant', message: { id, content: [{ type: 'text', text }] } })
  : provider === 'codex' ? line({ type: 'item.completed', item: { id, type: 'agent_message', text } })
  : line({ type: 'message', role: 'assistant', id, sessionId: 'native', content: [{ type: 'text', text }] });
async function run(provider: ProviderId, rows: string[], qa = true) {
  const fake = makeFakeSpawner({ lines: [...rows, ...terminal(provider)] });
  const registry = createProviderRegistry({ spawn: fake.spawn, isInstalled: () => true, readVibeExportFile: async () => JSON.stringify({ outcome: 'finished', stop_reason: null }) });
  const req: TurnRequest = { provider, cwd: '/repo', prompt: 'User prompt', ...(qa ? { qa: { version: 1 } } : {}) };
  const events: TurnEvent[] = []; for await (const e of registry.get(provider).run(req)) events.push(e);
  const prompt = provider === 'codex' ? fake.calls[0]!.args.at(-1)!
    : provider === 'vibe' ? fake.procs[0]!.writes()[0]!
    : JSON.parse(fake.procs[0]!.writes()[0]!).message.content;
  return { events, fake, prompt };
}
const prose = (events: readonly TurnEvent[]) => events.filter(e => e.kind === 'assistant-delta').map(e => e.text).join('');

test('Claude Codex and Vibe assistant fixtures share opt-in QA decoding', async () => {
  const questions: QaRequestV1['questions'][number][] = [];
  for (const required of [true, false]) for (const type of ['boolean', 'single', 'multiple', 'text'] as const) {
    for (const feedback of type === 'text' ? [undefined] : ['none', 'comment', 'alternative'] as const) {
      questions.push({ id: 'q' + questions.length, title: 'Question 😀', prompt: '  Choose\r\nnow  ', required, type,
        ...(feedback === undefined ? {} : { feedback }),
        ...(type === 'single' || type === 'multiple' ? { options: [{ id: 'z', label: 'Z' }, { id: 'a', label: 'A' }] } : {}),
        ...(type === 'multiple' ? { minSelections: 1, maxSelections: 2 } : {}) } as QaRequestV1['questions'][number]);
    }
  }
  assert.equal(questions.length, 20);
  for (const provider of ['claude', 'codex', 'vibe'] as const) {
    // Each variant independently, followed by one mixed group: never rely on a
    // boolean-only fixture to prove radio, checkbox, text or multi-tab payloads.
    for (const group of [...questions.map(question => [question]), questions]) {
      const mixed: QaRequestV1 = { version: 1, id: 'matrix', title: 'Matrix', questions: group };
      const text = 'Before\n```insrc:qa\n' + JSON.stringify(mixed) + '\n```\nAfter';
      const result = await run(provider, [assistant(provider, text)]);
      const candidates = result.events.filter(e => e.kind === 'qa-request-candidate');
      assert.equal(candidates.length, 1, provider + '/' + group[0]!.id + '/' + group.length);
      assert.deepEqual(candidates[0]!.request, mixed);
      assert.equal(candidates[0]!.canonical, QaRequestV1.canonical(mixed));
      assert.equal(markerFor(candidates[0]!), null);
      assert.equal(prose(result.events), 'Before\nAfter');
      assert.equal(result.events.some(e => e.kind === 'qa-diagnostic'), false);
    }
    const { events } = await run(provider, [assistant(provider, 'Before\n' + envelope + '\nAfter')]);
    const candidates = events.filter(e => e.kind === 'qa-request-candidate');
    assert.equal(candidates.length, 1, provider); assert.deepEqual(candidates[0]!.request, request);
    assert.equal(candidates[0]!.requestId, request.id); assert.equal(candidates[0]!.canonical, QaRequestV1.canonical(request as QaRequestV1));
    assert.equal(prose(events), 'Before\nAfter'); assert.equal(events.at(-1)?.kind, 'done');
    assert.equal(markerFor(candidates[0]!), null); // Foundation candidates do not become active UI.
    const truncated = await run(provider, [assistant(provider, '```insrc:qa\n{}')]);
    assert.ok(truncated.events.some(e => e.kind === 'qa-diagnostic' && e.code === 'truncated'));
    assert.equal(truncated.events.filter(e => e.kind === 'qa-request-candidate').length, 0);
  }
});

test('item replay deduplicates candidates without suppressing independent prose', async () => {
  const text = 'Before\n' + envelope + '\nAfter\n';
  const rows = [line({ type: 'agent_message_delta', item_id: 'one', delta: text.slice(0, 17) }), line({ type: 'agent_message_delta', item_id: 'one', delta: text.slice(17) }),
    assistant('codex', text, 'one'), assistant('codex', text, 'one'), assistant('codex', 'same\n', 'two'), assistant('codex', 'same\n', 'three')];
  const { events } = await run('codex', rows);
  assert.equal(events.filter(e => e.kind === 'qa-request-candidate').length, 1);
  assert.equal(prose(events), 'Before\nAfter\nsame\nsame\n');
  for (const provider of ['claude', 'vibe'] as const) {
    const result = await run(provider, [assistant(provider, text, 'one'), assistant(provider, text, 'one'), assistant(provider, 'same\n', 'two'), assistant(provider, 'same\n', 'three')]);
    assert.equal(result.events.filter(e => e.kind === 'qa-request-candidate').length, 1);
    assert.equal(prose(result.events), 'Before\nAfter\nsame\nsame\n');
  }
  const prefix = 'Hello\n';
  const partial = await run('codex', [line({ type: 'agent_message_delta', item_id: 'one', delta: prefix }), assistant('codex', prefix + envelope, 'one')]);
  assert.equal(prose(partial.events), prefix); assert.equal(partial.events.filter(e => e.kind === 'qa-request-candidate').length, 1);
  const bounded = await run('codex', Array.from({ length: 80 }, (_, i) => assistant('codex', 'same\n', 'm' + i)));
  assert.equal(bounded.events.filter(e => e.kind === 'qa-diagnostic' && e.code === 'source-limit').length, 1);
  assert.equal(prose(bounded.events), 'same\n'.repeat(80));
  const noNewlines = await run('codex', Array.from({ length: 65 }, (_, i) => assistant('codex', '`', 'm' + i)));
  assert.equal(prose(noNewlines.events), '`'.repeat(65));
  assert.equal(noNewlines.events.filter(e => e.kind === 'qa-diagnostic' && e.code === 'source-limit').length, 1);
  const bufferedLegacy = await run('codex', [assistant('codex', '```insrc:select\n', 'first'),
    ...Array.from({ length: 63 }, (_, i) => assistant('codex', ' ', 'm' + i)), assistant('codex', '{}\n```', 'limit')]);
  assert.equal(prose(bufferedLegacy.events), '```insrc:select\n' + ' '.repeat(63) + '{}\n```');
  assert.equal(bufferedLegacy.events.some(e => e.kind === 'selection-request'), false);
});

test('authoring instructions remain opt-in and never reinterpret tool or permission output', async () => {
  for (const provider of ['claude', 'codex', 'vibe'] as const) {
    const enabled = await run(provider, [assistant(provider, envelope)]), disabled = await run(provider, [assistant(provider, envelope)], false);
    assert.equal(disabled.prompt, 'User prompt'); assert.equal(prose(disabled.events), envelope);
    assert.equal(disabled.events.some(e => e.kind === 'qa-request-candidate'), false);
    assert.match(enabled.prompt, /at most one question group, then end your turn/);
    assert.match(enabled.prompt, /Selection never sends an answer/);
    const example = enabled.prompt.match(/```insrc:qa\n(.*?)\n```/s)![1]!;
    assert.equal(QaRequestV1.validate(JSON.parse(example)).ok, true);
    assert.deepEqual(JSON.parse(enabled.prompt.split('Q&A request schema (version 1):\n')[1]!), JSON.parse(JSON.stringify(QA_REQUEST_SCHEMA)));
    const withoutPrompt = (args: readonly string[]) => args.map(a => a.startsWith('/tmp/insrc-vibe-turn-') ? '<output-dir>' : a === enabled.prompt || a === disabled.prompt ? '<prompt>' : a);
    assert.deepEqual(withoutPrompt(enabled.fake.calls[0]!.args), withoutPrompt(disabled.fake.calls[0]!.args));
    assert.deepEqual(enabled.fake.calls[0]!.env, disabled.fake.calls[0]!.env);
  }
  const rows: Record<ProviderId, string[]> = {
    claude: [line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tool', content: envelope }] } }), line({ type: 'control_request', request_id: 'permission', request: { subtype: 'can_use_tool', tool_name: 'Bash', detail: envelope } })],
    codex: [line({ type: 'item.completed', item: { id: 'tool', type: 'command_execution', command: 'cat note', aggregated_output: envelope } }), line({ type: 'command_execution.delta', delta: envelope }), line({ type: 'item.delta', item: { type: 'command_execution' }, delta: envelope }), line({ type: 'exec_approval_request', request_id: 'permission', detail: envelope })],
    vibe: [line({ type: 'message', role: 'tool', sessionId: 'native', content: [{ type: 'text', text: envelope }] }), line({ type: 'message', role: 'user', content: [{ type: 'tool_result', tool_call_id: 'tool', content: envelope }] })],
  };
  for (const provider of ['claude', 'codex', 'vibe'] as const) {
    const result = await run(provider, rows[provider]); assert.equal(result.events.some(e => e.kind === 'qa-request-candidate'), false);
    assert.equal(prose(result.events), ''); assert.ok(result.events.some(e => e.kind === 'tool-result'));
    if (provider !== 'vibe') assert.ok(result.events.some(e => e.kind === 'approval-request'));
  }
  const malformed = await run('codex', [assistant('codex', '```insrc:qa\n' + JSON.stringify({ invalid: '```insrc:select\n{"prompt":"bad","options":[{"id":"a","label":"A"}]}\n```' }) + '\n```')]);
  assert.equal(malformed.events.some(e => e.kind === 'selection-request' || e.kind === 'qa-request-candidate'), false);
});

test('QA parser checkpoints stay paired with live resumed and observer cursors', async () => {
  type Snapshot = Parameters<NonNullable<RunOptions['onDecoderState']>>[0];
  const root = mkdtempSync(join(tmpdir(), 'qa-checkpoints-'));
  const output = createSessionOutput({ root, pollMs: 2 });
  const source = 'Before 😀\n' + envelope + '\nAfter\n';
  try {
    const malformedFrame = line({ type: 'assistant', message: { id: 'one', content: [{ type: 'text', text: envelope + '\n' }, null] } });
    const recovered = await run('claude', [malformedFrame, assistant('claude', envelope + '\n', 'one')]);
    assert.equal(recovered.events.filter(e => e.kind === 'qa-request-candidate').length, 1, 'a rejected native frame cannot consume replay identity');
    for (const split of [1, 10, 14, 25, source.indexOf('questions') + 3, source.lastIndexOf('```') + 1, source.lastIndexOf('```') + 3]) {
      const turnId = 'turn-' + split, sessionId = 'session-' + split;
      const segment = await output.beginTurn(sessionId, turnId);
      const rows = [line({ type: 'agent_message_delta', item_id: 'one', delta: source.slice(0, split) }), line({ type: 'agent_message_delta', item_id: 'one', delta: source.slice(split) }),
        assistant('codex', source, 'one'), assistant('codex', 'same\n', 'two'), assistant('codex', 'same\n', 'three'), ...terminal('codex')];
      appendFileSync(segment.outPath, rows.join('\n') + '\n'); await output.endTurn(sessionId, turnId, { code: 0, signal: null });
      const adapter = createProviderRegistry({ spawn: makeFakeSpawner({ lines: [] }).spawn, isInstalled: () => true, sessionOutput: output, isAlive: () => false, livenessPollMs: 2 }).get('codex');
      const paused: { state?: Snapshot; cursor?: TurnCursor } = {};
      const abort = new AbortController(), events: TurnEvent[] = [];
      for await (const event of adapter.resume!({ cursor: segment.cursor, pid: undefined, startedAt: null, qa: { version: 1 } }, {
        drain: true, signal: abort.signal, onDecoderState: state => { paused.state = structuredClone(state); },
        onProgress: cursor => { paused.cursor = cursor; abort.abort(); },
      })) events.push(event);
      assert.ok(paused.state?.qa && paused.cursor); assert.equal(paused.state.qaMode, 1);
      assert.deepEqual(paused.state.qa.parser.position, { turnId, generation: paused.cursor.generation, offset: paused.cursor.offset });
      assert.equal(paused.state.qa.items[0]?.seen, source.slice(0, split).length);
      const missing: TurnEvent[] = [];
      for await (const event of adapter.resume!({ cursor: paused.cursor, pid: undefined, startedAt: null, qa: { version: 1 } }, { drain: true })) missing.push(event);
      assert.equal(missing.some(e => e.kind === 'qa-request-candidate'), false);
      assert.ok(missing.some(e => e.kind === 'qa-diagnostic' && e.code === 'checkpoint-invalid'));
      const invalidCursor: TurnEvent[] = [];
      for await (const event of adapter.resume!({ cursor: { ...paused.cursor, offset: -1 }, pid: undefined, startedAt: null, decoderState: paused.state })) invalidCursor.push(event);
      assert.ok(invalidCursor.some(e => e.kind === 'qa-diagnostic' && e.code === 'checkpoint-invalid'));
      assert.equal(invalidCursor.some(e => e.kind === 'qa-request-candidate'), false);
      const blocked: TurnEvent[] = [];
      for await (const event of adapter.resume!({ cursor: segment.cursor, pid: undefined, startedAt: null, qa: { version: 1 }, decoderState: { qaMode: 'blocked' } }, {
        drain: true, onDecoderState: state => { assert.equal(state.qaMode, 'blocked'); },
      })) blocked.push(event);
      assert.equal(blocked.some(e => e.kind === 'qa-request-candidate' || e.kind === 'selection-request'), false);
      const resumedState: { current?: Snapshot } = {};
      for await (const event of adapter.resume!({ cursor: paused.cursor, pid: undefined, startedAt: null, decoderState: paused.state }, {
        drain: true, onDecoderState: state => { resumedState.current = state; }, onProgress: cursor => {
          assert.deepEqual(resumedState.current?.qa?.parser.position, { turnId, generation: cursor.generation, offset: cursor.offset });
        },
      })) events.push(event);
      assert.equal(events.filter(e => e.kind === 'qa-request-candidate').length, 1, 'split ' + split);
      assert.equal(prose(events), 'Before 😀\nAfter\nsame\nsame\n');
      assert.equal(resumedState.current?.qa?.items.find(i => i.id === 'codex:one:0')?.completed, true);

      for (const corrupt of [{ ...paused.state.qa, version: 2 }, { ...paused.state.qa, parser: undefined }, { ...paused.state.qa, items: [{ id: 'x', seen: -1, completed: false }] }, { ...paused.state.qa, items: [{ id: 'x', seen: Number.MAX_SAFE_INTEGER, completed: false }] },
        { ...paused.state.qa, parser: { ...paused.state.qa.parser, position: { ...paused.state.qa.parser.position, turnId: 'foreign' } } },
        { ...paused.state.qa, parser: { ...paused.state.qa.parser, position: { ...paused.state.qa.parser.position, offset: paused.cursor.offset - 1 } } }]) {
        const bad: TurnEvent[] = [];
        for await (const event of adapter.resume!({ cursor: paused.cursor, pid: undefined, startedAt: null, decoderState: { ...paused.state, qa: corrupt as never } }, { drain: true })) bad.push(event);
        assert.equal(bad.some(e => e.kind === 'qa-request-candidate' || e.kind === 'selection-request'), false);
        assert.ok(bad.some(e => e.kind === 'qa-diagnostic' && e.code === 'checkpoint-invalid'));
      }
    }
    // Exercise real owned local process/file plumbing without invoking any provider CLI.
    const liveRows = [assistant('codex', source), ...terminal('codex')];
    const live = createProviderRegistry({ spawn: (_cmd, _args, options) => nodeSpawner(process.execPath, ['-e', 'process.stdout.write(' + JSON.stringify(liveRows.join('\n') + '\n') + ')'], options), isInstalled: () => true, sessionOutput: output }).get('codex');
    const observed: { state?: Snapshot; process?: TurnProcess } = {};
    const liveEvents: TurnEvent[] = [];
    for await (const event of live.run({ provider: 'codex', prompt: 'test', cwd: process.cwd(), qa: { version: 1 } }, { sessionId: 'live', onSpawn: proc => { observed.process = proc; }, onDecoderState: state => { observed.state = state; }, onProgress: cursor => {
      assert.deepEqual(observed.state?.qa?.parser.position, { turnId: cursor.turnId, generation: cursor.generation, offset: cursor.offset });
    } })) liveEvents.push(event);
    assert.equal(liveEvents.filter(e => e.kind === 'qa-request-candidate').length, 1);
    await observed.process!.exit; await waitFor(() => readFileSync(join(root, 'live.ndjson'), 'utf8').includes('turn-end'));
    const legacy = await output.beginTurn('legacy', 'legacy-turn'); appendFileSync(legacy.outPath, [assistant('codex', envelope), ...terminal('codex')].join('\n') + '\n');
    await output.endTurn('legacy', 'legacy-turn', { code: 0, signal: null });
    const reader = createProviderRegistry({ spawn: makeFakeSpawner({ lines: [] }).spawn, isInstalled: () => true, sessionOutput: output, isAlive: () => false }).get('codex');
    const old: TurnEvent[] = [];
    for await (const event of reader.resume!({ cursor: legacy.cursor, pid: undefined, startedAt: null }, { onDecoderState: state => { assert.equal(state.qa, undefined); assert.equal(state.qaMode, undefined); } })) old.push(event);
    assert.equal(prose(old), envelope); assert.equal(old.some(e => e.kind === 'qa-request-candidate'), false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('production default preserves legacy output selection and permission behavior', async () => {
  const legacy = '```insrc:select\n' + JSON.stringify({ prompt: 'Pick one', options: [{ id: 'a', label: 'A' }] }) + '\n```';
  for (const provider of ['claude', 'codex', 'vibe'] as const) {
    const permission = provider === 'claude'
      ? line({ type: 'control_request', request_id: 'permission', request: { subtype: 'can_use_tool', tool_name: 'Bash', command: 'pwd' } })
      : line({ type: provider === 'codex' ? 'exec_approval_request' : 'approval_request', request_id: 'permission', tool_name: 'shell', command: 'pwd' });
    const result = await run(provider, [assistant(provider, 'Hello\n' + legacy + '\n' + envelope), permission], false);
    assert.equal(result.prompt, 'User prompt');
    assert.equal(prose(result.events), 'Hello\n' + envelope);
    assert.equal(result.events.some(e => e.kind === 'qa-request-candidate' || e.kind === 'qa-diagnostic'), false);
    const selection = result.events.filter(e => e.kind === 'selection-request');
    assert.equal(selection.length, 1); assert.equal(selection[0]!.prompt, 'Pick one');
    assert.deepEqual(selection[0]!.options, [{ id: 'a', label: 'A' }]);
    const approval = result.events.filter(e => e.kind === 'approval-request');
    assert.equal(approval.length, 1); assert.equal(approval[0]!.requestId, 'permission'); assert.equal(approval[0]!.resolution, 'in-turn');
    assert.equal(result.events.at(-1)?.kind, 'done');
  }
});

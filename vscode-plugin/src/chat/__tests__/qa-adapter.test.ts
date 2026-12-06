import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProviderRegistry } from '../cli-adapter.js';
import type { ProviderId, TurnRequest } from '../cli-adapter.js';
import type { TurnEvent } from '../stream-events.js';
import { makeFakeSpawner } from './fixtures.js';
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
  for (const provider of ['claude', 'codex', 'vibe'] as const) {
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

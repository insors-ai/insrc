/**
 * ISSUE-6062cafbcac5d979 t1: today's Vibe effect-line decoding is pinned before
 * vibeToolCallEvent is extracted, and the extracted builder must give the same
 * tool-call from an effect's detail.input as from Vibe's journal call.arguments.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vibeMapper, vibeToolCallEvent, type TurnState } from '../cli-adapter.js';

// Recorded from vibe 3.2.9 headless `--output streaming` (sleep 2 && echo ok).
const BASH = "{\"id\":\"effect-d48377eb-2c3f-5d28-afa7-dbd2834c9c0d\",\"sessionId\":\"f1216690-69ad-8f54-9892-cbe0b7693ab3\",\"turnId\":\"turn-890e1a2f833563c1f11d7a4e45de6e8b\",\"inputEntryId\":\"message-97ac6c8ae4e1cdba19cf3671\",\"createdAt\":1798692968051,\"updatedAt\":1798692970143,\"generationStatus\":\"completed\",\"relatedEntryId\":null,\"type\":\"effect\",\"title\":\"file_system.bash\",\"detail\":{\"toolName\":\"file_system.bash\",\"display\":{\"summary\":\"bash: sleep 2 && echo ok\",\"content\":null,\"suffix\":\"\",\"verb\":\"Running\",\"message\":\"sleep 2 && echo ok\",\"settledVerb\":\"Ran\",\"settledMessage\":\"sleep 2 && echo ok\",\"statusText\":\"Running command\"},\"kind\":\"shell\",\"input\":{\"command\":\"sleep 2 && echo ok\"}},\"state\":{\"status\":\"completed\",\"outputText\":\"ok\\n\",\"output\":{\"stdout\":\"ok\\n\",\"stderr\":\"\",\"output\":\"\",\"truncated\":false},\"durationMs\":0.0,\"display\":{\"success\":true,\"verb\":\"Ran\",\"message\":\"sleep 2 && echo ok\",\"warnings\":[],\"approvalNote\":null,\"suffix\":\"\"},\"decision\":\"execute\",\"approvalType\":\"always\",\"approvalSource\":\"bypass\"},\"toolCallId\":\"ujboNDU5m\"}";
const rec = JSON.parse(BASH) as Record<string, any>;
// Same record shape with a failed status, and as an insrc_present MCP call.
const FAILED = JSON.stringify({ ...rec, toolCallId: 'fail1', detail: { ...rec.detail, input: { command: 'false' } }, state: { ...rec.state, status: 'failed', outputText: 'exit 1\n' } });
const PRESENT = JSON.stringify({ ...rec, toolCallId: 'pres1', title: 'mcp_insrc.insrc_present', detail: { ...rec.detail, toolName: 'mcp_insrc.insrc_present', kind: 'tool', input: { documents: ['LLD-abc-s1', 'docs/x/PLAN.md'], repo: '/r' } }, state: { ...rec.state, outputText: '{"presented":["LLD-abc-s1"]}' } });

test('Vibe effect lines decode to the pinned events (bash, failed bash, MCP insrc_present)', () => {
  assert.deepEqual(vibeMapper.mapLine(BASH, 'T1', {}), [
    { kind: 'tool-call', turnId: 'T1', tool: 'file_system.bash', command: 'sleep 2 && echo ok', callId: 'ujboNDU5m' },
    { kind: 'tool-result', turnId: 'T1', output: 'ok\n', command: 'sleep 2 && echo ok', callId: 'ujboNDU5m' },
  ]);
  assert.deepEqual(vibeMapper.mapLine(FAILED, 'T1', {}), [
    { kind: 'tool-call', turnId: 'T1', tool: 'file_system.bash', command: 'false', callId: 'fail1' },
    { kind: 'tool-result', turnId: 'T1', output: 'exit 1\n', command: 'false', callId: 'fail1', isError: true },
  ]);
  assert.deepEqual(vibeMapper.mapLine(PRESENT, 'T1', {}), [
    { kind: 'tool-call', turnId: 'T1', tool: 'mcp_insrc.insrc_present', mcp: { server: 'insrc', name: 'insrc_present' }, present: ['LLD-abc-s1', 'docs/x/PLAN.md'], callId: 'pres1' },
    { kind: 'tool-result', turnId: 'T1', output: '{"presented":["LLD-abc-s1"]}', callId: 'pres1' },
  ]);
  // key order is part of "byte-identical": the serialized rows match too
  assert.equal(JSON.stringify(vibeMapper.mapLine(BASH, 'T1', {})[0]), '{"kind":"tool-call","turnId":"T1","tool":"file_system.bash","command":"sleep 2 && echo ok","callId":"ujboNDU5m"}');
});

test('vibeToolCallEvent builds the same event from effect input and journal arguments', () => {
  // The journal's action_intent for the same call (vibe 3.2.9) carries call.arguments with extra keys.
  const journalArgs = { command: 'sleep 2 && echo ok', timeout_seconds: 30 };
  const fromEffect: TurnState = {};
  const fromJournal: TurnState = {};
  const a = vibeToolCallEvent('T1', 'file_system.bash', 'ujboNDU5m', rec.detail.input, fromEffect);
  const b = vibeToolCallEvent('T1', 'file_system.bash', 'ujboNDU5m', journalArgs, fromJournal);
  assert.equal(JSON.stringify(b), JSON.stringify(a));
  assert.deepEqual(a, vibeMapper.mapLine(BASH, 'T1', {})[0]);
  assert.deepEqual(fromJournal.toolCommands, { ujboNDU5m: 'sleep 2 && echo ok' });
  const presentArgs = { documents: ['LLD-abc-s1', 'docs/x/PLAN.md'], repo: '/r' };
  assert.deepEqual(vibeToolCallEvent('T1', 'mcp_insrc.insrc_present', 'pres1', presentArgs, {}), vibeMapper.mapLine(PRESENT, 'T1', {})[0]);
});

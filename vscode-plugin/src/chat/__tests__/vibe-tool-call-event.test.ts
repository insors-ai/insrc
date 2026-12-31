/**
 * ISSUE-6062cafbcac5d979 t1: today's Vibe effect-line decoding is pinned before
 * vibeToolCallEvent is extracted, and the extracted builder must give the same
 * tool-call from an effect's detail.input as from Vibe's journal call.arguments.
 *
 * fixtures/vibe-3.2.9-effects.jsonl holds four effect lines recorded from vibe 3.2.9
 * headless `--output streaming` (bash `sleep 2 && echo ok`; bash `false`, which vibe
 * reports as completed; a read_file of a missing path, reported failed; and an
 * mcp_insrc.insrc_present call). fixtures/vibe-3.2.9-effects.expected.jsonl is what the
 * decoder produced for them at 0d644c8ec, before the extraction (evidence/t1-pinned.md).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { vibeMapper, vibeToolCallEvent, type TurnState } from '../cli-adapter.js';

const here = (name: string): string => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const lines = (name: string): string[] => readFileSync(here(name), 'utf8').split('\n').filter((l) => l.trim() !== '');
const RECORDED = lines('vibe-3.2.9-effects.jsonl');
const PINNED = lines('vibe-3.2.9-effects.expected.jsonl');

test('Vibe effect lines decode to the pinned events (bash, failed bash, MCP insrc_present)', () => {
  assert.equal(RECORDED.length, 4);
  assert.equal(PINNED.length, RECORDED.length);
  for (const [i, line] of RECORDED.entries()) {
    // byte-identical: the serialized events (fields and key order) match the pre-extraction output
    assert.equal(JSON.stringify(vibeMapper.mapLine(line, 'T1', {})), PINNED[i], `recorded line ${i + 1}`);
  }
  // the failing read_file closes as an error; bash `false` is a completed tool in vibe
  const [, falseBash, failedRead, present] = PINNED.map((l) => JSON.parse(l) as Array<Record<string, unknown>>);
  assert.equal(falseBash?.[1]?.['isError'], undefined);
  assert.equal(failedRead?.[1]?.['isError'], true);
  assert.deepEqual(present?.[0]?.['present'], ['PLAN-e054f68f3ee2741c-s1']);
});

test('vibeToolCallEvent builds the same event from effect input and journal arguments', () => {
  const rec = JSON.parse(RECORDED[0]!) as { toolCallId: string; detail: { toolName: string; input: Record<string, unknown> } };
  // The journal's action_intent for this same call (vibe 3.2.9) carries call.arguments with an extra key.
  const journalArgs = { command: 'sleep 2 && echo ok', timeout_seconds: 30 };
  const fromEffect: TurnState = {};
  const fromJournal: TurnState = {};
  const a = vibeToolCallEvent('T1', rec.detail.toolName, rec.toolCallId, rec.detail.input, fromEffect);
  const b = vibeToolCallEvent('T1', 'file_system.bash', 'ujboNDU5m', journalArgs, fromJournal);
  assert.equal(JSON.stringify(b), JSON.stringify(a));
  assert.equal(JSON.stringify(a), JSON.stringify(vibeMapper.mapLine(RECORDED[0]!, 'T1', {})[0]));
  assert.deepEqual(fromJournal.toolCommands, { ujboNDU5m: 'sleep 2 && echo ok' });
  // an MCP insrc_present start from journal arguments matches the effect's row
  const pres = JSON.parse(RECORDED[3]!) as { toolCallId: string; detail: { toolName: string; input: Record<string, unknown> } };
  assert.equal(
    JSON.stringify(vibeToolCallEvent('T1', pres.detail.toolName, pres.toolCallId, { ...pres.detail.input }, {})),
    JSON.stringify(vibeMapper.mapLine(RECORDED[3]!, 'T1', {})[0]),
  );
});

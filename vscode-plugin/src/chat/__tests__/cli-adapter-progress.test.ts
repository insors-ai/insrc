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

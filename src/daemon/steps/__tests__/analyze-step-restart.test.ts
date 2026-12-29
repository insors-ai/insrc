/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic e1bfe4a4, Story s5: an analysis part-way through (after plan)
 * continues with the same token after the step-state store is rebuilt over
 * the same directory, as it is when the daemon restarts. Its real payloads,
 * and a security review's, are JSON-safe (no turn held in memory only); a
 * session-memory analysis never reaches the store, so it writes no file.
 *
 * Run: npx tsx --test src/daemon/steps/__tests__/analyze-step-restart.test.ts
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { closeGraphStore, setGraphStorePath } from '../../../db/graph/store.js';
import { getLogger } from '../../../shared/logger.js';
import { ConnectionExecutionError, runWithConnectionExecution, sessionConnectionExecution } from '../../../shared/step-context.js';
import { RequestLifetime } from '../../request-context.js';
import { LocalStepStateStore, firstJsonUnsafePath, getStepStateStore, installStepStateStore } from '../../threads/step-state.js';
import { handleAnalyzeStep } from '../analyze-step/handler.js';
import { saveState as saveAnalyzeState } from '../analyze-step/state-store.js';
import { STATE_VERSION } from '../analyze-step/state.js';
import type { StepStatePayload } from '../analyze-step/state.js';
import type { ReviewTargets } from '../../../workflow/artifact-core/types.js';

// The graph store at the default path belongs to the daemon alone: give this file a temporary one.
const GRAPH_DIR = mkdtempSync(join(tmpdir(), 'insrc-test-store-'));
setGraphStorePath(join(GRAPH_DIR, 'graph.lmdb'));
after(async () => { await closeGraphStore(); rmSync(GRAPH_DIR, { recursive: true, force: true }); });

const LAYERS = { system: 's', focus: 'f', summary: 'sum', structure: 'st', surface: 'su', artefacts: 'a', upstream: 'u' };

function reply(env: { content: readonly { text: string }[] }): Record<string, unknown> {
	return JSON.parse(env.content[0]!.text) as Record<string, unknown>;
}

function files(dir: string, kind: string): string[] {
	try { return readdirSync(join(dir, kind)); } catch { return []; }
}

/** Collects the step-state logger's warnings and errors (an in-memory-only turn is warned or logged as an error). */
function captureStepStateLogs(): { logs: unknown[]; restore: () => void } {
	const log = getLogger('step-state');
	const logs: unknown[] = [];
	const { warn, error } = log;
	log.warn = ((obj: unknown) => { logs.push(obj); }) as typeof log.warn;
	log.error = ((obj: unknown) => { logs.push(obj); }) as typeof log.error;
	return { logs, restore: () => { log.warn = warn; log.error = error; } };
}

test('an analysis part-way through (after plan) continues after the step-state store is rebuilt', async () => {
	const stateDir = mkdtempSync(join(tmpdir(), 'insrc-step-restart-'));
	const repo = mkdtempSync(join(tmpdir(), 'insrc-an-restart-'));
	const capture = captureStepStateLogs();
	try {
		installStepStateStore(new LocalStepStateStore(undefined, undefined, stateDir));
		const start = reply(await handleAnalyzeStep({ phase: 'start', repo, focus: 'map the module', target: 'code', scope: 'S' }));
		assert.equal(start['next'], 'emit_plan', JSON.stringify(start).slice(0, 400));
		const planned = reply(await handleAnalyzeStep({ phase: 'plan', state: start['state'], plan: { answerType: 'structural-map', synthesisHint: 'map the module', explorations: [] } }));
		assert.equal(planned['next'], 'emit_bundle', JSON.stringify(planned).slice(0, 400));
		const token = planned['state'] as string;
		assert.deepEqual(files(stateDir, 'analyze'), [`${token}.json`], 'the live turn is on disk, one file for the run');
		// The real payload passes the JSON-safety walker.
		const stored = await getStepStateStore().read('analyze', token) as { payload: unknown };
		assert.equal(firstJsonUnsafePath(stored.payload), undefined);

		// The daemon restarts: a new store over the same directory.
		installStepStateStore(new LocalStepStateStore(undefined, undefined, stateDir));
		const done = reply(await handleAnalyzeStep({ phase: 'bundle', state: token, bundle: LAYERS }));
		assert.equal(done['next'], 'done', JSON.stringify(done).slice(0, 400));
		assert.deepEqual(capture.logs, [], 'every analyze payload was written to disk (none held in memory only)');
	} finally {
		capture.restore();
		installStepStateStore(new LocalStepStateStore());
		rmSync(stateDir, { recursive: true, force: true });
		rmSync(repo, { recursive: true, force: true });
	}
});

test('a session-memory analysis writes no file', async () => {
	const stateDir = mkdtempSync(join(tmpdir(), 'insrc-step-restart-'));
	const repo = mkdtempSync(join(tmpdir(), 'insrc-an-restart-'));
	try {
		installStepStateStore(new LocalStepStateStore(undefined, undefined, stateDir));
		const execution = sessionConnectionExecution(
			Object.freeze({ sessionHandle: 'h', lookupRoot: repo, daemonEpoch: 'e' }) as never,
			{ bindingId: 'b', audience: 'workbench-ui', controlGeneration: 1, lifetime: new RequestLifetime(), assertActive: () => {} },
		);
		// A session-memory analysis through the handler: whatever it answers, nothing reaches the durable store.
		await handleAnalyzeStep({ phase: 'start', repo, focus: 'map the module', target: 'code', scope: 'S' }, execution);
		// Its state goes to the connection-private table, never the shared store ...
		await saveAnalyzeState({ version: STATE_VERSION, stage: 'awaiting_plan' } as unknown as StepStatePayload, execution).catch(() => undefined);
		// ... and the shared store itself refuses to persist anything while a session-memory run is executing.
		await assert.rejects(
			runWithConnectionExecution(execution, () => getStepStateStore().mint('analyze', { version: STATE_VERSION })),
			(e: unknown) => e instanceof ConnectionExecutionError && e.code === 'unsupported-temporary',
		);
		for (const kind of ['analyze', 'workflow', 'security-review']) assert.deepEqual(files(stateDir, kind), [], `no ${kind} file`);
	} finally {
		installStepStateStore(new LocalStepStateStore());
		rmSync(stateDir, { recursive: true, force: true });
		rmSync(repo, { recursive: true, force: true });
	}
});

test('a security review confirm_wait payload is written to disk', async () => {
	const stateDir = mkdtempSync(join(tmpdir(), 'insrc-step-restart-'));
	const capture = captureStepStateLogs();
	try {
		installStepStateStore(new LocalStepStateStore(undefined, undefined, stateDir));
		// The payload the handler mints for a confirm_wait (StatePayload in handle-security-review-step.ts): the repo, the
		// review targets (Pointers, an optional section left undefined as the handler passes it through) and the story.
		const targets: ReviewTargets = { entries: [{ path: 'src/a.ts', section: undefined, contentHash: 'sha256:abc' }, { path: 'src/b.ts' }] };
		const payload = { repoPath: '/work/repo', targets, epicHash: 'e1bfe4a4e63b6e95', storyId: 's5' };
		assert.equal(firstJsonUnsafePath(payload), undefined);
		const token = await getStepStateStore().mint('security-review', payload);
		assert.deepEqual(files(stateDir, 'security-review'), [`${token}.json`]);
		installStepStateStore(new LocalStepStateStore(undefined, undefined, stateDir));
		const entry = await getStepStateStore().take('security-review', token) as { payload: unknown };
		assert.deepEqual(entry.payload, JSON.parse(JSON.stringify(payload)), 'the confirm_wait payload survives the rebuild (an undefined section reads back as absent, as JSON carries it)');
		assert.deepEqual(capture.logs, []);
	} finally {
		capture.restore();
		installStepStateStore(new LocalStepStateStore());
		rmSync(stateDir, { recursive: true, force: true });
	}
});

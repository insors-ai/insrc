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
import { handleSecurityReviewStep, _setSecurityReviewStepDepsForTests } from '../../../workflow/security-review/handle-security-review-step.js';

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
	// Admitting a temporary-connection session needs the daemon's session owner (ConnectionSessionRpc); in-process the
	// admission cannot complete. What this test pins is the two walls a session run's state meets: the analyze state
	// store sends a session-memory save to its connection-private table (never the shared store), and the shared
	// store refuses to persist anything while a session-memory run is executing.
	const stateDir = mkdtempSync(join(tmpdir(), 'insrc-step-restart-'));
	const repo = mkdtempSync(join(tmpdir(), 'insrc-an-restart-'));
	try {
		installStepStateStore(new LocalStepStateStore(undefined, undefined, stateDir));
		const execution = sessionConnectionExecution(
			Object.freeze({ sessionHandle: 'h', lookupRoot: repo, daemonEpoch: 'e' }) as never,
			{ bindingId: 'b', audience: 'workbench-ui', controlGeneration: 1, lifetime: new RequestLifetime(), assertActive: () => {} },
		);
		// A session-memory save takes the private path: unadmitted, it is refused there, before any shared-store write.
		await assert.rejects(
			saveAnalyzeState({ version: STATE_VERSION, stage: 'awaiting_plan' } as unknown as StepStatePayload, execution),
			(e: unknown) => e instanceof ConnectionExecutionError && e.code === 'session-expired',
		);
		// The shared store refuses to persist inside a session-memory run.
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
	const report = {
		findings: [], unresolvedDependencies: [], unavailableSources: [], reconciliation: [],
		receipts: { round1: { id: 'r1', result: 'pass', ranAt: '2026-12-29T00:00:00.000Z' }, round2: { id: 'r2', result: 'pass', ranAt: '2026-12-29T00:00:00.000Z' } },
		effectiveModel: { provider: 'cli-claude', modelId: 'claude-opus' },
		baseReportMarkdown: '# base', supplementalMarkdown: '## supplemental', degraded: true,
	};
	_setSecurityReviewStepDepsForTests({
		isRepoRegistered: async () => true, canonicallyContained: async () => undefined,
		resolveRepoLastIndexedAt: async () => 1_000_000,
		statTarget: async () => ({ kind: 'ok' as const, mtimeMs: 2_000_000 }),   // newer than the index: confirm_wait
		resolveSecurityModel: async () => ({ status: 'configured', provider: 'cli-claude', modelId: 'claude-opus' }),
		collectDependencyAdvisories: async () => ({ contentIdentity: 'id', contentStable: true, readOnly: true, queriedCoordinates: [], matches: [], perManagerMode: [], unresolvedDependencies: [], unavailableSources: [] }),
		runSecurityReview: async () => report,
	} as never);
	try {
		installStepStateStore(new LocalStepStateStore(undefined, undefined, stateDir));
		const first = await handleSecurityReviewStep({ phase: 'start', repoPath: '/repo', targets: { entries: [{ path: 'app.ts' }] }, epicHash: 'e1bfe4a4e63b6e95', storyId: 's5' });
		assert.equal(first.next, 'confirm_wait');
		const token = (first as { state: string }).state;
		assert.deepEqual(files(stateDir, 'security-review'), [`${token}.json`], 'the handler-minted confirm_wait payload is on disk');
		const stored = await getStepStateStore().read('security-review', token) as { payload: unknown };
		assert.equal(firstJsonUnsafePath(stored.payload), undefined);

		// The daemon restarts; the resumed call is served from the file.
		installStepStateStore(new LocalStepStateStore(undefined, undefined, stateDir));
		const resumed = await handleSecurityReviewStep({ phase: 'start', state: token, proceed: false } as never);
		assert.equal(resumed.next, 'done');
		assert.deepEqual(capture.logs, [], 'no security review payload was held in memory only');
	} finally {
		_setSecurityReviewStepDepsForTests();
		capture.restore();
		installStepStateStore(new LocalStepStateStore());
		rmSync(stateDir, { recursive: true, force: true });
	}
});

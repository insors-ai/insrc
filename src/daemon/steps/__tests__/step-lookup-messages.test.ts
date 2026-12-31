/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic e1bfe4a4, Story s5: the workflow, analyze and security-review loaders
 * say plainly whether a token is finished, expired or not known to this
 * daemon, never blaming a restart; workflow and analyze refuse a run saved
 * by another insrc version.
 *
 * Run: npx tsx --test src/daemon/steps/__tests__/step-lookup-messages.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { getStepStateStore } from '../../threads/step-state.js';
import { stepLookupMissMessage } from '../step-lookup-messages.js';
import { loadState as loadWorkflow, saveState as saveWorkflow, StateTokenNotFound as WorkflowNotFound } from '../workflow-step/state-store.js';
import { decodeState as decodeWorkflow, WorkflowStateDecodeError, STATE_VERSION as WORKFLOW_VERSION } from '../workflow-step/state.js';
import { loadState as loadAnalyze, saveState as saveAnalyze, StateTokenNotFound as AnalyzeNotFound } from '../analyze-step/state-store.js';
import { decodeState as decodeAnalyze, StepStateDecodeError, STATE_VERSION as ANALYZE_VERSION } from '../analyze-step/state.js';
import type { StepStatePayload } from '../analyze-step/state.js';
import type { WorkflowStepStatePayload } from '../workflow-step/state.js';

const HOUR = 60 * 60 * 1_000;
const NOT_KNOWN = /is not known to this daemon: it was never issued here, a later turn replaced it .*, or it was removed because more than 100 newer runs were held\. Start the run again with phase='start'\./;

async function rejection(p: Promise<unknown>): Promise<Error> {
	try { await p; } catch (e) { return e as Error; }
	assert.fail('expected a rejection');
}

test('workflow, analyze and security-review miss messages', async () => {
	// The pure message for each case and kind.
	for (const kind of ['workflow', 'analyze', 'security-review'] as const) {
		const finished = stepLookupMissMessage(kind, 'tok', { error: 'step-finished', token: 'tok' });
		const expired = stepLookupMissMessage(kind, 'tok', { error: 'step-expired', token: 'tok', touchedAt: '2026-12-29T10:00:00.000Z' });
		const unknown = stepLookupMissMessage(kind, 'tok', undefined);
		assert.match(finished, kind === 'security-review' ? /was already used: a confirm_wait token is consumed on its first use/ : /belongs to a run that has finished/);
		assert.match(expired, /expired: it went unused for an hour \(last used 2026-12-29T10:00:00\.000Z\)/);
		assert.match(unknown, NOT_KNOWN);
		for (const m of [finished, expired, unknown]) {
			assert.doesNotMatch(m, /restart/i, `${kind}: ${m}`);
			assert.match(m, /Start the run again with phase='start'\./);
		}
	}

	// The workflow and analyze loaders, through the shared store.
	const store = getStepStateStore();
	await store.clearForTests('workflow');
	await store.clearForTests('analyze');

	const wf = await saveWorkflow({ version: WORKFLOW_VERSION } as unknown as WorkflowStepStatePayload);
	await store.release('workflow', wf);
	const wfFinished = await rejection(loadWorkflow(wf));
	assert.ok(wfFinished instanceof WorkflowNotFound);
	assert.match(wfFinished.message, /workflow state token '.*' belongs to a run that has finished/);
	assert.match((await rejection(loadWorkflow('never-minted-token'))).message, NOT_KNOWN);

	const an = await saveAnalyze({ version: ANALYZE_VERSION } as unknown as StepStatePayload);
	await store.release('analyze', an);
	const anFinished = await rejection(loadAnalyze(an));
	assert.ok(anFinished instanceof AnalyzeNotFound);
	assert.match(anFinished.message, /analyze state token '.*' belongs to a run that has finished/);
	assert.match((await rejection(loadAnalyze('never-minted-token'))).message, NOT_KNOWN);

	// Expired through a loader: a store whose clock has moved past the TTL.
	const { LocalStepStateStore } = await import('../../threads/step-state.js');
	let t = 1_000_000;
	const local = new LocalStepStateStore(() => t);
	const aged = await local.mint('workflow', {});
	t += HOUR + 1;
	const miss = await local.take('workflow', aged);
	assert.ok(miss !== undefined && 'error' in miss && miss.error === 'step-expired');
	assert.match(stepLookupMissMessage('workflow', aged, miss), /expired: it went unused for an hour/);

	// Security review: a confirm_wait token used twice reports already used.
	const sr = await store.mint('security-review', { repoPath: '/r' });
	const first = await store.take('security-review', sr);
	assert.ok(first !== undefined && !('error' in first));
	const second = await store.take('security-review', sr);
	assert.ok(second !== undefined && 'error' in second);
	const message = stepLookupMissMessage('security-review', sr, second);
	assert.match(message, /was already used/);
	assert.doesNotMatch(message, /restart/i);
	const { handleSecurityReviewStep } = await import('../../../workflow/security-review/handle-security-review-step.js');
	const reused = await store.mint('security-review', { repoPath: '/r' });
	await store.take('security-review', reused);
	const reply = await handleSecurityReviewStep({ phase: 'start', state: reused } as never).catch((e: unknown) => e);
	assert.match(JSON.stringify(reply instanceof Error ? reply.message : reply), /was already used: a confirm_wait token is consumed on its first use/);
});

test("version check on load and analyze 'not-found'", async () => {
	const store = getStepStateStore();
	// Analyze: a miss decodes as 'not-found' (not 'malformed').
	const unknown = await rejection(decodeAnalyze('never-minted-token'));
	assert.ok(unknown instanceof StepStateDecodeError);
	assert.equal(unknown.code, 'not-found');
	const an = await saveAnalyze({ version: ANALYZE_VERSION } as unknown as StepStatePayload);
	await store.release('analyze', an);
	assert.equal((await rejection(decodeAnalyze(an)) as StepStateDecodeError).code, 'not-found');

	// A payload saved by another version raises wrong-version, for analyze and workflow.
	const oldAnalyze = await saveAnalyze({ version: ANALYZE_VERSION + 1 } as unknown as StepStatePayload);
	const anWrong = await rejection(decodeAnalyze(oldAnalyze));
	assert.ok(anWrong instanceof StepStateDecodeError);
	assert.equal(anWrong.code, 'wrong-version');
	assert.match(anWrong.message, /saved by another insrc version/);
	const anLoad = await rejection(loadAnalyze(oldAnalyze));
	assert.ok(anLoad instanceof StepStateDecodeError && anLoad.code === 'wrong-version', 'the loader itself raises wrong-version');

	const oldWorkflow = await saveWorkflow({ version: WORKFLOW_VERSION + 1 } as unknown as WorkflowStepStatePayload);
	const wfWrong = await rejection(decodeWorkflow(oldWorkflow));
	assert.ok(wfWrong instanceof WorkflowStateDecodeError);
	assert.equal(wfWrong.code, 'wrong-version');
	const wfLoad = await rejection(loadWorkflow(oldWorkflow));
	assert.ok(wfLoad instanceof WorkflowStateDecodeError && wfLoad.code === 'wrong-version', 'the loader itself raises wrong-version');

	// The current version still loads.
	const current = await saveWorkflow({ version: WORKFLOW_VERSION, stage: 'awaiting_plan' } as unknown as WorkflowStepStatePayload);
	assert.equal((await decodeWorkflow(current)).version, WORKFLOW_VERSION);
	assert.equal((await rejection(decodeWorkflow('never-minted-token')) as WorkflowStateDecodeError).code, 'not-found');
});

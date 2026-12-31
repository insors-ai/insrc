/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic e1bfe4a4, Story s5: a workflow run continues with the same token after
 * the step-state store is rebuilt over the same directory, as it is when the
 * daemon restarts. The run's real payloads are JSON-safe, so no turn is held
 * in memory only.
 *
 * Run: npx tsx --test src/daemon/steps/__tests__/workflow-step-restart.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { getLogger } from '../../../shared/logger.js';
import { registerWorkflowRunners } from '../../../workflow/index.js';
import { LocalStepStateStore, installStepStateStore } from '../../threads/step-state.js';
import { handleWorkflowStep } from '../workflow-step/handler.js';
import '../../../workflow/__tests__/helpers/converted-repos.js';

function payload(env: { content: readonly { text: string }[] }): Record<string, unknown> {
	return JSON.parse(env.content[0]!.text) as Record<string, unknown>;
}

test('a stub workflow run continues with the same token after the step-state store is rebuilt', async () => {
	registerWorkflowRunners();
	const stateDir = mkdtempSync(join(tmpdir(), 'insrc-step-restart-'));
	const repo = mkdtempSync(join(tmpdir(), 'insrc-wf-restart-'));
	const log = getLogger('step-state');
	const warnings: unknown[] = [];
	const { warn, error } = log;
	log.warn = ((obj: unknown) => { warnings.push(obj); }) as typeof log.warn;
	log.error = ((obj: unknown) => { warnings.push(obj); }) as typeof log.error;
	try {
		installStepStateStore(new LocalStepStateStore(undefined, undefined, stateDir));
		const start = payload(await handleWorkflowStep({ phase: 'start', workflow: 'stub', focus: 'restart continuity', repo }));
		assert.equal(start['next'], 'emit_plan');
		const planned = payload(await handleWorkflowStep({
			phase: 'plan',
			state: start['state'],
			plan: { workflow: 'stub', steps: [
				{ id: 's1', runner: 'echo.a', params: { seed: 'alpha' } },
				{ id: 's2', runner: 'echo.b', params: { fromA: '$s1.echoed' } },
				{ id: 's3', runner: 'echo.c', params: { fromA: '$s1.marker', fromB: '$s2.marker' } },
			] },
		}));
		assert.equal(planned['next'], 'emit_synthesize');
		const token = planned['state'] as string;
		assert.deepEqual(readdirSync(join(stateDir, 'workflow')), [`${token}.json`], 'the live turn is on disk, one file for the run');

		// The daemon restarts: a new store over the same directory.
		installStepStateStore(new LocalStepStateStore(undefined, undefined, stateDir));
		const done = payload(await handleWorkflowStep({
			phase: 'synthesize',
			state: token,
			artifact: {
				body: { title: 'Restart demo', summary: 'The run survived a restart [[c1]] [[c2]] [[c3]].', bulletList: ['s1 [[c1]]', 's2 [[c2]]', 's3 [[c3]]'] },
				citations: [{ id: 'c1', kind: 'step-output', ref: 's1' }, { id: 'c2', kind: 'step-output', ref: 's2' }, { id: 'c3', kind: 'step-output', ref: 's3' }],
			},
		}));
		assert.equal(done['next'], 'done', JSON.stringify(done).slice(0, 400));
		assert.ok(existsSync(done['path'] as string));
		assert.deepEqual(warnings, [], 'every workflow payload was written to disk (none held in memory only)');
	} finally {
		log.warn = warn; log.error = error;
		installStepStateStore(new LocalStepStateStore());
		rmSync(stateDir, { recursive: true, force: true });
		rmSync(repo, { recursive: true, force: true });
	}
});

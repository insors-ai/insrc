/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * ISSUE-3e5a3ba316fc9a7a: the step host applies the repository gate to a fresh
 * insrc_security_review_step call, and passes a resumed one (state + proceed) through.
 * Run: npx tsx --test --test-force-exit src/daemon/steps/__tests__/security-review-repo-gate.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { IpcStreamMessage } from '../../../shared/types.js';
import { createStepCallHandler } from '../host.js';
import type { StepEnvelope } from '../host.js';

const DONE: StepEnvelope = { content: [{ type: 'text', text: '{"next":"done"}' }], isError: false };

async function call(registered: ReadonlySet<string>, args: unknown): Promise<{ frames: IpcStreamMessage[]; ran: unknown[] }> {
	const ran: unknown[] = [];
	const host = createStepCallHandler(
		{ insrc_security_review_step: async (a) => { ran.push(a); return DONE; } },
		{ registeredRepos: async () => registered },
	);
	const frames: IpcStreamMessage[] = [];
	await host({ tool: 'insrc_security_review_step', args, context: { cwd: '/caller' } }, m => { frames.push(m); }, new AbortController().signal);
	return { frames, ran };
}

const doneText = (frames: IpcStreamMessage[]): string => {
	const done = frames.find(f => f.stream === 'done');
	assert.ok(done, `a done frame: ${JSON.stringify(frames)}`);
	return JSON.stringify(done.data);
};

test('security-review-repo-gate.test.ts: a fresh security review naming an unregistered or relative repoPath is refused before the step runs', async () => {
	const dir = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-secgate-')));
	try {
		const targets = { entries: [{ path: 'a.ts' }] };
		const unregistered = await call(new Set(), { phase: 'start', repoPath: dir, targets });
		assert.deepEqual(unregistered.ran, [], 'the step did not run');
		assert.match(doneText(unregistered.frames), /repo-not-registered/);

		const relative = await call(new Set([dir]), { phase: 'start', repoPath: 'some/dir', targets });
		assert.deepEqual(relative.ran, []);
		assert.match(doneText(relative.frames), /repo-not-absolute/);

		const missing = await call(new Set([dir]), { phase: 'start', targets });
		assert.deepEqual(missing.ran, []);
		assert.match(doneText(missing.frames), /repo-missing/);

		const admitted = await call(new Set([dir]), { phase: 'start', repoPath: dir, targets });
		assert.equal(admitted.ran.length, 1, 'a registered repoPath reaches the step');
		assert.equal((admitted.ran[0] as { repoPath: string }).repoPath, dir);
	} finally { rmSync(dir, { recursive: true, force: true }); }
});

test('security-review-repo-gate.test.ts: a resumed security review (state + proceed, no repoPath) passes through to the step unchanged', async () => {
	const args = { phase: 'start', state: 'opaque-security-review-token', proceed: false };
	const resumed = await call(new Set(), args);
	assert.deepEqual(resumed.ran, [args]);
	assert.match(doneText(resumed.frames), /"next\\?":\\?"done/);
});

test('security-review-repo-gate.test.ts: the step-phase inventory and the audit both list security-review-step.start as a modifying call on repoPath', async () => {
	const { stepPhases } = await import('../../__tests__/helpers/call-inventory.js');
	const { STEP_PHASE_AUDIT } = await import('../../repo-call-audit.js');
	const { FILE_MODIFYING_METHODS } = await import('../../repo-call-gate.js');
	const phases = await stepPhases();
	assert.ok(phases.includes('security-review-step.start'), 'the inventory reads the literal phase');
	assert.deepEqual(Object.keys(STEP_PHASE_AUDIT).sort(), phases, 'the audit lists exactly the step phases');
	assert.deepEqual(FILE_MODIFYING_METHODS['security-review-step.start'], { repoParam: 'repoPath', pathParams: [] });
});

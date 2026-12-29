/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The schema guard at the daemon entry points: each refuses an unconverted repository, naming the conversion; repo.convert is exempt.
 *
 * Run: npx tsx --test src/daemon/__tests__/repo-schema-entry-points.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { IpcStreamMessage } from '../../shared/types.js';
import { handleAnalyzeStep } from '../steps/analyze-step/handler.js';
import { handleBuildStep } from '../steps/build-step/handler.js';
import { handleTriageStep } from '../steps/triage-step/handler.js';
import { handleWorkflowStep } from '../steps/workflow-step/handler.js';
import { codeReviewRunStart } from '../code-review-rpc.js';
import { listTemplatesRpc } from '../artifacts-rpc.js';
import { repoSchemaRefusalOfInput } from '../repo-schema-guard.js';
import { handleRepoConvert } from '../repo-convert.js';
import { classifyConversion } from '../repo-add-conversion.js';
import { repoAddOver } from './helpers/repo-add.js';
import { legacyRepo } from '../../workflow/convert/__tests__/legacy-repo.js';
import { handleTrackerAttach } from '../tracker-attach.js';
import { handleTrackerSyncComments } from '../tracker-sync-comments.js';
import { prepareWorkflowRun } from '../workflow-rpc.js';
import { workflowReviewStart } from '../workflow-review-rpc.js';

const NAMING = /schema version 1 but version 2 is needed.*insrc: Convert workflow records/s;
const text = (env: { content: readonly { text: string }[] }): string => env.content[0]?.text ?? '';

async function frames(run: (send: (m: IpcStreamMessage) => void) => Promise<void>): Promise<string> {
	const out: IpcStreamMessage[] = [];
	await run(m => out.push(m));
	return JSON.stringify(out);
}

test('repo-schema-entry-points.test.ts: a repository with no heads is admitted; a head with no marker is refused', async () => {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-schema-entry-'));
	try {
		execFileSync('git', ['init', '-q'], { cwd: repo });
		// no .insrc at all, then an .insrc/artifacts holding no head: both admitted, and admitting writes nothing
		assert.equal(repoSchemaRefusalOfInput({ repo }), undefined, 'no .insrc');
		mkdirSync(join(repo, '.insrc', 'artifacts'), { recursive: true });
		assert.equal(repoSchemaRefusalOfInput({ repo }), undefined, 'an .insrc/artifacts with no head');

		// a head with no marker: refused, naming where to convert from (no raw daemon call)
		writeFileSync(join(repo, '.insrc', 'artifacts', 'DEF-0123456789abcdef.json'), '{}');
		const refusal = repoSchemaRefusalOfInput({ repo }) ?? '';
		assert.match(refusal, NAMING);
		assert.doesNotMatch(refusal, /repo\.convert/, "the refusal suggests no raw daemon call");

		// repo.convert stays exempt: its preview runs on the unconverted repository
		const preview = await handleRepoConvert({ repo }, undefined);
		assert.ok(!('error' in preview) || !/schema version/.test(preview.error), JSON.stringify(preview));
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('repo-schema-entry-points.test.ts: after apply the gate admits the repository and repo.add reports current, not-needed', async () => {
	const r = legacyRepo();
	try {
		assert.match(repoSchemaRefusalOfInput({ repo: r.repo }) ?? '', NAMING, 'refused before the conversion');
		assert.equal((await classifyConversion(r.repo)).conversion, 'offered');
		const applied = await handleRepoConvert({ repo: r.repo, mode: 'apply' }, undefined, { deliveryReadsLifecycle: () => true });
		assert.ok(!('error' in applied), JSON.stringify(applied));
		assert.equal(repoSchemaRefusalOfInput({ repo: r.repo }), undefined, 'admitted after the conversion');
		const added = await repoAddOver(r.repo);
		assert.equal(added.ok, true);
		assert.deepEqual(added.conversion, { schema: 'current', conversion: 'not-needed' }, 'repo.add reports the converted repository as current');
	} finally { r.done(); }
});

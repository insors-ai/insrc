/**
 * Story e1bfe4a4 s7: a Task is judged on its own work. A check the judge leaves to the Story's later BUILD approval does not fail
 * the Task when its wording names that approval; any other deferral is refused, the daemon computes `passed` itself, and the
 * BUILD record stays pending for a person to approve.
 *
 * Run: npx tsx --test src/daemon/steps/build-step/__tests__/validate-deferred-checks.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { handleBuildStep } from '../handler.js';
import { _setBuildValidateCheckRunnerForTests, _setBuildValidateProviderForTests } from '../phases/validate.js';
import type { ValidationCheckResults } from '../validation-checks.js';
import { approvedMeta, markApprovedSync } from '../../../../workflow/__tests__/lifecycle-fixtures.js';
import { approvalStateOf } from '../../../../workflow/artifact-core/approval-view.js';
import { ARTIFACTS_DIR, lldArtifactId, planArtifactId } from '../../../../workflow/storage.js';
import { lifecycleFor } from '../../../lifecycle-registry.js';
import '../../../../workflow/__tests__/helpers/converted-repos.js';

const HASH = 'b4c5d6e7f8a9b0c1';
const AT = '2026-12-30T00:00:00.000Z';
const TASK = `TASK-${HASH}-s1-t1`;
const BUILD = `BUILD-${HASH}-s1`;

const ok = (command: string) => ({ ok: true, command, exitCode: 0, timedOut: false, durationMs: 1, outputTail: '' });
const bad = (command: string) => ({ ok: false, command, exitCode: 1, timedOut: false, durationMs: 1, outputTail: 'boom' });
const PASSING: ValidationCheckResults = { typecheck: ok('npx tsc --noEmit'), tests: ok('npx tsx --test x.test.ts') };

const APPROVAL_CHECK = 'BUILD-s1 is presented and approved by the user';
const TECH_CHECK = 'the filter narrows the result set';

interface Check { check: string; satisfied: boolean; evidence: string; deferredTo?: string }
const judge = (over: { passed: boolean; checks: Check[]; scopeRespected?: boolean; reason?: string }) =>
	({ taskId: 't1', scopeRespected: true, reason: 'judged', ...over });

function repoWithPlan(): string {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-validate-deferred-'));
	const dir = join(repo, ARTIFACTS_DIR);
	mkdirSync(dir, { recursive: true });
	const meta = { epicHash: HASH, epicSlug: 'tag-filtering', createdAt: AT, epicCreatedAt: AT };
	writeFileSync(join(dir, `DEF-${HASH}.json`), JSON.stringify({ meta: { workflow: 'define', ...meta, ...approvedMeta({ at: AT }) }, body: { problem: 'p', stories: [{ id: 's1', title: 'Story one' }] }, citations: [] }));
	writeFileSync(join(dir, `${lldArtifactId(HASH, 's1')}.json`), JSON.stringify({ meta: { workflow: 'design.story', runId: 'l', schemaVersion: 1, ...meta, storyId: 's1', hldBaseRunId: 'h', hldEffectiveHash: 'x', hldAmendmentsApplied: [], ...approvedMeta({ at: AT }) }, body: { openQuestions: [] }, citations: [] }));
	const plan = join(dir, `${planArtifactId(HASH, 's1')}.json`);
	writeFileSync(plan, JSON.stringify({
		meta: { workflow: 'plan', runId: 'p', schemaVersion: 1, ...meta, storyId: 's1', lldRunId: 'l', lldEffectiveHash: 'x' },
		body: { tasks: [{ id: 't1', title: 'Wire the filter', summary: 'Add the filter.', size: 'M', order: 1, dependsOn: [], acceptanceChecks: [TECH_CHECK, APPROVAL_CHECK], derivedFrom: ['c1'], tests: [{ level: 'unit', name: 'unit: narrows' }] }] },
		citations: [{ id: 'c1', kind: 'prior-artifact', ref: 'LLD' }],
	}));
	markApprovedSync(plan);
	writeFileSync(join(dir, `${TASK}.json`), JSON.stringify({
		meta: { workflow: 'plan', runId: 't', schemaVersion: 1, ...meta, storyId: 's1', repoPath: repo, revision: 1 },
		body: { title: 'Wire the filter', summary: 'Add the filter.', size: 'M', order: 1, acceptanceChecks: [TECH_CHECK, APPROVAL_CHECK], tests: [{ level: 'unit', name: 'unit: narrows' }], planTaskId: 't1' }, citations: [],
	}));
	return repo;
}

async function validate(repo: string, verdict: unknown, checks: ValidationCheckResults = PASSING): Promise<Record<string, unknown>> {
	_setBuildValidateProviderForTests({ async runReadOnlySession<T>() { return verdict as T; } });
	_setBuildValidateCheckRunnerForTests(async () => checks);
	try {
		const env = await handleBuildStep({ phase: 'validate', target: 's1/t1', repo });
		return JSON.parse(env.content[0]!.text) as Record<string, unknown>;
	} finally {
		_setBuildValidateProviderForTests(undefined);
		_setBuildValidateCheckRunnerForTests(async () => PASSING);
	}
}

async function lastRound(repo: string): Promise<{ result?: string | undefined; data?: unknown }> {
	const { store } = lifecycleFor(repo);
	const entry = (await store.readWithHistory(TASK)).changeLog.at(-1);
	return { result: entry?.outcome?.result, data: entry?.outcome?.data };
}

const deferredApproval: Check = { check: APPROVAL_CHECK, satisfied: false, evidence: 'the BUILD is still awaiting the user', deferredTo: 'story-approval' };
const techMet: Check = { check: TECH_CHECK, satisfied: true, evidence: 'filter.test.ts passes' };

test('an approval-worded deferral passes the Task and is listed in deferredChecks and the task round', async () => {
	const repo = repoWithPlan();
	try {
		// the judge itself said passed:false only because of the pending approval
		const out = await validate(repo, judge({ passed: false, checks: [techMet, deferredApproval] }));
		assert.equal(out['next'], 'done');
		assert.equal(out['passed'], true);
		const verdict = out['verdict'] as Record<string, unknown>;
		assert.deepEqual(verdict['deferredChecks'], [{ check: APPROVAL_CHECK, evidence: 'the BUILD is still awaiting the user' }]);
		const round = await lastRound(repo);
		assert.equal(round.result, 'pass');
		assert.deepEqual((round.data as { round: { deferredChecks: unknown } }).round.deferredChecks, [{ check: APPROVAL_CHECK, evidence: 'the BUILD is still awaiting the user' }]);
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('a deferral of a technical check is refused and fails the Task', async () => {
	const repo = repoWithPlan();
	try {
		const out = await validate(repo, judge({ passed: true, checks: [{ ...techMet, satisfied: false, deferredTo: 'story-approval' }] }));
		assert.equal(out['passed'], false);
		const verdict = out['verdict'] as Record<string, unknown>;
		assert.equal(verdict['deferredChecks'], undefined);
		assert.match(String(verdict['reason']), /deferral to the Story's approval was refused/);
		assert.match(String(verdict['reason']), new RegExp(TECH_CHECK));
		assert.equal((await lastRound(repo)).result, 'fail');
		// a check that names a person but no presentation or approval is technical too
		const human = 'a human can read the diagnostic';
		const named = await validate(repo, judge({ passed: true, checks: [{ check: human, satisfied: false, evidence: 'unclear', deferredTo: 'story-approval' }] }));
		assert.equal(named['passed'], false);
		assert.match(String((named['verdict'] as Record<string, unknown>)['reason']), new RegExp(human));
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('failing tests or typecheck fail the Task whatever the deferrals', async () => {
	const repo = repoWithPlan();
	try {
		for (const checks of [{ ...PASSING, tests: bad('npx tsx --test x.test.ts') }, { ...PASSING, typecheck: bad('npx tsc --noEmit') }]) {
			const out = await validate(repo, judge({ passed: true, checks: [techMet, deferredApproval] }), checks);
			assert.equal(out['passed'], false);
			assert.match(String((out['verdict'] as Record<string, unknown>)['reason']), /the daemon's checks failed/);
		}
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('judge passed:true with an unsatisfied check or scope not respected fails', async () => {
	const repo = repoWithPlan();
	try {
		const unmet = await validate(repo, judge({ passed: true, checks: [{ ...techMet, satisfied: false }] }));
		assert.equal(unmet['passed'], false);
		assert.match(String((unmet['verdict'] as Record<string, unknown>)['reason']), /passed it with unsatisfied checks/);
		const scope = await validate(repo, judge({ passed: true, checks: [techMet], scopeRespected: false }));
		assert.equal(scope['passed'], false);
		assert.match(String((scope['verdict'] as Record<string, unknown>)['reason']), /scope not respected/);
		// a judge that fails a Task without itemising why still fails it: only accepted deferrals override its passed:false
		const bare = await validate(repo, judge({ passed: false, checks: [], reason: 'the change misses the point' }));
		assert.equal(bare['passed'], false);
		assert.equal((bare['verdict'] as Record<string, unknown>)['reason'], 'the change misses the point');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('an unknown deferredTo is unparseable-verdict', async () => {
	const repo = repoWithPlan();
	try {
		const out = await validate(repo, judge({ passed: true, checks: [{ ...deferredApproval, deferredTo: 'later' }] }));
		assert.equal(out['next'], 'error');
		assert.equal((out['error'] as { code: string }).code, 'unparseable-verdict');
		assert.equal(existsSync(join(repo, ARTIFACTS_DIR, `${BUILD}.json`)), false, 'no BUILD record is written');
		assert.equal((await lastRound(repo)).result, undefined, 'no round is recorded');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('a passing verdict leaves the BUILD record pending (not approved)', async () => {
	const repo = repoWithPlan();
	try {
		const out = await validate(repo, judge({ passed: false, checks: [techMet, deferredApproval] }));
		assert.equal(out['passed'], true);
		const path = join(repo, ARTIFACTS_DIR, `${BUILD}.json`);
		assert.ok(existsSync(path));
		const rec = JSON.parse(readFileSync(path, 'utf8')) as { meta: unknown };
		assert.equal(approvalStateOf(rec.meta), 'pending');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('a deferral of a check that is not one of the Task\'s acceptance checks is refused, so an invented approval check cannot pass a Task the judge failed', async () => {
	const repo = repoWithPlan();
	try {
		const invented: Check = { check: 'the BUILD record is approved by the user', satisfied: false, evidence: 'pending', deferredTo: 'story-approval' };
		const out = await validate(repo, judge({ passed: false, checks: [techMet, invented], reason: 'the change misses the point' }));
		assert.equal(out['passed'], false);
		const verdict = out['verdict'] as Record<string, unknown>;
		assert.equal(verdict['deferredChecks'], undefined);
		assert.match(String(verdict['reason']), /not one of the Task's acceptance checks/);
		// the Task's own check, quoted with different case and a trailing full stop, is still accepted
		const quoted = await validate(repo, judge({ passed: false, checks: [techMet, { ...deferredApproval, check: `${APPROVAL_CHECK.toUpperCase()}.` }] }));
		assert.equal(quoted['passed'], true);
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

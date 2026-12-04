/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Unit tests for the shared cross-stage open-question module
 * (`src/workflow/questions.ts`):
 *   - questionId derivation (leading [id / verdict] tag vs sha fallback);
 *   - openQuestions / unresolvedOpen status computation;
 *   - recordResolution persists resolved / ignored / deferred to the right
 *     artifact meta and re-renders md with a "## Resolved questions" section;
 *   - a deferred question shows in listDeferred and is NOT in unresolvedOpen;
 *   - a resolved / ignored question does not re-surface in unresolvedOpen;
 *   - ISSUE-fed7c7ab804fa445: the writers that rewrite a page later (appending a
 *     Story to a Define, linking documents to tracker issues) keep that section.
 *
 * Run: npx tsx --test src/workflow/__tests__/questions.test.ts
 */

import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import {
	artifactOpenQuestions,
	listDeferred,
	openQuestions,
	questionId,
	recordResolution,
	unresolvedOpen,
} from '../questions.js';
import { ARTIFACTS_DIR, defineArtifactId, hldArtifactId, lldArtifactId } from '../storage.js';
import { appendStoryToDefine } from '../gates.js';
import { linkDocsToIssues } from '../tracker/link.js';
import type { QuestionResolution } from '../types.js';
import { installExecStandIn } from './helpers/exec-stand-in.js';
import { getLogger } from '../../shared/logger.js';
import { approvedMeta } from './lifecycle-fixtures.js';
import { seedBoundUnits } from './helpers/task-heads.js';
import { approvalStateOf } from '../artifact-core/approval-view.js';

const HASH = 'a3f4b8c9d1e2f3a4';
const CREATED_AT = '2026-07-19T00:00:00.000Z';

function artifactsDir(repo: string): string {
	const d = join(repo, ARTIFACTS_DIR);
	mkdirSync(d, { recursive: true });
	return d;
}

function seedDef(repo: string, openQs: readonly string[]): void {
	writeFileSync(join(artifactsDir(repo), `${defineArtifactId(HASH)}.json`), JSON.stringify({
		meta: { workflow: 'define', runId: 'def-1', schemaVersion: 1, epicHash: HASH, epicSlug: 'tag-filtering', createdAt: CREATED_AT, epicCreatedAt: CREATED_AT, ...approvedMeta({ at: CREATED_AT }) },
		body: { flavor: 'enhancement', problem: 'p', nonGoals: [], assumptions: [], constraints: [], stories: [{ id: 's1', title: 'One', userValue: 'v', acceptanceCriteria: [] }], openQuestions: openQs },
		citations: [],
	}, null, 2));
}

function seedHld(repo: string, openQs: readonly string[]): void {
	writeFileSync(join(artifactsDir(repo), `${hldArtifactId(HASH)}.json`), JSON.stringify({
		meta: { workflow: 'design.epic', runId: 'hld-run-1', schemaVersion: 1, epicHash: HASH, epicSlug: 'tag-filtering', createdAt: CREATED_AT, epicCreatedAt: CREATED_AT },
		body: {
			frameworkSummary: 'fw', architectureShape: 'x', sharedContracts: [], storyBoundaries: [], nonFunctional: {},
			rolloutOverview: { phases: [], orderingRationale: 'x', riskyBits: [] },
			alternativesConsidered: [{ id: 'a1', name: 'x', oneLineSummary: 'x', approach: 'x', pros: [], cons: [], costEstimate: 'S' }],
			chosenAlternative: 'a1', openQuestions: openQs,
		},
		citations: [{ id: 'c1', kind: 'analyze-bundle', ref: 'x' }],
	}, null, 2));
}

function seedLld(repo: string, storyId: string, openQs: readonly string[]): void {
	writeFileSync(join(artifactsDir(repo), `${lldArtifactId(HASH, storyId)}.json`), JSON.stringify({
		meta: { workflow: 'design.story', runId: `lld-${storyId}`, schemaVersion: 1, epicHash: HASH, epicSlug: 'tag-filtering', createdAt: CREATED_AT, epicCreatedAt: CREATED_AT, storyId, hldBaseRunId: 'hld-run-1', hldEffectiveHash: 'basis', hldAmendmentsApplied: [] },
		body: {
			hldContextSlice: { frameworkSummary: 'fw', rolloutPhase: 'p1', ownedContracts: [], consumedContracts: [], boundary: { storyId, owns: [], depends: [], internal: 'x' }, nonFunctional: {} },
			contractDetails: { surfaceLevel: 'internal', api: [] },
			dataModelChanges: [], interactionWithShared: [],
			errorPaths: { errorCases: [], edgeCases: [], invariantsToPreserve: [] },
			testStrategy: { testLevels: [], acceptanceMapping: [], testFramework: 'node:test' },
			alternativesConsidered: [{ id: 'a1', name: 'x', oneLineSummary: 'x', approach: 'x', pros: [], cons: [], costEstimate: 'S' }],
			chosenAlternative: 'a1', openQuestions: openQs,
		},
		citations: [{ id: 'c1', kind: 'prior-artifact', ref: 'HLD' }],
	}, null, 2));
}

function mkRepo(): string {
	return mkdtempSync(join(tmpdir(), 'insrc-questions-'));
}

// ---------------------------------------------------------------------------
// questionId derivation
// ---------------------------------------------------------------------------

test('questionId: parses a leading [id / verdict] tag; falls back to a stable sha', async () => {
	assert.equal(questionId('[sc2 / missed] should we cache?'), 'sc2');
	const shaId = questionId('a plain question');
	assert.match(shaId, /^q[0-9a-f]{8}$/);
	assert.equal(questionId('a plain question'), shaId);
});

// ---------------------------------------------------------------------------
// status computation
// ---------------------------------------------------------------------------

test('openQuestions / unresolvedOpen reflect recorded resolutions', async () => {
	const texts = ['[q1 / a] First?', '[q2 / b] Second?', '[q3 / c] Third?'];
	const resolutions: Record<string, QuestionResolution> = {
		q1: { question: texts[0]!, status: 'resolved', choice: 'yes', resolvedAt: CREATED_AT },
		q2: { question: texts[1]!, status: 'deferred', resolvedAt: CREATED_AT },
	};
	const views = openQuestions(texts, resolutions);
	assert.deepEqual(views.map(v => v.status), ['resolved', 'deferred', 'open']);
	const open = unresolvedOpen(texts, resolutions);
	assert.deepEqual(open.map(v => v.id), ['q3']);   // resolved + deferred do NOT re-surface
});

// ---------------------------------------------------------------------------
// recordResolution — persistence per kind
// ---------------------------------------------------------------------------

test('recordResolution persists a resolved choice to HLD meta + renders section', async () => {
	const repo = mkRepo();
	try {
		seedHld(repo, ['[sc1 / missed] Case-insensitive tags?']);
		const res = await recordResolution(repo, 'hld', HASH, undefined, 'sc1', 'resolved', 'Case-insensitive', 'matches expectation');
		assert.equal(res.resolution.status, 'resolved');
		assert.equal(res.remainingOpen.length, 0);
		const hld = JSON.parse(readFileSync(join(artifactsDir(repo), `${hldArtifactId(HASH)}.json`), 'utf8')) as { meta: { questionResolutions?: Record<string, QuestionResolution> } };
		assert.equal(hld.meta.questionResolutions!['sc1']!.status, 'resolved');
		assert.equal(hld.meta.questionResolutions!['sc1']!.choice, 'Case-insensitive');
		const md = readFileSync(res.mdPath, 'utf8');
		assert.match(md, /## Resolved questions/);
		assert.match(md, /Case-insensitive/);
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('recordResolution ignore + defer persist the right status to DEF meta', async () => {
	const repo = mkRepo();
	try {
		seedDef(repo, ['[q1 / a] Add a metric?', '[q2 / b] Rename the field?']);
		await recordResolution(repo, 'define', HASH, undefined, 'q1', 'ignored', undefined, 'not needed');
		const after = await recordResolution(repo, 'define', HASH, undefined, 'q2', 'deferred');
		assert.equal(after.remainingOpen.length, 0);
		const def = JSON.parse(readFileSync(join(artifactsDir(repo), `${defineArtifactId(HASH)}.json`), 'utf8')) as { meta: { questionResolutions?: Record<string, QuestionResolution> } };
		assert.equal(def.meta.questionResolutions!['q1']!.status, 'ignored');
		assert.equal(def.meta.questionResolutions!['q2']!.status, 'deferred');
		// neither re-surfaces as open
		const { texts, resolutions } = artifactOpenQuestions(repo, 'define', HASH);
		assert.equal(unresolvedOpen(texts, resolutions).length, 0);
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('questions.test.ts: the question tests run on lifecycle fixtures', async () => {
	const repo = mkRepo();
	try {
		// an approved Define: a resolution is a meta-only write, so the approval and the revision are as they were
		seedDef(repo, ['[q1 / a] Add a metric?']);
		const path = join(artifactsDir(repo), `${defineArtifactId(HASH)}.json`);
		const before = JSON.parse(readFileSync(path, 'utf8')) as { meta: Record<string, unknown> };
		assert.equal(approvalStateOf(before.meta), 'approved');
		await recordResolution(repo, 'define', HASH, undefined, 'q1', 'ignored', undefined, 'not needed');
		const after = JSON.parse(readFileSync(path, 'utf8')) as { meta: Record<string, unknown> };
		assert.equal(approvalStateOf(after.meta), 'approved', 'recording a resolution leaves the approval alone');
		assert.deepEqual(after.meta['lifecycle'], before.meta['lifecycle'], 'and the lifecycle as it was');
		assert.equal(after.meta['revision'], before.meta['revision']);
		assert.equal((after.meta['questionResolutions'] as Record<string, QuestionResolution>)['q1']?.status, 'ignored');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('recordResolution throws on an unknown questionId', async () => {
	const repo = mkRepo();
	try {
		seedLld(repo, 's1', ['[q1 / a] Only?']);
		await assert.rejects(() => recordResolution(repo, 'lld', HASH, 's1', 'nope', 'resolved', 'x'), /no open question with id/);
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------
// listDeferred — across DEF + HLD + all LLDs
// ---------------------------------------------------------------------------

test('listDeferred enumerates deferred questions across DEF + HLD + LLDs', async () => {
	const repo = mkRepo();
	try {
		seedDef(repo, ['[d1 / a] Def q?']);
		seedHld(repo, ['[h1 / a] Hld q?']);
		seedLld(repo, 's1', ['[l1 / a] Lld s1 q?']);
		seedLld(repo, 's2', ['[l2 / a] Lld s2 q?']);
		await recordResolution(repo, 'define', HASH, undefined, 'd1', 'deferred');
		await recordResolution(repo, 'hld', HASH, undefined, 'h1', 'resolved', 'yes');    // NOT deferred
		await recordResolution(repo, 'lld', HASH, 's1', 'l1', 'deferred');
		await recordResolution(repo, 'lld', HASH, 's2', 'l2', 'ignored');                 // NOT deferred

		const deferred = listDeferred(repo, HASH);
		const keys = deferred.map(d => `${d.kind}:${d.storyId ?? '-'}:${d.questionId}`).sort();
		assert.deepEqual(keys, ['define:-:d1', 'lld:s1:l1']);
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------
// ISSUE-fed7c7ab804fa445 — a page written again keeps the resolved answers
// ---------------------------------------------------------------------------

/** Assert that a rewritten page still shows the answer, under one heading. */
function assertKeepsAnswer(md: string, answer: string): void {
	assert.equal(md.split('\n## Resolved questions\n').length - 1, 1, md.slice(-600));
	assert.ok(md.includes(`**resolved**: ${answer}`), md.slice(-600));
}

test('appending a Story to a Define keeps the resolved answers on its page', async () => {
	const repo = mkRepo();
	try {
		seedDef(repo, ['[q1 / a] Which platforms?']);
		const res = await recordResolution(repo, 'define', HASH, undefined, 'q1', 'resolved', 'Prove each one first', undefined, { commit: false });
		appendStoryToDefine(repo, HASH, { id: 's2', title: 'Two', userValue: 'v', acceptanceCriteria: [] });
		const md = readFileSync(res.mdPath, 'utf8');
		assert.ok(md.includes('Two'), 'the page was rewritten with the new Story');
		assertKeepsAnswer(md, 'Prove each one first');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('linking documents to tracker issues keeps the resolved answers on the Define, HLD and LLD pages', async () => {
	const repo = mkRepo();
	try {
		seedDef(repo, ['[q1 / a] Define question?']);
		seedHld(repo, ['[q2 / b] Design question?']);
		seedLld(repo, 's1', ['[q3 / c] Story question?']);
		const pages = [
			{ answer: 'define answer', res: await recordResolution(repo, 'define', HASH, undefined, 'q1', 'resolved', 'define answer', undefined, { commit: false }) },
			{ answer: 'design answer', res: await recordResolution(repo, 'hld', HASH, undefined, 'q2', 'resolved', 'design answer', undefined, { commit: false }) },
			{ answer: 'story answer', res: await recordResolution(repo, 'lld', HASH, 's1', 'q3', 'resolved', 'story answer', undefined, { commit: false }) },
		];
		// overwrite every page, so only a rewrite can bring the section back
		for (const p of pages) writeFileSync(p.res.mdPath, 'stale\n');
		linkDocsToIssues(repo, HASH, 'tag-filtering', { epicRef: 'acme/demo#5', storyRefs: { s1: 'acme/demo#6' } });
		for (const p of pages) assertKeepsAnswer(readFileSync(p.res.mdPath, 'utf8'), p.answer);
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------
// The tracker comment goes through the GitHub adapter (s1/t9)
// ---------------------------------------------------------------------------

afterEach(() => { installExecStandIn(); delete process.env['INSRC_REPO_CONFIG']; });

/** A repo whose Epic head is bound to an issue and whose repo-config.json targets acme/demo for it. */
function seedTrackedHld(repo: string): void {
	seedHld(repo, ['[sc1 / missed] Case-insensitive tags?']);
	seedBoundUnits(repo, HASH, 'acme/demo#5', {}, CREATED_AT);
	const cfg = join(repo, 'repo-config.json');
	writeFileSync(cfg, JSON.stringify({ repos: { [repo]: { owner: 'acme', repo: 'demo' } } }));
	process.env['INSRC_REPO_CONFIG'] = cfg;
}

test('the comment goes through the adapter with the same argv and a failure is logged in the existing catch', async () => {
	const repo = mkRepo();
	try {
		seedTrackedHld(repo);
		const calls: string[][] = [];
		installExecStandIn((_cmd, args) => { calls.push([...args]); return ''; });
		const res = await recordResolution(repo, 'hld', HASH, undefined, 'sc1', 'resolved', 'Case-insensitive', 'matches expectation');
		const comments = calls.filter(c => c[0] === 'issue' && c[1] === 'comment');
		assert.equal(comments.length, 1);
		assert.deepEqual(comments[0]!.slice(0, 4), ['issue', 'comment', '5', '-b']);
		assert.match(comments[0]![4]!, /HLD open question `sc1`.*resolved: Case-insensitive/);
		assert.deepEqual(comments[0]!.slice(5), ['-R', 'acme/demo']);

		// A failing comment is swallowed by the existing catch: the resolution is still recorded.
		// getLogger caches one child per module, so wrapping warn here sees the module's own log calls.
		const log = getLogger('workflow:questions');
		const realWarn = log.warn;
		const warned: Array<{ err?: string; msg: string }> = [];
		(log as { warn: unknown }).warn = (obj: { err?: string }, msg: string) => { warned.push({ ...(obj.err !== undefined ? { err: obj.err } : {}), msg }); };
		const failing: string[][] = [];
		installExecStandIn((_cmd, args) => { failing.push([...args]); if (args[0] === 'issue' && args[1] === 'comment') throw Object.assign(new Error('Command failed'), { stderr: 'HTTP 502' }); return ''; });
		let again: ReturnType<typeof recordResolution>;
		try {
			again = await recordResolution(repo, 'hld', HASH, undefined, 'sc1', 'resolved', 'Case-sensitive', 'changed my mind');
		} finally { (log as { warn: unknown }).warn = realWarn; }
		const trackerWarn = warned.filter(w => w.msg === 'resolution: tracker comment failed (best-effort)');
		assert.equal(trackerWarn.length, 1, 'the existing catch logs the failed comment');
		assert.match(trackerWarn[0]!.err ?? '', /HTTP 502/);
		assert.equal(failing.filter(c => c[0] === 'issue' && c[1] === 'comment').length, 1, 'one attempt, no retry');
		assert.equal(again.resolution.choice, 'Case-sensitive');
		assert.equal(res.resolution.status, 'resolved');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

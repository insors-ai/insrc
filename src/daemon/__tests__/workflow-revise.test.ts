/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Story e1bfe4a4e63b6e95/s2, t4: the workflow.revise handler over a real, file-based LifecycleService.
 * Run: npx tsx --test src/daemon/__tests__/workflow-revise.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { handleWorkflowRevise, handleWorkflowRevisionPresentable } from '../workflow-revise.js';
import { artifactJsonPath, issueArtifactPaths } from '../../workflow/storage.js';
import { createRepoLifecycle } from '../../workflow/artifact-core/repo-lifecycle.js';
import { decodeArtifactHead, emptyLifecycle } from '../../workflow/artifact-core/decode.js';
import { headHashOf } from '../../workflow/artifact-core/journal.js';
import { approvalStateOf } from '../../workflow/artifact-core/approval-view.js';
import { FileSidecarStore, createFileSidecarStore } from '../../workflow/artifact-core/sidecar-store.js';
import { History } from '../../workflow/artifact-core/history.js';
import type { Actor } from '../../workflow/artifact-core/types.js';
import type { LifecycleService } from '../../workflow/artifact-core/lifecycle-service.js';
import type { ArtifactStore } from '../../workflow/artifact-core/store.js';

const alice: Actor = { id: 'github:alice', kind: 'person', properties: {} };
const ISSUE = 'ISSUE-1111111111111111';
const ENDED = 'ISSUE-2222222222222222';
const BUILD = 'BUILD-3333333333333333-s1';
const STORY = 'STORY-3333333333333333-s1';
const BODY = { title: 'A crash', reproduction: 'run it', rootCause: 'a null', fixIntent: 'guard the null' };

async function withRepo(fn: (repo: string, service: LifecycleService, store: ArtifactStore) => Promise<void>): Promise<void> {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-workflow-revise-'));
	const { store, service } = createRepoLifecycle(repo);
	try {
		// the Define anchors the Epic whose BUILD and STORY heads are written after it
		for (const [id, body] of [[ISSUE, BODY], [ENDED, BODY], ['DEF-3333333333333333', { flavor: 'enhancement', problem: 'p', nonGoals: [], assumptions: [], constraints: [], stories: [], openQuestions: [] }], [BUILD, { summary: 's' }], [STORY, {}]] as const) {
			await store.write({ id, description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body, citations: [] } }, alice);
		}
		await service.apply(ISSUE, 'approve', alice);
		await service.apply(ENDED, 'withdraw', alice, { reason: 'not needed' });
		await fn(repo, service, store);
	} finally { rmSync(repo, { recursive: true, force: true }); }
}

const bytes = (repo: string, id: string): string => readFileSync(artifactJsonPath(repo, id), 'utf8');
const digest = (repo: string, id: string): string => headHashOf(bytes(repo, id));
const logOf = (repo: string, id: string): string => {
	const path = join(repo, new FileSidecarStore(repo).filesOf(id).log);
	return existsSync(path) ? readFileSync(path, 'utf8') : '';
};
const revised = { ...BODY, fixIntent: 'guard the null and log it' };

test('workflow-revise: approved record revised returns draft with revision+1, change log update entry with reason, page re-rendered, no approval recorded', async () => {
	await withRepo(async (repo, service) => {
		const before = decodeArtifactHead(ISSUE, bytes(repo, ISSUE)).artifact.lifecycle;
		assert.equal(before.status, 'approved');
		const r = await handleWorkflowRevise({ repo, artifactPath: ISSUE, expectedHeadHash: digest(repo, ISSUE), body: revised, reason: 'the fix also needs a log line' }, { lifecycleFor: () => service });
		assert.deepEqual(r, { artifactId: ISSUE, status: 'draft', revision: before.revision.number + 1, headHash: digest(repo, ISSUE) });
		const after = decodeArtifactHead(ISSUE, bytes(repo, ISSUE));
		assert.equal(after.artifact.lifecycle.status, 'draft');
		// the earlier approval stays as history, for the revision it covered; nothing approves the new one
		assert.notEqual(after.artifact.lifecycle.approval?.revision, after.artifact.lifecycle.revision.number, 'no approval covers the revised content');
		assert.equal(approvalStateOf(after.head.meta as Record<string, unknown>), 'pending', 'awaiting a new approval');
		assert.deepEqual(after.artifact.payload.body, revised);
		const last = (await new History(createFileSidecarStore(repo)).log(ISSUE)).at(-1)!;
		assert.equal(last.operation, 'update');
		assert.equal(last.outcome?.summary, 'the fix also needs a log line');
		const meta = after.head.meta as { epicCreatedAt: string; standalone?: boolean; epicSlug?: string };
		const md = issueArtifactPaths(repo, '1111111111111111', meta.epicCreatedAt, meta.standalone === true ? 'standalone' : 'epic', meta.epicSlug).md;
		assert.match(readFileSync(md, 'utf8'), /guard the null and log it/, 'the page is re-rendered from the new body');
	});
});

test('workflow-revise: missing/stale expectedHeadHash, not-revisable kinds and statuses, invalid body, integrity mismatch and no-change are refused and write nothing', async () => {
	await withRepo(async (repo, service, store) => {
		const deps = { lifecycleFor: () => service };
		const snapshot = (id: string) => ({ head: bytes(repo, id), log: logOf(repo, id) });
		const expectUnchanged = (id: string, before: { head: string; log: string }, why: string): void => {
			assert.equal(bytes(repo, id), before.head, `${why}: head unchanged`);
			assert.equal(logOf(repo, id), before.log, `${why}: log unchanged`);
		};
		const call = (over: Record<string, unknown>) => handleWorkflowRevise({ repo, artifactPath: ISSUE, expectedHeadHash: digest(repo, ISSUE), body: revised, reason: 'r', ...over }, deps);
		const s0 = snapshot(ISSUE);

		assert.equal((await call({ expectedHeadHash: undefined }) as { error: string }).error, 'confirmation-required');
		expectUnchanged(ISSUE, s0, 'no digest');
		assert.deepEqual(await call({ expectedHeadHash: '0'.repeat(64) }), { error: 'head-changed', detail: `${ISSUE} changed after it was presented; present it again`, currentHeadHash: headHashOf(s0.head) });
		expectUnchanged(ISSUE, s0, 'stale digest');

		for (const id of [BUILD, STORY]) {
			const before = snapshot(id);
			const r = await handleWorkflowRevise({ repo, artifactPath: id, expectedHeadHash: digest(repo, id), body: { x: 1 }, reason: 'r' }, deps);
			assert.equal((r as { error: string }).error, 'not-revisable', id);
			expectUnchanged(id, before, id);
		}
		// a record ended after it was presented: the stale digest is judged first
		const presented = digest(repo, ISSUE);
		const endedLater = await handleWorkflowRevise({ repo, artifactPath: ENDED, expectedHeadHash: presented, body: revised, reason: 'r' }, deps);
		assert.equal((endedLater as { error: string }).error, 'head-changed');
		assert.equal((endedLater as { currentHeadHash: string }).currentHeadHash, digest(repo, ENDED));
		const ended = snapshot(ENDED);
		const r = await handleWorkflowRevise({ repo, artifactPath: ENDED, expectedHeadHash: digest(repo, ENDED), body: revised, reason: 'r' }, deps);
		assert.deepEqual({ error: (r as { error: string }).error, status: (r as { currentStatus?: string }).currentStatus }, { error: 'not-revisable', status: 'withdrawn' });
		expectUnchanged(ENDED, ended, 'withdrawn');

		const invalid = await call({ body: { title: 'only a title' } });
		assert.equal((invalid as { error: string }).error, 'invalid-body');
		assert.match((invalid as { detail: string }).detail, /missing `reproduction`/);
		expectUnchanged(ISSUE, s0, 'invalid body');
		assert.equal((await call({ body: 'not an object' }) as { error: string }).error, 'invalid-body');
		const typed = await call({ body: { ...revised, title: 123 } });
		assert.equal((typed as { error: string }).error, 'invalid-body', 'a field of the wrong type fails the kind\'s guard');
		expectUnchanged(ISSUE, s0, 'wrong field type');
		expectUnchanged(ISSUE, s0, 'body not an object');

		assert.equal((await call({ body: BODY }) as { error: string }).error, 'no-change');
		expectUnchanged(ISSUE, s0, 'no change');

		// a plan whose task depends on a task that does not exist fails the plan's task-graph check
		const PLAN = 'PLAN-3333333333333333-s1';
		const task = (id: string, dependsOn: string[]) => ({ id, title: id, summary: 's', size: 'S', order: 1, dependsOn, acceptanceChecks: ['a'], derivedFrom: ['c1'], tests: [] });
		const planCitations = [{ id: 'c1', kind: 'prior-artifact', ref: 'LLD s1' }];
		await store.write({ id: PLAN, description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: { tasks: [task('t1', [])], testStrategyCoverage: [] }, citations: planCitations } }, alice);
		const p0 = snapshot(PLAN);
		const badGraph = await handleWorkflowRevise({ repo, artifactPath: PLAN, expectedHeadHash: digest(repo, PLAN), body: { tasks: [task('t1', ['t9'])], testStrategyCoverage: [] }, reason: 'r' }, deps);
		assert.equal((badGraph as { error: string }).error, 'invalid-body', JSON.stringify(badGraph));
		expectUnchanged(PLAN, p0, 'plan task graph');

		// a Define whose Story depends on a Story that does not exist fails the Define's story graph check
		const DEF = 'DEF-3333333333333333';
		const d0 = snapshot(DEF);
		const defBody = JSON.parse(d0.head).body as Record<string, unknown>;
		const badStories = { ...defBody, stories: [{ id: 's1', title: 'A', userValue: 'v', acceptanceCriteria: [], dependsOn: ['s9'] }] };
		const badDef = await handleWorkflowRevise({ repo, artifactPath: DEF, expectedHeadHash: digest(repo, DEF), body: badStories, reason: 'r' }, deps);
		assert.equal((badDef as { error: string }).error, 'invalid-body', JSON.stringify(badDef));
		assert.match((badDef as { detail: string }).detail, /unknown story 's9'/);
		expectUnchanged(DEF, d0, 'define story graph');
		const nullStory = await handleWorkflowRevise({ repo, artifactPath: DEF, expectedHeadHash: digest(repo, DEF), body: { ...defBody, stories: [null] }, reason: 'r' }, deps);
		assert.equal((nullStory as { error: string }).error, 'invalid-body', JSON.stringify(nullStory));
		expectUnchanged(DEF, d0, 'malformed story');

		// a head whose stored hash does not match its content
		const doc = JSON.parse(s0.head) as { body: Record<string, unknown> };
		doc.body['rootCause'] = 'edited by hand';
		const tampered = JSON.stringify(doc, null, 2) + '\n';
		writeFileSync(artifactJsonPath(repo, ISSUE), tampered);
		const t = { head: tampered, log: s0.log };
		const integ = await call({ expectedHeadHash: headHashOf(tampered) });
		assert.equal((integ as { error: string }).error, 'integrity');
		expectUnchanged(ISSUE, t, 'integrity mismatch');
	});
});

test('workflow-revise: a page re-render failure returns an error naming the page while the head keeps the new draft revision', async () => {
	await withRepo(async (repo, service) => {
		const before = decodeArtifactHead(ISSUE, bytes(repo, ISSUE)).artifact.lifecycle.revision.number;
		const r = await handleWorkflowRevise({ repo, artifactPath: ISSUE, expectedHeadHash: digest(repo, ISSUE), body: revised, reason: 'r' }, {
			lifecycleFor: () => service, writePage: () => { throw new Error('disk full'); },
		}) as { error: string; page: string; revision: number; detail: string };
		assert.equal(r.error, 'page-render-failed');
		assert.match(r.page, /ISSUE\.md$/);
		assert.match(r.detail, /disk full/);
		assert.equal(r.revision, before + 1);
		const head = decodeArtifactHead(ISSUE, bytes(repo, ISSUE)).artifact;
		assert.equal(head.lifecycle.status, 'draft');
		assert.equal(head.lifecycle.revision.number, before + 1);
		assert.deepEqual(head.payload.body, revised);
	});
});

test('workflow-revision-presentable: an approved revisable record is reported with the digest and content of the same read; drafts, ended, generated and unknown names are not', async () => {
	await withRepo(async (repo) => {
		const r = handleWorkflowRevisionPresentable({ repo, names: [ISSUE, ENDED, BUILD, 'DEF-3333333333333333', 'ISSUE-9999999999999999', 'docs/nowhere.md'] });
		assert.ok(!('error' in r));
		assert.deepEqual(r.presentable.map(x => x.requestedName), [ISSUE], 'only the approved ISSUE: the withdrawn ISSUE, the BUILD, the draft DEF and the unknown names are left out');
		const [one] = r.presentable;
		assert.equal(one!.artifactId, ISSUE);
		assert.equal(one!.status, 'approved');
		assert.equal(one!.headHash, digest(repo, ISSUE));
		const head = decodeArtifactHead(ISSUE, bytes(repo, ISSUE)).artifact;
		assert.deepEqual(one!.body, head.payload.body);
		assert.equal(one!.description, head.description);
		assert.deepEqual(one!.citations, head.payload.citations);
		// a missing repo or a blank name is refused
		assert.equal(handleWorkflowRevisionPresentable({ repo: '', names: [ISSUE] }).hasOwnProperty('error'), true);
		assert.equal(handleWorkflowRevisionPresentable({ repo, names: [''] }).hasOwnProperty('error'), true);
	});
});

test('workflow-revision-presentable (ISSUE-e6fe1bd40fa2d434): an open Epic or Story unit record is reported endOnly with its digest; an ended one is not; it can then be ended with that digest', async () => {
	await withRepo(async (repo, service, store) => {
		const EPIC = 'EPIC-3333333333333333';
		const STORY2 = 'STORY-3333333333333333-s2';
		for (const id of [EPIC, STORY2]) {
			await store.write({ id, description: `unit ${id}`, references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: {}, citations: [] } }, alice);
		}
		await service.apply(STORY2, 'withdraw', alice, { reason: 'gone' });
		const r = handleWorkflowRevisionPresentable({ repo, names: [EPIC, STORY, STORY2] });
		assert.ok(!('error' in r));
		assert.deepEqual(r.presentable.map(x => x.requestedName), [EPIC, STORY], 'the withdrawn Story is not endable');
		for (const one of r.presentable) {
			assert.equal(one.endOnly, true);
			assert.equal(one.status, 'draft');
			assert.equal(one.headHash, digest(repo, one.artifactId));
			assert.equal(one.revisable, undefined, 'never revisable');
		}
		const { handleWorkflowEnd } = await import('../workflow-end.js');
		const ended = await handleWorkflowEnd({ repo, artifactPath: EPIC, expectedHeadHash: r.presentable[0]!.headHash, op: 'supersede', supersededBy: STORY, reason: 'taken over' }, { lifecycleFor: () => service });
		assert.deepEqual(ended, { artifactId: EPIC, status: 'superseded', supersededBy: STORY, revision: 1 });
	});
});


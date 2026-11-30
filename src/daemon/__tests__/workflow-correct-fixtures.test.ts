/**
 * insrc_workflow_correct (s1 t5): end-to-end against a real on-disk fixture reproducing Story s6's own
 * TASK-639cd2159a87aedb-s6-t1.json defect shape -- a head approved, then hand-edited outside the governed
 * write path, leaving meta.lifecycle.revision.contentHash stale against the real content. A second fixture
 * of a different kind (PLAN) with the identical defect shape proves 'correct' is not TASK-specific.
 *
 * Run: npx tsx --test src/daemon/__tests__/workflow-correct-fixtures.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { handleWorkflowCorrect } from '../workflow-correct.js';
import { artifactJsonPath } from '../../workflow/storage.js';
import { ArtifactIds } from '../../workflow/artifact-ids.js';
import { createRepoLifecycle } from '../../workflow/artifact-core/repo-lifecycle.js';
import { checkHeadIntegrity, contentHash } from '../../workflow/artifact-core/lifecycle.js';

const HASH = '0123456789abcdef';
const ACTOR = { id: 'insrc:approval', kind: 'system' as const, properties: {} };

/** A TASK body shape checkTaskBody will accept; `summary` is the field the hand edit redrafts. */
function taskBody(summary: string): Record<string, unknown> {
	return { title: 'Close a catalog-coverage sub-point', summary, size: 'S', order: 1, acceptanceChecks: ['does the thing'], tests: [], planTaskId: 't1' };
}

/** A head approved, then hand-edited outside the governed write path: the body no longer matches the stored
 *  hash (Story s6's own TASK-639cd2159a87aedb-s6-t1.json defect shape), reproduced directly as a raw head file
 *  rather than through ArtifactStore.write (which would require creation context this fixture has no use for). */
function handEditedHead(id: string, description: string, body: Record<string, unknown>, opts: { readonly staleHash: boolean }): string {
	const hash = opts.staleHash ? 'f'.repeat(64) : contentHash(description, { body, citations: [] });
	return JSON.stringify({
		meta: {
			workflow: 'build', epicHash: HASH, storyId: 's1', createdAt: '2026-11-20T00:00:00.000Z',
			envelope: { description, references: [], attachments: [] },
			lifecycle: { status: 'approved', revision: { number: 1, contentHash: hash, at: '2026-11-20T00:00:00.000Z', by: ACTOR }, signoffs: [] },
		},
		body, citations: [],
	}, null, 2) + '\n';
}

async function withRepo(fn: (repo: string) => void | Promise<void>): Promise<void> {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-workflow-correct-fixtures-'));
	mkdirSync(join(repo, '.insrc', 'artifacts'), { recursive: true });
	try { await fn(repo); } finally { rmSync(repo, { recursive: true, force: true }); }
}

test('insrc_workflow_correct against the hand-edited TASK fixture resolves {corrected:{...}} with newHash matching a fresh contentHash() computation', async () => {
	await withRepo(async (repo) => {
		const id = ArtifactIds.make({ kind: 'TASK', epicHash: HASH, story: 's1', task: 't1' });
		const path = artifactJsonPath(repo, id);
		const description = 'Close a catalog-coverage sub-point';
		const body = taskBody('redrafted after approval');
		writeFileSync(path, handEditedHead(id, description, body, { staleHash: true }));
		const priorHash = 'f'.repeat(64);

		const { service } = createRepoLifecycle(repo);
		const result = await handleWorkflowCorrect({ repo, artifactPath: `${id}.json` }, { lifecycleFor: () => service });
		assert.ok('corrected' in result, JSON.stringify(result));
		if ('corrected' in result) {
			assert.equal(result.corrected.priorHash, priorHash);
			assert.equal(result.corrected.newHash, contentHash(description, { body, citations: [] }));
		}

		const stored = JSON.parse(readFileSync(path, 'utf8'));
		const view = { description: stored.meta.envelope.description, payload: { body: stored.body, citations: stored.citations }, lifecycle: stored.meta.lifecycle };
		assert.deepEqual(checkHeadIntegrity(view), { ok: true });
	});
});

test("'correct' resolves a hash-mismatch on a TASK-kind AND a PLAN-kind fixture, proving type-agnostic behavior", async () => {
	await withRepo(async (repo) => {
		const taskId = ArtifactIds.make({ kind: 'TASK', epicHash: HASH, story: 's1', task: 't1' });
		const planId = ArtifactIds.make({ kind: 'PLAN', epicHash: HASH, story: 's1' });
		const description = 'identical hand-edit-after-approval defect shape';
		const planBody = { redrafted: true };
		writeFileSync(artifactJsonPath(repo, taskId), handEditedHead(taskId, description, taskBody('redrafted'), { staleHash: true }));
		writeFileSync(artifactJsonPath(repo, planId), handEditedHead(planId, description, planBody, { staleHash: true }));

		const { service } = createRepoLifecycle(repo);
		const taskResult = await handleWorkflowCorrect({ repo, artifactPath: `${taskId}.json` }, { lifecycleFor: () => service });
		assert.ok('corrected' in taskResult, JSON.stringify(taskResult));
		if ('corrected' in taskResult) assert.equal(taskResult.corrected.newHash, contentHash(description, { body: taskBody('redrafted'), citations: [] }));

		const planResult = await handleWorkflowCorrect({ repo, artifactPath: `${planId}.json` }, { lifecycleFor: () => service });
		assert.ok('corrected' in planResult, JSON.stringify(planResult));
		if ('corrected' in planResult) assert.equal(planResult.corrected.newHash, contentHash(description, { body: planBody, citations: [] }));
	});
});

test('insrc_workflow_correct against a no-mismatch artifact returns a refusal and leaves the file byte-identical', async () => {
	await withRepo(async (repo) => {
		const id = ArtifactIds.make({ kind: 'TASK', epicHash: HASH, story: 's1', task: 't1' });
		const path = artifactJsonPath(repo, id);
		writeFileSync(path, handEditedHead(id, 'description', taskBody('unchanged'), { staleHash: false }));
		const before = readFileSync(path, 'utf8');

		const { service } = createRepoLifecycle(repo);
		const result = await handleWorkflowCorrect({ repo, artifactPath: `${id}.json` }, { lifecycleFor: () => service });
		assert.ok('refused' in result, JSON.stringify(result));
		if ('refused' in result) assert.match(result.refused.reason, /nothing to correct/);
		assert.equal(readFileSync(path, 'utf8'), before);
	});
});

test("the caller-supplied actor appears verbatim as the logged entry's actor.id", async () => {
	await withRepo(async (repo) => {
		const id = ArtifactIds.make({ kind: 'TASK', epicHash: HASH, story: 's1', task: 't1' });
		const path = artifactJsonPath(repo, id);
		writeFileSync(path, handEditedHead(id, 'description', taskBody('drifted'), { staleHash: true }));

		const { service } = createRepoLifecycle(repo);
		const result = await handleWorkflowCorrect({ repo, artifactPath: `${id}.json`, actor: 'github:alice' }, { lifecycleFor: () => service });
		assert.ok('corrected' in result, JSON.stringify(result));

		const { changeLog } = await service.store.readWithHistory(id);
		const entry = changeLog.find(e => e.operation === 'correct');
		assert.equal(entry?.actor.id, 'github:alice');
	});
});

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
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { handleWorkflowCorrect, handleWorkflowCorrectionPresentable } from '../workflow-correct.js';
import { artifactJsonPath } from '../../workflow/storage.js';
import { ArtifactIds } from '../../workflow/artifact-ids.js';
import { createRepoLifecycle } from '../../workflow/artifact-core/repo-lifecycle.js';
import { checkHeadIntegrity, contentHash } from '../../workflow/artifact-core/lifecycle.js';
import { headHashOf } from '../../workflow/artifact-core/journal.js';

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
			// A top-level meta.revision alongside meta.lifecycle.revision.number -- every real stored head carries both
			// (Story s6's own TASK-639cd2159a87aedb-s6-t1.json fixture does); prepareArtifactWrite's no-content-change
			// branch carries THIS field forward on a write that does not change the body, not the nested one.
			revision: 1,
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

/** Every claim {corrected:{...}} makes about one resolved artifact, checked against the real persisted head:
 *  priorHash is the stale hash that was there, newHash is a fresh contentHash() of the real content, revision
 *  is exactly the number the persisted head now carries, and checkHeadIntegrity reads ok:true on it. */
function assertResolvedCorrectly(path: string, priorHash: string, description: string, body: Record<string, unknown>, corrected: { readonly priorHash: string; readonly newHash: string; readonly revision: number }): void {
	assert.equal(corrected.priorHash, priorHash);
	assert.equal(corrected.newHash, contentHash(description, { body, citations: [] }));
	const stored = JSON.parse(readFileSync(path, 'utf8'));
	assert.equal(corrected.revision, stored.meta.lifecycle.revision.number, "the result's own revision is exactly what the persisted head now carries");
	const view = { description: stored.meta.envelope.description, payload: { body: stored.body, citations: stored.citations }, lifecycle: stored.meta.lifecycle };
	assert.deepEqual(checkHeadIntegrity(view), { ok: true });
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
		const result = await handleWorkflowCorrect({ repo, artifactPath: `${id}.json`, expectedHeadHash: headHashOf(readFileSync(path, 'utf8')) }, { lifecycleFor: () => service });
		assert.ok('corrected' in result, JSON.stringify(result));
		if ('corrected' in result) assertResolvedCorrectly(path, priorHash, description, body, result.corrected);
	});
});

test("'correct' resolves a hash-mismatch on a TASK-kind AND a PLAN-kind fixture, proving type-agnostic behavior", async () => {
	await withRepo(async (repo) => {
		const taskId = ArtifactIds.make({ kind: 'TASK', epicHash: HASH, story: 's1', task: 't1' });
		const planId = ArtifactIds.make({ kind: 'PLAN', epicHash: HASH, story: 's1' });
		const description = 'identical hand-edit-after-approval defect shape';
		const taskBodyValue = taskBody('redrafted');
		const planBody = { redrafted: true };
		const priorHash = 'f'.repeat(64);
		const taskPath = artifactJsonPath(repo, taskId);
		const planPath = artifactJsonPath(repo, planId);
		writeFileSync(taskPath, handEditedHead(taskId, description, taskBodyValue, { staleHash: true }));
		writeFileSync(planPath, handEditedHead(planId, description, planBody, { staleHash: true }));

		const { service } = createRepoLifecycle(repo);
		const taskResult = await handleWorkflowCorrect({ repo, artifactPath: `${taskId}.json`, expectedHeadHash: headHashOf(readFileSync(taskPath, 'utf8')) }, { lifecycleFor: () => service });
		assert.ok('corrected' in taskResult, JSON.stringify(taskResult));
		if ('corrected' in taskResult) assertResolvedCorrectly(taskPath, priorHash, description, taskBodyValue, taskResult.corrected);

		const planResult = await handleWorkflowCorrect({ repo, artifactPath: `${planId}.json`, expectedHeadHash: headHashOf(readFileSync(planPath, 'utf8')) }, { lifecycleFor: () => service });
		assert.ok('corrected' in planResult, JSON.stringify(planResult));
		if ('corrected' in planResult) assertResolvedCorrectly(planPath, priorHash, description, planBody, planResult.corrected);
	});
});

test('insrc_workflow_correct against a no-mismatch artifact returns a refusal and leaves the file byte-identical', async () => {
	await withRepo(async (repo) => {
		const id = ArtifactIds.make({ kind: 'TASK', epicHash: HASH, story: 's1', task: 't1' });
		const path = artifactJsonPath(repo, id);
		writeFileSync(path, handEditedHead(id, 'description', taskBody('unchanged'), { staleHash: false }));
		const before = readFileSync(path, 'utf8');

		const { service } = createRepoLifecycle(repo);
		const result = await handleWorkflowCorrect({ repo, artifactPath: `${id}.json`, expectedHeadHash: headHashOf(before) }, { lifecycleFor: () => service });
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
		const result = await handleWorkflowCorrect({ repo, artifactPath: `${id}.json`, actor: 'github:alice', expectedHeadHash: headHashOf(readFileSync(path, 'utf8')) }, { lifecycleFor: () => service });
		assert.ok('corrected' in result, JSON.stringify(result));

		const { changeLog } = await service.store.readWithHistory(id);
		const entry = changeLog.find(e => e.operation === 'correct');
		assert.equal(entry?.actor.id, 'github:alice');
	});
});

test('workflow.correctionPresentable: a TASK (a kind insrc_present\'s own pending list never carries) with a real hash-mismatch is presentable by bare id or path (code review finding 1)', async () => {
	await withRepo(async (repo) => {
		const id = ArtifactIds.make({ kind: 'TASK', epicHash: HASH, story: 's1', task: 't1' });
		writeFileSync(artifactJsonPath(repo, id), handEditedHead(id, 'description', taskBody('hand-edited'), { staleHash: true }));

		const byId = handleWorkflowCorrectionPresentable({ repo, names: [id] });
		assert.ok('presentable' in byId, JSON.stringify(byId));
		if ('presentable' in byId) {
			assert.equal(byId.presentable.length, 1);
			assert.equal(byId.presentable[0]?.requestedName, id);
			assert.equal(byId.presentable[0]?.artifactId, id);
			assert.equal(byId.presentable[0]?.mdPath, '');
			assert.equal(typeof byId.presentable[0]?.headHash, 'string');
			assert.ok((byId.presentable[0]?.headHash.length ?? 0) > 0);
			// code review round 6 finding 2: the answer carries the WHOLE of what the lifecycle hash covers --
			// description and citations too, never just the body -- so a reader never has to guess at, or
			// separately re-read, the rest of what the eventual correction certifies.
			assert.equal(byId.presentable[0]?.description, 'description');
			assert.deepEqual(byId.presentable[0]?.body, taskBody('hand-edited'));
			assert.deepEqual(byId.presentable[0]?.citations, []);
		}

		const byPath = handleWorkflowCorrectionPresentable({ repo, names: [`${id}.json`] });
		assert.ok('presentable' in byPath, JSON.stringify(byPath));
		if ('presentable' in byPath) {
			assert.equal(byPath.presentable.length, 1);
			assert.equal(byPath.presentable[0]?.requestedName, `${id}.json`);
			assert.equal(byPath.presentable[0]?.artifactId, id);
			// Both names the SAME file: both report the identical headHash.
			assert.equal(byPath.presentable[0]?.headHash, byId.presentable[0]?.headHash);
		}
	});
});

test('workflow.correctionPresentable: a clean (no-mismatch) TASK is not presentable; a nonexistent one is not presentable either', async () => {
	await withRepo(async (repo) => {
		const clean = ArtifactIds.make({ kind: 'TASK', epicHash: HASH, story: 's1', task: 't1' });
		writeFileSync(artifactJsonPath(repo, clean), handEditedHead(clean, 'description', taskBody('clean'), { staleHash: false }));
		const missing = ArtifactIds.make({ kind: 'TASK', epicHash: HASH, story: 's1', task: 't9' });

		const result = handleWorkflowCorrectionPresentable({ repo, names: [clean, missing] });
		assert.ok('presentable' in result, JSON.stringify(result));
		if ('presentable' in result) assert.deepEqual(result.presentable, []);
	});
});

test('workflow.correctionPresentable never inspects an artifact outside the named repo -- an absolute path, or a traversal id, into another repo (code review round 2 finding 5)', async () => {
	await withRepo(async (repoA) => {
		await withRepo(async (repoB) => {
			const idInB = ArtifactIds.make({ kind: 'TASK', epicHash: HASH, story: 's1', task: 't1' });
			const pathInB = artifactJsonPath(repoB, idInB);
			writeFileSync(pathInB, handEditedHead(idInB, 'description', taskBody('hand-edited in repo B'), { staleHash: true }));

			// Named repoA, but the absolute path points into repoB -- the fixture that IS real must never leak as presentable under A.
			const byAbsolutePath = handleWorkflowCorrectionPresentable({ repo: repoA, names: [pathInB] });
			assert.ok('presentable' in byAbsolutePath, JSON.stringify(byAbsolutePath));
			if ('presentable' in byAbsolutePath) assert.deepEqual(byAbsolutePath.presentable, []);

			// A bare id built with '..' segments, reaching from repoA's own ARTIFACTS_DIR back out to repoB's real file.
			const fromAsArtifactsDir = join(repoA, '.insrc', 'artifacts');
			const traversalId = relative(fromAsArtifactsDir, pathInB).replace(/\.json$/, '');
			const byTraversalId = handleWorkflowCorrectionPresentable({ repo: repoA, names: [traversalId] });
			assert.ok('presentable' in byTraversalId, JSON.stringify(byTraversalId));
			if ('presentable' in byTraversalId) assert.deepEqual(byTraversalId.presentable, []);
		});
	});
});

test('workflow.correctionPresentable never follows an in-repo symlink whose target is outside the repo, even when the marker it carries names a real local mismatched artifact (code review round 3 finding 3)', async () => {
	await withRepo(async (repoA) => {
		await withRepo(async (repoB) => {
			// A real, local, hash-mismatched TASK repoA genuinely has.
			const localId = ArtifactIds.make({ kind: 'TASK', epicHash: HASH, story: 's1', task: 't1' });
			writeFileSync(artifactJsonPath(repoA, localId), handEditedHead(localId, 'description', taskBody('hand-edited'), { staleHash: true }));

			// An external file OUTSIDE repoA, carrying a marker that names that same real local id.
			const external = join(repoB, 'external.md');
			writeFileSync(external, `<!-- insrc:artifact ${localId} -->\n# external\n`);

			// An in-repo symlink, at a path jsonPathForMd's own docs/standalone resolution accepts, pointing at
			// the external file -- reading its marker must never be trusted just because the symlink itself
			// sits inside the repo; the INPUT path's real (symlink-resolved) location is what is checked.
			const linkDir = join(repoA, 'docs', 'standalone', 'x');
			mkdirSync(linkDir, { recursive: true });
			const link = join(linkDir, 'LLD.md');
			symlinkSync(external, link);

			const result = handleWorkflowCorrectionPresentable({ repo: repoA, names: [link] });
			assert.ok('presentable' in result, JSON.stringify(result));
			if ('presentable' in result) assert.deepEqual(result.presentable, [], 'the external marker is never read as trusted input');
		});
	});
});

test('workflow.correctionPresentable (Story e1bfe4a4 s3): a hash-mismatched record that carries a drift flag reports it; an unflagged one does not', async () => {
	await withRepo(async (repo) => {
		const flagged = ArtifactIds.make({ kind: 'TASK', epicHash: HASH, story: 's1', task: 't1' });
		const plain = ArtifactIds.make({ kind: 'TASK', epicHash: HASH, story: 's1', task: 't2' });
		const head = JSON.parse(handEditedHead(flagged, 'description', taskBody('hand-edited'), { staleHash: true })) as { meta: { lifecycle: Record<string, unknown> } };
		head.meta.lifecycle['stale'] = { upstream: { entityId: `AMD-${HASH}-1`, type: 'AMD', relation: 'amended-by', quote: 'moved' }, upstreamRevision: 1, since: '2026-12-28T00:00:00.000Z' };
		writeFileSync(artifactJsonPath(repo, flagged), JSON.stringify(head, null, 2) + '\n');
		writeFileSync(artifactJsonPath(repo, plain), handEditedHead(plain, 'description', taskBody('hand-edited'), { staleHash: true }));
		const r = handleWorkflowCorrectionPresentable({ repo, names: [flagged, plain] });
		assert.ok('presentable' in r, JSON.stringify(r));
		if (!('presentable' in r)) return;
		const by = new Map(r.presentable.map(p => [p.requestedName, p]));
		assert.deepEqual(by.get(flagged)?.drift, { causedBy: { artifactId: `AMD-${HASH}-1`, kind: 'amendment', revision: 1 }, since: '2026-12-28T00:00:00.000Z', quote: 'moved' });
		assert.equal(by.get(plain)?.drift, undefined);
		assert.equal('drift' in by.get(plain)!, false);
	});
});

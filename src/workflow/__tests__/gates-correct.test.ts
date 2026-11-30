/**
 * correctWorkflowTarget (s1 t4): the governed, approval-gated repair of a hash-mismatched
 * artifact via the 'correct' lifecycle operation, exposed as the insrc_workflow_correct MCP
 * tool. Refuses, rather than guessing, for every Integrity reason that is not a genuine
 * hash-mismatch, and for a missing artifact.
 *
 * Run: npx tsx --test src/workflow/__tests__/gates-correct.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { correctWorkflowTarget } from '../gates.js';
import { artifactJsonPath, buildArtifactId, writeArtifact } from '../storage.js';
import { createRepoLifecycle } from '../artifact-core/repo-lifecycle.js';
import { emptyLifecycle } from '../artifact-core/decode.js';
import type { Actor } from '../artifact-core/types.js';

const alice: Actor = { id: 'github:alice', kind: 'person', properties: {} };
const bob: Actor = { id: 'github:bob', kind: 'person', properties: {} };
const HASH = '0123456789abcdef';

async function withRepo(fn: (repo: string, lifecycle: ReturnType<typeof createRepoLifecycle>) => void | Promise<void>): Promise<void> {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-gates-correct-'));
	const lifecycle = createRepoLifecycle(repo);
	try { await fn(repo, lifecycle); } finally { rmSync(repo, { recursive: true, force: true }); }
}

/** What a raw content writer does: change the body through writeArtifact's own 'content' kind -- this
 *  correctly reconciles revision.number/contentHash (unlike a hand/Edit-tool JSON edit), moving the head
 *  one content change PAST its log: a genuine 'head-ahead-of-log', never a hash-mismatch. */
function rawContentEdit(repo: string, id: string, text: string): void {
	const path = artifactJsonPath(repo, id);
	const head = JSON.parse(readFileSync(path, 'utf8'));
	head.body = { text };
	writeArtifact(path, head, 'content');
}

/** What a hand/Edit-tool JSON edit does: change the body WITHOUT going through writeArtifact at all --
 *  revision.number/contentHash stay exactly as they were, now stale. A genuine hash-mismatch. */
function handEdit(repo: string, id: string, text: string): void {
	const path = artifactJsonPath(repo, id);
	const head = JSON.parse(readFileSync(path, 'utf8'));
	head.body = { text };
	writeFileSync(path, JSON.stringify(head, null, 2) + '\n');
}

test("correctWorkflowTarget against a head-ahead-of-log fixture refuses, distinguishing it from true hash-mismatch", async () => {
	await withRepo(async (repo, { store, service }) => {
		const id = buildArtifactId(HASH, 's1');
		await store.write({ id, description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: { text: 'one' }, citations: [] } }, alice);
		rawContentEdit(repo, id, 'moved past its log by a raw content write');
		const before = readFileSync(artifactJsonPath(repo, id), 'utf8');

		const result = await correctWorkflowTarget({ repoPath: repo, artifactPath: `${id}.json`, lifecycle: service, actor: bob });
		assert.ok('refused' in result, JSON.stringify(result));
		if ('refused' in result) {
			assert.match(result.refused.reason, /head-ahead-of-log/, 'names the real Integrity reason, not a generic refusal');
			assert.match(result.refused.reason, /not what 'correct' is for|existing adoption path/, 'redirects to the mechanism that already handles this, rather than silently repairing the wrong thing');
		}
		assert.equal(readFileSync(artifactJsonPath(repo, id), 'utf8'), before, 'the file is untouched -- correct never misapplies itself to the wrong discrepancy');

		// Confirm this is a LEGITIMATE write once it goes through its OWN, already-correct mechanism (an ordinary approve adopts it).
		const approved = await service.apply(id, 'approve', bob);
		assert.equal(approved.lifecycle.status, 'approved');
	});
});

test('correctWorkflowTarget against a hash-mismatched fixture (not head-ahead-of-log) actually resolves it', async () => {
	await withRepo(async (repo, { store, service }) => {
		const id = buildArtifactId(HASH, 's1');
		await store.write({ id, description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: { text: 'one' }, citations: [] } }, alice);
		handEdit(repo, id, 'corrected by hand');

		const result = await correctWorkflowTarget({ repoPath: repo, artifactPath: `${id}.json`, lifecycle: service, actor: bob, note: 'resolving a hand-edit' });
		assert.ok('corrected' in result, JSON.stringify(result));
		if ('corrected' in result) {
			assert.notEqual(result.corrected.newHash, result.corrected.priorHash);
		}
		const approved = await service.apply(id, 'approve', bob);
		assert.equal(approved.lifecycle.status, 'approved', 'the real mismatch this entry resolves is genuinely gone');
	});
});

test('correctWorkflowTarget against an artifact with no real hash-mismatch refuses -- nothing to correct', async () => {
	await withRepo(async (repo, { store, service }) => {
		const id = buildArtifactId(HASH, 's1');
		await store.write({ id, description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: { text: 'one' }, citations: [] } }, alice);
		const before = readFileSync(artifactJsonPath(repo, id), 'utf8');

		const result = await correctWorkflowTarget({ repoPath: repo, artifactPath: `${id}.json`, lifecycle: service, actor: bob });
		assert.ok('refused' in result, JSON.stringify(result));
		if ('refused' in result) assert.match(result.refused.reason, /nothing to correct/);
		assert.equal(readFileSync(artifactJsonPath(repo, id), 'utf8'), before);
	});
});

test('correctWorkflowTarget against a nonexistent artifactPath refuses, naming the missing artifact', async () => {
	await withRepo(async (repo, { service }) => {
		const result = await correctWorkflowTarget({ repoPath: repo, artifactPath: `${buildArtifactId(HASH, 's9')}.json`, lifecycle: service, actor: bob });
		assert.ok('refused' in result, JSON.stringify(result));
		if ('refused' in result) assert.match(result.refused.reason, /no stored artifact/);
	});
});

test("correctWorkflowTarget on a TERMINAL-status fixture (superseded) refuses, leaving the head untouched", async () => {
	await withRepo(async (repo, { store, service }) => {
		const id1 = buildArtifactId(HASH, 's1');
		const id2 = buildArtifactId(HASH, 's2');
		await store.write({ id: id1, description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: { text: 'one' }, citations: [] } }, alice);
		await store.write({ id: id2, description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: { text: 'two' }, citations: [] } }, alice);
		await service.apply(id1, 'supersede', bob, { supersededBy: { entityId: id2, type: 'BUILD', relation: 'supersedes' } });
		handEdit(repo, id1, 'hand-edited after being superseded');
		const before = readFileSync(artifactJsonPath(repo, id1), 'utf8');

		// IllegalTransitionError from apply() is caught and reported as a structured refusal, never a thrown exception out of this tool.
		const result = await correctWorkflowTarget({ repoPath: repo, artifactPath: `${id1}.json`, lifecycle: service, actor: bob });
		assert.ok('refused' in result, JSON.stringify(result));
		assert.equal(readFileSync(artifactJsonPath(repo, id1), 'utf8'), before, 'nothing was written');
	});
});

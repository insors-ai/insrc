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
import { headHashOf } from '../artifact-core/journal.js';
import { ArtifactNotFoundError } from '../artifact-core/types.js';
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

		const result = await correctWorkflowTarget({ repoPath: repo, artifactPath: `${id}.json`, lifecycle: service, actor: bob, expectedHeadHash: headHashOf(before) });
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
		const previewedHeadHash = headHashOf(readFileSync(artifactJsonPath(repo, id), 'utf8'));

		const result = await correctWorkflowTarget({ repoPath: repo, artifactPath: `${id}.json`, lifecycle: service, actor: bob, note: 'resolving a hand-edit', expectedHeadHash: previewedHeadHash });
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

		const result = await correctWorkflowTarget({ repoPath: repo, artifactPath: `${id}.json`, lifecycle: service, actor: bob, expectedHeadHash: headHashOf(before) });
		assert.ok('refused' in result, JSON.stringify(result));
		if ('refused' in result) assert.match(result.refused.reason, /nothing to correct/);
		assert.equal(readFileSync(artifactJsonPath(repo, id), 'utf8'), before);
	});
});

test('correctWorkflowTarget against a nonexistent artifactPath throws ArtifactNotFoundError', async () => {
	await withRepo(async (repo, { service }) => {
		await assert.rejects(
			correctWorkflowTarget({ repoPath: repo, artifactPath: `${buildArtifactId(HASH, 's9')}.json`, lifecycle: service, actor: bob, expectedHeadHash: 'irrelevant -- the path resolution throws before this is ever read' }),
			ArtifactNotFoundError,
		);
	});
});

test('correctWorkflowTarget against a nonexistent .md artifactPath ALSO throws ArtifactNotFoundError, not jsonPathForMd\'s own generic marker-resolution error', async () => {
	await withRepo(async (repo, { service }) => {
		await assert.rejects(
			correctWorkflowTarget({ repoPath: repo, artifactPath: join(repo, 'docs', 'standalone', 'x', 'S001', 'PLAN.md'), lifecycle: service, actor: bob, expectedHeadHash: 'irrelevant -- the path resolution throws before this is ever read' }),
			ArtifactNotFoundError,
		);
	});
});

test("correctWorkflowTarget refuses when the body changes between its own precheck read and apply()'s locked write, even though it stays hash-mismatched throughout (code review round 2 finding 2)", async () => {
	await withRepo(async (repo, { store, service }) => {
		const id = buildArtifactId(HASH, 's1');
		await store.write({ id, description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: { text: 'one' }, citations: [] } }, alice);
		handEdit(repo, id, 'the body the caller actually reviewed');
		const path = artifactJsonPath(repo, id);

		// Simulate the attack at exactly the boundary correctWorkflowTarget itself crosses: AFTER its own
		// precheck read (unlocked, computes priorHeadHash from what is on disk right now) but BEFORE apply()'s
		// own locked write, something swaps the body for a DIFFERENT one -- still hash-mismatched throughout
		// (checkHeadIntegrity alone could never tell these two states apart), so the only thing that catches
		// it is binding the write to the EXACT bytes the precheck actually read.
		const realApply = service.apply.bind(service);
		service.apply = (async (...args: Parameters<typeof realApply>) => {
			handEdit(repo, id, 'a DIFFERENT body the caller never reviewed');
			return realApply(...args);
		}) as typeof service.apply;

		const result = await correctWorkflowTarget({ repoPath: repo, artifactPath: `${id}.json`, lifecycle: service, actor: bob, expectedHeadHash: headHashOf(readFileSync(path, 'utf8')) });
		assert.ok('refused' in result, JSON.stringify(result));
		if ('refused' in result) assert.match(result.refused.reason, /Head changed before the prepared write/);
		// The swapped-in body is still on disk, untouched by the refused correction -- never silently certified.
		assert.match(readFileSync(path, 'utf8'), /a DIFFERENT body the caller never reviewed/);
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
		const result = await correctWorkflowTarget({ repoPath: repo, artifactPath: `${id1}.json`, lifecycle: service, actor: bob, expectedHeadHash: headHashOf(before) });
		assert.ok('refused' in result, JSON.stringify(result));
		assert.equal(readFileSync(artifactJsonPath(repo, id1), 'utf8'), before, 'nothing was written');
	});
});

test("correctWorkflowTarget with expectedHeadHash binds the call back to an EARLIER preview, not just its own internal read -- refuses if the content changed since that preview even though it is still (a different) hash-mismatch (code review round 4 finding 3)", async () => {
	await withRepo(async (repo, { store, service }) => {
		const id = buildArtifactId(HASH, 's1');
		await store.write({ id, description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: { text: 'one' }, citations: [] } }, alice);
		handEdit(repo, id, 'the body the caller previewed');
		const path = artifactJsonPath(repo, id);
		const previewedHeadHash = headHashOf(readFileSync(path, 'utf8'));

		// Something changes the content AFTER the preview, but the file is STILL hash-mismatched -- the
		// gate's own fresh read alone could never distinguish this from a legitimate, unmodified preview.
		handEdit(repo, id, 'a DIFFERENT body, changed after the preview');
		const before = readFileSync(path, 'utf8');

		const result = await correctWorkflowTarget({ repoPath: repo, artifactPath: `${id}.json`, lifecycle: service, actor: bob, expectedHeadHash: previewedHeadHash });
		assert.ok('refused' in result, JSON.stringify(result));
		if ('refused' in result) assert.match(result.refused.reason, /no longer matches the content it was previewed with/);
		assert.equal(readFileSync(path, 'utf8'), before, 'nothing was written');
	});
});

test('correctWorkflowTarget with a matching expectedHeadHash succeeds normally', async () => {
	await withRepo(async (repo, { store, service }) => {
		const id = buildArtifactId(HASH, 's1');
		await store.write({ id, description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: { text: 'one' }, citations: [] } }, alice);
		handEdit(repo, id, 'the body the caller previewed');
		const path = artifactJsonPath(repo, id);
		const previewedHeadHash = headHashOf(readFileSync(path, 'utf8'));

		const result = await correctWorkflowTarget({ repoPath: repo, artifactPath: `${id}.json`, lifecycle: service, actor: bob, expectedHeadHash: previewedHeadHash });
		assert.ok('corrected' in result, JSON.stringify(result));
	});
});

test("code review round 8 finding 1: expectedHeadHash is REQUIRED -- omitting it (via a raw call bypassing the TS type) refuses, exactly as a genuine mismatch would, rather than silently falling back to the gate's own freshly-read snapshot", async () => {
	await withRepo(async (repo, { store, service }) => {
		const id = buildArtifactId(HASH, 's1');
		await store.write({ id, description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: { text: 'one' }, citations: [] } }, alice);
		handEdit(repo, id, 'the body the caller never actually previewed anywhere');

		// A raw call omitting expectedHeadHash, as an un-typechecked caller (or a stale client) could still send
		// over JSON-RPC -- the TS type alone is not a runtime guarantee at the daemon boundary.
		const raw = { repoPath: repo, artifactPath: `${id}.json`, lifecycle: service, actor: bob } as unknown as Parameters<typeof correctWorkflowTarget>[0];
		const result = await correctWorkflowTarget(raw);
		assert.ok('refused' in result, JSON.stringify(result));
		if ('refused' in result) assert.match(result.refused.reason, /expectedHeadHash mismatch/, 'an absent digest is treated as a mismatch, never as "no digest to check"');
	});
});

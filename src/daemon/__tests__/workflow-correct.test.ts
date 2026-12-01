/**
 * The 'workflow.correct' handler (s1 t4): exercises handleWorkflowCorrect itself -- the daemon-side wiring
 * insrc_workflow_correct calls through, one layer above correctWorkflowTarget's own unit coverage
 * (gates-correct.test.ts) -- over a real, file-based LifecycleService.
 *
 * Run: npx tsx --test src/daemon/__tests__/workflow-correct.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { handleWorkflowCorrect } from '../workflow-correct.js';
import { artifactJsonPath, buildArtifactId, writeArtifact } from '../../workflow/storage.js';
import { createRepoLifecycle } from '../../workflow/artifact-core/repo-lifecycle.js';
import { emptyLifecycle } from '../../workflow/artifact-core/decode.js';
import { headHashOf } from '../../workflow/artifact-core/journal.js';
import { ArtifactNotFoundError } from '../../workflow/artifact-core/types.js';
import type { Actor } from '../../workflow/artifact-core/types.js';
import type { LifecycleService } from '../../workflow/artifact-core/lifecycle-service.js';

const alice: Actor = { id: 'github:alice', kind: 'person', properties: {} };
const HASH = '0123456789abcdef';

async function withRepo(fn: (repo: string, service: LifecycleService) => void | Promise<void>): Promise<void> {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-workflow-correct-'));
	const { store, service } = createRepoLifecycle(repo);
	try {
		await store.write({ id: buildArtifactId(HASH, 's1'), description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: { text: 'one' }, citations: [] } }, alice);
		await fn(repo, service);
	} finally { rmSync(repo, { recursive: true, force: true }); }
}

test('handleWorkflowCorrect against a head-ahead-of-log fixture refuses through the real handler, leaving the head untouched', async () => {
	await withRepo(async (repo, service) => {
		const id = buildArtifactId(HASH, 's1');
		const path = artifactJsonPath(repo, id);
		const head = JSON.parse(readFileSync(path, 'utf8'));
		head.body = { text: 'moved past its log by a raw content write' };
		writeArtifact(path, head, 'content');
		const before = readFileSync(path, 'utf8');

		const result = await handleWorkflowCorrect({ repo, artifactPath: `${id}.json`, expectedHeadHash: headHashOf(before) }, { lifecycleFor: () => service });
		assert.ok('refused' in result, JSON.stringify(result));
		if ('refused' in result) assert.match(result.refused.reason, /head-ahead-of-log/);
		assert.equal(readFileSync(path, 'utf8'), before, 'the real handler wrote nothing');
	});
});

test('handleWorkflowCorrect against a nonexistent artifactPath names ArtifactNotFoundError in its reported error', async () => {
	await withRepo(async (repo, service) => {
		const result = await handleWorkflowCorrect({ repo, artifactPath: `${buildArtifactId(HASH, 's9')}.json`, expectedHeadHash: 'irrelevant -- the path resolution throws before this is ever read' }, { lifecycleFor: () => service });
		assert.ok('error' in result, JSON.stringify(result));
		if ('error' in result) assert.match(result.error, /ArtifactNotFoundError/);
	});
});

test("code review round 8 finding 1: handleWorkflowCorrect refuses a call with no expectedHeadHash at all, before ever reaching correctWorkflowTarget", async () => {
	await withRepo(async (repo, service) => {
		const id = buildArtifactId(HASH, 's1');
		const result = await handleWorkflowCorrect({ repo, artifactPath: `${id}.json` }, { lifecycleFor: () => service });
		assert.ok('error' in result, JSON.stringify(result));
		if ('error' in result) assert.match(result.error, /expectedHeadHash` is required/);
	});
});

test("correctWorkflowTarget itself (the handler's own dependency) still throws the real ArtifactNotFoundError, uncaught -- the handler is what names it in text, not a swallow further down", async () => {
	await withRepo(async (repo, service) => {
		const { correctWorkflowTarget } = await import('../../workflow/gates.js');
		await assert.rejects(
			correctWorkflowTarget({ repoPath: repo, artifactPath: `${buildArtifactId(HASH, 's9')}.json`, lifecycle: service, expectedHeadHash: 'irrelevant -- the path resolution throws before this is ever read' }),
			ArtifactNotFoundError,
		);
	});
});

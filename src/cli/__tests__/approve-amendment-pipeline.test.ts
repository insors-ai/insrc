/**
 * Story e1bfe4a4 s3 t2 — the terminal approves an amendment through the daemon's approve pipeline, like every other record,
 * so the daemon flags the LLDs it alters and checks them in with it; the terminal writes no record itself.
 * Run: npx tsx --test-force-exit src/cli/__tests__/approve-amendment-pipeline.test.ts
 */

import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import type { Socket } from 'node:net';
import { join } from 'node:path';

import { IpcServer, directDispatch } from '../../daemon/server.js';
import { approveAmendmentById } from '../services/workflow.js';
import { amendmentPath, proposeAmendment } from '../../workflow/amendments/store.js';
import { mkAmendmentRepo } from '../../workflow/amendments/__tests__/epic-head.js';

const HASH = 'c5d6e7f8a9b0c1d2';
const AMD = `AMD-${HASH}-1`;
const repo = mkAmendmentRepo(HASH);
after(() => rmSync(repo, { recursive: true, force: true }));

test('the terminal approves an amendment through workflow.approvePipeline and writes nothing itself', async () => {
	await proposeAmendment(repo, {
		id: AMD, epicHash: HASH, epicSlug: 'e', hldBaseRunId: 'hld-1',
		amendment: { type: 'sharedContract.fieldAdd', contractId: 'sc1', field: { name: 'x', type: 'number', optional: true, purpose: 'p' }, breaking: false },
		rationale: 'r', citations: [], proposedBy: { workflow: 'design.story', runId: 'r', storyId: 's2', stepId: 's4' },
		proposedAt: '2026-12-28T00:00:00.000Z', status: 'pending',
	});
	const before = readFileSync(amendmentPath(repo, AMD), 'utf8');
	const calls: Array<{ method: string; params: unknown }> = [];
	const ipc = new IpcServer(directDispatch({
		'workflow.approvePipeline': async (p: unknown) => { calls.push({ method: 'workflow.approvePipeline', params: p }); return { approval: { workflow: 'design.epic', path: amendmentPath(repo, AMD), approvedAt: 't' }, followOn: [], codeReview: [] }; },
	}));
	const sock = join(repo, 'd.sock');
	const server = createServer((s: Socket) => { (ipc as unknown as { handleConnection(s: Socket): void }).handleConnection(s); });
	await new Promise<void>(r => server.listen(sock, () => r()));
	try {
		const record = await approveAmendmentById(repo, AMD, 'alice', () => createConnection(sock));
		assert.equal(record.id, AMD);
		assert.equal(calls.length, 1);
		const params = calls[0]!.params as { repo: string; artifactPath: string; withTracker: boolean };
		assert.equal(params.artifactPath, amendmentPath(repo, AMD));
		assert.equal(params.repo, repo);
		assert.equal(params.withTracker, true, 'the pipeline runs its check-in');
		assert.equal(readFileSync(amendmentPath(repo, AMD), 'utf8'), before, 'the terminal itself writes nothing');
	} finally { await new Promise<void>(r => server.close(() => r())); }
});

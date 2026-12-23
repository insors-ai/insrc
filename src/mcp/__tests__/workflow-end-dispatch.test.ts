/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Story e1bfe4a4e63b6e95/s1, t6: the MCP dispatch of insrc_workflow_end, insrc_workflow_resume and insrc_workflow_approve's
 * defer, over a real socket round trip to a fake in-process daemon that records each request.
 * Run: npx tsx --test src/mcp/__tests__/workflow-end-dispatch.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, createConnection, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rmSync } from 'node:fs';

import { handleInsrcWorkflowEnd, handleInsrcWorkflowResume, handleInsrcWorkflowRevise, handleWorkflowApprove } from '../server.js';

const text = (env: { content: { type: 'text'; text: string }[] }): string => env.content[0]!.text;

/** A fake daemon answering every request with `reply`, recording the method and params of each. */
async function fakeDaemon(reply: { result: unknown } | { error: string }) {
	const path = join(tmpdir(), `insrc-end-${process.pid}-${Math.random().toString(36).slice(2, 8)}.sock`);
	try { rmSync(path); } catch { /* ignore */ }
	const seen: { method: string; params: Record<string, unknown> }[] = [];
	const server: Server = createServer((socket: Socket) => {
		let buffer = '';
		socket.on('data', (chunk: Buffer) => {
			buffer += chunk.toString();
			const lines = buffer.split('\n');
			buffer = lines.pop() ?? '';
			for (const line of lines) {
				if (!line.trim()) continue;
				const req = JSON.parse(line) as { id: number; method: string; params: Record<string, unknown> };
				seen.push({ method: req.method, params: req.params });
				socket.write(JSON.stringify({ id: req.id, ...reply }) + '\n');
			}
		});
		socket.on('error', () => { /* client vanished */ });
	});
	await new Promise<void>(res => server.listen(path, () => res()));
	return {
		seen,
		deps: { connect: () => createConnection(path) },
		close: () => new Promise<void>(res => { server.close(() => { try { rmSync(path); } catch { /* ignore */ } res(); }); }),
	};
}

test('argument validation, repo fallback, forwarding and error text for insrc_workflow_end, insrc_workflow_resume and approve\'s defer', async () => {
	// Refused before any daemon call: no digest, no path, no absolute repo.
	const silent = await fakeDaemon({ result: {} });
	try {
		const noDigest = await handleInsrcWorkflowEnd({ artifactPath: 'ISSUE-1111111111111111', op: 'withdraw', reason: 'r', repo: '/x' }, silent.deps);
		assert.equal(noDigest.isError, true);
		assert.match(text(noDigest), /^insrc_workflow_end: `expectedHeadHash` is required/);
		const resumeNoDigest = await handleInsrcWorkflowResume({ artifactPath: 'ISSUE-1111111111111111', repo: '/x' }, silent.deps);
		assert.match(text(resumeNoDigest), /^insrc_workflow_resume: `expectedHeadHash` is required/);
		assert.match(text(await handleInsrcWorkflowEnd({ artifactPath: '', op: 'withdraw', expectedHeadHash: 'h', repo: '/x' }, silent.deps)), /`artifactPath` is required/);
		const noRepo = await handleInsrcWorkflowEnd({ artifactPath: 'ISSUE-1111111111111111', op: 'withdraw', reason: 'r', expectedHeadHash: 'h' }, { ...silent.deps, resolveRepo: async () => undefined });
		assert.match(text(noRepo), /no absolute repo/);
		const deferBatch = await handleWorkflowApprove({ epicHash: 'abcd', defer: 'later', repo: '/x' }, silent.deps);
		assert.match(text(deferBatch), /`defer` applies only to a single ISSUE/);
		assert.match(text(await handleWorkflowApprove({ artifactPath: '/x/a.json', defer: '  ', repo: '/x' }, silent.deps)), /`defer` needs a non-blank reason/);
		assert.deepEqual(silent.seen, [], 'nothing reached the daemon');
	} finally { await silent.close(); }

	// Forwarding: workflow.end with the repo fallback, a bare id sent as its head path in the repo (the daemon's repo gate treats
	// artifactPath as a path) and a relative path made absolute.
	const ended = { artifactId: 'ISSUE-1111111111111111', status: 'superseded', supersededBy: 'ISSUE-2222222222222222', revision: 1 };
	const ok = await fakeDaemon({ result: ended });
	try {
		const out = await handleInsrcWorkflowEnd(
			{ artifactPath: 'ISSUE-1111111111111111', op: 'supersede', supersededBy: 'ISSUE-2222222222222222', expectedHeadHash: 'h1' },
			{ ...ok.deps, resolveRepo: async () => '/repo' },
		);
		assert.notEqual(out.isError, true);
		assert.deepEqual(JSON.parse(text(out)), ended, 'the result is relayed unchanged');
		await handleInsrcWorkflowEnd({ artifactPath: '.insrc/artifacts/ISSUE-1111111111111111.json', op: 'withdraw', reason: 'fixed', expectedHeadHash: 'h2', repo: '/repo' }, ok.deps);
		await handleInsrcWorkflowResume({ artifactPath: 'ISSUE-3333333333333333', expectedHeadHash: 'h3', repo: '/repo' }, ok.deps);
		await handleWorkflowApprove({ artifactPath: 'docs/ISSUE.md', defer: 'not now', repo: '/repo' }, ok.deps);
		assert.deepEqual(ok.seen, [
			{ method: 'workflow.end', params: { repo: '/repo', artifactPath: '/repo/.insrc/artifacts/ISSUE-1111111111111111.json', expectedHeadHash: 'h1', op: 'supersede', supersededBy: 'ISSUE-2222222222222222' } },
			{ method: 'workflow.end', params: { repo: '/repo', artifactPath: '/repo/.insrc/artifacts/ISSUE-1111111111111111.json', expectedHeadHash: 'h2', op: 'withdraw', reason: 'fixed' } },
			{ method: 'workflow.resumeDeferred', params: { repo: '/repo', artifactPath: '/repo/.insrc/artifacts/ISSUE-3333333333333333.json', expectedHeadHash: 'h3' } },
			{ method: 'workflow.approve', params: { repo: '/repo', artifactPath: '/repo/docs/ISSUE.md', defer: 'not now' } },
		]);
	} finally { await ok.close(); }

	// A structured refusal is relayed unchanged and marked as an error result.
	const refusal = { error: 'not-endable', detail: 'ISSUE-1111111111111111 is approved', currentStatus: 'approved' };
	const refused = await fakeDaemon({ result: refusal });
	try {
		const out = await handleInsrcWorkflowEnd({ artifactPath: 'ISSUE-1111111111111111', op: 'withdraw', reason: 'r', expectedHeadHash: 'h', repo: '/repo' }, refused.deps);
		assert.equal(out.isError, true);
		assert.deepEqual(JSON.parse(text(out)), refusal);
		const resumed = await handleInsrcWorkflowResume({ artifactPath: 'ISSUE-1111111111111111', expectedHeadHash: 'h', repo: '/repo' }, refused.deps);
		assert.deepEqual(JSON.parse(text(resumed)), refusal);
	} finally { await refused.close(); }

	// A daemon error reaches the caller's error text, named by the tool.
	const failing = await fakeDaemon({ error: 'workflow.resumeDeferred: ArtifactNotFoundError: no head for ISSUE-9999999999999999' });
	try {
		const out = await handleInsrcWorkflowResume({ artifactPath: 'ISSUE-9999999999999999', expectedHeadHash: 'h', repo: '/repo' }, failing.deps);
		assert.equal(out.isError, true);
		assert.match(text(out), /^insrc_workflow_resume: .*ArtifactNotFoundError/);
	} finally { await failing.close(); }
});

test('workflow-revise-dispatch: MCP tool forwards with resolved path and requires expectedHeadHash', async () => {
	const silent = await fakeDaemon({ result: {} });
	try {
		const base = { artifactPath: 'LLD-1111111111111111-s1', body: { chosenAlternative: 'a1' }, reason: 'tighten', repo: '/x' };
		assert.match(text(await handleInsrcWorkflowRevise({ ...base }, silent.deps)), /^insrc_workflow_revise: `expectedHeadHash` is required/);
		assert.match(text(await handleInsrcWorkflowRevise({ ...base, expectedHeadHash: 'h', body: undefined }, silent.deps)), /`body` is required/);
		assert.match(text(await handleInsrcWorkflowRevise({ ...base, expectedHeadHash: 'h', body: [1] }, silent.deps)), /`body` is required/);
		assert.match(text(await handleInsrcWorkflowRevise({ ...base, expectedHeadHash: 'h', reason: ' ' }, silent.deps)), /`reason` is required/);
		assert.deepEqual(silent.seen, [], 'nothing reached the daemon');
	} finally { await silent.close(); }

	const answer = { artifactId: 'LLD-1111111111111111-s1', status: 'draft', revision: 3, headHash: 'h2' };
	const ok = await fakeDaemon({ result: answer });
	try {
		const out = await handleInsrcWorkflowRevise({ artifactPath: 'LLD-1111111111111111-s1', body: { chosenAlternative: 'a2' }, reason: 'tighten', expectedHeadHash: 'h1' }, { ...ok.deps, resolveRepo: async () => '/repo' });
		assert.notEqual(out.isError, true);
		assert.deepEqual(JSON.parse(text(out)), answer);
		await handleInsrcWorkflowRevise({ artifactPath: 'docs/x/LLD.md', body: { a: 1 }, citations: [{ id: 'c1' }], reason: 'r', expectedHeadHash: 'h3', repo: '/repo' }, ok.deps);
		assert.deepEqual(ok.seen, [
			{ method: 'workflow.revise', params: { repo: '/repo', artifactPath: '/repo/.insrc/artifacts/LLD-1111111111111111-s1.json', expectedHeadHash: 'h1', body: { chosenAlternative: 'a2' }, reason: 'tighten' } },
			{ method: 'workflow.revise', params: { repo: '/repo', artifactPath: '/repo/docs/x/LLD.md', expectedHeadHash: 'h3', body: { a: 1 }, citations: [{ id: 'c1' }], reason: 'r' } },
		]);
	} finally { await ok.close(); }

	const refused = await fakeDaemon({ result: { error: 'head-changed', detail: 'd', currentHeadHash: 'h9' } });
	try {
		const out = await handleInsrcWorkflowRevise({ artifactPath: 'LLD-1111111111111111-s1', body: { a: 1 }, reason: 'r', expectedHeadHash: 'h1', repo: '/repo' }, refused.deps);
		assert.equal(out.isError, true, 'a structured refusal is an error result');
		assert.equal(JSON.parse(text(out)).error, 'head-changed');
	} finally { await refused.close(); }
});

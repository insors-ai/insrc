/**
 * insrc_workflow_correct (s1 t5): the real MCP tool dispatch (handleWorkflowCorrect in mcp/server.ts) over the actual
 * socket round trip -- a fake in-process daemon stands in for the real one, so this exercises the same
 * serialization boundary a live insrc_workflow_correct call goes through, not just the daemon handler directly.
 *
 * Run: npx tsx --test src/mcp/__tests__/workflow-correct-dispatch.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, createConnection, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rmSync } from 'node:fs';

import { handleWorkflowCorrect } from '../server.js';

const text = (env: { content: { type: 'text'; text: string }[] }): string => env.content[0]!.text;

/** A tiny in-process daemon that answers one JSON-RPC request with `result` or `error`. */
function fakeDaemon(reply: { result: unknown } | { error: string }): { path: string; server: Server; close: () => Promise<void> } {
	const path = join(tmpdir(), `insrc-correct-${process.pid}-${Math.random().toString(36).slice(2, 8)}.sock`);
	try { rmSync(path); } catch { /* ignore */ }
	const server = createServer((socket: Socket) => {
		let buffer = '';
		socket.on('data', (chunk: Buffer) => {
			buffer += chunk.toString();
			const lines = buffer.split('\n');
			buffer = lines.pop() ?? '';
			for (const line of lines) {
				if (!line.trim()) continue;
				const id = (JSON.parse(line) as { id: number }).id;
				socket.write(JSON.stringify({ id, ...reply }) + '\n');
			}
		});
		socket.on('error', () => { /* client vanished */ });
	});
	return {
		path,
		server,
		close: () => new Promise<void>((res) => { server.close(() => { try { rmSync(path); } catch { /* ignore */ } res(); }); }),
	};
}

function listen(server: Server, path: string): Promise<void> {
	return new Promise((res) => server.listen(path, () => res()));
}

test('handleWorkflowCorrect: no artifactPath -> error, no IPC', async () => {
	const out = await handleWorkflowCorrect({ artifactPath: '', expectedHeadHash: 'x' });
	assert.equal(out.isError, true);
	assert.match(text(out), /`artifactPath` is required/);
});

test("code review round 8 finding 1: handleWorkflowCorrect refuses with no expectedHeadHash at all, before making any IPC call", async () => {
	const out = await handleWorkflowCorrect({ artifactPath: '/x/.insrc/artifacts/TASK-abc-s1-t1.json', repo: '/x' } as Parameters<typeof handleWorkflowCorrect>[0]);
	assert.equal(out.isError, true);
	assert.match(text(out), /`expectedHeadHash` is required/);
});

test('handleWorkflowCorrect: the daemon {corrected:{...}} result is relayed verbatim across the real socket round trip', async () => {
	const canned = { corrected: { path: '/x/.insrc/artifacts/TASK-abc-s1-t1.json', priorHash: 'f'.repeat(64), newHash: 'a'.repeat(64), revision: 1 } };
	const daemon = fakeDaemon({ result: canned });
	await listen(daemon.server, daemon.path);
	try {
		const out = await handleWorkflowCorrect(
			{ artifactPath: '/x/.insrc/artifacts/TASK-abc-s1-t1.json', repo: '/x', expectedHeadHash: 'deadbeef' },
			{ connect: () => createConnection(daemon.path) },
		);
		assert.notEqual(out.isError, true);
		assert.deepEqual(JSON.parse(text(out)), canned);
	} finally {
		await daemon.close();
	}
});

test("handleWorkflowCorrect: a daemon-side ArtifactNotFoundError (named in the error text, per workflow-correct.ts's own catch) reaches the tool caller's error text across the real socket round trip", async () => {
	const daemon = fakeDaemon({ error: "workflow.correct: ArtifactNotFoundError: no head for TASK-abc-s9-t1 at /x/.insrc/artifacts/TASK-abc-s9-t1.json" });
	await listen(daemon.server, daemon.path);
	try {
		const out = await handleWorkflowCorrect(
			{ artifactPath: '/x/.insrc/artifacts/TASK-abc-s9-t1.json', repo: '/x', expectedHeadHash: 'deadbeef' },
			{ connect: () => createConnection(daemon.path) },
		);
		assert.equal(out.isError, true);
		assert.match(text(out), /ArtifactNotFoundError/);
	} finally {
		await daemon.close();
	}
});

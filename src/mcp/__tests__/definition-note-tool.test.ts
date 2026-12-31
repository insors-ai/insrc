/**
 * Story e1bfe4a4e63b6e95/s6, task t4: the insrc_definition_note MCP tool. It refuses bad arguments before calling the
 * daemon, forwards a valid note to workflow.proposeDefinitionNote and relays the answer, says that proposing never
 * approves, and appears in the tool-list snapshot and the steering catalog.
 * Run: npm test -- src/mcp/__tests__/definition-note-tool.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createConnection, createServer } from 'node:net';
import type { Server, Socket } from 'node:net';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildInsrcMcpServer, handleInsrcDefinitionNote } from '../server.js';
import { writeRepoSchema } from '../../workflow/artifact-core/repo-schema.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const text = (env: { content: { type: 'text'; text: string }[] }): string => env.content[0]!.text;

async function fakeDaemon(result: unknown): Promise<{ connect: () => Socket; seen: { method: string; params: unknown }[]; close: () => Promise<void> }> {
	const path = join(tmpdir(), `insrc-defnote-tool-${process.pid}-${Math.random().toString(36).slice(2, 8)}.sock`);
	const seen: { method: string; params: unknown }[] = [];
	const server: Server = createServer((socket) => {
		let buffer = '';
		socket.on('data', (chunk: Buffer) => {
			buffer += chunk.toString();
			const lines = buffer.split('\n');
			buffer = lines.pop() ?? '';
			for (const line of lines) {
				if (!line.trim()) continue;
				const req = JSON.parse(line) as { id: number; method: string; params: unknown };
				seen.push({ method: req.method, params: req.params });
				socket.write(JSON.stringify({ id: req.id, result }) + '\n');
			}
		});
		socket.on('error', () => { /* client vanished */ });
	});
	await new Promise<void>((res) => server.listen(path, () => res()));
	return { connect: () => createConnection(path), seen, close: () => new Promise<void>((res) => { server.close(() => { try { rmSync(path); } catch { /* ignore */ } res(); }); }) };
}

const valid = {
	epicHash: 'b4c5d6e7f8a9b0c1',
	target: { kind: 'criterion', storyId: 's1', criterionId: 'ac2' },
	effect: { kind: 'replaced', text: 'Reworded criterion' },
	reason: 'The criterion was ambiguous',
};

test('insrc_definition_note refuses bad arguments before calling the daemon', async () => {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-defnote-tool-repo-'));
	writeRepoSchema(repo, { version: 2 });
	const daemon = await fakeDaemon({ amendmentId: 'AMD-x-1' });
	try {
		const deps = { connect: daemon.connect, resolveRepo: async () => repo };
		const bad: [Record<string, unknown>, RegExp][] = [
			[{ ...valid, epicHash: '' }, /epicHash/],
			[{ ...valid, target: undefined }, /target/],
			[{ ...valid, target: { kind: 'story' } }, /target\.kind/],
			[{ ...valid, target: { kind: 'constraint' } }, /constraintId/],
			[{ ...valid, target: { kind: 'criterion', storyId: 's1' } }, /criterionId/],
			[{ ...valid, effect: { kind: 'dropped' } }, /effect/],
			[{ ...valid, effect: { kind: 'replaced', text: ' ' } }, /text/],
			[{ ...valid, reason: '' }, /reason/],
			[{ ...valid, epicHash: 'not-a-hash' }, /not an Epic hash/],
			[{ ...valid, target: { kind: 'constraint', constraintId: 'k1', storyId: ' ' } }, /storyId/],
			[{ ...valid, decidingRecord: 'some note' }, /decidingRecord/],
			[{ ...valid, repo: '' }, /absolute path/],
			[{ ...valid, repo: 'relative/repo' }, /absolute path/],
		];
		for (const [args, why] of bad) {
			const out = await handleInsrcDefinitionNote(args, deps);
			assert.equal(out.isError, true, JSON.stringify(args));
			assert.match(text(out), why);
		}
		const noRepo = await handleInsrcDefinitionNote(valid, { connect: daemon.connect, resolveRepo: async () => undefined });
		assert.equal(noRepo.isError, true);
		assert.deepEqual(daemon.seen, [], 'no bad call reaches the daemon');
	} finally { await daemon.close(); rmSync(repo, { recursive: true, force: true }); }
});

test('insrc_definition_note forwards a valid note to workflow.proposeDefinitionNote and relays the answer', async () => {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-defnote-tool-repo-'));
	writeRepoSchema(repo, { version: 2 });
	const ok = await fakeDaemon({ amendmentId: 'AMD-b4c5d6e7f8a9b0c1-1' });
	const refused = await fakeDaemon({ error: 'definition-target-absent', detail: 'criterion ac2 is not in Story s1' });
	try {
		const out = await handleInsrcDefinitionNote({ ...valid, decidingRecord: 'DEF-b4c5d6e7f8a9b0c1' }, { connect: ok.connect, resolveRepo: async () => repo });
		assert.ok(!out.isError, text(out));
		assert.deepEqual(JSON.parse(text(out)), { amendmentId: 'AMD-b4c5d6e7f8a9b0c1-1' });
		assert.deepEqual(ok.seen, [{ method: 'workflow.proposeDefinitionNote', params: { repo, ...valid, decidingRecord: 'DEF-b4c5d6e7f8a9b0c1' } }]);
		const no = await handleInsrcDefinitionNote(valid, { connect: refused.connect, resolveRepo: async () => repo });
		assert.equal(no.isError, true);
		assert.equal((JSON.parse(text(no)) as { error: string }).error, 'definition-target-absent');
	} finally { await ok.close(); await refused.close(); rmSync(repo, { recursive: true, force: true }); }
});

test('insrc_definition_note says proposing never approves and names insrc_present and insrc_workflow_approve', async () => {
	const server = buildInsrcMcpServer();
	const [a, b] = InMemoryTransport.createLinkedPair();
	await server.connect(a);
	const client = new Client({ name: 'defnote', version: '0' });
	await client.connect(b);
	try {
		const { tools } = await client.listTools();
		const tool = tools.find(t => t.name === 'insrc_definition_note');
		assert.ok(tool, 'registered');
		assert.match(tool.description ?? '', /NEVER approves/);
		assert.match(tool.description ?? '', /insrc_present/);
		assert.match(tool.description ?? '', /insrc_workflow_approve/);
		const golden = JSON.parse(readFileSync(join(HERE, 'fixtures', 'tool-surface.golden.json'), 'utf8')) as { name: string; description: string }[];
		assert.deepEqual(golden.find(t => t.name === 'insrc_definition_note'), { name: tool.name, title: tool.title, description: tool.description, inputSchema: tool.inputSchema });
	} finally { await client.close(); await server.close(); }
});

test('insrc_definition_note has a steering catalog row in the steering block, CLAUDE.md and AGENTS.md', () => {
	for (const file of [join(HERE, '../../prompts/steering-block.md'), join(HERE, '../../../CLAUDE.md'), join(HERE, '../../../AGENTS.md')]) {
		const row = readFileSync(file, 'utf8').split('\n').find(l => l.startsWith('| `insrc_definition_note` |'));
		assert.ok(row, `${file} has the row`);
		assert.match(row, /never approves/);
		assert.match(row, /insrc_present/);
		assert.match(row, /insrc_workflow_approve/);
	}
});

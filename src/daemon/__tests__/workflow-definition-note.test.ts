/**
 * Story e1bfe4a4e63b6e95/s6, task t4: the workflow.proposeDefinitionNote daemon call. It sits behind the repo gate, forwards
 * each coded refusal of proposeDefinitionAmendment, and writes a pending AMD that insrc_present lists as presented.
 * Real store in a temporary home, like repo-gate-dispatch.test.ts.
 * Run: npm test -- src/daemon/__tests__/workflow-definition-note.test.ts
 */

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createConnection, createServer } from 'node:net';
import type { Server, Socket } from 'node:net';
import { mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HOME = mkdtempSync(join(tmpdir(), 'insrc-defnote-home-'));
process.env['HOME'] = HOME;

const { closeGraphStore, declareLiveStoreOwner } = await import('../../db/graph/store.js');
const { closeLanceConn } = await import('../../db/lance/conn.js');
const { getDb } = await import('../../db/client.js');
const { addRepo } = await import('../../db/repos.js');
const { buildHandlerRuntime } = await import('../handler-runtime.js');
const { FILE_MODIFYING_METHODS } = await import('../repo-call-gate.js');
const { RPC_AUDIT } = await import('../repo-call-audit.js');
const { methodClasses } = await import('../threads/method-class.js');
const { handleWorkflowPending } = await import('../../workflow/pending.js');
const { writeRepoSchema } = await import('../../workflow/artifact-core/repo-schema.js');
const { readAmendment } = await import('../../workflow/amendments/store.js');
const { seedDefineRepo } = await import('../../workflow/amendments/__tests__/define-fixture.js');
const { handleInsrcPresent } = await import('../../mcp/server.js');
await import('../../workflow/__tests__/helpers/converted-repos.js');

const HASH = 'b4c5d6e7f8a9b0c1';
let repo: string;
const unregistered = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-defnote-unregistered-')));
let runtime: ReturnType<typeof buildHandlerRuntime>;
type Call = (p: unknown) => Promise<Record<string, unknown>>;
const call = (): Call => runtime.rpcHandlers['workflow.proposeDefinitionNote'] as Call;
const amdFiles = (r: string): string[] => readdirSync(join(r, '.insrc', 'artifacts')).filter(n => n.startsWith('AMD-'));
const note = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
	repo, epicHash: HASH,
	target: { kind: 'criterion', storyId: 's1', criterionId: 'ac2' },
	effect: { kind: 'replaced', text: 'Reworded criterion' },
	reason: 'The criterion was ambiguous',
	...extra,
});

before(async () => {
	declareLiveStoreOwner();
	repo = realpathSync(seedDefineRepo(HASH, true));
	writeRepoSchema(repo, { version: 2 });
	const db = await getDb();
	await addRepo(db, { path: repo, name: 'defnote', addedAt: '2026-12-29T00:00:00.000Z', status: 'ready' });
	runtime = buildHandlerRuntime({
		db, configStore: {} as never, queue: { enqueue: () => {}, codeIndexWorkFor: () => ({ inFlight: false, pending: 0 }) } as never, indexer: {} as never,
		startedAt: Date.now(), shutdown: () => {}, attachedClients: () => [], understandingService: () => undefined,
	});
});
after(async () => {
	await closeGraphStore(); await closeLanceConn();
	rmSync(HOME, { recursive: true, force: true }); rmSync(repo, { recursive: true, force: true }); rmSync(unregistered, { recursive: true, force: true });
});

test('workflow.proposeDefinitionNote is registered, audited as modifying and refuses a missing or unregistered repo', async () => {
	const row = RPC_AUDIT['workflow.proposeDefinitionNote'];
	assert.deepEqual({ kind: row?.kind, repoParam: row?.repoParam, pathParams: row?.pathParams }, { kind: 'modifying', repoParam: 'repo', pathParams: [] });
	assert.ok('workflow.proposeDefinitionNote' in FILE_MODIFYING_METHODS, 'behind the repo gate');
	assert.equal(methodClasses.classOf('workflow.proposeDefinitionNote'), 'session');
	const missing = await call()({ ...note(), repo: undefined });
	assert.equal(missing['code'], 'repo-missing');
	const notRegistered = await call()({ ...note(), repo: unregistered });
	assert.equal(notRegistered['code'], 'repo-not-registered');
	assert.deepEqual(amdFiles(repo), [], 'no refusal writes an AMD');
});

test('workflow.proposeDefinitionNote forwards each coded refusal and writes nothing', async () => {
	const absent = await call()(note({ target: { kind: 'criterion', storyId: 's1', criterionId: 'ac9' } }));
	assert.equal(absent['error'], 'definition-target-absent');
	assert.match(String(absent['detail']), /ac9/);
	const noDef = await call()(note({ epicHash: 'c0ffeec0ffeec0ff' }));
	assert.equal(noDef['error'], 'definition-not-approved');
	const badTarget = await call()(note({ target: { kind: 'story' } }));
	assert.equal(badTarget['error'], 'invalid-definition-note');
	const badEffect = await call()(note({ effect: 'retire' }));
	assert.equal(badEffect['error'], 'invalid-definition-note');
	const blankReason = await call()(note({ reason: '  ' }));
	assert.equal(blankReason['error'], 'invalid-definition-note');
	assert.deepEqual(amdFiles(repo), []);
});

/** A daemon stand-in for insrc_present's pending read: answers workflow.pending with the real pending list. */
async function pendingDaemon(): Promise<{ connect: () => Socket; close: () => Promise<void> }> {
	const path = join(tmpdir(), `insrc-defnote-${process.pid}-${Math.random().toString(36).slice(2, 8)}.sock`);
	const server: Server = createServer((socket) => {
		let buffer = '';
		socket.on('data', (chunk: Buffer) => {
			buffer += chunk.toString();
			const lines = buffer.split('\n');
			buffer = lines.pop() ?? '';
			for (const line of lines) {
				if (!line.trim()) continue;
				const req = JSON.parse(line) as { id: number; method: string };
				const result = req.method === 'workflow.pending' ? handleWorkflowPending({ repo }, undefined) : { error: `unexpected ${req.method}` };
				socket.write(JSON.stringify({ id: req.id, result }) + '\n');
			}
		});
		socket.on('error', () => { /* client vanished */ });
	});
	await new Promise<void>((res) => server.listen(path, () => res()));
	return { connect: () => createConnection(path), close: () => new Promise<void>((res) => { server.close(() => { try { rmSync(path); } catch { /* ignore */ } res(); }); }) };
}

test('workflow.proposeDefinitionNote writes one pending AMD that insrc_present lists as presented', async () => {
	const out = await call()(note({ decidingRecord: `DEF-${HASH}` }));
	const id = out['amendmentId'];
	assert.equal(typeof id, 'string', JSON.stringify(out));
	assert.deepEqual(amdFiles(repo).filter(n => n.endsWith('.json')), [`${String(id)}.json`]);
	const rec = readAmendment(repo, String(id));
	assert.equal(rec.status, 'pending', 'proposing never approves');
	assert.equal(rec.amendment.type, 'definition.supersede');
	assert.equal(rec.hldBaseRunId, '');
	const daemon = await pendingDaemon();
	try {
		const presented = await handleInsrcPresent({ documents: [String(id)] }, { connect: daemon.connect, resolveRepo: async () => repo });
		assert.ok(!presented.isError, presented.content[0]!.text);
		const answer = JSON.parse(presented.content[0]!.text) as { presented: string[]; notPending: string[] };
		assert.deepEqual(answer.presented, [id]);
		assert.deepEqual(answer.notPending, []);
	} finally { await daemon.close(); }
});

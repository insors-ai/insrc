/**
 * Tests for the insrc_present tool handler (handleInsrcPresent): the controller declares
 * the documents a turn presents, and the tool answers which are pending and openable.
 * The daemon is a tiny in-process socket server answering `workflow.pending`.
 *
 * Run: npx tsx --test src/mcp/__tests__/present-dispatch.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, createConnection, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rmSync } from 'node:fs';

import { handleInsrcPresent, handleInsrcWorkflowAckDrift, PRESENT_MAX_DOCUMENTS } from '../server.js';
import { handleWorkflowPending } from '../../workflow/pending.js';
import { proposeAmendment, approveAmendment, rejectAmendment } from '../../workflow/amendments/store.js';
import { mkAmendmentRepo } from '../../workflow/amendments/__tests__/epic-head.js';
import { writeRepoSchema } from '../../workflow/artifact-core/repo-schema.js';

const text = (env: { content: { type: 'text'; text: string }[] }): string => env.content[0]!.text;

/** A daemon stand-in that records the requests and answers each with `result`. */
async function fakeDaemon(result: unknown): Promise<{ connect: () => Socket; seen: { method: string; params: unknown }[]; close: () => Promise<void> }> {
	const path = join(tmpdir(), `insrc-present-${process.pid}-${Math.random().toString(36).slice(2, 8)}.sock`);
	try { rmSync(path); } catch { /* ignore */ }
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
	return {
		connect: () => createConnection(path),
		seen,
		close: () => new Promise<void>((res) => { server.close(() => { try { rmSync(path); } catch { /* ignore */ } res(); }); }),
	};
}

const PENDING = {
	artifacts: [
		{ artifactId: 'LLD-abc-s5', kind: 'LLD', title: 'lld', mdPath: '/repo/docs/standalone/x/S005/LLD.md', openQuestionCount: 0, state: 'pending' },
		{ artifactId: 'BUILD-abc-S001', kind: 'BUILD', title: 'build', mdPath: '', openQuestionCount: 0, state: 'pending' },
	],
};
const repoIs = (r: string) => async () => r;

test('writer-created AMD heads are presented only while their lifecycle is pending', async () => {
	const hash = '9b56cf09824e7110';
	const repo = mkAmendmentRepo(hash);
	try {
		writeRepoSchema(repo, { version: 2 });
		const ids = [1, 2, 3].map(n => `AMD-${hash}-${n}`);
		for (const id of ids) {
			await proposeAmendment(repo, {
				id, epicHash: hash, epicSlug: 'pending-amendments', hldBaseRunId: 'base-1',
				amendment: { type: 'sharedContract.fieldAdd', contractId: 'sc1', breaking: false,
					field: { name: 'sortBy', type: 'string', optional: true, purpose: 'Sort order' } },
				rationale: 'Exercise the real amendment writer and pending reader together.', citations: [],
				proposedBy: { workflow: 'design.story', runId: 'lld-1', storyId: 's1', stepId: 's4' },
				proposedAt: '2026-11-23T00:00:00Z', status: 'pending',
			});
		}
		// Decisions affect only this disposable fixture, never workspace artifacts.
		await approveAmendment(repo, ids[1]!, 'test-reviewer');
		await rejectAmendment(repo, ids[2]!, 'Fixture rejection');
		const pending = handleWorkflowPending({ repo }, undefined);
		assert.ok('artifacts' in pending);
		assert.deepEqual(pending.artifacts.filter(a => a.kind === 'AMD').map(a => [a.artifactId, a.mdPath]), [[ids[0], '']]);
		const daemon = await fakeDaemon(pending);
		try {
			const result = await handleInsrcPresent({ documents: ids }, { connect: daemon.connect, resolveRepo: repoIs(repo) });
			assert.ok(!result.isError, text(result));
			const amdHash = pending.artifacts.find(a => a.artifactId === ids[0])?.headHash;
			assert.ok(amdHash, 'the pending AMD carries the digest of its head file');
			assert.deepEqual(JSON.parse(text(result)), { presented: [ids[0]], notPending: ids.slice(1), headDigests: { [ids[0]!]: amdHash } });
		} finally { await daemon.close(); }
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test("insrc_present answers presented and notPending against the daemon's pending list and rejects an empty or oversized list", async () => {
	const daemon = await fakeDaemon(PENDING);
	try {
		const deps = { connect: daemon.connect, resolveRepo: repoIs('/repo') };
		// An id (story part in another case) and a repo-relative path are both presented, in the order given.
		const ok = await handleInsrcPresent({ documents: ['LLD-ABC-S5', 'docs/standalone/x/S005/LLD.md', 'LLD-nope-S001'] }, deps);
		assert.ok(!ok.isError, text(ok));
		assert.deepEqual(JSON.parse(text(ok)), { presented: ['LLD-ABC-S5', 'docs/standalone/x/S005/LLD.md'], notPending: ['LLD-nope-S001'] });
		assert.deepEqual(daemon.seen[0], { method: 'workflow.pending', params: { repo: '/repo' } });
		// A name given twice is answered once.
		const twice = await handleInsrcPresent({ documents: ['LLD-abc-s5', 'LLD-abc-s5'] }, deps);
		assert.deepEqual(JSON.parse(text(twice)), { presented: ['LLD-abc-s5'], notPending: [] });

		const before = daemon.seen.length;
		const empty = await handleInsrcPresent({ documents: [] }, deps);
		assert.equal(empty.isError, true);
		assert.match(text(empty), /one to 20 non-empty strings/);
		const tooMany = await handleInsrcPresent({ documents: Array.from({ length: PRESENT_MAX_DOCUMENTS + 1 }, (_, i) => `LLD-${i}`) }, deps);
		assert.equal(tooMany.isError, true);
		const nonString = await handleInsrcPresent({ documents: ['LLD-abc-s5', 7 as unknown as string] }, deps);
		assert.equal(nonString.isError, true);
		const blank = await handleInsrcPresent({ documents: [''] }, deps);
		assert.equal(blank.isError, true);
		assert.equal(daemon.seen.length, before, 'a rejected list never reaches the daemon');
	} finally { await daemon.close(); }
});

test('insrc_present with a resolver that finds no repo answers an error and presents nothing', async () => {
	const daemon = await fakeDaemon(PENDING);
	try {
		const out = await handleInsrcPresent({ documents: ['LLD-abc-s5'] }, { connect: daemon.connect, resolveRepo: async () => undefined });
		assert.equal(out.isError, true);
		assert.match(text(out), /no repo/);
		assert.ok(!text(out).includes('presented'));
		assert.equal(daemon.seen.length, 0, 'no pending list is read without a repo');
	} finally { await daemon.close(); }
});

test('ISSUE-6dbf14435972af7a: a pending record with no document file is presented BY ID (the pane opens it through the evidence read)', async () => {
	// The tool side: BUILD-abc-S001 is pending but has no .md (an empty mdPath) — it is still
	// presentable by its artifact id, which is how the review pane opens document-less records.
	const daemon = await fakeDaemon(PENDING);
	try {
		const out = await handleInsrcPresent({ documents: ['BUILD-abc-S001'] }, { connect: daemon.connect, resolveRepo: repoIs('/repo') });
		assert.deepEqual(JSON.parse(text(out)), { presented: ['BUILD-abc-S001'], notPending: [] });
	} finally { await daemon.close(); }
});

test('insrc_present: a daemon error or an unreachable daemon is answered as an error, never as presented', async () => {
	const failing = await fakeDaemon({ error: 'workflow.pending: `repo` is required' });
	try {
		const out = await handleInsrcPresent({ documents: ['LLD-abc-s5'] }, { connect: failing.connect, resolveRepo: repoIs('/repo') });
		assert.equal(out.isError, true);
		assert.match(text(out), /repo.*required/);
	} finally { await failing.close(); }
	const down = await handleInsrcPresent({ documents: ['LLD-abc-s5'] }, {
		connect: () => createConnection(join(tmpdir(), 'insrc-present-no-such.sock')),
		resolveRepo: repoIs('/repo'),
	});
	assert.equal(down.isError, true);
	assert.match(text(down), /daemon is not running/);
});

// Shared vector: vscode-plugin/src/chat/__tests__/review-presenter.test.ts applies the same rule
// to the same two pending documents (a name that matches more than one is ambiguous, never guessed).
test('a name that matches more than one pending document is not presented, and a full repo-relative path or an id is', async () => {
	const daemon = await fakeDaemon({
		artifacts: [
			{ artifactId: 'PLAN-aaa-S001', kind: 'PLAN', title: 'a', mdPath: '/repo/docs/standalone/a/S001/PLAN.md', openQuestionCount: 0, state: 'pending' },
			{ artifactId: 'PLAN-bbb-S001', kind: 'PLAN', title: 'b', mdPath: '/repo/docs/standalone/b/S001/PLAN.md', openQuestionCount: 0, state: 'pending' },
		],
	});
	try {
		const out = await handleInsrcPresent(
			{ documents: ['PLAN.md', 'S001/PLAN.md', 'docs/standalone/a/S001/PLAN.md', 'plan-bbb-s001'] },
			{ connect: daemon.connect, resolveRepo: repoIs('/repo') },
		);
		assert.deepEqual(JSON.parse(text(out)), {
			presented: ['docs/standalone/a/S001/PLAN.md', 'plan-bbb-s001'],
			notPending: ['PLAN.md', 'S001/PLAN.md'],
		});
	} finally { await daemon.close(); }
});

/** A daemon stand-in that answers each method with its own canned result (default: an empty pending list / no
 *  presentable names), for exercising insrc_present's fallback to workflow.correctionPresentable distinctly
 *  from its primary workflow.pending lookup (code review finding 1: a TASK, or an already-approved artifact,
 *  insrc_present's pending list can never recognize, but a correction target legitimately needs to open). */
async function fakeDaemonByMethod(byMethod: Record<string, unknown>): Promise<{ connect: () => Socket; seen: string[]; close: () => Promise<void> }> {
	const path = join(tmpdir(), `insrc-present-method-${process.pid}-${Math.random().toString(36).slice(2, 8)}.sock`);
	try { rmSync(path); } catch { /* ignore */ }
	const seen: string[] = [];
	const server: Server = createServer((socket) => {
		let buffer = '';
		socket.on('data', (chunk: Buffer) => {
			buffer += chunk.toString();
			const lines = buffer.split('\n');
			buffer = lines.pop() ?? '';
			for (const line of lines) {
				if (!line.trim()) continue;
				const req = JSON.parse(line) as { id: number; method: string };
				seen.push(req.method);
				socket.write(JSON.stringify({ id: req.id, result: byMethod[req.method] ?? { artifacts: [] } }) + '\n');
			}
		});
		socket.on('error', () => { /* client vanished */ });
	});
	await new Promise<void>((res) => server.listen(path, () => res()));
	return {
		connect: () => createConnection(path),
		seen,
		close: () => new Promise<void>((res) => { server.close(() => { try { rmSync(path); } catch { /* ignore */ } res(); }); }),
	};
}

test('insrc_present falls back to workflow.correctionPresentable for a name the pending list does not recognize (a TASK, or an already-approved head)', async () => {
	const daemon = await fakeDaemonByMethod({
		'workflow.pending': { artifacts: [] },
		'workflow.correctionPresentable': { presentable: [{ requestedName: 'TASK-abc-s1-t1', artifactId: 'TASK-abc-s1-t1', mdPath: '', headHash: 'deadbeef', description: '', body: {}, citations: [] }] },
	});
	try {
		const out = await handleInsrcPresent(
			{ documents: ['TASK-abc-s1-t1', 'TASK-abc-s1-t9'] },
			{ connect: daemon.connect, resolveRepo: repoIs('/repo') },
		);
		// code review round 4 finding 3: a name resolved only through the correction fallback also returns
		// its headHash, so the caller can bind the eventual insrc_workflow_correct call back to this preview.
		assert.deepEqual(JSON.parse(text(out)), {
			presented: ['TASK-abc-s1-t1'], notPending: ['TASK-abc-s1-t9'],
			correctionDigests: { 'TASK-abc-s1-t1': 'deadbeef' },
			correctionContent: { 'TASK-abc-s1-t1': { description: '', body: {}, citations: [] } },
		});
		// the name still unresolved (TASK-abc-s1-t9) is also checked as an approved revisable record (Story e1bfe4a4 s2)
		assert.deepEqual(daemon.seen, ['workflow.pending', 'workflow.correctionPresentable', 'workflow.revisionPresentable']);
	} finally { await daemon.close(); }
});

test("code review round 7 finding 1: the correction fallback's answer also carries correctionContent (description/body/citations), the SAME read the digest covers, so the controller can present a summary bound to exactly what the eventual correction call will certify -- never a separate read of its own", async () => {
	const daemon = await fakeDaemonByMethod({
		'workflow.pending': { artifacts: [] },
		'workflow.correctionPresentable': {
			presentable: [{
				requestedName: 'TASK-abc-s1-t1', artifactId: 'TASK-abc-s1-t1', mdPath: '', headHash: 'deadbeef',
				description: 'redrafted task', body: { title: 'redrafted' }, citations: ['TASK-abc-s1-t1#2'],
			}],
		},
	});
	try {
		const out = await handleInsrcPresent(
			{ documents: ['TASK-abc-s1-t1'] },
			{ connect: daemon.connect, resolveRepo: repoIs('/repo') },
		);
		assert.deepEqual(JSON.parse(text(out)), {
			presented: ['TASK-abc-s1-t1'], notPending: [],
			correctionDigests: { 'TASK-abc-s1-t1': 'deadbeef' },
			correctionContent: { 'TASK-abc-s1-t1': { description: 'redrafted task', body: { title: 'redrafted' }, citations: ['TASK-abc-s1-t1#2'] } },
		});
	} finally { await daemon.close(); }
});

test("insrc_present checks correction eligibility for EVERY name (code review round 5 finding 3), even one the pending list already presents, but a name correction does not resolve still opens through the ordinary pending match", async () => {
	const daemon = await fakeDaemonByMethod({ 'workflow.pending': PENDING, 'workflow.correctionPresentable': { presentable: [] } });
	try {
		const out = await handleInsrcPresent({ documents: ['LLD-abc-s5'] }, { connect: daemon.connect, resolveRepo: repoIs('/repo') });
		assert.deepEqual(JSON.parse(text(out)), { presented: ['LLD-abc-s5'], notPending: [] });
		assert.deepEqual(daemon.seen, ['workflow.pending', 'workflow.correctionPresentable']);
	} finally { await daemon.close(); }
});

test('insrc_present: a name BOTH on the ordinary pending list AND genuinely hash-mismatched is presented with a correctionDigests entry -- the correction answer wins, consistent with the VS Code presenter (code review round 5 finding 3)', async () => {
	const daemon = await fakeDaemonByMethod({
		'workflow.pending': PENDING, // LLD-abc-s5 is on the ordinary list too
		'workflow.correctionPresentable': { presentable: [{ requestedName: 'LLD-abc-s5', artifactId: 'LLD-abc-s5', mdPath: '', headHash: 'deadbeef', description: '', body: {}, citations: [] }] },
	});
	try {
		const out = await handleInsrcPresent({ documents: ['LLD-abc-s5'] }, { connect: daemon.connect, resolveRepo: repoIs('/repo') });
		assert.deepEqual(JSON.parse(text(out)), {
			presented: ['LLD-abc-s5'], notPending: [],
			correctionDigests: { 'LLD-abc-s5': 'deadbeef' },
			correctionContent: { 'LLD-abc-s5': { description: '', body: {}, citations: [] } },
		});
	} finally { await daemon.close(); }
});

test('insrc_present: headDigests present for pending and deferred entries, absent when the daemon sends no headHash', async () => {
	const withDigests = {
		artifacts: [
			{ artifactId: 'LLD-abc-s5', kind: 'LLD', title: 'lld', mdPath: '/repo/docs/standalone/x/S005/LLD.md', openQuestionCount: 0, state: 'pending', headHash: 'aaaa' },
			{ artifactId: 'ISSUE-1111111111111111', kind: 'ISSUE', title: 'deferred', mdPath: '', openQuestionCount: 0, state: 'pending', headHash: 'bbbb', deferred: true },
		],
	};
	const daemon = await fakeDaemonByMethod({ 'workflow.pending': withDigests, 'workflow.correctionPresentable': { presentable: [] } });
	try {
		const out = await handleInsrcPresent(
			{ documents: ['LLD-abc-s5', 'ISSUE-1111111111111111', 'PLAN-abc-s9'] },
			{ connect: daemon.connect, resolveRepo: repoIs('/repo') },
		);
		assert.deepEqual(JSON.parse(text(out)), {
			presented: ['LLD-abc-s5', 'ISSUE-1111111111111111'], notPending: ['PLAN-abc-s9'],
			headDigests: { 'LLD-abc-s5': 'aaaa', 'ISSUE-1111111111111111': 'bbbb' },
		});
	} finally { await daemon.close(); }

	const older = await fakeDaemonByMethod({ 'workflow.pending': PENDING, 'workflow.correctionPresentable': { presentable: [] } });
	try {
		const out = await handleInsrcPresent({ documents: ['LLD-abc-s5'] }, { connect: older.connect, resolveRepo: repoIs('/repo') });
		assert.deepEqual(JSON.parse(text(out)), { presented: ['LLD-abc-s5'], notPending: [] }, 'no headHash from the daemon: no headDigests map');
	} finally { await older.close(); }
});

test('insrc_present (Story e1bfe4a4 s2): an approved record insrc_workflow_revise accepts is listed as revisable with revisionDigests and revisionContent, never as presented; an unresolved name stays notPending', async () => {
	const content = { artifactId: 'DEF-abc', status: 'approved', description: 'the define', body: { problem: 'p', stories: [] }, citations: ['c1'] };
	const daemon = await fakeDaemonByMethod({
		'workflow.pending': PENDING,
		'workflow.correctionPresentable': { presentable: [] },
		'workflow.revisionPresentable': { presentable: [{ requestedName: 'DEF-abc', headHash: 'cafe', ...content }] },
	});
	try {
		const out = await handleInsrcPresent({ documents: ['LLD-abc-s5', 'DEF-abc', 'PLAN-abc-s9'] }, { connect: daemon.connect, resolveRepo: repoIs('/repo') });
		assert.deepEqual(JSON.parse(text(out)), {
			presented: ['LLD-abc-s5'], notPending: ['PLAN-abc-s9'],
			revisable: ['DEF-abc'],
			revisionDigests: { 'DEF-abc': 'cafe' },
			revisionContent: { 'DEF-abc': content },
		});
		assert.deepEqual(daemon.seen, ['workflow.pending', 'workflow.correctionPresentable', 'workflow.revisionPresentable'], 'only the names left unresolved are sent to the revision check');
	} finally { await daemon.close(); }

	const none = await fakeDaemonByMethod({ 'workflow.pending': PENDING, 'workflow.correctionPresentable': { presentable: [] } });
	try {
		const out = await handleInsrcPresent({ documents: ['LLD-abc-s5'] }, { connect: none.connect, resolveRepo: repoIs('/repo') });
		assert.deepEqual(JSON.parse(text(out)), { presented: ['LLD-abc-s5'], notPending: [] }, 'nothing left unresolved: no revision check, no revisable fields');
		assert.deepEqual(none.seen, ['workflow.pending', 'workflow.correctionPresentable']);
	} finally { await none.close(); }

	const proto = await fakeDaemonByMethod({ 'workflow.pending': PENDING, 'workflow.correctionPresentable': { presentable: [] }, 'workflow.revisionPresentable': { presentable: [] } });
	try {
		const out = await handleInsrcPresent({ documents: ['constructor', 'toString', '__proto__'] }, { connect: proto.connect, resolveRepo: repoIs('/repo') });
		assert.deepEqual(JSON.parse(text(out)), { presented: [], notPending: ['constructor', 'toString', '__proto__'] }, 'a name matching an inherited object member is never revisable');
	} finally { await proto.close(); }
});

test('insrc_present (Story e1bfe4a4 s3): drift map for presented and revisable names; a flagged completed record is acknowledgeable with driftDigests, never revisable', async () => {
	const flagP = { causedBy: { artifactId: 'BUILD-abc-s2', kind: 'build-deviation', revision: 2 }, since: '2026-12-28T00:00:00.000Z' };
	const flagR = { causedBy: { artifactId: 'AMD-abc-1', kind: 'amendment', revision: 1 }, since: '2026-12-28T00:00:01.000Z', quote: 'q' };
	const flagC = { causedBy: { artifactId: 'ISSUE-def', kind: 'bugfix', revision: 1 }, since: '2026-12-28T00:00:02.000Z' };
	const content = { artifactId: 'LLD-abc-s1', status: 'approved', description: 'd', body: {}, citations: [] };
	const daemon = await fakeDaemonByMethod({
		'workflow.pending': { artifacts: [
			{ artifactId: 'LLD-abc-s5', kind: 'LLD', title: 'lld', mdPath: '/repo/docs/x/S005/LLD.md', openQuestionCount: 0, state: 'pending', headHash: 'p5', drift: flagP },
			{ artifactId: 'LLD-abc-s6', kind: 'LLD', title: 'lld', mdPath: '/repo/docs/x/S006/LLD.md', openQuestionCount: 0, state: 'pending', headHash: 'p6' },
		] },
		'workflow.correctionPresentable': { presentable: [] },
		'workflow.revisionPresentable': { presentable: [
			{ requestedName: 'LLD-abc-s1', headHash: 'r1', ...content, drift: flagR },
			{ requestedName: 'LLD-abc-s2', headHash: 'c2', ...content, artifactId: 'LLD-abc-s2', status: 'completed', drift: flagC, revisable: false },
		] },
	});
	try {
		const out = await handleInsrcPresent({ documents: ['LLD-abc-s5', 'LLD-abc-s6', 'LLD-abc-s1', 'LLD-abc-s2', 'PLAN-abc-s9'] }, { connect: daemon.connect, resolveRepo: repoIs('/repo') });
		const r = JSON.parse(text(out)) as Record<string, unknown>;
		assert.deepEqual(r['presented'], ['LLD-abc-s5', 'LLD-abc-s6']);
		assert.deepEqual(r['revisable'], ['LLD-abc-s1']);
		assert.deepEqual(r['acknowledgeable'], ['LLD-abc-s2']);
		assert.deepEqual(r['notPending'], ['PLAN-abc-s9']);
		assert.deepEqual(r['driftDigests'], { 'LLD-abc-s2': 'c2' });
		assert.equal(Object.hasOwn(r['revisionDigests'] as object, 'LLD-abc-s2'), false, 'a completed record never gets a revision digest');
		assert.deepEqual(r['drift'], { 'LLD-abc-s5': flagP, 'LLD-abc-s1': flagR, 'LLD-abc-s2': flagC }, 'unflagged names carry no drift entry');
	} finally { await daemon.close(); }

	// with no flags anywhere the answer gains no drift fields
	const plain = await fakeDaemonByMethod({ 'workflow.pending': PENDING, 'workflow.correctionPresentable': { presentable: [] } });
	try {
		const r = JSON.parse(text(await handleInsrcPresent({ documents: ['LLD-abc-s5'] }, { connect: plain.connect, resolveRepo: repoIs('/repo') }))) as Record<string, unknown>;
		assert.equal('drift' in r, false);
		assert.equal('acknowledgeable' in r, false);
	} finally { await plain.close(); }
});

test('insrc_workflow_ack_drift: a missing digest or blank reason is refused without calling the daemon; otherwise the answer is relayed', async () => {
	const silent = await fakeDaemonByMethod({});
	try {
		const deps = { connect: silent.connect, resolveRepo: repoIs('/repo') };
		const base = { artifactPath: 'LLD-1111111111111111-s1', reason: 'accepted', expectedHeadHash: 'h' };
		const noDigest = await handleInsrcWorkflowAckDrift({ ...base, expectedHeadHash: undefined }, deps);
		assert.equal(noDigest.isError, true);
		assert.match(text(noDigest), /^insrc_workflow_ack_drift: `expectedHeadHash` is required/);
		for (const reason of [undefined, '', '   ']) {
			const out = await handleInsrcWorkflowAckDrift({ ...base, reason }, deps);
			assert.equal(out.isError, true);
			assert.match(text(out), /`reason` is required/);
		}
		assert.equal((await handleInsrcWorkflowAckDrift({ ...base, artifactPath: '' }, deps)).isError, true);
		assert.deepEqual(silent.seen, [], 'nothing reached the daemon');
	} finally { await silent.close(); }

	const resolution = { flaggedArtifactId: 'LLD-1111111111111111-s1', resolution: 'acknowledged', reason: 'accepted', resolvedAt: 't', status: 'approved' };
	const ok = await fakeDaemonByMethod({ 'workflow.ackDrift': resolution });
	try {
		const out = await handleInsrcWorkflowAckDrift({ artifactPath: 'LLD-1111111111111111-s1', reason: 'accepted', expectedHeadHash: 'h1' }, { connect: ok.connect, resolveRepo: repoIs('/repo') });
		assert.equal(out.isError, undefined);
		assert.deepEqual(JSON.parse(text(out)), resolution);
		assert.deepEqual(ok.seen, ['workflow.ackDrift']);
	} finally { await ok.close(); }

	const refused = await fakeDaemonByMethod({ 'workflow.ackDrift': { error: 'not-flagged', detail: 'no flag' } });
	try {
		const out = await handleInsrcWorkflowAckDrift({ artifactPath: 'LLD-1111111111111111-s1', reason: 'r', expectedHeadHash: 'h1' }, { connect: refused.connect, resolveRepo: repoIs('/repo') });
		assert.equal(out.isError, true, 'a refusal is an error result');
		assert.equal((JSON.parse(text(out)) as { error: string }).error, 'not-flagged');
	} finally { await refused.close(); }
});

test('insrc_present (Story e1bfe4a4 s3): a flagged record presented through the correction path keeps its drift entry', async () => {
	const flag = { causedBy: { artifactId: 'AMD-abc-1', kind: 'amendment', revision: 1 }, since: '2026-12-28T00:00:00.000Z' };
	const daemon = await fakeDaemonByMethod({
		'workflow.pending': PENDING,
		'workflow.correctionPresentable': { presentable: [
			{ requestedName: 'LLD-abc-s7', artifactId: 'LLD-abc-s7', mdPath: '', headHash: 'm7', description: 'd', body: {}, citations: [], drift: flag },
			{ requestedName: 'LLD-abc-s8', artifactId: 'LLD-abc-s8', mdPath: '', headHash: 'm8', description: 'd', body: {}, citations: [] },
		] },
	});
	try {
		const r = JSON.parse(text(await handleInsrcPresent({ documents: ['LLD-abc-s7', 'LLD-abc-s8'] }, { connect: daemon.connect, resolveRepo: repoIs('/repo') }))) as Record<string, unknown>;
		assert.deepEqual(r['presented'], ['LLD-abc-s7', 'LLD-abc-s8']);
		assert.deepEqual(r['drift'], { 'LLD-abc-s7': flag }, 'the unflagged correction target carries no drift entry');
	} finally { await daemon.close(); }
});

test('insrc_present (ISSUE-e6fe1bd40fa2d434): an open Epic or Story unit record is listed as endable with endableDigests and endableContent, never as presented, revisable or notPending', async () => {
	const daemon = await fakeDaemonByMethod({
		'workflow.pending': PENDING,
		'workflow.correctionPresentable': { presentable: [] },
		'workflow.revisionPresentable': { presentable: [{ requestedName: 'EPIC-abc', artifactId: 'EPIC-abc', headHash: 'beef', status: 'draft', description: 'an empty epic', body: {}, citations: [], endOnly: true }] },
	});
	try {
		const out = await handleInsrcPresent({ documents: ['LLD-abc-s5', 'EPIC-abc', 'PLAN-abc-s9'] }, { connect: daemon.connect, resolveRepo: repoIs('/repo') });
		assert.deepEqual(JSON.parse(text(out)), {
			presented: ['LLD-abc-s5'], notPending: ['PLAN-abc-s9'],
			endable: ['EPIC-abc'],
			endableDigests: { 'EPIC-abc': 'beef' },
			endableContent: { 'EPIC-abc': { artifactId: 'EPIC-abc', status: 'draft', description: 'an empty epic' } },
		});
	} finally { await daemon.close(); }
});

test('insrc_present (ISSUE-e6fe1bd40fa2d434): a hash-mismatched open unit record is presented for correction first (the end call refuses a hash mismatch), not endable', async () => {
	const content = { artifactId: 'EPIC-abc', mdPath: '', headHash: 'f00d', description: 'an epic', body: {}, citations: [] };
	const daemon = await fakeDaemonByMethod({
		'workflow.pending': PENDING,
		'workflow.correctionPresentable': { presentable: [{ requestedName: 'EPIC-abc', ...content }] },
		'workflow.revisionPresentable': { presentable: [] },
	});
	try {
		const out = JSON.parse(text(await handleInsrcPresent({ documents: ['EPIC-abc'] }, { connect: daemon.connect, resolveRepo: repoIs('/repo') }))) as Record<string, unknown>;
		assert.deepEqual(out['presented'], ['EPIC-abc']);
		assert.deepEqual(out['correctionDigests'], { 'EPIC-abc': 'f00d' });
		assert.equal(out['endable'], undefined);
	} finally { await daemon.close(); }
});


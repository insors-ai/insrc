/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The 'correct' lifecycle operation (s1 t3): LifecycleService.apply resolving a genuine
 * hash-mismatch -- the "a person has to resolve it" gap lifecycle-adopt.test.ts's own suite
 * documents as missing. Mirrors that suite's own Kit/service harness.
 * Run: npx tsx --test src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { artifactJsonPath } from '../../storage.js';
import { headHashOf } from '../journal.js';
import { checkHeadIntegrity, contentHash } from '../lifecycle.js';
import { LifecycleService } from '../lifecycle-service.js';
import { IllegalTransitionError, LifecycleConflictError } from '../types.js';
import type { ChangeLogEntry } from '../types.js';
import { H, alice, artifact, bob, kit } from './store-kit.js';
import type { Kit } from './store-kit.js';
import { STORY, T1, T2, seedEpic, service, stubEvidence } from './lifecycle-kit.js';

const logOf = async (k: Kit, id: string): Promise<ChangeLogEntry[]> => (await k.store.readWithHistory(id)).changeLog;
const bytesOf = (k: Kit, id: string): string => readFileSync(artifactJsonPath(k.repo, id), 'utf8');

/** What a hand/Edit-tool JSON edit does: change the body WITHOUT bumping revision.number or
 *  recomputing revision.contentHash -- the exact mistake Story s6's own TASK-...-t1 made. */
function handEdit(k: Kit, id: string, text: string): void {
	const path = artifactJsonPath(k.repo, id);
	const head = JSON.parse(readFileSync(path, 'utf8'));
	head.body = { text };
	writeFileSync(path, JSON.stringify(head, null, 2) + '\n');
}

async function seeded(k: Kit, n: number): Promise<string> {
	await k.store.write(artifact(`DEF-${H}`), alice);
	const id = `PLAN-${H}-s${n}`;
	await k.store.write(artifact(id), alice);
	return id;
}

describe("LifecycleService.apply resolves a hash-mismatch via 'correct'", () => {
	it("INTEGRITY_CHECKED still reads exactly ['approve', 'review', 'complete'] after adding 'correct' -- an explicit non-change, verified against the real source", () => {
		const here = dirname(fileURLToPath(import.meta.url));
		const source = readFileSync(join(here, '..', 'lifecycle-service.ts'), 'utf8');
		assert.match(source, /const INTEGRITY_CHECKED: readonly Operation\[\] = \['approve', 'review', 'complete'\];/);
	});

	it("a hand-mutated (hash-mismatched) fixture is resolved by apply(id,'correct',by), and checkHeadIntegrity reports ok:true afterward -- reproducing lifecycle-adopt.test.ts's own documented gap", async () => {
		const k = kit();
		try {
			const id = await seeded(k, 1);
			handEdit(k, id, 'corrected by hand, without bumping revision');
			// Confirm the mismatch is real: approve (an INTEGRITY_CHECKED operation) refuses it exactly as lifecycle-adopt.test.ts's own suite documents.
			await assert.rejects(
				service(k, stubEvidence([])).apply(id, 'approve', bob),
				(e: unknown) => e instanceof LifecycleConflictError && e.reason === 'hash-mismatch',
			);
			const before = bytesOf(k, id);
			const result = await service(k, stubEvidence([])).apply(id, 'correct', bob);
			// The storage layer's own revision reconciliation (store.ts's writeUnlocked -> prepareArtifactWrite) only moves
			// meta.revision/lifecycle.revision.number when the BODY content itself changes ("the number moves only with the
			// content" per storage.ts's own prepareArtifactWrite comment) -- 'correct' deliberately never touches body/
			// description, so the number legitimately stays put, exactly like every other status-only operation
			// (approve/review never bump it either). What must change -- and does -- is revision.contentHash, recomputed
			// fresh from the artifact's real current content regardless of what the stale stored value claimed.
			assert.equal(result.lifecycle.revision.number, 1);
			assert.equal(result.entry.operation, 'correct');
			// The correction is a REAL write: the file actually changed (the stale hash is gone).
			assert.notEqual(bytesOf(k, id), before);
			// Directly against the real written file: the stored hash now equals a fresh hash of its own current content.
			const writtenHead = JSON.parse(bytesOf(k, id)) as { body: Record<string, unknown>; citations: unknown[]; meta: { envelope: { description: string } } };
			const writtenView = {
				description: writtenHead.meta.envelope.description,
				payload: { body: writtenHead.body, citations: writtenHead.citations },
				lifecycle: result.lifecycle,
			};
			assert.equal(writtenView.lifecycle.revision.contentHash, contentHash(writtenView.description, writtenView.payload));
			assert.equal(checkHeadIntegrity(writtenView).ok, true);
			// approve (INTEGRITY_CHECKED) now succeeds -- the mismatch this entry resolves is genuinely gone.
			const approved = await service(k, stubEvidence([])).apply(id, 'approve', bob);
			assert.equal(approved.lifecycle.status, 'approved');
		} finally { k.done(); }
	});

	it("the ChangeLogEntry for a 'correct' call carries actor and timestamp as first-class fields, identical in shape to an 'approve' entry's own", async () => {
		const k = kit();
		try {
			const id = await seeded(k, 1);
			handEdit(k, id, 'corrected by hand');
			// ChangeLogEntry.timestamp comes from the STORE's own clock (store.ts's writeUnlocked), not from
			// whatever clock a LifecycleService instance happens to carry -- restart() (store-kit.ts's Kit) gives
			// a fresh ArtifactStore over the SAME repo/sidecar/journal but with a fully controlled, fixed `now`,
			// so the exact apply-time value the entry must carry is deterministic and directly assertable.
			const fixedAt = '2026-01-01T00:00:00.000Z';
			const store = k.restart({ now: () => new Date(fixedAt) });
			const result = await new LifecycleService({ store, evidence: stubEvidence([]) }).apply(id, 'correct', bob);
			assert.deepEqual(result.entry.actor, bob, "the entry's actor is the EXACT caller-supplied Actor, not just a matching id");
			assert.equal(result.entry.timestamp, fixedAt, "the entry's timestamp is the real apply-time clock value, not an arbitrary one");
			assert.equal(result.entry.revision?.number, 1);
		} finally { k.done(); }
	});

	it("readWithHistory(id).changeLog's last entry has operation:'correct', retrievable through the same History/sidecar read path approve/review entries already use", async () => {
		const k = kit();
		try {
			const id = await seeded(k, 1);
			handEdit(k, id, 'corrected by hand');
			await service(k, stubEvidence([])).apply(id, 'correct', bob);
			const log = await logOf(k, id);
			const last = log[log.length - 1];
			assert.equal(last?.operation, 'correct');
			assert.equal(last?.actor.id, bob.id);
		} finally { k.done(); }
	});

	it("'correct' on a TERMINAL-status fixture throws IllegalTransitionError, with nothing written or logged, mirroring lifecycle-adopt.test.ts's own refusal-assertion style", async () => {
		const k = kit();
		try {
			await seedEpic(k);
			// Completing the Story's own Task-closure path is out of this test's scope; supersede is the simplest terminal transition already covered by LIFECYCLE_TABLE.
			const svc = service(k, stubEvidence([]));
			await svc.apply(T1, 'supersede', bob, { supersededBy: { entityId: T2, type: 'TASK', relation: 'supersedes' } });
			const before = bytesOf(k, T1);
			const beforeLogLength = (await logOf(k, T1)).length;
			await assert.rejects(svc.apply(T1, 'correct', bob), IllegalTransitionError);
			assert.equal(bytesOf(k, T1), before, 'the head is untouched');
			assert.equal((await logOf(k, T1)).length, beforeLogLength, 'nothing was logged');
		} finally { k.done(); }
	});

	it("'correct' on an APPROVED, hand-edited fixture drops the stale approval and returns to draft -- it never launders unverifiable content as still-approved (code review finding 2)", async () => {
		const k = kit();
		try {
			const id = await seeded(k, 1);
			const approved = await service(k, stubEvidence([])).apply(id, 'approve', bob);
			assert.equal(approved.lifecycle.status, 'approved');
			assert.notEqual(approved.lifecycle.approval, undefined);
			handEdit(k, id, 'hand-edited after approval -- the approval no longer covers this content');

			const result = await service(k, stubEvidence([])).apply(id, 'correct', bob);
			assert.equal(result.lifecycle.status, 'draft', 'the stale approval cannot be resumed over content it never verified');
			assert.equal(result.lifecycle.approval, undefined, 'the approval is dropped, not carried forward onto re-hashed content');

			// Confirm this is a REAL requirement, not just a field left unset: the artifact is genuinely NOT approved --
			// a reader that only checks approvalStateOf (the same check insrc_present's pending list uses) sees it as open.
			const reread = await k.store.readWithHistory(id);
			assert.equal(reread.lifecycle.status, 'draft');

			// A fresh, real approval over the now-correctly-hashed content succeeds normally.
			const reapproved = await service(k, stubEvidence([])).apply(id, 'approve', bob);
			assert.equal(reapproved.lifecycle.status, 'approved');
		} finally { k.done(); }
	});

	it("two concurrent 'correct' calls on the same hash-mismatched fixture: exactly one corrects, the other refuses re-verified under the write lock, never a false double-success (code review finding 3)", async () => {
		const k = kit();
		try {
			const id = await seeded(k, 1);
			handEdit(k, id, 'hand-edited once');
			const svc = service(k, stubEvidence([]));
			const [first, second] = await Promise.allSettled([svc.apply(id, 'correct', bob), svc.apply(id, 'correct', bob)]);
			const settled = [first, second];
			const fulfilled = settled.filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof svc.apply>>> => r.status === 'fulfilled');
			const rejected = settled.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
			assert.equal(fulfilled.length, 1, 'exactly one of the two concurrent corrections actually wrote an entry');
			assert.equal(rejected.length, 1, 'the other is refused, never silently reported as a second success');
			assert.ok(rejected[0]!.reason instanceof LifecycleConflictError && rejected[0]!.reason.reason === 'head-changed-after-stage');
			const log = await logOf(k, id);
			assert.equal(log.filter(e => e.operation === 'correct').length, 1, 'only one correct entry was actually logged');
		} finally { k.done(); }
	});

	it("'correct' refuses when the head and log disagree on revision, independently of the hash-mismatch -- it never silently advances the head via the storage layer's broader adoption recovery (code review finding 4)", async () => {
		const k = kit();
		try {
			const id = await seeded(k, 1);
			// An ordinary, fully governed content update: head and log both move to revision 2 in step.
			await k.store.write({ ...artifact(id), payload: { body: { text: 'v2' }, citations: [] } }, alice);
			assert.equal((await logOf(k, id)).at(-1)?.revision?.number, 2);

			// Hand-edit the head's OWN revision back to 1 with a stale hash: the head now disagrees with its own
			// content (a real hash-mismatch) AND independently disagrees with the log's own last entry (revision 2).
			const path = artifactJsonPath(k.repo, id);
			const head = JSON.parse(readFileSync(path, 'utf8'));
			head.meta.lifecycle.revision = { ...head.meta.lifecycle.revision, number: 1, contentHash: 'stale-and-also-behind-the-log' };
			writeFileSync(path, JSON.stringify(head, null, 2) + '\n');
			const before = readFileSync(path, 'utf8');

			await assert.rejects(
				service(k, stubEvidence([])).apply(id, 'correct', bob),
				(e: unknown) => e instanceof LifecycleConflictError && e.reason === 'log-ahead-of-head',
			);
			assert.equal(readFileSync(path, 'utf8'), before, "nothing was written -- the head never silently advanced to the log's revision");
		} finally { k.done(); }
	});

	it("'correct' refuses when the head and log agree on the revision NUMBER but disagree on the log's own recorded contentHash for it -- an identity disagreement, not just the head's own hash-mismatch (code review round 2 finding 4)", async () => {
		const k = kit();
		try {
			const id = await seeded(k, 1);
			// The log's own 'create' entry recorded the ORIGINAL content's real hash at revision 1.
			const [createEntry] = await logOf(k, id);
			assert.equal(createEntry?.revision?.number, 1);
			const loggedHash = createEntry?.revision?.contentHash;
			assert.ok(typeof loggedHash === 'string' && loggedHash.length > 0);

			// Hand-edit BOTH the body and the head's own stored hash, to a value that matches neither the real
			// content NOR what the log independently recorded for the same revision number -- more than a plain
			// hash-mismatch: the head's claimed identity at revision 1 disagrees with the log's own record of it.
			const path = artifactJsonPath(k.repo, id);
			const head = JSON.parse(readFileSync(path, 'utf8'));
			head.body = { text: 'a body matching neither hash' };
			head.meta.lifecycle.revision = { ...head.meta.lifecycle.revision, contentHash: 'neither-the-real-content-nor-the-logged-hash' };
			writeFileSync(path, JSON.stringify(head, null, 2) + '\n');
			const before = readFileSync(path, 'utf8');

			await assert.rejects(
				service(k, stubEvidence([])).apply(id, 'correct', bob),
				(e: unknown) => e instanceof LifecycleConflictError && e.reason === 'hash-mismatch',
			);
			assert.equal(readFileSync(path, 'utf8'), before, 'nothing was written -- correct never re-stamps a head whose identity the log itself disputes');
		} finally { k.done(); }
	});

	it("'correct' clears a completed signoff too, not just approval/review -- a kept signoff would still read as 'current' since 'correct' never bumps revision.number (code review round 2 finding 3)", async () => {
		const k = kit();
		try {
			const id = await seeded(k, 1);
			const svc = service(k, stubEvidence([]));
			await svc.apply(id, 'approve', bob);
			await svc.apply(id, 'open-signoff', bob, { request: { entityId: 'ISSUE-deadbeefdeadbeef', type: 'ISSUE', relation: 'documents' } });
			const signedOff = await svc.apply(id, 'signed-off', bob);
			assert.equal(signedOff.lifecycle.signoffs.at(-1)?.state, 'completed');
			assert.equal(signedOff.lifecycle.signoffs.at(-1)?.revision, 1);

			handEdit(k, id, 'hand-edited after signoff -- the signoff never attested to this content');
			const result = await svc.apply(id, 'correct', bob);
			assert.equal(result.lifecycle.revision.number, 1, "'correct' still never bumps the revision number");
			assert.deepEqual(result.lifecycle.signoffs, [], "the stale signoff is cleared, not left to read as 'current' for revision 1 again");

			// Durable: re-read from disk, not just the in-memory result -- storage.ts's own signoff-keeping
			// convention (lifecycleKeepingSignoffs) must not silently restore what 'correct' just cleared.
			const reread = await k.store.readWithHistory(id);
			assert.deepEqual(reread.lifecycle.signoffs, []);
		} finally { k.done(); }
	});

	it("'correct' works for any artifact kind hitting a hash-mismatch, not just TASK/PLAN records -- exercised here against a STORY head", async () => {
		const k = kit();
		try {
			await k.store.write(artifact(`DEF-${H}`), alice);
			await k.store.write(artifact(`HLD-${H}`), alice);
			await k.store.write(artifact(`EPIC-${H}`), alice);
			await k.store.write(artifact(STORY, { parent: { entityId: `EPIC-${H}`, type: 'EPIC', relation: 'derived-from' } }), alice);
			handEdit(k, STORY, 'a STORY head corrected by hand');
			const result = await service(k, stubEvidence([])).apply(STORY, 'correct', bob);
			assert.equal(result.entry.operation, 'correct');
			assert.equal(result.lifecycle.revision.number, 1);
		} finally { k.done(); }
	});
});

describe('withdraw, supersede and resume bind to the head bytes the caller was shown', () => {
	const ISSUE = `ISSUE-${H}`;
	const stale = '0'.repeat(64);

	it('expectedHeadHash forwarded and enforced for withdraw, supersede and resume', async () => {
		const k = kit();
		try {
			await k.store.write(artifact(ISSUE), alice);
			await k.store.write(artifact(`ISSUE-${'f'.repeat(16)}`), alice);
			const svc = new LifecycleService({ store: k.store, evidence: stubEvidence([]) });

			for (const [op, detail] of [
				['withdraw', { reason: 'fixed elsewhere' }],
				['supersede', { supersededBy: { entityId: `ISSUE-${'f'.repeat(16)}`, type: 'ISSUE', relation: 'supersedes' as const } }],
			] as const) {
				const before = bytesOf(k, ISSUE);
				const logBefore = (await logOf(k, ISSUE)).length;
				await assert.rejects(svc.apply(ISSUE, op, bob, { ...detail, expectedHeadHash: stale }),
					(e: unknown) => e instanceof LifecycleConflictError && e.reason === 'head-changed-after-stage');
				assert.equal(bytesOf(k, ISSUE), before, `${op}: nothing written`);
				assert.equal((await logOf(k, ISSUE)).length, logBefore, `${op}: nothing logged`);
			}

			const deferredIssue = `ISSUE-${'d'.repeat(16)}`;
			await k.store.write(artifact(deferredIssue), alice);
			await svc.apply(deferredIssue, 'approve', alice, { defer: { reason: 'not now' } });
			const deferredBefore = bytesOf(k, deferredIssue);
			const deferredLog = (await logOf(k, deferredIssue)).length;
			await assert.rejects(svc.apply(deferredIssue, 'resume', bob, { expectedHeadHash: stale }),
				(e: unknown) => e instanceof LifecycleConflictError && e.reason === 'head-changed-after-stage');
			assert.equal(bytesOf(k, deferredIssue), deferredBefore, 'resume: nothing written');
			assert.equal((await logOf(k, deferredIssue)).length, deferredLog, 'resume: nothing logged');

			const ended = await svc.apply(ISSUE, 'withdraw', bob, { reason: 'fixed elsewhere', expectedHeadHash: headHashOf(bytesOf(k, ISSUE)) });
			assert.equal(ended.lifecycle.status, 'withdrawn');
			assert.deepEqual(ended.entry.outcome, { result: 'withdrawn', summary: 'fixed elsewhere' });
		} finally { k.done(); }
	});

	it('resume with a stale hash writes nothing; with the current hash it clears the deferral and logs resumed', async () => {
		const k = kit();
		try {
			await k.store.write(artifact(ISSUE), alice);
			const svc = new LifecycleService({ store: k.store, evidence: stubEvidence([]) });
			const approved = await svc.apply(ISSUE, 'approve', alice, { defer: { reason: 'not now' } });
			assert.deepEqual(approved.lifecycle.approval?.deferral, { reason: 'not now' });
			assert.deepEqual(approved.entry.outcome, { result: 'deferred', summary: 'not now' });

			const before = bytesOf(k, ISSUE);
			const logBefore = (await logOf(k, ISSUE)).length;
			await assert.rejects(svc.apply(ISSUE, 'resume', bob, { expectedHeadHash: stale }),
				(e: unknown) => e instanceof LifecycleConflictError && e.reason === 'head-changed-after-stage');
			assert.equal(bytesOf(k, ISSUE), before);
			assert.equal((await logOf(k, ISSUE)).length, logBefore, 'nothing logged');

			const resumed = await svc.apply(ISSUE, 'resume', bob, { expectedHeadHash: headHashOf(before) });
			assert.equal(resumed.lifecycle.approval?.deferral, undefined);
			assert.equal(resumed.entry.operation, 'resume');
			assert.equal(resumed.entry.outcome?.result, 'resumed');
			await assert.rejects(svc.apply(ISSUE, 'resume', bob), IllegalTransitionError);
		} finally { k.done(); }
	});

	it('a second call bound to the head it was shown is refused as head-changed after the record moved on, not as an illegal transition', async () => {
		const k = kit();
		try {
			await k.store.write(artifact(ISSUE), alice);
			const svc = new LifecycleService({ store: k.store, evidence: stubEvidence([]) });
			await svc.apply(ISSUE, 'approve', alice, { defer: { reason: 'not now' } });
			const shown = headHashOf(bytesOf(k, ISSUE));
			await svc.apply(ISSUE, 'resume', bob, { expectedHeadHash: shown });
			const after = bytesOf(k, ISSUE);
			const logAfter = (await logOf(k, ISSUE)).length;
			await assert.rejects(svc.apply(ISSUE, 'resume', bob, { expectedHeadHash: shown }),
				(e: unknown) => e instanceof LifecycleConflictError && e.reason === 'head-changed-after-stage');
			assert.equal(bytesOf(k, ISSUE), after);
			assert.equal((await logOf(k, ISSUE)).length, logAfter);

			const other = `ISSUE-${'e'.repeat(16)}`;
			await k.store.write(artifact(other), alice);
			const seen = headHashOf(bytesOf(k, other));
			await svc.apply(other, 'withdraw', bob, { reason: 'first', expectedHeadHash: seen });
			const ended = bytesOf(k, other);
			for (const [op, detail] of [
				['withdraw', { reason: 'again' }],
				['supersede', { supersededBy: { entityId: ISSUE, type: 'ISSUE', relation: 'supersedes' as const } }],
			] as const) {
				await assert.rejects(svc.apply(other, op, bob, { ...detail, expectedHeadHash: seen }),
					(e: unknown) => e instanceof LifecycleConflictError && e.reason === 'head-changed-after-stage', op);
				assert.equal(bytesOf(k, other), ended, `${op}: nothing written`);
			}
		} finally { k.done(); }
	});

	it('with a crashed earlier write pending, a stale bound call finishes only that recovery and adds no entry or head change of its own', async () => {
		const k = kit();
		try {
			await k.store.write(artifact(ISSUE), alice);
			const svc = new LifecycleService({ store: k.store, evidence: stubEvidence([]) });
			const shown = headHashOf(bytesOf(k, ISSUE));
			// An earlier write is logged and staged, then crashes before the head is replaced.
			k.faults.replace = true;
			await assert.rejects(svc.apply(ISSUE, 'withdraw', alice, { reason: 'earlier writer' }));
			assert.equal(headHashOf(bytesOf(k, ISSUE)), shown, 'the head is still what the caller was shown');

			await assert.rejects(svc.apply(ISSUE, 'withdraw', bob, { reason: 'stale caller', expectedHeadHash: shown }),
				(e: unknown) => e instanceof LifecycleConflictError && e.reason === 'head-changed-after-stage');
			const log = await logOf(k, ISSUE);
			assert.equal(log.filter(e => e.operation === 'withdraw').length, 1, 'only the recovered write is logged');
			assert.equal(log[log.length - 1]?.outcome?.summary, 'earlier writer');
			assert.ok(!log.some(e => e.outcome?.summary === 'stale caller'), 'the stale call logged nothing');
			assert.match(bytesOf(k, ISSUE), /"withdrawn"/, 'the head is the recovered write, not the stale call');
		} finally { k.done(); }
	});
});


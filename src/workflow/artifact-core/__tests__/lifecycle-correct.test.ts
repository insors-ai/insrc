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
			// ChangeLogEntry.timestamp comes from the Kit's own fixed, monotonically-advancing clock (clock(),
			// store-kit.ts) regardless of which LifecycleService instance issues the call -- the genuine freshness
			// check is that this entry's own timestamp is LATER than every entry already logged before it, not an
			// arbitrary, stale or copied value.
			const priorLatestMs = Math.max(...(await logOf(k, id)).map(e => Date.parse(e.timestamp)));
			const result = await new LifecycleService({ store: k.store, evidence: stubEvidence([]) }).apply(id, 'correct', bob);
			assert.deepEqual(result.entry.actor, bob, "the entry's actor is the EXACT caller-supplied Actor, not just a matching id");
			const entryMs = Date.parse(result.entry.timestamp);
			assert.ok(Number.isFinite(entryMs), 'the timestamp parses as a real date');
			assert.ok(entryMs > priorLatestMs, `the timestamp (${result.entry.timestamp}) is strictly later than every prior entry's own (latest: ${new Date(priorLatestMs).toISOString()}), not an arbitrary or stale value`);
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

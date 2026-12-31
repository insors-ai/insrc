import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

import { artifactJsonPath, writeArtifact } from '../../storage.js';
import { History } from '../history.js';
import { LifecycleConflictError } from '../types.js';
import type { IntegrityReason } from '../types.js';
import { H, alice, artifact, bob, kit } from './store-kit.js';
import { service, stubEvidence } from './lifecycle-kit.js';

const ID = `PLAN-${H}-s1`;

function editHead(repo: string, id: string, edit: (head: { meta: { lifecycle: { revision: { number: number; contentHash: string } } }; body: unknown }) => void): void {
	const path = artifactJsonPath(repo, id);
	const head = JSON.parse(readFileSync(path, 'utf8'));
	edit(head);
	writeFileSync(path, JSON.stringify(head, null, 2) + '\n');
}

describe('LifecycleService.apply integrity', () => {
	it('apply refuses approve, review and complete on each Integrity reason and writes nothing, while unhashed and unlogged heads are approved normally', async () => {
		const k = kit();
		try {
			const svc = service(k, stubEvidence([]));
			await k.store.write(artifact(`DEF-${H}`), alice);
			const reasons: Record<IntegrityReason, (id: string) => Promise<void>> = {
				'hash-mismatch': async id => editHead(k.repo, id, h => { h.body = { text: 'edited by hand' }; }),
				'head-ahead-of-log': async id => editHead(k.repo, id, h => { h.meta.lifecycle.revision.number = 5; }),
				'log-ahead-of-head': async id => new History(k.sidecar).appendLog(id, { id: 'e-ahead', actor: bob, timestamp: 't', operation: 'update', revision: { number: 3, contentHash: H } }),
			};
			let n = 0;
			for (const [reason, damage] of Object.entries(reasons) as [IntegrityReason, (id: string) => Promise<void>][]) {
				const id = `PLAN-${H}-s${++n + 2}`;
				await k.store.write(artifact(id), alice);
				await damage(id);
				const before = { bytes: readFileSync(artifactJsonPath(k.repo, id), 'utf8'), log: (await new History(k.sidecar).log(id)).length };
				const review = { reviewer: bob, party: 'controller' as const, verdict: 'pass' as const, counts: {} };
				for (const op of ['approve', 'review', 'complete'] as const) {
					await assert.rejects(
						svc.apply(id, op, bob, op === 'review' ? { review } : {}),
						(e: unknown) => e instanceof LifecycleConflictError && e.reason === reason && e.artifactId === id,
						`${op} on ${reason}`,
					);
				}
				assert.equal(readFileSync(artifactJsonPath(k.repo, id), 'utf8'), before.bytes, `${reason}: the head is untouched`);
				assert.equal((await new History(k.sidecar).log(id)).length, before.log, `${reason}: nothing was logged`);
			}

			// the store refuses every ordinary write on a conflicted head, so an operation that needs no integrity check is refused there
			await assert.rejects(svc.apply(`PLAN-${H}-s3`, 'withdraw', bob, { reason: 'not needed' }), LifecycleConflictError);

			// a head with no stored hash is approved normally
			await k.store.write(artifact(ID), alice);
			editHead(k.repo, ID, h => { h.meta.lifecycle.revision.contentHash = ''; });
			const unhashed = await svc.apply(ID, 'approve', bob);
			assert.equal(unhashed.lifecycle.status, 'approved');
			assert.deepEqual(unhashed.entry.status, { from: 'draft', to: 'approved' });
			assert.equal(unhashed.entry.operation, 'approve');
			assert.equal(unhashed.recorded, true);

			// a head whose log holds no revision-bearing entry (written outside the store, so nothing was logged) is approved normally
			const raw = `PLAN-${H}-s9`;
			writeArtifact(artifactJsonPath(k.repo, raw), {
				meta: { workflow: 'plan', envelope: { description: 'd', references: [], attachments: [] }, lifecycle: { status: 'draft', revision: { number: 0, contentHash: '', at: '', by: alice }, signoffs: [] } },
				body: { text: 'one' }, citations: [],
			}, 'content');
			assert.equal((await new History(k.sidecar).log(raw)).length, 0);
			const approved = await svc.apply(raw, 'approve', bob, { override: { reason: 'no log baseline' } });
			assert.equal(approved.lifecycle.approval?.override?.reason, 'no log baseline');
			assert.deepEqual(approved.entry.outcome, { result: 'override', summary: 'no log baseline' });
			assert.deepEqual(approved.entry.status, { from: 'draft', to: 'approved' });
		} finally { k.done(); }
	});

	it('a review is logged with its verdict and counts', async () => {
		const k = kit();
		try {
			const svc = service(k, stubEvidence([]));
			await k.store.write(artifact(`DEF-${H}`), alice);
			const result = await svc.apply(`DEF-${H}`, 'review', bob, { review: { reviewer: bob, party: 'daemon', verdict: 'warn', counts: { high: 0, med: 2, low: 1 } } });
			assert.equal(result.entry.operation, 'review');
			assert.deepEqual(result.entry.outcome, { result: 'warn', summary: 'reviewed by the daemon: warn', data: { counts: { high: 0, med: 2, low: 1 } } });
			assert.equal(result.lifecycle.review?.verdict, 'warn');
		} finally { k.done(); }
	});
});

describe('LifecycleService.updateContent drift flags', () => {
	it("updateContent clears the flag with resolution 'updated'; identical content leaves it", async () => {
		const k = kit();
		try {
			const svc = service(k, stubEvidence([]));
			await k.store.write(artifact(`DEF-${H}`), alice);
			await k.store.write(artifact(ID), alice);
			const amd = { entityId: `AMD-${H}-1`, type: 'AMD', relation: 'derived-from' as const };
			await svc.apply(ID, 'mark-stale', alice, { upstream: { upstream: amd, upstreamRevision: 1 } });
			const flagged = await k.store.read(ID);
			assert.ok(flagged.lifecycle.stale);

			// Identical content: nothing is written and the flag stays.
			const logBefore = (await k.store.readWithHistory(ID)).changeLog.length;
			await svc.updateContent(ID, alice, flagged.payload);
			assert.equal((await k.store.readWithHistory(ID)).changeLog.length, logBefore);
			assert.deepEqual((await k.store.read(ID)).lifecycle.stale, flagged.lifecycle.stale);

			// The same content with its keys in another order is canonically identical: nothing is written and the flag stays.
			const body = flagged.payload.body as Record<string, unknown>;
			const reordered = Object.fromEntries(Object.entries({ ...body, zz: 1 }).reverse());
			await svc.updateContent(ID, alice, { body: { ...body, zz: 1 }, citations: [] });
			const reflagged = await k.store.read(ID);
			assert.equal(reflagged.lifecycle.stale, undefined, 'a real change clears the flag');
			await svc.apply(ID, 'mark-stale', alice, { upstream: { upstream: amd, upstreamRevision: 1 } });
			const logAgain = (await k.store.readWithHistory(ID)).changeLog.length;
			await svc.updateContent(ID, alice, { body: reordered, citations: [] });
			assert.equal((await k.store.readWithHistory(ID)).changeLog.length, logAgain);
			assert.ok((await k.store.read(ID)).lifecycle.stale, 'key order alone leaves the flag');

			// A head stored with other JSON formatting but the same content is not rewritten either.
			const path = artifactJsonPath(k.repo, ID);
			writeFileSync(path, JSON.stringify(JSON.parse(readFileSync(path, 'utf8'))) + '\n');
			const compact = readFileSync(path, 'utf8');
			await svc.updateContent(ID, alice, { body: reordered, citations: [] });
			assert.equal(readFileSync(path, 'utf8'), compact);
			assert.equal((await k.store.readWithHistory(ID)).changeLog.length, logAgain);

			// A content change clears it and the update entry carries resolution 'updated' with the cleared cause, kept beside a caller's outcome.
			await svc.updateContent(ID, alice, { body: { text: 'revised' }, citations: [] }, { outcome: { result: 'revised', summary: 'why' } });
			const { changeLog, ...head } = await k.store.readWithHistory(ID);
			assert.equal(head.lifecycle.stale, undefined);
			const entry = changeLog[changeLog.length - 1];
			assert.equal(entry?.operation, 'update');
			assert.equal(entry?.outcome?.result, 'revised');
			const resolution = (entry?.outcome?.data as { driftResolution?: { resolution: string; flaggedArtifactId: string; cleared: { upstream: { entityId: string } } } }).driftResolution;
			assert.equal(resolution?.resolution, 'updated');
			assert.equal(resolution?.flaggedArtifactId, ID);
			assert.equal(resolution?.cleared.upstream.entityId, amd.entityId);
		} finally { k.done(); }
	});

	it('updateContent on an unflagged record writes reordered but canonically identical content as before', async () => {
		const k = kit();
		try {
			const svc = service(k, stubEvidence([]));
			await k.store.write(artifact(`DEF-${H}`), alice);
			await k.store.write(artifact(ID), alice);
			await svc.updateContent(ID, alice, { body: { a: 1, b: 2 }, citations: [] });
			const before = await k.store.readWithHistory(ID);
			assert.equal(before.lifecycle.stale, undefined);
			// the same body with its keys in another order: an unflagged record is written and logged with its outcome, as before
			// Story e1bfe4a4 s3 (only a drift-flagged record skips canonically identical content)
			const wrote = await svc.updateContent(ID, alice, { body: { b: 2, a: 1 }, citations: [] }, { outcome: { result: 'passed', summary: 'round 2' } });
			assert.equal(wrote, true);
			const after = await k.store.readWithHistory(ID);
			assert.equal(after.changeLog.length, before.changeLog.length + 1);
			const entry = after.changeLog[after.changeLog.length - 1];
			assert.equal(entry?.operation, 'update');
			assert.equal(entry?.outcome?.summary, 'round 2');
		} finally { k.done(); }
	});
});

/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Story e1bfe4a4e63b6e95/s3, t6: the workflow.ackDrift handler over a real, file-based LifecycleService.
 * Run: npx tsx --test src/daemon/__tests__/workflow-ack-drift.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { handleWorkflowAckDrift } from '../workflow-ack-drift.js';
import { artifactJsonPath } from '../../workflow/storage.js';
import { createRepoLifecycle } from '../../workflow/artifact-core/repo-lifecycle.js';
import { emptyLifecycle } from '../../workflow/artifact-core/decode.js';
import { headHashOf } from '../../workflow/artifact-core/journal.js';
import { FileSidecarStore } from '../../workflow/artifact-core/sidecar-store.js';
import type { Actor } from '../../workflow/artifact-core/types.js';
import type { LifecycleService } from '../../workflow/artifact-core/lifecycle-service.js';
import { HASH, mkStaleEpic } from '../../workflow/__tests__/helpers/stale-epic.js';

const alice: Actor = { id: 'github:alice', kind: 'person', properties: {} };
const PENDING = `LLD-${HASH}-s1`;    // a draft (pending) record
const APPROVED = `LLD-${HASH}-s2`;   // an approved record
const COMPLETED = `LLD-${HASH}-s3`;  // a completed record
const CLEAN = `LLD-${HASH}-s4`;      // approved, never flagged
const CAUSE = { entityId: `AMD-${HASH}-1`, type: 'AMD', relation: 'amended-by' as const };

async function withRepo(fn: (repo: string, service: LifecycleService) => Promise<void>): Promise<void> {
	// an Epic with an approved Define, so its LLD records have an anchor
	const repo = mkStaleEpic();
	const { store, service } = createRepoLifecycle(repo);
	try {
		for (const id of [PENDING, APPROVED, COMPLETED, CLEAN]) {
			await store.write({ id, description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: { text: id }, citations: [] } }, alice);
		}
		for (const id of [APPROVED, COMPLETED, CLEAN]) await service.apply(id, 'approve', alice);
		await service.apply(COMPLETED, 'complete', alice);
		for (const id of [PENDING, APPROVED, COMPLETED]) {
			await service.apply(id, 'mark-stale', alice, { upstream: { upstream: { ...CAUSE, quote: 'the contract moved' }, upstreamRevision: 1 } });
		}
		await fn(repo, service);
	} finally { rmSync(repo, { recursive: true, force: true }); }
}

const bytes = (repo: string, id: string): string => readFileSync(artifactJsonPath(repo, id), 'utf8');
const digest = (repo: string, id: string): string => headHashOf(bytes(repo, id));
const headOf = (repo: string, id: string): { meta: { lifecycle: { status: string; stale?: unknown } } } => JSON.parse(bytes(repo, id)) as never;
const logOf = (repo: string, id: string): string => {
	const path = join(repo, new FileSidecarStore(repo).filesOf(id).log);
	return existsSync(path) ? readFileSync(path, 'utf8') : '';
};
const lastEntry = (repo: string, id: string): Record<string, unknown> => {
	// each line is a frame: '<length>\t<json>'
	const lines = logOf(repo, id).trim().split('\n');
	const last = lines[lines.length - 1]!;
	return (JSON.parse(last.slice(last.indexOf('\t') + 1)) as { entry: Record<string, unknown> }).entry;
};

test('each refusal is returned with its shape and nothing is written', async () => {
	await withRepo(async (repo, service) => {
		const deps = { lifecycleFor: () => service };
		const call = (over: Record<string, unknown>) =>
			handleWorkflowAckDrift({ repo, artifactPath: APPROVED, expectedHeadHash: digest(repo, APPROVED), reason: 'accepted as is', actor: alice, ...over }, deps);
		const headBefore = bytes(repo, APPROVED);
		const logBefore = logOf(repo, APPROVED);
		const unchanged = (why: string): void => {
			assert.equal(bytes(repo, APPROVED), headBefore, `${why}: head unchanged`);
			assert.equal(logOf(repo, APPROVED), logBefore, `${why}: log unchanged`);
		};

		for (const [over, why] of [
			[{ repo: '' }, 'no repo'], [{ artifactPath: '' }, 'no path'], [{ reason: '   ' }, 'blank reason'], [{ reason: undefined }, 'no reason'],
		] as const) {
			const r = await call(over) as { error: string; detail: string };
			assert.equal(r.error, 'invalid-request', why);
			assert.equal(typeof r.detail, 'string');
			unchanged(why);
		}

		const noDigest = await call({ expectedHeadHash: undefined }) as { error: string; detail: string };
		assert.equal(noDigest.error, 'confirmation-required');
		assert.match(noDigest.detail, /insrc_present/);
		unchanged('confirmation-required');

		const stale = await call({ expectedHeadHash: 'f'.repeat(64) }) as { error: string; currentHeadHash: string };
		assert.equal(stale.error, 'head-changed');
		assert.equal(stale.currentHeadHash, digest(repo, APPROVED));
		unchanged('head-changed');

		// the head changes after the handler read it (a new flag from another cause, still flagged): refused under the lock
		const presented = digest(repo, APPROVED);
		const racing = Object.create(service) as LifecycleService;
		racing.inspect = async (id: string) => {
			await service.apply(id, 'mark-stale', alice, { upstream: { upstream: { entityId: `BUILD-${HASH}-s1`, type: 'BUILD', relation: 'deviated-by' }, upstreamRevision: 2 } });
			return service.inspect(id);
		};
		const raced = await handleWorkflowAckDrift({ repo, artifactPath: APPROVED, expectedHeadHash: presented, reason: 'accepted as is', actor: alice }, { lifecycleFor: () => racing }) as { error: string; currentHeadHash: string };
		assert.equal(raced.error, 'head-changed', JSON.stringify(raced));
		assert.equal(raced.currentHeadHash, digest(repo, APPROVED));
		const flagNow = headOf(repo, APPROVED).meta.lifecycle.stale as { upstream: { entityId: string } } | undefined;
		assert.equal(flagNow?.upstream.entityId, `BUILD-${HASH}-s1`, 'the newer flag stands: no acknowledgement was written');
		const lines = logOf(repo, APPROVED).trim().split('\n');
		assert.ok(!lines[lines.length - 1]!.includes('"ack-stale"'), 'no ack-stale entry was logged');

		const cleanBefore = bytes(repo, CLEAN);
		const cleanLog = logOf(repo, CLEAN);
		const notFlagged = await handleWorkflowAckDrift({ repo, artifactPath: CLEAN, expectedHeadHash: digest(repo, CLEAN), reason: 'r', actor: alice }, deps) as { error: string; detail: string };
		assert.equal(notFlagged.error, 'not-flagged');
		assert.match(notFlagged.detail, /no drift flag/);
		assert.equal(bytes(repo, CLEAN), cleanBefore, 'not-flagged: head unchanged');
		assert.equal(logOf(repo, CLEAN), cleanLog, 'not-flagged: log unchanged');
	});
});

test('a valid acknowledgement clears the flag, keeps the status and records the reason and actor, for pending, approved and completed records', async () => {
	await withRepo(async (repo, service) => {
		const deps = { lifecycleFor: () => service };
		for (const [id, status] of [[PENDING, 'draft'], [APPROVED, 'approved'], [COMPLETED, 'completed']] as const) {
			const r = await handleWorkflowAckDrift({ repo, artifactPath: id, expectedHeadHash: digest(repo, id), reason: `the change does not affect ${id}`, actor: alice }, deps) as Record<string, unknown>;
			assert.equal(r['error'], undefined, JSON.stringify(r));
			assert.equal(r['flaggedArtifactId'], id);
			assert.equal(r['resolution'], 'acknowledged');
			assert.equal(r['reason'], `the change does not affect ${id}`);
			assert.equal(r['status'], status);
			assert.equal((r['cleared'] as { upstream: { entityId: string } }).upstream.entityId, CAUSE.entityId);
			assert.equal(typeof r['resolvedAt'], 'string');

			const head = headOf(repo, id);
			assert.equal(head.meta.lifecycle.status, status, `${id}: status unchanged`);
			assert.equal(head.meta.lifecycle.stale, undefined, `${id}: flag cleared`);
			const entry = lastEntry(repo, id) as { op?: string; operation?: string; actor?: { id?: string }; outcome?: { result?: string; summary?: string } };
			assert.equal(entry.op ?? entry.operation, 'ack-stale', JSON.stringify(entry));
			assert.equal(entry.actor?.id, alice.id);
			assert.equal(entry.outcome?.result, 'acknowledged');
			assert.equal(entry.outcome?.summary, `the change does not affect ${id}`);
		}
		// a second acknowledgement finds no flag
		const again = await handleWorkflowAckDrift({ repo, artifactPath: APPROVED, expectedHeadHash: digest(repo, APPROVED), reason: 'again', actor: alice }, deps) as { error: string };
		assert.equal(again.error, 'not-flagged');
	});
});

test('the record may be named by its .json path', async () => {
	await withRepo(async (repo, service) => {
		const r = await handleWorkflowAckDrift({ repo, artifactPath: artifactJsonPath(repo, APPROVED), expectedHeadHash: digest(repo, APPROVED), reason: 'ok', actor: alice }, { lifecycleFor: () => service }) as Record<string, unknown>;
		assert.equal(r['flaggedArtifactId'], APPROVED, JSON.stringify(r));
	});
});

test('workflow.revisionPresentable reports a drift flag, and lists a flagged completed record as acknowledge-only (never revisable)', async () => {
	const { handleWorkflowRevisionPresentable } = await import('../workflow-revise.js');
	await withRepo(async (repo) => {
		const r = handleWorkflowRevisionPresentable({ repo, names: [PENDING, APPROVED, COMPLETED, CLEAN] });
		assert.ok(!('error' in r));
		const by = new Map(r.presentable.map(p => [p.requestedName, p]));
		assert.deepEqual([...by.keys()].sort(), [APPROVED, CLEAN, COMPLETED].sort(), 'the draft is left out (insrc_present lists it as pending)');
		assert.deepEqual(by.get(APPROVED)!.drift, { causedBy: { artifactId: CAUSE.entityId, kind: 'amendment', revision: 1 }, since: (headOf(repo, APPROVED).meta.lifecycle.stale as { since: string }).since, quote: 'the contract moved' });
		assert.equal(by.get(APPROVED)!.revisable, undefined, 'an approved record stays revisable');
		assert.equal(by.get(COMPLETED)!.revisable, false, 'a flagged completed record is acknowledge-only');
		assert.equal(by.get(COMPLETED)!.headHash, digest(repo, COMPLETED));
		assert.equal(by.get(COMPLETED)!.drift?.causedBy.kind, 'amendment');
		assert.equal(by.get(CLEAN)!.drift, undefined, 'an unflagged record carries no drift');
	});
});

/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Story e1bfe4a4e63b6e95/s1, t4: the workflow.end handler over a real, file-based LifecycleService.
 * Run: npx tsx --test src/daemon/__tests__/workflow-end.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { handleWorkflowEnd, handleWorkflowResumeDeferred } from '../workflow-end.js';
import { artifactJsonPath, writeArtifact } from '../../workflow/storage.js';
import { createRepoLifecycle } from '../../workflow/artifact-core/repo-lifecycle.js';
import { emptyLifecycle } from '../../workflow/artifact-core/decode.js';
import { headHashOf } from '../../workflow/artifact-core/journal.js';
import { FileSidecarStore } from '../../workflow/artifact-core/sidecar-store.js';
import type { Actor } from '../../workflow/artifact-core/types.js';
import type { LifecycleService } from '../../workflow/artifact-core/lifecycle-service.js';
import type { ArtifactStore } from '../../workflow/artifact-core/store.js';

const alice: Actor = { id: 'github:alice', kind: 'person', properties: {} };
const OPEN = 'ISSUE-1111111111111111';
const NEW = 'ISSUE-2222222222222222';
const APPROVED = 'ISSUE-3333333333333333';

async function withRepo(fn: (repo: string, service: LifecycleService, store: ArtifactStore) => Promise<void>): Promise<void> {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-workflow-end-'));
	const { store, service } = createRepoLifecycle(repo);
	try {
		for (const id of [OPEN, NEW, APPROVED]) {
			await store.write({ id, description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: { text: id }, citations: [] } }, alice);
		}
		await service.apply(APPROVED, 'approve', alice);
		await fn(repo, service, store);
	} finally { rmSync(repo, { recursive: true, force: true }); }
}

const bytes = (repo: string, id: string): string => readFileSync(artifactJsonPath(repo, id), 'utf8');
const digest = (repo: string, id: string): string => headHashOf(bytes(repo, id));

test('handleWorkflowEnd withdraw/supersede success and every refusal, head and log byte-identical on refusal', async () => {
	await withRepo(async (repo, service, store) => {
		const deps = { lifecycleFor: () => service };
		const call = (over: Record<string, unknown>) => handleWorkflowEnd({ repo, artifactPath: OPEN, expectedHeadHash: digest(repo, OPEN), op: 'withdraw', reason: 'fixed elsewhere', ...over }, deps);

		const headBefore = bytes(repo, OPEN);
		// The raw bytes of the record's change-log sidecar file, as stored on disk.
		const logOf = async (id: string): Promise<string> => {
			const path = join(repo, new FileSidecarStore(repo).filesOf(id).log);
			return existsSync(path) ? readFileSync(path, 'utf8') : '';
		};
		const logBefore = await logOf(OPEN);
		assert.ok(logBefore.length > 0, 'the record has a change-log file to compare');
		const unchanged = async (why: string): Promise<void> => {
			assert.equal(bytes(repo, OPEN), headBefore, `${why}: head unchanged`);
			assert.equal(await logOf(OPEN), logBefore, `${why}: log byte-identical`);
		};

		for (const [over, why] of [
			[{ repo: '' }, 'no repo'], [{ artifactPath: '' }, 'no path'], [{ op: 'delete' }, 'bad op'],
			[{ reason: '  ' }, 'blank withdraw reason'], [{ op: 'supersede', supersededBy: undefined }, 'supersede without a replacement'],
		] as const) {
			const r = await call(over);
			assert.equal((r as { error: string }).error, 'invalid-request', why);
			await unchanged(why);
		}

		assert.equal((await call({ expectedHeadHash: undefined }) as { error: string }).error, 'confirmation-required');
		await unchanged('no digest');

		const stale = await call({ expectedHeadHash: '0'.repeat(64) });
		assert.deepEqual(stale, { error: 'head-changed', detail: `${OPEN} changed after it was presented; present it again`, currentHeadHash: headHashOf(headBefore) });
		await unchanged('stale digest');

		for (const [supersededBy, why] of [['not-an-id', 'not an id'], [OPEN, 'itself'], ['ISSUE-9999999999999999', 'no head']] as const) {
			const r = await call({ op: 'supersede', supersededBy, reason: undefined });
			assert.equal((r as { error: string }).error, 'replacement-not-found', why);
			await unchanged(why);
		}

		const missing = await handleWorkflowEnd({ repo, artifactPath: 'ISSUE-8888888888888888', expectedHeadHash: 'x', op: 'withdraw', reason: 'r' }, deps);
		assert.match((missing as { error: string }).error, /^workflow\.end: ArtifactNotFoundError: /);
		await unchanged('missing record');

		const approvedBefore = bytes(repo, APPROVED);
		const approvedLog = await logOf(APPROVED);
		const notEndable = await handleWorkflowEnd({ repo, artifactPath: APPROVED, expectedHeadHash: digest(repo, APPROVED), op: 'withdraw', reason: 'r' }, deps);
		assert.equal((notEndable as { error: string }).error, 'not-endable');
		assert.equal((notEndable as { currentStatus: string }).currentStatus, 'approved');
		assert.equal(bytes(repo, APPROVED), approvedBefore);
		assert.equal(await logOf(APPROVED), approvedLog, 'not-endable: log byte-identical');
		await unchanged('not-endable on another record');

		// An integrity conflict: the head's content changed by hand without its log.
		const tampered = JSON.parse(headBefore) as { body: unknown };
		tampered.body = { text: 'edited by hand' };
		const tamperedBytes = JSON.stringify(tampered, null, 2) + '\n';
		writeFileSync(artifactJsonPath(repo, OPEN), tamperedBytes);
		const conflict = await call({ expectedHeadHash: headHashOf(tamperedBytes) });
		assert.match((conflict as { error: string }).error, /^workflow\.end: LifecycleConflictError: /);
		assert.equal(bytes(repo, OPEN), tamperedBytes, 'integrity refusal: head unchanged');
		assert.equal(await logOf(OPEN), logBefore, 'integrity refusal: log byte-identical');
		writeFileSync(artifactJsonPath(repo, OPEN), headBefore);

		// Withdraw: status withdrawn, the reason in the change log, nothing else changed.
		const ended = await call({});
		assert.deepEqual(ended, { artifactId: OPEN, status: 'withdrawn', revision: 1 });
		const after = await store.readWithHistory(OPEN);
		assert.equal(after.lifecycle.status, 'withdrawn');
		assert.equal(after.lifecycle.approval, undefined, 'no approval was given');
		const last = after.changeLog[after.changeLog.length - 1];
		assert.equal(last?.operation, 'withdraw');
		assert.deepEqual(last?.outcome, { result: 'withdrawn', summary: 'fixed elsewhere' });

		// A retry after a successful end is refused not-endable, with no second entry.
		const logAfter = await logOf(OPEN);
		const headAfter = bytes(repo, OPEN);
		const retry = await call({ expectedHeadHash: headHashOf(headBefore) });
		assert.equal((retry as { error: string }).error, 'not-endable');
		assert.equal((retry as { currentStatus: string }).currentStatus, 'withdrawn');
		assert.equal(await logOf(OPEN), logAfter, 'retry: log byte-identical');
		assert.equal(bytes(repo, OPEN), headAfter, 'retry: head unchanged');

		// Supersede: status superseded, the supersedes reference added, the note logged.
		const superseded = await handleWorkflowEnd({ repo, artifactPath: `.insrc/artifacts/${NEW}.json`, expectedHeadHash: digest(repo, NEW), op: 'supersede', supersededBy: APPROVED, reason: 'replaced' }, deps);
		assert.deepEqual(superseded, { artifactId: NEW, status: 'superseded', supersededBy: APPROVED, revision: 1 });
		const replaced = await store.readWithHistory(NEW);
		assert.equal(replaced.lifecycle.status, 'superseded');
		assert.ok(replaced.references.some(r => r.entityId === APPROVED && r.type === 'ISSUE' && r.relation === 'supersedes'));
		assert.deepEqual(replaced.changeLog[replaced.changeLog.length - 1]?.outcome, { result: 'superseded', summary: 'replaced', data: { supersededBy: APPROVED } });
	});
});

test('handleWorkflowResumeDeferred resume success with nextCall, not-deferred, confirmation-required, head-changed and advance-failure paths', async () => {
	await withRepo(async (repo, service, store) => {
		const DEFERRED = 'ISSUE-4444444444444444';
		const SECOND = 'ISSUE-5555555555555555';
		for (const id of [DEFERRED, SECOND]) {
			await store.write({ id, description: 'd', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: { text: id }, citations: [] } }, alice);
			await service.apply(id, 'approve', alice, { defer: { reason: 'not now' } });
		}
		const logOf = (id: string): string => {
			const path = join(repo, new FileSidecarStore(repo).filesOf(id).log);
			return existsSync(path) ? readFileSync(path, 'utf8') : '';
		};
		const advanced: string[] = [];
		const nextCall = { tool: 'insrc_workflow_step' as const, params: { workflow: 'design.story' } };
		const deps = (fail = false) => ({
			lifecycleFor: () => service,
			advance: async (jsonPath: string) => {
				advanced.push(jsonPath);
				if (fail) throw new Error('locate failed');
				return { followOn: { kind: 'bugfix-advance' as const, artifactPath: jsonPath, ok: true }, nextCall };
			},
		});
		const resume = (id: string, over: Record<string, unknown> = {}, fail = false) =>
			handleWorkflowResumeDeferred({ repo, artifactPath: id, expectedHeadHash: digest(repo, id), ...over }, deps(fail));
		const frozen = (id: string) => ({ head: bytes(repo, id), log: logOf(id) });

		const before = frozen(DEFERRED);
		assert.ok(before.log.length > 0);
		assert.equal((await resume(DEFERRED, { repo: '' }) as { error: string }).error, 'invalid-request');
		assert.equal((await resume(DEFERRED, { artifactPath: '' }) as { error: string }).error, 'invalid-request');
		assert.equal((await resume(DEFERRED, { expectedHeadHash: undefined }) as { error: string }).error, 'confirmation-required');
		assert.deepEqual(await resume(DEFERRED, { expectedHeadHash: '0'.repeat(64) }),
			{ error: 'head-changed', detail: `${DEFERRED} changed after it was presented; present it again`, currentHeadHash: headHashOf(before.head) });
		assert.deepEqual(frozen(DEFERRED), before, 'refusals write nothing');

		// A record that is not deferred: a plain approved ISSUE and an open draft.
		for (const [id, status] of [[APPROVED, 'approved'], [OPEN, 'draft']] as const) {
			const was = frozen(id);
			const r = await resume(id);
			assert.equal((r as { error: string }).error, 'not-deferred', id);
			assert.equal((r as { currentStatus: string }).currentStatus, status);
			assert.deepEqual(frozen(id), was, `${id}: no write`);
		}
		assert.deepEqual(advanced, [], 'no refusal runs the advance');

		// Success: the deferral is cleared once, the change log records the resume, and the advance's nextCall is returned.
		const ok = await resume(DEFERRED);
		const jsonPath = artifactJsonPath(repo, DEFERRED);
		assert.deepEqual(ok, { artifactId: DEFERRED, revision: 1, followOn: { kind: 'bugfix-advance', artifactPath: jsonPath, ok: true }, nextCall });
		assert.deepEqual(advanced, [jsonPath], 'the advance ran once');
		const after = await store.readWithHistory(DEFERRED);
		assert.equal(after.lifecycle.status, 'approved');
		assert.equal(after.lifecycle.approval?.deferral, undefined, 'deferral cleared');
		const last = after.changeLog[after.changeLog.length - 1];
		assert.equal(last?.operation, 'resume');
		assert.equal(last?.outcome?.result, 'resumed');

		// A second resume is refused not-deferred with no write and no second advance.
		const once = frozen(DEFERRED);
		const again = await resume(DEFERRED);
		assert.equal((again as { error: string }).error, 'not-deferred');
		assert.deepEqual(frozen(DEFERRED), once);
		assert.equal(advanced.length, 1);

		// An advance failure after the deferral is cleared is reported in followOn; the deferral stays cleared.
		const failed = await resume(SECOND, {}, true);
		assert.deepEqual((failed as { followOn: unknown }).followOn, { kind: 'bugfix-advance', artifactPath: artifactJsonPath(repo, SECOND), ok: false, note: 'locate failed' });
		assert.equal((failed as { nextCall?: unknown }).nextCall, undefined);
		assert.equal((await store.readWithHistory(SECOND)).lifecycle.approval?.deferral, undefined, 'deferral stays cleared');
	});
});

test('handleWorkflowEnd adopts a head written outside the store (one content change past its log) and ends it', async () => {
	await withRepo(async (repo, service, store) => {
		const deps = { lifecycleFor: () => service };
		// What a raw writer does: change the body and restamp the head's hash and revision (writeArtifact kind 'content').
		const head = JSON.parse(bytes(repo, OPEN));
		head.body = { text: 'redrafted outside the store' };
		writeArtifact(artifactJsonPath(repo, OPEN), head, 'content');
		const shown = digest(repo, OPEN);
		const ended = await handleWorkflowEnd({ repo, artifactPath: OPEN, expectedHeadHash: shown, op: 'supersede', supersededBy: APPROVED, reason: 'built elsewhere' }, deps);
		assert.deepEqual(ended, { artifactId: OPEN, status: 'superseded', supersededBy: APPROVED, revision: 2 });
		const after = await store.readWithHistory(OPEN);
		assert.deepEqual(after.changeLog.map(e => e.operation), ['create', 'update', 'supersede']);
		assert.equal(after.changeLog[1]?.outcome?.result, 'adopted');
		assert.deepEqual(after.payload.body, { text: 'redrafted outside the store' }, 'the adopted content is kept');
	});
});


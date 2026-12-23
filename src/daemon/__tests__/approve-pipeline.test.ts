/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Story e1bfe4a4e63b6e95 s2 t3 — the approval check-in commits every file the approval touched, for every approval workflow.
 *
 * The commit itself is replaced through _setCheckInCommitForTests, so the tests read the exact file set it is given.
 * Run: npx tsx --test-force-exit src/daemon/__tests__/approve-pipeline.test.ts
 */

import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

import { _setCheckInCommitForTests, approvePipelineFollowOn, commitApprovedArtifacts } from '../approve-pipeline.js';
import type { ApprovalResult } from '../../workflow/gates.js';
import { approvalStateOf } from '../../workflow/artifact-core/approval-view.js';
import { FileSidecarStore } from '../../workflow/artifact-core/sidecar-store.js';
import {
	artifactJsonPath, buildArtifactId, buildArtifactPaths, defineArtifactId, defineArtifactPaths, extendArtifactId, extendArtifactPaths,
	issueArtifactId, issueArtifactPaths, lldArtifactId, lldArtifactPaths,
} from '../../workflow/storage.js';
import { approveJson } from '../../workflow/__tests__/helpers/approve.js';
import { approvedMeta } from '../../workflow/__tests__/lifecycle-fixtures.js';
import { CREATED, HASH, SLUG, seed } from '../../workflow/__tests__/approve-fallback-kit.js';
import type { CommitArtifactsResult } from '../../workflow/tracker/github.js';

afterEach(() => { _setCheckInCommitForTests(); });

/** Records every check-in's file set (repo-relative, sorted) and answers with `result`. */
function recordCommits(result: CommitArtifactsResult | (() => never) = { committed: true, pushed: true }): string[][] {
	const calls: string[][] = [];
	_setCheckInCommitForTests(async (repo, paths) => {
		calls.push(paths.map(p => relative(repo, p)).sort());
		if (typeof result === 'function') return result();
		return result;
	});
	return calls;
}

const touch = (abs: string, text = 'x\n'): void => { mkdirSync(dirname(abs), { recursive: true }); writeFileSync(abs, text); };
const logOf = (repo: string, id: string): string => new FileSidecarStore(repo).filesOf(id).log;

/** Writes `id`'s head with `meta` (the Epic's base meta added) and returns its json path. */
function head(repo: string, id: string, meta: Record<string, unknown>, body: Record<string, unknown> = {}): string {
	const p = artifactJsonPath(repo, id);
	writeFileSync(p, JSON.stringify({ meta: { repoPath: repo, epicHash: HASH, epicSlug: SLUG, createdAt: CREATED, epicCreatedAt: CREATED, schemaVersion: 1, ...meta }, body, citations: [] }, null, 2) + '\n');
	return p;
}
const approval = (workflow: string, path: string): ApprovalResult => ({ workflow, path, approvedAt: '2026-12-23T00:00:00.000Z' });

test('approve-pipeline: design.story approval commits LLD json/md, head files, unit head, Define json/md/log and every existing companion', async () => {
	const fx = seed();
	try {
		const lldId = lldArtifactId(HASH, 's1');
		const lld = JSON.parse(readFileSync(fx.lld, 'utf8'));
		lld.meta.epicCreatedAt = CREATED;
		lld.body.companions = [
			{ kind: 'diagram-mermaid', relPath: 'docs/x/S001/sequence-diagram.html', title: 'Sequence' },
			{ kind: 'ux-mock', relPath: 'docs/x/S001/ux-mock.html', title: 'UX' },
		];
		writeFileSync(fx.lld, JSON.stringify(lld, null, 2) + '\n');
		touch(join(fx.repo, 'docs/x/S001/sequence-diagram.html'));   // the ux mock is not on disk
		touch(join(fx.repo, logOf(fx.repo, defineArtifactId(HASH))), '{}\n');
		head(fx.repo, `STORY-${HASH}-s1`, { workflow: 'story', storyId: 's1' });
		const epicHead = head(fx.repo, `EPIC-${HASH}`, { workflow: 'epic' });
		const calls = recordCommits();
		await commitApprovedArtifacts(approval('design.story', fx.lld));
		assert.equal(calls.length, 1);
		const files = calls[0]!;
		const lldPaths = lldArtifactPaths(fx.repo, HASH, 's1', CREATED, 'epic', SLUG);
		const defPaths = defineArtifactPaths(fx.repo, HASH, CREATED, 'epic', SLUG);
		for (const f of [lldPaths.json, lldPaths.md, defPaths.json, defPaths.md, join(fx.repo, logOf(fx.repo, defineArtifactId(HASH))), join(fx.repo, logOf(fx.repo, lldId)), artifactJsonPath(fx.repo, `STORY-${HASH}-s1`), join(fx.repo, 'docs/x/S001/sequence-diagram.html')]) {
			assert.ok(files.includes(relative(fx.repo, f)), `checks in ${relative(fx.repo, f)}: ${files.join(', ')}`);
		}
		assert.ok(!files.includes('docs/x/S001/ux-mock.html'), 'a companion missing on disk is left out');
		assert.ok(files.includes(relative(fx.repo, epicHead)), 'the Epic head the Story publication can write');
	} finally { fx.cleanup(); }
});

test('approve-pipeline: define, extend, issue and build approvals produce an artifact-commit entry without publish or attach', async () => {
	const fx = seed();
	try {
		const def = artifactJsonPath(fx.repo, defineArtifactId(HASH));
		const ext = head(fx.repo, extendArtifactId(HASH, 's2'), { workflow: 'define', storyId: 's2' });
		const build = head(fx.repo, buildArtifactId(HASH, 's1'), { workflow: 'build', storyId: 's1' });
		// an issue approved with defer: its deferral is recorded on the approval
		const issueMeta = approvedMeta();
		(issueMeta['lifecycle'] as { approval: Record<string, unknown> }).approval['deferral'] = { reason: 'later' };
		const issue = head(fx.repo, issueArtifactId(HASH), { workflow: 'issue', standalone: true, ...issueMeta });
		const issueBefore = readFileSync(issue, 'utf8');
		const calls = recordCommits();
		const out = await approvePipelineFollowOn([def, ext, issue, build].map((p, i) => ({ path: p, result: approval(['define', 'define', 'issue', 'build'][i]!, p) })), { withTracker: true });
		assert.deepEqual(out.map(e => e.kind), ['artifact-commit', 'artifact-commit', 'artifact-commit', 'artifact-commit'], 'only the check-in: no tracker-push, document-attach or attach-commit');
		assert.ok(out.every(e => e.ok), JSON.stringify(out));
		assert.equal(calls.length, 4);
		const rel = (p: string): string => relative(fx.repo, p);
		assert.ok(calls[0]!.includes(rel(defineArtifactPaths(fx.repo, HASH, CREATED, 'epic', SLUG).md)), 'the Define its own md');
		assert.ok(calls[1]!.includes(rel(extendArtifactPaths(fx.repo, HASH, 's2', CREATED, 'epic', SLUG).md)), 'the extension md');
		assert.ok(calls[1]!.includes(rel(def)), 'an extension checks in the Define it changed');
		assert.ok(calls[2]!.includes(rel(issueArtifactPaths(fx.repo, HASH, CREATED, 'standalone', SLUG).md)) && calls[2]!.includes(rel(issue)), 'the issue json and md');
		assert.ok(calls[3]!.includes(rel(buildArtifactPaths(fx.repo, HASH, 's1', CREATED, 'epic', SLUG).md)) && calls[3]!.includes(rel(build)), 'the BUILD json and md');
		assert.equal(readFileSync(issue, 'utf8'), issueBefore, 'the deferred issue is unchanged by its check-in');

		// withTracker false: nothing is checked in
		const none = recordCommits();
		assert.deepEqual(await approvePipelineFollowOn([{ path: def, result: approval('define', def) }], { withTracker: false }), []);
		assert.equal(none.length, 0);
	} finally { fx.cleanup(); }
});

test('approve-pipeline: a missing companion is left out; a commit failure leaves the approval standing', async () => {
	const fx = seed();
	try {
		const lld = JSON.parse(readFileSync(fx.lld, 'utf8'));
		lld.meta.epicCreatedAt = CREATED;
		lld.body.companions = [{ kind: 'ux-mock', relPath: 'docs/gone/ux-mock.html', title: 'UX' }];
		writeFileSync(fx.lld, JSON.stringify(lld, null, 2) + '\n');
		const approved = await approveJson(fx.lld);
		assert.equal(approvalStateOf(JSON.parse(readFileSync(fx.lld, 'utf8')).meta), 'approved');

		const calls = recordCommits({ committed: false, pushed: false, reason: 'git add failed: boom' });
		const r = await commitApprovedArtifacts(approved);
		assert.equal(r?.committed, false);
		assert.ok(!calls[0]!.includes('docs/gone/ux-mock.html'), 'the missing companion is left out');

		// a check-in that fails on a check-in-only approval is an entry with ok false, and the approval stands
		const def = artifactJsonPath(fx.repo, defineArtifactId(HASH));
		const failed = await approvePipelineFollowOn([{ path: def, result: approval('define', def) }], { withTracker: true });
		assert.equal(failed.length, 1);
		assert.equal(failed[0]!.kind, 'artifact-commit');
		assert.equal(failed[0]!.ok, false);
		assert.match(failed[0]!.note ?? '', /boom/);
		recordCommits(() => { throw new Error('git exploded'); });
		const thrown = await approvePipelineFollowOn([{ path: def, result: approval('define', def) }], { withTracker: true });
		assert.equal(thrown[0]!.ok, false);
		assert.match(thrown[0]!.note ?? '', /git exploded/);
		assert.equal(approvalStateOf(JSON.parse(readFileSync(fx.lld, 'utf8')).meta), 'approved', 'the approval stands');

		// commitArtifacts off: nothing is committed, as today
		const cfg = process.env['INSRC_REPO_CONFIG']!;
		writeFileSync(cfg, JSON.stringify({ repos: { [fx.repo]: { type: 'github', owner: 'acme', repo: 'demo', commitArtifacts: false } } }));
		const off = recordCommits();
		assert.equal(await commitApprovedArtifacts(approved), undefined);
		assert.deepEqual(await approvePipelineFollowOn([{ path: def, result: approval('define', def) }], { withTracker: true }), []);
		assert.equal(off.length, 0);
	} finally { fx.cleanup(); }
});

test('approve-pipeline: a stored ISSUE (issueHash, no epicHash) is checked in, a BUILD approval checks in the Epic head, and a thrown check-in error on a design approval is an ok-false entry', async () => {
	const fx = seed();
	try {
		const issueHash = 'b0b0b0b0b0b0b0b0';
		const issueId = issueArtifactId(issueHash);
		const issueMeta = approvedMeta();
		(issueMeta['lifecycle'] as { approval: Record<string, unknown> }).approval['deferral'] = { reason: 'later' };
		const issue = artifactJsonPath(fx.repo, issueId);
		writeFileSync(issue, JSON.stringify({ meta: { workflow: 'issue', repoPath: fx.repo, issueHash, epicSlug: 'a-bug', createdAt: CREATED, epicCreatedAt: CREATED, standalone: true, schemaVersion: 1, ...issueMeta }, body: {}, citations: [] }, null, 2) + '\n');
		const before = readFileSync(issue, 'utf8');
		const epicHead = head(fx.repo, `EPIC-${HASH}`, { workflow: 'epic' });
		const sibling = head(fx.repo, `STORY-${HASH}-s2`, { workflow: 'story', storyId: 's2' });
		const build = head(fx.repo, buildArtifactId(HASH, 's1'), { workflow: 'build', storyId: 's1' });
		const calls = recordCommits();
		const out = await approvePipelineFollowOn([{ path: issue, result: approval('issue', issue) }, { path: build, result: approval('build', build) }], { withTracker: true });
		assert.deepEqual(out.map(e => [e.kind, e.ok]), [['artifact-commit', true], ['artifact-commit', true]]);
		assert.ok(calls[0]!.includes(relative(fx.repo, issue)) && calls[0]!.includes(relative(fx.repo, issueArtifactPaths(fx.repo, issueHash, CREATED, 'standalone', 'a-bug').md)), calls[0]!.join(', '));
		assert.equal(readFileSync(issue, 'utf8'), before, 'the deferral is unchanged');
		assert.ok(calls[1]!.includes(relative(fx.repo, epicHead)), 'the BUILD check-in includes the Epic head');
		assert.ok(calls[1]!.includes(relative(fx.repo, sibling)), 'and the sibling Story heads the completion ensures');
		for (const h of [fx.lld, fx.hld, artifactJsonPath(fx.repo, defineArtifactId(HASH))]) assert.ok(calls[1]!.includes(relative(fx.repo, h)), `and every other head of the Epic: ${relative(fx.repo, h)}`);
		assert.ok(calls[1]!.includes(relative(fx.repo, fx.plan)), 'the BUILD check-in includes the PLAN head the completion writes');

		// a failure whose text merely mentions "nothing to commit" is a failure; only the registry's no-op reason is success
		recordCommits({ committed: false, pushed: false, reason: 'git commit failed: nothing to commit, working tree has conflicts' });
		const bad = await approvePipelineFollowOn([{ path: build, result: approval('build', build) }], { withTracker: true });
		assert.equal(bad[0]!.ok, false);
		recordCommits({ committed: false, pushed: false, reason: 'nothing to commit (already up to date)' });
		const noop = await approvePipelineFollowOn([{ path: build, result: approval('build', build) }], { withTracker: true });
		assert.equal(noop[0]!.ok, true);

		recordCommits(() => { throw new Error('git exploded'); });
		const lld = await approveJson(fx.lld);
		const thrown = await approvePipelineFollowOn([{ path: fx.lld, result: lld }], { withTracker: false });
		assert.ok(thrown.every(e => e.kind !== 'artifact-commit'), 'withTracker false never checks in');
		const t = await import('../../workflow/tracker-auto.js');
		t._setAutoPushDepsForTests({ policy: async () => ({ ok: true, value: 'none' }) } as never);
		const design = await approvePipelineFollowOn([{ path: fx.lld, result: lld }], { withTracker: true });
		const entry = design.find(e => e.kind === 'artifact-commit');
		assert.equal(entry?.ok, false, JSON.stringify(design));
		assert.match(entry?.note ?? '', /git exploded/);
		assert.equal(approvalStateOf(JSON.parse(readFileSync(fx.lld, 'utf8')).meta), 'approved', 'the approval stands');
	} finally { fx.cleanup(); }
});

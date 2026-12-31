/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Story e1bfe4a4 s3 — approving a record that changes the design flags exactly the records it alters (sc4 DriftFlag).
 * Run: npx tsx --test-force-exit src/daemon/__tests__/drift-on-approve.test.ts
 */

import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

import { _setCheckInCommitForTests, approvePipelineFollowOn, commitApprovedArtifacts } from '../approve-pipeline.js';
import { approveArtifactByJsonPath, approveWorkflowTarget } from '../../workflow/gates.js';
import { createRepoLifecycle } from '../../workflow/artifact-core/repo-lifecycle.js';
import { FileSidecarStore } from '../../workflow/artifact-core/sidecar-store.js';
import type { Actor } from '../../workflow/artifact-core/types.js';
import { approveAmendment, proposeAmendment, readAmendment, amendmentPath } from '../../workflow/amendments/store.js';
import type { LifecycleService } from '../../workflow/artifact-core/lifecycle-service.js';
import { mkAmendmentRepo, EPIC_CREATED } from '../../workflow/amendments/__tests__/epic-head.js';
import { artifactJsonPath, hldArtifactId, issueArtifactId, lldArtifactId } from '../../workflow/storage.js';
import { seedIssue } from '../../workflow/__tests__/helpers/approved-issue.js';
import { renderIssueMarkdown, isIssueBody } from '../../workflow/artifacts/issue.js';

const HASH = 'b4e5c6d7e8f9a0b1';
const AMD = `AMD-${HASH}-1`;
const alice: Actor = { id: 'github:alice', kind: 'person', properties: {} };

afterEach(() => { _setCheckInCommitForTests(); });

function put(repo: string, id: string, doc: unknown): void {
	const p = artifactJsonPath(repo, id);
	mkdirSync(dirname(p), { recursive: true });
	writeFileSync(p, JSON.stringify(doc, null, 2) + '\n');
}

/** An Epic whose HLD has sc1 owned by s1 and used by s2, s3, s5 and s6, and LLDs for s1..s6; s3 proposes the amendment. */
async function seedEpic(): Promise<{ repo: string; cfgPrior: string | undefined }> {
	const repo = mkAmendmentRepo(HASH);
	const cfg = join(repo, 'repo-config.json');
	writeFileSync(cfg, JSON.stringify({ repos: { [repo]: { type: 'github', owner: 'acme', repo: 'demo' } } }));
	const cfgPrior = process.env['INSRC_REPO_CONFIG'];
	process.env['INSRC_REPO_CONFIG'] = cfg;
	const base = { repoPath: repo, epicHash: HASH, epicSlug: 'drift', createdAt: EPIC_CREATED, epicCreatedAt: EPIC_CREATED, schemaVersion: 1 };
	put(repo, hldArtifactId(HASH), {
		meta: { workflow: 'design.epic', runId: 'hld-1', ...base },
		body: {
			frameworkSummary: 'x', architectureShape: 'x',
			sharedContracts: [{ id: 'sc1', name: 'API', purpose: 'p', interfaceSketch: 'interface API { fn(): void; }', ownedByStory: 's1', consumedByStories: ['s2', 's3', 's5', 's6'], assumptions: [] }],
			storyBoundaries: ['s1', 's2', 's3', 's4', 's5', 's6'].map(s => ({ storyId: s, owns: s === 's1' ? ['sc1'] : [], depends: s === 's1' || s === 's4' ? [] : ['sc1'], internal: 'x' })),
			nonFunctional: {}, rolloutOverview: { phases: [], orderingRationale: 'x', riskyBits: [] },
			alternativesConsidered: [], chosenAlternative: 'a1', openQuestions: [],
		},
		citations: [],
	});
	for (const s of ['s1', 's2', 's3', 's4', 's5', 's6']) put(repo, lldArtifactId(HASH, s), { meta: { workflow: 'design.story', runId: `lld-${s}`, ...base, storyId: s }, body: { s }, citations: [] });
	await proposeAmendment(repo, {
		id: AMD, epicHash: HASH, epicSlug: 'drift', hldBaseRunId: 'hld-1',
		amendment: { type: 'sharedContract.fieldAdd', contractId: 'sc1', field: { name: 'batchSize', type: 'number', optional: true, purpose: 'batching' }, breaking: false },
		rationale: 'need batching', citations: [], proposedBy: { workflow: 'design.story', runId: 'lld-s3', storyId: 's3', stepId: 's4' },
		proposedAt: '2026-12-28T00:00:00.000Z', status: 'pending',
	});
	return { repo, cfgPrior };
}

function done(repo: string, cfgPrior: string | undefined): void {
	if (cfgPrior === undefined) delete process.env['INSRC_REPO_CONFIG']; else process.env['INSRC_REPO_CONFIG'] = cfgPrior;
	rmSync(repo, { recursive: true, force: true });
}

const staleOf = (repo: string, id: string): { upstream: { entityId: string; type: string; relation: string }; upstreamRevision: number } | undefined =>
	(JSON.parse(readFileSync(artifactJsonPath(repo, id), 'utf8')) as { meta: { lifecycle?: { stale?: never } } }).meta.lifecycle?.stale;

describe('drift flags on approval', () => {
	it('AMD approval flags owning and consuming LLDs only; failure reported in driftFlagFailures; check-in includes flagged files', async () => {
		const { repo, cfgPrior } = await seedEpic();
		try {
			const { service } = createRepoLifecycle(repo);
			// s6's LLD has ended, and marking s5's LLD stale throws: neither failure may undo the approval
			await service.apply(lldArtifactId(HASH, 's6'), 'withdraw', alice, { reason: 'replaced' });
			const s5 = lldArtifactId(HASH, 's5');
			const lifecycle = new Proxy(service, {
				get(target, prop, receiver) {
					if (prop !== 'apply') return Reflect.get(target, prop, receiver);
					return (id: string, op: string, ...rest: unknown[]) => {
						if (id === s5 && op === 'mark-stale') return Promise.reject(new Error('injected mark-stale failure'));
						return (target.apply as (...a: unknown[]) => unknown).call(target, id, op, ...rest);
					};
				},
			}) as LifecycleService;

			const result = await approveWorkflowTarget({ repoPath: repo, artifactPath: amendmentPath(repo, AMD), lifecycle, actor: alice });
			assert.equal(result.approved.length, 1, JSON.stringify(result.skipped));
			const approval = result.approved[0]!.result;

			// the amendment stays approved and carries the drift marker
			const record = readAmendment(repo, AMD);
			assert.equal(record.status, 'approved');
			assert.equal(record.driftTargeted, true);

			// the owner s1 and the consumer s2 are flagged, naming the AMD and its revision; s3 proposed it, s4 does not use sc1
			assert.deepEqual(approval.driftFlagged, [lldArtifactId(HASH, 's1'), lldArtifactId(HASH, 's2')]);
			const revision = (await service.inspect(AMD))?.lifecycle.revision.number;
			for (const s of ['s1', 's2']) {
				const stale = staleOf(repo, lldArtifactId(HASH, s));
				assert.equal(stale?.upstream.entityId, AMD, s);
				assert.equal(stale?.upstream.type, 'AMD');
				assert.equal(stale?.upstream.relation, 'amended-by');
				assert.equal(stale?.upstreamRevision, revision);
			}
			for (const s of ['s3', 's4', 's5', 's6']) assert.equal(staleOf(repo, lldArtifactId(HASH, s)), undefined, `${s} is not flagged`);

			// both failures are reported on the approval and on the approve result
			const failures = result.driftFlagFailures ?? [];
			assert.deepEqual(failures.map(f => [f.artifactId, f.causedBy, f.reason]), [
				[s5, AMD, 'injected mark-stale failure'],
				[lldArtifactId(HASH, 's6'), AMD, 'target-ended'],
			]);
			assert.deepEqual(approval.driftFlagFailures, failures);

			// with commitArtifacts on, the check-in commits the flagged LLD's head and log with the amendment
			const calls: string[][] = [];
			_setCheckInCommitForTests(async (r, paths) => { calls.push(paths.map(p => relative(r, p))); return { committed: true, pushed: true }; });
			await commitApprovedArtifacts(approval);
			assert.equal(calls.length, 1);
			const files = calls[0]!;
			const flaggedLog = new FileSidecarStore(repo).filesOf(lldArtifactId(HASH, 's1')).log;
			for (const f of [relative(repo, artifactJsonPath(repo, lldArtifactId(HASH, 's1'))), flaggedLog]) assert.ok(files.includes(f), `checks in ${f}: ${files.join(', ')}`);
			assert.ok(!files.includes(relative(repo, artifactJsonPath(repo, lldArtifactId(HASH, 's4')))), 'an unflagged LLD is not checked in');

			// through the pipeline an amendment is only checked in: no publication runs first, and no HLD or Define file is staged
			const follow = await approvePipelineFollowOn(result.approved, { withTracker: true });
			assert.deepEqual(follow.map(e => e.kind), ['artifact-commit'], JSON.stringify(follow));
			const piped = calls[calls.length - 1]!;
			for (const s of ['s1', 's2']) assert.ok(piped.includes(relative(repo, artifactJsonPath(repo, lldArtifactId(HASH, s)))), `the pipeline checks in ${s}`);
			assert.ok(!piped.includes(relative(repo, artifactJsonPath(repo, hldArtifactId(HASH)))), 'the HLD is not staged with an amendment');
			assert.ok(piped.includes(relative(repo, artifactJsonPath(repo, AMD))), 'the amendment itself is checked in');
			calls.length = 1;

			// a retried check-in of the approval, which already stands and carries no flagged list, still commits the flagged LLDs
			const retry = await approveWorkflowTarget({ repoPath: repo, artifactPath: amendmentPath(repo, AMD), lifecycle: service, actor: alice });
			assert.equal(retry.approved[0]?.result.driftFlagged, undefined);
			await commitApprovedArtifacts(retry.approved[0]!.result);
			const again = calls[1]!;
			for (const s of ['s1', 's2']) assert.ok(again.includes(relative(repo, artifactJsonPath(repo, lldArtifactId(HASH, s)))), `the retry checks in ${s}: ${again.join(', ')}`);
			assert.ok(!again.includes(relative(repo, artifactJsonPath(repo, lldArtifactId(HASH, 's4')))), 'the retry leaves an unflagged LLD out');
		} finally { done(repo, cfgPrior); }
	});

	it('an earlier approved amendment that no longer replays is reported and does not hide the new targets', async () => {
		const { repo, cfgPrior } = await seedEpic();
		try {
			// an earlier approved amendment against a contract the HLD no longer has
			await proposeAmendment(repo, {
				id: `AMD-${HASH}-2`, epicHash: HASH, epicSlug: 'drift', hldBaseRunId: 'hld-1',
				amendment: { type: 'sharedContract.fieldRemove', contractId: 'sc9', fieldName: 'gone', breaking: true },
				rationale: 'old', citations: [], proposedBy: { workflow: 'design.story', runId: 'lld-s4', storyId: 's4', stepId: 's4' },
				proposedAt: '2026-12-27T00:00:00.000Z', status: 'pending',
			} as never);
			const { service } = createRepoLifecycle(repo);
			await service.apply(`AMD-${HASH}-2`, 'approve', alice);
			const result = await approveWorkflowTarget({ repoPath: repo, artifactPath: amendmentPath(repo, AMD), lifecycle: service, actor: alice });
			assert.equal(readAmendment(repo, AMD).status, 'approved');
			// the new amendment's targets are still flagged
			assert.deepEqual(result.approved[0]?.result.driftFlagged, ['s1', 's2', 's5', 's6'].map(s => lldArtifactId(HASH, s)));
			// the unreplayable amendment is reported
			const failures = result.driftFlagFailures ?? [];
			assert.ok(failures.some(f => f.artifactId === `AMD-${HASH}-2` && f.causedBy === AMD && f.reason.startsWith('not replayed')), JSON.stringify(failures));
		} finally { done(repo, cfgPrior); }
	});

	it('the amendment approval of the store flags the same LLDs by default', async () => {
		const { repo, cfgPrior } = await seedEpic();
		try {
			const record = await approveAmendment(repo, AMD, 'github:alice');
			assert.equal(record.driftTargeted, true);
			for (const s of ['s1', 's2', 's5', 's6']) assert.equal(staleOf(repo, lldArtifactId(HASH, s))?.upstream.entityId, AMD, `${s} is flagged`);
			for (const s of ['s3', 's4']) assert.equal(staleOf(repo, lldArtifactId(HASH, s)), undefined, `${s} is not flagged`);
		} finally { done(repo, cfgPrior); }
	});

	it('BUILD approval flags designDeviations targets; ended target skipped; none flags nothing', async () => {
		const { repo, cfgPrior } = await seedEpic();
		try {
			const { service } = createRepoLifecycle(repo);
			await service.apply(lldArtifactId(HASH, 's6'), 'withdraw', alice, { reason: 'replaced' });
			const base = { repoPath: repo, epicHash: HASH, epicSlug: 'drift', createdAt: EPIC_CREATED, epicCreatedAt: EPIC_CREATED, schemaVersion: 1 };
			const build = (story: string, deviations?: readonly { artifactId: string; change: string }[]): string => {
				const id = `BUILD-${HASH}-${story}`;
				put(repo, id, { meta: { workflow: 'build', ...base, storyId: story }, body: { tasks: [{ id: 't1', passed: true }], ...(deviations !== undefined ? { designDeviations: deviations } : {}) } });
				return artifactJsonPath(repo, id);
			};
			const calls: string[][] = [];
			_setCheckInCommitForTests(async (_repo, files) => { calls.push([...files]); return { committed: true, pushed: false }; });

			// a BUILD naming the HLD, s2's LLD and the withdrawn s6 LLD
			const named = await approveArtifactByJsonPath(build('s2', [
				{ artifactId: hldArtifactId(HASH), change: 'split sc1' }, { artifactId: lldArtifactId(HASH, 's2'), change: 'renamed fn' }, { artifactId: lldArtifactId(HASH, 's6'), change: 'x' },
			]), { lifecycle: service, actor: alice, overrideReview: 'test' });
			assert.deepEqual(named.driftFlagged, [hldArtifactId(HASH), lldArtifactId(HASH, 's2')]);
			for (const id of [hldArtifactId(HASH), lldArtifactId(HASH, 's2')]) {
				const stale = staleOf(repo, id);
				assert.equal(stale?.upstream.entityId, `BUILD-${HASH}-s2`, id);
				assert.equal(stale?.upstream.type, 'BUILD');
				assert.equal(stale?.upstream.relation, 'deviated-by');
			}
			assert.equal((staleOf(repo, lldArtifactId(HASH, 's2'))?.upstream as { quote?: string }).quote, 'renamed fn', 'the flag quotes what changed');
			assert.deepEqual(named.driftFlagFailures?.map(f => [f.artifactId, f.causedBy, f.reason]), [[lldArtifactId(HASH, 's6'), `BUILD-${HASH}-s2`, 'target-ended']]);
			assert.equal(staleOf(repo, lldArtifactId(HASH, 's6')), undefined, 'the ended target is not flagged');

			// the check-in includes the flagged records' head and log files
			await commitApprovedArtifacts(named);
			const files = (calls[0] ?? []).map(f => f.startsWith('/') ? relative(repo, f) : f);
			for (const id of [hldArtifactId(HASH), lldArtifactId(HASH, 's2')]) {
				assert.ok(files.includes(relative(repo, artifactJsonPath(repo, id))), `${id} head checked in: ${files.join(', ')}`);
				assert.ok(files.includes(relative(repo, artifactJsonPath(repo, id).replace(/\.json$/, '.log.jsonl'))), `${id} log checked in`);
			}
			assert.ok(!files.includes(relative(repo, artifactJsonPath(repo, lldArtifactId(HASH, 's6')))), 'the ended target is not checked in');

			// a BUILD without designDeviations flags nothing
			const none = await approveArtifactByJsonPath(build('s4'), { lifecycle: service, actor: alice, overrideReview: 'test' });
			assert.equal(none.driftFlagged, undefined);
			assert.equal(none.driftFlagFailures, undefined);
			assert.equal(staleOf(repo, lldArtifactId(HASH, 's4')), undefined);
		} finally { done(repo, cfgPrior); }
	});

	it("bugfix BUILD approval flags the ISSUE's designImpact targets; ISSUE approval or defer flags nothing", async () => {
		const { repo, cfgPrior } = await seedEpic();
		try {
			const { service } = createRepoLifecycle(repo);
			const ISSUE_HASH = 'f1e2d3c4b5a69788';
			const issueId = issueArtifactId(ISSUE_HASH);
			const impact = [{ artifactId: lldArtifactId(HASH, 's2'), change: 'the retry no longer double-counts' }, { artifactId: lldArtifactId(HASH, 's6'), change: 'x' }];
			const withImpact = (hash: string, designImpact?: unknown): void => {
				seedIssue(repo, hash, { approved: false, kind: 'defect' });
				const path = artifactJsonPath(repo, issueArtifactId(hash));
				const head = JSON.parse(readFileSync(path, 'utf8')) as { meta: Record<string, unknown>; body: Record<string, unknown> };
				writeFileSync(path, JSON.stringify({ ...head, body: { ...head.body, ...(designImpact !== undefined ? { designImpact } : {}) } }, null, 2));
			};
			withImpact(ISSUE_HASH, impact);
			await service.apply(lldArtifactId(HASH, 's6'), 'withdraw', alice, { reason: 'replaced' });
			const calls: string[][] = [];
			_setCheckInCommitForTests(async (_repo, files) => { calls.push([...files]); return { committed: true, pushed: false }; });

			// the body stays a valid ISSUE, and its design impact is not published in the issue body
			const body = (JSON.parse(readFileSync(artifactJsonPath(repo, issueId), 'utf8')) as { body: unknown }).body;
			assert.ok(isIssueBody(body));
			assert.doesNotMatch(renderIssueMarkdown({ meta: {} , body, citations: [] } as never), /the retry no longer double-counts/);

			// approving (with defer) the ISSUE flags nothing
			const approvedIssue = await approveArtifactByJsonPath(artifactJsonPath(repo, issueId), { lifecycle: service, actor: alice, defer: 'later' });
			assert.equal(approvedIssue.driftFlagged, undefined);
			assert.equal(staleOf(repo, lldArtifactId(HASH, 's2')), undefined, 'the ISSUE approval flags nothing');

			// an ordinary (not deferred) approval of an ISSUE with designImpact flags nothing either
			const ORDINARY = 'b2c3d4e5f6071829';
			withImpact(ORDINARY, [{ artifactId: lldArtifactId(HASH, 's2'), change: 'also changed' }]);
			const ordinary = await approveArtifactByJsonPath(artifactJsonPath(repo, issueArtifactId(ORDINARY)), { lifecycle: service, actor: alice });
			assert.equal(ordinary.driftFlagged, undefined);
			assert.equal(ordinary.driftFlagFailures, undefined);
			assert.equal(staleOf(repo, lldArtifactId(HASH, 's2')), undefined, 'an ordinary ISSUE approval flags nothing');

			// the bugfix's own BUILD flags the named records, naming the ISSUE; the ended one is reported
			const buildId = `BUILD-${ISSUE_HASH}-s1`;
			put(repo, buildId, { meta: { workflow: 'build', repoPath: repo, epicHash: ISSUE_HASH, storyId: 's1', createdAt: EPIC_CREATED, epicCreatedAt: EPIC_CREATED, schemaVersion: 1, standalone: true }, body: { tasks: [{ id: 's1', passed: true }] } });
			const built = await approveArtifactByJsonPath(artifactJsonPath(repo, buildId), { lifecycle: service, actor: alice, overrideReview: 'test' });
			assert.deepEqual(built.driftFlagged, [lldArtifactId(HASH, 's2')]);
			const stale = staleOf(repo, lldArtifactId(HASH, 's2')) as { upstream: { entityId: string; type: string; relation: string; quote?: string } } | undefined;
			assert.equal(stale?.upstream.entityId, issueId);
			assert.equal(stale?.upstream.type, 'ISSUE');
			assert.equal(stale?.upstream.relation, 'fixed-by');
			assert.equal(stale?.upstream.quote, 'the retry no longer double-counts');
			assert.deepEqual(built.driftFlagFailures?.map(f => [f.artifactId, f.causedBy, f.reason]), [[lldArtifactId(HASH, 's6'), issueId, 'target-ended']]);
			// the flagged LLD (another work item) is checked in with the BUILD, also on a retry that reads it from disk
			await commitApprovedArtifacts(built);
			await commitApprovedArtifacts({ ...built, driftFlagged: undefined });
			for (const call of calls) {
				const files = call.map(f => f.startsWith('/') ? relative(repo, f) : f);
				assert.ok(files.includes(relative(repo, artifactJsonPath(repo, lldArtifactId(HASH, 's2')))), files.join(', '));
			}

			// an ISSUE without designImpact (an existing one) stays valid, and its BUILD flags nothing
			const PLAIN = 'a1b2c3d4e5f60718';
			withImpact(PLAIN);
			const plainBody = (JSON.parse(readFileSync(artifactJsonPath(repo, issueArtifactId(PLAIN)), 'utf8')) as { body: unknown }).body;
			assert.ok(isIssueBody(plainBody));
			await approveArtifactByJsonPath(artifactJsonPath(repo, issueArtifactId(PLAIN)), { lifecycle: service, actor: alice });
			put(repo, `BUILD-${PLAIN}-s1`, { meta: { workflow: 'build', repoPath: repo, epicHash: PLAIN, storyId: 's1', createdAt: EPIC_CREATED, epicCreatedAt: EPIC_CREATED, schemaVersion: 1, standalone: true }, body: { tasks: [{ id: 's1', passed: true }] } });
			const plain = await approveArtifactByJsonPath(artifactJsonPath(repo, `BUILD-${PLAIN}-s1`), { lifecycle: service, actor: alice, overrideReview: 'test' });
			assert.equal(plain.driftFlagged, undefined);
			assert.equal(plain.driftFlagFailures, undefined);
		} finally { done(repo, cfgPrior); }
	});
});

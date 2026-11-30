/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Integration tests for the deterministic approve-time tracker push,
 * driven against a FAKE `gh`/`git` (injected via installExecStandIn)
 * so no network/real repo is needed.
 *
 * Covers: Epic + Story creation, nested `meta.tracker` writes, doc→issue
 * linkage (the `.md` gets a `**Tracker:**` line), slug-based doc links in
 * the issue body, the duplicate-adopt guard, and idempotence.
 *
 * Run: npx tsx --test src/workflow/__tests__/tracker-auto.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import { blockedMeta, recordReviewSync } from './lifecycle-fixtures.js';
import { autoPushEpicOnHld, autoPushStoryOnLld, autoPushTasksOnPlan } from '../tracker-auto.js';
import { artifactJsonPath, planArtifactPaths } from '../storage.js';
import type { TrackerExec } from './helpers/exec-stand-in.js';
import { installExecStandIn } from './helpers/exec-stand-in.js';
import { approveEveryToolCall } from './approve-fallback-kit.js';
import { seedTaskHeads } from './helpers/task-heads.js';
import { readBinding } from '../tracker/binding.js';

const HASH = 'a1b2c3d4e5f60718';
const SLUG = 'demo-feature';
const CREATED = '2026-07-17T07:42:28.275Z';   // → E20260717a1b2c3d4
const EPIC_SEGMENT = 'E20260717a1b2c3d4';
const EPIC_FOLDER = `docs/epics/${SLUG}-${EPIC_SEGMENT}`;

// ---------------------------------------------------------------------------
// Fake gh/git
// ---------------------------------------------------------------------------

approveEveryToolCall();   // a forced label create asks for approval and no client answers in a test

/** What the tools parse: `git remote -v` lines, the `gh api user` object, an issue view object. */
const REMOTE_V = 'origin\tgit@github.com:acme/demo.git (fetch)\norigin\tgit@github.com:acme/demo.git (push)\n';
const issueView = (num: string, body: string): string => JSON.stringify({
	number: Number(num), title: 't', state: 'OPEN', author: { login: 'me' }, assignees: [], labels: [], url: `https://github.com/acme/demo/issues/${num}`, createdAt: CREATED, updatedAt: CREATED, body, comments: [],
});
/** The argument after `-b`/`--body` of an `issue edit`. */
const bodyOf = (args: readonly string[]): string | undefined => { const bi = args.findIndex(a => a === '-b' || a === '--body'); return bi >= 0 ? String(args[bi + 1]) : undefined; };

function makeFakeGh() {
	let counter = 0;
	let findResult = '';                          // dup-guard: '' = none, '<n>' = adopt
	const bodies = new Map<string, string>();
	const calls: string[][] = [];
	const fn: TrackerExec = (cmd, args) => {
		calls.push([cmd, ...args]);
		if (cmd === 'git') return args[0] === 'remote' ? REMOTE_V : '';
		const [sub0, sub1] = args;
		if (sub0 === 'label') return '';
		if (sub0 === 'api' && args[1] === 'user') return JSON.stringify({ login: 'me' });
		if (sub0 === 'api' && args[1] === '--paginate' && args.some(a => a.includes('labels='))) return findResult;   // the duplicate guard's listing: numbers, one per line
		if (sub0 === 'api') {
			const pi = args.indexOf('POST');
			const path = pi >= 0 ? String(args[pi + 1] ?? '') : '';
			if (path.endsWith('/sub_issues')) return '';                 // native sub-issue link — ok
			if (path.endsWith('/comments')) return JSON.stringify({ id: 4242 });
			if (path.endsWith('/issues')) {                              // issue create via REST (story now)
				counter += 1;
				const bodyArg = args.find(a => String(a).startsWith('body='));
				if (bodyArg !== undefined) bodies.set(String(counter), String(bodyArg).slice('body='.length));
				return JSON.stringify({ number: counter, id: 1000 + counter });
			}
			return '';
		}
		if (sub0 === 'issue') {
			if (sub1 === 'create') {
				counter += 1;
				const bi = args.indexOf('--body');
				bodies.set(String(counter), bi >= 0 ? String(args[bi + 1]) : '');
				return `https://github.com/acme/demo/issues/${counter}\n`;
			}
			if (sub1 === 'list') return '[]';
			if (sub1 === 'view') return issueView(String(args[2]), bodies.get(String(args[2])) ?? '');
			if (sub1 === 'edit') { const b = bodyOf(args); if (b !== undefined) bodies.set(String(args[2]), b); return ''; }
			if (sub1 === 'comment') return '';
		}
		return '';
	};
	return { fn, calls, bodies, setFind: (r: string) => { findResult = r; }, createCount: () => counter };
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function writeJson(path: string, obj: unknown): void {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, JSON.stringify(obj, null, 2) + '\n');
}

/** tmp repo with a repo-config.json (type: github → git-remote fallback) and
 *  the Define/HLD/LLD artifact JSONs. */
function setup(): { repo: string; hldJson: string; lldJson: string; defineJson: string; cleanup: () => void } {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-tracker-'));
	mkdirSync(join(repo, 'docs/defines'), { recursive: true });
	mkdirSync(join(repo, 'docs/designs'), { recursive: true });
	const ghCfg = join(repo, 'repo-config.json');
	writeFileSync(ghCfg, JSON.stringify({ default: { type: 'github' } }));
	process.env['INSRC_REPO_CONFIG'] = ghCfg;

	const defineJson = join(repo, '.insrc/artifacts', `DEF-${HASH}.json`);
	writeJson(defineJson, {
		meta: { workflow: 'define', runId: 'd1', repoPath: repo, focus: 'demo', epicHash: HASH, epicSlug: SLUG, createdAt: CREATED, schemaVersion: 1 },
		body: {
			flavor: 'new-capability',
			problem: 'Users cannot filter results. This blocks onboarding.',
			nonGoals: [], assumptions: [],
			constraints: [{ id: 'c1', text: 'Respect auth', type: 'invariant', source: 'c-01' }],
			stories: [{ id: 's1', title: 'Add filter field', userValue: 'type a filter', acceptanceCriteria: [], sizeEstimate: 'S' }],
			openQuestions: [],
		},
		citations: [],
	});
	const hldJson = join(repo, '.insrc/artifacts', `HLD-${HASH}.json`);
	writeJson(hldJson, { meta: { workflow: 'design.epic', runId: 'h1', repoPath: repo, epicHash: HASH, epicSlug: SLUG, schemaVersion: 1 }, body: {} });
	const lldJson = join(repo, '.insrc/artifacts', `LLD-${HASH}-s1.json`);
	writeJson(lldJson, { meta: { workflow: 'design.story', runId: 'l1', repoPath: repo, epicHash: HASH, epicSlug: SLUG, storyId: 's1', hldBaseRunId: 'h1', hldEffectiveHash: 'deadbeefcafe', hldAmendmentsApplied: [], schemaVersion: 1 }, body: {} });

	return { repo, hldJson, lldJson, defineJson, cleanup: () => { delete process.env['INSRC_REPO_CONFIG']; installExecStandIn(); rmSync(repo, { recursive: true, force: true }); } };
}

function trackerOf(jsonPath: string): Record<string, unknown> {
	return (JSON.parse(readFileSync(jsonPath, 'utf8')) as { meta: { tracker?: Record<string, unknown> } }).meta.tracker ?? {};
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test('HLD approve creates the Epic issue, binds it on the Epic head and links docs', async () => {
	const gh = makeFakeGh();
	installExecStandIn(gh.fn);
	const s = setup();
	try {
		const r = await autoPushEpicOnHld(s.hldJson);
		assert.equal(r.status, 'created');
		assert.equal(r.status === 'created' ? r.epicRef : '', 'acme/demo#1');

		// the issue is the binding of the Epic's head; the HLD and the Define carry no ref.
		assert.equal(readBinding(s.repo, `EPIC-${HASH}`)?.reference.entityId, 'acme/demo#1');
		assert.equal(trackerOf(s.hldJson)['epicRef'], undefined);
		assert.equal(trackerOf(s.defineJson)['epicRef'], undefined);

		// doc → issue: the Define markdown gained a Tracker link.
		const defineMd = readFileSync(join(s.repo, EPIC_FOLDER, 'DEF.md'), 'utf8');
		assert.match(defineMd, /\*\*Tracker:\*\* \[acme\/demo#1\]/);

		// issue body carries nested slug-based doc links (not the flat hash path).
		const epicBody = gh.bodies.get('1') ?? '';
		assert.match(epicBody, new RegExp(`${EPIC_FOLDER}/HLD\\.md`));
		assert.doesNotMatch(epicBody, /HLD-a1b2c3d4e5f60718\.md/);
	} finally { s.cleanup(); }
});

test('LLD approve creates the Story issue and binds it on the Story head; links the LLD doc', async () => {
	const gh = makeFakeGh();
	installExecStandIn(gh.fn);
	const s = setup();
	try {
		await autoPushEpicOnHld(s.hldJson);           // epic first (LLD needs the epicRef)
		const r = await autoPushStoryOnLld(s.lldJson);
		assert.equal(r.status, 'created');
		assert.equal(r.status === 'created' ? r.storyRef : '', 'acme/demo#2');

		assert.equal(readBinding(s.repo, `STORY-${HASH}-s1`)?.reference.entityId, 'acme/demo#2');
		assert.equal(trackerOf(s.lldJson)['storyRef'], undefined);
		assert.equal(trackerOf(s.defineJson)['storyRefs'], undefined);
	} finally { s.cleanup(); }
});

test('re-approving the HLD is idempotent (no second issue)', async () => {
	const gh = makeFakeGh();
	installExecStandIn(gh.fn);
	const s = setup();
	try {
		await autoPushEpicOnHld(s.hldJson);
		const before = gh.createCount();
		const r = await autoPushEpicOnHld(s.hldJson);
		assert.equal(r.status, 'already-exists');
		assert.equal(gh.createCount(), before);   // no new create
	} finally { s.cleanup(); }
});

test('duplicate guard adopts an existing Epic issue instead of creating one', async () => {
	const gh = makeFakeGh();
	gh.setFind('9');                             // an epic issue already exists
	installExecStandIn(gh.fn);
	const s = setup();
	try {
		const r = await autoPushEpicOnHld(s.hldJson);
		assert.equal(r.status, 'already-exists');
		assert.equal(r.status === 'already-exists' ? r.epicRef : '', 'acme/demo#9');
		assert.equal(gh.createCount(), 0);       // adopted, not created
		assert.equal(readBinding(s.repo, `EPIC-${HASH}`)?.reference.entityId, 'acme/demo#9');
	} finally { s.cleanup(); }
});

test('tracker disabled (no config) skips cleanly', async () => {
	const gh = makeFakeGh();
	installExecStandIn(gh.fn);
	const s = setup();
	// Point at a path that does not exist → the loader returns {} → type: none.
	// (Deleting the env var would fall back to the user's real ~/.insrc/repo-config.json,
	// making the test non-hermetic — it fails whenever a real tracker is configured.)
	process.env['INSRC_REPO_CONFIG'] = join(s.repo, 'no-such-repo-config.json');
	try {
		const r = await autoPushEpicOnHld(s.hldJson);
		assert.equal(r.status, 'skipped');
	} finally { s.cleanup(); }
});

test('missing required meta fields skip', async () => {
	const gh = makeFakeGh();
	installExecStandIn(gh.fn);
	const s = setup();
	try {
		writeJson(s.hldJson, { meta: { workflow: 'design.epic', runId: 'h1', repoPath: s.repo }, body: {} });
		const r = await autoPushEpicOnHld(s.hldJson);
		assert.equal(r.status, 'skipped');
		assert.equal(r.status === 'skipped' && /missing epicHash/.test(r.reason), true);
	} finally { s.cleanup(); }
});

test('R4: posts the review report as an issue comment when the artifact carries a lifecycle review', async () => {
	const s = setup();
	const gh = makeFakeGh();
	installExecStandIn(gh.fn);
	try {
		// the review is the lifecycle's; its report is the entry of the HLD's log
		const hld = JSON.parse(readFileSync(s.hldJson, 'utf8')) as { meta: Record<string, unknown> };
		const report = recordReviewSync(s.repo, basename(s.hldJson).replace(/\.json$/, ''), {
			artifact: 'HLD', stage: 'design.epic', verdict: 'block',
			findings: [{ claimId: 'c1', kind: 'inventory', severity: 'HIGH', premise: 'p', evidence: 'e', action: 'a', fixability: 'manual' }],
			counts: { high: 1, med: 0, low: 0 }, reviewedAt: '2026-07-21T00:00:00.000Z', model: 'm',
		});
		Object.assign(hld.meta, blockedMeta({ report }));
		writeFileSync(s.hldJson, JSON.stringify(hld, null, 2));
		await autoPushEpicOnHld(s.hldJson);
		const reviewComment = gh.calls
			.filter(c => c[1] === 'issue' && c[2] === 'comment')
			.find(c => c.some(a => typeof a === 'string' && a.includes('insrc:review')));
		assert.ok(reviewComment, 'a review comment carrying the insrc:review marker was posted on the Epic issue');
	} finally { s.cleanup(); installExecStandIn(); }
});

// ---------------------------------------------------------------------------
// The adapter behind the three push functions (s1/t7): same gh sequence,
// same best-effort behaviour, same persisted TrackerMeta as the direct gh calls.
// ---------------------------------------------------------------------------

/** A fake gh that can fail chosen commands. REST issue creates answer { number, id }. */
function makeFailableGh(failOn: (args: readonly string[]) => boolean = () => false) {
	let n = 0;
	const calls: string[][] = [];
	const fn: TrackerExec = (cmd, args) => {
		calls.push([cmd, ...args]);
		if (cmd === 'git') return args[0] === 'remote' ? REMOTE_V : '';
		if (failOn(args)) throw new Error('boom');
		if (args[0] === 'api' && args[1] === 'user') return JSON.stringify({ login: 'me' });
		if (args[0] === 'api' && args.includes('POST') && (args.find(a => a.startsWith('repos/')) ?? '').endsWith('/comments')) return JSON.stringify({ id: 4242 });
		if (args[0] === 'api' && args.includes('POST') && (args.find(a => a.startsWith('repos/')) ?? '').endsWith('/issues')) {
			n += 1;
			return JSON.stringify({ number: n, id: 1000 + n });
		}
		if (args[0] === 'issue' && args[1] === 'view') return issueView(String(args[2]), 'epic body');
		if (args[0] === 'issue' && args[1] === 'list') return '[]';
		return '';
	};
	return { fn, calls };
}

/** setup() plus a plan with two tasks and task push (and optionally milestones) switched on. */
function setupWithPlan(useMilestones = false): ReturnType<typeof setup> & { planJson: string } {
	const s = setup();
	writeFileSync(join(s.repo, 'repo-config.json'), JSON.stringify({ default: { type: 'github', pushTasks: true, useMilestones } }));
	const planJson = planArtifactPaths(s.repo, HASH, 's1', CREATED, 'epic', SLUG).json;
	writeJson(planJson, {
		meta: { workflow: 'plan', runId: 'p1', repoPath: s.repo, epicHash: HASH, epicSlug: SLUG, storyId: 's1', lldRunId: 'l1', lldEffectiveHash: 'deadbeefcafe', schemaVersion: 1 },
		body: {
			tasks: [
				{ id: 't1', title: 'Add filter input', summary: 's', size: 'S', order: 1, dependsOn: [], acceptanceChecks: ['renders'], derivedFrom: [], tests: [] },
				{ id: 't2', title: 'Filter the list', summary: 's', size: 'S', order: 2, dependsOn: ['t1'], acceptanceChecks: ['filters'], derivedFrom: [], tests: [] },
			],
			testStrategyCoverage: [],
		},
		citations: [],
	});
	// the Task artifacts the approval of the plan makes: a Task's issue is recorded on its Task artifact
	seedTaskHeads(s.repo, HASH, 's1', ['t1', 't2'], CREATED);
	return { ...s, planJson };
}

/** One call reduced to its shape: the repo path, titles and bodies are masked. */
function shapeOf(call: readonly string[]): string {
	const args = call.slice(1).map((a, i, all) => (all[i - 1] === '-C' ? '<repo>' : a));
	return args.map(a => (a.startsWith('title=') || a.startsWith('body=') ? `${a.split('=')[0]}=…` : a)).join(' ');
}

async function runAll(s: ReturnType<typeof setupWithPlan>) {
	return [await autoPushEpicOnHld(s.hldJson), await autoPushStoryOnLld(s.lldJson), await autoPushTasksOnPlan(s.planJson)];
}

const API_ISSUES = 'api -i -X POST repos/acme/demo/issues';
const LABEL = (name: string): string => `label create ${name} --repo acme/demo --force`;
const UNIT = (suffix: string): string => `insrc:unit:${HASH}${suffix}`;
/** The guard's listing of every issue carrying the unit label. */
const LABEL_LIST = (suffix: string): string => `api --paginate repos/acme/demo/issues?state=all&per_page=100&labels=epic%3Ademo-feature,${UNIT(suffix).replace(/:/g, '%3A')} -q .[] | select(.pull_request | not) | .number`;
const TITLE_LIST = 'api --paginate repos/acme/demo/issues?state=all&per_page=100 -q .[] | select(.pull_request | not) | {number, title}';
const GATE = ['-C <repo> remote get-url origin', 'auth status'];
const TYPED = (labels: string[], type: string): string => `${API_ISSUES} -f title=… -f body=… ${labels.map(l => `-f labels[]=${l}`).join(' ')} -f type=${type}`;

test('the three push functions run one path through the adapter: the issues, the sub-issue links, the milestones, the persisted refs and the binding, with failing side effects reported and not thrown', async () => {
	// Plain run: results, the creates (typed, labelled, linked) and the persisted meta.
	const gh = makeFailableGh();
	installExecStandIn(gh.fn);
	const s = setupWithPlan();
	try {
		const [epic, story, tasks] = await runAll(s);
		assert.deepEqual([epic.status, story.status, tasks.status], ['created', 'created', 'created']);
		const shapes = gh.calls.filter(c => c[0] === 'gh' || c[0] === 'git').map(shapeOf);
		assert.ok(shapes.includes(TYPED(['insrc:epic', 'epic:demo-feature', UNIT('')], 'Epic')), 'the Epic is created typed, with its unit label');
		assert.ok(shapes.includes(TYPED(['insrc:story', 'epic:demo-feature', UNIT(':s1')], 'Story')));
		assert.ok(shapes.includes(TYPED(['insrc:task', 'epic:demo-feature', UNIT(':s1:t1')], 'Task')));
		assert.ok(shapes.includes(TYPED(['insrc:task', 'epic:demo-feature', UNIT(':s1:t2')], 'Task')));
		assert.ok(shapes.includes('api -X POST repos/acme/demo/issues/1/sub_issues -F sub_issue_id=1002'), 'the Story is linked under the Epic');
		assert.ok(shapes.includes('api -X POST repos/acme/demo/issues/2/sub_issues -F sub_issue_id=1003'), 'and the Tasks under the Story');
		const strip = (jsonPath: string): Record<string, unknown> => { const { pushedAt: _p, ...rest } = trackerOf(jsonPath) as Record<string, unknown>; return rest; };
		assert.deepEqual(strip(s.hldJson), {}, 'the HLD holds no ref');
		assert.deepEqual(strip(s.lldJson), {}, 'the LLD holds no ref');
		assert.deepEqual(strip(s.planJson), {}, 'the plan holds no Task record');
		// the Epic's head and the Story's head are bound to their issues
		const bound = (path: string): string | undefined => (JSON.parse(readFileSync(path, 'utf8')) as { meta: { envelope?: { binding?: { reference: { entityId: string } } } } }).meta.envelope?.binding?.reference.entityId;
		assert.equal(bound(artifactJsonPath(s.repo, `EPIC-${HASH}`)), 'acme/demo#1');
		assert.equal(bound(artifactJsonPath(s.repo, `STORY-${HASH}-s1`)), 'acme/demo#2');
		// and each Task to its issue, on its Task artifact
		assert.equal(bound(artifactJsonPath(s.repo, `TASK-${HASH}-s1-t1`)), 'acme/demo#3');
		assert.equal(bound(artifactJsonPath(s.repo, `TASK-${HASH}-s1-t2`)), 'acme/demo#4');
	} finally { s.cleanup(); }

	// Milestones switched on: the Epic and the Story are attached to the Epic's milestone.
	const ms = makeFailableGh();
	installExecStandIn(ms.fn);
	const m = setupWithPlan(true);
	try {
		await runAll(m);
		const shapes = ms.calls.filter(c => c[0] === 'gh').map(shapeOf);
		assert.ok(shapes.includes('api -X POST repos/acme/demo/milestones -f title=…'));
		assert.ok(shapes.includes('issue edit 1 -m demo-feature -R acme/demo'));
		assert.ok(shapes.includes('issue edit 2 -m demo-feature -R acme/demo'));
	} finally { m.cleanup(); }

	// Side effects that fail are reported and never fail a push: links stay pending, the comments and the task list are extrasFailed.
	for (const [name, failOn] of [
		['links', (a: readonly string[]) => a.some(x => x.includes('sub_issues'))],
		['comments', (a: readonly string[]) => a[0] === 'issue' && a[1] === 'comment'],
		['body edit', (a: readonly string[]) => a[0] === 'issue' && (a[1] === 'view' || a[1] === 'edit')],
	] as const) {
		const f = makeFailableGh(failOn);
		installExecStandIn(f.fn);
		const x = setupWithPlan(true);
		try {
			const results = await runAll(x);
			assert.deepEqual(results.map(r => r.status), ['created', 'created', 'created'], name);
			if (name !== 'links') assert.ok(results.some(r => (r.status === 'created' || r.status === 'already-exists') && (r.extrasFailed?.length ?? 0) > 0), `${name} is reported as extrasFailed`);
		} finally { x.cleanup(); }
	}

	// A label that cannot be made fails the push before any issue is created: the issue could not be found again without it.
	const lf = makeFailableGh(a => a[0] === 'label');
	installExecStandIn(lf.fn);
	const l = setupWithPlan();
	try {
		const r = await autoPushEpicOnHld(l.hldJson);
		assert.equal(r.status, 'failed');
		assert.match(r.status === 'failed' ? r.reason : '', /the label .* could not be created/);
		assert.ok(!lf.calls.some(c => c.includes('POST') && c.some(a => a.endsWith('/issues'))), 'nothing was created');
	} finally { l.cleanup(); }

	// Fail-open when gh is unavailable: every push is skipped and no tracker call is made.
	const down = makeFailableGh(() => true);
	installExecStandIn(down.fn);
	const d = setupWithPlan();
	try {
		assert.deepEqual((await runAll(d)).map(r => r.status), ['skipped', 'skipped', 'skipped']);
		assert.equal(down.calls.filter(c => c[0] === 'gh').every(c => c[1] === 'api' && c[2] === 'user'), true);
		assert.equal((JSON.parse(readFileSync(d.defineJson, 'utf8')) as { meta: { envelope?: unknown } }).meta.envelope, undefined, 'no tracker, no binding');
	} finally { d.cleanup(); }
});

test('a failing lookup in front of the create is a failed result, never a throw, and creates nothing', async () => {
	const gh = makeFailableGh(a => a[0] === 'issue' && a[1] === 'list');
	installExecStandIn(gh.fn);
	const s = setupWithPlan();
	try {
		const r = await autoPushEpicOnHld(s.hldJson);
		assert.equal(r.status, 'failed');
		assert.match(r.status === 'failed' ? r.reason : '', /cannot look up the issue for epic/);
		const shapes = gh.calls.filter(c => c[0] === 'gh').map(shapeOf);
		assert.ok(shapes.some(x => x.startsWith('issue list ')), 'the lookup ran');
		assert.ok(!shapes.some(x => x.startsWith('api -i -X POST repos/acme/demo/issues ')), 'and no issue was created');
		assert.deepEqual(trackerOf(s.hldJson), {}, 'nothing persisted');
	} finally { s.cleanup(); }
});

test('a failing create is reported as a failed result, not thrown', async () => {
	const failCreate = (label: string) => (a: readonly string[]) => a[0] === 'api' && a.some(x => x === `labels[]=${label}`);
	const epic = makeFailableGh(failCreate('insrc:epic'));
	installExecStandIn(epic.fn);
	const s = setupWithPlan();
	try {
		const r = await autoPushEpicOnHld(s.hldJson);
		assert.equal(r.status, 'failed');
		assert.match(r.status === 'failed' ? r.reason : '', /boom/);
		assert.deepEqual(trackerOf(s.hldJson), {}, 'nothing persisted for a failed create');
	} finally { s.cleanup(); }

	// Story and Task creates fail the same way, as a result and not a throw.
	const story = makeFailableGh(failCreate('insrc:story'));
	installExecStandIn(story.fn);
	const t = setupWithPlan();
	try {
		await autoPushEpicOnHld(t.hldJson);
		const r = await autoPushStoryOnLld(t.lldJson);
		assert.equal(r.status, 'failed');
		assert.match(r.status === 'failed' ? r.reason : '', /the Story issue could not be ensured: boom/);
	} finally { t.cleanup(); }

	const task = makeFailableGh(failCreate('insrc:task'));
	installExecStandIn(task.fn);
	const u = setupWithPlan();
	try {
		await autoPushEpicOnHld(u.hldJson);
		await autoPushStoryOnLld(u.lldJson);
		const r = await autoPushTasksOnPlan(u.planJson);
		assert.equal(r.status, 'failed');
		assert.match(r.status === 'failed' ? r.reason : '', /task t1: boom/);
	} finally { u.cleanup(); }
});

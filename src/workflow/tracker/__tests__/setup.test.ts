/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Unit tests for the tracker-setup engine — driven entirely against a
 * fake `gh`/`git` via `installExecStandIn`, with the github config
 * redirected off the real `~/.insrc/repo-config.json` through
 * `INSRC_REPO_CONFIG`.
 *
 * Run: npx tsx --test src/workflow/tracker/__tests__/setup.test.ts
 */

import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { installExecStandIn } from '../../__tests__/helpers/exec-stand-in.js';
import { runTrackerSetup } from '../setup.js';
import { _setApprovalGateForTests } from '../../../daemon/tools/executor.js';
import { _setWorkflowToolDepsForTests } from '../registry-table.js';

const REPO = mkdtempSync(join(tmpdir(), 'insrc-setup-repo-'));   // a real directory: the git stand-in runs with it as cwd
after(() => rmSync(REPO, { recursive: true, force: true }));
const SCOPE_REFRESH = 'gh auth refresh -h github.com -s admin:org,project,read:project';

// ---------------------------------------------------------------------------
// A configurable fake `gh` + `git`, keyed on the joined argv.
// ---------------------------------------------------------------------------

interface FakeOpts {
	readonly authOk?:        boolean;    // default true
	readonly scopes?:        readonly string[];  // default all present
	readonly scopesFail?:    boolean;    // `gh api -i /user` throws
	readonly existingTypes?: readonly string[];  // GraphQL issueTypes nodes
	readonly orgIsNull?:     boolean;    // GraphQL organization is null (personal account)
	readonly repoTypes?:     readonly string[];  // REST repos/acme/demo/issue-types answer; undefined = the read fails
	readonly login?:         string;     // `gh api user` login; default 'acme'
	readonly ownerType?:     'User' | 'Organization';  // `gh api users/acme` account type; default 'Organization'
	readonly ownerTypeFail?: boolean;    // `gh api users/acme` fails (owner type unknown)
}

function fakeGh(o: FakeOpts = {}) {
	const authOk = o.authOk ?? true;
	const scopes = o.scopes ?? ['repo', 'admin:org', 'project'];
	const existingTypes = o.existingTypes ?? ['Epic', 'Story'];
	const calls: string[][] = [];
	const fn = ((cmd: string, args: readonly string[]) => {
		calls.push([cmd, ...args]);
		const a = args.join(' ');
		if (cmd === 'git') {
			if (a === 'remote -v') return 'origin\tgit@github.com:acme/demo.git (fetch)\norigin\tgit@github.com:acme/demo.git (push)\n';
			return '';
		}
		// cmd === 'gh'
		if (a === 'api user') { if (!authOk) throw new Error('gh not authenticated'); return JSON.stringify({ login: o.login ?? 'acme' }); }
		if (a === 'api -i /user') {
			if (o.scopesFail === true) throw new Error('api failed');
			return `HTTP/2.0 200 OK\r\nX-Oauth-Scopes: ${scopes.join(', ')}\r\nContent-Type: application/json\r\n\r\n{"login":"acme"}`;
		}
		if (a === 'api users/acme') { if (o.ownerTypeFail === true) throw new Error('api failed'); return JSON.stringify({ login: 'acme', type: o.ownerType ?? 'Organization' }); }
		if (a.startsWith('api graphql')) {
			if (o.orgIsNull === true) return JSON.stringify({ data: { organization: null } });
			return JSON.stringify({ data: { organization: { issueTypes: { nodes: existingTypes.map(name => ({ name })) } } } });
		}
		if (o.repoTypes !== undefined && a.includes('repos/acme/demo/issue-types')) return JSON.stringify(o.repoTypes.map(name => ({ name })));
		if (a.startsWith('label create')) return '';
		if (a.includes('/orgs/acme/issue-types')) return '';
		if (a.startsWith('project create')) return JSON.stringify({ number: 7, url: 'https://github.com/orgs/acme/projects/7' });
		if (a.startsWith('project field-create')) return '';
		if (a.startsWith('issue list')) return JSON.stringify([{ number: 1, url: 'https://github.com/acme/demo/issues/1' }, { number: 2, url: 'https://github.com/acme/demo/issues/2' }]);
		if (a.startsWith('project list')) return JSON.stringify({ projects: [] });
		if (a.startsWith('project item-add')) return '';
		return '';
	}) as unknown as Parameters<typeof installExecStandIn>[0];
	return { fn, calls };
}

/** Fresh temp dir + INSRC_REPO_CONFIG pointing at a repo-config.json inside it. */
function withCfg(seed?: unknown): { cfgPath: string; dir: string } {
	const dir = mkdtempSync(join(tmpdir(), 'insrc-setup-'));
	const cfgPath = join(dir, 'repo-config.json');
	if (seed !== undefined) writeFileSync(cfgPath, JSON.stringify(seed, null, 2));
	process.env['INSRC_REPO_CONFIG'] = cfgPath;
	_setWorkflowToolDepsForTests({ approvalMode: 'auto' });   // issue-type and project writes are common-class calls
	_setApprovalGateForTests(() => ({ async ask(r) { return { requestId: r.requestId, decision: 'approve' }; } }));   // approvals asked for in a real run are answered yes
	return { cfgPath, dir };
}

function cleanup(dir: string): void {
	delete process.env['INSRC_REPO_CONFIG'];
	installExecStandIn();
	_setWorkflowToolDepsForTests();
	_setApprovalGateForTests(undefined);
	rmSync(dir, { recursive: true, force: true });
}

const stepFor = (report: { steps: readonly { key: string }[] }, key: string) =>
	report.steps.find(s => s.key === key);

// ---------------------------------------------------------------------------
// (a) all-green path — no manual steps
// ---------------------------------------------------------------------------

test('all-green: auth ok, scopes present, config exists, labels/types already, project skipped → manualRemaining 0', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	installExecStandIn(fakeGh().fn);
	try {
		const report = await runTrackerSetup(REPO);   // includeProject defaults false
		for (const s of report.steps) {
			assert.ok(s.status === 'done' || s.status === 'already' || s.status === 'skipped',
				`step ${s.key} should be done/already/skipped, got ${s.status}`);
		}
		assert.equal(report.manualRemaining, 0);
		assert.equal(stepFor(report, 'gh-auth')?.status, 'already');
		assert.equal(stepFor(report, 'oauth-scopes')?.status, 'already');
		assert.equal(stepFor(report, 'config')?.status, 'already');
		assert.equal(stepFor(report, 'labels')?.status, 'done');
		assert.equal(stepFor(report, 'issue-types')?.status, 'already');
		assert.equal(stepFor(report, 'project')?.status, 'skipped');
		// views step is NOT emitted when no project is in scope
		assert.equal(stepFor(report, 'project-views'), undefined);
	} finally { cleanup(dir); }
});

// ---------------------------------------------------------------------------
// (b) missing-scope path — issue-types + project become manual
// ---------------------------------------------------------------------------

test('missing scopes: issue-types + project are manual carrying the refresh command', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	installExecStandIn(fakeGh({ scopes: ['repo'], login: 'octo', existingTypes: [] }).fn);   // no admin:org, no project; org has no types yet
	try {
		const report = await runTrackerSetup(REPO, { includeProject: true });

		const types = stepFor(report, 'issue-types');
		assert.equal(types?.status, 'manual');
		assert.equal(types?.action, 'gh auth refresh -h github.com -s admin:org', 'the issue-types step asks only for its own scope');

		const project = stepFor(report, 'project');
		assert.equal(project?.status, 'manual');
		assert.equal(project?.action, 'gh auth refresh -h github.com -s project,read:project', 'the project step asks only for its own scopes');

		// the scopes step itself flags the gap
		assert.equal(stepFor(report, 'oauth-scopes')?.status, 'manual');
		assert.equal(stepFor(report, 'oauth-scopes')?.action, SCOPE_REFRESH);

		// oauth-scopes + issue-types + project + views
		assert.equal(report.manualRemaining, 4);
	} finally { cleanup(dir); }
});

// ---------------------------------------------------------------------------
// (b2) personal account — org issue types are not available, the repo-level list is
// ---------------------------------------------------------------------------

test('personal account with repo-level Epic/Story types: issue-types is already (no admin:org needed)', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	installExecStandIn(fakeGh({ scopes: ['repo'], orgIsNull: true, ownerType: 'User', repoTypes: ['Task', 'Epic', 'Story'] }).fn);   // no admin:org; owner is a personal account
	try {
		const report = await runTrackerSetup(REPO);
		const types = stepFor(report, 'issue-types');
		assert.equal(types?.status, 'already');
		assert.match(types?.detail ?? '', /repo-level/);
	} finally { cleanup(dir); }
});

test('personal account without Epic/Story in the repo list: issue-types is manual naming what the repo offers', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	installExecStandIn(fakeGh({ scopes: ['repo'], orgIsNull: true, ownerType: 'User', repoTypes: ['Task'] }).fn);
	try {
		const report = await runTrackerSetup(REPO);
		const types = stepFor(report, 'issue-types');
		assert.equal(types?.status, 'manual');
		assert.equal(types?.action, undefined, 'a personal account gets guidance, not an org-scope refresh');
		assert.match(types?.detail ?? '', /missing Epic, Story/);
		assert.match(types?.detail ?? '', /personal account/);
		assert.match(types?.detail ?? '', /offers \(Task\)/);
	} finally { cleanup(dir); }
});

// ---------------------------------------------------------------------------
// (b3) owner type and three-state repo list — no org writes for personal owners, no confusion of empty/unreadable
// ---------------------------------------------------------------------------

test('personal account WITH admin:org scope and partial repo list: manual with personal guidance, zero org POSTs', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	const f = fakeGh({ ownerType: 'User', repoTypes: ['Task'] });   // all scopes incl. admin:org; owner is a personal account
	installExecStandIn(f.fn);
	try {
		const report = await runTrackerSetup(REPO);
		const types = stepFor(report, 'issue-types');
		assert.equal(types?.status, 'manual');
		assert.match(types?.detail ?? '', /personal account/);
		assert.ok(!f.calls.some(c => c.includes('POST') && c.some(a => a.startsWith('orgs/') && a.includes('/issue-types'))), `no org issue-type POSTs: ${f.calls.map(c => c.join(' ')).join(' | ')}`);
		// the scope step does not demand admin:org from a personal account
		const scopes = stepFor(report, 'oauth-scopes');
		assert.equal(scopes?.status, 'already', 'all required scopes (project only) are present');
	} finally { cleanup(dir); }
});

test('org owner with readable EMPTY repo list but org-level Epic/Story: manual (not enabled for the repo), zero org POSTs, not "already"', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	const f = fakeGh({ login: 'octo', repoTypes: [] });   // owner 'acme' is an org; repo offers no native types; org defines Epic/Story
	installExecStandIn(f.fn);
	try {
		const report = await runTrackerSetup(REPO);
		const types = stepFor(report, 'issue-types');
		assert.equal(types?.status, 'manual');
		assert.match(types?.detail ?? '', /not enabled for acme\/demo/);
		assert.ok(!f.calls.some(c => c.includes('POST') && c.some(a => a.startsWith('orgs/') && a.includes('/issue-types'))), 'no org issue-type POSTs');
	} finally { cleanup(dir); }
});

test('personal account, repo list complete, only the project scope: every step done/already, manualRemaining 0', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	installExecStandIn(fakeGh({ scopes: ['project'], ownerType: 'User', repoTypes: ['Task', 'Epic', 'Story'] }).fn);   // personal owner; no admin:org needed
	try {
		const report = await runTrackerSetup(REPO);
		assert.equal(stepFor(report, 'oauth-scopes')?.status, 'already');
		const types = stepFor(report, 'issue-types');
		assert.equal(types?.status, 'already');
		assert.match(types?.detail ?? '', /repo-level/);
		assert.equal(report.manualRemaining, 0);
	} finally { cleanup(dir); }
});

test('collaborator on a personal repo (login differs from owner): still detected via account type, zero org POSTs', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	const f = fakeGh({ ownerType: 'User', login: 'octo', repoTypes: ['Task'] });   // scopes incl. admin:org; the authenticated user is NOT the owner
	installExecStandIn(f.fn);
	try {
		const report = await runTrackerSetup(REPO);
		const types = stepFor(report, 'issue-types');
		assert.equal(types?.status, 'manual');
		assert.match(types?.detail ?? '', /personal account/);
		assert.ok(!f.calls.some(c => c.includes('POST') && c.some(a => a.startsWith('orgs/') && a.includes('/issue-types'))), 'no org issue-type POSTs');
	} finally { cleanup(dir); }
});

test('personal owner with UNREADABLE repo list and admin:org present: manual personal guidance, zero org POSTs', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	const f = fakeGh({ ownerType: 'User' });   // repoTypes undefined → the repo-level read fails; all scopes incl. admin:org
	installExecStandIn(f.fn);
	try {
		const report = await runTrackerSetup(REPO);
		const types = stepFor(report, 'issue-types');
		assert.equal(types?.status, 'manual');
		assert.match(types?.detail ?? '', /personal account/);
		assert.ok(!f.calls.some(c => c.includes('POST') && c.some(a => a.startsWith('orgs/') && a.includes('/issue-types'))), 'no org issue-type POSTs even with admin:org');
	} finally { cleanup(dir); }
});

test('scopes are derived from the steps actually run: base setup (no --project) does not demand the project scope', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	installExecStandIn(fakeGh({ scopes: ['repo', 'admin:org'] }).fn);   // no project scope, project step skipped
	try {
		const report = await runTrackerSetup(REPO);   // includeProject defaults false
		const scopes = stepFor(report, 'oauth-scopes');
		assert.equal(scopes?.status, 'already', 'admin:org present and project not required');
		assert.equal(stepFor(report, 'project')?.status, 'skipped');
	} finally { cleanup(dir); }
});

test('failed scope lookup for a personal owner offers no org-scope refresh', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	installExecStandIn(fakeGh({ ownerType: 'User', scopesFail: true }).fn);   // scope read fails; nothing is required for a personal owner without --project
	try {
		const report = await runTrackerSetup(REPO);
		const scopes = stepFor(report, 'oauth-scopes');
		assert.equal(scopes?.status, 'already');
		assert.ok(!/admin:org/.test(scopes?.detail ?? '') && !/admin:org/.test(scopes?.action ?? ''), 'no admin:org demanded or offered');
	} finally { cleanup(dir); }
});

test('collaborator with UNREADABLE owner lookup: unknown owner type never reaches org writes (readable-partial and unreadable repo list)', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	for (const repoTypes of [['Task'], undefined] as (readonly string[] | undefined)[]) {
		const f = fakeGh({ ownerTypeFail: true, login: 'octo', repoTypes });   // users/acme fails; login differs from owner → unknown; admin:org present
		installExecStandIn(f.fn);
		try {
			const report = await runTrackerSetup(REPO);
			const types = stepFor(report, 'issue-types');
			assert.equal(types?.status, 'manual');
			assert.match(types?.detail ?? '', /could not determine whether owner/);
			assert.ok(!f.calls.some(c => c.includes('POST') && c.some(a => a.startsWith('orgs/') && a.includes('/issue-types'))), `no org issue-type POSTs (repoTypes=${JSON.stringify(repoTypes)})`);
		} finally { cleanup(dir); }
	}
});

test('positive control: a confirmed org owner with admin:org and no existing types DOES get org POSTs (the zero-POST assertions above are not vacuous)', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	const f = fakeGh({ existingTypes: [] });   // org owner (default), repo list unreadable, org list empty, admin:org present
	installExecStandIn(f.fn);
	try {
		const report = await runTrackerSetup(REPO);
		const types = stepFor(report, 'issue-types');
		assert.equal(types?.status, 'done');
		const orgPosts = f.calls.filter(c => c.includes('POST') && c.some(a => a.startsWith('orgs/') && a.includes('/issue-types')));
		assert.equal(orgPosts.length, 2, 'Epic and Story are created at the org level');
	} finally { cleanup(dir); }
});

test('ready org repo with a repo-only token: no admin:org demanded (types already present at repo level)', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	installExecStandIn(fakeGh({ scopes: ['repo'], repoTypes: ['Task', 'Epic', 'Story'] }).fn);   // org owner, repo list complete, no admin:org
	try {
		const report = await runTrackerSetup(REPO);
		assert.equal(stepFor(report, 'oauth-scopes')?.status, 'already', 'no scopes required: types complete, no project');
		assert.equal(stepFor(report, 'issue-types')?.status, 'already');
	} finally { cleanup(dir); }
});

test('unknown owner with a repo-only token: no org-scope refresh offered', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	installExecStandIn(fakeGh({ scopes: ['repo'], ownerTypeFail: true, login: 'octo' }).fn);
	try {
		const report = await runTrackerSetup(REPO);
		const scopes = stepFor(report, 'oauth-scopes');
		assert.equal(scopes?.status, 'already');
		assert.ok(!/admin:org/.test(scopes?.detail ?? '') && !/admin:org/.test(scopes?.action ?? ''));
	} finally { cleanup(dir); }
});

test('org that genuinely needs types, base setup (no --project): refresh asks only for admin:org', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	installExecStandIn(fakeGh({ scopes: ['repo'], existingTypes: [], repoTypes: ['Task'] }).fn);   // org owner, repo partial, org list empty, no admin:org, no project
	try {
		const report = await runTrackerSetup(REPO);
		const scopes = stepFor(report, 'oauth-scopes');
		assert.equal(scopes?.status, 'manual');
		assert.equal(scopes?.action, 'gh auth refresh -h github.com -s admin:org', 'no project scopes when the project step is skipped');
		assert.equal(stepFor(report, 'issue-types')?.status, 'manual');
	} finally { cleanup(dir); }
});

test('the repo type list is read exactly once per run (scope checklist and issue-types step share one lookup)', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	const f = fakeGh({ scopes: ['repo'], repoTypes: ['Task', 'Epic', 'Story'] });
	installExecStandIn(f.fn);
	try {
		const report = await runTrackerSetup(REPO);
		assert.equal(stepFor(report, 'issue-types')?.status, 'already');
		assert.equal(stepFor(report, 'oauth-scopes')?.status, 'already');
		assert.equal(f.calls.filter(c => c.join(' ').includes('repos/acme/demo/issue-types')).length, 1, 'one repo-list read per run');
	} finally { cleanup(dir); }
});

test('org whose Epic/Story exist at org level but are unavailable to the repo: checklist agrees with the step (no admin:org, settings guidance)', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	installExecStandIn(fakeGh({ scopes: ['repo'], repoTypes: ['Task'] }).fn);   // org owner, types defined at org level (default existingTypes), repo offers only Task, no admin:org
	try {
		const report = await runTrackerSetup(REPO);
		assert.equal(stepFor(report, 'oauth-scopes')?.status, 'already', 'no org create needed, so no admin:org demanded');
		const types = stepFor(report, 'issue-types');
		assert.equal(types?.status, 'manual');
		assert.match(types?.detail ?? '', /not enabled for acme\/demo/);
	} finally { cleanup(dir); }
});

// ---------------------------------------------------------------------------
// (c) missing config — the step writes it
// ---------------------------------------------------------------------------

test('missing config: the config step writes repo-config.json and reports done', async () => {
	const { cfgPath, dir } = withCfg();   // no seed → file absent
	installExecStandIn(fakeGh().fn);
	try {
		assert.equal(existsSync(cfgPath), false);
		const report = await runTrackerSetup(REPO);
		const cfg = stepFor(report, 'config');
		assert.equal(cfg?.status, 'done');
		assert.equal(existsSync(cfgPath), true);
		const written = JSON.parse(readFileSync(cfgPath, 'utf8')) as { repos?: Record<string, { type?: string; owner?: string; repo?: string; pushTasks?: boolean; commitArtifacts?: boolean }> };
		const entry = written.repos?.[REPO];
		assert.deepEqual(entry, { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true });
	} finally { cleanup(dir); }
});

// ---------------------------------------------------------------------------
// (d) views step is always manual (when a project is in scope)
// ---------------------------------------------------------------------------

test('project views step is always manual with the UI click-list', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	installExecStandIn(fakeGh().fn);   // all scopes present
	try {
		const report = await runTrackerSetup(REPO, { includeProject: true });
		const views = stepFor(report, 'project-views');
		assert.equal(views?.status, 'manual');
		assert.match(views?.detail ?? '', /type:Epic/);
		assert.match(views?.detail ?? '', /Show sub-issues/);
		// even with every scope present + the board created, views cannot be automated
		assert.equal(stepFor(report, 'project')?.status, 'done');
	} finally { cleanup(dir); }
});

// ---------------------------------------------------------------------------
// ensureLabels with a label create that times out (s1/t9)
// ---------------------------------------------------------------------------

test('ensureLabels with a timing-out label create records the label as failed and continues', async () => {
	const { dir } = withCfg({ repos: { [REPO]: { type: 'github', owner: 'acme', repo: 'demo', pushTasks: true, commitArtifacts: true } } });
	const base = fakeGh();
	const labelCalls: string[] = [];
	installExecStandIn(((cmd: string, args: readonly string[]) => {
		if (cmd === 'gh' && args[0] === 'label' && args[1] === 'create') {
			labelCalls.push(String(args[2]));
			if (args[2] === 'insrc:story') throw Object.assign(new Error('spawnSync gh ETIMEDOUT'), { code: 'ETIMEDOUT' });
		}
		return (base.fn as unknown as (c: string, a: readonly string[]) => string)(cmd, args);
	}) as unknown as Parameters<typeof installExecStandIn>[0]);
	try {
		const report = await runTrackerSetup(REPO);
		const labels = stepFor(report, 'labels') as { status: string; detail: string } | undefined;
		assert.equal(labels?.status, 'failed');
		assert.match(labels?.detail ?? '', /failed to create: insrc:story$/);
		// Every label was still attempted after the one that timed out.
		assert.ok(labelCalls.length >= 4, `expected all labels attempted, got ${labelCalls.join(', ')}`);
		assert.ok(labelCalls.indexOf('insrc:task') > labelCalls.indexOf('insrc:story'), 'continued past the timed-out label');
		// (the 10 s bound is the tool's own limit now, not an option the fake can observe)
	} finally { cleanup(dir); }
});

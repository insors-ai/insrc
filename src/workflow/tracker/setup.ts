/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Tracker-setup engine — the one-shot bootstrap behind `insrc tracker
 * setup`. It walks the (learned-by-doing) checklist that gets a GitHub
 * repo ready for the Epic/Story/Task push, performing every automatable
 * step and returning structured guidance for the steps a machine can't
 * complete (interactive auth grants + UI-only Projects views).
 *
 * Design:
 *  - Every step is idempotent (check-then-act) and NON-FATAL: a failure
 *    or a manual gate on one step still lets the rest run where their
 *    own prerequisites are met.
 *  - Steps whose prerequisite isn't met (e.g. issue types without the
 *    `admin:org` scope) return `status:'manual'` carrying the exact
 *    `action` command the user must run.
 *  - The Projects VIEWS step is UI-only and therefore ALWAYS manual — it
 *    ships the click-list in `detail`. It is only emitted when a Project
 *    is in scope (`includeProject`).
 *  - ALL gh/git calls route through the registry table (`./registry-table.js`),
 *    so this whole engine unit-tests against a stand-in `gh` binary.
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { getLogger } from '../../shared/logger.js';
import { repoConfigPath, loadRepoConfigFile, type RepoConfigFile } from '../config/repo-config.js';
import { readRepoEntry } from '../config/repo-config-store.js';
import { STATUS_LABELS } from './conventions.js';
import { createRegistryTable, workflowToolDeps } from './registry-table.js';
import type { RegistryTable } from './registry-table.js';

const log = getLogger('tracker-setup');

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type TrackerSetupStatus = 'done' | 'already' | 'manual' | 'skipped' | 'failed';

export interface TrackerSetupStep {
	readonly key:    string;
	readonly title:  string;
	readonly status: TrackerSetupStatus;
	readonly detail: string;
	/** Exact command / URL for a manual step. Omitted otherwise. */
	readonly action?: string;
}

export interface TrackerSetupReport {
	readonly steps: readonly TrackerSetupStep[];
	readonly manualRemaining: number;
}

/** A precomputed result for the config step. */
export interface ConfigOutcome {
	readonly status: 'done' | 'already' | 'failed';
	readonly detail: string;
}

export interface TrackerSetupOptions {
	/** Also create a Projects v2 board (needs the `project` scope). */
	readonly includeProject?: boolean | undefined;
	/** The config step's result, computed by the caller (the terminal client asks the
	 *  daemon, the only writer of repo-config.json). When given, the config step reports it
	 *  verbatim and does not read or write the file; without it the step runs in-process. */
	readonly configOutcome?: ConfigOutcome | undefined;
}

/** What the config step needs to do, decided without writing anything. */
export type TrackerConfigPlan =
	| { readonly status: 'already'; readonly detail: string }
	| { readonly status: 'needs-write'; readonly owner: string; readonly name: string }
	| { readonly status: 'failed'; readonly detail: string };

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** The interactive device-flow refresh that grants both gated scopes.
 *  Returned as the `action` on every scope-blocked step. */
/** A step-specific refresh command asking only for the scopes that step needs. */
const refreshFor = (scopes: readonly string[]): string => `gh auth refresh -h github.com -s ${scopes.join(',')}`;

/** Fixed tracker labels every repo needs (the per-epic `epic:<slug>`
 *  membership label is created at push time, not at setup). */
const SETUP_LABELS: readonly string[] = ['insrc:epic', 'insrc:story', 'insrc:task', ...STATUS_LABELS];

/** Org issue types the workflow relies on. Task/Bug/Feature pre-exist on
 *  most orgs; Epic + Story are the ones we create. Colors are from the
 *  fixed GitHub issue-type palette. */
const SETUP_ISSUE_TYPES: readonly { readonly name: string; readonly color: string; readonly description: string }[] = [
	{ name: 'Epic',  color: 'purple', description: 'insrc workflow Epic — a define/HLD-scoped body of work' },
	{ name: 'Story', color: 'blue',   description: 'insrc workflow Story — a user-valued slice of an Epic' },
];

/** Cap on how many existing issues we seed a fresh Project board with. */
const PROJECT_ITEM_CAP = 200;

type OwnerRepo = { readonly owner: string; readonly repo: string };

/** The repo owner's account type. Authoritative signal is users/{owner} ('User' vs 'Organization'); login equality is
 *  only a fallback that can still CONFIRM personal when that read fails — a collaborator's login differs from a personal
 *  owner's, so an unreadable account-type read plus a differing login yields undefined (unknown), never 'organization'.
 *  Never throws. Org-only writes must require a confirmed 'organization'. */
async function ownerAccountType(table: RegistryTable, owner: string): Promise<'user' | 'organization' | undefined> {
	const t = await table.ghAccountType(owner);
	if (t !== undefined) return t.toLowerCase() === 'user' ? 'user' : 'organization';
	try {
		return (await table.ghCurrentLogin()).toLowerCase() === owner.toLowerCase() ? 'user' : undefined;
	} catch {
		return undefined;
	}
}

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------

/** Run the tracker-setup checklist for a repo. Non-fatal + idempotent;
 *  see the module header. `manualRemaining` counts the steps the user
 *  still has to complete by hand. */
export async function runTrackerSetup(repoPath: string, opts: TrackerSetupOptions = {}, table: RegistryTable = createRegistryTable(workflowToolDeps(repoPath))): Promise<TrackerSetupReport> {
	const includeProject = opts.includeProject === true;
	const steps: TrackerSetupStep[] = [];

	// 1. gh CLI present + authenticated.
	const auth = await table.ghAuthOk();
	steps.push(auth.ok
		? { key: 'gh-auth', title: 'gh CLI authenticated', status: 'already', detail: 'gh is installed and authenticated' }
		: { key: 'gh-auth', title: 'gh CLI authenticated', status: 'manual', detail: auth.reason, action: 'gh auth login' });

	// owner/repo, needed by the scope check + config + every gh target step.
	const remote = await table.gitOriginOwnerRepo(repoPath);

	// Read the owner type and the repo-level issue types ONCE, up front, so the scope checklist and the issue-types
	// step agree. Required scopes come from what the steps actually need: admin:org only when a CONFIRMED organization
	// still lacks Epic/Story at the repo level (an org-level create may be needed); project only with --project.
	const issueTypeCtx: IssueTypeContext | undefined = auth.ok && remote !== null ? await readIssueTypeContext(table, remote) : undefined;
	const required = [...(issueTypeCtx?.needsOrgCreate === true ? ['admin:org'] : []), ...(includeProject ? ['project'] : [])];
	const refresh = required.length === 0 ? undefined : refreshFor([...required, ...(includeProject ? ['read:project'] : [])]);

	// 2. OAuth scopes (admin:org for org issue types, project for the board).
	let hasAdminOrg = false;
	let hasProject = false;
	if (!auth.ok) {
		steps.push({ key: 'oauth-scopes', title: 'OAuth scopes (admin:org, project)', status: 'skipped', detail: 'requires gh auth (see above)' });
	} else {
		const sc = await table.ghTokenScopes();
		if (!sc.ok) {
			steps.push(required.length === 0
				? { key: 'oauth-scopes', title: 'OAuth scopes (admin:org, project)', status: 'already', detail: `no extra scopes required for this repo (scope read failed: ${sc.reason})` }
				: { key: 'oauth-scopes', title: 'OAuth scopes (admin:org, project)', status: 'manual', detail: sc.reason, ...(refresh !== undefined ? { action: refresh } : {}) });
		} else {
			hasAdminOrg = sc.scopes.includes('admin:org');
			hasProject = sc.scopes.includes('project');
			const missing = required.filter(sc0 => !sc.scopes.includes(sc0));
			steps.push(missing.length === 0
				? { key: 'oauth-scopes', title: 'OAuth scopes (admin:org, project)', status: 'already', detail: `scopes present: ${sc.scopes.join(', ') || '(none reported)'}` }
				: { key: 'oauth-scopes', title: 'OAuth scopes (admin:org, project)', status: 'manual', detail: `missing scope(s): ${missing.join(', ')}`, ...(refresh !== undefined ? { action: refresh } : {}) });
		}
	}

	// 3. ~/.insrc/repo-config.json config (no gh needed — always runs). A caller-supplied
	// outcome is reported as is and the file is not touched.
	steps.push(opts.configOutcome !== undefined
		? { key: CONFIG_KEY, title: CONFIG_TITLE, status: opts.configOutcome.status, detail: opts.configOutcome.detail }
		: ensureConfig(repoPath, remote));

	// 4. Labels.
	steps.push(await ensureLabels(auth.ok, remote, table));

	// 5. Org issue types (Epic + Story).
	steps.push(await ensureIssueTypes(auth.ok, hasAdminOrg, remote, table, issueTypeCtx));

	// 6. Project (optional, behind --project).
	steps.push(await ensureProject(includeProject, auth.ok, hasProject, remote, table));

	// 7. Project views — UI-only, ALWAYS manual; only when a Project is in scope.
	if (includeProject) steps.push(projectViews(remote));

	const manualRemaining = steps.filter(s => s.status === 'manual').length;
	return { steps, manualRemaining };
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

const CONFIG_KEY = 'config';
const CONFIG_TITLE = '~/.insrc/repo-config.json config';

const NO_ORIGIN_DETAIL = 'could not determine owner/repo from `git remote get-url origin` — add a GitHub origin remote';

/** Detail text of a config step that wrote the entry (same text the in-process step uses). */
export function configWrittenDetail(path: string, owner: string, name: string): string {
	return `wrote ${path} for ${owner}/${name} (pushTasks + commitArtifacts on)`;
}

/** Detail text of a config step that found the entry complete. */
export function configAlreadyDetail(path: string, owner: string, name: string): string {
	return `${path} already targets ${owner}/${name}`;
}

/**
 * Decide what the config step must do, without writing. The file is read with the
 * strict reader first: a malformed file (unreadable, invalid JSON, or a null or
 * non-object top level, default, repos or own entry) is a failed plan carrying the
 * reader's message, so it is never reported as already set up and nothing is
 * dereferenced while null. Only a structurally valid file reaches the completeness
 * test the setup has always used. Never throws.
 */
export async function planTrackerConfig(repoPath: string, path: string = repoConfigPath(), table: RegistryTable = createRegistryTable(workflowToolDeps(repoPath))): Promise<TrackerConfigPlan> {
	const read = readRepoEntry(repoPath, path);
	if (!read.ok) return { status: 'failed', detail: read.error.message };
	const remote = await table.gitOriginOwnerRepo(repoPath);
	if (remote === null) return { status: 'failed', detail: NO_ORIGIN_DETAIL };
	const entry = read.entry ?? read.file.default;
	const complete = entry !== undefined
		&& entry.type === 'github'
		&& typeof entry.owner === 'string' && entry.owner.length > 0
		&& typeof entry.repo === 'string' && entry.repo.length > 0
		&& entry.pushTasks === true
		&& entry.commitArtifacts === true;
	if (complete) return { status: 'already', detail: configAlreadyDetail(path, entry.owner!, entry.repo!) };
	return { status: 'needs-write', owner: remote.owner, name: remote.repo };
}

/** Ensure the repo has a complete `type:'github'` entry (owner/repo +
 *  pushTasks + commitArtifacts). Writes/merges it when absent or
 *  incomplete. Automatable — no gh required. */
function ensureConfig(repoPath: string, remote: OwnerRepo | null): TrackerSetupStep {
	if (remote === null) {
		return { key: CONFIG_KEY, title: CONFIG_TITLE, status: 'failed', detail: NO_ORIGIN_DETAIL };
	}
	const path = repoConfigPath();
	const file = loadRepoConfigFile(path);
	const entry = file.repos?.[repoPath] ?? file.default;
	const complete = entry !== undefined
		&& entry.type === 'github'
		&& typeof entry.owner === 'string' && entry.owner.length > 0
		&& typeof entry.repo === 'string' && entry.repo.length > 0
		&& entry.pushTasks === true
		&& entry.commitArtifacts === true;
	if (complete) {
		return { key: CONFIG_KEY, title: CONFIG_TITLE, status: 'already', detail: configAlreadyDetail(path, entry!.owner!, entry!.repo!) };
	}
	const next: RepoConfigFile = {
		...file,
		repos: {
			...file.repos,
			[repoPath]: { type: 'github', owner: remote.owner, repo: remote.repo, pushTasks: true, commitArtifacts: true },
		},
	};
	try {
		if (!existsSync(dirname(path))) mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
	} catch (err) {
		return { key: CONFIG_KEY, title: CONFIG_TITLE, status: 'failed', detail: `could not write ${path}: ${(err as Error).message}` };
	}
	log.info({ path, owner: remote.owner, repo: remote.repo }, 'tracker setup: wrote github config');
	return { key: CONFIG_KEY, title: CONFIG_TITLE, status: 'done', detail: configWrittenDetail(path, remote.owner, remote.repo) };
}

const LABELS_KEY = 'labels';
const LABELS_TITLE = 'Tracker labels';

/** Idempotently upsert the fixed tracker labels (`ghCreateLabel` uses
 *  `--force`). Needs gh auth. */
async function ensureLabels(authOk: boolean, remote: OwnerRepo | null, table: RegistryTable): Promise<TrackerSetupStep> {
	if (!authOk) return { key: LABELS_KEY, title: LABELS_TITLE, status: 'skipped', detail: 'requires gh auth (see above)' };
	if (remote === null) return { key: LABELS_KEY, title: LABELS_TITLE, status: 'failed', detail: 'no owner/repo (git remote origin missing)' };
	const failed: string[] = [];
	for (const label of SETUP_LABELS) {
		if (!(await table.ghCreateLabel(remote.owner, remote.repo, label))) failed.push(label);
	}
	if (failed.length > 0) {
		return { key: LABELS_KEY, title: LABELS_TITLE, status: 'failed', detail: `failed to create: ${failed.join(', ')}` };
	}
	return { key: LABELS_KEY, title: LABELS_TITLE, status: 'done', detail: `ensured ${SETUP_LABELS.length} labels: ${SETUP_LABELS.join(', ')}` };
}

const TYPES_KEY = 'issue-types';
const TYPES_TITLE = 'Org issue types (Epic, Story)';

/** Ensure the Epic + Story issue types exist. Presence is read repo-level first
 *  (works on personal accounts), org-level via GraphQL otherwise; creation is gated
 *  on `admin:org` → manual (with the refresh command) when the scope is missing, so
 *  re-runs are `already`. */
/** Owner type + issue-type lists, read ONCE up front so the scope checklist and the issue-types step agree.
 *  `undefined` fields are recorded lookup failures — never re-probed. */
interface IssueTypeContext {
	readonly ownerType: 'user' | 'organization' | undefined;
	readonly repoTypes: readonly string[] | undefined;
	readonly orgTypes: readonly string[] | undefined;
	/** True when an org-level CREATE may be needed (confirmed org, types missing at repo level, not already defined at org level). */
	readonly needsOrgCreate: boolean;
}

async function readIssueTypeContext(table: RegistryTable, remote: OwnerRepo): Promise<IssueTypeContext> {
	const ownerType = await ownerAccountType(table, remote.owner);
	const repoTypes = await table.ghListRepoIssueTypes(remote.owner, remote.repo);
	const orgTypes = ownerType === 'organization' ? await table.ghListOrgIssueTypes(remote.owner) : undefined;
	const missing = repoTypes !== undefined
		? SETUP_ISSUE_TYPES.filter(t => !repoTypes.some(n => n.toLowerCase() === t.name.toLowerCase()))
		: SETUP_ISSUE_TYPES;
	// the same create-vs-enable decision the issue-types step makes: types already defined at the org level but
	// unavailable to the repo need settings, not org creates
	const needsOrgCreate = ownerType === 'organization' && missing.length > 0
		&& (orgTypes === undefined || missing.some(t => !orgTypes.some(n => n.toLowerCase() === t.name.toLowerCase())));
	return { ownerType, repoTypes, orgTypes, needsOrgCreate };
}

async function ensureIssueTypes(authOk: boolean, hasAdminOrg: boolean, remote: OwnerRepo | null, table: RegistryTable, ctx?: IssueTypeContext): Promise<TrackerSetupStep> {
	if (!authOk) return { key: TYPES_KEY, title: TYPES_TITLE, status: 'skipped', detail: 'requires gh auth (see above)' };
	if (remote === null) return { key: TYPES_KEY, title: TYPES_TITLE, status: 'failed', detail: 'no owner/repo (git remote origin missing)' };
	const org = remote.owner;
	// The repo-level list (repos/{owner}/{repo}/issue-types) also works on personal accounts, where the org endpoints do
	// not, and it answers the question issue creation actually asks: which types does THIS repo offer?
	// undefined = the read failed — never confused with a successful empty list.
	const repoTypes = ctx !== undefined ? ctx.repoTypes : await table.ghListRepoIssueTypes(org, remote.repo);
	if (repoTypes !== undefined) {
		const has = (name: string): boolean => repoTypes.some(n => n.toLowerCase() === name.toLowerCase());
		const missing = SETUP_ISSUE_TYPES.filter(t => !has(t.name)).map(t => t.name);
		// a complete repo-level list is `already` regardless of org scopes — checked before any scope or org call
		if (missing.length === 0) {
			return { key: TYPES_KEY, title: TYPES_TITLE, status: 'already', detail: `issue types already present (repo-level): ${repoTypes.join(', ')}` };
		}
		// owner type decides what creation could even mean: a personal account has no org to write issue types to,
		// and an UNKNOWN owner must not be sent down org-only writes either (a collaborator's repo may be personal)
		const ownerType = ctx !== undefined ? ctx.ownerType : await ownerAccountType(table, org);
		if (ownerType === 'user') {
			return { key: TYPES_KEY, title: TYPES_TITLE, status: 'manual', detail: `missing ${missing.join(', ')}; owner '${org}' is a personal account (no org issue types exist) — create them in the account's Issue types settings, or set epicIssueType/storyIssueType in the repo config to a type the repo offers (${repoTypes.join(', ') || 'none'})` };
		}
		if (ownerType === undefined) {
			return { key: TYPES_KEY, title: TYPES_TITLE, status: 'manual', detail: `could not determine whether owner '${org}' is an organization (users/${org} unreadable) — if it is one, re-run with the \`admin:org\` scope; the repo currently offers: ${repoTypes.join(', ') || 'none'}` };
		}
		// confirmed organization: types defined at the org level but not enabled for this repo need repo-settings action, not org writes
		const orgTypes = ctx?.orgTypes ?? await table.ghListOrgIssueTypes(org);
		const notAvailable = missing.filter(n => orgTypes.some(t => t.toLowerCase() === n.toLowerCase()));
		if (notAvailable.length > 0) {
			return { key: TYPES_KEY, title: TYPES_TITLE, status: 'manual', detail: `${notAvailable.join(', ')} exist at the org level but are not enabled for ${org}/${remote.repo} — enable them in the repo's issue-type settings (the repo offers: ${repoTypes.join(', ') || 'none'})` };
		}
		if (!hasAdminOrg) {
			return { key: TYPES_KEY, title: TYPES_TITLE, status: 'manual', detail: `missing ${missing.join(', ')}; creating org issue types needs the \`admin:org\` scope`, action: refreshFor(['admin:org']) };
		}
		const created: string[] = [];
		const failed: string[] = [];
		for (const t of SETUP_ISSUE_TYPES) {
			if (has(t.name)) continue;
			if (await table.ghCreateOrgIssueType(org, t.name, t.color, t.description)) created.push(t.name);
			else failed.push(t.name);
		}
		if (failed.length > 0) {
			return { key: TYPES_KEY, title: TYPES_TITLE, status: 'failed', detail: `created ${created.join(', ') || 'none'}; failed ${failed.join(', ')}` };
		}
		return { key: TYPES_KEY, title: TYPES_TITLE, status: 'done', detail: `created: ${created.join(', ')} (repo-level view: ${repoTypes.join(', ') || 'none'})` };
	}
	// repo list unreadable: only a CONFIRMED organization goes down the org-level path — a personal or unknown
	// owner must not receive org writes (or an admin:org demand) here
	const ownerType = ctx !== undefined ? ctx.ownerType : await ownerAccountType(table, org);
	if (ownerType === 'user') {
		return { key: TYPES_KEY, title: TYPES_TITLE, status: 'manual', detail: `owner '${org}' is a personal account (no org issue types exist) and the repo-level type list is unreadable — create Epic/Story in the account's Issue types settings, or set epicIssueType/storyIssueType in the repo config to a type the repo offers` };
	}
	if (ownerType === undefined) {
		return { key: TYPES_KEY, title: TYPES_TITLE, status: 'manual', detail: `could not determine whether owner '${org}' is an organization (users/${org} unreadable) and the repo-level type list is unreadable — if '${org}' is an org, re-run with the \`admin:org\` scope` };
	}
	// confirmed organization: fall back to the org-level path — types already present need no scope and no writes
	const existing = ctx?.orgTypes ?? await table.ghListOrgIssueTypes(org);
	const already = SETUP_ISSUE_TYPES.filter(t => existing.some(n => n.toLowerCase() === t.name.toLowerCase())).map(t => t.name);
	if (already.length === SETUP_ISSUE_TYPES.length) {
		return { key: TYPES_KEY, title: TYPES_TITLE, status: 'already', detail: `issue types already present: ${already.join(', ')}` };
	}
	if (!hasAdminOrg) {
		return { key: TYPES_KEY, title: TYPES_TITLE, status: 'manual', detail: 'creating org issue types needs the `admin:org` scope', action: refreshFor(['admin:org']) };
	}
	const created: string[] = [];
	const failed: string[] = [];
	for (const t of SETUP_ISSUE_TYPES) {
		if (already.includes(t.name)) continue;
		if (await table.ghCreateOrgIssueType(org, t.name, t.color, t.description)) created.push(t.name);
		else failed.push(t.name);
	}
	if (failed.length > 0) {
		return { key: TYPES_KEY, title: TYPES_TITLE, status: 'failed', detail: `created ${created.join(', ') || 'none'}; failed ${failed.join(', ')} — is '${org}' an organization (personal accounts have no org issue types)?` };
	}
	if (created.length === 0) {
		return { key: TYPES_KEY, title: TYPES_TITLE, status: 'already', detail: `issue types already present: ${already.join(', ')}` };
	}
	return { key: TYPES_KEY, title: TYPES_TITLE, status: 'done', detail: `created: ${created.join(', ')}${already.length > 0 ? `; already present: ${already.join(', ')}` : ''}` };
}

const PROJECT_KEY = 'project';
const PROJECT_TITLE = 'GitHub Project board';

/** Create the Projects v2 board, add its `Size` field, and seed it with
 *  the existing issues. Optional (behind --project) and gated on the
 *  `project` scope → manual when missing. */
async function ensureProject(includeProject: boolean, authOk: boolean, hasProject: boolean, remote: OwnerRepo | null, table: RegistryTable): Promise<TrackerSetupStep> {
	if (!includeProject) return { key: PROJECT_KEY, title: PROJECT_TITLE, status: 'skipped', detail: 'pass --project to create a Projects v2 board' };
	if (!authOk) return { key: PROJECT_KEY, title: PROJECT_TITLE, status: 'skipped', detail: 'requires gh auth (see above)' };
	if (remote === null) return { key: PROJECT_KEY, title: PROJECT_TITLE, status: 'failed', detail: 'no owner/repo (git remote origin missing)' };
	if (!hasProject) {
		return { key: PROJECT_KEY, title: PROJECT_TITLE, status: 'manual', detail: 'creating a Project needs the `project` scope', action: refreshFor(['project', 'read:project']) };
	}
	const org = remote.owner;
	const title = `insrc — ${remote.repo}`;
	// Idempotent: reuse an open board with this title rather than spawning a
	// duplicate on every run. Only create when none exists.
	const existing = await table.ghFindProjectByTitle(org, title);
	const proj = existing ?? await table.ghCreateProject(org, title);
	if (proj === null) {
		return { key: PROJECT_KEY, title: PROJECT_TITLE, status: 'failed', detail: `\`gh project create\` failed for owner '${org}'` };
	}
	const fieldOk = await table.ghAddProjectSingleSelectField(org, proj.number, 'Size', ['XS', 'S', 'M', 'L', 'XL']);
	const urls = await table.ghListRepoIssueUrls(remote.owner, remote.repo, PROJECT_ITEM_CAP);
	const capped = urls.length >= PROJECT_ITEM_CAP;
	let added = 0;
	for (const url of urls) {
		if (await table.ghAddProjectItem(org, proj.number, url)) added += 1;
	}
	const notes = [
		`${existing !== null ? 'reused' : 'created'} board #${proj.number}${proj.url.length > 0 ? ` (${proj.url})` : ''}`,
		fieldOk ? 'Size field ensured' : 'Size field FAILED',
		`${added}/${urls.length} issues added${capped ? ` (capped at ${PROJECT_ITEM_CAP})` : ''}`,
	];
	const step: TrackerSetupStep = { key: PROJECT_KEY, title: PROJECT_TITLE, status: existing !== null ? 'already' : 'done', detail: notes.join('; ') };
	return proj.url.length > 0 ? { ...step, action: proj.url } : step;
}

const VIEWS_KEY = 'project-views';
const VIEWS_TITLE = 'Project views (manual)';

/** Projects views are UI-only — always manual. Returns the click-list. */
function projectViews(remote: OwnerRepo | null): TrackerSetupStep {
	const detail = [
		'Projects views are UI-only — add these to the board:',
		'• Epics — Table view, filter `type:Epic`',
		'• Stories — Board view, filter `type:Story`, group by Parent issue',
		'• Tasks — Table view, filter `type:Task`, group by Parent issue',
		'• Tree — Table view, enable the "Show sub-issues" toggle',
		'• Repos without native types (personal accounts) — use the workflow labels instead of `type:…`: filter `label:insrc:epic` / `label:insrc:story` / `label:insrc:task`',
	].join('\n');
	const step: TrackerSetupStep = { key: VIEWS_KEY, title: VIEWS_TITLE, status: 'manual', detail };
	return remote !== null ? { ...step, action: `https://github.com/orgs/${remote.owner}/projects` } : step;
}

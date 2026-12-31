/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Shared helpers for the `insrc_build_step` phases: repo resolution, task-ref
 * resolution, and the implement/validate prompt renderers.
 *
 * The renderers fill the `src/prompts/build/{implement,validate}-task.md`
 * templates from the resolved `PlanTask` + its Story/Epic anchors. The daemon
 * only ASSEMBLES the prompt here; the controller (implement) or a read-only
 * daemon session (validate) executes it.
 */

import { definitionNoteLines } from '../../../workflow/amendments/effective-definition.js';
import { storyDefinitionNotes } from '../../../workflow/gates.js';
import { readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { hldMdRel, lldMdRel, planMdRel } from '../../../workflow/storage.js';
import { SMALLEST_CHANGE_RULE } from '../../../workflow/runners/scope-prompts.js';
import { epicImpactBuildText } from '../../../workflow/epic-built-state.js';
import { resolveWorkflowRef, type ResolvedRef } from '../../../workflow/tracker/resolve.js';
import type { PlanTask } from '../../../workflow/artifacts/plan.js';
import { commandProfileOf, defaultCommandProfile, namesOwnTestFiles, PROJECT_TYPE_GUIDANCE, type CommandProfile } from './validation-checks.js';
import type { BuildStepError } from './types.js';

const IMPLEMENT_TEMPLATE_REL = 'prompts/build/implement-task.md';
const VALIDATE_TEMPLATE_REL  = 'prompts/build/validate-task.md';

/** This repository's own commands (CLAUDE.md conventions): what a Node project's prompt names. */
const NODE_TYPECHECK_CMD = 'npx tsc --noEmit';
const NODE_TEST_CMD      = `npx tsx --test 'src/**/__tests__/*.test.ts'`;

/** What the builder's prompts say about the typecheck and the tests, for one project. */
export interface CheckGuidance {
	/** The two commands as one phrase: 'X and Y'. */
	readonly commands:      string;
	/** The Definition-of-done bullets for the typecheck and for the tests. */
	readonly doneTypecheck: string;
	readonly doneTests:     string;
	/** The validate prompt's sentence on running the checks. */
	readonly judgeNote:     string;
}

const code = (c: string): string => `\`${c}\``;

/**
 * The checks guidance of a command profile. A Node project (the default) and a
 * project with its own repo setting name the commands the gate runs; a project
 * the gate runs nothing for gets the commands typical for its type as guidance
 * only, or the instruction to find its own.
 */
export function checkGuidance(profile: CommandProfile): CheckGuidance {
	const ranByDaemon = 'Do not try to run the typecheck or the tests: the daemon has already run them and reports the results below.';
	if (profile.commandsSource !== 'none') {
		const typecheck = profile.commandsSource === 'node-default' ? NODE_TYPECHECK_CMD : profile.typecheck.join(' ');
		const test      = profile.commandsSource === 'node-default' ? NODE_TEST_CMD : profile.testCommand.join(' ');
		return {
			commands: `${code(typecheck)} and ${code(test)}`,
			doneTypecheck: `- ${code(typecheck)} is clean.`,
			doneTests: `- ${code(test)} passes (add or extend tests for the change).`,
			judgeNote: ranByDaemon,
		};
	}
	const g = PROJECT_TYPE_GUIDANCE[profile.projectType];
	const own = profile.projectType === 'unknown';
	return {
		commands: own
			? `${g.typecheck} and ${g.test}, found in its build files`
			: `the project's typecheck and test commands (typically ${code(g.typecheck)} and ${code(g.test)}; use the project's own if they differ)`,
		doneTypecheck: own ? `- ${g.typecheck} is clean.` : `- The project's typecheck is clean (typically ${code(g.typecheck)}).`,
		doneTests: own ? `- ${g.test} passes (add or extend tests for the change).` : `- The project's tests pass (typically ${code(g.test)}); add or extend tests for the change.`,
		judgeNote: 'The daemon ran no typecheck or tests, because it has no command for them in this project: its results below say nothing ran, so there is no independent run to rely on. ' +
			'Do not run them yourself either; judge from what you can read, and treat the implementer\'s report of them as unconfirmed.',
	};
}

// ---------------------------------------------------------------------------
// Repo + task resolution
// ---------------------------------------------------------------------------

/** Session-aware repo resolution: explicit > CWD-contained registered repo >
 *  INSRC_REPO > undefined. Re-exported from the single shared resolver so the
 *  build-step phase handlers keep importing it from here. */
export { resolveRepoPath } from '../resolve-repo.js';

/** A resolved, task-level ref (guaranteed `task !== undefined`). */
export interface ResolvedTask extends ResolvedRef {
	readonly storyId: string;
	readonly taskId:  string;
	readonly task:    PlanTask;
}

export type TaskResolution =
	| { readonly ok: true;  readonly ref: ResolvedTask }
	| { readonly ok: false; readonly message: string };

/** Resolve a target identifier to a TASK-level ref. Returns a typed error
 *  when the target is unknown or resolves to a non-task node. */
export function resolveTaskRef(repoPath: string, target: string, epicHash?: string): TaskResolution {
	const ref = resolveWorkflowRef(repoPath, target, { epicHash });
	if (ref === null) {
		return {
			ok: false,
			message:
				`insrc_build_step: could not resolve target '${target}'. Pass a task issue ` +
				`(#N / owner/repo#N), a hierarchical task id, or a structural label (s1/t3).`,
		};
	}
	if (ref.level !== 'task' || ref.task === undefined || ref.storyId === undefined || ref.taskId === undefined) {
		return {
			ok: false,
			message:
				`insrc_build_step: target '${target}' resolved to a ${ref.level}, not a task. ` +
				`build operates on a single Task — pass a task-level identifier.`,
		};
	}
	return { ok: true, ref: ref as ResolvedTask };
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

/** Fill every `{{key}}` occurrence from `vars` (unknown keys are left as-is). */
function fill(template: string, vars: Readonly<Record<string, string>>): string {
	return template.replace(/\{\{(\w+)\}\}/g, (whole, key: string) =>
		Object.prototype.hasOwnProperty.call(vars, key) ? vars[key]! : whole,
	);
}

/** Common placeholder values shared by both templates. */
function baseVars(ref: ResolvedTask, profile: CommandProfile): Record<string, string> {
	const task = ref.task;
	const acceptanceChecks = task.acceptanceChecks.length > 0
		? task.acceptanceChecks.map(c => `- ${c}`).join('\n')
		: '- (none stated)';
	const tests = task.tests.length > 0
		? task.tests.map(t => `- ${t.level}: ${t.name}`).join('\n')
		: '- (none stated)';
	const dependsOn = task.dependsOn.length > 0 ? task.dependsOn.join(', ') : 'none';
	const guidance = checkGuidance(profile);
	const mapping = mappingGuidance(profile, 'Task');
	return {
		taskId:           ref.taskId,
		storyId:          ref.storyId,
		epicSlug:         ref.epicSlug,
		issueRef:         ref.issueRef ?? '(no issue)',
		storyRef:         ref.storyRef ?? '(no story issue)',
		taskTitle:        task.title,
		taskSummary:      task.summary,
		size:             task.size,
		dependsOn,
		acceptanceChecks,
		tests,
		lldPath:          lldMdRel(ref.epicHash, ref.createdAt, 'epic', ref.epicSlug, ref.storyId),
		hldPath:          hldMdRel(ref.epicHash, ref.createdAt, 'epic', ref.epicSlug),
		planPath:         planMdRel(ref.epicHash, ref.createdAt, 'epic', ref.epicSlug, ref.storyId),
		checkCommands:    guidance.commands,
		caseFileDesc:     mapping.caseFile,
		caseResultRule:   mapping.resultRule,
		daemonChecksNote: guidance.judgeNote,
		judgeNamedTestsRule: JUDGE_NAMED_TESTS_RULE,
	};
}

/** Render the implement-task prompt. `resolvedDecisions` fills the
 *  "## Resolved design decisions" section (empty until the open-question gate
 *  populates it in stage 3). */
/** What the judge checks about the named tests the evidence lists (LLD-9b4a74dc-S001). */
export const JUDGE_NAMED_TESTS_RULE =
	'Where the results list **named tests**, check for each one that the test cases listed under it do exercise ' +
	'what its name says: a case that passes but tests something else does not carry the named test. A result ' +
	'marked **REPORTED BY THE BUILDER** was not run by the daemon: check that the evidence it points to exists ' +
	'and shows that result, and fail the check if it does not. A named test with nothing run for it is not met.';

/** What the builder is told about the cases of its `tests` mapping, by the project's profile. */
export interface MappingGuidance {
	/** What a case's `file` may be. */
	readonly caseFile:   string;
	/** What the gate does with the mapped files, and what it can and cannot tell about a case. */
	readonly resultRule: string;
}

/**
 * The mapping instructions of a project's profile. A Node project (and any project that reads TAP) is checked case
 * by case in `.test.ts` files; a project that is not a Node one and states its own commands may name its own test
 * files, and with the `exit-code` format the gate judges each FILE by its exit code, so every case takes its file's
 * result and is not checked on its own; a project with no commands has nothing the gate can run.
 */
export function mappingGuidance(profile: CommandProfile, unit: 'Task' | 'Story'): MappingGuidance {
	const tapRule = `The daemon runs each of those files itself and records a result for every case in the Story's test record ` +
		`(\`TESTS.md\` beside \`BUILD.md\`). A case that fails, is skipped, or is not found in its file fails the ${unit}.`;
	const fileRule = `The daemon runs each of those files itself with the project's test command and judges each file by its exit code: ` +
		`the cases are NOT checked one by one, so every case you list takes the result of its file (pass when the file's command exits 0), ` +
		`and the Story's test record (\`TESTS.md\` beside \`BUILD.md\`) says so. A file whose command exits non-zero, or does not run, fails the ${unit}.`;
	if (profile.commandsSource === 'none') {
		return {
			caseFile: 'repo-relative path of the `.test.ts` file',
			resultRule: `The daemon has no test command for this project, so it runs nothing: the mapping is recorded but no case is run, and the ${unit} cannot pass the gate until the repository states its commands (\`repo.settings.set\`: typecheckCommand and testCommand).`,
		};
	}
	const own = namesOwnTestFiles(profile);
	return {
		caseFile: own
			? 'repo-relative path of a tracked test file of the project, in its own language (for example `tests/test_example.py`), not only a `.test.ts` file'
			: 'repo-relative path of the `.test.ts` file',
		resultRule: profile.resultFormat === 'exit-code' && profile.commandsSource === 'repo-setting' ? fileRule : tapRule,
	};
}

/** What a standalone build with a design tells the validate turn about its tests
 *  (LLD-9b4a74dc-S001): the mapping from the design's test subjects to test cases. */
export function standaloneMappingRule(profile: CommandProfile): string {
	const g = mappingGuidance(profile, 'Story');
	return 'When you submit the Story to the validation gate, pass `tests`: one entry per subject of the design\'s ' +
		'test strategy that you wrote a test for, with `name` the subject\'s text exactly as the design states it, ' +
		`and \`cases\` the test cases that carry it, each a \`file\` (${g.caseFile}) and a ` +
		'`title` (the test\'s title exactly as the file declares it). ' + g.resultRule +
		' For a `live` or `smoke` subject the daemon cannot ' +
		'run, give `reported` instead: the `result` you observed and `evidence`, where the proof is; it is recorded ' +
		'as reported by you, not run by the gate.';
}

/** The git trailer every commit of a Story carries (ISSUE-b47dadc7): the code
 *  review keeps only the commits naming its Story, so another Story's commits on
 *  main in the same window are not judged as this Story's. */
export function storyTrailerRule(epicHash: string, storyId: string): string {
	return 'End every commit message of this Story with a blank line and then the git trailer ' +
		`\`Insrc-Story: ${epicHash}/${storyId}\`, exactly as written. Story accounting keeps only the ` +
		'commits that carry it; a commit without it is not attributed to this Story.';
}

/** How upstream changes enter a Story during its build (ISSUE-f9ced66a). A
 *  `--no-ff` merge committed on its own is the one form the Story's code review
 *  can separate from the Story's own work; a fast-forward or a squash cannot be. */
export const MERGE_RULE =
	'If upstream changes must come in during this Story, merge them with `git merge --no-ff` ' +
	'(or `git pull --no-rebase --no-ff`) and commit the merge on its own, before any further ' +
	'Story change. Never squash-merge or fast-forward upstream into the Story. While a merge ' +
	'is uncommitted the build refuses to run.';

/** The refusal both build phases return while a merge is uncommitted. Retryable:
 *  committing the merge on its own clears it. */
export function mergeInProgressError(phase: 'implement' | 'validate'): BuildStepError {
	return {
		next: 'error',
		error: {
			code: 'merge-in-progress',
			message: `insrc_build_step[${phase}]: a merge is in progress in this repository. Commit the merge on its own (nothing else in that commit), then retry. ${MERGE_RULE}`,
			retryable: true,
		},
	};
}

/** `profile` is the one the phase resolved at its entry; it is read from the repo only when a caller supplies none. */
export function renderImplementPrompt(repoPath: string, ref: ResolvedTask, resolvedDecisions: string, profile: CommandProfile = commandProfileOf(repoPath)): string {
	const template = loadTemplate(IMPLEMENT_TEMPLATE_REL);
	const resolved = resolvedDecisions.trim().length > 0
		? resolvedDecisions
		: '_No design decisions were resolved for this Task; use your judgment within the stated scope._';
	// Story e1bfe4a4 s6: the Story's approved definition notes, after the decisions; nothing added when there are none.
	const notes = definitionNoteLines(storyDefinitionNotes(repoPath, ref.epicHash, ref.storyId));
	const decisions = notes.length > 0 ? `${resolved}\n\n${notes.join('\n').trimEnd()}` : resolved;
	return fill(template, {
		...baseVars(ref, profile), resolvedDecisions: decisions, mergeRule: MERGE_RULE, smallestChangeRule: SMALLEST_CHANGE_RULE,
		storyTrailerRule: storyTrailerRule(ref.epicHash, ref.storyId),
		epicImpact: epicImpactBuildText(repoPath, ref.epicHash, ref.storyId),   // ISSUE-1b3caadf04023d33
	});
}

/** Shown in a validate prompt's check-results section when no evidence was given. */
const NO_EVIDENCE = '_No check results were supplied._';

/** Render the validate-task prompt for the read-only judge: it reads the change
 *  and judges it against the daemon's check results (`evidence`), which the
 *  daemon ran itself. The prompt never asks the judge to run a command. */
export function renderValidatePrompt(repoPath: string, ref: ResolvedTask, evidence = '', profile: CommandProfile = commandProfileOf(repoPath)): string {
	const template = loadTemplate(VALIDATE_TEMPLATE_REL);
	return fill(template, { ...baseVars(ref, profile), evidence: evidence.trim().length > 0 ? evidence : NO_EVIDENCE });
}

/** The spec a standalone (no-plan) build implements. */
export interface StandaloneBuildSpec {
	/** The Story's epicHash, for the commit trailer (ISSUE-b47dadc7). */
	readonly epicHash:    string;
	readonly storyId:     string;
	readonly sizeClass:   string;
	/** true ⇒ Small (implement the approved LLD); false ⇒ Trivial (implement the scope). */
	readonly producesLld: boolean;
	/** Scope statement — the LLD's focus (Small) or the trivial-change scope. */
	readonly focus:       string;
	/** Relative LLD md path to read (Small only). */
	readonly lldMdRel?:   string | undefined;
	readonly resolvedDecisions: string;
	/** The project's command profile, for the checks the prompt names; the Node default when absent. */
	readonly profile?:    CommandProfile | undefined;
	/** The repository, to build the Epic built-state digest from; absent reads as a Story with no Epic. */
	readonly repoPath?:   string | undefined;
}

/** Render the implement prompt for a triage-routed no-plan build. There is no
 *  PlanTask: a Small build implements the approved LLD directly; a Trivial
 *  build implements the scope statement directly. Built inline (no template
 *  asset) — the shape differs enough from the task template to not share it. */
export function renderStandaloneImplementPrompt(spec: StandaloneBuildSpec): string {
	const decisions = spec.resolvedDecisions.trim().length > 0
		? spec.resolvedDecisions
		: '_No design decisions were resolved; use your judgment within the stated scope._';
	const checks = checkGuidance(spec.profile ?? defaultCommandProfile('node'));
	const lines: string[] = [
		`# Implement — standalone ${spec.sizeClass} feature (Story \`${spec.storyId}\`)`,
		'',
		spec.producesLld
			? `Implement the approved standalone LLD directly. The LLD is the spec — its ` +
			  `contract, error paths, and test strategy define what to build. There is no ` +
			  `separate plan; treat the LLD as the single unit of work.`
			: `Implement this trivial change directly. It is mechanical and needs no design ` +
			  `artifact — make the smallest correct edit that satisfies the scope, with a ` +
			  `test if one is warranted.`,
		'',
		'## Epic impact analysis',
		'',
		epicImpactBuildText(spec.repoPath, spec.epicHash, spec.storyId),
		'',
		'## Scope',
		'',
		spec.focus,
	];
	if (spec.lldMdRel !== undefined) {
		lines.push('', '## Design (LLD)', '', `Read \`${spec.lldMdRel}\` and implement its contract + test strategy.`);
	}
	lines.push(
		'', '## Resolved design decisions', '', decisions,
		'', '## The smallest complete change', '', SMALLEST_CHANGE_RULE,
		'', '## Definition of done', '',
		checks.doneTypecheck,
		checks.doneTests,
		'- The edit is minimal and matches the surrounding conventions.',
		'', '## Committing', '', storyTrailerRule(spec.epicHash, spec.storyId),
		...(spec.lldMdRel !== undefined ? ['', '## Submitting the tests', '', standaloneMappingRule(spec.profile ?? defaultCommandProfile('node'))] : []),
		'', '## Merging upstream', '', MERGE_RULE,
	);
	return lines.join('\n');
}

/** The spec a standalone (no-plan) build's VALIDATE gate verifies. Mirrors
 *  {@link StandaloneBuildSpec} but for the validate phase: there is no plan task,
 *  so the verdict is keyed on the Story identity and the gate reads the standalone
 *  LLD (when present) rather than a per-task acceptance list. */
export interface StandaloneValidateSpec {
	readonly storyId:   string;
	readonly sizeClass: string;
	/** Relative LLD md path to read (Small only; a Trivial build has no LLD). */
	readonly lldMdRel?: string | undefined;
	/** The build's stated scope, the standalone focus (Trivial only: it has no LLD to judge against). */
	readonly scope?: string | undefined;
	/** The daemon's check results, rendered into the prompt's check-results section. */
	readonly evidence?: string | undefined;
	/** The project's command profile, for what the prompt says about the checks; the Node default when absent. */
	readonly profile?:  CommandProfile | undefined;
}

/** Render the validate-gate prompt for a STANDALONE (no-plan) build. Same
 *  read-only judge contract as the plan-driven template, keyed on the Story
 *  identity and pointed at the standalone LLD. The judge verdict shape is the
 *  same, so the daemon combines it with its own check results the same way. */
export function renderStandaloneValidatePrompt(spec: StandaloneValidateSpec): string {
	const evidence = spec.evidence !== undefined && spec.evidence.trim().length > 0 ? spec.evidence : NO_EVIDENCE;
	const lines: string[] = [
		`# Build validation gate — standalone ${spec.sizeClass} Story \`${spec.storyId}\``,
		'',
		`You are the **validation judge** for a standalone build. An implementer claims ` +
		`to have completed this Story. Decide — **from the actual repository state and ` +
		`the daemon's check results below, not from any summary** — whether it is ` +
		`genuinely done. Be skeptical.`,
		'',
		'You can read the repository with your read, search and list tools, or with read-only ' +
		'commands that print, search or list files (`cat`, `rg`, `ls`, `git diff`, `git log`). ' +
		`${checkGuidance(spec.profile ?? defaultCommandProfile('node')).judgeNote} Do not change anything.`,
		'',
	];
	if (spec.lldMdRel !== undefined) {
		lines.push(`## Design (LLD)`, '', `Read \`${spec.lldMdRel}\` — its contract, error paths, and test strategy define what "done" means.`, '');
	} else if (spec.scope !== undefined && spec.scope.trim().length > 0) {
		lines.push('## Stated scope', '', spec.scope.trim(), '');
	}
	lines.push(
		'## Check results (run by the daemon)',
		evidence,
		'',
		'## Task boundary',
		'Judge this build\'s own work: its code, its tests and its technical checks. Its BUILD record is presented to a ' +
		'person and approved only after the build, so a check (or the part of one) that names that presentation or a ' +
		'person\'s approval cannot hold yet. Report such a check with `"deferredTo": "story-approval"` and `satisfied: false`, ' +
		'and say so in its evidence; it does not count against the build. Never defer a technical check: the daemon refuses ' +
		'a deferral whose check names no presentation or approval and fails the build. For a mixed check, judge its ' +
		'technical part and report it without `deferredTo`.',
		'',
		'## What to judge',
		'1. **What actually changed** — read the files the build touched and confirm the change is real.',
		'2. **Contract** — judge the change against the LLD\'s contract (or, for a trivial build, its stated scope).',
		'3. **Tests** — confirm the tests exist and exercise what they claim. Whether they pass is the daemon\'s result above. ' +
		JUDGE_NAMED_TESTS_RULE,
		'4. **Scope** — no changes outside the Story\'s stated surface; shared machinery untouched unless the LLD called for it.',
		'',
		'## Verdict — return this JSON exactly',
		'```json',
		'{',
		`  "taskId": "${spec.storyId}",`,
		'  "passed": false,',
		'  "checks": [ { "check": "<what you checked>", "satisfied": true, "evidence": "<what you observed>" }, { "check": "<an approval-worded check>", "satisfied": false, "evidence": "<why it waits for the approval>", "deferredTo": "story-approval" } ],',
		'  "scopeRespected": false,',
		'  "reason": "<one line: why passed is true or false>"',
		'}',
		'```',
		'`passed` is `true` **only if** the change satisfies its contract **and** scope is respected. ' +
		'The daemon combines your verdict with its own test and typecheck results: a failing check ' +
		'result fails the Story whatever you say. **If you are unsure, fail.**',
	);
	return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Template loading (relative to the insrc root where copy-assets drops prompts)
// ---------------------------------------------------------------------------

function loadTemplate(rel: string): string {
	const abs = isAbsolute(rel) ? rel : resolveRelativeToInsrcRoot(rel);
	return readFileSync(abs, 'utf8');
}

function resolveRelativeToInsrcRoot(relativePath: string): string {
	const thisFile = fileURLToPath(import.meta.url);
	// .../daemon/steps/build-step/render.js -> build-step -> steps -> daemon -> the source root
	const insrcRoot = resolve(thisFile, '..', '..', '..', '..');
	return resolve(insrcRoot, relativePath);
}

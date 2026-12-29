/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The daemon's `repo.convert` method (s9): convert a repository's artifacts to the current schema. A bare call is a preview, which
 * writes nothing; `mode: 'apply'` runs the conversion. This method is the one entry point the repository schema gate lets through
 * on an unconverted repository.
 */

import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';

import { getLogger } from '../shared/logger.js';

import { History } from '../workflow/artifact-core/history.js';
import { CURRENT_REPO_SCHEMA, RepoSchemaGate } from '../workflow/artifact-core/repo-schema.js';
import { createFileSidecarStore } from '../workflow/artifact-core/sidecar-store.js';
import type { Actor } from '../workflow/artifact-core/types.js';
import { CONVERSION_RULES } from '../workflow/convert/apply.js';
import type { ApplyOptions } from '../workflow/convert/apply.js';
import { EMPTY_PLAN, planConversion } from '../workflow/convert/plan.js';
import { readRawHeads } from '../workflow/convert/raw-heads.js';
import { isRepairMode, runRepair } from '../workflow/convert/repair.js';
import type { RepairMode } from '../workflow/convert/repair.js';
import { runConversion } from '../workflow/convert/run.js';
import type { ConversionMode } from '../workflow/convert/run.js';
import { ConversionIncomplete } from '../workflow/convert/types.js';
import type { ConversionDeps, ConversionReport, RepairReport } from '../workflow/convert/types.js';
import { TaskSets } from '../workflow/tasks/task-set.js';
import { openTracker } from '../workflow/tracker-auto.js';
import { lifecycleFor } from './lifecycle-registry.js';

const log = getLogger('daemon:repo-convert');

export interface RepoConvertParams {
	readonly repo?: string;
	readonly mode?: ConversionMode | RepairMode;
}

const MIGRATION_ACTOR: Actor = { id: 'insrc:migration', kind: 'system', properties: {} };

/**
 * `repo.convert`: a preview, an apply, or a repair at any schema version. `{ error }` says why nothing was attempted or why the
 * conversion stopped; a repair that has begun writing always answers its report.
 */
/** `applyOptions` is for tests (seams that force a step to fail); the daemon passes none. */
export async function handleRepoConvert(params: unknown, repoEnv: string | undefined, applyOptions: ApplyOptions = {}): Promise<ConversionReport | RepairReport | { error: string; failures?: Array<{ path: string; reason: string }> }> {
	const p = (params ?? {}) as RepoConvertParams;
	const repoPath = p.repo !== undefined && p.repo.length > 0 ? p.repo : repoEnv;
	if (repoPath === undefined || repoPath.length === 0) return { error: 'repo is required' };
	const mode = p.mode ?? 'preview';
	if (mode !== 'preview' && mode !== 'apply' && !isRepairMode(mode)) return { error: `unknown mode ${String(mode)}: use 'preview', 'apply', 'repair-preview' or 'repair'` };
	if (!existsSync(repoPath) || !statSync(repoPath).isDirectory()) return { error: `${repoPath} is not a repository directory` };
	let restoreRules: (() => void) | undefined;
	try {
		if (isRepairMode(mode)) return await runRepair(repoPath, mode);
		// the tracker, when the repository has one, is read by both modes: the plan lists the pre-s8 attach comments on its issues
		const gate = await openTracker(repoPath);
		// a preview opens no store and no sidecar: opening them creates files, and a preview writes nothing
		// `needed`: the repository is still below the current schema, so an apply is needed even when the plan lists no change
		// (a version-1 marker with no record: only the marker is upgraded) (Story e1bfe4a4 s4 / t10)
		// a repository the gate already admits (a version-2 marker, or no marker and no record) has nothing to convert: answer that before
		// planning, so its working tree (uncommitted documents, no git) never turns "nothing to convert" into a refusal. The apply path
		// is unchanged and keeps its clean-tree check (Story e1bfe4a4 s4 / t10)
		if (mode === 'preview') {
			const needed = RepoSchemaGate.read(repoPath).version < CURRENT_REPO_SCHEMA;
			// an entry the planner cannot read (a broken link, a directory named *.json) is still reported through the planner
			if (!needed && readRawHeads(repoPath).problems.length === 0) return { mode, plan: EMPTY_PLAN, needed };
			return { mode, plan: await planConversion(repoPath, { rules: CONVERSION_RULES, ...('port' in gate ? { tracker: gate.port } : {}) }), needed };
		}
		// Opening the store adds its rules to .gitattributes and .gitignore, outside the paths a failed apply restores: keep their
		// bytes so an apply that does not succeed leaves them as they were.
		restoreRules = keepRepoRuleFiles(repoPath);
		const entry = lifecycleFor(repoPath);
		const history = new History(createFileSidecarStore(repoPath));
		const deps: ConversionDeps = {
			store: entry.store, history, now: () => new Date(), actor: MIGRATION_ACTOR,
			taskSets: new TaskSets({ repoPath, store: entry.store, service: entry.service, history }),
			...('port' in gate ? { tracker: gate.port } : {}),
		};
		const report = await runConversion(repoPath, mode, deps, applyOptions);
		restoreRules = undefined;
		return report;
	} catch (err) {
		restoreRules?.();
		// a failed apply was rolled back; each record it could not convert is listed with its path in the repository (sc5's shape)
		if (err instanceof ConversionIncomplete) return { error: err.message, failures: err.heads.map(h => ({ path: failurePath(repoPath, h.artifactId), reason: h.reason })) };
		return { error: (err as Error).message };
	}
}

/** The repository rule files the store's first opening may change. */
const RULE_FILES = ['.gitattributes', '.gitignore'] as const;

/** Read the rule files now; the returned function puts each back as it was (removing one that did not exist). Never throws. */
function keepRepoRuleFiles(repo: string): () => void {
	const before = RULE_FILES.map(name => {
		const file = join(repo, name);
		return { file, bytes: existsSync(file) ? readFileSync(file) : undefined };
	});
	return () => {
		for (const { file, bytes } of before) {
			try {
				if (bytes === undefined) rmSync(file, { force: true }); else writeFileSync(file, bytes);
			} catch (err) {
				log.warn({ file, err: (err as Error).message }, 'convert: could not put a rule file back after a failed apply');
			}
		}
	};
}

/** A failure's path relative to the repository: a record id names its head file; a file path is made relative; anything else is kept. */
function failurePath(repo: string, name: string): string {
	if (isAbsolute(name)) return relative(repo, name);
	return /^[A-Z]+-[0-9a-f]{8,}/.test(name) ? `.insrc/artifacts/${name}.json` : name; // otherwise already a repository-relative path
}

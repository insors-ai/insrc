/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The applier: runs the conversion's rules in their fixed order over the files the plan described. Before it writes anything it
 * refuses a delivery reader that still reads the legacy stamps (the after-snapshot would then be wrong), recomputes the plan and
 * refuses a tree that is no longer the one the plan described, and refuses a plan that lists a problem.
 *
 * Order: rename ids and files, stamp epicCreatedAt, convert flat amendments, convert body.feedback (the lines are appended before
 * the head that holds them is replaced), migrate every head, create EPIC and STORY heads and move their bindings, create the Task
 * heads of earlier Stories, move the Story history. The migration write is the one step that strips the legacy fields. Then the sweep
 * and the marker (the last write), and verification of the converted repository against the before-snapshot.
 *
 * Every step can be repeated. The run keeps `.insrc/convert-progress.json` with the before-snapshot while it writes. A run that
 * fails part-way is rolled back (Story e1bfe4a4 s4): the protected paths go back to their committed state, the progress file is
 * removed, no marker is written, and the error names what could not be converted. A progress file left by an older build's
 * stopped run is removed when the protected paths are clean and refused when they are not (rollback replaced resuming).
 */

import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { getLogger } from '../../shared/logger.js';
import { REPO_SCHEMA_FILE, RepoSchemaGate } from '../artifact-core/repo-schema.js';
import { liftStoreFile } from '../delivery/load.js';
import { writeAtomic } from '../storage.js';
import { applyAmendments, amendmentRule } from './amendments.js';
import { backfillHead } from './backfill.js';
import { applyFeedback, feedbackRule } from './feedback-rule.js';
import { PROGRESS_FILE, writeMarkerIfClean } from './marker.js';
import { writeMigratedHead } from './migrated-head.js';
import type { MigratedHeadSeams } from './migrated-head.js';
import { planConversion, plansEqual } from './plan.js';
import type { PlanRule } from './plan.js';
import { readRawHeads } from './raw-heads.js';
import { applyRenames, renameRule } from './rename.js';
import { applyStamps, stampRule } from './stamps.js';
import { applyStoryHistory, storyHistoryRule } from './story-history.js';
import { applyTasks, tasksRule } from './tasks.js';
import { clearLeftoverProgress, MANUAL_UNDO, restoreCommittedState } from './rollback.js';
import { ConversionIncomplete, ConversionRefused, ConversionUnreadable } from './types.js';
import { verifyConversion } from './verify.js';
import type { ConversionDeps, ConversionPlan, ConversionResult, UnitView } from './types.js';
import { applyUnits, unitsRule } from './units.js';

const log = getLogger('workflow:convert');

/** The rules the planner is given, in the order they are listed. The applier's own order is the one in {@link applyConversion}. */
export const CONVERSION_RULES: readonly PlanRule[] = [renameRule, stampRule, amendmentRule, feedbackRule, unitsRule, tasksRule, storyHistoryRule];

export { PROGRESS_FILE };

/** The steps of an apply, as a test seam sees them: called after each step has finished. */
export type ApplyStep = 'rename' | 'stamp' | 'amendments' | 'feedback' | 'migrate' | 'units' | 'tasks' | 'story-history' | 'marker';

export interface ApplySeams {
	readonly afterStep?:  ((step: ApplyStep) => void | Promise<void>) | undefined;
	readonly headSeams?:  MigratedHeadSeams | undefined;
	/** Called before a failed apply is undone; a throw here stands for the undo failing. */
	readonly beforeRestore?: (() => void | Promise<void>) | undefined;
}

export interface ApplyOptions {
	readonly seams?:                 ApplySeams | undefined;
	/** Stop after the rules, before the sweep and the marker (the sweep and the marker have their own tests). */
	readonly stopBeforeMarker?:      boolean | undefined;
	/** Whether the delivery reader takes approval from the lifecycle. Defaults to asking the reader itself ({@link deliveryReadsLifecycle}). */
	readonly deliveryReadsLifecycle?: (() => boolean) | undefined;
}

/**
 * Asks the delivery reader what it makes of a head that carries an approved lifecycle and none of the legacy stamps. The
 * conversion removes the stamps, so a reader that does not answer 'approved' would see every converted unit as pending.
 */
export function deliveryReadsLifecycle(): boolean {
	const head = {
		meta: {
			workflow: 'define', epicHash: 'a'.repeat(16), createdAt: '2026-01-01T00:00:00.000Z', revision: 1,
			lifecycle: { status: 'approved', revision: { number: 1, contentHash: '', at: '', by: { id: 'insrc:system', kind: 'system', properties: {} } }, signoffs: [],
				approval: { revision: 1, by: { id: 'github:probe', kind: 'person', properties: {} }, at: '2026-01-01T00:00:00.000Z' } },
		},
		body: {}, citations: [],
	};
	const lifted = liftStoreFile(`DEF-${'a'.repeat(16)}.json`, head);
	return !('reason' in lifted) && lifted.approval.state === 'approved';
}

/**
 * Migrate every head that has no lifecycle or still carries a legacy field. Answers how many were written. With `only`, heads
 * whose artifact id is not in the set are skipped before anything about them is read or written. A head with a `meta` object
 * but no `body` object is refused with ConversionUnreadable; a head with no `meta` object is skipped.
 */
export async function migrateHeads(repo: string, deps: ConversionDeps, seams: MigratedHeadSeams | undefined, only?: ReadonlySet<string>): Promise<number> {
	let written = 0;
	for (const head of readRawHeads(repo).heads) {
		if (only !== undefined && !only.has(head.artifactId)) continue;
		const meta = (head.json as { meta?: Record<string, unknown> }).meta;
		if (meta === undefined || typeof meta !== 'object') continue;
		const hasLog = (await deps.history.log(head.artifactId)).length > 0;
		const out = backfillHead({ head, hasLog, now: deps.now().toISOString(), actor: deps.actor });
		if (out.legacyFields.length === 0 && meta['lifecycle'] !== undefined) continue;
		try {
			if ((await writeMigratedHead(repo, out.converted, deps, seams)) === 'written') written += 1;
		} catch (err) {
			// name the head whose write failed, so a rolled-back apply can say which record it could not convert
			if (err instanceof ConversionIncomplete) throw err;
			throw new ConversionIncomplete((err as Error).message, [{ artifactId: head.artifactId, reason: (err as Error).message }]);
		}
	}
	return written;
}

/**
 * Apply the conversion. `plan` is the preview the caller saw; it is recomputed here and a difference is refused. Heads and files
 * are written; the schema marker is not (the sweep writes it once every head has passed its checks).
 */
export async function applyConversion(repo: string, plan: ConversionPlan, deps: ConversionDeps, options: ApplyOptions = {}): Promise<ConversionResult> {
	// a progress file left by an older build's stopped run (even one stopped after its marker): removed on a clean tree, refused on a dirty one
	if (existsSync(join(repo, PROGRESS_FILE))) await clearLeftoverProgress(repo);
	if ((RepoSchemaGate.marker(repo)?.version ?? 1) >= 2) return { written: [], markerWritten: false, trackerFailures: [] }; // converted already: nothing to write
	if (!(options.deliveryReadsLifecycle ?? deliveryReadsLifecycle)()) {
		throw new ConversionRefused('the delivery reader still reads the legacy approval and review stamps, which the conversion removes: run the conversion with a build whose readers read the lifecycle');
	}
	const current = await planConversion(repo, { tracker: deps.tracker, rules: CONVERSION_RULES });
	if (!plansEqual(plan, current)) {
		throw new ConversionRefused('the repository changed since the plan was made: run the preview again');
	}
	if (current.problems.length > 0) {
		throw new ConversionRefused(`the plan lists ${current.problems.length} files that cannot be converted: ${current.problems.slice(0, 3).map(p => `${p.file} (${p.reason})`).join('; ')}`);
	}
	// a repository with no head and nothing to change (no workflow records yet) needs no progress file: only the marker is written
	const nothingToConvert = current.snapshot.length === 0 && current.changes.length === 0;

	const seams = options.seams;
	const done = async (step: ApplyStep): Promise<void> => { log.info({ step }, 'convert: step done'); await seams?.afterStep?.(step); };

	// the marker is outside the protected paths: its bytes before the run are kept so a failure after it is written undoes it too
	const markerPath = join(repo, REPO_SCHEMA_FILE);
	const markerBefore = existsSync(markerPath) ? readFileSync(markerPath) : undefined;
	const restoreMarker = (): void => { if (markerBefore === undefined) rmSync(markerPath, { force: true }); else writeFileSync(markerPath, markerBefore); };
	let step: ApplyStep = nothingToConvert ? 'marker' : 'rename';
	try {
		if (nothingToConvert) {
			// no workflow record: the marker is the only write
			if (options.stopBeforeMarker === true) return { written: [], markerWritten: false, trackerFailures: [] };
			await writeMarkerIfClean(repo, deps.history, deps.now);
			await done(step);
			return { written: [], markerWritten: true, trackerFailures: [], verification: { differences: [] } };
		}
		step = 'rename';
		writeAtomic(join(repo, PROGRESS_FILE), JSON.stringify({ snapshot: current.snapshot }, null, 2) + '\n');
		applyRenames(repo);                                                        await done(step);
		step = 'stamp';         applyStamps(repo);                                 await done(step);
		step = 'amendments';    applyAmendments(repo);                             await done(step);
		step = 'feedback';      await applyFeedback(repo, deps);                   await done(step);
		step = 'migrate';       await migrateHeads(repo, deps, seams?.headSeams);  await done(step);
		step = 'units';         await applyUnits(repo, deps);                      await done(step);
		step = 'tasks';         await applyTasks(repo, deps);                      await done(step);
		step = 'story-history'; await applyStoryHistory(repo, deps);               await done(step);

		if (options.stopBeforeMarker === true) return { written: current.changes, markerWritten: false, trackerFailures: [] };

		// the marker is the last write; verification then reads the converted repository and writes nothing (a verification that
		// throws is a failed conversion too, and is rolled back)
		step = 'marker';
		await writeMarkerIfClean(repo, deps.history, deps.now);
		await done(step);
		const verification = verifyConversion(repo, current.snapshot);
		if (verification.differences.length > 0) log.warn({ differences: verification.differences.length }, 'convert: the converted repository reads differently from the legacy one');
		return { written: current.changes, markerWritten: true, trackerFailures: [], verification };
	} catch (err) {
		throw await rolledBack(repo, step, err, seams, restoreMarker, markerBefore === undefined);
	}
}

/** What could not be converted, per record, from the error that stopped the apply. */
function failuresOf(err: unknown, step: ApplyStep): { artifactId: string; reason: string }[] {
	if (err instanceof ConversionIncomplete && err.heads.length > 0) return [...err.heads];
	if (err instanceof ConversionUnreadable) return [{ artifactId: err.file, reason: err.message }];
	// a step that failed outside any one record: the directory it was writing, with the step named in the reason
	return [{ artifactId: '.insrc/artifacts', reason: `the ${step} step failed: ${(err as Error).message}` }];
}

/** Undo a failed apply and build the error to throw: the conversion's failure, and the undo's own failure with the manual undo. */
async function rolledBack(repo: string, step: ApplyStep, err: unknown, seams: ApplySeams | undefined, restoreMarker: () => void, noMarkerBefore: boolean): Promise<ConversionIncomplete> {
	const failures = failuresOf(err, step);
	const cause = (err as Error).message;
	try {
		// the marker first: it is one file outside git's protected paths, so it is undone even when the restore below fails
		restoreMarker();
		await seams?.beforeRestore?.();
		await restoreCommittedState(repo);
	} catch (restoreErr) {
		const undo = noMarkerBefore ? `rm -f ${REPO_SCHEMA_FILE}; ${MANUAL_UNDO}` : MANUAL_UNDO;
		const restoreFailure = `the automatic restore also failed (${(restoreErr as Error).message}); undo it by hand with: ${undo}`;
		log.error({ step, cause, restoreFailure }, 'convert: apply failed and the restore failed');
		return new ConversionIncomplete(`the conversion failed in the ${step} step, so it was not applied: ${cause}; ${restoreFailure}`, failures, restoreFailure);
	}
	log.warn({ step, cause }, 'convert: apply failed; the committed state was restored');
	return new ConversionIncomplete(`the conversion failed in the ${step} step and was rolled back to the committed state: ${cause}`, failures);
}

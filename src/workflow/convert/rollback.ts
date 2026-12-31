/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Undoing an apply that failed part-way (Story e1bfe4a4 s4). The apply requires the protected paths to be clean in git before it
 * writes, so their committed state is the state before the apply: every file git reports changed there is put back to its bytes in
 * HEAD (or removed when HEAD has no such file), every untracked file there is removed, and the progress file goes. The bytes are
 * read with the read-only cat-file helper, so no destructive git call (and no approval prompt) is needed to undo.
 */

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { catFileBytes, statusPaths } from '../git-calls.js';
import { PROGRESS_FILE } from './marker.js';
import { PROTECTED_PATHS } from './plan.js';
import { ConversionRefused } from './types.js';

const RESTORE_MAX_BYTES = 256 * 1024 * 1024;
const GIT_OPTS = { timeoutMs: 60_000 };

/**
 * The commands that undo by hand what {@link restoreCommittedState} could not. Joined with `;` so each runs even when one has
 * nothing to do, one checkout per path (git checkout restores nothing when any one pathspec has no tracked file).
 */
export const MANUAL_UNDO = [...PROTECTED_PATHS.map(p => `git checkout -- ${p}`), `git clean -fd -- ${PROTECTED_PATHS.join(' ')}`, `rm -f ${PROGRESS_FILE}`].join('; ');

/** The paths git reports changed or untracked under the protected paths, repository-relative. */
export async function protectedChanges(repo: string): Promise<{ tracked: string[]; untracked: string[] }> {
	const status = await statusPaths(repo, { paths: PROTECTED_PATHS, untrackedFiles: 'all' }, GIT_OPTS);
	const tracked = new Set<string>();
	for (const e of [...status.staged, ...status.unstaged, ...status.conflicts]) {
		tracked.add(e.path);
		if (e.origPath !== undefined) tracked.add(e.origPath);
	}
	return { tracked: [...tracked].sort(), untracked: [...new Set(status.untracked)].sort() };
}

/** Put the protected paths back to HEAD and remove the progress file. Throws when any of it fails; the progress file is then kept. */
export async function restoreCommittedState(repo: string): Promise<void> {
	const { tracked, untracked } = await protectedChanges(repo);
	for (const path of untracked) rmSync(join(repo, path), { force: true });
	for (const path of tracked) {
		const bytes = await catFileBytes(repo, 'HEAD', path, RESTORE_MAX_BYTES, GIT_OPTS);
		const abs = join(repo, path);
		if (bytes === undefined) { rmSync(abs, { force: true }); continue; }
		mkdirSync(dirname(abs), { recursive: true });
		writeFileSync(abs, bytes);
	}
	const left = await protectedChanges(repo);
	if (left.tracked.length + left.untracked.length > 0) {
		throw new Error(`${[...left.tracked, ...left.untracked].slice(0, 5).join(', ')} still differ from the committed state`);
	}
	rmSync(join(repo, PROGRESS_FILE), { force: true });
}

/**
 * A progress file left by an older build's stopped run (or a failed restore). With the protected paths clean it is stale and is
 * removed; with changes there the run is refused: rollback replaced resuming, so those changes must be restored or committed first.
 */
export async function clearLeftoverProgress(repo: string): Promise<void> {
	const { tracked, untracked } = await protectedChanges(repo);
	const dirty = [...tracked, ...untracked];
	if (dirty.length > 0) {
		throw new ConversionRefused(`a conversion that stopped part-way left ${PROGRESS_FILE} and uncommitted changes under ${PROTECTED_PATHS.join(' and ')} (${dirty.slice(0, 5).join(', ')}${dirty.length > 5 ? `, and ${dirty.length - 5} more` : ''}): restore the committed state (${MANUAL_UNDO}) or commit the changes first, then convert again`, dirty);
	}
	rmSync(join(repo, PROGRESS_FILE), { force: true });
}

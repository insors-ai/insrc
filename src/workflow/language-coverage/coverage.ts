/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The coverage ledger vocabulary (sc2): the one set of states and causes every outcome is recorded
 * in. Types only.
 */

export type CoverageCause =
	| 'ecosystem-unrecognised' | 'ecosystem-not-audited'
	| 'graph-not-established' | 'unit-failed' | 'walk-incomplete' | 'tooling-refused'
	| 'advisory-unavailable' | 'version-uncomparable'
	| 'declared-limit';

export type NotCheckedReason = 'source-not-accessible' | 'git-url' | 'tarball-url' | 'undeclared-proxy' | 'source-undetermined' | 'ignored';

interface EntryBase {
	readonly languageId: string | null;
	readonly path: string;
	/** The project kind; `<ecosystem>:<name>@<version>`; a marker's ecosystem id; or `directory` or
	 *  `link` for a part not walked. */
	readonly subject: string;
}

export type CoverageEntry =
	| (EntryBase & { readonly state: 'audited' | 'in-repository' })
	| (EntryBase & {
		readonly state: 'recognised-not-audited' | 'not-recognised' | 'not-checked' | 'unavailable' | 'refused' | 'failed';
		readonly cause: CoverageCause;
		readonly notCheckedReason?: NotCheckedReason | undefined;
		readonly registryHost?: string | undefined;
		readonly detail: string;
		readonly toResolve: string;
	});

export interface CoverageLedger {
	readonly entries: readonly CoverageEntry[];
	/** Never holds a source file of a described language. */
	readonly unclaimedFiles: readonly string[];
}

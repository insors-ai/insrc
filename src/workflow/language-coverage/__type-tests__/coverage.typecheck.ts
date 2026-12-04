/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Compile-time checks of the sc2 coverage vocabulary. Nothing here runs.
 *
 * Each @ts-expect-error line must really be an error: tsc reports an unused directive.
 */

import type { CoverageCause, CoverageEntry, CoverageLedger, NotCheckedReason } from '../coverage.js';

/** True iff A and B are the exact same type. */
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;

const _causes: Equal<CoverageCause,
	'ecosystem-unrecognised' | 'ecosystem-not-audited' | 'graph-not-established' | 'unit-failed' | 'walk-incomplete' |
	'tooling-refused' | 'advisory-unavailable' | 'version-uncomparable' | 'declared-limit'> = true;
const _reasons: Equal<NotCheckedReason,
	'source-not-accessible' | 'git-url' | 'tarball-url' | 'undeclared-proxy' | 'source-undetermined' | 'ignored'> = true;
const _states: Equal<CoverageEntry['state'],
	'audited' | 'in-repository' | 'recognised-not-audited' | 'not-recognised' | 'not-checked' | 'unavailable' | 'refused' | 'failed'> = true;
const _ledgerKeys: Equal<keyof CoverageLedger, 'entries' | 'unclaimedFiles'> = true;
void [_causes, _reasons, _states, _ledgerKeys];

const base = { languageId: null, path: 'a', subject: 'directory' } as const;

// An audited or in-repository entry needs nothing more.
const _audited: CoverageEntry = { ...base, state: 'audited' };
const _inRepository: CoverageEntry = { ...base, state: 'in-repository' };

// Any other entry says why and what would resolve it, and may name a reason and a registry host.
const _notChecked: CoverageEntry = { ...base, state: 'not-checked', cause: 'declared-limit', notCheckedReason: 'ignored', registryHost: 'host', detail: 'd', toResolve: 'r' };
const _bare: CoverageEntry = { ...base, state: 'failed', cause: 'unit-failed', detail: 'd', toResolve: 'r' };

// @ts-expect-error a non-audited entry needs a cause
const _noCause: CoverageEntry = { ...base, state: 'unavailable', detail: 'd', toResolve: 'r' };
// @ts-expect-error a non-audited entry needs a detail
const _noDetail: CoverageEntry = { ...base, state: 'refused', cause: 'tooling-refused', toResolve: 'r' };
// @ts-expect-error a non-audited entry needs what would resolve it
const _noResolve: CoverageEntry = { ...base, state: 'not-recognised', cause: 'ecosystem-unrecognised', detail: 'd' };
// @ts-expect-error a recognised but not audited entry needs all three
const _nothing: CoverageEntry = { ...base, state: 'recognised-not-audited' };
// @ts-expect-error 'clean' is not a state
const _unknownState: CoverageEntry = { ...base, state: 'clean' };

void [_audited, _inRepository, _notChecked, _bare, _noCause, _noDetail, _noResolve, _nothing, _unknownState];

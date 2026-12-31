/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * LLD staleness scan — Phase E (post-hash migration).
 *
 * Given an Epic (by hash), walk every LLD under
 * `.insrc/artifacts/LLD-<epicHash>-<storyId>.json`, read the meta,
 * and compare each LLD's stored `hldEffectiveHash` against the
 * current effective hash.
 *
 * Staleness reasons (workflow-design.md §11.6):
 *   - `hld-rerun`         — the base HLD was re-run
 *   - `amendment-<id>`   — a specific amendment landed
 *   - `up-to-date`        — no staleness (returned as `stale=false`)
 *
 * "amendment-<id>" identifies the FIRST approved amendment whose
 * id isn't in the LLD's `hldAmendmentsApplied` list. In practice
 * this points at the change the LLD needs to catch up on.
 *
 * The scanner is READ-ONLY. It does not mutate LLD artifacts.
 * The caller (`insrc workflow status`) uses the result to
 * present + suggest actions.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';

import { staleAckOf } from '../artifact-core/stale-ack.js';
import type { Staleness } from '../artifact-core/types.js';

import type { HldArtifact } from '../artifacts/hld.js';
import type { LldArtifact } from '../artifacts/lld.js';
import { computeHldEffectiveHash } from '../artifacts/lld.js';
import { amendmentsRootDir, lldFilenamePrefix } from '../storage.js';
import { listApprovedAmendments } from './store.js';
import type { AmendmentRecord } from './types.js';

// ---------------------------------------------------------------------------
// Result shape
// ---------------------------------------------------------------------------

export interface StaleLldEntry {
	readonly path:              string;      // absolute path to the LLD json
	readonly storyId:           string;
	readonly stale:             boolean;
	readonly staleReason?:      string;
	readonly currentEffective:  string;
	readonly storedEffective:   string;
	readonly ackedStale?:       { readonly at: string; readonly reason: string };
	/** The stored drift flag (Story e1bfe4a4 s3), when the LLD carries one: it is stale until updated or acknowledged. */
	readonly driftFlag?:        Staleness;
}

/** The stored drift flag of a head's meta, or undefined. */
export function driftFlagOf(meta: unknown): Staleness | undefined {
	const stale = (meta as { lifecycle?: { stale?: Staleness } } | null | undefined)?.lifecycle?.stale;
	return stale !== undefined && typeof stale.upstream?.entityId === 'string' ? stale : undefined;
}

/** sc4 DriftFlag as the pending list, the content reply and insrc_present report it (Story e1bfe4a4 s3). */
export interface DriftView {
	readonly causedBy: { readonly artifactId: string; readonly kind: 'amendment' | 'build-deviation' | 'bugfix' | 'upstream-change'; readonly revision: number };
	readonly since:    string;
	/** What the cause changed in this record, when it said so. */
	readonly quote?:   string | undefined;
}

const DRIFT_KIND = { 'amended-by': 'amendment', 'deviated-by': 'build-deviation', 'fixed-by': 'bugfix' } as const;

/** The drift view of a head's meta, or undefined when it carries no flag. A flag set before this Story (no relation)
 *  is reported as an 'upstream-change'. */
export function driftViewOf(meta: unknown): DriftView | undefined {
	const flag = driftFlagOf(meta);
	if (flag === undefined) return undefined;
	const relation = flag.upstream.relation as keyof typeof DRIFT_KIND | undefined;
	const quote = (flag.upstream as { quote?: unknown }).quote;
	return {
		causedBy: { artifactId: flag.upstream.entityId, kind: (relation !== undefined && Object.hasOwn(DRIFT_KIND, relation) ? DRIFT_KIND[relation] : undefined) ?? 'upstream-change', revision: flag.upstreamRevision },
		since: flag.since,
		...(typeof quote === 'string' && quote.length > 0 ? { quote } : {}),
	};
}

/** The staleness reason a drift flag gives: what flagged the record, how, and at which revision. */
export function driftReasonOf(flag: Staleness): string {
	return `drift: ${flag.upstream.entityId}${flag.upstream.relation !== undefined ? ` (${flag.upstream.relation})` : ''} r${flag.upstreamRevision}`;
}

/**
 * The approved amendments an LLD's effective-hash comparison counts: every amendment without the drift marker (as
 * before Story e1bfe4a4 s3), and a drift-marked one only when the LLD already applied it. A drift-marked amendment
 * flagged the LLDs it altered when it was approved, so it never hash-stales an LLD it did not flag.
 */
export function hashedAmendmentsFor(amendments: readonly AmendmentRecord[], applied: readonly string[] | undefined): readonly AmendmentRecord[] {
	const done = new Set(applied ?? []);
	return amendments.filter(a => a.driftTargeted !== true || done.has(a.id));
}

// ---------------------------------------------------------------------------
// Scanner
// ---------------------------------------------------------------------------

/** Scan every LLD under `.insrc/artifacts/LLD-<epicHash>-*.json`
 *  and return one entry per LLD.
 *
 *  Does not throw when an LLD is missing metadata; instead marks
 *  it stale with `reason='malformed'`. */
export function scanLldStaleness(
	repoPath: string,
	epicHash: string,
	baseHld:  HldArtifact,
): readonly StaleLldEntry[] {
	const dir = amendmentsRootDir(repoPath);   // same root as amendments
	if (!existsSync(dir)) return [];
	const prefix = lldFilenamePrefix(epicHash);
	const amendments = listApprovedAmendments(repoPath, epicHash);
	const epicEffective = computeHldEffectiveHash(baseHld.meta.runId, amendments.map(a => a.id));

	const out: StaleLldEntry[] = [];
	for (const name of readdirSync(dir)) {
		if (!name.endsWith('.json')) continue;
		if (!name.startsWith(prefix)) continue;
		const storyIdFromName = name.slice(prefix.length, -'.json'.length);
		const path = join(dir, name);
		let raw: string;
		try {
			raw = readFileSync(path, 'utf8');
		} catch { continue; }
		let doc: unknown;
		try {
			doc = JSON.parse(raw);
		} catch {
			out.push({ path, storyId: storyIdFromName, stale: true, staleReason: 'malformed', currentEffective: epicEffective, storedEffective: '' });
			continue;
		}
		const artifact = doc as LldArtifact;
		if (typeof artifact !== 'object' || artifact === null || typeof artifact.meta !== 'object' || artifact.meta === null) {
			out.push({ path, storyId: storyIdFromName, stale: true, staleReason: 'malformed', currentEffective: epicEffective, storedEffective: '' });
			continue;
		}
		const meta = artifact.meta;
		if (typeof meta.hldEffectiveHash !== 'string' || typeof meta.hldBaseRunId !== 'string') {
			out.push({ path, storyId: meta.storyId ?? storyIdFromName, stale: true, staleReason: 'malformed', currentEffective: epicEffective, storedEffective: '' });
			continue;
		}
		const storyId = meta.storyId ?? storyIdFromName;
		const ackedStale = staleAckOf(repoPath, basename(path).replace(/\.json$/, ''));
		const counted = hashedAmendmentsFor(amendments, meta.hldAmendmentsApplied);
		const currentEffective = computeHldEffectiveHash(baseHld.meta.runId, counted.map(a => a.id));
		const driftFlag = driftFlagOf(meta);
		if (driftFlag !== undefined) {
			out.push({ path, storyId, stale: true, staleReason: driftReasonOf(driftFlag), currentEffective, storedEffective: meta.hldEffectiveHash, driftFlag, ...(ackedStale !== undefined ? { ackedStale } : {}) });
			continue;
		}

		if (meta.hldEffectiveHash === currentEffective) {
			out.push({ path, storyId, stale: false, currentEffective, storedEffective: meta.hldEffectiveHash, ...(ackedStale !== undefined ? { ackedStale } : {}) });
			continue;
		}
		let reason: string;
		if (meta.hldBaseRunId !== baseHld.meta.runId) {
			reason = 'hld-rerun';
		} else {
			const applied = new Set(meta.hldAmendmentsApplied ?? []);
			const missing = counted.find(a => !applied.has(a.id));
			reason = missing !== undefined ? `amendment-${missing.id}` : 'unknown';
		}
		out.push({ path, storyId, stale: true, staleReason: reason, currentEffective, storedEffective: meta.hldEffectiveHash, ...(ackedStale !== undefined ? { ackedStale } : {}) });
	}
	return out;
}

/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Targeted drift flags for an approved amendment (Story e1bfe4a4 s3, sc4). An amendment changes one shared contract or
 * boundary; only the LLDs of the Stories that own or consume that contract are designed against what changed, so only those
 * are flagged stale, naming the amendment. Amendments that add a Story, reorder the rollout or retarget a non-functional
 * requirement change no Story's contract and flag nothing. The Story that proposed the amendment designed against it already.
 */

import { existsSync, readFileSync } from 'node:fs';

import type { HldBody } from '../artifacts/hld.js';
import { ArtifactIds } from '../artifact-ids.js';
import type { LifecycleService } from '../artifact-core/lifecycle-service.js';
import type { Actor, Status } from '../artifact-core/types.js';
import { getLogger } from '../../shared/logger.js';
import { artifactJsonPath, hldArtifactId, lldArtifactId } from '../storage.js';
import { applyAmendments } from './applier.js';
import type { AmendmentRecord } from './types.js';

/** The parts of an HLD body the targets are read from. */
export type DriftHld = Pick<HldBody, 'sharedContracts' | 'storyBoundaries'>;

const log = getLogger('amendments-drift');

/** A record a drift flag could not be written to, and why. The approval that caused it stands. */
export interface DriftFlagFailure {
	readonly artifactId: string;
	readonly causedBy:   string;
	readonly reason:     string;
}

export interface DriftFlagOutcome {
	readonly flagged:  readonly string[];
	readonly failures: readonly DriftFlagFailure[];
}

const ENDED: readonly Status[] = ['withdrawn', 'superseded'];

/**
 * The Story ids whose LLDs `record` alters, read from the (effective) HLD's story boundaries: the Stories that own the
 * amendment's contract and the Stories that depend on it, plus the old owner an ownership change names. The proposing
 * Story is excluded.
 */
export function driftTargetStories(record: AmendmentRecord, hld: DriftHld): string[] {
	const a = record.amendment;
	const stories = new Set<string>();
	const ofContract = (id: string): void => {
		for (const b of hld.storyBoundaries) if (b.owns.includes(id) || b.depends.includes(id)) stories.add(b.storyId);
	};
	switch (a.type) {
		case 'sharedContract.fieldAdd':
		case 'sharedContract.fieldRemove':
		case 'sharedContract.rename':
		case 'sharedContract.methodAdd':
			ofContract(a.contractId);
			break;
		case 'storyBoundary.reassignOwnership':
			// the effective boundaries already show the new owner; the old owner no longer owns it there but designed against it
			ofContract(a.contractId);
			stories.add(a.oldOwner);
			break;
		case 'storyBoundary.addConsumer':
			ofContract(a.contractId);
			break;
		case 'definition.supersede':
			// A definition note changes the Define, not the HLD: no LLD is altered.
			return [];
		default:
			// storyBoundary.addStory, nonFunctional.retarget and rollout.*: no Story's contract changes.
			return [];
	}
	if (record.proposedBy.storyId !== undefined) stories.delete(record.proposedBy.storyId);
	return [...stories].sort();
}

/**
 * The effective HLD of an Epic for drift targeting: its base HLD with each of `approved` applied in order. An amendment
 * that no longer applies is skipped and returned in `skipped`, so one stale amendment never hides the targets of the
 * others. Throws when the base HLD cannot be read.
 */
export function effectiveDriftHld(repoPath: string, epicHash: string, approved: readonly AmendmentRecord[]): { readonly hld: DriftHld; readonly skipped: readonly { readonly id: string; readonly reason: string }[] } {
	const raw = JSON.parse(readFileSync(artifactJsonPath(repoPath, hldArtifactId(epicHash)), 'utf8')) as { body?: HldBody };
	if (raw.body === undefined || !Array.isArray(raw.body.sharedContracts) || !Array.isArray(raw.body.storyBoundaries)) {
		throw new Error(`the HLD of ${epicHash} has no shared contracts or story boundaries`);
	}
	let body: HldBody = raw.body;
	const skipped: { id: string; reason: string }[] = [];
	for (const amendment of approved) {
		try { body = applyAmendments(body, [amendment]); }
		catch (err) { skipped.push({ id: amendment.id, reason: err instanceof Error ? err.message : String(err) }); }
	}
	return { hld: body, skipped };
}

/**
 * Mark stale each existing LLD `record` alters, with upstream = the amendment at `revision`. A failure is logged and
 * returned, never thrown: the approval that caused the flags stands, and the other LLDs are still flagged.
 */
export async function flagAmendmentDrift(
	repoPath: string, record: AmendmentRecord, revision: number, hld: DriftHld,
	lifecycle: LifecycleService, by: Actor,
): Promise<DriftFlagOutcome> {
	const targets = driftTargetStories(record, hld)
		.map(story => lldArtifactId(record.epicHash, story))
		.filter(id => existsSync(artifactJsonPath(repoPath, id)));
	return flagRecords(lifecycle, targets, { entityId: record.id, type: 'AMD', relation: 'amended-by' }, revision, by);
}

/** Mark each of `ids` stale naming `upstream` at `revision`; an ended target is skipped as 'target-ended'. */
export async function flagRecords(
	lifecycle: LifecycleService, ids: readonly string[],
	upstream: { readonly entityId: string; readonly type: string; readonly relation: 'amended-by' | 'deviated-by' | 'fixed-by' },
	revision: number, by: Actor,
	/** What changed in each record, quoted on its flag (a BUILD's designDeviations, an ISSUE's designImpact). */
	quotes?: ReadonlyMap<string, string | undefined>,
): Promise<DriftFlagOutcome> {
	const flagged: string[] = [];
	const failures: DriftFlagFailure[] = [];
	for (const id of ids) {
		try {
			if (ArtifactIds.parse(id) === undefined) throw new Error(`'${id}' is not an artifact id`);
			const seen = await lifecycle.inspect(id);
			if (seen === undefined) throw new Error(`${id} does not exist`);
			if (ENDED.includes(seen.status)) {
				log.warn({ id, causedBy: upstream.entityId }, 'drift flag skipped: the record has ended');
				failures.push({ artifactId: id, causedBy: upstream.entityId, reason: 'target-ended' });
				continue;
			}
			const quote = quotes?.get(id);
			await lifecycle.apply(id, 'mark-stale', by, { upstream: { upstream: quote !== undefined && quote.length > 0 ? { ...upstream, quote } : upstream, upstreamRevision: revision } });
			flagged.push(id);
		} catch (err) {
			const reason = err instanceof Error ? err.message : String(err);
			log.warn({ id, causedBy: upstream.entityId, reason }, 'drift flag failed; the approval stands');
			failures.push({ artifactId: id, causedBy: upstream.entityId, reason });
		}
	}
	return { flagged, failures };
}

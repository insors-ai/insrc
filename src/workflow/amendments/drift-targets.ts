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
 * amendment's contract and the Stories that depend on it (the contract's own owner and consumer lists are read too, so a
 * boundary list that lags them still finds them). The proposing Story is excluded.
 */
export function driftTargetStories(record: AmendmentRecord, hld: DriftHld): string[] {
	const a = record.amendment;
	const stories = new Set<string>();
	const ofContract = (id: string): void => {
		for (const b of hld.storyBoundaries) if (b.owns.includes(id) || b.depends.includes(id)) stories.add(b.storyId);
		const c = hld.sharedContracts.find(x => x.id === id);
		if (c === undefined) return;
		stories.add(c.ownedByStory);
		for (const s of c.consumedByStories) stories.add(s);
	};
	switch (a.type) {
		case 'sharedContract.fieldAdd':
		case 'sharedContract.fieldRemove':
		case 'sharedContract.rename':
		case 'sharedContract.methodAdd':
			ofContract(a.contractId);
			break;
		case 'storyBoundary.reassignOwnership':
			ofContract(a.contractId);
			stories.add(a.oldOwner);
			stories.add(a.newOwner);
			break;
		case 'storyBoundary.addConsumer':
			ofContract(a.contractId);
			stories.add(a.consumer);
			break;
		default:
			// storyBoundary.addStory, nonFunctional.retarget and rollout.*: no Story's contract changes.
			return [];
	}
	if (record.proposedBy.storyId !== undefined) stories.delete(record.proposedBy.storyId);
	return [...stories].sort();
}

/**
 * The effective HLD of `record`'s Epic: its base HLD with `approved` applied (which includes `record` once approved), or
 * the base alone when they no longer apply. Throws when the base HLD cannot be read.
 */
export function effectiveDriftHld(repoPath: string, epicHash: string, approved: readonly AmendmentRecord[]): DriftHld {
	const raw = JSON.parse(readFileSync(artifactJsonPath(repoPath, hldArtifactId(epicHash)), 'utf8')) as { body?: HldBody };
	if (raw.body === undefined || !Array.isArray(raw.body.sharedContracts) || !Array.isArray(raw.body.storyBoundaries)) {
		throw new Error(`the HLD of ${epicHash} has no shared contracts or story boundaries`);
	}
	try { return applyAmendments(raw.body, approved); }
	catch { return raw.body; }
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
	upstream: { readonly entityId: string; readonly type: string; readonly relation: 'amended-by' },
	revision: number, by: Actor,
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
			await lifecycle.apply(id, 'mark-stale', by, { upstream: { upstream, upstreamRevision: revision } });
			flagged.push(id);
		} catch (err) {
			const reason = err instanceof Error ? err.message : String(err);
			log.warn({ id, causedBy: upstream.entityId, reason }, 'drift flag failed; the approval stands');
			failures.push({ artifactId: id, causedBy: upstream.entityId, reason });
		}
	}
	return { flagged, failures };
}

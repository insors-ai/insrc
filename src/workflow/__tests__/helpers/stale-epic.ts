/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * TEST HELPER (Story e1bfe4a4 s3) — an Epic with an approved Define and HLD, approved LLDs, and approved amendments with or
 * without the drift marker, for the staleness scan, the plan gate and the chain status.
 */

import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { createRepoLifecycle } from '../../artifact-core/repo-lifecycle.js';
import type { Actor, Staleness } from '../../artifact-core/types.js';
import { computeHldEffectiveHash } from '../../artifacts/lld.js';
import { proposeAmendment } from '../../amendments/store.js';
import { defineArtifactPaths, hldArtifactPaths, lldArtifactPaths } from '../../storage.js';
import { approvedMeta, markApprovedSync } from '../lifecycle-fixtures.js';

export const HASH = 'd7e8f9a0b1c2d3e4';
export const HLD_RUN = 'hld-run-1';
const CREATED = '2026-07-17T07:42:28.275Z';
const alice: Actor = { id: 'github:alice', kind: 'person', properties: {} };

/** A repository whose Epic has an approved Define (stories s1, s2) and HLD (sc1 owned by s1, used by s2). */
export function mkStaleEpic(): string {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-stale-'));
	const dp = defineArtifactPaths(repo, HASH, CREATED, 'epic');
	mkdirSync(dirname(dp.json), { recursive: true });
	writeFileSync(dp.json, JSON.stringify({
		meta: { workflow: 'define', runId: 'def-1', schemaVersion: 1, epicHash: HASH, epicSlug: 'stale', createdAt: CREATED, epicCreatedAt: CREATED },
		body: {
			flavor: 'enhancement', problem: 'x', nonGoals: [], assumptions: [], constraints: [],
			stories: [
				{ id: 's1', title: 'One', userValue: 'v', acceptanceCriteria: [{ id: 'ac1', given: 'a', when: 'b', then: 'c', operationalizes: [] }], dependsOn: [] },
				{ id: 's2', title: 'Two', userValue: 'v', acceptanceCriteria: [{ id: 'ac1', given: 'a', when: 'b', then: 'c', operationalizes: [] }], dependsOn: [] },
			],
			openQuestions: [],
		},
		citations: [],
	}, null, 2));
	markApprovedSync(dp.json);
	const hp = hldArtifactPaths(repo, HASH, CREATED, 'epic');
	writeFileSync(hp.json, JSON.stringify({
		meta: { workflow: 'design.epic', runId: HLD_RUN, schemaVersion: 1, epicHash: HASH, epicSlug: 'stale', createdAt: CREATED, epicCreatedAt: CREATED },
		body: {
			frameworkSummary: 'x', architectureShape: 'x',
			sharedContracts: [{ id: 'sc1', name: 'A', purpose: 'p', interfaceSketch: 'interface A {}', ownedByStory: 's1', consumedByStories: ['s2'], assumptions: [] }],
			storyBoundaries: [{ storyId: 's1', owns: ['sc1'], depends: [], internal: 'x' }, { storyId: 's2', owns: [], depends: ['sc1'], internal: 'x' }],
			nonFunctional: {},
			rolloutOverview: { phases: [{ name: 'A', includesStories: ['s1', 's2'], rationale: 'x', backwardCompat: '', featureFlag: null }], orderingRationale: 'x', riskyBits: [] },
			alternativesConsidered: [{ id: 'a1', name: 'x', oneLineSummary: 'x', approach: 'x', pros: ['x'], cons: ['x'], costEstimate: 'S' }],
			chosenAlternative: 'a1', openQuestions: [],
		},
		citations: [],
	}, null, 2));
	markApprovedSync(hp.json);
	return repo;
}

/** Seed the approved LLD of `storyId`, designed against the HLD with `applied` amendments, optionally carrying a drift flag. */
export function seedLld(repo: string, storyId: string, applied: readonly string[], stale?: Staleness): string {
	const lp = lldArtifactPaths(repo, HASH, storyId, CREATED, 'epic');
	mkdirSync(dirname(lp.json), { recursive: true });
	const approved = approvedMeta({ at: '2026-01-01T00:00:00Z' }) as { lifecycle: Record<string, unknown> };
	writeFileSync(lp.json, JSON.stringify({
		meta: {
			workflow: 'design.story', runId: `lld-${storyId}`, schemaVersion: 1, epicHash: HASH, epicSlug: 'stale', storyId, createdAt: CREATED, epicCreatedAt: CREATED,
			hldBaseRunId: HLD_RUN, hldEffectiveHash: computeHldEffectiveHash(HLD_RUN, applied), hldAmendmentsApplied: [...applied],
			...approved, lifecycle: { ...approved.lifecycle, ...(stale !== undefined ? { stale } : {}) },
		},
		body: {
			hldContextSlice: {}, contractDetails: { surfaceLevel: 'internal', api: [] },
			dataModelChanges: [], interactionWithShared: [],
			errorPaths: { errorCases: [], edgeCases: [], invariantsToPreserve: [] },
			testStrategy: { testLevels: [{ level: 'unit', purpose: 'x', subjects: ['unit: s'] }], acceptanceMapping: [], testFramework: 'node:test' },
			alternativesConsidered: [{ id: 'a1', name: 'x', oneLineSummary: 'x', approach: 'x', pros: [], cons: [], costEstimate: 'S' }],
			chosenAlternative: 'a1', openQuestions: [],
		},
		citations: [],
	}, null, 2));
	return lp.json;
}

/** Propose and approve amendment `n` (proposed by s2) on sc1; `driftTargeted` approves it the way Story s3 does. */
export async function approvedAmendment(repo: string, n: number, driftTargeted: boolean): Promise<string> {
	const id = `AMD-${HASH}-${n}`;
	await proposeAmendment(repo, {
		id, epicHash: HASH, epicSlug: 'stale', hldBaseRunId: HLD_RUN,
		amendment: { type: 'sharedContract.fieldAdd', contractId: 'sc1', field: { name: `f${n}`, type: 'number', optional: true, purpose: 'p' }, breaking: false },
		rationale: 'r', citations: [], proposedBy: { workflow: 'design.story', runId: 'lld-s2', storyId: 's2', stepId: 's4' },
		proposedAt: '2026-12-28T00:00:00.000Z', status: 'pending',
	});
	const { service } = createRepoLifecycle(repo);
	await service.apply(id, 'approve', alice, driftTargeted ? { driftTargeted: true } : {});
	return id;
}

/** A drift flag naming `cause`. */
export function flag(cause: string): Staleness {
	return { upstream: { entityId: cause, type: 'AMD', relation: 'amended-by' } as Staleness['upstream'], upstreamRevision: 1, since: '2026-12-28T00:00:00.000Z' };
}

/** The JSON of a head on disk. */
export const headOf = (path: string): { meta: Record<string, unknown> } => JSON.parse(readFileSync(path, 'utf8')) as { meta: Record<string, unknown> };

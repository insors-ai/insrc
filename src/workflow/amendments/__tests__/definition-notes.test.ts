/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Definition notes (Story e1bfe4a4 s6): a `definition.supersede` amendment rewords or retires
 * one Define constraint or criterion and is never applied to the HLD.
 *
 * Run:
 *   npx tsx --test src/workflow/amendments/__tests__/definition-notes.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { Amendment, AmendmentRecord } from '../types.js';
import { isAmendmentRecord } from '../types.js';

const HASH = 'a3f4b8c9d1e2f3a4';

const NOTE: Amendment = {
	type:   'definition.supersede',
	target: { kind: 'criterion', storyId: 's1', criterionId: 'ac2' },
	effect: { kind: 'replaced', text: 'The pane shows the reason.' },
	reason: 'The criterion named a removed command.',
};

const HLD_KIND: Amendment = {
	type: 'sharedContract.fieldAdd',
	contractId: 'sc1',
	field: { name: 'sortBy', type: 'string', optional: true, purpose: 'sort order' },
	breaking: false,
};

function rec(amendment: Amendment, base: { hldBaseRunId: string; definitionBaseHash?: string }): Record<string, unknown> {
	return {
		id: `AMD-${HASH}-1`, epicHash: HASH, epicSlug: 'test-epic',
		...base,
		amendment, rationale: 'r', citations: [],
		proposedBy: { workflow: 'build', runId: 'run-1', stepId: 'note' },
		proposedAt: '2026-12-29T00:00:00.000Z', status: 'pending',
	};
}

test('record validator accepts a note and an HLD kind, each with its own base', () => {
	assert.equal(isAmendmentRecord(rec(NOTE, { hldBaseRunId: '', definitionBaseHash: 'd'.repeat(64) })), true);
	const retired: Amendment = { type: 'definition.supersede', target: { kind: 'constraint', constraintId: 'k2' }, effect: { kind: 'retired' }, reason: 'gone', decidingRecord: 'LLD-x-s1' };
	assert.equal(isAmendmentRecord(rec(retired, { hldBaseRunId: '', definitionBaseHash: 'abc' })), true);
	const local: Amendment = { type: 'definition.supersede', target: { kind: 'constraint', constraintId: 'k1', storyId: 's2' }, effect: { kind: 'retired' }, reason: 'gone' };
	assert.equal(isAmendmentRecord(rec(local, { hldBaseRunId: '', definitionBaseHash: 'abc' })), true);
	assert.equal(isAmendmentRecord(rec(HLD_KIND, { hldBaseRunId: 'base-1' })), true);
});

test('record validator refuses mixed or missing bases', () => {
	assert.equal(isAmendmentRecord(rec(NOTE, { hldBaseRunId: 'base-1', definitionBaseHash: 'abc' })), false, 'note with an HLD base');
	assert.equal(isAmendmentRecord(rec(NOTE, { hldBaseRunId: '' })), false, 'note with no Define base');
	assert.equal(isAmendmentRecord(rec(NOTE, { hldBaseRunId: '', definitionBaseHash: '  ' })), false, 'note with a blank Define base');
	assert.equal(isAmendmentRecord(rec(HLD_KIND, { hldBaseRunId: 'base-1', definitionBaseHash: 'abc' })), false, 'HLD kind with a Define base');
	assert.equal(isAmendmentRecord(rec(HLD_KIND, { hldBaseRunId: '' })), false, 'HLD kind with no HLD base');
});

test('record validator refuses a note with a malformed target or effect', () => {
	const base = { hldBaseRunId: '', definitionBaseHash: 'abc' };
	const bad: Record<string, unknown>[] = [
		{ ...NOTE, target: { kind: 'story', storyId: 's1' } },
		{ ...NOTE, target: { kind: 'criterion', storyId: 's1' } },
		{ ...NOTE, target: { kind: 'criterion', storyId: '', criterionId: 'ac1' } },
		{ ...NOTE, target: { kind: 'constraint', constraintId: ' ' } },
		{ ...NOTE, target: { kind: 'constraint', constraintId: 'k1', storyId: '' } },
		{ ...NOTE, target: null },
		{ ...NOTE, effect: { kind: 'replaced', text: '' } },
		{ ...NOTE, effect: { kind: 'removed' } },
		{ ...NOTE, effect: undefined },
		{ ...NOTE, reason: '   ' },
		{ ...NOTE, decidingRecord: '' },
	];
	for (const a of bad) assert.equal(isAmendmentRecord(rec(a as unknown as Amendment, base)), false, JSON.stringify(a));
});

// Type-level check: a note is an Amendment and a record may carry its Define base.
const _typed: AmendmentRecord = rec(NOTE, { hldBaseRunId: '', definitionBaseHash: 'abc' }) as unknown as AmendmentRecord;
void _typed;

// ---------------------------------------------------------------------------
// t2: notes stay out of every HLD path
// ---------------------------------------------------------------------------

import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { artifactJsonPath, hldArtifactId, lldArtifactId } from '../../storage.js';
import type { HldArtifact, HldBody } from '../../artifacts/hld.js';
import type { LldArtifact } from '../../artifacts/lld.js';
import { applyAmendments, AmendmentApplyError } from '../applier.js';
import { driftTargetStories } from '../drift-targets.js';
import { getEffectiveHash, getEffectiveHld } from '../effective.js';
import { scanLldStaleness } from '../staleness.js';
import { approveAmendment, approvedInApplyOrder, listApprovedAmendments, proposeAmendment, readAmendment } from '../store.js';
import { mkAmendmentRepo } from './epic-head.js';

function hldBody(): HldBody {
	return {
		frameworkSummary: 'x', architectureShape: 'x',
		sharedContracts: [{ id: 'sc1', name: 'API', purpose: 'p', interfaceSketch: 'interface API { fn(): void; }', ownedByStory: 's1', consumedByStories: ['s2'], assumptions: [] }],
		storyBoundaries: [
			{ storyId: 's1', owns: ['sc1'], depends: [], internal: 'x' },
			{ storyId: 's2', owns: [], depends: ['sc1'], internal: 'x' },
		],
		nonFunctional: { performance: 'x' },
		rolloutOverview: { phases: [{ name: 'A', includesStories: ['s1', 's2'], rationale: 'x', backwardCompat: '', featureFlag: null }], orderingRationale: 'x', riskyBits: [] },
		alternativesConsidered: [
			{ id: 'a1', name: 'A1', oneLineSummary: 'x', approach: 'x', pros: ['x'], cons: ['x'], costEstimate: 'S' },
			{ id: 'a2', name: 'A2', oneLineSummary: 'x', approach: 'x', pros: ['x'], cons: ['x'], costEstimate: 'S' },
		],
		chosenAlternative: 'a1', openQuestions: [],
	};
}

function seedHld(repo: string): HldArtifact {
	const json = artifactJsonPath(repo, hldArtifactId(HASH));
	mkdirSync(dirname(json), { recursive: true });
	const a: HldArtifact = {
		meta: { workflow: 'design.epic', runId: 'hld-1', repoPath: repo, createdAt: new Date().toISOString(), model: 'client', elapsedMs: 0, repoIndexedAt: null, schemaVersion: 1, epicHash: HASH, epicSlug: 'test-epic', approvedAt: new Date().toISOString() },
		body: hldBody(), citations: [{ id: 'c1', kind: 'analyze-bundle', ref: 'x' }],
	};
	writeFileSync(json, JSON.stringify(a, null, 2));
	return a;
}

function seedLld(repo: string, storyId: string, hash: string): void {
	const json = artifactJsonPath(repo, lldArtifactId(HASH, storyId));
	mkdirSync(dirname(json), { recursive: true });
	const a: LldArtifact = {
		meta: { workflow: 'design.story', runId: `lld-${storyId}`, repoPath: repo, createdAt: new Date().toISOString(), model: 'client', elapsedMs: 0, repoIndexedAt: null, schemaVersion: 1, epicHash: HASH, epicSlug: 'test-epic', storyId, hldBaseRunId: 'hld-1', hldEffectiveHash: hash, hldAmendmentsApplied: [] },
		body: {
			hldContextSlice: {} as never, contractDetails: { surfaceLevel: 'internal', api: [] }, dataModelChanges: [], interactionWithShared: [],
			errorPaths: { errorCases: [], edgeCases: [], invariantsToPreserve: [] }, testStrategy: { testLevels: [], acceptanceMapping: [], testFramework: 'x' },
			alternativesConsidered: [], chosenAlternative: 'a1', openQuestions: [],
		},
		citations: [],
	};
	writeFileSync(json, JSON.stringify(a, null, 2));
}

function noteRecord(id: string): AmendmentRecord {
	return {
		id, epicHash: HASH, epicSlug: 'test-epic', hldBaseRunId: '', definitionBaseHash: 'd'.repeat(64),
		amendment: NOTE, rationale: 'reword', citations: [],
		proposedBy: { workflow: 'build', runId: 'run-1', storyId: 's2', stepId: 'note' },
		proposedAt: new Date().toISOString(), status: 'pending',
	};
}

test('an approved note leaves the effective HLD, its hash and LLD staleness unchanged and is never applied', async () => {
	const repo = mkAmendmentRepo(HASH);
	try {
		const base = seedHld(repo);
		const before = getEffectiveHash(repo, HASH, base);
		seedLld(repo, 's1', before);
		seedLld(repo, 's2', before);
		const staleBefore = scanLldStaleness(repo, HASH, base);

		const id = `AMD-${HASH}-1`;
		await proposeAmendment(repo, noteRecord(id));
		const read = readAmendment(repo, id);
		assert.equal(read.definitionBaseHash, 'd'.repeat(64), 'the Define base round-trips through the head');
		assert.equal(read.hldBaseRunId, '');
		await approveAmendment(repo, id, 'tester');
		assert.equal(readAmendment(repo, id).status, 'approved');

		assert.deepEqual(listApprovedAmendments(repo, HASH), [], 'approvedInApplyOrder never returns a note');
		assert.equal(getEffectiveHash(repo, HASH, base), before);
		assert.deepEqual(getEffectiveHld(repo, HASH, base).body, base.body);
		assert.deepEqual(scanLldStaleness(repo, HASH, base), staleBefore);
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('approvedInApplyOrder excludes a note; the applier refuses one; driftTargetStories returns []', () => {
	const approved = { ...noteRecord(`AMD-${HASH}-2`), status: 'approved' as const, approvedAt: '2026-12-29T00:00:00.000Z' };
	assert.deepEqual(approvedInApplyOrder([approved]), []);
	assert.throws(() => applyAmendments(hldBody(), [approved]), (e: unknown) => e instanceof AmendmentApplyError && /definition note/.test(e.message));
	assert.deepEqual(driftTargetStories(approved, hldBody()), []);
});

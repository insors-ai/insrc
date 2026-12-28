/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Story e1bfe4a4 s3 t2 — the LLDs an amendment alters, per amendment type. Run: npx tsx --test-force-exit <this file> */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { driftTargetStories } from '../drift-targets.js';
import type { Amendment, AmendmentRecord } from '../types.js';

const contract = (id: string, owner: string, consumers: string[]) => ({ id, name: id, purpose: 'p', interfaceSketch: 'x', ownedByStory: owner, consumedByStories: consumers, assumptions: [] });
const boundary = (storyId: string, owns: string[], depends: string[]) => ({ storyId, owns, depends, internal: 'x' });
// s3 depends on sc1 only through its boundary (the contract's consumer list lags it); s7 uses nothing
const contracts = {
	sharedContracts: [contract('sc1', 's1', ['s2']), contract('sc2', 's4', [])],
	storyBoundaries: [boundary('s1', ['sc1'], []), boundary('s2', [], ['sc1']), boundary('s3', [], ['sc1']), boundary('s4', ['sc2'], []), boundary('s7', [], [])],
};
const record = (amendment: Amendment, proposer?: string): AmendmentRecord => ({
	id: 'AMD-a3f4b8c9d1e2f3a4-1', epicHash: 'a3f4b8c9d1e2f3a4', epicSlug: 'e', hldBaseRunId: 'r', amendment, rationale: 'r', citations: [],
	proposedBy: { workflow: 'design.story', runId: 'r', stepId: 's', ...(proposer !== undefined ? { storyId: proposer } : {}) },
	proposedAt: '2026-12-28T00:00:00.000Z', status: 'approved',
});

describe('driftTargetStories', () => {
	it('altered LLDs per amendment type; proposing LLD excluded', () => {
		// a shared-contract change alters its owner and every consumer
		for (const a of [
			{ type: 'sharedContract.fieldAdd', contractId: 'sc1', field: { name: 'x', type: 'string' } },
			{ type: 'sharedContract.fieldRemove', contractId: 'sc1', fieldName: 'x' },
			{ type: 'sharedContract.rename', contractId: 'sc1', oldName: 'a', newName: 'b' },
			{ type: 'sharedContract.methodAdd', contractId: 'sc1', method: { name: 'm', params: [], returns: 'void' } },
		]) assert.deepEqual(driftTargetStories(record(a as unknown as Amendment), contracts), ['s1', 's2', 's3'], a.type);
		// the Story that proposed it is left out
		assert.deepEqual(driftTargetStories(record({ type: 'sharedContract.fieldRemove', contractId: 'sc1', fieldName: 'x' } as unknown as Amendment, 's2'), contracts), ['s1', 's3']);
		// ownership moves: the old and new owners and the consumers
		assert.deepEqual(driftTargetStories(record({ type: 'storyBoundary.reassignOwnership', contractId: 'sc2', oldOwner: 's4', newOwner: 's5' } as Amendment), contracts), ['s4', 's5']);
		// a new consumer: the contract's owner and consumers, and the new consumer
		assert.deepEqual(driftTargetStories(record({ type: 'storyBoundary.addConsumer', contractId: 'sc2', consumer: 's6' } as Amendment, 's6'), contracts), ['s4']);
		// these change no Story's contract
		for (const a of [
			{ type: 'storyBoundary.addStory', storyId: 's7', internal: 'x' },
			{ type: 'nonFunctional.retarget', target: 'latency', from: '1', to: '2' },
			{ type: 'rollout.reorder', newOrder: ['p1'] },
			{ type: 'rollout.splitPhase', phaseId: 'p1' },
			{ type: 'rollout.mergePhases', phaseIds: ['p1', 'p2'] },
		]) assert.deepEqual(driftTargetStories(record(a as unknown as Amendment), contracts), [], a.type);
		// an unknown contract flags only what the amendment names itself
		assert.deepEqual(driftTargetStories(record({ type: 'sharedContract.fieldRemove', contractId: 'sc9', fieldName: 'x' } as unknown as Amendment), contracts), []);
	});
});

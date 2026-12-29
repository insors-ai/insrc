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

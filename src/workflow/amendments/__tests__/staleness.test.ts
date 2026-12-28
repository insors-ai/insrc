/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Story e1bfe4a4 s3 t3 — the staleness scan reports a stored drift flag with its cause, and the chain status shows it.
 * Run: npx tsx --test-force-exit src/workflow/amendments/__tests__/staleness.test.ts
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';

import { readBaseHld } from '../../gates.js';
import { buildChainReport, formatChainReport } from '../../chain.js';
import { driftViewOf, scanLldStaleness } from '../staleness.js';
import { HASH, approvedAmendment, flag, mkStaleEpic, seedLld } from '../../__tests__/helpers/stale-epic.js';

describe('scanLldStaleness and stored drift flags', () => {
	it('stored flags reported with cause; chain status shows it', async () => {
		const repo = mkStaleEpic();
		try {
			const marked = await approvedAmendment(repo, 1, true);
			seedLld(repo, 's1', [], flag(marked));   // flagged by the drift-marked amendment
			seedLld(repo, 's2', []);                  // not flagged; the drift-marked amendment does not hash-stale it
			const byStory = new Map(scanLldStaleness(repo, HASH, readBaseHld(repo, HASH)).map(e => [e.storyId, e]));
			const s1 = byStory.get('s1')!;
			assert.equal(s1.stale, true);
			assert.equal(s1.staleReason, `drift: ${marked} (amended-by) r1`);
			assert.equal(s1.driftFlag?.upstream.entityId, marked);
			assert.equal(byStory.get('s2')?.stale, false);

			// a legacy amendment keeps today's reason for an LLD that did not apply it
			const legacy = await approvedAmendment(repo, 2, false);
			const after = new Map(scanLldStaleness(repo, HASH, readBaseHld(repo, HASH)).map(e => [e.storyId, e]));
			assert.equal(after.get('s2')?.staleReason, `amendment-${legacy}`);
			assert.equal(after.get('s1')?.staleReason, `drift: ${marked} (amended-by) r1`, 'the stored flag wins over the hash reason');

			const report = formatChainReport(buildChainReport(repo, HASH));
			assert.match(report, new RegExp(`s1: One — STALE \\(drift: ${marked} \\(amended-by\\) r1\\)`));
			assert.match(report, new RegExp(`s2: Two — STALE \\(amendment-${legacy}\\)`));
		} finally { rmSync(repo, { recursive: true, force: true }); }
	});

	it('driftViewOf reports an unknown or prototype-named relation as an upstream-change', () => {
		const view = (relation: string | undefined) => driftViewOf({ lifecycle: { stale: { upstream: { entityId: 'AMD-x-1', type: 'AMD', ...(relation !== undefined ? { relation } : {}) }, upstreamRevision: 2, since: 't' } } });
		assert.equal(view('amended-by')?.causedBy.kind, 'amendment');
		for (const r of ['constructor', 'toString', '__proto__', 'derived-from', undefined]) assert.equal(view(r)?.causedBy.kind, 'upstream-change', String(r));
	});
});

/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Story e1bfe4a4 s3 t3 — the plan gate honours stored drift flags and leaves drift-marked amendments out of the hash check.
 * Run: npx tsx --test-force-exit src/workflow/__tests__/gates-stale.test.ts
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

import { ArtifactNotApprovedError, requireApprovedLld } from '../gates.js';
import { buildChainReport, formatChainReport } from '../chain.js';
import { HASH, approvedAmendment, flag, mkStaleEpic, seedLld } from './helpers/stale-epic.js';

describe('requireApprovedLld and stored drift flags', () => {
	it('flagged LLD refused; drift-marked amendments ignored in the hash check; legacy amendments unchanged', async () => {
		const repo = mkStaleEpic();
		try {
			// a flagged LLD is refused with its cause and how to clear it, even though its hash is current
			seedLld(repo, 's1', [], flag(`AMD-${HASH}-9`));
			assert.throws(() => requireApprovedLld(repo, HASH, 's1'), (err: unknown) => {
				assert.ok(err instanceof ArtifactNotApprovedError);
				assert.match(err.message, new RegExp(`drift: AMD-${HASH}-9 \\(amended-by\\) r1`));
				assert.match(err.message, /insrc_workflow_revise/);
				assert.match(err.message, /insrc_workflow_ack_drift/);
				return true;
			});
			// updated (the flag cleared): it passes
			seedLld(repo, 's1', []);
			assert.equal(requireApprovedLld(repo, HASH, 's1').meta.storyId, 's1');

			// a drift-marked amendment it did not flag never hash-stales it
			const marked = await approvedAmendment(repo, 1, true);
			assert.equal(requireApprovedLld(repo, HASH, 's1').meta.storyId, 's1');
			// an LLD designed after it (it applied the amendment) is current too
			seedLld(repo, 's2', [marked]);
			assert.equal(requireApprovedLld(repo, HASH, 's2').meta.storyId, 's2');

			// a legacy amendment (no marker) still hash-stales an LLD that did not apply it, as today
			await approvedAmendment(repo, 2, false);
			assert.throws(() => requireApprovedLld(repo, HASH, 's1'), (err: unknown) => err instanceof ArtifactNotApprovedError && /stale \(hld-amended\)/.test(err.message));
			assert.throws(() => requireApprovedLld(repo, HASH, 's2'), (err: unknown) => err instanceof ArtifactNotApprovedError && /stale \(hld-amended\)/.test(err.message));
		} finally { rmSync(repo, { recursive: true, force: true }); }
	});

	it('a flagged standalone LLD is refused by the plan gate and shown STALE with its cause', () => {
		const repo = mkStaleEpic();
		try {
			const path = seedLld(repo, 's1', [], flag('BUILD-x-s1'));
			const head = JSON.parse(readFileSync(path, 'utf8')) as { meta: Record<string, unknown> };
			writeFileSync(path, JSON.stringify({ ...head, meta: { ...head.meta, standalone: true } }, null, 2));
			assert.throws(() => requireApprovedLld(repo, HASH, 's1'), (err: unknown) => err instanceof ArtifactNotApprovedError && /drift: BUILD-x-s1 \(amended-by\) r1/.test(err.message));
			// with no HLD at all, the chain status still reads the flag from the LLD
			const hld = path.replace(/LLD-/, 'HLD-').replace(/-s1\.json$/, '.json');
			assert.ok(existsSync(hld), hld);
			rmSync(hld);
			assert.match(formatChainReport(buildChainReport(repo, HASH)), /s1: One — STALE \(drift: BUILD-x-s1 \(amended-by\) r1\)/);
		} finally { rmSync(repo, { recursive: true, force: true }); }
	});
});

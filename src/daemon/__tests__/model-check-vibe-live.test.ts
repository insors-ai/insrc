/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic unify-vibe-one-plain-cli-adapter, s5/t7: live-verifies the shipped
 * cli-vibe family's own catalog entries (NOT the unknown-model check --
 * model-check.live.test.ts already covers that) against the REAL installed
 * vibe binary. Gated: runs only with INSRC_LIVE_TESTS=1 (it spends real
 * model calls).
 *
 * Each dispatch calls the real `vibe` CLI directly (headless, --output-dir),
 * and uses readVibeExportEvidence/vibeActiveModelMatches -- the exact
 * functions t2/t4 built -- as the verification, never a fabricated result.
 *
 * Run: INSRC_LIVE_TESTS=1 npx tsx --test src/daemon/__tests__/model-check-vibe-live.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { validateModelCatalog, type FamilyDefinition } from '../model-catalog.js';
import { buildModelRegistry } from '../model-registry.js';
import { readVibeExportEvidence, vibeActiveModelMatches, vibeThinkingDowngradeWarning } from '../model-check.js';

const LIVE = process.env['INSRC_LIVE_TESTS'] === '1';
const skip = LIVE ? false : 'set INSRC_LIVE_TESTS=1 to run against the installed vibe CLI';

/** One real headless dispatch against the installed vibe binary. */
async function dispatch(modelId: string, effort?: string): Promise<{ readonly stderr: string; readonly evidence: Awaited<ReturnType<typeof readVibeExportEvidence>> }> {
	const dir = mkdtempSync(join(tmpdir(), 'insrc-vibe-t7-live-'));
	try {
		const args = ['-p', 'Reply with the single word OK.', '--model', modelId, '--approval-policy', 'auto-approve', '--output-dir', dir, ...(effort !== undefined ? ['--thinking', effort] : [])];
		let stderr = '';
		try {
			execFileSync('vibe', args, { encoding: 'utf8', timeout: 60_000 });
		} catch (err) {
			// A nonzero exit is still informative (e.g. a backend refusal) -- the
			// export.json this dispatch produced is what actually matters.
			stderr = (err as { stderr?: string }).stderr ?? '';
		}
		const evidence = await readVibeExportEvidence(dir, p => import('node:fs/promises').then(fs => fs.readFile(p, 'utf8')));
		return { stderr, evidence };
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test('model-check-vibe-live.test.ts: every shipped cli-vibe model id and its retained aliases dispatch successfully with vibeActiveModelMatches confirming the observed active_model; every declared effort runs without a downgrade or backend rejection; tier defaults and the summariser model resolve to a model this sweep confirms', { skip, timeout: 900_000 }, async () => {
	const file = validateModelCatalog();
	const registry = buildModelRegistry(file, []);
	const vibe: FamilyDefinition = file.families.find(f => f.id === 'cli-vibe')!;
	assert.equal(vibe.cliKind, 'vibe');

	const confirmedModelIds = new Set<string>();

	for (const model of vibe.models) {
		// Every model id itself, dispatched once with no effort override.
		const own = await dispatch(model.id);
		assert.equal(own.evidence.outcome, 'finished', `${model.id} (own id): ${JSON.stringify(own.evidence)}`);
		assert.ok(vibeActiveModelMatches(model.id, own.evidence.activeModel, registry), `${model.id} (own id): active_model ${own.evidence.activeModel}`);
		confirmedModelIds.add(model.id);

		// Every retained alias, dispatched the same way (the s5/t1 rename's own guarantee).
		for (const alias of model.aliases ?? []) {
			const aliased = await dispatch(alias);
			assert.equal(aliased.evidence.outcome, 'finished', `${model.id} alias '${alias}': ${JSON.stringify(aliased.evidence)}`);
			assert.ok(vibeActiveModelMatches(alias, aliased.evidence.activeModel, registry), `${model.id} alias '${alias}': active_model ${aliased.evidence.activeModel}`);
		}

		// The model's FULL declared efforts list, each its own dispatch.
		for (const effort of model.efforts) {
			const probed = await dispatch(model.id, effort);
			assert.ok(!vibeThinkingDowngradeWarning(probed.stderr, effort), `${model.id}/${effort}: silently downgraded (stderr: ${probed.stderr})`);
			const namesEffort = (text: string | undefined): boolean => text !== undefined && text.includes(effort);
			assert.ok(!namesEffort(probed.evidence.outcome) && !namesEffort(probed.evidence.errorMessage), `${model.id}/${effort}: backend rejection naming the effort (${JSON.stringify(probed.evidence)})`);
			assert.equal(probed.evidence.outcome, 'finished', `${model.id}/${effort}: ${JSON.stringify(probed.evidence)}`);
		}
	}

	// Tier defaults and the summariser model each resolve to a model this
	// sweep already confirmed, including the renamed mid-tier default.
	for (const tier of ['core', 'mid', 'cheap'] as const) {
		const target = registry.tierDefault('cli-vibe', tier).model;
		assert.ok(confirmedModelIds.has(target), `tierDefaults.${tier} (${target}) was not among the models this sweep confirmed`);
	}
	assert.equal(registry.tierDefault('cli-vibe', 'mid').model, 'mistral-medium-latest');
	const summariser = registry.summariserModel('cli-vibe').id;
	assert.ok(confirmedModelIds.has(summariser), `summariserModel (${summariser}) was not among the models this sweep confirmed`);
});

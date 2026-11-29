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
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { validateModelCatalog, type FamilyDefinition } from '../model-catalog.js';
import { buildModelRegistry } from '../model-registry.js';
import { PROBE_PROMPT, readVibeExportEvidence, vibeActiveModelMatches, vibeRunSucceeded, vibeThinkingDowngradeWarning } from '../model-check.js';

const LIVE = process.env['INSRC_LIVE_TESTS'] === '1';
const skip = LIVE ? false : 'set INSRC_LIVE_TESTS=1 to run against the installed vibe CLI';

/** Every dispatch's own stdout/stderr/evidence, appended here for inspection
 *  (never cleared by this test -- a prior run's log is overwritten only at
 *  the START of a new one, below). */
const LOG_PATH = join(tmpdir(), 'insrc-vibe-t7-live.log');

/** One real headless dispatch against the installed vibe binary.
 *  spawnSync (not execFileSync) is used specifically so stderr is captured
 *  on EVERY exit code, including a clean exit 0 -- a silent thinking-level
 *  downgrade (t3's own live-confirmed finding) still exits 0 with only a
 *  stderr warning to show for it; execFileSync's own stderr capture only
 *  fires on a THROWN (nonzero) exit, which would make this exact check a
 *  silent no-op for the one case it most needs to catch. */
async function dispatch(modelId: string, effort: string | undefined): Promise<{ readonly exitCode: number | null; readonly stderr: string; readonly evidence: Awaited<ReturnType<typeof readVibeExportEvidence>> }> {
	const dir = mkdtempSync(join(tmpdir(), 'insrc-vibe-t7-live-'));
	try {
		const args = ['-p', 'Reply with the single word OK.', '--model', modelId, '--approval-policy', 'auto-approve', '--output-dir', dir, ...(effort !== undefined ? ['--thinking', effort] : [])];
		const r = spawnSync('vibe', args, { encoding: 'utf8', timeout: 60_000 });
		const stderr = r.stderr ?? '';
		const evidence = await readVibeExportEvidence(dir, (p) => Promise.resolve(readFileSync(p, 'utf8')));
		appendFileSync(LOG_PATH, `${JSON.stringify({ modelId, effort, exitCode: r.status, stderr, evidence })}\n`);
		return { exitCode: r.status, stderr, evidence };
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

/** The REAL production launch convention -- `checkVibe`'s own `probe()` (and,
 *  underneath it, `call()`) never passes `--model`: the model is selected via
 *  the `VIBE_ACTIVE_MODEL` env var, and the prompt is piped over stdin rather
 *  than given positionally. `dispatch()` above, using `--model` + a positional
 *  prompt, is a DIFFERENT launch path -- useful for sweeping every catalog id
 *  and alias quickly, but it never actually exercises the code path production
 *  runs. This dispatches the production path itself, so the live sweep proves
 *  the real checker's own invocation (env-var selection + stdin prompt), not
 *  just a convenient stand-in for it. */
async function dispatchProduction(modelId: string, effort: string | undefined): Promise<{ readonly exitCode: number | null; readonly stderr: string; readonly evidence: Awaited<ReturnType<typeof readVibeExportEvidence>> }> {
	const dir = mkdtempSync(join(tmpdir(), 'insrc-vibe-t7-live-prod-'));
	try {
		const args = ['-p', '--output', 'text', '--output-dir', dir, ...(effort !== undefined ? ['--thinking', effort] : [])];
		const r = spawnSync('vibe', args, { encoding: 'utf8', timeout: 60_000, input: PROBE_PROMPT, env: { ...process.env, VIBE_ACTIVE_MODEL: modelId } });
		const stderr = r.stderr ?? '';
		const evidence = await readVibeExportEvidence(dir, (p) => Promise.resolve(readFileSync(p, 'utf8')));
		appendFileSync(LOG_PATH, `${JSON.stringify({ modelId, effort, exitCode: r.status, stderr, evidence, launchPath: 'production' })}\n`);
		return { exitCode: r.status, stderr, evidence };
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test('model-check-vibe-live.test.ts: every shipped cli-vibe model id and its retained aliases dispatch successfully with vibeActiveModelMatches confirming the observed active_model; every declared effort runs without a downgrade or backend rejection; tier defaults and the summariser model resolve to a model this sweep confirms', { skip, timeout: 900_000 }, async () => {
	writeFileSync(LOG_PATH, `# insrc s5/t7 live sweep -- ${new Date().toISOString()}\n`);
	const file = validateModelCatalog();
	const registry = buildModelRegistry(file, []);
	const vibe: FamilyDefinition = file.families.find(f => f.id === 'cli-vibe')!;
	assert.equal(vibe.cliKind, 'vibe');

	const confirmedModelIds = new Set<string>();

	// The ONE affirmative-completion check every dispatch in this sweep must
	// pass: a zero exit code AND `vibeRunSucceeded` -- the exact shared
	// predicate `checkVibe` itself uses (review r3, 979e48be8: a nonzero
	// exit, or a finished-looking export with a non-null stop_reason or an
	// unrecognized-shape error, must never make this sweep green, the same
	// way it must never make the real checker admit an effort).
	const confirmedCompletion = (d: { readonly exitCode: number | null; readonly evidence: Awaited<ReturnType<typeof readVibeExportEvidence>> }, label: string): void => {
		assert.equal(d.exitCode, 0, `${label}: exited ${d.exitCode} (${JSON.stringify(d.evidence)})`);
		assert.ok(vibeRunSucceeded(d.evidence), `${label}: not a confirmed success (${JSON.stringify(d.evidence)})`);
	};

	for (const model of vibe.models) {
		// Every model id itself, dispatched once with no effort override.
		const own = await dispatch(model.id, undefined);
		confirmedCompletion(own, `${model.id} (own id)`);
		assert.ok(vibeActiveModelMatches(model.id, own.evidence.activeModel, registry), `${model.id} (own id): active_model ${own.evidence.activeModel}`);
		confirmedModelIds.add(model.id);

		// Every retained alias, dispatched the same way (the s5/t1 rename's own guarantee).
		for (const alias of model.aliases ?? []) {
			const aliased = await dispatch(alias, undefined);
			confirmedCompletion(aliased, `${model.id} alias '${alias}'`);
			assert.ok(vibeActiveModelMatches(alias, aliased.evidence.activeModel, registry), `${model.id} alias '${alias}': active_model ${aliased.evidence.activeModel}`);
		}

		// The model's FULL declared efforts list, each its own dispatch -- via
		// BOTH launch paths: the `--model` sweep dispatch (quick, used for the
		// base/alias checks above too) AND the real production launch path
		// (VIBE_ACTIVE_MODEL + stdin), so a substituted model on an effort turn
		// is caught under the exact invocation production actually uses, not
		// just the convenient stand-in.
		for (const effort of model.efforts) {
			const probed = await dispatch(model.id, effort);
			assert.ok(!vibeThinkingDowngradeWarning(probed.stderr, effort), `${model.id}/${effort}: silently downgraded (stderr: ${probed.stderr})`);
			const namesEffort = (text: string | undefined): boolean => text !== undefined && text.includes(effort);
			assert.ok(!namesEffort(probed.evidence.outcome) && !namesEffort(probed.evidence.errorMessage), `${model.id}/${effort}: backend rejection naming the effort (${JSON.stringify(probed.evidence)})`);
			confirmedCompletion(probed, `${model.id}/${effort}`);
			assert.ok(vibeActiveModelMatches(model.id, probed.evidence.activeModel, registry), `${model.id}/${effort}: active_model ${probed.evidence.activeModel} -- a model substitution on this specific effort turn`);

			const prodProbed = await dispatchProduction(model.id, effort);
			assert.ok(!vibeThinkingDowngradeWarning(prodProbed.stderr, effort), `${model.id}/${effort} (production path): silently downgraded (stderr: ${prodProbed.stderr})`);
			confirmedCompletion(prodProbed, `${model.id}/${effort} (production path)`);
			assert.ok(vibeActiveModelMatches(model.id, prodProbed.evidence.activeModel, registry), `${model.id}/${effort} (production path): active_model ${prodProbed.evidence.activeModel}`);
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

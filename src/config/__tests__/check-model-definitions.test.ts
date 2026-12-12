/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The build gate scripts/check-model-definitions.mjs (Epic ce99b72065d03b1b,
 * Story s3 · t1): it validates the definitions with the daemon's own validator
 * and fails the build, naming the entry, on a structurally invalid file.
 *
 * The script runs as a child process against the source validator (through
 * tsx), so no prior build is needed.
 *
 * Run: npx tsx --test src/config/__tests__/check-model-definitions.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SCRIPT = join(ROOT, 'scripts', 'check-model-definitions.mjs');
const SHIPPED = join(ROOT, 'src', 'assets', 'models', 'cloud-model-catalog.json');

function runGate(catalogDir: string | undefined, env: NodeJS.ProcessEnv = process.env): { status: number | null; out: string } {
	const args = ['--import', 'tsx', SCRIPT, '--module', join(ROOT, 'src', 'daemon', 'model-catalog.ts'), ...(catalogDir !== undefined ? ['--dir', catalogDir] : [])];
	const r = spawnSync(process.execPath, args, { cwd: ROOT, env, encoding: 'utf8', timeout: 60_000 });
	return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

test('check-model-definitions.test.ts: the build gate exits non-zero naming the entry for a structurally invalid copy and zero for the shipped file', async () => {
	const ok = runGate(undefined);
	assert.equal(ok.status, 0, ok.out);
	assert.match(ok.out, /model definitions v\d+ valid/);

	const dir = mkdtempSync(join(tmpdir(), 'check-model-defs-'));
	try {
		// Syntactically valid JSON, structurally invalid: a Codex tier default that is not a Codex model.
		const bad = JSON.parse(readFileSync(SHIPPED, 'utf8')) as { families: Array<{ id: string; tierDefaults?: Record<string, { model: string }> }> };
		bad.families.find(f => f.id === 'cli-codex')!.tierDefaults!['mid']!.model = 'not-a-codex-model';
		writeFileSync(join(dir, 'cloud-model-catalog.json'), JSON.stringify(bad));
		const failed = runGate(dir);
		assert.notEqual(failed.status, 0, failed.out);
		assert.match(failed.out, /\(cli-codex\): tierDefaults\.mid\.model 'not-a-codex-model' is not a model or alias of cli-codex/);
		// An inherited INSRC_MODEL_CATALOG_DIR cannot redirect the build's check away from the shipped file.
		const redirected = runGate(undefined, { ...process.env, INSRC_MODEL_CATALOG_DIR: dir });
		assert.equal(redirected.status, 0, redirected.out);
		assert.match(redirected.out, /src[\\/]assets[\\/]models/);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}

	// The gate runs after tsc and before copy-assets in the build.
	const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
	assert.equal(pkg.scripts['build'], 'node scripts/test-harness/build.mjs');
	const { buildStages } = await import('../../../scripts/test-harness/build.mjs');
	const steps = buildStages({ environment: () => process.env });
	const compile = steps.findIndex(args => args[0] === 'node_modules/typescript/bin/tsc');
	const validate = steps.findIndex(args => args[0] === 'scripts/check-model-definitions.mjs');
	const copy = steps.findIndex(args => args[0] === 'copy-assets.mjs');
	// Workspace builds may precede the backend compile. Preserve the gate's
	// required ordering without freezing unrelated build preparation steps.
	assert.ok(compile >= 0 && validate > compile && copy > validate);
});

test('check-model-definitions.test.ts: pre-admission validation ignores inherited logging modes without creating application state', () => {
	const home = mkdtempSync(join(tmpdir(), 'check-model-defs-home-'));
	const catalog = mkdtempSync(join(tmpdir(), 'check-model-defs-invalid-'));
	try {
		const bad = JSON.parse(readFileSync(SHIPPED, 'utf8')) as { families: Array<{ id: string; tierDefaults?: Record<string, { model: string }> }> };
		bad.families.find(f => f.id === 'cli-codex')!.tierDefaults!['mid']!.model = 'not-a-codex-model';
		writeFileSync(join(catalog, 'cloud-model-catalog.json'), JSON.stringify(bad));
		for (const mode of [undefined, 'cli', 'daemon', 'mcp', 'probe-worker']) {
			const env = { ...process.env, HOME: home, USERPROFILE: home,
				WSL_DISTRO_NAME: 'Ubuntu-24.04', WSL_INTEROP: '/unavailable-for-build-check' };
			if (mode === undefined) delete env.INSRC_MODE;
			else env.INSRC_MODE = mode;
			// On Linux these hints demand admission for PATHS, even off WSL. The
			// real validator must still run, rather than failing in its logger.
			const valid = runGate(undefined, env);
			assert.equal(valid.status, 0, `${mode ?? 'default'}: ${valid.out}`);
			assert.match(valid.out, /model definitions v\d+ valid/);
			const invalid = runGate(catalog, env);
			assert.equal(invalid.status, 1, `${mode ?? 'default'}: ${invalid.out}`);
			assert.match(invalid.out, /tierDefaults\.mid\.model 'not-a-codex-model'/);
			assert.deepEqual(readdirSync(home), [], 'build validation created application state');
		}
	} finally {
		rmSync(catalog, { recursive: true, force: true });
		rmSync(home, { recursive: true, force: true });
	}
});

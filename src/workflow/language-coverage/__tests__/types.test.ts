/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Compiles the module's compile-time fixtures. tsconfig.json excludes `__type-tests__` and the
 * build compiles no fixture of this module, so each test runs tsc over a throwaway project that
 * extends the root config and includes just the fixture. An unused @ts-expect-error fails it.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const TSC = resolve(ROOT, 'node_modules/typescript/bin/tsc');
const FIXTURES = 'src/workflow/language-coverage/__type-tests__';
const COMPILED = ['unit.typecheck.ts', 'coverage.typecheck.ts', 'graph-and-markers.typecheck.ts'] as const;

/** What tsc reports for one fixture; '' when it compiles. */
function typecheck(fixture: (typeof COMPILED)[number]): string {
	const dir = mkdtempSync(join(tmpdir(), 'insrc-language-coverage-typecheck-'));
	try {
		writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({
			extends: resolve(ROOT, 'tsconfig.json'),
			compilerOptions: {
				noEmit: true, declaration: false, declarationMap: false, sourceMap: false,
				typeRoots: [resolve(ROOT, 'node_modules/@types')],
			},
			include: [resolve(ROOT, FIXTURES, fixture)],
			exclude: [],
		}));
		execFileSync(process.execPath, [TSC, '-p', join(dir, 'tsconfig.json')], { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' });
		return '';
	} catch (error) {
		const failed = error as { stdout?: string; message: string };
		return failed.stdout || failed.message;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test('the sc1 type fixtures compile, with each expected error a real one', () => {
	assert.equal(typecheck('unit.typecheck.ts'), '');
});

test('the sc2 coverage fixtures compile, and a non-audited entry without cause, detail or toResolve is rejected', () => {
	assert.equal(typecheck('coverage.typecheck.ts'), '');
});

test('the sc3 and sc4 type fixtures compile, with each expected error a real one', () => {
	assert.equal(typecheck('graph-and-markers.typecheck.ts'), '');
});

test('every compile-time fixture of the module is compiled by one of the tests above', () => {
	assert.deepEqual(readdirSync(resolve(ROOT, FIXTURES)).sort(), [...COMPILED].sort());
});

/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic add-dedicated-security-reviews, s2/t1: pkgAuditTool's additive
 * requirementsPath + noDeps fields, threaded through auditArgv.
 * Run: npx tsx --test src/daemon/tools/builtins/pkg/__tests__/pkg-audit.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import type { ShellOptions } from '../../../shell-helper.js';

import { auditArgv, pkgAuditTool, _setPkgAuditShellForTests } from '../index.js';

function fakeShellOk(stdout = '{}'): ReturnType<typeof import('../../../shell-helper.js')['runShell']> {
	return Promise.resolve({ stdout, stderr: '', code: 0, spawnError: false, timedOut: false, stdoutTruncated: false });
}

test("pkgAuditTool.execute: noDeps:true -> argv includes --no-deps", async () => {
	let capturedArgv: readonly string[] = [];
	_setPkgAuditShellForTests((argv) => { capturedArgv = argv; return fakeShellOk(); });
	try {
		await pkgAuditTool.execute({ manager: 'pip', noDeps: true });
		assert.ok(capturedArgv.includes('--no-deps'), capturedArgv.join(' '));
	} finally {
		_setPkgAuditShellForTests();
	}
});

test("pkgAuditTool.execute: noDeps omitted/false -> argv is identical to today", async () => {
	let capturedArgv: readonly string[] = [];
	_setPkgAuditShellForTests((argv) => { capturedArgv = argv; return fakeShellOk(); });
	try {
		await pkgAuditTool.execute({ manager: 'pip' });
		assert.deepEqual(capturedArgv, ['pip-audit', '-f', 'json']);
		await pkgAuditTool.execute({ manager: 'pip', noDeps: false });
		assert.deepEqual(capturedArgv, ['pip-audit', '-f', 'json']);
	} finally {
		_setPkgAuditShellForTests();
	}
});

test("auditArgv('pip', {requirementsPath}) appends -r <requirementsPath>", () => {
	const { argv } = auditArgv('pip', { requirementsPath: '/tmp/x.txt' });
	assert.deepEqual(argv, ['pip-audit', '-f', 'json', '-r', '/tmp/x.txt']);
});

test("auditArgv('npm') with no new params is unchanged from today", () => {
	assert.deepEqual(auditArgv('npm'), { argv: ['npm', 'audit', '--json'], expectsJson: true, nonZeroOk: true });
	assert.deepEqual(auditArgv('npm', {}), auditArgv('npm'));
});

test('auditArgv: pipenv/poetry stay on their own native audit command when requirementsPath is omitted', () => {
	assert.deepEqual(auditArgv('pipenv').argv, ['pipenv', 'check', '--output', 'json']);
	assert.deepEqual(auditArgv('poetry').argv, ['poetry', 'audit']);
});

test('auditArgv: pipenv/poetry switch to pip-audit -r <requirementsPath> when a requirementsPath is given', () => {
	assert.deepEqual(auditArgv('pipenv', { requirementsPath: '/tmp/req.txt' }).argv, ['pip-audit', '-f', 'json', '-r', '/tmp/req.txt']);
	assert.deepEqual(auditArgv('poetry', { requirementsPath: '/tmp/req.txt', noDeps: true }).argv, ['pip-audit', '-f', 'json', '-r', '/tmp/req.txt', '--no-deps', '--disable-pip']);
});

test("pkgAuditTool's inputSchema declares requirementsPath and noDeps as optional (not in `required`)", () => {
	const schema = pkgAuditTool.inputSchema as { properties: Record<string, unknown>; required?: readonly string[] };
	assert.ok('requirementsPath' in schema.properties);
	assert.ok('noDeps' in schema.properties);
	assert.ok(!(schema.required ?? []).includes('requirementsPath'));
	assert.ok(!(schema.required ?? []).includes('noDeps'));
});

// --- a reviewed repository (ISSUE-4070496962fd438d) ----------------------------

test('auditArgv adds --disable-pip with --no-deps and the npm flags only when asked', () => {
	assert.deepEqual(auditArgv('pip', { requirementsPath: '/tmp/x.txt', noDeps: true }).argv,
		['pip-audit', '-f', 'json', '-r', '/tmp/x.txt', '--no-deps', '--disable-pip']);
	assert.deepEqual(auditArgv('pip', { requirementsPath: '/tmp/x.txt' }).argv, ['pip-audit', '-f', 'json', '-r', '/tmp/x.txt']);
	assert.deepEqual(auditArgv('npm', { lockfileOnly: true }).argv, ['npm', 'audit', '--json', '--package-lock-only', '--ignore-scripts']);
	assert.deepEqual(auditArgv('npm', { lockfileOnly: false }).argv, ['npm', 'audit', '--json']);
	// The npm flags belong to npm alone.
	for (const manager of ['pnpm', 'yarn', 'pip', 'pipenv', 'poetry', 'go', 'cargo'] as const) {
		assert.deepEqual(auditArgv(manager, { lockfileOnly: true }), auditArgv(manager), manager);
	}
});

/** Sets variables for one test and puts the previous values back. */
async function withEnv(values: Record<string, string>, run: () => Promise<void>): Promise<void> {
	const before = new Map(Object.keys(values).map(name => [name, process.env[name]]));
	Object.assign(process.env, values);
	try {
		await run();
	} finally {
		for (const [name, value] of before) {
			if (value === undefined) { delete process.env[name]; } else { process.env[name] = value; }
		}
	}
}

test('pkg_audit with reviewedRepo removes search-path entries inside the repository, including through a symbolic link, removes the listed variables and refuses a cwd inside the repository', async () => {
	const root = mkdtempSync(join(tmpdir(), 'insrc-pkg-audit-reviewed-'));
	const repo = join(root, 'repo');
	const repoBin = join(repo, 'node_modules', '.bin');
	const outsideBin = join(root, 'tools');
	const outsideCwd = join(root, 'audit');
	const linkIntoRepo = join(root, 'link-into-repo');
	const linkInsideRepo = join(repo, 'link-out');
	const linkedRepo = join(root, 'repo-alias');
	for (const dir of [repoBin, outsideBin, outsideCwd]) { mkdirSync(dir, { recursive: true }); }
	symlinkSync(repoBin, linkIntoRepo);
	symlinkSync(outsideBin, linkInsideRepo);
	symlinkSync(repo, linkedRepo);
	const searchPath = [repoBin, 'node_modules/.bin', '.', '', linkIntoRepo, linkInsideRepo, join(repo, 'not-created-yet'), join(linkedRepo, 'node_modules', '.bin'), repo, outsideBin].join(delimiter);
	const removed = { PYTHONPATH: repo, PYTHONHOME: repo, NODE_PATH: repo, NODE_OPTIONS: '--require ./x.js', VIRTUAL_ENV: join(repo, '.venv') };
	try {
		await withEnv({ ...removed, PATH: searchPath, INSRC_TEST_KEPT: 'kept' }, async () => {
			const calls: { argv: readonly string[]; options: ShellOptions | undefined }[] = [];
			_setPkgAuditShellForTests((argv, options) => { calls.push({ argv, options }); return fakeShellOk(); });
			try {
				const result = await pkgAuditTool.execute({ manager: 'npm', cwd: outsideCwd, reviewedRepo: repo });
				assert.equal(result.success, true, result.error);
				assert.deepEqual(calls[0]!.argv, ['npm', 'audit', '--json', '--package-lock-only', '--ignore-scripts']);
				assert.equal(calls[0]!.options!.cwd, outsideCwd);
				const env = calls[0]!.options!.env!;
				assert.equal(env['PATH'], outsideBin);
				for (const name of Object.keys(removed)) { assert.equal(name in env, false, `${name} is removed`); }
				assert.equal(env['PYTHONSAFEPATH'], '1');
				assert.equal(env['INSRC_TEST_KEPT'], 'kept', 'other variables are the daemon\'s own');
				assert.equal(process.env['PATH'], searchPath, 'the daemon\'s environment is not changed');

				// The same repository named through a link is the same repository.
				await pkgAuditTool.execute({ manager: 'npm', cwd: outsideCwd, reviewedRepo: linkedRepo });
				assert.equal(calls[1]!.options!.env!['PATH'], outsideBin);

				calls.length = 0;
				for (const cwd of [repo, repoBin, linkIntoRepo, join(linkedRepo, 'node_modules')]) {
					const refused = await pkgAuditTool.execute({ manager: 'npm', cwd, reviewedRepo: repo });
					assert.equal(refused.success, false, cwd);
					assert.match(refused.error ?? '', /inside the reviewed repository; nothing was started/);
				}
				for (const reviewedRepo of ['', 'repo', 42]) {
					const refused = await pkgAuditTool.execute({ manager: 'npm', cwd: outsideCwd, reviewedRepo });
					assert.equal(refused.success, false, String(reviewedRepo));
					assert.match(refused.error ?? '', /must be an absolute path/);
				}
				assert.equal(calls.length, 0, 'a refused call starts nothing');
			} finally {
				_setPkgAuditShellForTests();
			}
		});

		// With the real launcher, the program is found on the filtered path, never in the repository.
		if (process.platform !== 'win32') {
			const marker = join(root, 'ran-from-repository');
			writeFileSync(join(repoBin, 'npm'), `#!/bin/sh\n: > '${marker}'\necho '{"from":"repository"}'\n`);
			writeFileSync(join(outsideBin, 'npm'), `#!/bin/sh\necho '{"from":"outside"}'\n`);
			chmodSync(join(repoBin, 'npm'), 0o755);
			chmodSync(join(outsideBin, 'npm'), 0o755);
			await withEnv({ PATH: [repoBin, outsideBin].join(delimiter) }, async () => {
				const result = await pkgAuditTool.execute({ manager: 'npm', cwd: outsideCwd, reviewedRepo: repo });
				assert.deepEqual((result.data as { parsed: unknown }).parsed, { from: 'outside' });
			});
			await withEnv({ PATH: repoBin }, async () => {
				const result = await pkgAuditTool.execute({ manager: 'npm', cwd: outsideCwd, reviewedRepo: repo });
				assert.equal(result.success, false);
				assert.match(result.error ?? '', /npm not found/);
			});
			assert.equal(existsSync(marker), false, 'the repository\'s program never ran');
		}
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('pkg_audit without reviewedRepo passes the same command, directory and environment as before', async () => {
	const calls: { argv: readonly string[]; options: ShellOptions | undefined }[] = [];
	_setPkgAuditShellForTests((argv, options) => { calls.push({ argv, options }); return fakeShellOk(); });
	try {
		await pkgAuditTool.execute({ manager: 'npm', cwd: '/tmp' });
		assert.deepEqual(calls, [{ argv: ['npm', 'audit', '--json'], options: { cwd: '/tmp', timeoutMs: 600_000 } }]);
	} finally {
		_setPkgAuditShellForTests();
	}
});


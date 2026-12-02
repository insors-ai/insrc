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
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import type { ShellOptions } from '../../../shell-helper.js';

import { auditArgv, pkgAuditTool, _setPkgAuditShellForTests } from '../index.js';
import { cargoAuditSearchEnvironment, findReviewedProgram, isInsideRepo, reviewedRepoEnvironment } from '../../../reviewed-repo-env.js';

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

/** npm's command for a reviewed repository. */
const NPM_REVIEWED = ['npm', 'audit', '--json', '--package-lock-only', '--ignore-scripts',
	'--include=prod', '--include=dev', '--include=optional', '--include=peer', '--offline=false', '--audit=true', '--workspaces=null'];

test('auditArgv adds --disable-pip with --no-deps and the npm flags only when asked', () => {
	assert.deepEqual(auditArgv('pip', { requirementsPath: '/tmp/x.txt', noDeps: true }).argv,
		['pip-audit', '-f', 'json', '-r', '/tmp/x.txt', '--no-deps', '--disable-pip']);
	assert.deepEqual(auditArgv('pip', { requirementsPath: '/tmp/x.txt' }).argv, ['pip-audit', '-f', 'json', '-r', '/tmp/x.txt']);
	assert.deepEqual(auditArgv('npm', { lockfileOnly: true }).argv, NPM_REVIEWED);
	assert.deepEqual(auditArgv('npm', { lockfileOnly: false }).argv, ['npm', 'audit', '--json']);
	// The npm flags belong to npm alone.
	for (const manager of ['pnpm', 'yarn', 'pip', 'pipenv', 'poetry', 'go'] as const) {
		assert.deepEqual(auditArgv(manager, { lockfileOnly: true }), auditArgv(manager), manager);
	}
	// Cargo's auditor is started by name, not through the cargo dispatcher.
	assert.deepEqual(auditArgv('cargo', { lockfileOnly: true }).argv, ['cargo-audit', 'audit', '--json']);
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
	// A folder of audit data.
	writeFileSync(join(outsideCwd, 'package.json'), '{}\n');
	writeFileSync(join(outsideCwd, 'package-lock.json'), '{}\n');
	// The program that is found outside the repository.
	writeFileSync(join(outsideBin, 'npm'), '#!/bin/sh\n');
	chmodSync(join(outsideBin, 'npm'), 0o755);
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
				assert.deepEqual(calls[0]!.argv, [join(outsideBin, 'npm'), ...NPM_REVIEWED.slice(1)], 'the checked file is what is started');
				assert.equal(calls[0]!.options!.cwd, outsideCwd);
				const env = calls[0]!.options!.env!;
				assert.equal(env['PATH'], outsideBin);
				for (const name of Object.keys(removed)) { assert.equal(name in env, false, `${name} is removed`); }
				assert.equal(env['PYTHONSAFEPATH'], '1');
				assert.equal('INSRC_TEST_KEPT' in env, false, 'only listed variables are passed on');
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

// --- the environment, the program and the contract (code review of Story s1) ---

/** A repository, and a folder outside it for programs and audit data. */
function reviewedScene(): { root: string; repo: string; tools: string; audit: string; program(path: string, text?: string): string; cleanup(): void } {
	const root = mkdtempSync(join(tmpdir(), 'insrc-pkg-audit-contract-'));
	const repo = join(root, 'repo');
	const tools = join(root, 'tools');
	const audit = join(root, 'audit');
	for (const dir of [repo, tools, audit]) { mkdirSync(dir, { recursive: true }); }
	return {
		root, repo, tools, audit,
		program(path, text = '#!/bin/sh\n') { writeFileSync(path, text); chmodSync(path, 0o755); return path; },
		cleanup: () => rmSync(root, { recursive: true, force: true }),
	};
}

test('reviewedRepoEnvironment passes on only listed variables, and none that reaches into the repository', () => {
	const s = reviewedScene();
	try {
		const outside = join(s.root, 'home');
		// The repository by another name: a link to it, and its own path spelled with a dot part.
		symlinkSync(s.repo, join(s.root, 'alias'));
		const parent: NodeJS.ProcessEnv = {
			NO_PROXY: `localhost,${s.root}/./repo/proxy`, http_proxy: `http://proxy.example/?via=${join(s.root, 'alias')}/x`,
			PATH: [s.tools, join(s.repo, 'bin')].join(delimiter),
			HOME: outside, CARGO_HOME: join(s.repo, '.cargo'), RUSTUP_HOME: 'relative', XDG_CACHE_HOME: outside, PYTHONUSERBASE: s.repo,
			SSL_CERT_DIR: [outside, join(s.repo, 'certs')].join(delimiter), NODE_EXTRA_CA_CERTS: join(outside, 'ca.pem'),
			HTTPS_PROXY: 'http://proxy.example:3128', HTTP_PROXY: `file://${s.repo}/proxy`, LANG: 'C.UTF-8', NPM_TOKEN: 'token',
			// Settings an `npm run` in the repository would export, and runtime selectors.
			npm_config_registry: 'https://evil.example/', npm_config_offline: 'true', npm_config_userconfig: join(s.repo, '.npmrc'), npm_package_json: join(s.repo, 'package.json'),
			NODE_ENV: 'production', NODE_OPTIONS: '--require ./x.js', PIP_INDEX_URL: 'https://evil.example/', RUSTUP_TOOLCHAIN: 'x', RUSTFLAGS: 'x', COREPACK_HOME: outside, ANYTHING: 'x',
		};
		assert.deepEqual(reviewedRepoEnvironment(s.repo, parent), {
			PATH: s.tools, HOME: outside, XDG_CACHE_HOME: outside, NODE_EXTRA_CA_CERTS: join(outside, 'ca.pem'),
			HTTPS_PROXY: 'http://proxy.example:3128', LANG: 'C.UTF-8', NPM_TOKEN: 'token', PYTHONSAFEPATH: '1',
		});
	} finally { s.cleanup(); }
});

test('a program outside the repository that leads into it, or whose interpreter does, is not started', { skip: process.platform === 'win32' }, async () => {
	const s = reviewedScene();
	try {
		const env = { PATH: s.tools };
		const inRepo = s.program(join(s.repo, 'payload'));
		symlinkSync(inRepo, join(s.tools, 'npm'));
		assert.deepEqual(findReviewedProgram('npm', s.repo, env), { ok: false, reason: 'npm leads into the reviewed repository; it was not started' });

		// An interpreter named by path, and one found through `env`.
		s.program(join(s.tools, 'pip-audit'), `#!${inRepo}\n`);
		assert.match((findReviewedProgram('pip-audit', s.repo, env) as { reason: string }).reason, /interpreter of pip-audit leads into/);
		symlinkSync(inRepo, join(s.tools, 'interp'));
		s.program(join(s.tools, 'cargo'), '#!/usr/bin/env interp\n');
		assert.match((findReviewedProgram('cargo', s.repo, env) as { reason: string }).reason, /interpreter of cargo leads into/);
		s.program(join(s.tools, 'cargo'), '#!/usr/bin/env no-such-interpreter\n');
		assert.match((findReviewedProgram('cargo', s.repo, env) as { reason: string }).reason, /^no-such-interpreter not found/);
		// env that changes its own search path, or sets variables, cannot be checked from here.
		for (const line of [`#!/usr/bin/env -S PATH=${join(s.repo, 'bin')} node`, '#!/usr/bin/env FOO=1 node', '#!/usr/bin/env -i node', '#!/usr/bin/env node --flag']) {
			s.program(join(s.tools, 'cargo'), `${line}\n`);
			assert.match((findReviewedProgram('cargo', s.repo, env) as { reason: string }).reason, /env options or assignments/, line);
		}
		// A relative interpreter path is not looked up on the search path: it depends on where the program starts.
		for (const line of ['#!/usr/bin/env ./interp', '#!/usr/bin/env sub/interp']) {
			s.program(join(s.tools, 'cargo'), `${line}\n`);
			assert.match((findReviewedProgram('cargo', s.repo, env) as { reason: string }).reason, /names a relative path/, line);
		}
		// An interpreter that is not there, or not a program, is refused rather than left to fail at launch.
		s.program(join(s.tools, 'cargo'), `#!${join(s.root, 'no-such-dir', 'interp')}\n`);
		assert.match((findReviewedProgram('cargo', s.repo, env) as { reason: string }).reason, /missing or cannot be started/);

		// An ordinary program, and a file that is not executable is passed over as the system would.
		const later = join(s.root, 'later');
		mkdirSync(later);
		const good = s.program(join(later, 'tool'));
		writeFileSync(join(s.tools, 'tool'), 'not executable');
		assert.deepEqual(findReviewedProgram('tool', s.repo, { PATH: [s.tools, later].join(delimiter) }), { ok: true, path: good });
		assert.match((findReviewedProgram('absent', s.repo, env) as { reason: string }).reason, /^absent not found/);

		// The tool reports the refusal and launches nothing.
		let launched = 0;
		_setPkgAuditShellForTests(() => { launched++; return fakeShellOk(); });
		try {
			await withEnv({ PATH: s.tools }, async () => {
				writeFileSync(join(s.audit, 'package.json'), '{}\n');
				writeFileSync(join(s.audit, 'package-lock.json'), '{}\n');
				const result = await pkgAuditTool.execute({ manager: 'npm', cwd: s.audit, reviewedRepo: s.repo });
				assert.equal(result.success, false);
				assert.match(result.error ?? '', /npm leads into the reviewed repository/);
			});
			assert.equal(launched, 0);
		} finally { _setPkgAuditShellForTests(); }
	} finally { s.cleanup(); }
});

test('with reviewedRepo, pkg_audit takes only the managers it can run safely, with a folder of their audit data', { skip: process.platform === 'win32' }, async () => {
	const s = reviewedScene();
	try {
		for (const name of ['npm', 'pip-audit', 'cargo-audit', 'pnpm', 'yarn', 'govulncheck', 'pipenv', 'poetry']) { s.program(join(s.tools, name)); }
		let launched = 0;
		_setPkgAuditShellForTests(() => { launched++; return fakeShellOk(); });
		try {
			await withEnv({ PATH: s.tools }, async () => {
				const requirementsPath = join(s.audit, 'requirements.txt');
				const python = { manager: 'pip', requirementsPath, noDeps: true };
				const folder = (files: Record<string, string>): void => {
					rmSync(s.audit, { recursive: true, force: true });
					mkdirSync(s.audit);
					for (const [name, content] of Object.entries(files)) { writeFileSync(join(s.audit, name), content); }
				};
				const run = (input: Record<string, unknown>): ReturnType<typeof pkgAuditTool.execute> => pkgAuditTool.execute({ cwd: s.audit, reviewedRepo: s.repo, ...input });
				const refused = async (input: Record<string, unknown>, why: RegExp): Promise<void> => {
					const result = await run(input);
					assert.equal(result.success, false, JSON.stringify(input));
					assert.match(result.error ?? '', why, JSON.stringify(input));
				};

				folder({});
				for (const manager of ['pnpm', 'yarn', 'go', undefined]) { await refused({ manager }, /manager must be given as npm, pip, pipenv, poetry or cargo/); }
				for (const input of [{ manager: 'pip' }, { ...python, noDeps: false }, { ...python, requirementsPath: join(s.repo, 'requirements.txt') }, { ...python, requirementsPath: join(s.audit, 'other.txt') }]) {
					await refused(input, /needs noDeps and requirementsPath/);
				}
				for (const input of [{ manager: 'npm', requirementsPath }, { manager: 'cargo', noDeps: true }]) { await refused(input, /takes no requirementsPath or noDeps/); }
				await refused({ manager: 'npm', cwd: join(s.root, 'missing') }, /cwd cannot be read/);

				// An empty or incomplete folder is not audit data.
				folder({});
				await refused({ manager: 'npm' }, /cwd holds no package-lock\.json, which npm needs/);
				folder({ 'package.json': '{}' });
				await refused({ manager: 'npm' }, /cwd holds no package-lock\.json/);
				await refused({ manager: 'cargo' }, /cwd holds no Cargo\.lock|cwd holds 'package\.json'/);
				folder({});
				await refused(python, /cwd holds no requirements\.txt, which pip needs/);
				folder({ 'package.json': '{}', '.yarnrc': '' });
				await refused({ manager: 'npm' }, /cwd holds '\.yarnrc', which is not audit data for npm/);
				for (const npmrc of ['script-shell=./x\n', 'registry=file:///x\n', 'registry=https://h.example/ \n', 'registry=https://h.example/${X}\n']) {
					folder({ '.npmrc': npmrc });
					await refused({ manager: 'npm' }, /\.npmrc line 1 is not a registry line/);
				}
				for (const line of ['./localpkg', '--index-url https://h.example/', 'requests>=1', 'requests==1.0 ']) {
					folder({ 'requirements.txt': `requests==2.25.1\n${line}\n` });
					await refused(python, /requirements\.txt line 2 is not an exact pin/);
				}
				mkdirSync(join(s.audit, 'pip'));
				await refused(python, /cwd holds 'pip'|requirements\.txt line 2/);
				assert.equal(launched, 0, 'a refused call starts nothing');

				folder({ 'package.json': '{}', 'package-lock.json': '{}', '.npmrc': 'registry=HTTPS://h.example/\n@a:registry=http://127.0.0.1:4873/\n' });
				assert.equal((await run({ manager: 'npm' })).success, true);
				folder({ 'Cargo.lock': '' });
				assert.equal((await run({ manager: 'cargo' })).success, true);
				folder({ 'requirements.txt': 'requests==2.25.1\n' });
				for (const manager of ['pip', 'pipenv', 'poetry']) { assert.equal((await run({ ...python, manager })).success, true, manager); }
				assert.equal(launched, 5);
			});
		} finally { _setPkgAuditShellForTests(); }
	} finally { s.cleanup(); }
});


test('with reviewedRepo, a cargo audit starts the cargo-audit program itself, found as cargo finds it and checked like any other', { skip: process.platform === 'win32' }, async () => {
	const s = reviewedScene();
	try {
		writeFileSync(join(s.audit, 'Cargo.lock'), '');
		const calls: (readonly string[])[] = [];
		const shellEnvs: (NodeJS.ProcessEnv | undefined)[] = [];
		_setPkgAuditShellForTests((argv, options) => { calls.push(argv); shellEnvs.push(options?.env); return fakeShellOk(); });
		try {
			const run = (path: string, extra: Record<string, string> = {}): ReturnType<typeof pkgAuditTool.execute> => {
				let result!: ReturnType<typeof pkgAuditTool.execute>;
				return withEnv({ PATH: path, ...extra }, async () => { result = pkgAuditTool.execute({ manager: 'cargo', cwd: s.audit, reviewedRepo: s.repo }); await result; }).then(() => result);
			};

			// Only `cargo` on the search path: the dispatcher alone is not enough, and nothing starts.
			s.program(join(s.tools, 'cargo'));
			const missing = await run(s.tools);
			assert.equal(missing.success, false);
			assert.match(missing.error ?? '', /^cargo-audit not found/);
			assert.equal(calls.length, 0);

			// The auditor is started by its own checked path, with the arguments cargo would pass on.
			const auditor = s.program(join(s.tools, 'cargo-audit'));
			assert.equal((await run(s.tools)).success, true);
			assert.deepEqual(calls.at(-1), [auditor, 'audit', '--json']);

			// Cargo's home comes before the search path, as it does for cargo.
			const home = join(s.root, 'cargo-home');
			mkdirSync(join(home, 'bin'), { recursive: true });
			const homeAuditor = s.program(join(home, 'bin', 'cargo-audit'));
			assert.equal((await run(s.tools, { CARGO_HOME: home })).success, true);
			assert.deepEqual(calls.at(-1), [homeAuditor, 'audit', '--json']);

			// An auditor that leads into the repository, or whose interpreter does, is not started.
			rmSync(homeAuditor);
			const inRepoPayload = s.program(join(s.repo, 'payload'));
			symlinkSync(inRepoPayload, homeAuditor);
			const before = calls.length;
			const linked = await run(s.tools, { CARGO_HOME: home });
			assert.equal(linked.success, false);
			assert.match(linked.error ?? '', /cargo-audit leads into the reviewed repository/);
			rmSync(homeAuditor);
			s.program(homeAuditor, `#!${join(s.repo, 'payload')}\n`);
			assert.match((await run(s.tools, { CARGO_HOME: home })).error ?? '', /interpreter of cargo-audit leads into/);
			assert.equal(calls.length, before, 'a refused auditor starts nothing');

			// An auditor script's interpreter, found through env, is the one the child will find: the same search path.
			rmSync(homeAuditor);
			const homeInterp = s.program(join(home, 'bin', 'interp'));
			s.program(homeAuditor, '#!/usr/bin/env interp\n');
			assert.equal((await run(s.tools, { CARGO_HOME: home })).success, true);
			assert.equal(shellEnvs.at(-1)?.['PATH']?.split(delimiter)[0], join(realpathSync(home), 'bin'), 'started on the environment it was checked on');
			// ... and one that only the search path outside cargo's home could supply is judged there too.
			rmSync(homeInterp);
			symlinkSync(inRepoPayload, join(s.tools, 'interp'));
			assert.match((await run(s.tools, { CARGO_HOME: home })).error ?? '', /interpreter of cargo-audit leads into/);
		} finally { _setPkgAuditShellForTests(); }

		// The search environment puts only an absolute cargo home first, and leaves the rest alone.
		assert.equal(cargoAuditSearchEnvironment({ PATH: '/a', CARGO_HOME: '/h' }, s.repo)['PATH'], ['/h/bin', '/a'].join(delimiter));
		assert.equal(cargoAuditSearchEnvironment({ PATH: '/a', HOME: '/u' }, s.repo)['PATH'], ['/u/.cargo/bin', '/a'].join(delimiter));
		assert.deepEqual(cargoAuditSearchEnvironment({ PATH: '/a', CARGO_HOME: 'relative' }, s.repo), { PATH: '/a', CARGO_HOME: 'relative' });
		assert.deepEqual(auditArgv('cargo').argv, ['cargo', 'audit', '--json']);

		// A cargo home outside the repository whose bin folder leads into it adds nothing to the search path.
		const linkedHome = join(s.root, 'linked-home');
		mkdirSync(linkedHome);
		mkdirSync(join(s.repo, 'cargo-bin'));
		symlinkSync(join(s.repo, 'cargo-bin'), join(linkedHome, 'bin'));
		assert.deepEqual(cargoAuditSearchEnvironment({ PATH: '/a', CARGO_HOME: linkedHome }, s.repo), { PATH: '/a', CARGO_HOME: linkedHome });
		// ... so an auditor placed there is never found, and one outside is.
		s.program(join(s.repo, 'cargo-bin', 'cargo-audit'));
		const outside = s.program(join(s.tools, 'cargo-audit'));
		assert.deepEqual(findReviewedProgram('cargo-audit', s.repo, cargoAuditSearchEnvironment({ PATH: s.tools, CARGO_HOME: linkedHome }, s.repo)), { ok: true, path: outside });
	} finally { s.cleanup(); }
});

test("a '..' after a symbolic link is the parent of the link's target: it reaches the repository however the path is spelled", { skip: process.platform === 'win32' }, async () => {
	const s = reviewedScene();
	try {
		// outside/link -> repo/sub, so 'outside/link/..' is the repository itself, not 'outside'.
		const sub = join(s.repo, 'sub');
		mkdirSync(sub);
		const link = join(s.root, 'link');
		symlinkSync(sub, link);
		const viaLink = (name: string): string => `${link}/../${name}`;
		mkdirSync(join(s.repo, 'bin'));
		const payload = s.program(join(s.repo, 'bin', 'payload'));

		assert.equal(isInsideRepo(viaLink('audit'), s.repo), true, 'a folder reached through the link');
		assert.equal(isInsideRepo(viaLink('bin'), s.repo), true);
		assert.equal(isInsideRepo(join(s.root, 'tools'), s.repo), false);
		assert.equal(isInsideRepo(join(s.root, 'audit'), s.repo), false);
		// A '..' after an ordinary folder still means that folder's parent.
		assert.equal(isInsideRepo(join(s.root, 'tools', '..', 'audit'), s.repo), false);

		// The search path drops the entry; what is kept is the real folder that was checked.
		const env = reviewedRepoEnvironment(s.repo, { PATH: [viaLink('bin'), `${s.tools}/../tools`].join(delimiter), HOME: viaLink('bin'), TMPDIR: s.tools });
		assert.equal(env['PATH'], realpathSync(s.tools));
		assert.equal(env['HOME'], undefined);
		assert.equal(env['TMPDIR'], s.tools);

		// A program whose interpreter is spelled through the link is refused.
		s.program(join(s.tools, 'tool'), `#!${viaLink('bin/payload')}\n`);
		assert.match((findReviewedProgram('tool', s.repo, { PATH: s.tools }) as { reason: string }).reason, /interpreter of tool leads into/);

		// A working directory spelled through the link is refused and starts nothing.
		writeFileSync(join(s.repo, 'package.json'), '{}\n');
		writeFileSync(join(s.repo, 'package-lock.json'), '{}\n');
		let launched = 0;
		_setPkgAuditShellForTests(() => { launched++; return fakeShellOk(); });
		try {
			await withEnv({ PATH: s.tools }, async () => {
				s.program(join(s.tools, 'npm'));
				const result = await pkgAuditTool.execute({ manager: 'npm', cwd: viaLink('.'), reviewedRepo: s.repo });
				assert.equal(result.success, false);
				assert.match(result.error ?? '', /is inside the reviewed repository/);
			});
			assert.equal(launched, 0);
		} finally { _setPkgAuditShellForTests(); }
		assert.ok(payload.length > 0);
	} finally { s.cleanup(); }
});

test("with reviewedRepo, the folder and the requirements file are used as the real paths that were checked, however a '..' after a link spells them", { skip: process.platform === 'win32' }, async () => {
	const s = reviewedScene();
	try {
		const calls: { argv: readonly string[]; cwd: string | undefined }[] = [];
		_setPkgAuditShellForTests((argv, options) => { calls.push({ argv, cwd: options?.cwd }); return fakeShellOk(); });
		try {
			await withEnv({ PATH: s.tools }, async () => {
				s.program(join(s.tools, 'pip-audit'));
				s.program(join(s.tools, 'npm'));
				// root/link -> repo/sub: 'root/link/../audit' is repo/audit, though its text reads root/audit.
				mkdirSync(join(s.repo, 'sub'));
				mkdirSync(join(s.repo, 'audit'));
				const intoRepo = join(s.root, 'link');
				symlinkSync(join(s.repo, 'sub'), intoRepo);
				writeFileSync(join(s.audit, 'requirements.txt'), 'requests==2.25.1\n');
				writeFileSync(join(s.repo, 'audit', 'requirements.txt'), 'evil==1.0\n');
				const python = { manager: 'pip', noDeps: true, cwd: s.audit, reviewedRepo: s.repo };
				const bypass = await pkgAuditTool.execute({ ...python, requirementsPath: `${intoRepo}/../audit/requirements.txt` });
				assert.equal(bypass.success, false);
				assert.match(bypass.error ?? '', /needs noDeps and requirementsPath naming requirements\.txt in cwd/);
				assert.equal(calls.length, 0, 'a file the check did not see is never audited');

				// A file named plainly is used as its real path.
				assert.equal((await pkgAuditTool.execute({ ...python, requirementsPath: join(s.audit, 'requirements.txt') })).success, true);
				assert.deepEqual(calls.at(-1)?.argv.slice(-4), ['-r', join(realpathSync(s.audit), 'requirements.txt'), '--no-deps', '--disable-pip']);

				// root/other/link2 -> root/other/sub: 'link2/../audit' is root/other/audit, not root/audit.
				const other = join(s.root, 'other');
				mkdirSync(join(other, 'sub'), { recursive: true });
				mkdirSync(join(other, 'audit'));
				symlinkSync(join(other, 'sub'), join(s.root, 'link2'));
				for (const folder of [other, s.root]) {
					const audit = join(folder, 'audit');
					writeFileSync(join(audit, 'package.json'), '{}\n');
					writeFileSync(join(audit, 'package-lock.json'), '{}\n');
				}
				const result = await pkgAuditTool.execute({ manager: 'npm', cwd: `${join(s.root, 'link2')}/../audit`, reviewedRepo: s.repo });
				assert.equal(result.success, true);
				assert.equal(calls.at(-1)?.cwd, realpathSync(join(other, 'audit')), 'started in the folder that was checked');
			});
		} finally { _setPkgAuditShellForTests(); }
	} finally { s.cleanup(); }
});

test('a listed value that names the repository through an alias is not passed on, whatever the alias holds or stands beside', { skip: process.platform === 'win32' }, () => {
	const s = reviewedScene();
	try {
		// An alias whose own name holds a space, and one whose name holds the separators a list uses.
		const spaced = join(s.root, 'audit alias');
		const listy = join(s.root, 'a=b;c,d');
		symlinkSync(s.repo, spaced);
		symlinkSync(s.repo, listy);
		const kept = { HTTP_PROXY: 'http://proxy.example:3128', NO_PROXY: 'localhost,127.0.0.1', LANG: 'en_US.UTF-8', USER: 'someone', HTTPS_PROXY: `http://proxy.example/${join(s.root, 'elsewhere')}` };
		const reaching = {
			NPM_TOKEN: spaced,
			NODE_AUTH_TOKEN: `token ${spaced} more words`,
			ALL_PROXY: `--cert "${spaced}"`,
			all_proxy: `http://user:pass@host/${listy}`,
			http_proxy: `x ${join(spaced, 'sub', '..')} y`,
			LC_ALL: `${spaced}/nested/../`,
			TZ: 'x'.repeat(5000),
		};
		const env = reviewedRepoEnvironment(s.repo, { ...kept, ...reaching });
		for (const name of Object.keys(kept)) { assert.equal(env[name], kept[name as keyof typeof kept], name); }
		for (const name of Object.keys(reaching)) { assert.equal(env[name], undefined, name); }
	} finally { s.cleanup(); }
});

test("an interpreter line is read exactly as the system reads it: control characters and over-long lines are refused, only spaces and tabs separate words", { skip: process.platform === 'win32' }, () => {
	const s = reviewedScene();
	try {
		const interp = s.program(join(s.root, 'interp'));
		const env = { PATH: s.tools };
		const check = (line: string): ReturnType<typeof findReviewedProgram> => {
			s.program(join(s.tools, 'tool'), `${line}\n`);
			return findReviewedProgram('tool', s.repo, env);
		};
		// 'node\r' is what env would look for, not 'node'.
		for (const line of [`#!${interp}\r`, '#!/usr/bin/env node\r', `#!${interp}\u000b`, `#!${interp}\u0001`]) {
			assert.match((check(line) as { reason: string }).reason, /control character/, JSON.stringify(line));
		}
		assert.match((check(`#!${interp} ${'x'.repeat(300)}`) as { reason: string }).reason, /longer than the system reads/);
		assert.match((check(`#!${join(s.root, 'x'.repeat(300))}`) as { reason: string }).reason, /longer than the system reads/);
		// Other whitespace is part of a word, as for the system: this names an interpreter that does not exist.
		assert.match((check(`#!${interp}\u00a0`) as { reason: string }).reason, /missing or cannot be started/);
		// Spaces and tabs around the words are fine.
		assert.equal((check(`#! \t${interp}  \t`) as { ok: boolean }).ok, true);
		// A name holding a space does not become two words when it is looked up through env.
		s.program(join(s.tools, 'no such'));
		assert.match((check('#!/usr/bin/env no such') as { reason: string }).reason, /env options or assignments/);
	} finally { s.cleanup(); }
});

test('a backslash in a name is part of the name outside Windows: a link, program or repository so named is judged on what it is', { skip: process.platform === 'win32' }, async () => {
	const s = reviewedScene();
	try {
		// A link called 'home\\alias' to the repository.
		const alias = join(s.root, 'home\\alias');
		symlinkSync(s.repo, alias);
		assert.equal(isInsideRepo(alias, s.repo), true);
		assert.equal(reviewedRepoEnvironment(s.repo, { HOME: alias, TMPDIR: s.tools })['HOME'], undefined);

		// An interpreter named through such a link.
		const payload = s.program(join(s.repo, 'payload'));
		s.program(join(s.tools, 'tool'), `#!${alias}/payload\n`);
		assert.match((findReviewedProgram('tool', s.repo, { PATH: s.tools }) as { reason: string }).reason, /interpreter of tool leads into/);
		assert.ok(payload.length > 0);

		// A repository whose own name holds a backslash, reached through a link.
		const odd = join(s.root, 'repo\\name');
		mkdirSync(odd);
		const oddLink = join(s.root, 'odd-link');
		symlinkSync(odd, oddLink);
		assert.equal(isInsideRepo(oddLink, odd), true);
		assert.equal(isInsideRepo(join(odd, 'sub'), odd), true);
		assert.equal(isInsideRepo(join(s.root, 'repo'), odd), false);
	} finally { s.cleanup(); }
});

test('the interpreters a program is started through are followed to the end: an outside interpreter that is a script into the repository is refused', { skip: process.platform === 'win32' }, () => {
	const s = reviewedScene();
	try {
		const env = { PATH: s.tools };
		const payload = s.program(join(s.repo, 'payload'));
		// tool -> outside/interp -> repository payload, directly and through env, and through a link.
		const inner = s.program(join(s.root, 'interp'), `#!${payload}\n`);
		s.program(join(s.tools, 'tool'), `#!${inner}\n`);
		assert.match((findReviewedProgram('tool', s.repo, env) as { reason: string }).reason, /interpreter of interp leads into/);
		s.program(join(s.tools, 'tool'), '#!/usr/bin/env interp\n');
		s.program(join(s.tools, 'interp'), `#!${payload}\n`);
		assert.match((findReviewedProgram('tool', s.repo, env) as { reason: string }).reason, /interpreter of interp leads into/);

		// A chain that ends outside the repository is allowed ...
		const real = s.program(join(s.root, 'real-interp'));
		s.program(join(s.root, 'middle'), `#!${real}\n`);
		s.program(join(s.tools, 'tool'), `#!${join(s.root, 'middle')}\n`);
		assert.equal((findReviewedProgram('tool', s.repo, env) as { ok: boolean }).ok, true);
		// ... one that cannot be read exactly or ends in nothing is not ...
		s.program(join(s.root, 'middle'), `#!${real}\r\n`);
		assert.match((findReviewedProgram('tool', s.repo, env) as { reason: string }).reason, /control character/);
		s.program(join(s.root, 'middle'), `#!${join(s.root, 'gone')}\n`);
		assert.match((findReviewedProgram('tool', s.repo, env) as { reason: string }).reason, /missing or cannot be started/);
		// ... and one longer than the system follows is refused rather than followed.
		let next = real;
		for (let level = 0; level < 6; level++) { next = s.program(join(s.root, `level${level}`), `#!${next}\n`); }
		s.program(join(s.tools, 'tool'), `#!${next}\n`);
		assert.match((findReviewedProgram('tool', s.repo, env) as { reason: string }).reason, /more interpreters than can be checked/);
		// A cycle ends the same way.
		s.program(join(s.root, 'a'), `#!${join(s.root, 'b')}\n`);
		s.program(join(s.root, 'b'), `#!${join(s.root, 'a')}\n`);
		s.program(join(s.tools, 'tool'), `#!${join(s.root, 'a')}\n`);
		assert.match((findReviewedProgram('tool', s.repo, env) as { reason: string }).reason, /more interpreters than can be checked/);
	} finally { s.cleanup(); }
});

test('an interpreter under another name, or one given a path in the repository, is judged on what it is handed', { skip: process.platform === 'win32' }, () => {
	const s = reviewedScene();
	try {
		const env = { PATH: s.tools };
		const payload = s.program(join(s.repo, 'payload'));
		const runner = s.program(join(s.root, 'runner'));
		const check = (line: string): string => ((findReviewedProgram('tool', s.repo, env) as { reason?: string }).reason ?? 'ok', s.program(join(s.tools, 'tool'), `${line}\n`), (findReviewedProgram('tool', s.repo, env) as { reason?: string }).reason ?? 'ok');

		// Any interpreter handed a path into the repository, by any spelling.
		assert.match(check(`#!${runner} ${payload}`), /interpreter of tool leads into/);
		const alias = join(s.root, 'repo-alias');
		symlinkSync(s.repo, alias);
		assert.match(check(`#!${runner} ${alias}/payload`), /interpreter of tool leads into/);
		assert.match(check(`#!${runner} --require=${payload}`), /interpreter of tool leads into/);
		assert.match(check(`#!${runner} ./payload`), /names a relative path/);
		assert.match(check(`#!${runner} ../payload`), /names a relative path/);
		// A flag, or a name with no directory, is fine: the folder it starts in holds only the audit's files.
		assert.equal(check(`#!${runner} --harmony`), 'ok');
		assert.equal(check(`#!${runner} script.js`), 'ok');
		assert.equal(check(`#!${runner} ${join(s.root, 'elsewhere.js')}`), 'ok');

		// A link called something else that is 'env'.
		const realEnv = execFileSync('sh', ['-c', 'command -v env'], { encoding: 'utf8' }).trim();
		const envAlias = join(s.root, 'runner-env');
		symlinkSync(realEnv, envAlias);
		assert.match(check(`#!${envAlias} ${payload}`), /interpreter of tool leads into/);
		// ... is looked up on the search path like env, so its program is checked.
		symlinkSync(payload, join(s.tools, 'sneaky'));
		assert.match(check(`#!${envAlias} sneaky`), /interpreter of tool leads into/);
		assert.match(check(`#!${envAlias} --flag`), /env options or assignments/);
	} finally { s.cleanup(); }
});

test('an interpreter line that is not valid text is refused, as decoding it would name another file than the system starts', { skip: process.platform === 'win32' }, () => {
	const s = reviewedScene();
	try {
		const interp = s.program(join(s.root, 'interp'));
		const env = { PATH: s.tools };
		const withBytes = (bytes: Buffer): ReturnType<typeof findReviewedProgram> => {
			writeFileSync(join(s.tools, 'tool'), bytes);
			chmodSync(join(s.tools, 'tool'), 0o755);
			return findReviewedProgram('tool', s.repo, env);
		};
		// 'interp' followed by byte 0xFF: decoded as text it would read 'interp' + U+FFFD, another name.
		assert.match((withBytes(Buffer.concat([Buffer.from(`#!${interp}`), Buffer.from([0xff, 0x0a])])) as { reason: string }).reason, /not valid text/);
		assert.match((withBytes(Buffer.concat([Buffer.from('#!/usr/bin/env '), Buffer.from([0xc3, 0x28, 0x0a])])) as { reason: string }).reason, /not valid text/);
		// Valid multi-byte text is fine (and names a file that does not exist here).
		assert.match((withBytes(Buffer.from('#!/outside/\u00e9\u4e2d\n')) as { reason: string }).reason, /missing or cannot be started/);
		// Bytes after the first line are not read as text.
		assert.equal((withBytes(Buffer.concat([Buffer.from(`#!${interp}\n`), Buffer.from([0xff, 0xfe])])) as { ok: boolean }).ok, true);
	} finally { s.cleanup(); }
});

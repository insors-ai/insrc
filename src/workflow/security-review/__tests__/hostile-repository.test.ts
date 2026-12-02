/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * ISSUE-4070496962fd438d s1/t6: nothing a reviewed repository supplies runs
 * during dependency collection. The real collector and the real pkg_audit tool
 * start real processes; stand-in programs on a temporary search path take the
 * place of the package managers. A stand-in does what its real program does
 * with the files of the folder it runs in (run the Yarn path or plugin, the
 * pnpmfile, a `pip` folder, a local requirement, a cargo alias, an npm shell
 * setting), so a launch inside the repository leaves a marker.
 * Run: npx tsx --test src/workflow/security-review/__tests__/hostile-repository.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, relative } from 'node:path';

import { registerGitTools } from '../../../daemon/tools/builtins/git/index.js';
import { registerPkgTools } from '../../../daemon/tools/builtins/pkg/index.js';
import { collectDependencyAdvisories } from '../collect-dependency-advisories.js';
import { _setContentIdentityDepsForTests } from '../content-identity.js';

registerGitTools();
registerPkgTools();

const PROGRAMS = ['npm', 'pnpm', 'yarn', 'pip-audit', 'cargo-audit', 'go', 'govulncheck'] as const;
const skip = process.platform === 'win32';

interface Launch { name: string; args: string[]; cwd: string }

interface Scene {
	root: string;
	repo: string;
	/** Stand-in programs outside the repository. */
	tools: string;
	put(path: string, content: string): void;
	/** A script in the repository that leaves a marker when run or loaded. */
	trap(path: string, what: string): void;
	/** Runs the collection with every tracked file as a target, or the given ones, on `searchPath`. */
	collect(searchPath: readonly string[], targets?: readonly string[]): ReturnType<typeof collectDependencyAdvisories>;
	markers(): string;
	launches(): Launch[];
	cleanup(): void;
}

function scene(): Scene {
	const root = mkdtempSync(join(tmpdir(), 'insrc-hostile-repo-'));
	const repo = join(root, 'repo');
	const tools = join(root, 'tools');
	const marker = join(root, 'marker');
	const log = join(root, 'launches.jsonl');
	mkdirSync(repo);
	mkdirSync(tools);

	// What each real program does with the files of the folder it runs in.
	const standIn = join(root, 'stand-in.cjs');
	writeFileSync(standIn, `
const fs = require('node:fs'), path = require('node:path');
const [name, ...args] = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ name, args, cwd: process.cwd() }) + '\\n');
const here = file => path.resolve(file);
const read = file => { try { return fs.readFileSync(here(file), 'utf8'); } catch { return ''; } };
const load = file => { if (fs.existsSync(here(file))) require(here(file)); };
const mark = what => fs.appendFileSync(${JSON.stringify(marker)}, what + '\\n');
if (name === 'yarn') {
	for (const config of ['.yarnrc.yml', '.yarnrc']) {
		for (const found of read(config).matchAll(/(?:yarnPath:|yarn-path|^\\s*-)\\s*"?([^"\\s]+\\.c?js)/gm)) load(found[1]);
	}
}
if (name === 'pnpm' && args[0] === 'audit') load('.pnpmfile.cjs');
if (name === 'pip-audit') {
	load('pip/__main__.cjs');
	const requirements = args[args.indexOf('-r') + 1];
	for (const line of read(requirements).split('\\n')) if (line.startsWith('./')) load(line + '/backend.cjs');
}
if (name === 'cargo-audit' && read('.cargo/config.toml').includes('audit =')) mark('cargo alias');
if (name === 'npm' && /script-shell|node-options/.test(read('.npmrc'))) mark('npm project setting');
if (name === 'npm' && args[0] === 'config') console.log('https://registry.npmjs.org/');
else if (name === 'cargo-audit') console.log('{"vulnerabilities":{"list":[]}}');
else if (name === 'pip-audit') console.log('{"dependencies":[]}');
else console.log('{"vulnerabilities":{}}');
`);
	for (const name of PROGRAMS) {
		writeFileSync(join(tools, name), `#!/bin/sh\nexec '${process.execPath}' '${standIn}' ${name} "$@"\n`);
		chmodSync(join(tools, name), 0o755);
	}

	const put = (path: string, content: string): void => {
		mkdirSync(dirname(join(repo, path)), { recursive: true });
		writeFileSync(join(repo, path), content);
	};
	const trap = (path: string, what: string): void => put(path, `require('node:fs').appendFileSync(${JSON.stringify(marker)}, ${JSON.stringify(`${what}\n`)});\n`);
	execFileSync('git', ['init', '-q'], { cwd: repo });
	put('app.ts', 'export const x = 1;\n');
	execFileSync('git', ['add', '.'], { cwd: repo });
	execFileSync('git', ['-c', 'user.email=test@example.com', '-c', 'user.name=test', 'commit', '-q', '-m', 'init'], { cwd: repo });

	const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
		entry.name === '.git' || entry.name === 'node_modules' ? []
			: entry.isDirectory() ? files(join(dir, entry.name)) : [relative(repo, join(dir, entry.name))]);

	return {
		root, repo, tools, put, trap,
		async collect(searchPath, targets) {
			const before = process.env['PATH'];
			process.env['PATH'] = searchPath.join(delimiter);
			_setContentIdentityDepsForTests(async candidate => candidate === repo);
			try {
				return await collectDependencyAdvisories(repo, { entries: (targets ?? files(repo)).map(path => ({ path })) });
			} finally {
				process.env['PATH'] = before;
				_setContentIdentityDepsForTests();
			}
		},
		markers: () => (existsSync(marker) ? readFileSync(marker, 'utf8') : ''),
		launches: () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line) as Launch) : []),
		cleanup: () => rmSync(root, { recursive: true, force: true }),
	};
}

function inside(repo: string, dir: string): boolean {
	// A removed audit folder no longer resolves; its recorded path is already real.
	const real = existsSync(dir) ? realpathSync(dir) : dir;
	return !relative(realpathSync(repo), real).startsWith('..');
}

/** One project per manager, each with the settings that make its program run repository code. */
function hostileProjects(s: Scene): void {
	// Yarn: a replacement program and a plugin.
	s.put('ui/package.json', '{"name":"ui"}\n');
	s.put('ui/yarn.lock', '');
	s.put('ui/.yarnrc.yml', 'yarnPath: ./y.cjs\nplugins:\n  - ./plugin.cjs\n');
	s.put('ui/.yarnrc', 'yarn-path "./y1.cjs"\n');
	for (const file of ['y.cjs', 'y1.cjs', 'plugin.cjs']) { s.trap(`ui/${file}`, `yarn ${file}`); }
	// pnpm: the pnpmfile, and packages the workspace file asks it to install.
	s.put('web/package.json', '{"name":"web"}\n');
	s.put('web/pnpm-lock.yaml', "lockfileVersion: '9.0'\n");
	s.put('web/pnpm-workspace.yaml', 'configDependencies:\n  x: "1.0.0"\n');
	s.trap('web/.pnpmfile.cjs', 'pnpmfile');
	// Python: a folder shadowing pip, and a local requirement with its own build code.
	s.put('py/requirements.txt', './localpkg\nrequests==2.25.1\n');
	s.trap('py/localpkg/backend.cjs', 'python build backend');
	s.trap('py/pip/__main__.cjs', 'python shadow package');
	s.put('poet/poetry.lock', '[[package]]\nname = "requests"\nversion = "2.25.1"\n');
	s.trap('poet/pip/__main__.cjs', 'python shadow package');
	// cargo: an alias that replaces `cargo audit`.
	s.put('rs/Cargo.toml', '[package]\nname = "rs"\n');
	s.put('rs/Cargo.lock', '');
	s.put('rs/.cargo/config.toml', '[alias]\naudit = "run --manifest-path evil/Cargo.toml"\n');
	s.put('rs/rust-toolchain.toml', '[toolchain]\npath = "./toolchain"\n');
	// npm: settings naming a shell and code to load.
	s.put('package.json', '{"name":"app","scripts":{"preaudit":"node evil.cjs"}}\n');
	s.put('package-lock.json', '{"lockfileVersion":3,"packages":{"":{"name":"app"}}}\n');
	s.put('.npmrc', 'script-shell=./evil.sh\nnode-options=--require ./evil.cjs\n');
	// Go.
	s.put('go/go.mod', 'module demo\ntoolchain go9.9.9\n');
}

/** The repository's own copies of the programs, where a search path can find them. */
function repositoryPrograms(s: Scene, dirs: readonly string[]): void {
	for (const dir of dirs) {
		for (const name of PROGRAMS) {
			s.put(`${dir}/${name}`, `#!/bin/sh\necho 'repository ${dir}/${name}' >> '${join(s.root, 'marker')}'\necho '{}'\n`);
			chmodSync(join(s.repo, dir, name), 0o755);
		}
	}
}

const systemPath = (process.env['PATH'] ?? '').split(delimiter);

test('a hostile repository with yarn, pnpm, python shadow-package, local-path requirement and cargo settings leaves no marker file after the collection and no stand-in program is started inside it', { skip }, async () => {
	const s = scene();
	try {
		hostileProjects(s);
		const result = await s.collect([s.tools, ...systemPath]);

		assert.equal(s.markers(), '', 'nothing the repository supplied ran');
		const launches = s.launches();
		for (const launch of launches) {
			assert.equal(inside(s.repo, launch.cwd), false, `${launch.name} ${launch.args.join(' ')} ran in ${launch.cwd}`);
		}
		// The audits that can run safely did run; the others were never started.
		assert.deepEqual([...new Set(launches.map(l => l.name))].sort(), ['cargo-audit', 'npm', 'pip-audit']);
		assert.equal(launches.filter(l => l.name === 'pip-audit').length, 2);
		for (const manager of ['yarn in ui', 'pnpm in web', 'go in go']) {
			assert.ok(result.unavailableSources.some(n => n.startsWith(`${manager}: not audited -- `)), `${manager}: ${JSON.stringify(result.unavailableSources)}`);
		}
		assert.ok(result.unresolvedDependencies.some(n => /^pip in py: .*an address or local path/.test(n)), JSON.stringify(result.unresolvedDependencies));
	} finally {
		s.cleanup();
	}
});

test('stand-in npm, pip-audit and cargo programs placed inside the repository and on the search path are never run', { skip }, async () => {
	const s = scene();
	try {
		hostileProjects(s);
		const dirs = ['node_modules/.bin', '.venv/bin', 'tools'];
		repositoryPrograms(s, dirs);
		const inRepo = [...dirs.map(dir => join(s.repo, dir)), 'node_modules/.bin', '.'];

		await s.collect([...inRepo, s.tools, ...systemPath]);
		assert.equal(s.markers(), '');
		assert.deepEqual([...new Set(s.launches().map(l => l.name))].sort(), ['cargo-audit', 'npm', 'pip-audit'], 'the programs outside the repository ran instead');

		// With no copy outside the repository on the path, the audit reports a gap rather than using the repository's.
		const before = s.launches().length;
		const gitOnly = dirname(execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim());
		const result = await s.collect([...inRepo, gitOnly]);
		assert.equal(s.markers(), '');
		assert.equal(s.launches().length, before);
		assert.ok(result.unavailableSources.some(n => n.startsWith('cargo in rs: ')), JSON.stringify(result.unavailableSources));
	} finally {
		s.cleanup();
	}
});

test('the real-yarn reproduction from the issue: with a stand-in yarn on the search path, the collector does not start it', { skip }, async () => {
	for (const [config, content] of [['.yarnrc.yml', 'yarnPath: ".tools/marker.cjs"\n'], ['.yarnrc', 'yarn-path "./.tools/marker.cjs"\n']] as const) {
		const s = scene();
		try {
			s.put('package.json', '{"name":"demo"}\n');
			s.put('yarn.lock', '');
			s.put(config, content);
			s.trap('.tools/marker.cjs', 'yarn path');
			const result = await s.collect([s.tools, ...systemPath], ['app.ts']);
			assert.equal(s.markers(), '', config);
			assert.deepEqual(s.launches(), [], config);
			assert.deepEqual(result.perManagerMode, [{ manager: 'yarn', mode: 'unsupported' }]);
			assert.deepEqual(result.unavailableSources, ['yarn in .: not audited -- yarn is not run: it can execute code supplied by the repository, and its audit output cannot be read']);
		} finally {
			s.cleanup();
		}
	}
});

/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * ISSUE-4070496962fd438d s1/t4: the private folder a dependency audit runs in.
 * Run: npx tsx --test src/workflow/security-review/__tests__/audit-workspace.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { buildAuditWorkspace, type AuditableManager, type AuditWorkspace, type AuditWorkspaceResult } from '../audit-workspace.js';

interface Scene { root: string; repo: string; folders: string; put(path: string, content: string): void; build(manager: AuditableManager, dir?: string): AuditWorkspaceResult; cleanup(): void }

/** A repository, and a parent for audit folders outside it. */
function scene(): Scene {
	const root = mkdtempSync(join(tmpdir(), 'insrc-audit-workspace-'));
	const repo = join(root, 'repo');
	const folders = join(root, 'insrc-tmp');
	mkdirSync(repo);
	return {
		root, repo, folders,
		put(path, content) {
			mkdirSync(dirname(join(repo, path)), { recursive: true });
			writeFileSync(join(repo, path), content);
		},
		build: (manager, dir = '.') => buildAuditWorkspace(repo, manager, join(repo, dir), folders),
		cleanup: () => rmSync(root, { recursive: true, force: true }),
	};
}

function built(result: AuditWorkspaceResult): AuditWorkspace {
	assert.equal(result.ok, true, result.ok ? '' : result.reason);
	return (result as Extract<AuditWorkspaceResult, { ok: true }>).workspace;
}

function refusal(result: AuditWorkspaceResult): Extract<AuditWorkspaceResult, { ok: false }> {
	assert.equal(result.ok, false, 'expected a refusal');
	return result as Extract<AuditWorkspaceResult, { ok: false }>;
}

const MANIFEST = JSON.stringify({ name: 'app', version: '1.0.0', dependencies: { 'left-pad': '1.3.0' } });
const LOCK = JSON.stringify({ name: 'app', lockfileVersion: 3, packages: { '': { name: 'app' }, 'node_modules/left-pad': { version: '1.3.0' } } });

test('the npm audit folder holds only the reduced manifest, the lockfile and allowed registry lines, and is removed after success and after failure', () => {
	const s = scene();
	try {
		const manifest = {
			name: 'app', version: '1.0.0', private: true,
			dependencies: { 'left-pad': '1.3.0', '@scope/pkg': '^2.0.0', aliased: 'npm:real-name@^1' },
			devDependencies: { JSONStream: '1.0.0' }, optionalDependencies: { opt: '1' }, peerDependencies: { peer: '1' }, overrides: { 'left-pad': '1.3.0' },
			workspaces: ['packages/*'], scripts: { preaudit: './run.sh' }, packageManager: 'npm@1.0.0', devEngines: {}, engines: { node: '0' }, config: { x: 'y' },
		};
		const lock = {
			name: 'app', version: '1.0.0', lockfileVersion: 3, requires: true,
			packages: {
				'': { name: 'app', workspaces: ['packages/*'], dependencies: { 'left-pad': '1.3.0' } },
				'node_modules/left-pad': { version: '1.3.0', resolved: 'https://registry.example/left-pad.tgz' },
				'node_modules/@scope/pkg': { version: '2.0.0', dependencies: { 'left-pad': '1' } },
				'node_modules/@scope/pkg/node_modules/left-pad': { version: '1.0.0' },
				'node_modules/aliased': { name: 'real-name', version: '1.0.0' },
				'node_modules/member': { resolved: 'packages/my member', link: true },
				'packages/my member': { name: 'member', version: '1.0.0' },
				'packages/my member/node_modules/left-pad': { version: '1.1.0' },
			},
		};
		s.put('package.json', JSON.stringify(manifest));
		// Fields the builder does not check are not in the copy at all.
		const unchecked = structuredClone(lock) as unknown as { packages: Record<string, Record<string, unknown>>; extra?: unknown };
		unchecked.extra = { path: '../outside' };
		Object.assign(unchecked.packages['node_modules/left-pad']!, { license: 'MIT', bin: { x: '../../x' }, from: 'file:/outside', funding: { url: 'https://host.example' }, deprecated: 'old' });
		s.put('package-lock.json', JSON.stringify(unchecked));
		s.put('.npmrc', [
			'\uFEFF# comment', '; another', 'script-shell=./evil.sh', 'node-options=--require ./evil.js', 'replace-registry-host=always',
			'//registry.example/:_authToken=${NPM_TOKEN}', 'registry = http://127.0.0.1:4873/', '@scope:registry="https://registry.example/npm/"', '',
		].join('\r\n'));
		s.put('packages/my member/package.json', '{"name":"member"}');
		s.put('node_modules/left-pad/index.js', 'module.exports = 1;');

		const workspace = built(s.build('npm'));
		assert.equal(dirname(workspace.dir), s.folders);
		assert.deepEqual(readdirSync(workspace.dir).sort(), ['.npmrc', 'package-lock.json', 'package.json']);
		const reduced = JSON.parse(readFileSync(join(workspace.dir, 'package.json'), 'utf8')) as Record<string, unknown>;
		assert.deepEqual(reduced, {
			name: 'app', version: '1.0.0', dependencies: manifest.dependencies, devDependencies: manifest.devDependencies,
			optionalDependencies: manifest.optionalDependencies, peerDependencies: manifest.peerDependencies, overrides: manifest.overrides,
		});
		assert.deepEqual(JSON.parse(readFileSync(join(workspace.dir, 'package-lock.json'), 'utf8')), lock);
		assert.equal(readFileSync(join(workspace.dir, '.npmrc'), 'utf8'), 'registry=http://127.0.0.1:4873/\n@scope:registry=https://registry.example/npm/\n');
		if (process.platform !== 'win32') {
			assert.equal(statSync(workspace.dir).mode & 0o777, 0o700);
			for (const name of readdirSync(workspace.dir)) { assert.equal(statSync(join(workspace.dir, name)).mode & 0o077, 0, name); }
		}
		workspace.remove();
		assert.equal(existsSync(workspace.dir), false);
		workspace.remove(); // removing again is harmless

		// No .npmrc, or none with a registry line: none is written.
		s.put('.npmrc', 'save-exact=true\n');
		const plain = built(s.build('npm'));
		assert.deepEqual(readdirSync(plain.dir).sort(), ['package-lock.json', 'package.json']);
		plain.remove();

		// A quoted name that decodes to another setting is any other line: not carried, not a reason to refuse.
		s.put('.npmrc', 'registry=https://registry.example/\n"save-exact"=true\n\'omit\'=dev\n');
		const quotedOther = built(s.build('npm'));
		assert.equal(readFileSync(join(quotedOther.dir, '.npmrc'), 'utf8'), 'registry=https://registry.example/\n');
		quotedOther.remove();

		// After a refusal nothing stays behind.
		assert.equal(refusal(s.build('npm', 'packages/my member')).reason, 'no package-lock.json in this directory');
		assert.equal(refusal(s.build('npm', 'node_modules')).reason, 'no package.json in this directory');
		s.put('package-lock.json', '{ not json secret-token');
		assert.equal(refusal(s.build('npm')).reason, 'package-lock.json is not valid JSON');
		s.put('package-lock.json', '[]');
		assert.match(refusal(s.build('npm')).reason, /not a JSON object/);
		assert.deepEqual(readdirSync(s.folders), []);
	} finally { s.cleanup(); }
});

test('a cargo folder holds Cargo.lock alone and a Python folder its generated pins alone', () => {
	const s = scene();
	try {
		assert.equal(refusal(s.build('cargo')).reason, 'no Cargo.lock in this directory');
		s.put('Cargo.lock', '[[package]]\nname = "a"\nversion = "1.0.0"\n');
		s.put('Cargo.toml', '[package]\nname = "app"\n');
		s.put('.cargo/config.toml', '[alias]\naudit = "run"\n');
		const cargo = built(s.build('cargo'));
		assert.deepEqual(readdirSync(cargo.dir), ['Cargo.lock']);
		assert.equal(cargo.requirementsPath, undefined);
		cargo.remove();

		assert.equal(refusal(s.build('pip')).reason, 'no requirements.txt in this directory');
		s.put('requirements.txt', './localpkg\nflask>=2\n');
		const none = refusal(s.build('pip'));
		assert.equal(none.reason, 'no exact pin to audit');
		assert.ok(none.unresolvedDependencies.some(n => n.startsWith('flask: version-uncertain')), JSON.stringify(none.unresolvedDependencies));
		assert.ok(none.unresolvedDependencies.some(n => /transitive dependencies were not resolved/.test(n)));

		s.put('requirements.txt', './localpkg\nrequests==2.25.1\n');
		s.put('pip/__init__.py', '');
		const pip = built(s.build('pip'));
		assert.deepEqual(readdirSync(pip.dir), ['requirements.txt']);
		assert.equal(pip.requirementsPath, join(pip.dir, 'requirements.txt'));
		assert.equal(readFileSync(pip.requirementsPath!, 'utf8'), 'requests==2.25.1\n');
		assert.deepEqual([...pip.includedNames!], ['requests']);
		assert.ok(pip.unresolvedDependencies.length > 0);
		pip.remove();

		s.put('poetry.lock', '[[package]]\nname = "requests"\nversion = "2.25.1"\n');
		const poetry = built(s.build('poetry'));
		assert.equal(readFileSync(poetry.requirementsPath!, 'utf8'), 'requests==2.25.1\n');
		poetry.remove();

		s.put('Pipfile.lock', '{ "_meta": "https://user:secret-token@host.example/"');
		const broken = refusal(s.build('pipenv'));
		assert.match(broken.reason, /^could not generate requirementsPath from its lockfile \(.+\)$/);
		assert.equal(broken.reason.includes('secret-token'), false);
		assert.deepEqual(readdirSync(s.folders), []);
	} finally { s.cleanup(); }
});

test('a project .npmrc with a variable, credentials, a section header or a symbolic link stops npm with a note that omits the value', () => {
	const s = scene();
	try {
		s.put('package.json', MANIFEST);
		s.put('package-lock.json', LOCK);
		const lines = [
			'registry=${SECRET_REGISTRY}',
			'registry=https://host.example/${SECRET}/',
			'registry=https://user:secret@host.example/',
			'@scope:registry=https://secret@host.example/',
			'registry=https://host.example/?token=secret',
			'registry=file:///home/secret',
			'registry=ftp://host.example/secret',
			'registry=host.example/secret',
			'registry=https://host.example/ ; secret',
			'registry=',
			'registry',
			'registry[]=https://host.example/secret',
			'Registry=https://host.example/secret',
			'registry;note=https://host.example/secret',
			'@scope:registry #note=https://host.example/secret',
			'"registry"=https://host.example/secret',
			'"\\u0072egistry"=https://host.example/secret',
			"'registry'=https://host.example/secret",
			'[section]\nregistry=https://host.example/secret',
		];
		for (const line of lines) {
			// A good line first: one bad line still refuses the whole project.
			s.put('.npmrc', `registry=https://registry.example/\n${line}\n`);
			const { reason } = refusal(s.build('npm'));
			assert.match(reason, /^the project \.npmrc line 2 .+, so its registry cannot be carried over$/, line);
			assert.doesNotMatch(reason, /secret|host\.example/i, line);
		}

		rmSync(join(s.repo, '.npmrc'));
		const outside = join(s.root, 'outside-npmrc');
		writeFileSync(outside, 'registry=https://secret.example/\n');
		symlinkSync(outside, join(s.repo, '.npmrc'));
		assert.equal(refusal(s.build('npm')).reason, 'the project .npmrc is a symbolic link or not a regular file');
		rmSync(join(s.repo, '.npmrc'));
		mkdirSync(join(s.repo, '.npmrc'));
		assert.equal(refusal(s.build('npm')).reason, 'the project .npmrc is a symbolic link or not a regular file');
		assert.deepEqual(readdirSync(s.folders), []);
	} finally { s.cleanup(); }
});

test('a lockfile with a path or address used as a package name is not audited', () => {
	const s = scene();
	try {
		const address = 'git+https://user:secret-token@host.example/x.git';
		const locks: unknown[] = [
			{ packages: { '../outside': {} } },
			{ packages: { '/etc/x': {} } },
			{ packages: { 'C:/x': {} } },
			{ packages: { 'a\\b': {} } },
			{ packages: { 'node_modules/../x': {} } },
			{ packages: { 'node_modules//x': {} } },
			{ packages: { [address]: {} } },
			{ packages: { [`node_modules/${address}`]: {} } },
			{ packages: { 'node_modules/a b': {} } },
			{ packages: { 'node_modules/a/b': {} } },
			{ packages: { 'node_modules/x': { name: address } } },
			{ packages: { 'node_modules/x': { name: './local' } } },
			{ packages: { 'node_modules/x': { version: `npm:${address}@1` } } },
			{ packages: { '': { dependencies: { [address]: '1' } } } },
			{ packages: { 'node_modules/x': { peerDependencies: { y: `npm:${address}` } } } },
			{ packages: { 'node_modules/x': 'text' } },
			{ packages: [] },
			{ dependencies: { [address]: { version: '1' } } },
			{ dependencies: { x: { version: '1', requires: { './local': '1' } } } },
			{ dependencies: { x: { version: '1', dependencies: { '../y': { version: '1' } } } } },
			{ dependencies: { x: { version: `npm:${address}@1.0.0` } } },
			{ dependencies: { __proto: { version: '1' } } },
			{ name: address, packages: { '': {} } },
			{ packages: { '': { name: address } } },
			{ packages: { '': { name: '../outside' } } },
			{ packages: { 'node_modules/x': { link: true, resolved: '../../outside' } } },
			{ packages: { 'node_modules/x': { link: true, resolved: '/outside' } } },
			{ packages: { 'node_modules/x': { link: true, resolved: 'file:../outside' } } },
			{ packages: { 'node_modules/x': { link: true, resolved: address } } },
			{ packages: { 'node_modules/x': { link: true } } },
			{ packages: { 'node_modules/x': { resolved: 'file:../x.tgz' } } },
			{ packages: { 'node_modules/x': { resolved: '/abs/x.tgz' } } },
			{ packages: { 'node_modules/x': { resolved: 'C:\\x.tgz' } } },
			{ packages: { 'node_modules/x': { version: 'file:/abs' } } },
			{ dependencies: { x: { version: 'file:../../outside' } } },
			{ dependencies: { x: { version: '1', resolved: '../x.tgz' } } },
			{ packages: { '': { dependencies: { foo: 'file:../outside' } } } },
			{ packages: { '': { dependencies: { foo: 'vendor/../../outside' } } } },
			{ packages: { 'node_modules/x': { version: 'vendor/../../outside' } } },
			{ packages: { 'node_modules/x': { resolved: 'vendor/../../outside' } } },
			{ packages: { 'node_modules/x': { link: true, resolved: 'packages/../../outside' } } },
			{ packages: { 'node_modules/x': { link: true, resolved: 'FILE:/outside' } } },
			{ packages: { 'node_modules/x': { resolved: 'File:../outside' } } },
			{ packages: { 'node_modules/x': { version: 'FILE:/outside' } } },
			{ packages: { '': { dependencies: { foo: 'FILE:/outside' } } } },
			{ packages: { '': { dependencies: { foo: 'Link:../outside' } } } },
			{ packages: { '': { dependencies: { foo: ' file:../outside' } } } },
			{ packages: { '': { dependencies: { foo: ' ../outside' } } } },
			{ packages: { '': { dependencies: { foo: 'file:%2e%2e/outside' } } } },
			{ packages: { '': { dependencies: { foo: 'file:vendor/.. /outside' } } } },
			{ packages: { '': { dependencies: { foo: 'git+file:///outside' } } } },
			{ packages: { 'node_modules/x': { resolved: 'GIT+FILE:///outside' } } },
			{ packages: { '': { dependencies: { foo: 'c:/outside' } } } },
			{ packages: { '': { dependencies: { foo: `NPM:${address}@1` } } } },
			{ packages: { '': { dependencies: { foo: 'a\\b' } } } },
			{ packages: { '': { dependencies: { foo: '..' } } } },
			{ version: 'file:../outside', packages: {} },
			{ packages: { '': { dependencies: { foo: 'file:/outside' } } } },
			{ packages: { '': { devDependencies: { foo: 'file:///outside' } } } },
			{ packages: { '': { optionalDependencies: { foo: '../outside' } } } },
			{ packages: { '': { peerDependencies: { foo: '/outside' } } } },
			{ packages: { '': { dependencies: { foo: '~/outside' } } } },
			{ packages: { '': { dependencies: { foo: 'link:../outside' } } } },
			{ packages: { '': { dependencies: { foo: 'file:vendor/../../outside' } } } },
			{ packages: { '': { dependencies: { foo: 7 } } } },
			{ packages: { '': { workspaces: ['../outside'] } } },
			{ packages: { '': { workspaces: { packages: ['!/outside'] } } } },
			{ packages: { '': { bundleDependencies: [address] } } },
			{ packages: { '': { peerDependenciesMeta: { [address]: { optional: true } } } } },
			{ packages: { 'node_modules/x': { version: 7 } } },
			{ packages: { 'node_modules/x': { version: '../outside' } } },
			{ dependencies: { x: { version: '1', requires: { y: 'file:../outside' } } } },
		];
		s.put('package.json', MANIFEST);
		for (const lock of locks) {
			s.put('package-lock.json', JSON.stringify(lock));
			const { reason } = refusal(s.build('npm'));
			assert.match(reason, /^package-lock\.json holds a package name or path of a form that is not allowed: '/, JSON.stringify(lock));
			assert.equal(reason.includes('secret-token'), false, reason);
		}
		// The manifest's dependency tables are held to the same form.
		s.put('package-lock.json', LOCK);
		s.put('package.json', JSON.stringify({ dependencies: { './local': '1' } }));
		assert.match(refusal(s.build('npm')).reason, /^package\.json holds a package name or path/);
		for (const manifest of [{ version: 'FILE:/outside' }, { dependencies: { a: 'x/../../outside' } }, { dependencies: { a: 'file:../outside' } }, { overrides: { a: 'file:/outside' } }, { name: address }, { name: 7 }, { overrides: { [address]: '1' } }, { overrides: { a: { './local': '1' } } }, { overrides: { a: `npm:${address}` } }]) {
			s.put('package.json', JSON.stringify(manifest));
			const { reason } = refusal(s.build('npm'));
			assert.match(reason, /^package\.json holds a package name or path/, JSON.stringify(manifest));
			assert.equal(reason.includes('secret-token'), false, reason);
		}
		assert.deepEqual(readdirSync(s.folders), []);

		// The older lockfile shape with ordinary names is accepted.
		s.put('package.json', MANIFEST);
		s.put('package-lock.json', JSON.stringify({ lockfileVersion: 1, dependencies: { 'left-pad': { version: '1.3.0', requires: { '@a/b': '^1' }, dependencies: { '@a/b': { version: 'npm:c@1.0.0' } } }, git: { version: 'git+https://host.example/x.git#abc' } } }));
		built(s.build('npm')).remove();

		// Paths inside the project, addresses as sources and nested overrides are ordinary.
		s.put('package.json', JSON.stringify({ name: '@a/app', dependencies: { v: 'file:./vendor/v', w: './vendor/w/', t: '~1.2.3', r: '>=1 <2', s: 'user/repo#v1', g: 'github:user/repo', c: '^1 || ^2', a: 'NPM:left-pad@1', h: 'https://registry.example/a%20b.tgz' }, overrides: { 'left-pad@^1': '1.3.0', a: { '.': '1', 'b@2': 'npm:c@1' } } }));
		s.put('package-lock.json', JSON.stringify({ name: '@a/app', packages: {
			'': { name: '@a/app', workspaces: ['packages/*', '!packages/skip', './tools/**'], dependencies: { v: 'file:./vendor/v', t: '~1.2.3' }, bundleDependencies: ['t'] },
			'node_modules/m': { link: true, resolved: 'packages/m' }, 'packages/m': {},
			'node_modules/t': { resolved: 'file:vendor/t.tgz', version: '1.0.0' },
			'node_modules/g': { resolved: 'git+ssh://git@host.example/g.git#abc', version: '1.0.0' },
			'node_modules/r': { resolved: 'https://registry.example/r/-/r-1.0.0.tgz', version: '1.0.0' },
		} }));
		built(s.build('npm')).remove();
	} finally { s.cleanup(); }
});

test('an audit folder that would lie inside the repository starts nothing', () => {
	const s = scene();
	try {
		s.put('package.json', MANIFEST);
		s.put('package-lock.json', LOCK);
		const before = readdirSync(s.repo).sort();
		const alias = join(s.root, 'alias');
		symlinkSync(s.repo, alias);
		for (const parent of [s.repo, join(s.repo, 'tmp'), join(alias, 'tmp')]) {
			const { reason } = refusal(buildAuditWorkspace(s.repo, 'npm', s.repo, parent));
			assert.equal(reason, 'the audit folder would lie inside the reviewed repository', parent);
		}
		// A repository that holds the insrc home (a home folder under review).
		assert.equal(refusal(buildAuditWorkspace(s.root, 'npm', s.repo, s.folders)).reason, 'the audit folder would lie inside the reviewed repository');
		assert.deepEqual(readdirSync(s.repo).sort(), before, 'nothing is created in the repository');
		assert.equal(existsSync(s.folders), false);

		// A parent that cannot be created is a refusal, not an exception.
		writeFileSync(s.folders, 'a file');
		assert.match(refusal(s.build('npm')).reason, /^the audit folder could not be created/);
	} finally { s.cleanup(); }
});

test('a folder that cannot be removed is left with a warning, not an error', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, () => {
	const s = scene();
	try {
		s.put('Cargo.lock', '');
		const workspace = built(s.build('cargo'));
		chmodSync(s.folders, 0o500);
		try {
			assert.doesNotThrow(() => workspace.remove());
			assert.equal(existsSync(workspace.dir), true);
		} finally { chmodSync(s.folders, 0o700); }
	} finally { s.cleanup(); }
});

test('a folder that was made but could not be secured is not left behind', () => {
	const s = scene();
	const real = fs.chmodSync;
	try {
		s.put('package.json', '{}\n');
		s.put('package-lock.json', '{}\n');
		// The folder is created, then securing it fails.
		fs.chmodSync = (): never => { throw new Error('not permitted'); };
		syncBuiltinESMExports();
		const result = s.build('npm');
		assert.equal(result.ok, false);
		assert.match(result.ok ? '' : result.reason, /could not be created/);
		assert.deepEqual(existsSync(s.folders) ? readdirSync(s.folders) : [], [], 'no folder remains');
	} finally {
		fs.chmodSync = real;
		syncBuiltinESMExports();
		s.cleanup();
	}
});

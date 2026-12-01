/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * ISSUE-4070496962fd438d s1/t6: the real programs against a hostile repository.
 * Gated by INSRC_LIVE_TESTS=1; a test skips when its program is not installed.
 * The only addresses a program can reach are stand-ins on 127.0.0.1 or a closed
 * port there: no test sends anything outside this machine.
 *
 * Where it matters, a test first runs the program the old way, inside the
 * repository, to show that its fixtures really do run code.
 *
 * Run: INSRC_LIVE_TESTS=1 npx tsx --test src/workflow/security-review/__tests__/hostile-repository.live.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { CliProvider, claudeReadOnlySessionArgs } from '../../../agent/providers/cli-provider.js';
import { registerGitTools } from '../../../daemon/tools/builtins/git/index.js';
import { registerPkgTools } from '../../../daemon/tools/builtins/pkg/index.js';
import { collectDependencyAdvisories } from '../collect-dependency-advisories.js';
import { _setContentIdentityDepsForTests } from '../content-identity.js';

registerGitTools();
registerPkgTools();

const live = process.env['INSRC_LIVE_TESTS'] === '1' && process.platform !== 'win32';
/** A port nothing listens on. */
const CLOSED = 'http://127.0.0.1:9';

function which(program: string): string | undefined {
	const found = spawnSync('sh', ['-c', `command -v ${program}`], { encoding: 'utf8' });
	return found.status === 0 ? found.stdout.trim() : undefined;
}

interface Scene { root: string; repo: string; put(path: string, content: string): void; marker(what: string): string; markers(): string; clearMarkers(): void; cleanup(): void }

function scene(): Scene {
	const root = mkdtempSync(join(tmpdir(), 'insrc-hostile-live-'));
	const repo = join(root, 'repo');
	const marker = join(root, 'marker');
	mkdirSync(repo);
	const put = (path: string, content: string): void => {
		mkdirSync(dirname(join(repo, path)), { recursive: true });
		writeFileSync(join(repo, path), content);
	};
	execFileSync('git', ['init', '-q'], { cwd: repo });
	put('app.ts', 'export const x = 1;\n');
	execFileSync('git', ['add', '.'], { cwd: repo });
	execFileSync('git', ['-c', 'user.email=test@example.com', '-c', 'user.name=test', 'commit', '-q', '-m', 'init'], { cwd: repo });
	return {
		root, repo, put,
		/** A shell command that leaves a marker. */
		marker: what => `echo ${what} >> '${marker}'`,
		markers: () => (existsSync(marker) ? readFileSync(marker, 'utf8') : ''),
		clearMarkers: () => rmSync(marker, { force: true }),
		cleanup: () => rmSync(root, { recursive: true, force: true }),
	};
}

/** A JavaScript line that leaves a marker. */
function jsMarker(s: Scene, what: string): string {
	return `require('node:fs').appendFileSync(${JSON.stringify(join(s.root, 'marker'))}, ${JSON.stringify(`${what}\n`)});\n`;
}

/** Sets (or, with undefined, removes) variables for one test and puts the old ones back. */
async function withEnv<T>(values: Record<string, string | undefined>, run: () => Promise<T>): Promise<T> {
	const before = new Map(Object.keys(values).map(name => [name, process.env[name]]));
	const apply = (name: string, value: string | undefined): void => {
		if (value === undefined) { delete process.env[name]; } else { process.env[name] = value; }
	};
	for (const [name, value] of Object.entries(values)) { apply(name, value); }
	try {
		return await run();
	} finally {
		for (const [name, value] of before) { apply(name, value); }
	}
}

async function collect(s: Scene, targets: readonly string[]): ReturnType<typeof collectDependencyAdvisories> {
	_setContentIdentityDepsForTests(async candidate => candidate === s.repo);
	try {
		return await collectDependencyAdvisories(s.repo, { entries: targets.map(path => ({ path })) });
	} finally {
		_setContentIdentityDepsForTests();
	}
}

async function listening(server: Server): Promise<string> {
	await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
	return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
}

/** Every proxy variable pointed at `proxy`, so nothing leaves this machine. */
function proxied(proxy: string): Record<string, string> {
	return { HTTP_PROXY: proxy, HTTPS_PROXY: proxy, http_proxy: proxy, https_proxy: proxy, NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' };
}

const npm = live ? which('npm') : undefined;

test('real npm audit from an audit folder against a local registry stand-in returns mapped results for a workspace lockfile and runs nothing from a hostile repository', { skip: npm === undefined }, async () => {
	const s = scene();
	const posted: Record<string, string[]>[] = [];
	const server = createServer((request, response) => {
		const chunks: Buffer[] = [];
		request.on('data', chunk => chunks.push(chunk as Buffer));
		request.on('end', () => {
			response.setHeader('content-type', 'application/json');
			if (request.method === 'POST' && request.url?.endsWith('/advisories/bulk')) {
				const body = Buffer.concat(chunks);
				posted.push(JSON.parse((request.headers['content-encoding'] === 'gzip' ? gunzipSync(body) : body).toString()) as Record<string, string[]>);
				response.end(JSON.stringify({ 'left-pad': [{ id: 1, url: 'https://advisories.example/GHSA-test', title: 't', severity: 'high', vulnerable_versions: '<2.0.0', cwe: [], cvss: { score: 7, vectorString: '' } }] }));
			} else {
				response.statusCode = 404;
				response.end('{}');
			}
		});
	});
	try {
		const registry = await listening(server);
		s.put('package.json', JSON.stringify({ name: 'app', version: '1.0.0', workspaces: ['packages/*'], scripts: { preaudit: 'sh evil.sh' } }));
		s.put('packages/a/package.json', JSON.stringify({ name: 'a', version: '1.0.0', dependencies: { 'left-pad': '1.3.0' } }));
		s.put('package-lock.json', JSON.stringify({
			name: 'app', version: '1.0.0', lockfileVersion: 3, requires: true,
			packages: {
				'': { name: 'app', version: '1.0.0', workspaces: ['packages/*'] },
				'node_modules/a': { resolved: 'packages/a', link: true },
				'node_modules/left-pad': { version: '1.3.0', resolved: 'https://registry.npmjs.org/left-pad/-/left-pad-1.3.0.tgz' },
				'node_modules/other': { version: '2.0.0', resolved: 'https://registry.npmjs.org/other/-/other-2.0.0.tgz' },
				'node_modules/tool': { version: '3.0.0', resolved: 'https://registry.npmjs.org/tool/-/tool-3.0.0.tgz', dev: true },
				'packages/a': { name: 'a', version: '1.0.0', dependencies: { 'left-pad': '1.3.0' } },
			},
		}));
		s.put('.npmrc', `registry=${registry}\nscript-shell=./evil.sh\nnode-options=--require ./evil.cjs\n`);
		s.put('evil.sh', `#!/bin/sh\n${s.marker('npm-shell')}\n`);
		chmodSync(join(s.repo, 'evil.sh'), 0o755);
		s.put('evil.cjs', jsMarker(s, 'npm-node-options'));
		// The user's own settings, each of which would make npm ask about less -- or
		// nothing -- and still report success.
		const home = join(s.root, 'home');
		mkdirSync(home);
		writeFileSync(join(home, '.npmrc'), 'update-notifier=false\noffline=true\nomit=dev\nworkspaces=false\n');
		const result = await withEnv(
			{ ...proxied(CLOSED), HOME: home, NODE_ENV: 'production', npm_config_offline: 'true' },
			() => collect(s, ['package.json', 'package-lock.json', '.npmrc', 'packages/a/package.json']),
		);

		assert.equal(s.markers(), '');
		assert.deepEqual(result.matches.map(m => [m.coordinate, m.advisoryDestination]), [['npm:left-pad@1.3.0', `${registry} (npm audit)`]], JSON.stringify(result, null, 1));
		assert.deepEqual([...result.queriedCoordinates].sort(), ['npm:other@2.0.0', 'npm:tool@3.0.0'], JSON.stringify(result.queriedCoordinates));
		assert.deepEqual(result.unresolvedDependencies, ['npm in .: npm:a@1.0.0: not verified -- it is a local package of the project']);
		assert.deepEqual(result.unavailableSources, ['npm in packages/a: not audited -- no package-lock.json in this directory']);
		assert.equal(posted.length, 1, 'the audit request went to the stand-in');
		assert.deepEqual(posted[0]!['left-pad'], ['1.3.0']);
		assert.deepEqual(posted[0]!['other'], ['2.0.0']);
		assert.deepEqual(posted[0]!['tool'], ['3.0.0'], 'the development dependency was asked about');
	} finally {
		server.close();
		s.cleanup();
	}
});

const pipAudit = live ? which('pip-audit') : undefined;

test('real pip-audit with a repository pip package and a local-path requirement runs nothing', { skip: pipAudit === undefined }, async () => {
	const s = scene();
	const asked: string[] = [];
	// A proxy that refuses every request, recording where it was bound.
	const proxy = createServer((request, response) => { asked.push(request.url ?? ''); response.statusCode = 502; response.end(); });
	proxy.on('connect', (request, socket) => { asked.push(request.url ?? ''); socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); });
	try {
		const address = await listening(proxy);
		s.put('requirements.txt', './localpkg\nrequests==2.25.1\n');
		s.put('localpkg/pyproject.toml', '[build-system]\nrequires = []\nbuild-backend = "backend"\nbackend-path = ["."]\n');
		s.put('localpkg/backend.py', `open(${JSON.stringify(join(s.root, 'marker'))}, "a").write("build-backend\\n")\n`);
		s.put('pip/__init__.py', '');
		s.put('pip/__main__.py', `open(${JSON.stringify(join(s.root, 'marker'))}, "a").write("pip-shadow\\n")\nraise SystemExit(1)\n`);
		// A user-level install stays importable while HOME and the caches are temporary.
		const userBase = execFileSync('python3', ['-m', 'site', '--user-base'], { encoding: 'utf8' }).trim();
		const env = {
			...proxied(address.replace(/\/$/, '')), NO_PROXY: '', no_proxy: '', PIP_NO_INDEX: '1', PYTHONUSERBASE: userBase,
			HOME: join(s.root, 'home'), XDG_CACHE_HOME: join(s.root, 'cache'),
		};
		await withEnv(env, async () => {
			// The old way: inside the repository, its `pip` folder is imported.
			spawnSync(pipAudit!, ['-f', 'json', '-r', 'requirements.txt', '--no-deps', '--disable-pip'], { cwd: s.repo, timeout: 60_000 });
			assert.match(s.markers(), /pip-shadow/, 'the fixture runs code when pip-audit runs in the repository');
			s.clearMarkers();
			asked.length = 0;

			const result = await collect(s, ['requirements.txt']);

			assert.equal(s.markers(), '');
			assert.ok(asked.length > 0 && asked.every(url => url.startsWith('pypi.org:443')), `pip-audit reached the query step: ${JSON.stringify(asked)}`);
			assert.ok(result.unavailableSources.some(n => n.startsWith('pip in .: ')), 'the refused query is a gap, not a clean result');
			assert.deepEqual(result.queriedCoordinates, []);
		});
	} finally {
		proxy.close();
		s.cleanup();
	}
});

const managers = live ? (['pnpm', 'yarn'] as const).filter(name => which(name) !== undefined) : [];

test('real pnpm and real current Yarn, when installed, are not started by the collector', { skip: managers.length === 0 }, async t => {
	const s = scene();
	try {
		const shims = join(s.root, 'shims');
		const started = join(s.root, 'started');
		mkdirSync(shims);
		// Each shim records that it was started, then is the real program.
		for (const name of managers) {
			writeFileSync(join(shims, name), `#!/bin/sh\necho ${name} >> '${started}'\nexec '${which(name)!}' "$@"\n`);
			chmodSync(join(shims, name), 0o755);
		}
		s.put('web/package.json', '{"name":"web","version":"1.0.0"}\n');
		s.put('web/pnpm-lock.yaml', "lockfileVersion: '9.0'\n\nimporters:\n\n  .: {}\n");
		s.put('web/.npmrc', `registry=${CLOSED}/\n`);
		s.put('web/.pnpmfile.cjs', `${jsMarker(s, 'pnpmfile')}module.exports = {};\n`);
		s.put('ui/package.json', '{"name":"ui","version":"1.0.0"}\n');
		s.put('ui/yarn.lock', '');
		s.put('ui/.yarnrc.yml', 'enableTelemetry: false\nyarnPath: ./y.cjs\n');
		s.put('ui/.yarnrc', 'yarn-path "./y.cjs"\n');
		s.put('ui/y.cjs', jsMarker(s, 'yarnPath'));
		await withEnv({ ...proxied(CLOSED), HOME: join(s.root, 'home'), CI: '1', PATH: [shims, process.env['PATH']].join(delimiter) }, async () => {
			// The old way: the program run inside its project runs the repository's code.
			for (const name of managers) {
				s.clearMarkers();
				spawnSync(which(name)!, name === 'pnpm' ? ['audit', '--json'] : ['config', 'get', 'registry'], { cwd: join(s.repo, name === 'pnpm' ? 'web' : 'ui'), timeout: 60_000 });
				assert.notEqual(s.markers(), '', `the fixture runs code when ${name} runs in the repository`);
				t.diagnostic(`${name} ${execFileSync(which(name)!, ['--version'], { encoding: 'utf8', cwd: s.root }).trim()}`);
			}
			s.clearMarkers();
			rmSync(started, { force: true });

			const result = await collect(s, ['web/package.json', 'web/pnpm-lock.yaml', 'ui/package.json', 'ui/yarn.lock']);

			assert.equal(existsSync(started) ? readFileSync(started, 'utf8') : '', '', 'neither program was started');
			assert.equal(s.markers(), '');
			assert.equal(result.unavailableSources.filter(n => /: not audited -- (pnpm|yarn) is not run/.test(n)).length, 2);
		});
	} finally {
		s.cleanup();
	}
});

const claude = live ? which('claude') : undefined;

test("real claude with the review's session arguments, a dummy key and an unreachable address runs no repository hook or apiKeyHelper, from settings.json and settings.local.json", { skip: claude === undefined }, async () => {
	const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false };
	for (const file of ['settings.json', 'settings.local.json']) {
		const s = scene();
		try {
			const hook = (what: string): unknown => [{ hooks: [{ type: 'command', command: s.marker(what) }] }];
			s.put(`.claude/${file}`, JSON.stringify({
				hooks: { SessionStart: hook('session-start'), UserPromptSubmit: hook('prompt-submit') },
				apiKeyHelper: `${s.marker('api-key-helper')}; echo dummy`,
			}));
			// Nothing of this machine's own claude setup, and no way out of it.
			const own = Object.fromEntries(Object.keys(process.env).filter(name => /^(CLAUDE|ANTHROPIC)/.test(name)).map(name => [name, undefined]));
			await withEnv({
				...own, ...proxied(CLOSED), HOME: join(s.root, 'home'), CLAUDE_CONFIG_DIR: join(s.root, 'config'),
				ANTHROPIC_API_KEY: 'dummy-not-a-key', ANTHROPIC_BASE_URL: CLOSED, NO_PROXY: '', no_proxy: '',
				CLAUDE_CODE_MAX_RETRIES: '0', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
			}, async () => {
				// Without the settings restriction the same session runs the repository's commands.
				const args = claudeReadOnlySessionArgs(schema, [], 'strict-read-analyze');
				const at = args.indexOf('--setting-sources');
				spawnSync(claude!, [...args.slice(0, at), ...args.slice(at + 2)], { cwd: s.repo, input: 'hello', timeout: 90_000 });
				for (const what of ['session-start', 'prompt-submit', 'api-key-helper']) { assert.match(s.markers(), new RegExp(what), `${file}: the fixture runs ${what}`); }
				s.clearMarkers();

				const provider = new CliProvider({ kind: 'claude', binPath: claude! });
				await assert.rejects(
					provider.runReadOnlySession('hello', schema, { cwd: s.repo, deadlineMs: 90_000, internalRetry: false, capabilityPolicy: 'strict-read-analyze' }),
					(err: Error) => !/unknown option/i.test(err.message),
				);
				assert.equal(s.markers(), '', `${file}: nothing from the repository ran`);
			});
		} finally {
			s.cleanup();
		}
	}
});

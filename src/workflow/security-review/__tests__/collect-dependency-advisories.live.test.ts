/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic add-dedicated-security-reviews, s2/t6: collectDependencyAdvisories,
 * live test against the real pip-audit CLI (gated by INSRC_LIVE_TESTS=1, skipped
 * when pip-audit is not installed).
 *
 * A poetry project locks one plain PyPI package and one private git dependency.
 * The private one is excluded from the generated requirements, and pip-audit is
 * told never to invoke pip (--no-deps --disable-pip), so it can neither install
 * the listed package nor resolve the excluded one back in. With --no-deps alone
 * it could do both, and a package's build code ran
 * (ISSUE-4070496962fd438d).
 *
 * pip-audit's only way out is a stand-in proxy on this machine that refuses every
 * request, so nothing is sent outside it.
 *
 * Run: INSRC_LIVE_TESTS=1 npx tsx --test src/workflow/security-review/__tests__/collect-dependency-advisories.live.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { registerGitTools } from '../../../daemon/tools/builtins/git/index.js';
import { registerPkgTools } from '../../../daemon/tools/builtins/pkg/index.js';
import { collectDependencyAdvisories } from '../collect-dependency-advisories.js';
import { _setContentIdentityDepsForTests } from '../content-identity.js';

// computeContentIdentity (called by collectDependencyAdvisories) resolves HEAD
// through the shared executeTool dispatcher (git_rev_parse), and the audit runs
// the real pkg_audit tool through it -- both must be registered.
registerGitTools();
registerPkgTools();

const found = spawnSync('sh', ['-c', 'command -v pip-audit'], { encoding: 'utf8' });
const pipAudit = process.env['INSRC_LIVE_TESTS'] === '1' && process.platform !== 'win32' && found.status === 0 ? found.stdout.trim() : undefined;

test('collectDependencyAdvisories against a real poetry project: pip-audit is given the exact PyPI pin alone, never invokes pip, and the excluded private dependency is only ever recorded as not audited', { skip: pipAudit === undefined }, async () => {
	const root = mkdtempSync(join(tmpdir(), 'insrc-collect-advisories-live-'));
	const repo = join(root, 'repo');
	const shims = join(root, 'shims');
	const calls = join(root, 'calls');
	mkdirSync(repo);
	mkdirSync(shims);
	const proxy = createServer((_request, response) => { response.statusCode = 502; response.end(); });
	proxy.on('connect', (_request, socket) => { socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); });
	const before = { ...process.env };
	try {
		await new Promise<void>(done => proxy.listen(0, '127.0.0.1', done));
		const address = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;
		execFileSync('git', ['init', '-q'], { cwd: repo });
		writeFileSync(join(repo, 'poetry.lock'), [
			'[[package]]', 'name = "fakepkg"', 'version = "1.0"', '',
			'[[package]]', 'name = "privatelib"', 'version = "1.0"', '[package.source]', 'type = "git"', 'url = "https://git.example/privatelib.git"', '',
		].join('\n'));
		execFileSync('git', ['add', '.'], { cwd: repo });
		execFileSync('git', ['-c', 'user.email=test@example.com', '-c', 'user.name=test', 'commit', '-q', '-m', 'init'], { cwd: repo });
		// Records the command and the requirements it was given, then is the real pip-audit.
		writeFileSync(join(shims, 'pip-audit'), `#!/bin/sh\necho "$@" >> '${calls}'\ncat "$4" >> '${calls}'\nexec '${pipAudit!}' "$@"\n`);
		chmodSync(join(shims, 'pip-audit'), 0o755);
		const userBase = execFileSync('python3', ['-m', 'site', '--user-base'], { encoding: 'utf8' }).trim();
		Object.assign(process.env, {
			PATH: [shims, process.env['PATH']].join(delimiter), HTTP_PROXY: address, HTTPS_PROXY: address, http_proxy: address, https_proxy: address,
			NO_PROXY: '', no_proxy: '', PIP_NO_INDEX: '1', PYTHONUSERBASE: userBase, HOME: join(root, 'home'), XDG_CACHE_HOME: join(root, 'cache'),
		});
		_setContentIdentityDepsForTests(async candidate => candidate === repo);

		const result = await collectDependencyAdvisories(repo, { entries: [{ path: 'poetry.lock' }] });

		const recorded = existsSync(calls) ? readFileSync(calls, 'utf8').trim().split('\n') : [];
		assert.match(recorded[0] ?? '', /^-f json -r \S+\/requirements\.txt --no-deps --disable-pip$/);
		assert.deepEqual(recorded.slice(1), ['fakepkg==1.0']);
		assert.ok(result.unresolvedDependencies.some(d => d.startsWith('poetry in .: privatelib: non-standard source')), JSON.stringify(result.unresolvedDependencies));
		assert.equal([...result.queriedCoordinates, ...result.matches.map(m => m.coordinate)].some(c => c.includes('privatelib')), false);
		assert.ok(result.unavailableSources.some(s => s.startsWith('poetry in .: ')), JSON.stringify(result.unavailableSources));
		assert.equal(result.perManagerMode.find(e => e.manager === 'poetry')?.mode, 'manifest-scoped');
	} finally {
		for (const name of Object.keys(process.env)) { if (!(name in before)) { delete process.env[name]; } }
		Object.assign(process.env, before);
		_setContentIdentityDepsForTests();
		proxy.close();
		rmSync(root, { recursive: true, force: true });
	}
});

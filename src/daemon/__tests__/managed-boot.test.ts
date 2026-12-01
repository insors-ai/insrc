import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import type { ChildProcess } from 'node:child_process';
import { authorizeLiveAdmission, openLiveAdmission } from '../../installer/live-admission.js';
import type { LaunchAdmission } from '../../installer/peer-contracts.js';
import { privateRuntimeEnvironment, runtimeStorePaths } from '../../installer/runtime-policy.js';
import { managerFixture } from '../../installer/__tests__/_manager-fixture.js';
import { installedControlFixture } from '../../installer/__tests__/_installed-control-fixture.js';
import { spawnFixture, stopOwnedChildren } from '../tools/__tests__/_proc.js';

const out = fileURLToPath(new URL('../../../out/', import.meta.url));
const loader = fileURLToPath(new URL('./fixtures/managed-boot-dependencies.mjs', import.meta.url));

test('installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application', { timeout: 120_000 }, async () => {
	const f = await managerFixture();
	const children: ChildProcess[] = [];
	try {
		const entry = join(f.old.directory, f.old.manifest.daemonEntry);
		cpSync(out, join(f.old.directory, 'out'), { recursive: true });
		const runtime = await installedControlFixture(f.location, f.target, f.old, f.capture);
		// Share workspace dependencies in this controlled fixture, after creating
		// the receipt. The original fixture owner removes only the recorded link.
		const fixtureDependencies = join(f.old.directory, 'node_modules');
		assert.ok(f.capture);
		symlinkSync(fileURLToPath(new URL('../../../node_modules', import.meta.url)), fixtureDependencies, 'junction');
		f.capture.allowFixtureSymlink(fixtureDependencies);
		const grantPath = join(f.home, 'fixture-final-grant');
		const tracePath = join(f.home, 'fixture-boot-trace');
		const trapPath = join(f.home, 'fixture-fallback-used');
		const commands = join(f.home, 'fixture-path');
		const fallbackNode = join(f.old.directory, 'tools/node/bin/node');
		mkdirSync(commands);
		mkdirSync(dirname(fallbackNode), { recursive: true });
		for (const executable of [fallbackNode, ...['node', 'npm', 'npx', 'git', 'make'].map(name => join(commands, name))]) {
			writeFileSync(executable, '#!/bin/sh\nprintf "%s\\n" "$0" > "$INSRC_BOOT_TEST_TRAP"\nexit 99\n', { mode: 0o755 });
		}
		const admission: LaunchAdmission = {
			schemaVersion: 1, purpose: 'activation', installationId: 'fixture', operationId: 'boot',
			candidateReleaseId: f.old.releaseId, candidateInventorySha256: f.old.inventorySha256,
			sessionId: 'session', childInstanceId: 'instance', completionNonce: 'a'.repeat(64),
			ownerNonce: 'b'.repeat(64), controllerRevision: 1,
			receiptPath: join(f.home, 'install/receipts/boot/session.json'),
		};
		async function launch(options: { entry?: string; home?: string; node?: string; admit?: boolean; revoke?: boolean; wrongInventory?: boolean }) {
			rmSync(grantPath, { force: true });
			rmSync(tracePath, { force: true });
			let barriersAfterSpawn: number | undefined;
			const owner = options.admit ? await openLiveAdmission(f.location, admission, () => {
				if (barriersAfterSpawn !== undefined && ++barriersAfterSpawn === 2) {
					writeFileSync(grantPath, admission.sessionId, { flag: 'wx' });
				}
			}) : undefined;
			try {
				if (owner) await authorizeLiveAdmission(f.location, admission, owner.reference, 'spawn');
				barriersAfterSpawn = 0;
				if (options.revoke) await owner?.close();
				const child = spawnFixture(options.node ?? runtime.node, ['--import', loader, options.entry ?? entry], {
					stdio: owner ? ['ignore', 'pipe', 'pipe', 'ipc'] : ['ignore', 'pipe', 'pipe'],
					env: privateRuntimeEnvironment({ ...process.env, PATH: commands, INSRC_MODE: 'probe-worker', INSRC_HOME: options.home ?? f.home,
						INSRC_BOOT_TEST_GRANT: grantPath, INSRC_BOOT_TEST_TRACE: tracePath, INSRC_BOOT_TEST_TRAP: trapPath }),
				});
				children.push(child);
				f.capture?.trackChild(child);
				const closed = once(child, 'close');
				let stdout = '', stderr = '';
				child.stdout!.on('data', data => { stdout += data.toString(); });
				child.stderr!.on('data', data => { stderr += data.toString(); });
				if (owner) child.send({
					protocolVersion: 1, installationId: 'fixture', target: f.target,
					admission: options.wrongInventory ? { ...admission, candidateInventorySha256: 'c'.repeat(64) } : admission,
					reference: owner.reference,
				});
				const [code, signal] = await closed;
				return { code, signal, stdout, stderr };
			} finally { await owner?.close(); }
		}
		for (const [options, error] of [
			[{}, 'managed-boot-invalid'],
			[{ entry: join(out, 'daemon/index.js') }, 'managed-boot-invalid'],
			[{ admit: true, home: join(f.home, 'wrong') }, 'managed-boot-invalid'],
			[{ admit: true, wrongInventory: true }, 'managed-boot-invalid'],
			[{ admit: true, node: process.execPath }, 'runtime-invalid'],
			[{ admit: true, revoke: true }, 'admission-unavailable'],
		] as const) {
			const outcome = await launch(options);
			assert.equal(outcome.code, 1, outcome.stderr);
			assert.equal(outcome.stdout, '');
			assert.match(outcome.stderr, new RegExp(error));
			assert.equal(existsSync(tracePath), false);
			assert.throws(() => lstatSync(join(f.home, 'install', 'daemon-data.lock')), { code: 'ENOENT' });
		}
		const success = await launch({ admit: true });
		assert.equal(success.code, 0, success.stderr);
		assert.deepEqual(JSON.parse(success.stdout), {
			identity: { instanceId: 'instance', installationId: 'fixture', releaseId: f.old.releaseId, protocolVersion: 1, state: 'ready' },
			endpoint: f.location.daemonEndpoint,
			sessionId: admission.sessionId, completionNonce: admission.completionNonce, candidateInventorySha256: admission.candidateInventorySha256,
		});
		const ordered = readFileSync(tracePath, 'utf8').trim().split('\n');
		assert.ok(ordered.includes('paths'));
		assert.ok(ordered.includes('graph'));
		assert.ok(ordered.includes('native-store'));
		assert.deepEqual(ordered.slice(-1), ['declare-live-store-owner']);
		const root = runtimeStorePaths(f.home, runtime.identity).root;
		const retained = join(dirname(root), 'fixture-retained-runtime');
		renameSync(root, retained);
		try {
			const missing = await launch({ admit: true, node: join(retained, 'distribution', runtime.identity.relativeExecutable) });
			assert.equal(missing.code, 1, missing.stderr);
			assert.equal(missing.stdout, '');
			assert.match(missing.stderr, /runtime-invalid/);
			assert.equal(existsSync(tracePath), false);
		} finally { renameSync(retained, root); }
		assert.equal(existsSync(trapPath), false);
	} finally {
		await stopOwnedChildren(children);
		await f.cleanup();
	}
});

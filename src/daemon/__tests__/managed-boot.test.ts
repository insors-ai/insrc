import assert from 'node:assert/strict';
import { once } from 'node:events';
import { copyFileSync, cpSync, lstatSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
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
		mkdirSync(dirname(entry), { recursive: true });
		mkdirSync(join(f.old.directory, 'out/shared'), { recursive: true });
		copyFileSync(join(out, 'daemon/index.js'), entry);
		copyFileSync(join(out, 'daemon/managed-boot.js'), join(dirname(entry), 'managed-boot.js'));
		copyFileSync(join(out, 'shared/paths.js'), join(f.old.directory, 'out/shared/paths.js'));
		cpSync(join(out, 'installer'), join(f.old.directory, 'out/installer'), { recursive: true });
		writeFileSync(join(dirname(entry), 'application.js'), `
import { PATHS } from '../shared/paths.js';
export function startDaemon(boot) {
  boot.lease.assertHeldFor(boot.location);
  if (PATHS.insrc !== boot.location.home) throw new Error('Application captured the wrong home');
  process.stdout.write(JSON.stringify({ home: PATHS.insrc, instance: boot.admission.childInstanceId }));
}`);
		const runtime = await installedControlFixture(f.location, f.target, f.old, f.capture);
		const admission: LaunchAdmission = {
			schemaVersion: 1, purpose: 'activation', installationId: 'fixture', operationId: 'boot',
			candidateReleaseId: f.old.releaseId, candidateInventorySha256: f.old.inventorySha256,
			sessionId: 'session', childInstanceId: 'instance', completionNonce: 'a'.repeat(64),
			ownerNonce: 'b'.repeat(64), controllerRevision: 1,
			receiptPath: join(f.home, 'install/receipts/boot/session.json'),
		};
		async function launch(options: { entry?: string; home?: string; node?: string; admit?: boolean; revoke?: boolean; wrongInventory?: boolean }) {
			const owner = options.admit ? await openLiveAdmission(f.location, admission, () => {}) : undefined;
			try {
				if (owner) await authorizeLiveAdmission(f.location, admission, owner.reference, 'spawn');
				if (options.revoke) await owner?.close();
				const child = spawnFixture(options.node ?? runtime.node, ['--import', loader, options.entry ?? entry], {
					stdio: owner ? ['ignore', 'pipe', 'pipe', 'ipc'] : ['ignore', 'pipe', 'pipe'],
					env: privateRuntimeEnvironment({ ...process.env, INSRC_HOME: options.home ?? f.home }),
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
			assert.throws(() => lstatSync(join(f.home, 'install', 'daemon-data.lock')), { code: 'ENOENT' });
		}
		const success = await launch({ admit: true });
		assert.equal(success.code, 0, success.stderr);
		assert.deepEqual(JSON.parse(success.stdout), { home: f.home, instance: 'instance' });
		const root = runtimeStorePaths(f.home, runtime.identity).root;
		const retained = join(dirname(root), 'fixture-retained-runtime');
		renameSync(root, retained);
		try {
			const missing = await launch({ admit: true, node: join(retained, 'distribution', runtime.identity.relativeExecutable) });
			assert.equal(missing.code, 1, missing.stderr);
			assert.equal(missing.stdout, '');
			assert.match(missing.stderr, /runtime-invalid/);
		} finally { renameSync(retained, root); }
	} finally {
		await stopOwnedChildren(children);
		await f.cleanup();
	}
});

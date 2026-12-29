import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import type { ChildProcess } from 'node:child_process';
import { authorizeLiveAdmission, openLiveAdmission } from '../../installer/live-admission.js';
import { probeDataLease } from '../../installer/daemon-data-lease.js';
import { readDaemonIdentity } from '../../installer/daemon-identity-record.js';
import type { LaunchAdmission } from '../../installer/peer-contracts.js';
import { privateRuntimeEnvironment, runtimeStorePaths } from '../../installer/runtime-policy.js';
import { managerFixture } from '../../installer/__tests__/_manager-fixture.js';
import { installedControlFixture } from '../../installer/__tests__/_installed-control-fixture.js';
import { ownedRuntimeHome } from '../../installer/__tests__/_owned-runtime-home.js';
import { qualificationDeliveryLock, qualificationDeliverySocket, qualificationSocketIdentity } from '../../installer/qualification-delivery.js';
import { controlBinding } from '../../installer/native.js';
import { openInstallerPrivateDelivery } from '../../../scripts/installer-private-delivery.mjs';
import { spawnFixture, stopOwnedChildren } from '../tools/__tests__/_proc.js';

const out = fileURLToPath(new URL('../../../out/', import.meta.url));
const loader = fileURLToPath(new URL('./fixtures/managed-boot-dependencies.mjs', import.meta.url));

test('installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application', { timeout: 240_000 }, async t => {
	const capture = await ownedRuntimeHome('mb-', { parent: process.platform === 'darwin' ? '/tmp' : undefined });
	const home = join(capture.root, 'home'), scratch = join(capture.root, 'scratch');
	const children: ChildProcess[] = [];
	try {
		mkdirSync(home, { mode: 0o700 });
		mkdirSync(scratch, { mode: 0o700 });
		const f = await managerFixture(home, true);
		const entry = join(f.old.directory, f.old.manifest.daemonEntry);
		cpSync(out, join(f.old.directory, 'out'), { recursive: true });
		const runtime = await installedControlFixture(f.location, f.target, f.old, capture);
		// Share workspace dependencies in this controlled fixture, after creating
		// the receipt. The original fixture owner removes only the recorded link.
		const fixtureDependencies = join(f.old.directory, 'node_modules');
		symlinkSync(fileURLToPath(new URL('../../../node_modules', import.meta.url)), fixtureDependencies, 'junction');
		capture.allowFixtureSymlink(fixtureDependencies);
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
		const activation: LaunchAdmission = {
			schemaVersion: 1, purpose: 'activation', installationId: 'fixture', operationId: 'boot',
			candidateReleaseId: f.old.releaseId, candidateInventorySha256: f.old.inventorySha256,
			sessionId: 'session', childInstanceId: 'instance', completionNonce: 'a'.repeat(64),
			ownerNonce: 'b'.repeat(64), controllerRevision: 1,
			receiptPath: join(f.home, 'install/receipts/boot/session.json'),
		};
		async function launch(options: {
			entry?: string; home?: string; node?: string; admit?: boolean; revoke?: boolean; wrongInventory?: boolean;
			hint?: string; mode?: 'source' | 'migration';
		}) {
			const admission: LaunchAdmission = options.mode === 'migration' ? { ...activation, purpose: 'migration' } : activation;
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
						INSRC_BOOT_TEST_GRANT: grantPath, INSRC_BOOT_TEST_TRACE: tracePath, INSRC_BOOT_TEST_TRAP: trapPath,
						INSRC_BOOT_TEST_MODE: options.mode, INSRC_QUALIFICATION_PROFILE: 'slow-vm', INSRC_EXACT_QUALIFICATION: options.hint }),
				});
				children.push(child);
				capture.trackChild(child);
				const closed = once(child, 'close');
				const messages: unknown[] = [];
				child.on('message', message => messages.push(message));
				let stdout = '', stderr = '';
				child.stdout!.on('data', data => { stdout += data.toString(); });
				child.stderr!.on('data', data => { stderr += data.toString(); });
				if (owner) child.send({
					protocolVersion: 1, installationId: 'fixture', target: f.target,
					admission: options.wrongInventory ? { ...admission, candidateInventorySha256: 'c'.repeat(64) } : admission,
					reference: owner.reference,
				});
				const [code, signal] = await closed;
				return { code, signal, stdout, stderr, pid: child.pid, messages };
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
		assert.deepEqual(JSON.parse(success.stdout), { profile: 'normal', admitted: false, ready: {
			identity: { instanceId: 'instance', installationId: 'fixture', releaseId: f.old.releaseId, protocolVersion: 1, state: 'ready' },
			endpoint: f.location.daemonEndpoint,
			sessionId: activation.sessionId, completionNonce: activation.completionNonce, candidateInventorySha256: activation.candidateInventorySha256,
		} });
		const ordered = readFileSync(tracePath, 'utf8').trim().split('\n');
		assert.ok(ordered.includes('paths'));
		assert.ok(ordered.includes('graph'));
		assert.ok(ordered.includes('native-store'));
		assert.deepEqual(ordered.slice(-1), ['declare-live-store-owner']);
		const scope = { target: f.target, home, scratch, installationId: f.location.installationId,
			scenarioId: 'install-upgrade', mode: 'bundle', surface: 'manual', runId: 'phase', coordinatorRunId: 'coordinator',
			actorNonce: 'a'.repeat(64), candidateSha256: 'b'.repeat(64) };
		await t.test('Only a verified installed activation with the current private owner admits the fixed timing profile', {
			skip: process.platform === 'win32',
		}, async timingTest => {
			let lastHint: string | undefined;
			for (const timingProfile of ['normal', 'slow-vm']) {
				let current = true, checkingBoot = false;
				const broker = await openInstallerPrivateDelivery({ root: capture.root, scope, timingProfile, assets: new Map(), descriptors: {},
					timingReleases: { predecessor: f.old.releaseId },
					assertOwner() {
						assert.ok(current);
						if (checkingBoot) {
							assert.ok(['absent', 'released'].includes(probeDataLease(f.location)));
							assert.equal(existsSync(tracePath), false);
						}
					},
				});
				lastHint = broker.hint;
				try {
					checkingBoot = true;
					const verified = await launch({ admit: true, hint: broker.hint });
					checkingBoot = false;
					assert.equal(verified.code, 0, verified.stderr);
					const observed = JSON.parse(verified.stdout);
					assert.equal(observed.profile, timingProfile);
					assert.equal(observed.admitted, timingProfile === 'slow-vm');
					if (timingProfile === 'slow-vm') {
						await timingTest.test('The selected installed daemon reports its effective timing at readiness', () => {
							assert.equal(observed.ready.identity.instanceId, activation.childInstanceId);
							assert.deepEqual(readDaemonIdentity(f.location)?.ready, observed.ready);
							assert.ok(Number.isSafeInteger(verified.pid));
							assert.deepEqual(verified.messages, [{ kind: 'ready', evidence: observed.ready, qualificationTiming: {
								pid: verified.pid, profile: 'slow-vm', verificationMs: 480_000, shutdownMs: 480_000,
							} }]);
						});
					} else assert.deepEqual(verified.messages, [{ kind: 'ready', evidence: observed.ready }]);
					assert.deepEqual((await broker.observe()).timing, [{ role: 'daemon', endpoint: 'predecessor', profile: timingProfile }]);
					current = false;
					const denied = await launch({ admit: true, hint: broker.hint });
					assert.equal(denied.code, 1, denied.stderr);
					assert.match(denied.stderr, /admission-unavailable/);
					assert.equal(existsSync(tracePath), false);
					assert.equal(probeDataLease(f.location), 'released');
				} finally { await broker.close(); }
			}
			assert.ok(lastHint);
			const displaced = join(capture.root, 'displaced-scratch');
			renameSync(scratch, displaced);
			try {
				const stale = await launch({ admit: true, hint: lastHint });
				assert.equal(stale.code, 1, stale.stderr);
				assert.match(stale.stderr, /^admission-unavailable:/m);
				assert.equal(existsSync(tracePath), false);
				assert.equal(probeDataLease(f.location), 'released');
			} finally { renameSync(displaced, scratch); }
			const endpoint = join(capture.root, qualificationDeliverySocket);
			let interruptedRequests = 0;
			let closeOwnerBeforeReply: (() => void) | undefined;
			const interrupted = createServer((_request, response) => {
				interruptedRequests++;
				response.writeHead(200, { 'content-type': 'text/plain', 'content-length': 7 });
				if (closeOwnerBeforeReply) {
					closeOwnerBeforeReply();
					response.end('slow-vm');
					return;
				}
				response.write('slow-', () => response.destroy());
			});
			const listening = once(interrupted, 'listening');
			interrupted.listen(endpoint);
			await listening;
			try {
				chmodSync(endpoint, 0o600);
				const replaced = await launch({ admit: true, hint: lastHint });
				assert.equal(replaced.code, 1, replaced.stderr);
				assert.match(replaced.stderr, /^admission-unavailable:/m);
				assert.equal(interruptedRequests, 0);
				assert.equal(existsSync(tracePath), false);
				assert.equal(probeDataLease(f.location), 'released');
				const interruptHint = JSON.stringify({ ...JSON.parse(lastHint), daemonSocketIdentity: qualificationSocketIdentity(endpoint) });
				const unlocked = await launch({ admit: true, hint: interruptHint });
				assert.equal(unlocked.code, 1, unlocked.stderr);
				assert.match(unlocked.stderr, /^admission-unavailable:/m);
				assert.equal(interruptedRequests, 0);
				const binding = controlBinding();
				const owner = binding.acquire(join(capture.root, qualificationDeliveryLock));
				let ownerClosed = false;
				try {
					const truncated = await launch({ admit: true, hint: interruptHint });
					assert.equal(truncated.code, 1, truncated.stderr);
					assert.match(truncated.stderr, /^admission-unavailable:/m);
					assert.equal(interruptedRequests, 1);
					assert.equal(existsSync(tracePath), false);
					assert.equal(probeDataLease(f.location), 'released');
					closeOwnerBeforeReply = () => { binding.close(owner); ownerClosed = true; };
					const releasedDuringReply = await launch({ admit: true, hint: interruptHint });
					assert.equal(releasedDuringReply.code, 1, releasedDuringReply.stderr);
					assert.match(releasedDuringReply.stderr, /^admission-unavailable:/m);
					assert.equal(interruptedRequests, 2);
					assert.equal(existsSync(tracePath), false);
					assert.equal(probeDataLease(f.location), 'released');
				} finally { if (!ownerClosed) binding.close(owner); }
			} finally { await new Promise<void>((resolve, reject) => interrupted.close(error => error ? reject(error) : resolve())); }
		});
		await t.test('Normal unmanaged and migration paths cannot infer private timing from the ambient selector', async () => {
			const unmanaged = await launch({ mode: 'source', entry: join(out, 'daemon/index.js'), home: join(home, 'source') });
			assert.equal(unmanaged.code, 0, unmanaged.stderr);
			assert.deepEqual(JSON.parse(unmanaged.stdout), { profile: 'normal', admitted: false });
			const migration = await launch({ admit: true, mode: 'migration', hint: 'unavailable' });
			assert.equal(migration.code, 0, migration.stderr);
			assert.deepEqual(JSON.parse(migration.stdout), { profile: 'normal', admitted: false });
		});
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
		await capture.cleanup();
	}
});

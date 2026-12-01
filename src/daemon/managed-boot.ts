/** Pre-application boot. Keep dependencies independent of shared paths and application stores. */
import { lstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { InstallerError, MAX_CONTROL_BYTES } from '../installer/contracts.js';
import type { InstallationLocation } from '../installer/contracts.js';
import { DaemonDataLease } from '../installer/daemon-data-lease.js';
import { parseLaunchAdmission, parseReadyEvidence } from '../installer/lifecycle-evidence.js';
import { authorizeLiveAdmission, authorizeStoreAdmission } from '../installer/live-admission.js';
import type { LiveAdmissionReference } from '../installer/live-admission.js';
import { assertPrivateLifecycleRoot } from '../installer/lifecycle-root.js';
import { normalizeHome, resolveInstallationLocation } from '../installer/location.js';
import { controlBinding } from '../installer/native.js';
import { parseInstaller } from '../installer/schemas.js';
import type { LaunchAdmission, ReadyEvidence } from '../installer/peer-contracts.js';

export interface ManagedDaemonBoot {
	readonly location: InstallationLocation;
	readonly admission: LaunchAdmission;
	readonly lease: DaemonDataLease;
}

export function managedReadyEvidence(boot: ManagedDaemonBoot): ReadyEvidence {
	const { location, admission, lease } = boot;
	lease.assertHeldFor(location);
	return parseReadyEvidence({
		identity: {
			protocolVersion: 1, state: 'ready', installationId: location.installationId,
			instanceId: admission.childInstanceId, releaseId: admission.candidateReleaseId,
		},
		endpoint: location.daemonEndpoint,
		sessionId: admission.sessionId,
		completionNonce: admission.completionNonce,
		candidateInventorySha256: admission.candidateInventorySha256,
	}, location, admission);
}

const invalid = () => new InstallerError('managed-boot-invalid', 'Managed daemon startup requires the exact installed release, home and live launch admission');

function present(path: string): boolean {
	try { lstatSync(path); return true; }
	catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
		throw error;
	}
}

function readLaunchFrame(): Promise<Record<string, unknown>> {
	if (!process.connected || typeof process.send !== 'function') throw invalid();
	return new Promise((resolve, reject) => {
		const timer = setTimeout(disconnected, 5_000);
		function cleanup(): void {
			clearTimeout(timer);
			process.off('disconnect', disconnected);
			process.off('message', received);
		}
		function disconnected(): void { cleanup(); reject(invalid()); }
		function received(input: unknown): void {
			cleanup();
			if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 5
				|| !['protocolVersion', 'installationId', 'target', 'admission', 'reference'].every(key => Object.hasOwn(input, key))
				|| Buffer.byteLength(JSON.stringify(input)) > MAX_CONTROL_BYTES) {
				reject(invalid());
				return;
			}
			resolve(input as Record<string, unknown>);
		}
		process.once('disconnect', disconnected);
		process.once('message', received);
	});
}

export async function prepareDaemonBoot(entry: string): Promise<ManagedDaemonBoot | undefined> {
	const release = dirname(dirname(dirname(entry)));
	const installedEntry = basename(dirname(release)) === 'releases'
		|| present(join(release, '.release.json')) || present(join(release, '.dev-release.json'));
	const suppliedHome = process.env['INSRC_HOME'];
	if (!installedEntry) {
		// Preserve source/dev startup while refusing use of a managed data home
		// through a checkout or a copied application entry.
		const home = suppliedHome ?? join(homedir(), '.insrc');
		if (['enrollment.json', 'controller.json', 'daemon-data.lock'].some(name => present(join(home, 'install', name)))) {
			throw invalid();
		}
		return undefined;
	}
	if (suppliedHome === undefined) throw invalid();
	const frame = await readLaunchFrame();
	const installationId = frame['installationId'];
	const target = parseInstaller('target', frame['target']);
	if (frame['protocolVersion'] !== 1 || typeof installationId !== 'string'
		|| target.os !== process.platform || target.arch !== process.arch) throw invalid();
	const location = resolveInstallationLocation(installationId, {
		home: suppliedHome, os: target.os,
		...(target.os === 'win32' ? { userSid: controlBinding().userSid() } : {}),
	});
	if (suppliedHome !== normalizeHome(suppliedHome, target.os)
		|| release !== join(location.home, 'releases', basename(release))) throw invalid();
	assertPrivateLifecycleRoot(location);
	const input = frame['admission'] as LaunchAdmission;
	const admission = parseLaunchAdmission(input, location, input);
	if (basename(release) !== admission.candidateReleaseId) throw invalid();
	const { resolveInstalledControl } = await import('../installer/installed-receipt.js');
	const { assertRuntimeBinding } = await import('../installer/runtime-binding.js');
	const { candidate, runtime } = await resolveInstalledControl(location, admission.candidateReleaseId, target);
	if (candidate.directory !== release || join(release, candidate.manifest.daemonEntry) !== entry
		|| candidate.inventorySha256 !== admission.candidateInventorySha256) throw invalid();
	assertRuntimeBinding(location, runtime);
	const reference = frame['reference'] as LiveAdmissionReference;
	await authorizeLiveAdmission(location, admission, reference, 'lease');
	const lease = DaemonDataLease.acquire(location);
	await authorizeStoreAdmission(location, admission, reference, lease);
	return { location, admission, lease };
}

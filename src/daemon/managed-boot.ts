/** Pre-application boot. Keep dependencies independent of shared paths and application stores. */
import { lstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { PreparedCandidate } from '../installer/bundle.js';
import { InstallerError } from '../installer/contracts.js';
import type { InstallationLocation } from '../installer/contracts.js';
import { DaemonDataLease } from '../installer/daemon-data-lease.js';
import { authorizeLiveAdmission, authorizeStoreAdmission } from '../installer/live-admission.js';
import { parseReadyEvidence } from '../installer/lifecycle-evidence.js';
import type { LaunchAdmission, ReadyEvidence } from '../installer/peer-contracts.js';
import { admitOwnedQualificationTiming } from '../installer/qualification-delivery.js';
import { operationTimeBudgets } from '../installer/operation-time-budgets.mjs';

export interface ManagedDaemonBoot {
	readonly location: InstallationLocation;
	readonly admission: LaunchAdmission;
	readonly lease: DaemonDataLease;
	readonly qualificationTimingAdmitted?: true;
	readonly migrationModule?: string;
}

const migrationBoots = new WeakMap<ManagedDaemonBoot, PreparedCandidate>();

/** Only the completed S4 store barrier grants this in-process, one-use capability. */
export function takeMigrationCandidate(boot: ManagedDaemonBoot): PreparedCandidate {
	const candidate = migrationBoots.get(boot);
	if (!candidate || boot.admission.purpose !== 'migration') {
		throw new InstallerError('migration-admission-invalid', 'Migration requires the admitted candidate and its native data lease');
	}
	migrationBoots.delete(boot);
	boot.lease.assertHeldFor(boot.location);
	return candidate;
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

function managedReadyFrame(boot: ManagedDaemonBoot, evidence: ReadyEvidence) {
	const frame = { kind: 'ready' as const, evidence };
	if (!boot.qualificationTimingAdmitted) return frame;
	const policy = operationTimeBudgets();
	return { ...frame, qualificationTiming: {
		profile: policy.profile, pid: process.pid, verificationMs: policy.runtime.verificationMs, shutdownMs: policy.lifecycle.shutdownMs,
	} };
}

export function sendManagedReadiness(boot: ManagedDaemonBoot, evidence: ReadyEvidence, onError: (error: Error) => void): void {
	if (process.connected) process.send?.(managedReadyFrame(boot, evidence), error => {
		if (error) onError(error);
	});
}

function present(path: string): boolean {
	try { lstatSync(path); return true; }
	catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
		throw error;
	}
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
			throw new InstallerError('managed-boot-invalid', 'Managed daemon startup requires the installed application entry');
		}
		return undefined;
	}
	const { readInstalledLaunch } = await import('../installer/managed-launch.js');
	const { location, target, admission, reference, migrationModule, migrationCandidate } = await readInstalledLaunch(entry, 'daemon');
	await authorizeLiveAdmission(location, admission, reference, 'lease');
	const qualificationTimingAdmitted = admission.purpose === 'activation'
		&& await admitOwnedQualificationTiming(location.home, target, location.installationId, 'daemon', {
			releaseId: admission.candidateReleaseId, instanceId: admission.childInstanceId,
			sessionId: admission.sessionId, operationId: admission.operationId, pid: process.pid,
		});
	const lease = DaemonDataLease.acquire(location);
	await authorizeStoreAdmission(location, admission, reference, lease);
	const boot = Object.freeze({ location, admission, lease,
		...(qualificationTimingAdmitted ? { qualificationTimingAdmitted: true as const } : {}),
		...(migrationModule ? { migrationModule } : {}),
	});
	if (migrationCandidate) migrationBoots.set(boot, migrationCandidate);
	return boot;
}

/** Private startup frame shared by the wrapper and its exact child. */
import { basename, dirname, join } from 'node:path';
import type { PreparedCandidate } from './bundle.js';
import { InstallerError, MAX_CONTROL_BYTES } from './contracts.js';
import type { InstallationLocation, Target } from './contracts.js';
import { parseLaunchAdmission } from './lifecycle-evidence.js';
import type { LiveAdmissionReference } from './live-admission.js';
import { assertPrivateLifecycleRoot } from './lifecycle-root.js';
import { normalizeHome, resolveInstallationLocation } from './location.js';
import { controlBinding } from './native.js';
import { migrationHookEntry } from './migration-control.js';
import { parseInstaller } from './schemas.js';
import type { LaunchAdmission } from './peer-contracts.js';
import type { ResolvedPrivateRuntime } from './runtime-metadata.js';

export const wrapperEntry = 'out/installer/lifetime-entry.js';
export { migrationHookEntry } from './migration-control.js';

export interface InstalledLaunch {
  readonly location: InstallationLocation;
  readonly target: Target;
  readonly admission: LaunchAdmission;
  readonly reference: LiveAdmissionReference;
  readonly daemonEntry: string;
  readonly runtime: ResolvedPrivateRuntime;
  readonly migrationModule?: string;
  readonly migrationCandidate?: PreparedCandidate;
}

const invalid = () => new InstallerError('managed-boot-invalid', 'Managed daemon startup requires the exact installed release, home and live launch admission');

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
			let serialized: string | undefined;
			try { serialized = JSON.stringify(input); } catch { /* Unknown structured data. */ }
			if (!serialized || !input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 5
				|| !['protocolVersion', 'installationId', 'target', 'admission', 'reference'].every(key => Object.hasOwn(input, key))
				|| Buffer.byteLength(serialized) > MAX_CONTROL_BYTES) {
				reject(invalid());
				return;
			}
			resolve(input as Record<string, unknown>);
		}
		process.once('disconnect', disconnected);
		process.once('message', received);
	});
}

export async function readInstalledLaunch(entry: string, entryRole: 'daemon' | 'wrapper'): Promise<InstalledLaunch> {
	const release = dirname(dirname(dirname(entry)));
	const suppliedHome = process.env['INSRC_HOME'];
	if (suppliedHome === undefined) throw invalid();
	const frame = await readLaunchFrame();
	const installationId = frame['installationId'];
	const target = parseInstaller('target', frame['target']);
	const selectedId = process.env['INSRC_INSTALLATION_ID'];
	if (frame['protocolVersion'] !== 1 || typeof installationId !== 'string' || (selectedId !== undefined && selectedId !== installationId)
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
	const { candidate, runtime, inventory } = await resolveInstalledControl(location, admission.candidateReleaseId, target);
	const daemonEntry = join(release, candidate.manifest.daemonEntry);
	const expected = entryRole === 'daemon' ? daemonEntry : join(release, wrapperEntry);
	if (candidate.directory !== release || expected !== entry || candidate.inventorySha256 !== admission.candidateInventorySha256) throw invalid();
	assertRuntimeBinding(location, runtime);
	const migrationModule = inventory.files.some(file => file.path === migrationHookEntry) ? join(release, migrationHookEntry) : undefined;
	return { location, target, admission, reference: frame['reference'] as LiveAdmissionReference, daemonEntry, runtime,
		...(migrationModule ? { migrationModule } : {}),
		...(admission.purpose === 'migration' ? { migrationCandidate: candidate } : {}) };
}

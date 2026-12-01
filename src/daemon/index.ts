import { fileURLToPath } from 'node:url';
import { InstallerError } from '../installer/contracts.js';
import { prepareDaemonBoot } from './managed-boot.js';

try {
	const boot = await prepareDaemonBoot(fileURLToPath(import.meta.url));
	if (boot?.admission.purpose === 'migration') {
		throw new InstallerError('migration-unavailable', 'The migration runner is unavailable for this release');
	}
	const { startDaemon } = await import('./application.js');
	await startDaemon(boot);
} catch (error) {
	const code = error instanceof InstallerError ? error.code : 'daemon-start-failed';
	const detail = error instanceof Error ? error.message : 'Daemon startup failed';
	process.stderr.write(`${code}: ${detail.slice(0, 4096)}\n`);
	process.exitCode = 1;
}

import { fileURLToPath, pathToFileURL } from 'node:url';
import { InstallerError } from '../installer/contracts.js';
import { prepareDaemonBoot } from './managed-boot.js';

try {
	const boot = await prepareDaemonBoot(fileURLToPath(import.meta.url));
	if (boot?.admission.purpose === 'migration') {
		if (!boot.migrationModule) throw new InstallerError('migration-unavailable', 'The migration runner is unavailable for this release');
		const runner = await import(pathToFileURL(boot.migrationModule).href) as { runUpgradeHooks?: (input: typeof boot) => Promise<void> };
		if (typeof runner.runUpgradeHooks !== 'function') throw new InstallerError('migration-unavailable', 'The selected release does not provide its migration runner');
		if (!process.connected || !process.send) throw new InstallerError('migration-unavailable', 'The admitted migration wrapper is unavailable');
		await new Promise<void>((resolve, reject) => {
			process.send!({ kind: 'migration-admitted', admission: boot.admission }, error => { if (error) reject(error); else resolve(); });
		});
		await runner.runUpgradeHooks(boot);
	} else {
		const { startDaemon } = await import('./application.js');
		await startDaemon(boot);
	}
} catch (error) {
	const code = error instanceof InstallerError ? error.code : 'daemon-start-failed';
	const detail = error instanceof Error ? error.message : 'Daemon startup failed';
	process.stderr.write(`${code}: ${detail.slice(0, 4096)}\n`);
	process.exitCode = 1;
}

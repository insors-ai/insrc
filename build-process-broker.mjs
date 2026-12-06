/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const source = join(root, 'src/native/process-broker');
const output = join(root, 'out/bin/insrc-process-broker');
const temporary = `${output}.${process.pid}.tmp`;
const observer = join(root, 'out/bin/insrc-darwin-lifecycle');
const temporaryObserver = `${observer}.${process.pid}.tmp`;
const sourceActor = join(root, 'out/bin/insrc-source-actor');
const temporarySourceActor = `${sourceActor}.${process.pid}.tmp`;
const tempRemoval = join(root, 'out/bin/insrc-managed-temp-removal');
const temporaryTempRemoval = `${tempRemoval}.${process.pid}.tmp`;
try {
	if (!['linux', 'darwin'].includes(process.platform)) throw new Error(`stable process capabilities are unsupported on ${process.platform}`);
	mkdirSync(dirname(output), { recursive: true });
	execFileSync(process.env['CC'] || 'cc', ['-std=c11', '-O2', '-Wall', '-Wextra', '-Werror', join(source, 'main.c'), join(source, `${process.platform}.c`), '-o', temporary, ...(process.platform === 'darwin' ? ['-lbsm'] : [])], { stdio: 'pipe', timeout: 60_000 });
	if (process.platform === 'darwin') {
		execFileSync(process.env['CC'] || 'cc', ['-std=c11', '-O2', '-Wall', '-Wextra', '-Werror',
			join(root, 'src/native/darwin-lifecycle/identity.c'), '-o', temporaryObserver], { stdio: 'pipe', timeout: 60_000 });
		chmodSync(temporaryObserver, 0o755);
		renameSync(temporaryObserver, observer);
		execFileSync(process.env['CC'] || 'cc', ['-std=c11', '-O2', '-Wall', '-Wextra', '-Werror',
			join(root, 'src/native/managed-temp-removal/darwin.c'), '-o', temporaryTempRemoval, '-framework', 'CoreFoundation'], { stdio: 'pipe', timeout: 60_000 });
		chmodSync(temporaryTempRemoval, 0o755);
		renameSync(temporaryTempRemoval, tempRemoval);
	}
	if (process.platform === 'linux') {
		execFileSync(process.env['CC'] || 'cc', ['-std=c11', '-O2', '-Wall', '-Wextra', '-Werror',
			join(root, 'src/native/source-actor/main.c'), '-o', temporarySourceActor], { stdio: 'pipe', timeout: 60_000 });
		chmodSync(temporarySourceActor, 0o755);
		renameSync(temporarySourceActor, sourceActor);
		execFileSync(process.env['CC'] || 'cc', ['-std=c11', '-O2', '-Wall', '-Wextra', '-Werror',
			join(root, 'src/native/managed-temp-removal/main.c'), '-o', temporaryTempRemoval], { stdio: 'pipe', timeout: 60_000 });
		chmodSync(temporaryTempRemoval, 0o755);
		renameSync(temporaryTempRemoval, tempRemoval);
	}
	chmodSync(temporary, 0o755);
	renameSync(temporary, output);
	process.stdout.write(`[build-process-broker] built ${process.platform} capability broker\n`);
} catch (error) {
	rmSync(temporary, { force: true });
	rmSync(temporaryObserver, { force: true });
	rmSync(temporarySourceActor, { force: true });
	rmSync(temporaryTempRemoval, { force: true });
	process.stderr.write(`Cannot build the internal process-capability broker. A local C compiler and supported OS headers are required; runtime compilation and PID-kill fallbacks are disabled.\n${error instanceof Error ? error.message : String(error)}\n`);
	process.exitCode = 1;
}

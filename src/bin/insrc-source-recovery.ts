/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { withInstalledWslRecovery } from '../shared/wsl-entry-admission.js';
declare const __INSRC_WSL_RECOVERY_ROOT__: string;
const root = typeof __INSRC_WSL_RECOVERY_ROOT__ === 'string' ? __INSRC_WSL_RECOVERY_ROOT__ : resolve(fileURLToPath(new URL('../..', import.meta.url)));
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
 await withInstalledWslRecovery(root, async () => (await import('./insrc-source-recovery-body.js')).runSourceRecovery())
  .catch(error => { process.stderr.write(`source recovery: ${error instanceof Error ? error.message : String(error)}\n`); process.exitCode = 4; });
}

/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// No source lifecycle, logger or native dependency is loaded before admission.
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withInstalledWslRecovery } from '../shared/wsl-entry-admission.js';
declare const __INSRC_WSL_RECOVERY_ROOT__: string;
const root = typeof __INSRC_WSL_RECOVERY_ROOT__ === 'string' ? __INSRC_WSL_RECOVERY_ROOT__ : resolve(fileURLToPath(new URL('../..', import.meta.url)));
type Body = typeof import('./insrc-release-bootstrap-body.js');
export async function fetchReleaseAuthorization(...args: Parameters<Body['fetchReleaseAuthorization']>) {
 return withInstalledWslRecovery(root, async () => (await import('./insrc-release-bootstrap-body.js')).fetchReleaseAuthorization(...args));
}
export async function checkoutAuthorizedRelease(...args: Parameters<Body['checkoutAuthorizedRelease']>) {
 return withInstalledWslRecovery(root, async () => (await import('./insrc-release-bootstrap-body.js')).checkoutAuthorizedRelease(...args));
}
export async function readAuthorizedReleaseCatalog(...args: Parameters<Body['readAuthorizedReleaseCatalog']>) {
 return withInstalledWslRecovery(root, async () => (await import('./insrc-release-bootstrap-body.js')).readAuthorizedReleaseCatalog(...args));
}
if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === await realpath(resolve(process.argv[1])).catch(() => '')) {
 await withInstalledWslRecovery(root, async () => (await import('./insrc-release-bootstrap-body.js')).runReleaseBootstrap())
  .catch(error => { process.stderr.write(`release bootstrap: ${error instanceof Error ? error.message : String(error)}\n`); process.exitCode = 4; });
}

import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { realpathSync } from 'node:fs';
import { InstallerError, MAX_CONTROL_BYTES } from './contracts.js';
import { assertToken, resolveInstallationLocation } from './location.js';
import { controlBinding } from './native.js';
import { parseInstaller, parseManagerRequest } from './schemas.js';
import { canonicalJson } from './release-descriptor.js';
import { parseDevDelivery } from './dev.js';
import { readInstalledReceipt, resolveInstalledControl } from './installed-receipt.js';
import { assertRuntimeBinding } from './runtime-binding.js';
import { InstallerManager } from './manager.js';
import { productionPeers } from './production-peers.js';
import { managerInspectionFlag, observeInstallation } from './manager-observation.js';
import { operationTimeBudgets } from './operation-time-budgets.mjs';
import { admitOwnedQualificationTiming } from './qualification-delivery.js';
import { holdInstalledDevVersion } from './dev-version-actors.js';
declare const __INSRC_INSTALLER_TARGET__: unknown;
async function readManagerRequest() {
  let bytes = '';
  for await (const chunk of process.stdin) { bytes += String(chunk); if (Buffer.byteLength(bytes) > MAX_CONTROL_BYTES) throw new InstallerError('schema-invalid', 'Manager request exceeds bound'); if (bytes.includes('\n')) { if (bytes.slice(bytes.indexOf('\n') + 1).trim()) throw new InstallerError('schema-invalid', 'One manager request is allowed'); break; } }
  return parseManagerRequest(JSON.parse(bytes) as unknown);
}

/** Ordinary CLI owns no prompts and cannot construct an install admission. */
export async function managerMain(args: readonly string[] = process.argv.slice(2)): Promise<void> {
  const entry = fileURLToPath(import.meta.url);
  await holdInstalledDevVersion(dirname(entry));
  const inspection = args[0] === managerInspectionFlag;
  const request = inspection ? undefined : await readManagerRequest();
  if (inspection) args = args.slice(1);
  let home: string | undefined, installationId = 'default', operationId: string | undefined;
  for (let index = 0; index < args.length; index += 2) {
    const value = args[index + 1]; if (!value) throw new InstallerError('schema-invalid', 'Missing manager argument');
    if (args[index] === '--home') home = value;
    else if (args[index] === '--installation-id') installationId = value;
    else if (inspection && args[index] === '--operation-id' && operationId === undefined) { assertToken(value); operationId = value; }
    else throw new InstallerError('schema-invalid', 'Unknown manager argument');
  }
  const location = resolveInstallationLocation(installationId, { home, ...(process.platform === 'win32' ? { userSid: controlBinding().userSid() } : {}) });
  if (typeof __INSRC_INSTALLER_TARGET__ === 'undefined') throw new InstallerError('target-unqualified', 'Use the installed manager for this platform');
  const target = parseInstaller('target', __INSRC_INSTALLER_TARGET__);
  await admitOwnedQualificationTiming(location.home, target, installationId, 'manager');
  if (!request) {
    const manager = new InstallerManager(location, target, {});
    const result = await observeInstallation(manager, { entry, operationId, signal: AbortSignal.timeout(operationTimeBudgets().manager.fileMs) });
    const frame = JSON.stringify(result) + '\n';
    if (Buffer.byteLength(frame) > MAX_CONTROL_BYTES) throw new InstallerError('inspection-uncertain', 'Inspection result exceeds bound');
    process.stdout.write(frame);
    return;
  }
  const directory = dirname(entry), installed = await readInstalledReceipt(directory, target);
  const { candidate, runtime } = await resolveInstalledControl(location, installed.manifest.releaseId, target);
  if (entry !== join(candidate.directory, candidate.manifest.managerEntry)) throw new InstallerError('candidate-conflict', 'Manager control is outside its canonical installation release');
  assertRuntimeBinding(location, runtime);
  const manager = new InstallerManager(location, target, productionPeers(target, location, runtime), event => process.stdout.write(JSON.stringify(event) + '\n'));
  const current = manager.inspect();
  if (current.kind === 'present' && (current.snapshot.installation.delivery.mode !== installed.mode
    || (current.snapshot.installation.activeReleaseId !== undefined && current.snapshot.installation.activeReleaseId !== installed.manifest.releaseId)
    || (installed.mode === 'dev' && canonicalJson(parseDevDelivery(current.snapshot.installation.delivery)) !== canonicalJson(installed.receipt.sourceOffer.delivery)))) throw new InstallerError('candidate-conflict', 'Installed receipt differs from the selected controller delivery/release');
  process.stdout.write(JSON.stringify(await manager.execute(request)) + '\n');
}
if (process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  managerMain().catch(error => { process.stderr.write(`${error instanceof InstallerError ? error.code : 'manager-failed'}: ${error instanceof Error ? error.message.slice(0, 4096) : 'Operation failed'}\n`); process.exitCode = 1; });
}

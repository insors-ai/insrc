/** Strict receipt-mode loading for the installed manager, without source tools. */
import { lstatSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { InstallerError } from './contracts.js';
import type { InstallationLocation } from './contracts.js';
import type { PreparedCandidate } from './bundle.js';
import type { ReleaseManifest, Target } from './contracts.js';
import { assertDevVersionBinding, installedReceiptMode, parseDevReleaseReceipt } from './dev.js';
import type { DevReleaseReceipt } from './dev.js';
import { assertSelectedDevVersion, resolveInstalledReleaseDirectory } from './controller-store.js';
import { readDevVersionInventory, verifyDevVersionWorkspaceLinks } from './dev-version-inventory.js';
import { BUNDLE_LIMITS, canonicalJson, digest, parseQualificationReleaseContent, parseReleaseDescriptor } from './release-descriptor.js';
import type { BundleDescriptor } from './release-descriptor.js';
import { qualificationDeliveryFor } from './qualification-delivery.js';
import { parseInstaller, parseReleaseManifest } from './schemas.js';
import { readBoundedFile, validatePayloadEntries } from './safe-zip.js';
import { assertLocalControlRoot, assertToken } from './location.js';
import { controlBinding } from './native.js';
import { readInstalledInventory, verifyInstalledControl } from './installed-control.js';
import { resolveOperationRuntime } from './runtime-binding.js';
import { invalidateIntegrityOperation } from './operation-integrity.js';
import type { IntegrityOperation } from './operation-integrity.js';
export type InstalledReceipt = { mode: 'bundle'; manifest: ReleaseManifest; descriptor: BundleDescriptor }
  | { mode: 'dev'; manifest: ReleaseManifest; receipt: DevReleaseReceipt };
function present(file: string): boolean {
  try {
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new InstallerError('candidate-conflict', 'Installed receipt must be a regular private file');
    return true;
  } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error; }
}
export async function readInstalledReceipt(directory: string, target: Target): Promise<InstalledReceipt> {
  assertLocalControlRoot(directory, process.platform === 'win32' ? path => controlBinding().localVolume(path) : undefined);
  const mode = installedReceiptMode(present(join(directory, '.release.json')), present(join(directory, '.dev-release.json')));
  const raw = (await readBoundedFile(join(directory, mode === 'dev' ? '.dev-release.json' : '.release.json'), BUNDLE_LIMITS.descriptorBytes)).toString('utf8');
  const input: unknown = JSON.parse(raw);
  const value: InstalledReceipt = mode === 'dev'
    ? (() => { const receipt = parseDevReleaseReceipt(input); return { mode: 'dev', manifest: parseReleaseManifest(receipt.manifest, { target }), receipt }; })()
    : await readBundleReceipt(input, directory, target);
  const expectedName = value.mode === 'dev' && value.receipt.schemaVersion === 3 ? value.receipt.versionName : value.manifest.releaseId;
  if (raw !== canonicalJson(value.mode === 'dev' ? value.receipt : value.descriptor) || basename(directory) !== expectedName) throw new InstallerError('candidate-conflict', 'Installed receipt bytes or release directory differ');
  return value;
}

async function readBundleReceipt(input: unknown, directory: string, target: Target): Promise<InstalledReceipt> {
  const metadata = input as { kind?: unknown } | null;
  if (metadata?.kind === 'installer-release-content') {
    const qualification = qualificationDeliveryFor(dirname(dirname(directory)), target);
    if (qualification?.scope.mode !== 'bundle') throw new InstallerError('manifest-invalid', 'Private installed content requires its live qualification owner');
    const descriptor = parseQualificationReleaseContent(input, { target });
    await qualification.assertContent(descriptor);
    return { mode: 'bundle', manifest: descriptor.manifest, descriptor };
  }
  const descriptor = parseReleaseDescriptor(input, { target });
  return { mode: 'bundle', manifest: descriptor.manifest, descriptor };
}

/** Verify a canonical installed candidate without running source tools or opening runtime data. */
export async function resolveInstalledMetadata(location: InstallationLocation, releaseId: string, target: Target, signal?: AbortSignal) {
  parseInstaller('location', location); assertToken(releaseId); signal?.throwIfAborted();
  const placement = resolveInstalledReleaseDirectory(location, releaseId);
  const { directory, binding, preparation } = placement;
  const installed = await readInstalledReceipt(directory, target);
  const record = installed.mode === 'bundle' ? installed.descriptor : installed.receipt;
  if (binding) {
    if (installed.mode !== 'dev' || installed.receipt.schemaVersion !== 3 || !preparation
      || canonicalJson(preparation.sourceOffer) !== canonicalJson(installed.receipt.sourceOffer)
      || canonicalJson(installed.manifest.compatiblePredecessors) !== canonicalJson(preparation.predecessorId ? [preparation.predecessorId] : [])) {
      throw new InstallerError('candidate-conflict', 'Dev receipt differs from its completed preparation');
    }
    assertDevVersionBinding(binding, location, installed.receipt);
    assertSelectedDevVersion(location, binding, directory);
  } else if (installed.mode === 'dev' && installed.receipt.schemaVersion === 3) {
    throw new InstallerError('candidate-conflict', 'Timestamped dev receipt has no private version binding');
  }
  const inventory = await readSelectedInventory();
  const current = resolveInstalledReleaseDirectory(location, releaseId);
  if (directory !== current.directory || canonicalJson(binding ?? null) !== canonicalJson(current.binding ?? null)) {
    throw new InstallerError('candidate-conflict', 'Installed placement changed while opening its receipt');
  }
  if (binding) assertSelectedDevVersion(location, binding, directory);
  signal?.throwIfAborted();
  const candidate: PreparedCandidate = Object.freeze({ releaseId, directory, manifest: installed.manifest,
    descriptorSha256: digest(canonicalJson(record)), payloadSha256: installed.manifest.payloadSha256, inventorySha256: record.inventorySha256 });
  return { installed, candidate, inventory };

  async function readSelectedInventory() {
    if (binding) {
      const bytes = await readBoundedFile(join(directory, 'inventory.json'), BUNDLE_LIMITS.inventoryBytes);
      if (digest(bytes) !== record.inventorySha256) throw new InstallerError('candidate-conflict', 'Dev version inventory differs from its binding');
      return readDevVersionInventory(directory, JSON.parse(bytes.toString('utf8')) as unknown, record.inventorySha256);
    }
    const legacy = await readInstalledInventory(directory, record.inventorySha256, signal);
    if (installed.mode === 'bundle') validatePayloadEntries(legacy, installed.descriptor);
    else if (digest(canonicalJson(legacy)) !== record.inventorySha256) throw new InstallerError('candidate-conflict', 'Dev inventory is not canonical');
    return legacy;
  }
}

/** One read-only installed launch operation; no acquisition, source build or app-tree scan. */
export async function resolveInstalledControl(location: InstallationLocation, releaseId: string, target: Target,
  options: { signal?: AbortSignal | undefined; integrity?: IntegrityOperation | undefined } = {}) {
  try {
    const selection = await resolveInstalledMetadata(location, releaseId, target, options.signal);
    const { candidate, inventory } = selection;
    await verifyInstalledControl(candidate.directory, candidate.manifest, inventory, options.signal);
    const runtime = await resolveOperationRuntime(location, candidate.manifest.runtime, options.integrity, options);
    if (inventory.schemaVersion === 2) {
      await verifyDevVersionWorkspaceLinks(candidate.directory, inventory);
      const { binding, directory } = resolveInstalledReleaseDirectory(location, releaseId);
      if (!binding || directory !== candidate.directory || binding.descriptorSha256 !== candidate.descriptorSha256) {
        throw new InstallerError('candidate-conflict', 'Dev release binding changed during runtime verification');
      }
      assertSelectedDevVersion(location, binding, directory);
    }
    options.signal?.throwIfAborted();
    return { ...selection, runtime };
  } catch (cause) { invalidateIntegrityOperation(options.integrity); throw cause; }
}

/** Exact upgrade preflight. No module imports from the candidate and no application store access. */
import { join } from 'node:path';
import type { PreparedCandidate } from './bundle.js';
import { InstallerError } from './contracts.js';
import type { Delivery, InstallationLocation, Target } from './contracts.js';
import { resolveInstalledControl } from './installed-receipt.js';
import { assertMigrationControlMarker, migrationControlEntry, migrationHookEntry } from './migration-control.js';
import type { IntegrityOperation } from './operation-integrity.js';
import { canonicalJson, digest } from './release-descriptor.js';
import { readBoundedFile } from './safe-zip.js';
import { parseReleaseManifest } from './schemas.js';

export async function preflightMigration(location: InstallationLocation, target: Target, candidate: PreparedCandidate,
  predecessorId: string, delivery: Delivery, integrity?: IntegrityOperation): Promise<void> {
  parseReleaseManifest(candidate.manifest, { target, predecessorId });
  if (candidate.releaseId === predecessorId) throw new InstallerError('candidate-conflict', 'Upgrade requires a different immutable candidate');
  const prepared = await resolveInstalledControl(location, candidate.releaseId, target, { integrity });
  const predecessor = await resolveInstalledControl(location, predecessorId, target, { integrity });
  if (canonicalJson(prepared.candidate) !== canonicalJson(candidate)) throw new InstallerError('candidate-conflict', 'Upgrade preflight did not resolve the exact prepared candidate');
  for (const selected of [predecessor, prepared]) {
    const { installed, inventory, candidate: release } = selected;
    if (installed.mode !== delivery.mode || (installed.mode === 'dev' && canonicalJson(installed.receipt.sourceOffer.delivery) !== canonicalJson(delivery))) {
      throw new InstallerError('source-incompatible', 'Installed predecessor and candidate must use the accepted delivery mode and source');
    }
    const files = new Map(inventory.files.map(file => [file.path, file]));
    const marker = files.get(migrationControlEntry);
    if (!marker || !files.get(migrationHookEntry)?.bytes || !files.get('out/installer/lifetime-entry.js')?.bytes
      || !files.get('out/daemon/managed-boot.js')?.bytes) {
      throw new InstallerError('migration-unavailable', `Release ${release.releaseId} lacks compatible migration control, runner or lifecycle support`);
    }
    const bytes = await readBoundedFile(join(release.directory, migrationControlEntry), 256);
    if (digest(bytes) !== marker.sha256) throw new InstallerError('candidate-conflict', 'Migration control differs from the installed inventory');
    assertMigrationControlMarker(bytes);
  }
  // Dev ancestry and accepted-source fingerprint are established by preparation.
  if (predecessor.installed.mode === 'dev' && prepared.installed.mode === 'dev'
    && predecessor.installed.receipt.sourceOffer.recipeVersion !== prepared.installed.receipt.sourceOffer.recipeVersion) {
    throw new InstallerError('source-incompatible', 'Incompatible dev predecessor recipe');
  }
}

/** Private, inventoried compatibility declaration emitted with both publishers. */
import policy from './migration-control.json' with { type: 'json' };
import { InstallerError } from './contracts.js';
import { canonicalJson } from './release-descriptor.js';

export const migrationControlEntry = 'out/installer/migration-control.json';
export const migrationHookEntry = 'out/daemon/upgrade-hooks.js';

export function assertMigrationControlMarker(bytes: Buffer): void {
  if (bytes.length > 256) throw new InstallerError('migration-unavailable', 'Migration compatibility declaration exceeds its bound');
  try {
    if (canonicalJson(JSON.parse(bytes.toString('utf8'))) === canonicalJson(policy)) return;
  } catch { /* A malformed declaration is incompatible. */ }
  throw new InstallerError('migration-unavailable', 'The installed manager and runner do not declare compatible migration control');
}

export const migrationPublicationEntries = [
  migrationControlEntry, migrationHookEntry, 'out/installer/lifetime-entry.js', 'out/daemon/managed-boot.js',
] as const;

export function assertMigrationPublication(files: ReadonlyMap<string, { bytes: Buffer }>): void {
  for (const name of migrationPublicationEntries) {
    if (!files.get(name)?.bytes.length) throw new InstallerError('migration-unavailable', `Release inventory lacks migration control entry: ${name}`);
  }
  assertMigrationControlMarker(files.get(migrationControlEntry)!.bytes);
}

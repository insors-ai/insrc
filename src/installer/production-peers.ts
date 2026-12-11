import { bundleDelivery } from './bundle-delivery.js';
import { devDelivery } from './dev-delivery.js';
import { lifecyclePeer } from './lifecycle-peer.js';
import { dependencyPort } from './dependencies.js';
import { ollamaPolicies } from './ollama-catalog.js';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { InstallerError } from './contracts.js';
import type { Target, InstallationLocation } from './contracts.js';
import type { ManagerPeers } from './peer-contracts.js';
import type { ResolvedPrivateRuntime } from './runtime-metadata.js';
import { assertRuntimeBinding } from './runtime-binding.js';
import { canonicalJson } from './release-descriptor.js';
import { preflightMigration } from './migration-preflight.js';
import { migrationPort } from './migration-port.js';
import { qualificationDeliveryFor } from './qualification-delivery.js';
/** Compose installed control peers without opening application stores. */
export function productionPeers(target: Target, location: InstallationLocation, runtime: ResolvedPrivateRuntime): ManagerPeers {
  assertRuntimeBinding(location, runtime, false);
  if (canonicalJson(runtime.identity.target) !== canonicalJson(target)) throw new InstallerError('runtime-invalid', 'Dependency runtime target differs');
  const workerEntrypoint = join(dirname(fileURLToPath(import.meta.url)), 'bootstrap.mjs');
  const qualification = qualificationDeliveryFor(location.home, target, location.installationId);
  const versioned = target.os !== 'win32';
  return { bundle: bundleDelivery(target, { qualification }),
    dev: devDelivery(target, { workerEntrypoint, ...(versioned ? { versionedPreparation: true } : {}) }),
    ...(versioned ? { devCutover: true as const } : {}),
    dependencies: dependencyPort(target, location, { runtime, policies: ollamaPolicies, service: { workerEntrypoint } }),
    lifecycle: lifecyclePeer(location, target),
    migrations: migrationPort(location),
    preflightUpgrade: (candidate, predecessorId, delivery, integrity) => preflightMigration(location, target, candidate, predecessorId, delivery, integrity) };
}

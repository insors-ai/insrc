import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import type { InstallationLocation, Target } from '../contracts.js';
import { InstallerError } from '../contracts.js';
import { inspectController } from '../controller-store.js';
import type { PreparedReleaseOffer } from '../peer-contracts.js';
import { productionPeers as installedPeers } from '../production-peers.js';
import type { ResolvedPrivateRuntime } from '../runtime-metadata.js';

/** The editor test stages application transport inputs locally. Lifecycle,
 * readiness, dependency inspection, and migration still use installed peers. */
export function productionPeers(target: Target, location: InstallationLocation, runtime: ResolvedPrivateRuntime) {
  const peers = installedPeers(target, location, runtime);
  for (const port of [peers.bundle!, peers.dev!]) {
    port.resolve = async () => JSON.parse(readFileSync(join(location.home, 'vscode-fixture-offer.json'), 'utf8')) as PreparedReleaseOffer;
    port.prepare = async (lease, offer) => {
      lease.assertHeld();
      const releaseId = offer.kind === 'bundle' ? offer.manifest.releaseId : offer.releaseId;
      return port.open(location, releaseId);
    };
  }
  const dependencies = peers.dependencies!;
  const inspectDependencies = dependencies.inspect.bind(dependencies);
  dependencies.inspect = async (selected, options) => {
    const interrupt = join(selected.home, 'install', 'vscode-fixture-interrupt-dependencies');
    if (existsSync(interrupt)) {
      const state = inspectController(selected);
      // Let terminal inspection and consent complete. Fail the dependency
      // boundary after the actual manager durably admits the first install.
      if (state.kind === 'present' && state.snapshot.operation?.phase === 'preparing' && !state.snapshot.installation.activeReleaseId) {
        unlinkSync(interrupt);
        throw new InstallerError('dependency-uncertain', 'Disposable dependency preparation was interrupted');
      }
    }
    return inspectDependencies(selected, options);
  };
  return peers;
}

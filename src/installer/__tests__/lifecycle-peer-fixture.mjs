import { once } from 'node:events';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { applicationShutdownControl } from '../../../out/daemon/application-shutdown.js';
import { managedLifecycleControl } from '../../../out/daemon/installation-lifecycle.js';
import { managedReadyEvidence } from '../../../out/daemon/managed-boot.js';
import { IpcServer } from '../../../out/daemon/server.js';
import { DaemonDataLease } from '../../../out/installer/daemon-data-lease.js';
import { publishDaemonIdentity } from '../../../out/installer/daemon-identity-record.js';
import { resolveInstallationLocation } from '../../../out/installer/location.js';
import { authorizeLiveAdmission, authorizeStoreAdmission } from '../../../out/installer/live-admission.js';
import { runLifetime } from '../../../out/installer/lifetime-wrapper.js';

const { admission, reference } = (await once(process, 'message'))[0];
const home = process.env.INSRC_HOME;
const location = resolveInstallationLocation(admission.installationId, { home });
if (process.argv[2] === 'wrapper') {
  await runLifetime({ location, admission, reference, target: { os: process.platform, arch: process.arch, baseline: 'fixture' },
    daemonEntry: fileURLToPath(import.meta.url), runtime: { node: process.execPath } }, event => {
    if (process.connected) process.send(event, () => {});
  });
} else {
  await authorizeLiveAdmission(location, admission, reference, 'lease');
  const lease = DaemonDataLease.acquire(location);
  await authorizeStoreAdmission(location, admission, reference, lease);
  const boot = { location, admission, lease };
  const shutdown = applicationShutdownControl(boot, async () => {
    writeFileSync(join(home, 'fixture-draining'), 'draining');
    const deadline = Date.now() + 8_000;
    while (!existsSync(join(home, 'fixture-release-drain'))) {
      if (Date.now() >= deadline) throw new Error('Fixture did not release graceful drain');
      await delay(25);
    }
    await lease.closeResources(async () => {
      const closing = server.close();
      server.disconnectClients();
      await closing;
    });
  });
  const server = new IpcServer(() => () => {}, Date.now, location.daemonEndpoint.address, managedLifecycleControl(boot, shutdown));
  await server.listen();
  const ready = managedReadyEvidence(boot);
  publishDaemonIdentity(location, admission, ready, lease);
  process.send({ kind: 'ready', evidence: ready });
  if (process.env.INSRC_FIXTURE_UNARMED_EXIT === '1') {
    const deadline = Date.now() + 10_000;
    while (!existsSync(join(home, 'fixture-quit-unarmed'))) {
      if (Date.now() >= deadline) throw new Error('Unarmed fixture was not released');
      await delay(25);
    }
    process.exit(0);
  }
}

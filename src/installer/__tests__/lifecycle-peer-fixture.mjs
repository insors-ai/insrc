import assert from 'node:assert/strict';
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
import { qualifiedImmediateExit } from '../../../out/installer/native.js';
import { operationTimeBudgets, qualificationAdmitted } from '../../../out/installer/operation-time-budgets.mjs';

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
  const withNativeStores = existsSync(join(home, 'fixture-native-stores'));
  let closeStores = async () => {};
  if (withNativeStores) {
    const { declareLiveStoreOwner, getGraphStore, closeGraphStore } = await import('../../../out/db/graph/store.js');
    const { getLanceConn, closeLanceConn } = await import('../../../out/db/lance/conn.js');
    declareLiveStoreOwner();
    const graph = await getGraphStore();
    const lance = await getLanceConn();
    const tableName = 's4_lifecycle_probe';
    const key = 's4-lifecycle-probe';
    const lmdbPrevious = graph.meta.get(key);
    const table = (await lance.tableNames()).includes(tableName)
      ? await lance.openTable(tableName) : await lance.createTable(tableName, [{ boot: 0 }]);
    const generations = (await table.query().toArray()).map(row => Number(row.boot)).sort((a, b) => a - b);
    const generation = generations.at(-1) + 1;
    assert.equal(generation - 1, lmdbPrevious ?? 0);
    await graph.meta.put(key, generation);
    await table.add([{ boot: generation }]);
    writeFileSync(join(home, 'fixture-store-' + admission.childInstanceId),
      JSON.stringify({ generation, lmdbPrevious: lmdbPrevious ?? 0, lancePrevious: generations }));
    closeStores = async () => {
      await closeGraphStore();
      await closeLanceConn();
      writeFileSync(join(home, 'fixture-closed-' + admission.childInstanceId), 'closed');
    };
  }
  let immediateExit = withNativeStores ? qualifiedImmediateExit() : undefined;
  if (process.env.INSRC_FIXTURE_LINUX_IMMEDIATE_POLICY === '1') {
    // Exercise the product target gate without loading a foreign native binary.
    // In the Linux guest this uses the actual process platform unchanged.
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    try {
      if (process.platform !== 'linux') Object.defineProperty(process, 'platform', { ...platform, value: 'linux' });
      immediateExit = qualifiedImmediateExit();
    } finally { Object.defineProperty(process, 'platform', platform); }
    assert.equal(immediateExit, undefined);
  }
  const shutdown = applicationShutdownControl(boot, async () => {
    writeFileSync(join(home, 'fixture-draining'), 'draining');
    const deadline = Date.now() + (withNativeStores ? 30_000 : 8_000);
    while (!existsSync(join(home, 'fixture-release-drain'))) {
      if (Date.now() >= deadline) throw new Error('Fixture did not release graceful drain');
      await delay(25);
    }
    await lease.closeResources(async () => {
      await closeStores();
      const closing = server.close();
      server.disconnectClients();
      await closing;
    });
  }, undefined, immediateExit);
  const server = new IpcServer(() => () => {}, Date.now, location.daemonEndpoint.address, managedLifecycleControl(boot, shutdown));
  await server.listen();
  const ready = managedReadyEvidence(boot);
  publishDaemonIdentity(location, admission, ready, lease);
  writeFileSync(join(home, 'fixture-processes.json'), JSON.stringify({
    runtime: process.execPath, profile: operationTimeBudgets().profile, qualified: qualificationAdmitted(),
  }));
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

// Installed in place of application.js. Boot admission, leases, IPC and
// shutdown still use the installed daemon implementation and native binding.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { closeGraphStore, declareLiveStoreOwner, getGraphStore } from '../db/graph/store.js';
import { publishDaemonIdentity } from '../installer/daemon-identity-record.js';
import { applicationShutdownControl } from './application-shutdown.js';
import { managedLifecycleControl } from './installation-lifecycle.js';
import { managedReadyEvidence } from './managed-boot.js';
import { IpcServer } from './server.js';

export async function startDaemon(boot) {
  const { admission, lease, location } = boot;
  declareLiveStoreOwner();
  const graph = await getGraphStore();
  if (IS_PREDECESSOR) {
    await graph.meta.put('original', 'retained contents');
  } else {
    assert.equal(graph.meta.get('original'), 'retained contents');
    assert.equal(graph.meta.get('migrated'), 'converted contents');
  }
  const shutdown = applicationShutdownControl(boot, () => lease.closeResources(async () => {
    await closeGraphStore();
    const closing = server.close();
    server.disconnectClients();
    await closing;
  }));
  const server = new IpcServer(() => () => {}, Date.now, location.daemonEndpoint.address, managedLifecycleControl(boot, shutdown));
  await server.listen();
  const ready = managedReadyEvidence(boot);
  publishDaemonIdentity(location, admission, ready, lease);
  writeFileSync(join(location.home, 'application-ready'), JSON.stringify({
    release: admission.candidateReleaseId, instance: admission.childInstanceId, node: process.execPath,
  }));
  process.send({ kind: 'ready', evidence: ready });
}

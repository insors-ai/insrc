import { once } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { applicationShutdownControl } from '../../../out/daemon/application-shutdown.js';
import { IpcServer } from '../../../out/daemon/server.js';
import { DaemonDataLease } from '../../../out/installer/daemon-data-lease.js';
import { resolveInstallationLocation } from '../../../out/installer/location.js';
import { authorizeLiveAdmission, authorizeStoreAdmission } from '../../../out/installer/live-admission.js';
import { runLifetime } from '../../../out/installer/lifetime-wrapper.js';
import { qualifiedImmediateExit } from '../../../out/installer/native.js';

const home = process.env.INSRC_HOME;
const location = resolveInstallationLocation('fixture', { home });
const role = process.argv[2];
if (role === 'control') {
  createRequire(import.meta.url)(join(home, 'atexit.node'));
} else {
  const frame = (await once(process, 'message'))[0];
  const { admission, reference } = frame;
  if (role === 'wrapper') {
    await runLifetime({ location, admission, reference, target: { os: process.platform, arch: process.arch, baseline: 'fixture' },
      daemonEntry: fileURLToPath(import.meta.url), runtime: { node: process.execPath } }, event => {
      if (process.connected) process.send(event, () => {});
    });
  } else {
    createRequire(import.meta.url)(join(home, 'atexit.node'));
    await authorizeLiveAdmission(location, admission, reference, 'lease');
    const lease = DaemonDataLease.acquire(location);
    await authorizeStoreAdmission(location, admission, reference, lease);
    const identity = { protocolVersion: 1, installationId: 'fixture', instanceId: admission.childInstanceId,
      releaseId: admission.candidateReleaseId, state: 'ready' };
    const shutdown = applicationShutdownControl({ location, admission, lease },
      () => new Promise(() => {}), undefined, qualifiedImmediateExit());
    const ipc = new IpcServer(() => () => {}, Date.now, location.daemonEndpoint.address, async (method, params, signal) => {
      if (method === 'daemon.lifecycleStatus') return { result: { ...identity, state: shutdown.state() } };
      const afterWrite = await shutdown.prepare(params, signal);
      return { result: { operationId: params.operationId, instanceId: identity.instanceId, accepted: true, mode: params.mode }, afterWrite };
    });
    await ipc.listen();
    process.send({ kind: 'ready', evidence: { identity, endpoint: location.daemonEndpoint, sessionId: admission.sessionId,
      completionNonce: admission.completionNonce, candidateInventorySha256: admission.candidateInventorySha256 } });
  }
}

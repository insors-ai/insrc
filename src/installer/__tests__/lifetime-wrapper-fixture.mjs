// Isolated helper: the real lifetime wrapper drives one real child handle.
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { DaemonDataLease } from '../../../out/installer/daemon-data-lease.js';
import { publishDaemonIdentity } from '../../../out/installer/daemon-identity-record.js';
import { resolveInstallationLocation } from '../../../out/installer/location.js';
import { authorizeLiveAdmission, authorizeStoreAdmission } from '../../../out/installer/live-admission.js';
import { runLifetime } from '../../../out/installer/lifetime-wrapper.js';
import { qualificationDeliveryFor } from '../../../out/installer/qualification-delivery.js';
import { operationTimeBudgets } from '../../../out/installer/operation-time-budgets.mjs';

const frame = (await once(process, 'message'))[0];
const home = process.env.INSRC_HOME;
const location = resolveInstallationLocation('fixture', { home });
const target = { os: process.platform, arch: process.arch, baseline: 'fixture' };
const timingCase = process.env.INSRC_TIMING_FRAME_FIXTURE;
const delivery = timingCase ? qualificationDeliveryFor(home, target, location.installationId) : undefined;
const send = frame => new Promise((resolve, reject) => process.send(frame, error => error ? reject(error) : resolve()));
async function waitForBarrier(name) {
  const path = join(home, name);
  const deadline = Date.now() + 10_000;
  while (!existsSync(path)) {
    if (Date.now() >= deadline) throw new Error('Fixture barrier was not released');
    await delay(20);
  }
  return readFileSync(path, 'utf8');
}
if (process.argv[2] === 'wrapper') {
  const { admission, reference } = frame;
  const loss = setInterval(() => {
    if (existsSync(join(home, 'fixture-exit-wrapper'))) process.exit(23);
  }, 20);
  loss.unref();
  const qualified = await delivery?.admitTiming('lifetime-wrapper');
  const qualificationTiming = qualified && { async recordDaemonTiming(observation, signal) {
    if (timingCase === 'delayed' || timingCase === 'late') await waitForBarrier('fixture-allow-timing');
    if (timingCase === 'failed-delivery') observation = { ...observation, operationId: 'another-operation' };
    if (timingCase === 'broker-budget') observation = { ...observation, shutdownMs: observation.shutdownMs + 1 };
    await delivery.recordDaemonTiming(observation, signal);
    if (process.connected) await send({ kind: 'fixture-timing-saved' });
  } };
  await runLifetime({ location, admission, reference, target,
    daemonEntry: fileURLToPath(import.meta.url), runtime: { node: process.execPath } }, event => {
    if (process.connected) process.send(event, () => {});
  }, existsSync(join(home, 'fixture-no-ready')) ? {
    readinessMs: 100,
    stdout: new Writable({ write(_chunk, _encoding, done) { done(new Error('fixture sink unavailable')); } }),
  } : qualificationTiming ? { qualificationTiming } : undefined);
} else {
  const { admission, reference } = frame;
  await authorizeLiveAdmission(location, admission, reference, 'lease');
  const qualified = await delivery?.admitTiming('daemon', {
    releaseId: admission.candidateReleaseId, instanceId: admission.childInstanceId, sessionId: admission.sessionId,
    operationId: admission.operationId, pid: process.pid,
  });
  const lease = DaemonDataLease.acquire(location);
  await authorizeStoreAdmission(location, admission, reference, lease);
  if (admission.purpose === 'migration') {
    writeFileSync(join(home, 'fixture-migration-admitted'), admission.sessionId);
    process.exitCode = Number(await waitForBarrier('fixture-allow-exit'));
  } else {
    const identity = { protocolVersion: 1, instanceId: admission.childInstanceId, installationId: location.installationId,
      releaseId: admission.candidateReleaseId, state: 'ready' };
    const evidence = { identity, endpoint: location.daemonEndpoint, sessionId: admission.sessionId,
      completionNonce: admission.completionNonce, candidateInventorySha256: admission.candidateInventorySha256 };
    const request = { operationId: 'stop', expectedInstanceId: admission.childInstanceId, mode: 'graceful',
      completionEndpoint: join(home, 'sabcdefghij'), completionNonce: 'e'.repeat(64) };
    let server;
    try {
      if (existsSync(join(home, 'fixture-no-ready'))) process.stdout.write('fixture log\n');
      else {
        if (qualified && timingCase !== 'no-publication') {
          server = createServer(socket => socket.once('data', bytes => {
            const frame = JSON.parse(String(bytes));
            if (frame.method !== 'daemon.lifecycleStatus' || frame.params?.capability !== admission.completionNonce
              || frame.params.installationId !== location.installationId) { socket.destroy(); return; }
            socket.end(JSON.stringify({ id: frame.id, result: identity }) + '\n');
          }));
          server.listen(location.daemonEndpoint.address);
          await once(server, 'listening');
          chmodSync(location.daemonEndpoint.address, 0o600);
          publishDaemonIdentity(location, admission, evidence, lease);
        }
        const policy = operationTimeBudgets();
        const timing = { profile: policy.profile, pid: process.pid, verificationMs: policy.runtime.verificationMs,
          shutdownMs: policy.lifecycle.shutdownMs };
        if (timingCase === 'pid') timing.pid++;
        if (timingCase === 'budget') timing.verificationMs++;
        const ready = { kind: 'ready', evidence, ...(qualified && timingCase !== 'missing'
          ? { qualificationTiming: timingCase === 'malformed' ? null : timing } : {}) };
        await send(ready);
        if (timingCase === 'replay') await send(ready);
      }
      if (!existsSync(join(home, 'fixture-unarmed'))) {
        const armed = once(process, 'message');
        await send({ kind: 'arm-shutdown', request });
        if ((await armed)[0]?.kind !== 'shutdown-armed') throw new Error('Wrapper did not arm the exact shutdown');
      }
      process.disconnect();
      // The retained wrapper must wait for this exact child's lease to release on exit.
      await waitForBarrier('fixture-allow-exit');
      process.exitCode = 17;
    } finally {
      if (server?.listening) await new Promise(resolve => server.close(resolve));
    }
  }
}

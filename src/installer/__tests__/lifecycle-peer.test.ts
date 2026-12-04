import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, lstatSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import type { ChildProcess } from 'node:child_process';
import { ControllerStore, readPrivateControlRecord } from '../controller-store.js';
import { readDaemonIdentity } from '../daemon-identity-record.js';
import { probeDataLease } from '../daemon-data-lease.js';
import { lifecycleShutdownPeer, observeInstalledDaemon } from '../lifecycle-peer.js';
import { forwardImmediate } from '../operation-control.js';
import type { LiveAdmissionReference } from '../live-admission.js';
import type { LifetimeEvent } from '../lifetime-wrapper.js';
import type { LaunchAdmission, ShutdownRequest } from '../peer-contracts.js';
import { managerFixture } from './_manager-fixture.js';
import { childLine, spawnFixture, stopOwnedChildren, waitFor } from '../../daemon/tools/__tests__/_proc.js';

const managerEntry = fileURLToPath(new URL('./live-admission-fixture.mjs', import.meta.url));
const wrapperEntry = fileURLToPath(new URL('./lifecycle-peer-fixture.mjs', import.meta.url));

async function startAdmitted(f: Awaited<ReturnType<typeof managerFixture>>, children: ChildProcess[],
  options: { unarmedExit?: boolean; linuxImmediatePolicy?: boolean } = {}) {
  const original = spawnFixture(process.execPath, ['--import', 'tsx/esm', managerEntry, 'owner', f.home], { stdio: ['pipe', 'pipe', 'pipe'] });
  children.push(original); f.capture?.trackChild(original);
  const session = JSON.parse(await childLine(original, 10_000)) as { admission: LaunchAdmission; reference: LiveAdmissionReference };
  f.capture?.allowFixtureSocket(session.reference.endpoint, original);
  const wrapper = spawnFixture(process.execPath, [wrapperEntry, 'wrapper'], {
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, INSRC_HOME: f.home, INSRC_MODE: 'probe-worker',
      ...(options.unarmedExit ? { INSRC_FIXTURE_UNARMED_EXIT: '1' } : {}),
      ...(options.linuxImmediatePolicy ? { INSRC_FIXTURE_LINUX_IMMEDIATE_POLICY: '1' } : {}) },
  });
  children.push(wrapper); f.capture?.trackChild(wrapper);
  const events: LifetimeEvent[] = [];
  wrapper.on('message', (event: LifetimeEvent) => events.push(event));
  const closed = once(wrapper, 'close');
  wrapper.send(session);
  let stderr = '';
  wrapper.stderr!.on('data', data => { stderr = (stderr + String(data)).slice(-8192); });
  assert.ok(await waitFor(() => events.some(event => event.kind === 'ready'), 10_000), stderr);
  f.capture?.allowFixtureSocket(f.location.daemonEndpoint.address, wrapper);
  const originalClosed = once(original, 'close');
  original.stdin!.end('exit\n');
  assert.deepEqual(await originalClosed, [0, null]);
  // Finish the test's initial activation; the live admitted consumer has
  // already published its own exact protected identity.
  const setup = ControllerStore.acquire(f.location);
  try {
    const prior = setup.inspect();
    if (prior.kind !== 'present') assert.fail('fixture activation missing');
    setup.commit({
      schemaVersion: 1, revision: prior.snapshot.revision + 1,
      installation: { ...prior.snapshot.installation, operationId: undefined },
      lastResult: { operationId: session.admission.operationId, phase: 'ready', candidateId: f.old.releaseId },
    }, prior.snapshot.revision);
  } finally { setup.close(); }
  return { session, closed };
}

test('an absent endpoint and an actor-released data lease leave selected daemon observation uncertain', async () => {
  const f = await managerFixture(), children: ChildProcess[] = [];
  try {
    const { closed } = await startAdmitted(f, children, { unarmedExit: true });
    const endpoint = f.location.daemonEndpoint.address;
    const identity = readDaemonIdentity(f.location);
    assert.ok(identity);
    assert.equal((await lifecycleShutdownPeer().observe(f.location)).state, 'present');
    writeFileSync(join(f.home, 'fixture-quit-unarmed'), 'exit');
    assert.deepEqual(await closed, [0, null]);
    assert.equal(lstatSync(endpoint, { bigint: true }).ino.toString(), identity.socket.inode);
    assert.equal(probeDataLease(f.location), 'released');
    const refused = createConnection(endpoint);
    const [error] = await once(refused, 'error') as [NodeJS.ErrnoException];
    assert.equal(error.code, 'ECONNREFUSED');
    assert.deepEqual(await lifecycleShutdownPeer().observe(f.location), { state: 'uncertain' });
  } finally {
    await stopOwnedChildren(children);
    await f.cleanup();
  }
});

test('Linux immediate shutdown refusal preserves the graceful owner until exact exit', { timeout: 30_000 }, async t => {
  const f = await managerFixture(), children: ChildProcess[] = [];
  try {
    const { session, closed } = await startAdmitted(f, children, { linuxImmediatePolicy: true });
    t.diagnostic(process.platform === 'linux' ? 'Native Linux process' : 'Controlled Linux capability policy on this host');
    Object.assign(f.peers.lifecycle!, lifecycleShutdownPeer(9_000));
    const manager = f.manager();
    const request = { protocolVersion: 1, installationId: f.location.installationId, operationId: 'linux-stop', action: 'stop' };
    const stopped = manager.execute(request);
    void stopped.catch(() => {});
    assert.ok(await waitFor(() => existsSync(join(f.home, 'fixture-draining'))));
    const before = manager.inspect();
    assert.equal(before.kind, 'present');
    assert.ok(before.snapshot.operation);
    assert.equal(before.snapshot.operation.operationId, request.operationId);
    assert.equal(before.snapshot.operation.phase, 'quiescing');
    assert.equal(probeDataLease(f.location), 'held');
    await assert.rejects(forwardImmediate(f.location, { ...request, shutdownMode: 'immediate' }), { code: 'shutdown-immediate-unsupported' });
    assert.deepEqual(manager.inspect(), before);
    assert.equal(probeDataLease(f.location), 'held');
    assert.equal(readDaemonIdentity(f.location)?.admission.childInstanceId, session.admission.childInstanceId);
    writeFileSync(join(f.home, 'fixture-release-drain'), 'release');
    assert.equal((await stopped).state.phase, 'stopped');
    assert.deepEqual(await closed, [0, null]);
    assert.equal(probeDataLease(f.location), 'released');
  } finally {
    await stopOwnedChildren(children);
    await f.cleanup();
  }
});

test('the real manager waits past a graceful acknowledgement for wrapper exit, and reconciliation needs the exact retained receipt', {
  timeout: 30_000,
}, async () => {
  const f = await managerFixture(), children: ChildProcess[] = [];
  try {
    const { session, closed } = await startAdmitted(f, children);
    const peer = lifecycleShutdownPeer(9_000);
    Object.assign(f.peers.lifecycle!, peer);
    const observed = await peer.observe(f.location);
    assert.equal(observed.state, 'present');
    if (observed.state !== 'present') assert.fail('selected daemon unavailable');
    assert.equal(observed.identity.instanceId, session.admission.childInstanceId);
    const projection = async () => {
      const inspected = f.manager().inspect();
      assert.equal(inspected.kind, 'present');
      return observeInstalledDaemon(f.location, inspected.snapshot, f.old);
    };
    assert.deepEqual(await projection(), observed);
    const recordPath = join(f.home, 'install/daemon-identity.json');
    const original = readFileSync(recordPath);
    const record = readDaemonIdentity(f.location);
    assert.ok(record);
    const operationId = record.admission.operationId;
    const current = f.manager().inspect();
    assert.equal(current.kind, 'present');
    const pending = {
      ...current.snapshot,
      installation: { ...current.snapshot.installation, activeReleaseId: f.next.releaseId, operationId },
      operation: { operationId, phase: 'activating' as const, candidateId: f.old.releaseId, predecessorId: f.next.releaseId },
    };
    assert.deepEqual(await observeInstalledDaemon(f.location, pending, f.next), { state: 'uncertain' },
      'an admitted successor can be observed before selection without being reported as the selected daemon');
    assert.deepEqual(await observeInstalledDaemon(f.location, { ...pending, operation: undefined }, f.next), { state: 'conflict' },
      'the same daemon conflicts with selection without the matching active admission');
    const foreign = 'foreign-instance';
    try {
      writeFileSync(recordPath, JSON.stringify({ ...record, admission: { ...record.admission, childInstanceId: foreign },
        ready: { ...record.ready, identity: { ...record.ready.identity, instanceId: foreign } } }));
      assert.deepEqual(await peer.observe(f.location), { state: 'uncertain' }, 'a different live IPC identity cannot be reused');
      assert.deepEqual(await projection(), { state: 'conflict' });
    } finally { writeFileSync(recordPath, original); }
    let completed = false;
    const stopped = f.manager().execute({ protocolVersion: 1, installationId: f.location.installationId, operationId: 'stop', action: 'stop' })
      .then(result => { completed = true; return result; });
    void stopped.catch(() => {});
    assert.ok(await waitFor(() => existsSync(join(f.home, 'fixture-draining'))));
    assert.equal(completed, false);
    assert.equal(probeDataLease(f.location), 'held');
    const draining = await peer.observe(f.location);
    assert.equal(draining.state === 'present' && draining.identity.state, 'draining');
    const exact = readPrivateControlRecord(join(f.home, 'install/operations/stop/shutdown.json')) as ShutdownRequest;
    const fake = createConnection(exact.completionEndpoint);
    const untrustedClosed = once(fake, 'close');
    await once(fake, 'connect');
    fake.end(JSON.stringify({ operationId: exact.operationId, instanceId: exact.expectedInstanceId,
      completionNonce: 'a'.repeat(64), resourceOwnershipReleased: true }) + '\n');
    await untrustedClosed;
    assert.equal(completed, false, 'a forged completion may not take the place of wrapper exit');
    assert.equal(probeDataLease(f.location), 'held');
    const immediate = { protocolVersion: 1, installationId: f.location.installationId, operationId: 'stop', action: 'stop', shutdownMode: 'immediate' };
    for (let attempt = 0; attempt < 2; attempt++) {
      await assert.rejects(forwardImmediate(f.location, immediate), { code: 'shutdown-immediate-unsupported' });
      assert.equal(completed, false, 'a rejected override does not finish the graceful stop');
    }
    writeFileSync(join(f.home, 'fixture-release-drain'), 'release');
    assert.equal((await stopped).state.phase, 'stopped');
    assert.deepEqual(await closed, [0, null]);
    const recovered = await peer.reconcileShutdown(f.location, exact);
    assert.equal(recovered?.completionNonce, exact.completionNonce);
    assert.equal(await peer.reconcileShutdown(f.location, { ...exact, completionNonce: 'e'.repeat(64) }), undefined);
    const repeated = { protocolVersion: 1, installationId: f.location.installationId, operationId: 'repeat-stop', action: 'stop' };
    const alreadyStopped = await f.manager().execute(repeated);
    assert.equal(alreadyStopped.state.phase, 'stopped');
    assert.deepEqual(await f.manager().execute(repeated), alreadyStopped);
    const absence = await peer.observe(f.location);
    assert.equal(absence.state, 'absent');
    assert.deepEqual(await projection(), absence);
    assert.equal(existsSync(f.location.daemonEndpoint.address), false);
    const receipt = join(f.home, 'install/shutdown-receipts/stop', exact.completionNonce + '.json');
    const retained = receipt + '.held';
    renameSync(receipt, retained);
    assert.equal(await peer.reconcileShutdown(f.location, exact), undefined);
    assert.deepEqual(await peer.observe(f.location), { state: 'uncertain' });
    assert.deepEqual(await projection(), { state: 'uncertain' });
    renameSync(retained, receipt);
    const started = await f.manager().execute({ ...repeated, operationId: 'start-after-no-op', action: 'start' });
    assert.equal(started.state.phase, 'ready', JSON.stringify(started));
    assert.equal(f.state.activations.length, 1);
    await assert.rejects(f.manager().execute(repeated), { code: 'operation-conflict' });
  } finally {
    await stopOwnedChildren(children);
    await f.cleanup();
  }
});


test('explicit restart recovery resumes the original drain and waits for exact exit before activating', {
  timeout: 30_000,
}, async () => {
  const f = await managerFixture(), children: ChildProcess[] = [];
  try {
    const { closed } = await startAdmitted(f, children);
    const peer = lifecycleShutdownPeer(700);
    Object.assign(f.peers.lifecycle!, peer);
    const pending = f.manager().execute({
      protocolVersion: 1, installationId: f.location.installationId, operationId: 'restart', action: 'restart',
    });
    void pending.catch(() => {});
    assert.ok(await waitFor(() => existsSync(join(f.home, 'fixture-draining'))), 'the incumbent accepted graceful shutdown');
    assert.equal(probeDataLease(f.location), 'held');
    assert.equal(f.state.activations.length, 0);
    const result = await pending;
    assert.equal(result.state.phase, 'blocked');
    assert.equal(result.state.errorCode, 'shutdown-uncertain');
    assert.equal(f.state.activations.length, 0, 'completion timeout is not exit or authorization to launch');
    const exact = readPrivateControlRecord(join(f.home, 'install/operations/restart/shutdown.json')) as ShutdownRequest;
    assert.equal(await peer.reconcileShutdown(f.location, exact), undefined);
    const discovery = join(f.home, 'install/operations/restart/control.json');
    const oldOwner = readFileSync(discovery, 'utf8');
    Object.assign(f.peers.lifecycle!, lifecycleShutdownPeer(8_000));
    const recovery = f.manager().execute({
      protocolVersion: 1, installationId: f.location.installationId, operationId: 'restart', action: 'retry-migration',
    });
    void recovery.catch(() => {});
    assert.ok(await waitFor(() => readFileSync(discovery, 'utf8') !== oldOwner));
    assert.deepEqual(readPrivateControlRecord(join(f.home, 'install/operations/restart/shutdown.json')), exact);
    await assert.rejects(forwardImmediate(f.location, {
      protocolVersion: 1, installationId: f.location.installationId, operationId: 'restart', action: 'stop', shutdownMode: 'immediate',
    }), { code: 'shutdown-immediate-unsupported' });
    assert.equal(f.state.activations.length, 0);
    writeFileSync(join(f.home, 'fixture-release-drain'), 'release');
    assert.deepEqual(await closed, [0, null]);
    assert.equal((await recovery).state.phase, 'ready');
    assert.equal(f.state.activations.length, 1);
    assert.equal((await peer.reconcileShutdown(f.location, exact))?.resourceOwnershipReleased, true);
  } finally {
    await stopOwnedChildren(children);
    await f.cleanup();
  }
});

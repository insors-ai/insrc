import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import type { ChildProcess } from 'node:child_process';
import { ControllerStore, readPrivateControlRecord } from '../controller-store.js';
import { probeDataLease } from '../daemon-data-lease.js';
import { lifecycleShutdownPeer } from '../lifecycle-peer.js';
import type { LiveAdmissionReference } from '../live-admission.js';
import type { LifetimeEvent } from '../lifetime-wrapper.js';
import type { LaunchAdmission, ShutdownRequest } from '../peer-contracts.js';
import { managerFixture } from './_manager-fixture.js';
import { childLine, spawnFixture, stopOwnedChildren, waitFor } from '../../daemon/tools/__tests__/_proc.js';

const managerEntry = fileURLToPath(new URL('./live-admission-fixture.mjs', import.meta.url));
const wrapperEntry = fileURLToPath(new URL('./lifecycle-peer-fixture.mjs', import.meta.url));
const leaseProbe = fileURLToPath(new URL('./daemon-data-lease-fixture.mjs', import.meta.url));

test('an absent endpoint and an actor-released data lease leave selected daemon observation uncertain', async () => {
  const f = await managerFixture(), children: ChildProcess[] = [];
  try {
    const probe = spawnFixture(process.execPath, [leaseProbe, f.home, 'probe'], { stdio: ['ignore', 'pipe', 'pipe'] });
    children.push(probe); f.capture?.trackChild(probe);
    const closed = once(probe, 'close');
    assert.equal((await childLine(probe)).trim(), 'acquired');
    assert.deepEqual(await closed, [0, null]);
    assert.equal(probeDataLease(f.location), 'released');
    assert.deepEqual(await lifecycleShutdownPeer().observe(f.location), { state: 'uncertain' });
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
    const original = spawnFixture(process.execPath, ['--import', 'tsx/esm', managerEntry, 'owner', f.home], { stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(original); f.capture?.trackChild(original);
    const session = JSON.parse(await childLine(original, 10_000)) as { admission: LaunchAdmission; reference: LiveAdmissionReference };
    f.capture?.allowFixtureSocket(session.reference.endpoint, original);
    const wrapper = spawnFixture(process.execPath, [wrapperEntry, 'wrapper'], {
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, INSRC_HOME: f.home, INSRC_MODE: 'probe-worker' },
    });
    children.push(wrapper); f.capture?.trackChild(wrapper);
    const events: LifetimeEvent[] = [];
    wrapper.on('message', (event: LifetimeEvent) => events.push(event));
    const closed = once(wrapper, 'close');
    wrapper.send(session);
    assert.ok(await waitFor(() => events.some(event => event.kind === 'ready')));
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
    const peer = lifecycleShutdownPeer(9_000);
    Object.assign(f.peers.lifecycle!, peer);
    const observed = await peer.observe(f.location);
    assert.equal(observed.state, 'present');
    if (observed.state !== 'present') assert.fail('selected daemon unavailable');
    assert.equal(observed.identity.instanceId, session.admission.childInstanceId);
    let completed = false;
    const stopped = f.manager().execute({ protocolVersion: 1, installationId: f.location.installationId, operationId: 'stop', action: 'stop' })
      .then(result => { completed = true; return result; });
    void stopped.catch(() => {});
    assert.ok(await waitFor(() => existsSync(join(f.home, 'fixture-draining'))));
    assert.equal(completed, false);
    assert.equal(probeDataLease(f.location), 'held');
    const draining = await peer.observe(f.location);
    assert.equal(draining.state === 'present' && draining.identity.state, 'draining');
    writeFileSync(join(f.home, 'fixture-release-drain'), 'release');
    assert.equal((await stopped).state.phase, 'stopped');
    assert.deepEqual(await closed, [0, null]);
    const exact = readPrivateControlRecord(join(f.home, 'install/operations/stop/shutdown.json')) as ShutdownRequest;
    const recovered = await peer.reconcileShutdown(f.location, exact);
    assert.equal(recovered?.completionNonce, exact.completionNonce);
    assert.equal(await peer.reconcileShutdown(f.location, { ...exact, completionNonce: 'e'.repeat(64) }), undefined);
    assert.equal((await peer.observe(f.location)).state, 'absent');
    rmSync(join(f.home, 'install/shutdown-receipts/stop', exact.completionNonce + '.json'));
    assert.equal(await peer.reconcileShutdown(f.location, exact), undefined);
    assert.deepEqual(await peer.observe(f.location), { state: 'uncertain' });
  } finally {
    await stopOwnedChildren(children);
    await f.cleanup();
  }
});

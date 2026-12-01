import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { once } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { probeDataLease } from '../daemon-data-lease.js';
import { readDaemonIdentity } from '../daemon-identity-record.js';
import { waitFor } from '../../daemon/tools/__tests__/_proc.js';
import { readPrivateControlRecord } from '../controller-store.js';
import { resolveInstalledControl } from '../installed-receipt.js';
import { lifecyclePeer } from '../lifecycle-peer.js';
import type { LaunchAdmission } from '../peer-contracts.js';
import { runtimeStorePaths } from '../runtime-policy.js';
import { installedControlFixture } from './_installed-control-fixture.js';
import { managerFixture } from './_manager-fixture.js';


test('the admitted manager activates the verified private runtime and reconciles only its exact ready incarnation', {
  timeout: 360_000,
}, async t => {
  const f = await managerFixture();
  const originalMode = process.env['INSRC_MODE'];
  process.env['INSRC_MODE'] = 'probe-worker';
  let wrapperClosed: Promise<unknown[]> | undefined;
  let wrapperExited = false;
  let manager: ReturnType<typeof f.manager> | undefined;
  try {
    const entry = join(f.old.directory, f.old.manifest.daemonEntry);
    cpSync(fileURLToPath(new URL('../../../out', import.meta.url)), join(f.old.directory, 'out'), { recursive: true });
    mkdirSync(dirname(entry), { recursive: true });
    const fixture = readFileSync(new URL('./lifecycle-peer-fixture.mjs', import.meta.url), 'utf8');
    writeFileSync(entry, fixture.replaceAll('../../../out/', '../'));
    const runtime = await installedControlFixture(f.location, f.target, f.old, f.capture);
    assert.ok(f.capture);
    const dependencies = join(f.old.directory, 'node_modules');
    symlinkSync(fileURLToPath(new URL('../../../node_modules', import.meta.url)), dependencies, 'junction');
    f.capture.allowFixtureSymlink(dependencies);
    const originalFork = childProcess.fork;
    const fork = t.mock.method(childProcess, 'fork', (...args: Parameters<typeof originalFork>) => {
      const child = originalFork(...args);
      if (args[0] === join(f.old.directory, 'out/installer/lifetime-entry.js')) {
        wrapperExited = false;
        wrapperClosed = once(child, 'close');
        queueMicrotask(() => {
          child.ref();
          child.channel?.ref();
        });
        const retained = wrapperClosed;
        void retained.then(() => { if (wrapperClosed === retained) wrapperExited = true; }, () => {});
        f.capture!.trackResource(wrapperClosed.then(([code, signal]) => { assert.deepEqual([code, signal], [0, null]); }));
      }
      return child;
    });
    syncBuiltinESMExports();
    t.after(() => { fork.mock.restore(); syncBuiltinESMExports(); });
    const peer = lifecyclePeer(f.location, f.target);
    await t.test('activation with a missing selected runtime refuses before spawning the lifetime wrapper', async () => {
      const unavailable: LaunchAdmission = {
        schemaVersion: 1, purpose: 'activation', installationId: f.location.installationId,
        operationId: 'missing-runtime', candidateReleaseId: f.old.releaseId,
        candidateInventorySha256: f.old.inventorySha256, sessionId: 'missing-runtime-session',
        childInstanceId: 'missing-runtime-instance', completionNonce: 'a'.repeat(64),
        ownerNonce: 'b'.repeat(64), controllerRevision: 1,
        receiptPath: join(f.home, 'install/receipts/missing-runtime/missing-runtime-session.json'),
      };
      const selected = runtimeStorePaths(f.home, runtime.identity).root;
      const retained = join(dirname(selected), 'fixture-runtime-absent');
      renameSync(selected, retained);
      try {
        await assert.rejects(peer.activate(f.old, unavailable, () => {
          assert.fail('a missing runtime reached live launch admission');
        }), { code: 'runtime-invalid' });
        assert.equal(fork.mock.callCount(), 0);
        assert.equal(probeDataLease(f.location), 'absent');
      } finally { renameSync(retained, selected); }
    });
    const initial = f.state.observation;
    assert.equal(initial.state, 'present');
    if (initial.state !== 'present') assert.fail('fixture predecessor missing');
    let firstStart = true;
    f.peers.lifecycle = { ...peer, observe: async location => firstStart
      ? { state: 'absent', resourceOwnershipReleased: true, evidence: { kind: 'observed-exit', identity: initial.identity } }
      : peer.observe(location) };
    f.peers.bundle!.open = async (location, id) => (await resolveInstalledControl(location, id, f.target)).candidate;
    const nativeSmoke = process.platform === 'darwin' && process.arch === 'arm64';
    if (nativeSmoke) writeFileSync(join(f.home, 'fixture-native-stores'), 'enabled');
    manager = f.manager();
    const started = await manager.execute({
      protocolVersion: 1, installationId: f.location.installationId, operationId: 'start', action: 'start',
    });
    firstStart = false;
    assert.equal(started.state.phase, 'ready', JSON.stringify(started));
    const { runtime: actualRuntime } = JSON.parse(readFileSync(join(f.home, 'fixture-processes.json'), 'utf8')) as { runtime: string };
    assert.ok(wrapperClosed, 'the real detached wrapper was launched');
    const admission = readPrivateControlRecord(join(f.home, 'install/operations/start/admission.json')) as LaunchAdmission;
    const evidence = await peer.reconcileActivation(f.old, admission);
    assert.equal(actualRuntime, runtime.node);
    assert.equal(evidence?.identity.instanceId, admission.childInstanceId);
    assert.equal(evidence?.sessionId, admission.sessionId);
    assert.equal(evidence?.completionNonce, admission.completionNonce);
    assert.equal(evidence?.candidateInventorySha256, admission.candidateInventorySha256);
    assert.deepEqual(evidence?.endpoint, f.location.daemonEndpoint);
    for (const changed of [
      { childInstanceId: 'foreign' }, { completionNonce: 'f'.repeat(64) }, { candidateInventorySha256: 'f'.repeat(64) },
    ]) assert.equal(await peer.reconcileActivation(f.old, { ...admission, ...changed }), undefined);
    await assert.rejects(peer.launchMigration(f.old, { ...admission, purpose: 'migration' }, () => {
      assert.fail('absent migration capability opened a live admission');
    }), { code: 'migration-unavailable' });
    if (nativeSmoke) await t.test('macOS restarts the exact release after graceful and native immediate exit and reopens both stores', async () => {
      const releaseDrain = join(f.home, 'fixture-release-drain');
      const draining = join(f.home, 'fixture-draining');
      function instance() {
        const current = readDaemonIdentity(f.location)?.ready.identity;
        assert.ok(current);
        assert.equal(current.releaseId, f.old.releaseId);
        assert.equal(probeDataLease(f.location), 'held');
        return current.instanceId;
      }
      function stores(id: string, generation: number) {
        const evidence = JSON.parse(readFileSync(join(f.home, 'fixture-store-' + id), 'utf8'));
        assert.deepEqual(evidence, {
          generation, lmdbPrevious: generation - 1,
          lancePrevious: Array.from({ length: generation }, (_, index) => index),
        });
      }
      const first = instance();
      stores(first, 1);
      const firstClosure = wrapperClosed;
      writeFileSync(releaseDrain, 'release');
      const restarted = await manager!.execute({
        protocolVersion: 1, installationId: f.location.installationId, operationId: 'graceful-restart', action: 'restart',
      });
      assert.equal(restarted.state.phase, 'ready', JSON.stringify(restarted));
      assert.deepEqual(await firstClosure, [0, null]);
      assert.ok(existsSync(join(f.home, 'fixture-closed-' + first)));
      const second = instance();
      assert.notEqual(second, first);
      stores(second, 2);
      rmSync(releaseDrain);
      rmSync(draining);
      const secondClosure = wrapperClosed;
      const requested = manager!.execute({
        protocolVersion: 1, installationId: f.location.installationId, operationId: 'override-restart', action: 'restart',
      });
      try {
        assert.equal(await waitFor(() => existsSync(draining), 15_000), true);
        assert.equal(probeDataLease(f.location), 'held');
        const ack = await f.manager().execute({
          protocolVersion: 1, installationId: f.location.installationId, operationId: 'override-restart', action: 'stop',
          shutdownMode: 'immediate',
        });
        assert.equal(ack.state.phase, 'quiescing');
      } finally {
        const result = await requested;
        assert.equal(result.state.phase, 'ready', JSON.stringify(result));
      }
      assert.deepEqual(await secondClosure, [0, null]);
      assert.equal(existsSync(join(f.home, 'fixture-closed-' + second)), false);
      const third = instance();
      assert.notEqual(third, second);
      stores(third, 3);
    });
    writeFileSync(join(f.home, 'fixture-release-drain'), 'release');
    const stopped = await manager.execute({
      protocolVersion: 1, installationId: f.location.installationId, operationId: 'stop', action: 'stop',
    });
    assert.equal(stopped.state.phase, 'stopped', JSON.stringify(stopped));
    assert.equal(probeDataLease(f.location), 'released');
  } finally {
    if (wrapperClosed && !wrapperExited && manager) {
      writeFileSync(join(f.home, 'fixture-release-drain'), 'release');
      await manager.execute({
        protocolVersion: 1, installationId: f.location.installationId, operationId: 'fixture-cleanup', action: 'stop',
      }).catch(() => undefined);
    }
    if (originalMode === undefined) delete process.env['INSRC_MODE']; else process.env['INSRC_MODE'] = originalMode;
    await f.cleanup();
  }
});

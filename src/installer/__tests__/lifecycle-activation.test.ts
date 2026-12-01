import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { once } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import { connect } from 'node:net';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { dependencyPort, dependencyReadIo } from '../dependencies.js';
import { probeDataLease } from '../daemon-data-lease.js';
import { readDaemonIdentity } from '../daemon-identity-record.js';
import { spawnFixture, waitFor } from '../../daemon/tools/__tests__/_proc.js';
import { readPrivateControlRecord } from '../controller-store.js';
import { resolveInstalledControl } from '../installed-receipt.js';
import { lifecyclePeer } from '../lifecycle-peer.js';
import type { LaunchAdmission } from '../peer-contracts.js';
import { runtimeStorePaths } from '../runtime-policy.js';
import { guardLifecycleCommands } from './lifecycle-command-guard-fixture.mjs';
import { installedControlFixture } from './_installed-control-fixture.js';
import { managerFixture } from './_manager-fixture.js';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
import { operationTimeBudgets, qualificationAdmitted } from '../operation-time-budgets.mjs';
import type { DaemonStatus } from '../../shared/types.js';

const budgets = operationTimeBudgets();
const activationTimeout = budgets.profile === 'slow-vm' ? budgets.manager.fileMs : 360_000;

async function startIndependentOllama(serveTags = false) {
  const owner = await ownedRuntimeHome('insrc-ollama-peer-');
  try {
    const bin = join(owner.root, 'bin');
    mkdirSync(bin);
    const launcher = join(bin, 'ollama');
    const commands = join(owner.root, 'commands.log');
    const requests = join(owner.root, 'requests.log');
    const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
    const fixture = fileURLToPath(new URL('./lifecycle-ollama-fixture.mjs', import.meta.url));
    writeFileSync(launcher, [
      '#!/bin/sh',
      'printf "%s\\n" "$*" >> ' + quote(commands),
      '[ "$#" -eq 1 ] && [ "$1" = serve ] || exit 64',
      'exec ' + quote(process.execPath) + ' ' + quote(fixture),
      '',
    ].join('\n'), { mode: 0o700 });
    const service = owner.trackChild(spawnFixture(launcher, ['serve'], {
      env: { ...process.env, INSRC_FIXTURE_OLLAMA_REQUESTS: requests, INSRC_FIXTURE_OLLAMA_TAGS: serveTags ? '1' : '0', NODE_OPTIONS: '', NODE_PATH: '' },
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    }));
    const closed = once(service, 'close');
    const [ready] = await Promise.race([
      once(service, 'message', { signal: AbortSignal.timeout(10_000) }),
      closed.then(result => assert.fail('Independent Ollama fixture exited: ' + JSON.stringify(result))),
    ]) as [{ port: number; instance: string }];
    const endpoint = 'http://127.0.0.1:' + ready.port;
    return {
      home: owner.root, bin, endpoint,
      async assertRunning() {
        assert.equal(service.exitCode, null);
        const reply = await fetch(endpoint + '/api/version', { signal: AbortSignal.timeout(3_000) });
        assert.equal(reply.status, 200);
        assert.deepEqual(await reply.json(), { version: '0.0.1-fixture', instance: ready.instance });
        assert.equal(readFileSync(commands, 'utf8'), 'serve\n');
        const observed = readFileSync(requests, 'utf8').trim().split('\n');
        assert.ok(observed.every(line => line === 'GET /api/version' || (serveTags && line === 'GET /api/tags')));
        if (serveTags) assert.ok(observed.includes('GET /api/tags'));
      },
      async close() {
        try {
          if (service.connected) service.send('fixture-close');
          assert.deepEqual(await closed, [0, null]);
        } finally { await owner.cleanup(); }
      },
    };
  } catch (error) {
    await owner.cleanup();
    throw error;
  }
}

test('the admitted manager activates the verified private runtime and reconciles only its exact ready incarnation', {
  timeout: activationTimeout,
}, async t => {
  const f = await managerFixture();
  const originalMode = process.env['INSRC_MODE'];
  const originalPath = process.env['PATH'];
  let ollama: Awaited<ReturnType<typeof startIndependentOllama>> | undefined;
  let restoreCommands: (() => void) | undefined;
  process.env['INSRC_MODE'] = 'probe-worker';
  let wrapperClosed: Promise<unknown[]> | undefined;
  let wrapperExited = false;
  let manager: ReturnType<typeof f.manager> | undefined;
  try {
    const entry = join(f.old.directory, f.old.manifest.daemonEntry);
    cpSync(fileURLToPath(new URL('../../../out', import.meta.url)), join(f.old.directory, 'out'), { recursive: true });
    mkdirSync(dirname(entry), { recursive: true });
    const fixture = readFileSync(new URL('./lifecycle-peer-fixture.mjs', import.meta.url), 'utf8');
    const wrapper = join(f.old.directory, 'out/installer/lifetime-entry.js');
    const guardModule = 'fixture-lifecycle-command-guard.mjs';
    const guard = readFileSync(new URL('./lifecycle-command-guard-fixture.mjs', import.meta.url));
    writeFileSync(join(dirname(wrapper), guardModule), guard);
    const guardPrelude = (path: string) => 'import { guardInstalledLifecycleCommands } from ' + JSON.stringify(path) + ';\nguardInstalledLifecycleCommands();\n';
    writeFileSync(entry, guardPrelude('../installer/' + guardModule) + fixture.replaceAll('../../../out/', '../'));
    writeFileSync(wrapper, guardPrelude('./' + guardModule) + readFileSync(wrapper, 'utf8'));
    const runtime = await installedControlFixture(f.location, f.target, f.old, f.capture);
    assert.ok(f.capture);
    const dependencies = join(f.old.directory, 'node_modules');
    symlinkSync(fileURLToPath(new URL('../../../node_modules', import.meta.url)), dependencies, 'junction');
    f.capture.allowFixtureSymlink(dependencies);
    const originalFork = childProcess.fork;
    const fork = t.mock.method(childProcess, 'fork', (...args: Parameters<typeof originalFork>) => {
      const child = originalFork(...args);
      if (args[0] === wrapper) {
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
    f.peers.bundle!.open = async (location, id, integrity) => (await resolveInstalledControl(location, id, f.target, { integrity })).candidate;
    const nativeSmoke = process.platform === 'darwin' && process.arch === 'arm64';
    if (nativeSmoke) {
      writeFileSync(join(f.home, 'fixture-native-stores'), 'enabled');
      ollama = await startIndependentOllama();
      const independent = ollama;
      process.env['PATH'] = independent.bin;
      writeFileSync(join(f.home, 'config.json'), JSON.stringify({ models: { local: { host: independent.endpoint } } }));
      f.peers.dependencies = dependencyPort(f.target, f.location, {
        runtime, userHome: independent.home, environment: { PATH: independent.bin },
        policies: [],
        io: {
          ...dependencyReadIo,
          async stat(file) {
            if (!file.startsWith(independent.home + sep) && !file.startsWith(f.home + sep)) {
              throw Object.assign(new Error('Outside fixture installation'), { code: 'ENOENT' });
            }
            return dependencyReadIo.stat(file);
          },
        },
      });
      const report = await f.peers.dependencies.inspect(f.location);
      assert.equal(report.ollama, 'ready', JSON.stringify(report));
      await independent.assertRunning();
    }
    restoreCommands = guardLifecycleCommands(f.home, wrapper, runtime.node);
    manager = f.manager();
    const base = { protocolVersion: 1, installationId: f.location.installationId, operationId: 'start' };
    const logRoot = join(f.home, 'install/logs');
    writeFileSync(logRoot, 'fixture denies log reservation', { mode: 0o600 });
    const interrupted = await manager.execute({ ...base, action: 'start' });
    assert.equal(interrupted.state.phase, 'blocked');
    assert.equal(interrupted.state.errorCode, 'lifetime-unavailable');
    assert.equal(fork.mock.callCount(), 0);
    const failedAdmission = readPrivateControlRecord(join(f.home, 'install/operations/start/admission.json')) as LaunchAdmission;
    rmSync(logRoot);
    const started = await manager.execute({ ...base, action: 'retry-migration' });
    firstStart = false;
    assert.equal(started.state.phase, 'ready', JSON.stringify(started));
    await ollama?.assertRunning();
    const { runtime: actualRuntime, profile, qualified } = JSON.parse(readFileSync(join(f.home, 'fixture-processes.json'), 'utf8')) as {
      runtime: string; profile: string; qualified: boolean;
    };
    assert.ok(wrapperClosed, 'the real detached wrapper was launched');
    const admission = readPrivateControlRecord(join(f.home, 'install/operations/start/admission.json')) as LaunchAdmission;
    const evidence = await peer.reconcileActivation(f.old, admission);
    assert.equal(actualRuntime, runtime.node);
    assert.equal(profile, operationTimeBudgets().profile);
    assert.equal(qualified, qualificationAdmitted());
    assert.notEqual(admission.sessionId, failedAdmission.sessionId);
    assert.notEqual(admission.completionNonce, failedAdmission.completionNonce);
    assert.equal(evidence?.identity.instanceId, admission.childInstanceId);
    assert.equal(evidence?.sessionId, admission.sessionId);
    assert.equal(evidence?.completionNonce, admission.completionNonce);
    assert.equal(evidence?.candidateInventorySha256, admission.candidateInventorySha256);
    assert.deepEqual(evidence?.endpoint, f.location.daemonEndpoint);
    for (const changed of [
      { childInstanceId: 'foreign' }, { completionNonce: 'f'.repeat(64) }, { candidateInventorySha256: 'f'.repeat(64) },
    ]) assert.equal(await peer.reconcileActivation(f.old, { ...admission, ...changed }), undefined);
    assert.equal(probeDataLease(f.location), 'held');
    await assert.rejects(peer.launchMigration(f.old, { ...admission, purpose: 'migration' }, () => {
      assert.fail('a running daemon cannot admit a migration actor');
    }), { code: 'shutdown-uncertain' });
    assert.deepEqual(await peer.reconcileActivation(f.old, admission), evidence);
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
      await ollama?.assertRunning();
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
      await ollama?.assertRunning();
    });
    writeFileSync(join(f.home, 'fixture-release-drain'), 'release');
    const stopped = await manager.execute({
      protocolVersion: 1, installationId: f.location.installationId, operationId: 'stop', action: 'stop',
    });
    assert.equal(stopped.state.phase, 'stopped', JSON.stringify(stopped));
    assert.equal(probeDataLease(f.location), 'released');
    if (ollama) await t.test('an independent Ollama service survives real daemon start, restart, immediate override and stop', async () => {
      await ollama!.assertRunning();
    });
    await t.test('the live manager, wrapper and daemon perform lifecycle operations without PID or signal commands', () => {
      assert.equal(existsSync(join(f.home, 'fixture-forbidden-lifecycle-command')), false);
    });
  } finally {
    restoreCommands?.();
    if (wrapperClosed && !wrapperExited && manager) {
      writeFileSync(join(f.home, 'fixture-release-drain'), 'release');
      await manager.execute({
        protocolVersion: 1, installationId: f.location.installationId, operationId: 'fixture-cleanup', action: 'stop',
      }).catch(() => undefined);
    }
    if (originalMode === undefined) delete process.env['INSRC_MODE']; else process.env['INSRC_MODE'] = originalMode;
    if (originalPath === undefined) delete process.env['PATH']; else process.env['PATH'] = originalPath;
    try { await f.cleanup(); } finally { await ollama?.close(); }
  }
});

test('the full daemon application starts, serves IPC, drains a half-open client, and restarts in an isolated home', {
  timeout: activationTimeout, skip: process.platform !== 'darwin' || process.arch !== 'arm64',
}, async t => {
  const f = await managerFixture();
  const originalMode = process.env['INSRC_MODE'];
  const originalRepoConfig = process.env['INSRC_REPO_CONFIG'];
  let ollama: Awaited<ReturnType<typeof startIndependentOllama>> | undefined;
  const sockets = new Set<ReturnType<typeof connect>>();
  const closed: Promise<unknown[]>[] = [];
  const base = { protocolVersion: 1, installationId: f.location.installationId };
  const manager = f.manager();
  let started = false;
  try {
    cpSync(fileURLToPath(new URL('../../../out', import.meta.url)), join(f.old.directory, 'out'), { recursive: true });
    await installedControlFixture(f.location, f.target, f.old, f.capture);
    const dependencies = join(f.old.directory, 'node_modules');
    symlinkSync(fileURLToPath(new URL('../../../node_modules', import.meta.url)), dependencies, 'junction');
    f.capture!.allowFixtureSymlink(dependencies);
    ollama = await startIndependentOllama(true);
    process.env['INSRC_MODE'] = 'probe-worker';
    process.env['INSRC_REPO_CONFIG'] = join(f.home, 'repo-config.json');
    writeFileSync(join(f.home, 'config.json'), JSON.stringify({
      models: { local: { host: ollama.endpoint, embeddingModel: 'qwen3-embedding:0.6b' } },
    }));
    const originalFork = childProcess.fork;
    const fork = t.mock.method(childProcess, 'fork', (...args: Parameters<typeof originalFork>) => {
      const child = originalFork(...args);
      if (args[0] === join(f.old.directory, 'out/installer/lifetime-entry.js')) {
        const closure = once(child, 'close');
        closed.push(closure);
        queueMicrotask(() => { child.ref(); child.channel?.ref(); });
        f.capture!.trackResource(closure.then(result => { assert.deepEqual(result, [0, null]); }));
      }
      return child;
    });
    syncBuiltinESMExports();
    t.after(() => { fork.mock.restore(); syncBuiltinESMExports(); });
    const peer = lifecyclePeer(f.location, f.target);
    const observation = f.state.observation;
    if (observation.state !== 'present') assert.fail('fixture predecessor missing');
    f.peers.lifecycle = { ...peer, observe: async location => started ? peer.observe(location) : {
      state: 'absent', resourceOwnershipReleased: true, evidence: { kind: 'observed-exit', identity: observation.identity },
    } };
    f.peers.bundle!.open = async (location, id, integrity) => (await resolveInstalledControl(location, id, f.target, { integrity })).candidate;
    const status = async () => {
      const socket = connect({ path: f.location.daemonEndpoint.address, allowHalfOpen: true });
      sockets.add(socket);
      socket.once('close', () => sockets.delete(socket));
      const signal = AbortSignal.timeout(15_000);
      await once(socket, 'connect', { signal });
      const response = new Promise<string>((resolve, reject) => {
        let line = '';
        socket.setEncoding('utf8');
        socket.on('data', chunk => { line += String(chunk); if (line.includes('\n')) resolve(line.split('\n')[0]!); });
        socket.once('error', reject);
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
      socket.write('{"id":1,"method":"daemon.status"}\n');
      const { result, error } = JSON.parse(await response) as { result?: DaemonStatus; error?: unknown };
      assert.equal(error, undefined);
      assert.ok(result && result.uptime >= 0);
      assert.deepEqual(result.repos, []);
      return socket;
    };
    const first = await manager.execute({ ...base, operationId: 'app-start', action: 'start' });
    assert.equal(first.state.phase, 'ready', JSON.stringify(first));
    started = true;
    const before = readDaemonIdentity(f.location)?.ready.identity;
    assert.ok(before);
    assert.equal(probeDataLease(f.location), 'held');
    const idle = await status();
    const drained = once(idle, 'end');
    const restarted = await manager.execute({ ...base, operationId: 'app-restart', action: 'restart' });
    assert.equal(restarted.state.phase, 'ready', JSON.stringify(restarted));
    await drained;
    assert.equal(idle.writableEnded, false);
    idle.destroy();
    assert.deepEqual(await closed[0], [0, null]);
    const after = readDaemonIdentity(f.location)?.ready.identity;
    assert.ok(after);
    assert.equal(after.releaseId, before.releaseId);
    assert.notEqual(after.instanceId, before.instanceId);
    (await status()).destroy();
    const stopped = await manager.execute({ ...base, operationId: 'app-stop', action: 'stop' });
    assert.equal(stopped.state.phase, 'stopped', JSON.stringify(stopped));
    started = false;
    assert.deepEqual(await closed[1], [0, null]);
    assert.equal(probeDataLease(f.location), 'released');
    await ollama.assertRunning();
  } finally {
    for (const socket of sockets) socket.destroy();
    if (started) await manager.execute({ ...base, operationId: 'app-cleanup', action: 'stop' }).catch(() => undefined);
    if (originalMode === undefined) delete process.env['INSRC_MODE']; else process.env['INSRC_MODE'] = originalMode;
    if (originalRepoConfig === undefined) delete process.env['INSRC_REPO_CONFIG']; else process.env['INSRC_REPO_CONFIG'] = originalRepoConfig;
    try { await f.cleanup(); } finally { await ollama?.close(); }
  }
});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { once } from 'node:events';
import { chmodSync, cpSync, existsSync, fstatSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { syncBuiltinESMExports } from 'node:module';
import type { ChildProcess } from 'node:child_process';
import { ControllerStore } from '../controller-store.js';
import type { LiveAdmissionReference } from '../live-admission.js';
import type { LaunchAdmission } from '../peer-contracts.js';
import type { LifetimeEvent } from '../lifetime-wrapper.js';
import { publishMigrationExit, readMigrationExit, readShutdownExit } from '../lifetime-receipts.js';
import { operationTimeBudgets, qualificationEnvironment, qualificationNodeArguments } from '../operation-time-budgets.mjs';
import { managerFixture } from './_manager-fixture.js';
import { installedControlFixture } from './_installed-control-fixture.js';
import { childLine, spawnFixture, stopOwnedChildren, waitFor } from '../../daemon/tools/__tests__/_proc.js';

const managerEntry = fileURLToPath(new URL('./live-admission-fixture.mjs', import.meta.url));
const leaseEntry = fileURLToPath(new URL('./daemon-data-lease-fixture.mjs', import.meta.url));
const wrapperEntry = fileURLToPath(new URL('./lifetime-wrapper-fixture.mjs', import.meta.url));
const budgets = operationTimeBudgets();
const slowQualification = budgets.profile === 'slow-vm';

test('a detached wrapper and admitted child survive manager exit and only actual child exit completes shutdown', { timeout: 30_000 }, async () => {
  const f = await managerFixture(), children: ChildProcess[] = [];
  async function observeLease(): Promise<string> {
    const probe = spawnFixture(process.execPath, [leaseEntry, f.home, 'probe'], { stdio: ['ignore', 'pipe', 'pipe'] });
    children.push(probe); f.capture?.trackChild(probe);
    const closed = once(probe, 'close');
    const result = await childLine(probe);
    assert.deepEqual(await closed, [0, null]);
    return result.trim();
  }
  const frames: string[] = [];
  const completionAddress = join(f.home, 'sabcdefghij');
  const completionServer = createServer(socket => {
    socket.setEncoding('utf8');
    let message = '';
    socket.on('data', chunk => { message += chunk; });
    socket.once('end', () => { frames.push(message); });
  });
  try {
    await new Promise<void>((resolve, reject) => {
      completionServer.once('error', reject); completionServer.listen(completionAddress, resolve);
    });
    chmodSync(completionAddress, 0o600);
    const manager = spawnFixture(process.execPath, ['--import', 'tsx/esm', managerEntry, 'owner', f.home], { stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(manager); f.capture?.trackChild(manager);
    const session = JSON.parse(await childLine(manager, 10_000)) as { admission: LaunchAdmission; reference: LiveAdmissionReference };
    f.capture?.allowFixtureSocket(session.reference.endpoint, manager);
    const wrapper = spawnFixture(process.execPath, [wrapperEntry, 'wrapper'], {
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, INSRC_HOME: f.home },
    });
    children.push(wrapper); f.capture?.trackChild(wrapper);
    const events: LifetimeEvent[] = [];
    wrapper.on('message', (message: LifetimeEvent) => { events.push(message); });
    const wrapperClosed = once(wrapper, 'close');
    wrapper.send(session);
    assert.equal(await waitFor(() => events.some(event => event.kind === 'ready')), true);
    const ready = events.find(event => event.kind === 'ready');
    assert.equal(ready?.evidence.identity.instanceId, session.admission.childInstanceId);
    assert.equal(ready?.evidence.candidateInventorySha256, session.admission.candidateInventorySha256);
    const managerClosed = once(manager, 'close');
    manager.stdin!.end('exit\n');
    assert.deepEqual(await managerClosed, [0, null]);
    assert.equal(wrapper.exitCode, null);
    const controller = ControllerStore.acquire(f.location);
    controller.close();
    assert.equal(await waitFor(() => events.some(event => event.kind === 'uncertain' && event.code === 'child-channel-closed')), true);
    assert.equal(frames.length, 0);
    assert.equal(events.some(event => event.kind === 'exit'), false);
    assert.equal(existsSync(join(f.home, 'install/daemon-data.lock')), true);
    assert.equal(await observeLease(), 'busy');
    writeFileSync(join(f.home, 'fixture-allow-exit'), 'exit');
    assert.deepEqual(await wrapperClosed, [0, null]);
    assert.deepEqual(events.at(-1), { kind: 'exit', exit: { exitCode: 17, signal: null } });
    assert.equal(await observeLease(), 'acquired');
    assert.equal(await waitFor(() => frames.length === 1), true);
    assert.deepEqual(JSON.parse(frames[0]!), { operationId: 'stop', instanceId: session.admission.childInstanceId,
      completionNonce: 'e'.repeat(64), resourceOwnershipReleased: true });
    const shutdown = { operationId: 'stop', expectedInstanceId: session.admission.childInstanceId,
      mode: 'graceful' as const, completionEndpoint: completionAddress, completionNonce: 'e'.repeat(64) };
    assert.deepEqual(readShutdownExit(f.location, shutdown), JSON.parse(frames[0]!));
    assert.throws(() => readShutdownExit(f.location, { ...shutdown, completionNonce: 'd'.repeat(64) }));
  } finally {
    await stopOwnedChildren(children);
    await new Promise<void>(resolve => completionServer.close(() => resolve()));
    await f.cleanup();
  }
});

test('natural and failed migration exit receipts survive manager self-exit without a shutdown request', { timeout: 30_000 }, async () => {
  for (const code of [0, 17]) {
    const f = await managerFixture(), children: ChildProcess[] = [];
    try {
      const manager = spawnFixture(process.execPath, ['--import', 'tsx/esm', managerEntry, 'migration-owner', f.home],
        { stdio: ['pipe', 'pipe', 'pipe'] });
      children.push(manager); f.capture?.trackChild(manager);
      const session = JSON.parse(await childLine(manager, 10_000)) as { admission: LaunchAdmission; reference: LiveAdmissionReference };
      f.capture?.allowFixtureSocket(session.reference.endpoint, manager);
      assert.equal(session.admission.purpose, 'migration');
      const wrapper = spawnFixture(process.execPath, [wrapperEntry, 'wrapper'], {
        stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, INSRC_HOME: f.home },
      });
      children.push(wrapper); f.capture?.trackChild(wrapper);
      const events: LifetimeEvent[] = [];
      let receiptAtNotification: unknown;
      wrapper.on('message', (message: LifetimeEvent) => {
        if (message.kind === 'exit') {
          try { receiptAtNotification = readMigrationExit(f.location, session.admission); }
          catch (error) { receiptAtNotification = error; }
        }
        events.push(message);
      });
      const wrapperClosed = once(wrapper, 'close');
      wrapper.send(session);
      assert.equal(await waitFor(() => existsSync(join(f.home, 'fixture-migration-admitted'))), true);
      const managerClosed = once(manager, 'close');
      manager.stdin!.end('exit\n');
      assert.deepEqual(await managerClosed, [0, null]);
      assert.equal(wrapper.exitCode, null);
      assert.throws(() => readMigrationExit(f.location, session.admission));
      writeFileSync(join(f.home, 'fixture-allow-exit'), String(code));
      assert.deepEqual(await wrapperClosed, [0, null]);
      const observed = readMigrationExit(f.location, session.admission);
      assert.equal(observed.exitCode, code);
      assert.equal(observed.signal, null);
      assert.deepEqual(receiptAtNotification, observed);
      assert.deepEqual(events.at(-1), { kind: 'exit', exit: { exitCode: code, signal: null }, migrationReceipt: observed });
    } finally {
      await stopOwnedChildren(children);
      await f.cleanup();
    }
  }
});

test('the installed detached wrapper outlives its actual manager parent and unarmed exit leaves no shutdown receipt', {
  timeout: slowQualification ? budgets.manager.fileMs : 120_000,
}, async () => {
  const f = await managerFixture(), children: ChildProcess[] = [];
  try {
    const entry = join(f.old.directory, f.old.manifest.daemonEntry);
    mkdirSync(dirname(entry), { recursive: true });
    const source = readFileSync(wrapperEntry, 'utf8').replaceAll('../../../out/installer/', '../installer/');
    writeFileSync(entry, source);
    cpSync(fileURLToPath(new URL('../../../out/installer', import.meta.url)), join(f.old.directory, 'out/installer'), { recursive: true });
    await installedControlFixture(f.location, f.target, f.old, f.capture);
    assert.ok(f.capture);
    const dependencies = join(f.old.directory, 'node_modules');
    symlinkSync(fileURLToPath(new URL('../../../node_modules', import.meta.url)), dependencies, 'junction');
    f.capture.allowFixtureSymlink(dependencies);
    writeFileSync(join(f.home, 'fixture-unarmed'), 'yes');
    const manager = spawnFixture(process.execPath,
      qualificationNodeArguments(['--import', 'tsx/esm', managerEntry, 'detached-owner', f.home]),
      { stdio: ['pipe', 'pipe', 'pipe'], env: qualificationEnvironment(process.env) });
    children.push(manager); f.capture.trackChild(manager);
    const selected = JSON.parse(await childLine(manager, slowQualification ? budgets.runtime.verificationMs : 30_000)) as {
      admission: LaunchAdmission; reference: LiveAdmissionReference; wrapperPid: number;
      evidence: Extract<LifetimeEvent, {kind: 'ready'}>['evidence'];
    };
    f.capture.allowFixtureSocket(selected.reference.endpoint, manager);
    assert.equal(selected.evidence.identity.instanceId, selected.admission.childInstanceId);
    assert.ok(Number.isSafeInteger(selected.wrapperPid) && selected.wrapperPid > 1);
    const wrapperEnded = () => {
      // Signal zero probes only this fixture's original detached group.
      try { process.kill(-selected.wrapperPid, 0); return false; }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return true; throw error; }
    };
    assert.equal(wrapperEnded(), false);
    const finished = waitFor(wrapperEnded, 15_000);
    f.capture.trackResource(finished.then(closed => { assert.equal(closed, true, 'original detached wrapper group did not exit'); }));
    const managerClosed = once(manager, 'close');
    manager.stdin!.end('exit\n');
    assert.deepEqual(await managerClosed, [0, null]);
    assert.equal(wrapperEnded(), false);
    writeFileSync(join(f.home, 'fixture-allow-exit'), 'exit');
    assert.equal(await finished, true);
    assert.throws(() => readShutdownExit(f.location, {
      operationId: 'stop', expectedInstanceId: selected.admission.childInstanceId, mode: 'graceful',
      completionEndpoint: join(f.home, 'sabcdefghij'), completionNonce: 'e'.repeat(64),
    }), { code: 'lifetime-receipt-uncertain' });
  } finally {
    await stopOwnedChildren(children);
    await f.cleanup();
  }
});

test('missing readiness reports uncertainty while the wrapper retains its child through actual exit', { timeout: 30_000 }, async () => {
  const f = await managerFixture(), children: ChildProcess[] = [];
  try {
    writeFileSync(join(f.home, 'fixture-unarmed'), 'yes');
    writeFileSync(join(f.home, 'fixture-no-ready'), 'yes');
    const manager = spawnFixture(process.execPath, ['--import', 'tsx/esm', managerEntry, 'owner', f.home], { stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(manager); f.capture?.trackChild(manager);
    const session = JSON.parse(await childLine(manager, 10_000)) as { admission: LaunchAdmission; reference: LiveAdmissionReference };
    f.capture?.allowFixtureSocket(session.reference.endpoint, manager);
    const wrapper = spawnFixture(process.execPath, [wrapperEntry, 'wrapper'], {
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, INSRC_HOME: f.home },
    });
    children.push(wrapper); f.capture?.trackChild(wrapper);
    const events: LifetimeEvent[] = [];
    wrapper.on('message', (event: LifetimeEvent) => { events.push(event); });
    const closed = once(wrapper, 'close');
    wrapper.send(session);
    assert.equal(await waitFor(() => events.some(event => event.kind === 'uncertain' && event.code === 'child-readiness-timeout')), true);
    assert.equal(await waitFor(() => events.some(event => event.kind === 'uncertain' && event.code === 'child-log-unavailable')), true);
    assert.equal(events.some(event => event.kind === 'exit'), false);
    assert.equal(wrapper.exitCode, null);
    writeFileSync(join(f.home, 'fixture-allow-exit'), 'exit');
    assert.deepEqual(await closed, [0, null]);
    assert.deepEqual(events.at(-1), { kind: 'exit', exit: { exitCode: 17, signal: null } });
    const ownerClosed = once(manager, 'close');
    manager.stdin!.end('exit\n');
    assert.deepEqual(await ownerClosed, [0, null]);
  } finally {
    await stopOwnedChildren(children);
    await f.cleanup();
  }
});

test('wrapper loss and missing receipt block a replacement even after the original child exits', { timeout: 30_000 }, async () => {
  const f = await managerFixture(), children: ChildProcess[] = [];
  try {
    const manager = spawnFixture(process.execPath, ['--import', 'tsx/esm', managerEntry, 'migration-owner', f.home],
      { stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(manager); f.capture?.trackChild(manager);
    const session = JSON.parse(await childLine(manager, 10_000)) as { admission: LaunchAdmission; reference: LiveAdmissionReference };
    f.capture?.allowFixtureSocket(session.reference.endpoint, manager);
    const wrapper = spawnFixture(process.execPath, [wrapperEntry, 'wrapper'], {
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, INSRC_HOME: f.home },
    });
    children.push(wrapper); f.capture?.trackChild(wrapper);
    const wrapperExit = once(wrapper, 'exit'), groupClosed = once(wrapper, 'close');
    wrapper.send(session);
    assert.equal(await waitFor(() => existsSync(join(f.home, 'fixture-migration-admitted'))), true);
    const managerClosed = once(manager, 'close');
    manager.stdin!.end('exit\n');
    assert.deepEqual(await managerClosed, [0, null]);
    writeFileSync(join(f.home, 'fixture-exit-wrapper'), 'self-exit');
    assert.deepEqual(await wrapperExit, [23, null]);
    writeFileSync(join(f.home, 'fixture-allow-exit'), '0');
    assert.deepEqual(await groupClosed, [23, null]);
    await stopOwnedChildren(children);
    assert.throws(() => readMigrationExit(f.location, session.admission));
    f.peers.lifecycle!.readMigrationExitReceipt = async expected => readMigrationExit(f.location, expected);
    let journalChecks = 0;
    f.peers.migrations!.allowRetry = async () => { journalChecks++; return true; };
    const retry = await f.manager().execute({
      protocolVersion: 1, installationId: f.location.installationId,
      operationId: session.admission.operationId, action: 'retry-migration',
    });
    assert.equal(retry.state.phase, 'blocked');
    assert.equal(retry.state.errorCode, 'lifetime-receipt-uncertain');
    assert.equal(journalChecks, 0);
    assert.deepEqual(f.state.migrations, []);
    assert.deepEqual(f.state.activations, []);
  } finally {
    await stopOwnedChildren(children);
    await f.cleanup();
  }
});

test('real manager recovery refuses interrupted, replaced, unprotected, foreign and unsynced receipts', { timeout: 60_000 }, async t => {
  for (const fault of ['partial-link', 'replaced', 'unprotected', 'foreign', 'file-sync', 'directory-sync'] as const) {
    const f = await managerFixture(), children: ChildProcess[] = [];
    let restoreFsync: (() => void) | undefined;
    try {
      const manager = spawnFixture(process.execPath, ['--import', 'tsx/esm', managerEntry, 'migration-owner', f.home],
        { stdio: ['pipe', 'pipe', 'pipe'] });
      children.push(manager); f.capture?.trackChild(manager);
      const session = JSON.parse(await childLine(manager, 10_000)) as { admission: LaunchAdmission; reference: LiveAdmissionReference };
      f.capture?.allowFixtureSocket(session.reference.endpoint, manager);
      const closed = once(manager, 'close');
      manager.stdin!.end('exit\n');
      assert.deepEqual(await closed, [0, null]);
      const { admission } = session, path = admission.receiptPath, directory = dirname(path);
      const publish = (input = admission) => publishMigrationExit(f.location, input, { exitCode: 0, signal: null });
      if (fault === 'file-sync' || fault === 'directory-sync') {
        const fsync = fs.fsyncSync;
        const mock = t.mock.method(fs, 'fsyncSync', (fd: number) => {
          const stat = fstatSync(fd);
          if (fault === 'file-sync' ? stat.isFile()
            : stat.isDirectory() && existsSync(directory) && stat.ino === lstatSync(directory).ino
              && stat.dev === lstatSync(directory).dev) throw Object.assign(new Error('fixture sync failure'), { code: 'EIO' });
          fsync(fd);
        });
        restoreFsync = () => { mock.mock.restore(); syncBuiltinESMExports(); };
        syncBuiltinESMExports();
        assert.throws(() => publish(), { code: 'EIO' });
        if (fault === 'file-sync') { restoreFsync(); restoreFsync = undefined; }
      } else if (fault === 'partial-link') {
        assert.throws(() => publishMigrationExit(f.location, admission, { exitCode: 0, signal: null }, stage => {
          if (stage === 'linked') throw new Error('fixture link interruption');
        }), /fixture link interruption/);
        const alias = readdirSync(directory).find(name => name.startsWith('.'));
        assert.ok(alias);
        f.capture?.allowFixtureHardlinkPair(path, join(directory, alias));
      } else if (fault === 'foreign') {
        publish({ ...admission, completionNonce: 'd'.repeat(64) });
      } else {
        publish();
        if (fault === 'replaced') {
          renameSync(path, path + '.retained');
          writeFileSync(path, readFileSync(path + '.retained'), { mode: 0o400 });
        } else chmodSync(path, 0o600);
      }
      f.peers.lifecycle!.readMigrationExitReceipt = async expected => readMigrationExit(f.location, expected);
      let reconciled = false;
      f.peers.migrations!.reconcileJournal = async () => { reconciled = true; throw new Error('invalid receipt reached hook reconciliation'); };
      const retry = await f.manager().execute({ protocolVersion: 1, installationId: f.location.installationId,
        operationId: admission.operationId, action: 'retry-migration' });
      assert.equal(retry.state.phase, 'blocked', fault);
      assert.equal(retry.state.errorCode, 'lifetime-receipt-uncertain', fault);
      assert.equal(reconciled, false, fault);
      assert.deepEqual(f.state.migrations, [], fault);
      assert.deepEqual(f.state.activations, [], fault);
    } finally {
      restoreFsync?.();
      await stopOwnedChildren(children);
      await f.cleanup();
    }
  }
});

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chmodSync, existsSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import type { ChildProcess } from 'node:child_process';
import { ControllerStore } from '../controller-store.js';
import type { LiveAdmissionReference } from '../live-admission.js';
import type { LaunchAdmission } from '../peer-contracts.js';
import type { LifetimeEvent } from '../lifetime-wrapper.js';
import { readMigrationExit, readShutdownExit } from '../lifetime-receipts.js';
import { managerFixture } from './_manager-fixture.js';
import { childLine, spawnFixture, stopOwnedChildren, waitFor } from '../../daemon/tools/__tests__/_proc.js';

const managerEntry = fileURLToPath(new URL('./live-admission-fixture.mjs', import.meta.url));
const leaseEntry = fileURLToPath(new URL('./daemon-data-lease-fixture.mjs', import.meta.url));
const wrapperEntry = fileURLToPath(new URL('./lifetime-wrapper-fixture.mjs', import.meta.url));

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

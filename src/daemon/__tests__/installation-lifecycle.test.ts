import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { lstatSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { setImmediate as tick } from 'node:timers/promises';
import { test } from 'node:test';
import { ControllerStore } from '../../installer/controller-store.js';
import { migrationReceiptPath } from '../../installer/lifecycle-evidence.js';
import type { LaunchAdmission, ShutdownRequest } from '../../installer/peer-contracts.js';
import { managerFixture } from '../../installer/__tests__/_manager-fixture.js';
import { managedLifecycleControl } from '../installation-lifecycle.js';
import type { ManagedDaemonBoot } from '../managed-boot.js';
import { IpcServer } from '../server.js';

class SocketFixture extends EventEmitter {
  writes: string[] = [];
  callbacks: ((error?: Error) => void)[] = [];
  accept = true;
  write(line: string, callback: (error?: Error) => void): boolean {
    this.writes.push(line);
    this.callbacks.push(callback);
    return this.accept;
  }
}
interface ServerFixture {
  handleConnection(socket: SocketFixture): void;
  handleMessage(raw: string, socket: SocketFixture): Promise<void>;
}

test('lifecycle control binds the current private installation, instance, durable operation and completion endpoint', async () => {
  const f = await managerFixture();
  const data = { installationId: f.location.installationId, candidateReleaseId: f.old.releaseId,
    operationId: 'started', sessionId: 'session', childInstanceId: 'instance',
    candidateInventorySha256: f.old.inventorySha256, completionNonce: 'a'.repeat(64) };
  const admission: LaunchAdmission = { ...data, schemaVersion: 1, purpose: 'activation', ownerNonce: 'b'.repeat(64),
    controllerRevision: 1, receiptPath: migrationReceiptPath(f.location, data) };
  const boot = { location: f.location, admission, lease: { assertHeldFor() {} } } as unknown as ManagedDaemonBoot;
  const request = { operationId: 'stop', expectedInstanceId: 'instance', mode: 'graceful',
    completionEndpoint: join(f.home, 'sabcdefghij'), completionNonce: 'c'.repeat(64) } satisfies ShutdownRequest;
  let prepared: ShutdownRequest | undefined;
  const lane = managedLifecycleControl(boot, { state: () => 'draining',
    async prepare(value) { prepared = value; return () => {}; } });
  const credentials = { installationId: f.location.installationId, capability: data.completionNonce };
  const abort = new AbortController();
  try {
    const owner = ControllerStore.acquire(f.location);
    try {
      const enrolled = owner.inspect();
      assert.equal(enrolled.kind, 'present');
      if (enrolled.kind !== 'present') assert.fail('enrollment missing');
      owner.writeOperationData('stop', 'shutdown', request);
      owner.commit({ ...enrolled.snapshot, revision: 1, installation: { ...enrolled.snapshot.installation, operationId: 'stop' },
        operation: { operationId: 'stop', phase: 'quiescing', predecessorId: 'old' } }, 0);
    } finally { owner.close(); }
    assert.deepEqual((await lane('daemon.lifecycleStatus', credentials, abort.signal)).result,
      { protocolVersion: 1, installationId: 'fixture', releaseId: 'old', instanceId: 'instance', state: 'draining' });
    for (const patch of [
      { installationId: 'foreign' }, { capability: '0'.repeat(64) }, { request: { ...request, operationId: 'foreign' } },
      { request: { ...request, expectedInstanceId: 'foreign' } }, { request: { ...request, completionEndpoint: '/tmp/foreign' } },
      { request: { ...request, completionNonce: '0'.repeat(64) } },
    ]) {
      await assert.rejects(lane('daemon.shutdown', { ...credentials, request, ...patch }, abort.signal));
      assert.equal(prepared, undefined);
    }
    const received = await lane('daemon.shutdown', { ...credentials, request }, abort.signal);
    assert.deepEqual(prepared, request);
    assert.deepEqual(received.result, { operationId: 'stop', instanceId: 'instance', accepted: true, mode: 'graceful' });
  } finally { await f.cleanup(); }
});

test('the lifecycle lane bypasses stalled ordinary work and only a successful exact reply write releases its action', async () => {
  const socket = new SocketFixture();
  let forwarded = 0, acted = 0;
  const server = new IpcServer(() => { forwarded++; return () => {}; }, Date.now, undefined, async (method) => {
    if (method === 'daemon.lifecycleStatus') return { result: { protocolVersion: 1, installationId: 'fixture',
      releaseId: 'old', instanceId: 'instance', state: 'draining' } };
    return { result: { operationId: 'stop', instanceId: 'instance', accepted: true, mode: 'graceful' }, afterWrite: () => { acted++; } };
  }) as unknown as ServerFixture;
  server.handleConnection(socket);
  const ordinary = server.handleMessage(JSON.stringify({ id: 1, method: 'repo.reindex' }), socket);
  const status = server.handleMessage(JSON.stringify({ id: 2, method: 'daemon.lifecycleStatus' }), socket);
  await tick();
  assert.equal(forwarded, 1);
  assert.equal(JSON.parse(socket.writes[0]!).result.state, 'draining');
  socket.callbacks[0]!();
  await status;
  const accepted = server.handleMessage(JSON.stringify({ id: 3, method: 'daemon.shutdown' }), socket);
  await tick();
  assert.equal(JSON.parse(socket.writes[1]!).id, 3);
  assert.equal(acted, 0);
  socket.callbacks[1]!();
  await accepted;
  assert.equal(acted, 1);

  socket.accept = false;
  await server.handleMessage(JSON.stringify({ id: 4, method: 'daemon.shutdown' }), socket);
  socket.callbacks[2]!();
  assert.equal(acted, 1);
  socket.accept = true;
  const failed = server.handleMessage(JSON.stringify({ id: 5, method: 'daemon.shutdown' }), socket);
  await tick();
  socket.callbacks[3]!(new Error('write failed'));
  await failed;
  assert.equal(acted, 1);
  const disconnected = server.handleMessage(JSON.stringify({ id: 6, method: 'daemon.shutdown' }), socket);
  await tick();
  socket.emit('close');
  socket.callbacks[4]!();
  await disconnected;
  assert.equal(acted, 1);
  await ordinary;
});

test('a private lifecycle listener keeps the live Unix endpoint when a second listener fails', async () => {
  const f = await managerFixture();
  const forward = () => () => {};
  const status = async () => ({ result: { protocolVersion: 1 as const, installationId: 'fixture',
    releaseId: 'old', instanceId: 'instance', state: 'ready' as const } });
  const endpoint = f.location.daemonEndpoint.address;
  const first = new IpcServer(forward, Date.now, endpoint, status);
  const contender = new IpcServer(forward, Date.now, endpoint, status);
  try {
    await first.listen();
    const original = lstatSync(endpoint);
    assert.equal(original.mode & 0o777, 0o600);
    await assert.rejects(contender.listen(), { code: 'EADDRINUSE' });
    assert.equal(lstatSync(endpoint).ino, original.ino);
    const reply = await new Promise<string>((resolve, reject) => {
      const socket = connect(endpoint);
      socket.once('error', reject);
      socket.once('connect', () => socket.write('{"id":1,"method":"daemon.lifecycleStatus"}\n'));
      socket.once('data', value => { socket.end(); resolve(value.toString()); });
    });
    assert.equal(JSON.parse(reply).result.instanceId, 'instance');
  } finally {
    await contender.close();
    first.disconnectClients();
    await first.close();
    await f.cleanup();
  }
});

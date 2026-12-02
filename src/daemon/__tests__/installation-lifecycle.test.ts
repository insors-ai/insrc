import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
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
import { applicationShutdownControl } from '../application-shutdown.js';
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

function lifecycleBoot(f: Awaited<ReturnType<typeof managerFixture>>): ManagedDaemonBoot {
  const data = { installationId: f.location.installationId, candidateReleaseId: f.old.releaseId,
    operationId: 'started', sessionId: 'session', childInstanceId: 'instance',
    candidateInventorySha256: f.old.inventorySha256, completionNonce: 'a'.repeat(64) };
  const admission: LaunchAdmission = { ...data, schemaVersion: 1, purpose: 'activation', ownerNonce: 'b'.repeat(64),
    controllerRevision: 1, receiptPath: migrationReceiptPath(f.location, data) };
  return { location: f.location, admission, lease: { assertHeldFor() {} } } as unknown as ManagedDaemonBoot;
}

test('ordinary-lifecycle-status-keeps-identity-reply', async () => {
  const f = await managerFixture();
  try {
    const boot = lifecycleBoot(f);
    const control = managedLifecycleControl(boot);
    const credentials = { installationId: f.location.installationId, capability: boot.admission.completionNonce };
    const signal = new AbortController().signal;
    assert.deepEqual(await control('daemon.lifecycleStatus', credentials, signal), {
      result: { installationId: 'fixture', releaseId: 'old',
        instanceId: 'instance', protocolVersion: 1, state: 'ready' },
    });
  } finally { await f.cleanup(); }
});

test('opt-in-status-proves-only-exact-supported-graceful-drain', async () => {
  const f = await managerFixture();
  try {
    const boot = lifecycleBoot(f);
    const request = { operationId: 'stop', expectedInstanceId: 'instance', mode: 'graceful',
      completionEndpoint: join(f.home, 'sabcdefghij'), completionNonce: 'c'.repeat(64) } satisfies ShutdownRequest;
    const owner = ControllerStore.acquire(f.location);
    try {
      const enrolled = owner.inspect();
      if (enrolled.kind !== 'present') assert.fail('enrollment missing');
      owner.writeOperationData('stop', 'shutdown', request);
      owner.commit({ ...enrolled.snapshot, revision: 1, installation: { ...enrolled.snapshot.installation, operationId: 'stop' },
        operation: { operationId: 'stop', phase: 'quiescing', predecessorId: 'old' } }, 0);
    } finally { owner.close(); }
    const credentials = { installationId: f.location.installationId, capability: boot.admission.completionNonce };
    const params = { ...credentials, immediateStopOperationId: 'stop' };
    const signal = new AbortController().signal;
    const armed: ShutdownRequest[] = [];
    let drains = 0;
    const app = applicationShutdownControl(boot, async () => { drains++; },
      async value => { armed.push(value); }, () => assert.fail('inspection must not invoke immediate exit'));
    const control = managedLifecycleControl(boot, app);
    const reply = (state: 'ready' | 'draining', eligible: boolean) => ({
      result: { operationId: 'stop', identity: { installationId: 'fixture', releaseId: 'old',
        instanceId: 'instance', protocolVersion: 1, state }, eligible },
    });
    for (const patch of [{ capability: '0'.repeat(64) }, { immediateStopOperationId: '../stop' },
      { immediateStopOperationId: 'other' }, { request }]) {
      await assert.rejects(control('daemon.lifecycleStatus', { ...params, ...patch }, signal),
        { code: 'shutdown-control-unavailable' });
    }
    assert.deepEqual(await control('daemon.lifecycleStatus', params, signal), reply('ready', false));
    assert.deepEqual(armed, []);
    const accepted = await control('daemon.shutdown', { ...credentials, request }, signal);
    assert.deepEqual(await control('daemon.lifecycleStatus', params, signal), reply('ready', false));
    await accepted.afterWrite?.();
    assert.deepEqual(await control('daemon.lifecycleStatus', params, signal), reply('draining', true));

    const unsupported = applicationShutdownControl(boot, async () => {}, async () => {});
    await (await unsupported.prepare(request, signal))();
    assert.deepEqual(await managedLifecycleControl(boot, unsupported)('daemon.lifecycleStatus', params, signal),
      reply('draining', false));
    const writer = ControllerStore.acquire(f.location);
    try {
      writer.writeOperationData('stop', 'shutdown', { ...request, completionNonce: 'd'.repeat(64) }, true);
      assert.deepEqual(await control('daemon.lifecycleStatus', params, signal), reply('draining', false));
      writer.writeOperationData('stop', 'shutdown', request, true);
    } finally { writer.close(); }
    assert.deepEqual(armed, [request]);
    assert.equal(drains, 1);
    await control('daemon.shutdown', { ...credentials, request: { ...request, mode: 'immediate' } }, signal);
    assert.deepEqual(await control('daemon.lifecycleStatus', params, signal), reply('draining', false));
  } finally { await f.cleanup(); }
});

test('lifecycle control binds the current private installation, instance, durable operation and completion endpoint', async () => {
  const f = await managerFixture();
  const boot = lifecycleBoot(f);
  const request = { operationId: 'stop', expectedInstanceId: 'instance', mode: 'graceful',
    completionEndpoint: join(f.home, 'sabcdefghij'), completionNonce: 'c'.repeat(64) } satisfies ShutdownRequest;
  let prepared: ShutdownRequest | undefined;
  const lane = managedLifecycleControl(boot, { state: () => 'draining',
    async prepare(value) { prepared = value; return () => {}; } });
  const credentials = { installationId: f.location.installationId, capability: boot.admission.completionNonce };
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
  let forwarded = 0, graceful = 0, immediate = 0;
  const server = new IpcServer((request, deliver) => {
    forwarded++;
    if (request.method === 'daemon.status') {
      deliver({ kind: 'reply', requestId: request.requestId, result: { uptime: 10, repos: [], queueDepth: 0, embeddingsPending: 0 } });
      request.lifetime?.complete();
    }
    return () => {};
  }, Date.now, undefined, async (method, params) => {
    if (method === 'daemon.lifecycleStatus') return { result: { protocolVersion: 1, installationId: 'fixture',
      releaseId: 'old', instanceId: 'instance', state: 'draining' } };
    const mode = (params as { mode?: string } | undefined)?.mode === 'immediate' ? 'immediate' : 'graceful';
    return { result: { operationId: 'stop', instanceId: 'instance', accepted: true, mode },
      afterWrite: () => { if (mode === 'immediate') immediate++; else graceful++; } };
  }) as unknown as ServerFixture;
  server.handleConnection(socket);
  // This unrelated, successfully initiated unary reply deliberately never
  // completes its own socket.write callback until this test closes the socket.
  const unrelated = server.handleMessage(JSON.stringify({ id: 0, method: 'daemon.status' }), socket);
  assert.equal(JSON.parse(socket.writes[0]!).id, 0);
  const ordinary = server.handleMessage(JSON.stringify({ id: 1, method: 'repo.reindex' }), socket);
  const status = server.handleMessage(JSON.stringify({ id: 2, method: 'daemon.lifecycleStatus' }), socket);
  await tick();
  assert.equal(forwarded, 2);
  assert.equal(JSON.parse(socket.writes[1]!).result.state, 'draining');
  socket.callbacks[1]!();
  await status;
  const accepted = server.handleMessage(JSON.stringify({ id: 3, method: 'daemon.shutdown' }), socket);
  await tick();
  assert.equal(JSON.parse(socket.writes[2]!).id, 3);
  assert.equal(graceful, 0);
  socket.callbacks[2]!();
  await accepted;
  assert.equal(graceful, 1);

  socket.accept = false;
  const request = { method: 'daemon.shutdown', params: { mode: 'immediate' } };
  await server.handleMessage(JSON.stringify({ id: 4, ...request }), socket);
  assert.equal(JSON.parse(socket.writes[3]!).result.mode, 'immediate');
  socket.callbacks[3]!();
  assert.equal(immediate, 0);
  socket.accept = true;
  const failed = server.handleMessage(JSON.stringify({ id: 5, ...request }), socket);
  await tick();
  socket.callbacks[4]!(new Error('write failed'));
  await failed;
  assert.equal(immediate, 0);
  const disconnected = server.handleMessage(JSON.stringify({ id: 6, ...request }), socket);
  await tick();
  socket.emit('close');
  socket.callbacks[5]!();
  await disconnected;
  assert.equal(immediate, 0);
  await unrelated;
  await ordinary;
});

test('managed final teardown closes a client that keeps its writable half open', { timeout: 6_000 }, async () => {
  const f = await managerFixture();
  const endpoint = f.location.daemonEndpoint.address;
  const ipc = new IpcServer(() => () => {}, Date.now, endpoint);
  try {
    await ipc.listen();
    const socket = connect({ path: endpoint, allowHalfOpen: true });
    try {
      await once(socket, 'connect');
      socket.resume();
      const ended = once(socket, 'end');
      const closed = ipc.closeDrainedConnections();
      await ended;
      assert.equal(socket.writableEnded, false);
      await closed;
      assert.deepEqual(ipc.attachedClients(), []);
    } finally { socket.destroy(); }
  } finally { await ipc.closeDrainedConnections(); await f.cleanup(); }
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

test('graceful drain rejects new work and leaves lifecycle control live until admitted work is disposed', async () => {
  const socket = new SocketFixture();
  let finishWork: (() => void) | undefined;
  let releaseResources!: () => void;
  const resources = new Promise<void>(resolve => { releaseResources = resolve; });
  const ipc = new IpcServer((request, deliver) => {
    request.lifetime?.registerDrain(resources);
    finishWork = () => {
      deliver({ kind: 'reply', requestId: request.requestId, result: 'done' });
      request.lifetime?.complete();
    };
    return () => {};
  }, Date.now, undefined, async () => ({ result: { protocolVersion: 1, installationId: 'fixture',
    releaseId: 'old', instanceId: 'instance', state: 'draining' } }));
  const server = ipc as unknown as ServerFixture;
  server.handleConnection(socket);
  const incumbent = server.handleMessage('{"id":1,"method":"tools.call"}', socket);
  let drained = false;
  const closing = ipc.beginDrain().then(() => { drained = true; });
  const refused = server.handleMessage('{"id":2,"method":"repo.reindex"}', socket);
  assert.deepEqual(JSON.parse(socket.writes[0]!), { id: 2, error: 'daemon-draining' });
  socket.callbacks[0]!();
  await refused;
  const status = server.handleMessage('{"id":3,"method":"daemon.lifecycleStatus"}', socket);
  await tick();
  assert.equal(JSON.parse(socket.writes[1]!).result.state, 'draining');
  socket.callbacks[1]!();
  await status;
  assert.equal(drained, false);
  finishWork?.();
  socket.callbacks[2]!();
  await incumbent;
  assert.equal(drained, false);
  releaseResources();
  await closing;
  assert.equal(drained, true);
  socket.emit('close');
});

test('the flushed graceful action coalesces and an explicit same-operation immediate action need not await the drain', async () => {
  const f = await managerFixture();
  try {
    const boot = {
      location: f.location,
      admission: { childInstanceId: 'instance', candidateReleaseId: f.old.releaseId },
    } as ManagedDaemonBoot;
    const first: ShutdownRequest = { operationId: 'stop', expectedInstanceId: 'instance', mode: 'graceful',
      completionEndpoint: join(f.home, 'sabcdefghij'), completionNonce: 'a'.repeat(64) };
    const immediate = { ...first, mode: 'immediate' as const };
    let finishes = 0, release!: () => void;
    const drain = new Promise<void>(resolve => { release = resolve; });
    const armed: ShutdownRequest[] = [];
    const arm = async (request: ShutdownRequest) => { armed.push(request); };
    const noImmediate = applicationShutdownControl(boot, async () => {}, arm);
    await assert.rejects(noImmediate.prepare(immediate, new AbortController().signal), { code: 'shutdown-immediate-unsupported' });
    assert.deepEqual(armed, []);
    const sentinel = new Error('fixture immediate self-exit');
    const control = applicationShutdownControl(boot, () => { finishes++; return drain; }, arm, () => { throw sentinel; });
    const signal = new AbortController().signal;
    const action = await control.prepare(first, signal);
    const duplicate = await control.prepare(first, signal);
    assert.deepEqual(armed, [first]);
    assert.equal(control.state(), 'ready');
    assert.equal(finishes, 0);
    assert.equal(action(), drain);
    assert.equal(duplicate(), drain);
    assert.equal(control.state(), 'draining');
    assert.equal(finishes, 1);
    await assert.rejects(control.prepare({ ...immediate, operationId: 'foreign' }, signal));
    const forced = await control.prepare(immediate, signal);
    assert.deepEqual(armed, [first, immediate]);
    const resumed = await control.prepare(first, signal);
    assert.equal(resumed(), drain);
    assert.deepEqual(armed, [first, immediate]);
    assert.equal(finishes, 1);
    assert.throws(forced, err => err === sentinel);
    release();
    await drain;
  } finally { await f.cleanup(); }
});

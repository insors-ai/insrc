import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import type { Socket } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnFixture, stopOwnedChildren, childLine } from '../../daemon/tools/__tests__/_proc.js';
import { ControllerStore } from '../controller-store.js';
import { lifecycleShutdownPeer } from '../lifecycle-peer.js';
import { migrationReceiptPath } from '../lifecycle-evidence.js';
import { forwardImmediate, observeImmediateStop, openOperationControl } from '../operation-control.js';
import type { ManagerRequest } from '../contracts.js';
import type { LaunchAdmission, ShutdownAccepted, ShutdownCompletion, ShutdownRequest } from '../peer-contracts.js';
import { managerFixture } from './_manager-fixture.js';

const program = fileURLToPath(new URL('./operation-control-fixture.mjs', import.meta.url));
const immediate = (operationId = 'operation'): ManagerRequest => ({ protocolVersion: 1, installationId: 'fixture', operationId, action: 'stop', shutdownMode: 'immediate' });
const snapshot = (home: string) => readFileSync(join(home, 'install/controller.json'), 'utf8');
const discoveryFile = (home: string) => join(home, 'install/operations/operation/control.json');
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
async function forward(home: string, children: ChildProcess[], request = immediate()) {
  const child = spawnFixture(process.execPath, ['--import', 'tsx/esm', program, 'forward', home, JSON.stringify(request)], { stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child); const closed = once(child, 'close'); const value = JSON.parse(await childLine(child)) as { error?: string; state?: { phase: string } };
  const [code, signal] = await closed; return { value, code, signal };
}

test('eligibility-probe-never-dispatches-a-shutdown', async () => {
  const f = await managerFixture();
  try {
    const owner = ControllerStore.acquire(f.location);
    try {
      const proof = { operationId: 'operation', releaseId: 'old', instanceId: 'incumbent' };
      let reads = 0, mutations = 0;
      const control = await openOperationControl(f.location, owner, proof.operationId, 'a'.repeat(64), async () => {
        mutations++;
        assert.fail('proof must not dispatch a mutation');
      }, true, async () => { reads++; return proof; });
      try {
        const before = snapshot(f.home);
        const signal = new AbortController().signal;
        assert.deepEqual(await observeImmediateStop(f.location, proof.operationId, signal), proof);
        const record = JSON.parse(readFileSync(discoveryFile(f.home), 'utf8')) as { endpoint: string };
        const socket = createConnection(record.endpoint);
        try {
          await once(socket, 'connect');
          const reply = once(socket, 'data');
          socket.write(JSON.stringify({ owner: record, inspectImmediate: proof.operationId, request: immediate() }) + '\n');
          assert.deepEqual(JSON.parse(String((await reply)[0])), { error: 'escalation-unavailable' });
        } finally { socket.destroy(); }
        assert.equal(reads, 1);
        assert.equal(mutations, 0);
        assert.equal(snapshot(f.home), before);
        assert.throws(() => ControllerStore.acquire(f.location), { code: 'busy' });
      } finally { await control.close(); }
    } finally { owner.close(); }
  } finally { await f.cleanup(); }
});

async function proofDrain(t: TestContext) {
  const f = await managerFixture();
  const pending = deferred<ShutdownRequest>(), ack = deferred<ShutdownAccepted>();
  const completing = deferred<ShutdownCompletion>(), waited = deferred<void>(), escalating = deferred<ShutdownRequest>();
  const immediateAck = deferred<ShutdownAccepted>();
  const acknowledge = (value: ShutdownRequest): ShutdownAccepted => ({
    operationId: value.operationId, instanceId: value.expectedInstanceId, accepted: true, mode: value.mode,
  });
  const data = { installationId: f.location.installationId, operationId: 'boot', candidateReleaseId: f.old.releaseId,
    candidateInventorySha256: f.old.inventorySha256, sessionId: 'session', childInstanceId: 'incumbent', completionNonce: 'b'.repeat(64) };
  const admission: LaunchAdmission = { ...data, schemaVersion: 1, purpose: 'activation', ownerNonce: 'c'.repeat(64),
    controllerRevision: 1, receiptPath: migrationReceiptPath(f.location, data) };
  const identity = { instanceId: data.childInstanceId, releaseId: data.candidateReleaseId, installationId: data.installationId,
    protocolVersion: 1, state: 'ready' };
  const observed: unknown[] = [];
  const daemon = { respond: (socket: Socket, id: unknown) => {
    socket.end(JSON.stringify({ id, result: { operationId: 'operation', eligible: true, identity: { ...identity, state: 'draining' } } }) + '\n');
  } };
  const sockets = new Set<Socket>();
  const server = createServer(socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    socket.setEncoding('utf8');
    socket.once('data', bytes => {
      const frame = JSON.parse(String(bytes)) as { method: string; id: unknown; params: unknown };
      observed.push(frame);
      daemon.respond(socket, frame.id);
    });
  });
  let stopped: ReturnType<ReturnType<typeof f.manager>['execute']> | undefined;
  let shutdown: ShutdownRequest | undefined, escalation: ShutdownRequest | undefined;
  t.after(async () => {
    for (const socket of sockets) socket.destroy();
    if (shutdown) {
      ack.resolve(acknowledge(shutdown));
      completing.resolve({ operationId: shutdown.operationId, instanceId: shutdown.expectedInstanceId,
        completionNonce: shutdown.completionNonce, resourceOwnershipReleased: true });
    }
    if (escalation) immediateAck.resolve(acknowledge(escalation));
    await stopped?.catch(() => {});
    if (server.listening) await new Promise<void>(resolve => server.close(() => resolve()));
    await f.cleanup();
  });
  server.listen(f.location.daemonEndpoint.address);
  await once(server, 'listening');
  chmodSync(f.location.daemonEndpoint.address, 0o600);
  const socket = lstatSync(f.location.daemonEndpoint.address, { bigint: true });
  writeFileSync(join(f.home, 'install/daemon-identity.json'), JSON.stringify({
    schemaVersion: 1, admission, socket: { device: socket.dev.toString(), inode: socket.ino.toString() },
    ready: { identity, endpoint: f.location.daemonEndpoint, sessionId: data.sessionId, completionNonce: data.completionNonce,
      candidateInventorySha256: data.candidateInventorySha256 },
  }), { mode: 0o600 });
  f.peers.lifecycle!.inspectImmediate = lifecycleShutdownPeer().inspectImmediate;
  f.peers.lifecycle!.shutdown = async (_location, value) => {
    f.state.shutdowns.push(value);
    if (value.mode === 'immediate') {
      escalation = value;
      escalating.resolve(value);
      return immediateAck.promise;
    }
    shutdown = value;
    pending.resolve(value);
    return ack.promise;
  };
  f.peers.lifecycle!.waitShutdownCompletion = async () => { waited.resolve(); return completing.promise; };
  stopped = f.manager().execute({ ...immediate(), shutdownMode: 'graceful' });
  const premature = stopped.then(() => assert.fail('stop finished before test released the drain'));
  const request = await Promise.race([pending.promise, premature]);
  return { f, request, daemon, identity, observed, escalating, immediateAck, acknowledge,
    async acknowledgeGraceful() { ack.resolve(acknowledge(request)); await Promise.race([waited.promise, premature]); },
    query: (signal = new AbortController().signal) => observeImmediateStop(f.location, request.operationId, signal),
  };
}

test('live-manager-eligibility-requires-graceful-ack-and-daemon-proof', { timeout: 10_000 }, async t => {
  const drain = await proofDrain(t);
  assert.equal(await drain.query(), undefined);
  assert.deepEqual(drain.observed, []);
  await drain.acknowledgeGraceful();
  const reply = drain.daemon.respond;
  drain.daemon.respond = (socket, id) => {
    socket.end(JSON.stringify({ id, result: { operationId: 'operation', eligible: true,
      identity: { ...drain.identity, instanceId: 'another-instance', state: 'draining' } } }) + '\n');
  };
  assert.equal(await drain.query(), undefined);
  drain.daemon.respond = reply;
  assert.deepEqual(await drain.query(), { operationId: 'operation', releaseId: 'old', instanceId: 'incumbent' });
  assert.deepEqual(drain.observed, [1, 1].map(id => ({ id, method: 'daemon.lifecycleStatus',
    params: { installationId: 'fixture', capability: 'b'.repeat(64), immediateStopOperationId: 'operation' } })));
  assert.deepEqual(drain.f.state.shutdowns, [drain.request]);
  const forwarding = forwardImmediate(drain.f.location, immediate());
  const escalation = await Promise.race([drain.escalating.promise, forwarding.then(() => assert.fail('escalation did not reach the owner'))]);
  assert.equal(await drain.query(), undefined);
  drain.immediateAck.resolve(drain.acknowledge(escalation));
  assert.equal((await forwarding).state.phase, 'quiescing');
  assert.equal(await drain.query(), undefined);
  assert.equal(drain.observed.length, 2);
});

test('inspection-cancellation-closes-only-the-proof-query', { timeout: 10_000 }, async t => {
  const drain = await proofDrain(t);
  await drain.acknowledgeGraceful();
  const before = snapshot(drain.f.home), reply = drain.daemon.respond;
  const opened = deferred<void>(), closed = deferred<void>();
  drain.daemon.respond = socket => { socket.once('close', () => closed.resolve()); opened.resolve(); };
  const abort = new AbortController();
  const query = drain.query(abort.signal);
  await opened.promise;
  abort.abort();
  assert.equal(await query, undefined);
  await closed.promise;
  assert.equal(snapshot(drain.f.home), before);
  assert.throws(() => ControllerStore.acquire(drain.f.location), { code: 'busy' });
  assert.deepEqual(drain.f.state.shutdowns, [drain.request]);
  drain.daemon.respond = reply;
  assert.deepEqual(await drain.query(), { operationId: 'operation', releaseId: 'old', instanceId: 'incumbent' });
});

test('cross window immediate forwards while owner lock remains held', { timeout: 45_000 }, async () => {
  const f = await managerFixture(), children: ChildProcess[] = [], draining = deferred<ShutdownRequest>(), completion = deferred<import('../peer-contracts.js').ShutdownCompletion>();
  let partial: Socket | undefined;
  f.peers.lifecycle!.waitShutdownCompletion = async (_location, request) => { draining.resolve(request); return completion.promise; };
  const manager = f.manager(), stopped = manager.execute({ ...immediate(), shutdownMode: 'graceful' });
  try {
    const shutdown = await draining.promise, before = snapshot(f.home), owner = readFileSync(discoveryFile(f.home), 'utf8');
    assert.throws(() => ControllerStore.acquire(f.location), { code: 'busy' });
    const [one, two] = await Promise.all([forward(f.home, children), forward(f.home, children)]);
    assert.equal(one.code, 0); assert.equal(two.code, 0); assert.equal(one.value.state?.phase, 'quiescing');
    assert.equal(snapshot(f.home), before); assert.equal(readFileSync(discoveryFile(f.home), 'utf8'), owner);
    assert.throws(() => ControllerStore.acquire(f.location), { code: 'busy' });
    await assert.rejects(f.manager().execute({ ...immediate('independent'), action: 'restart', shutdownMode: 'graceful' }), { code: 'busy' });
    const sent = f.state.shutdowns; assert.equal(sent.length, 2, 'duplicates coalesce at the live owner');
    assert.equal(sent[0]!.mode, 'graceful'); assert.equal(sent[1]!.mode, 'immediate');
    for (const key of ['operationId', 'expectedInstanceId', 'completionEndpoint', 'completionNonce'] as const) assert.equal(sent[1]![key], shutdown[key]);
    partial = createConnection((JSON.parse(owner) as { endpoint: string }).endpoint); partial.on('error', () => {});
    await once(partial, 'connect'); partial.write('{');
    const finishing = Date.now();
    completion.resolve({ operationId: shutdown.operationId, instanceId: shutdown.expectedInstanceId, completionNonce: shutdown.completionNonce, resourceOwnershipReleased: true });
    assert.equal((await stopped).state.phase, 'stopped');
    assert.ok(Date.now() - finishing < 5_000, 'a partial control frame cannot keep the owner open indefinitely');
    const lease = ControllerStore.acquire(f.location); lease.close();
    await assert.rejects(forwardImmediate(f.location, immediate()), { code: 'escalation-unavailable' });
  } finally {
    partial?.destroy();
    completion.resolve({ operationId: 'operation', instanceId: 'incumbent', completionNonce: f.state.shutdowns[0]?.completionNonce ?? '', resourceOwnershipReleased: true });
    await stopped.catch(() => {}); await stopOwnedChildren(children); await f.cleanup();
  }
});

test('duplicate stale wrong phase and dead owner escalation preserve exact completion nonce', { timeout: 45_000 }, async () => {
  const f = await managerFixture(), children: ChildProcess[] = [];
  try {
    await assert.rejects(forwardImmediate(f.location, immediate()), { code: 'escalation-unavailable' });
    const owner = spawnFixture(process.execPath, ['--import', 'tsx/esm', program, 'owner', f.home], { stdio: ['pipe', 'pipe', 'pipe'] }); children.push(owner);
    f.capture!.trackChild(owner);
    assert.deepEqual(JSON.parse(await childLine(owner)), { kind: 'preparing' });
    const preparing = snapshot(f.home);
    assert.equal(JSON.parse(preparing).operation.phase, 'preparing');
    await assert.rejects(forwardImmediate(f.location, immediate()), { code: 'escalation-unavailable' });
    assert.equal(snapshot(f.home), preparing, 'an active operation in the wrong phase cannot be escalated');
    const ready = childLine(owner); owner.stdin!.write('drain\n');
    const draining = JSON.parse(await ready) as { request: ShutdownRequest };
    const before = snapshot(f.home), path = discoveryFile(f.home), original = readFileSync(path, 'utf8');
    if (process.platform !== 'win32') f.capture!.allowFixtureSocket((JSON.parse(original) as { endpoint: string }).endpoint, owner);
    const duplicates = await Promise.all([forward(f.home, children), forward(f.home, children)]);
    assert.ok(duplicates.every(result => result.code === 0));
    const observed = JSON.parse(readFileSync(join(f.home, 'shutdown-observations.json'), 'utf8')) as ShutdownRequest[];
    assert.equal(observed.length, 2, 'successful duplicate escalation coalesces in this owner too');
    assert.equal(observed[1]!.mode, 'immediate');
    for (const key of ['operationId', 'expectedInstanceId', 'completionEndpoint', 'completionNonce'] as const) assert.equal(observed[1]![key], draining.request[key]);
    await assert.rejects(forwardImmediate(f.location, immediate('wrong-operation')), { code: 'escalation-unavailable' });
    await assert.rejects(forwardImmediate(f.location, { ...immediate(), installationId: 'wrong-installation' }), { code: 'escalation-unavailable' });
    writeFileSync(path, JSON.stringify({ ...JSON.parse(original), ownerNonce: '0'.repeat(64) }));
    await assert.rejects(forwardImmediate(f.location, immediate()), { code: 'escalation-unavailable' });
    writeFileSync(path, original);
    if (process.platform !== 'win32') {
      chmodSync(path, 0o644); await assert.rejects(forwardImmediate(f.location, immediate()), { code: 'escalation-unavailable' }); chmodSync(path, 0o600);
    }
    const unauthorized = await new Promise<unknown>((resolve, reject) => {
      const record = JSON.parse(original) as { endpoint: string };
      const socket = createConnection(record.endpoint); let raw = '';
      socket.setTimeout(5000, () => { socket.destroy(); reject(new Error('control fixture did not answer')); }); socket.on('error', reject);
      socket.on('connect', () => socket.write(JSON.stringify({ owner: { ...record, ownerNonce: 'f'.repeat(64) }, request: immediate() }) + '\n'));
      socket.on('data', chunk => { raw += String(chunk); if (raw.includes('\n')) { socket.end(); resolve(JSON.parse(raw.split('\n')[0]!)); } });
    });
    assert.deepEqual(unauthorized, { error: 'escalation-unavailable' });
    assert.equal(snapshot(f.home), before); assert.throws(() => ControllerStore.acquire(f.location), { code: 'busy' });
    const closed = once(owner, 'close'); owner.stdin!.end('exit\n'); assert.deepEqual(await closed, [0, null]);
    const gone = await forward(f.home, children); assert.equal(gone.value.error, 'escalation-unavailable'); assert.equal(gone.code, 1);
    assert.equal(snapshot(f.home), before, 'missing owner never authorizes recovery or mutation');
    const persisted = JSON.parse(readFileSync(join(f.home, 'install/operations/operation/shutdown.json'), 'utf8')) as ShutdownRequest;
    assert.equal(persisted.completionNonce, draining.request.completionNonce); assert.equal(persisted.completionEndpoint, draining.request.completionEndpoint);
    const lease = ControllerStore.acquire(f.location); lease.close();
  } finally { await stopOwnedChildren(children); await f.cleanup(); }
});

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chmodSync, existsSync, readFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import type { ChildProcess } from 'node:child_process';
import { readShutdownExit } from '../lifetime-receipts.js';
import type { LifetimeEvent } from '../lifetime-wrapper.js';
import type { LiveAdmissionReference } from '../live-admission.js';
import type { LaunchAdmission, ShutdownRequest } from '../peer-contracts.js';
import { managerFixture } from './_manager-fixture.js';
import { node22Fixture } from './_runtime-fixture.js';
import { childLine, spawnFixture, stopOwnedChildren, waitFor } from '../../daemon/tools/__tests__/_proc.js';

const fixture = fileURLToPath(new URL('./native-immediate-fixture.mjs', import.meta.url));
const cFixture = fileURLToPath(new URL('./native-atexit-fixture.c', import.meta.url));
const managerEntry = fileURLToPath(new URL('./live-admission-fixture.mjs', import.meta.url));

async function call(path: string, method: string, params?: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const socket = connect(path);
    const timer = setTimeout(() => finish(new Error('Lifecycle reply deadline expired')), 5_000);
    let output = '';
    function finish(error?: Error, result?: unknown): void {
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error); else resolve(result);
    }
    socket.once('error', finish);
    socket.once('end', () => finish(new Error('Lifecycle reply did not arrive')));
    socket.once('connect', () => socket.write(JSON.stringify({ id: 1, method, params }) + '\n'));
    socket.setEncoding('utf8').on('data', part => {
      output += part;
      if (output.includes('\n')) {
        try { finish(undefined, JSON.parse(output).result); }
        catch (error) { finish(error as Error); }
      }
    });
  });
}

test('explicit immediate reply exits the calling process past a pending drain and bypasses a real C atexit hook', {
  skip: process.platform !== 'darwin' || process.arch !== 'arm64', timeout: 60_000,
}, async () => {
  const f = await managerFixture(), children: ChildProcess[] = [];
  const runtime = await node22Fixture();
  const completionAddress = join(f.home, 'sabcdefghij');
  let received = '';
  const completion = createServer(socket => socket.setEncoding('utf8').on('data', value => { received += value; }));
  try {
    const headers = process.env['INSRC_NODE_HEADERS'] ?? join(homedir(), 'Library/Caches/node-gyp/22.22.1/include/node');
    const compiler = spawnFixture(process.env['INSRC_NATIVE_CC'] ?? 'cc', [
      '-shared', '-fPIC', '-undefined', 'dynamic_lookup', '-I', headers, cFixture, '-o', join(f.home, 'atexit.node'),
    ], { stdio: ['ignore', 'ignore', 'inherit'] });
    children.push(compiler); f.capture?.trackChild(compiler);
    assert.deepEqual(await once(compiler, 'close'), [0, null]);
    const env = { ...process.env, INSRC_HOME: f.home, INSRC_MODE: 'probe-worker' };
    const baseline = join(f.home, 'normal-atexit'), skipped = join(f.home, 'immediate-atexit');
    const probe = spawnFixture(runtime.executable, [fixture, 'control'], {
      stdio: 'ignore', env: { ...env, INSRC_FIXTURE_ATEXIT_MARKER: baseline },
    });
    children.push(probe); f.capture?.trackChild(probe);
    assert.deepEqual(await once(probe, 'close'), [0, null]);
    assert.equal(readFileSync(baseline, 'utf8'), 'atexit');
    await new Promise<void>((resolve, reject) => {
      completion.once('error', reject); completion.listen(completionAddress, resolve);
    });
    chmodSync(completionAddress, 0o600);
    const manager = spawnFixture(process.execPath, ['--import', 'tsx/esm', managerEntry, 'owner', f.home], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    children.push(manager); f.capture?.trackChild(manager);
    const frame = JSON.parse(await childLine(manager, 10_000)) as { admission: LaunchAdmission; reference: LiveAdmissionReference };
    f.capture?.allowFixtureSocket(frame.reference.endpoint, manager);
    const wrapper = spawnFixture(runtime.executable, [fixture, 'wrapper'], {
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...env, INSRC_FIXTURE_ATEXIT_MARKER: skipped },
    });
    children.push(wrapper); f.capture?.trackChild(wrapper);
    const events: LifetimeEvent[] = [];
    wrapper.on('message', (event: LifetimeEvent) => events.push(event));
    const closed = once(wrapper, 'close');
    wrapper.send(frame);
    assert.equal(await waitFor(() => events.some(event => event.kind === 'ready'), 5_000), true);
    const endpoint = f.location.daemonEndpoint.address;
    f.capture?.allowFixtureSocket(endpoint, wrapper);
    const managerClosed = once(manager, 'close');
    manager.stdin!.end('exit\n');
    assert.deepEqual(await managerClosed, [0, null]);
    const request: ShutdownRequest = { operationId: 'stop', expectedInstanceId: frame.admission.childInstanceId,
      mode: 'graceful', completionEndpoint: completionAddress, completionNonce: 'd'.repeat(64) };
    assert.deepEqual(await call(endpoint, 'daemon.shutdown', request), { operationId: 'stop',
      instanceId: request.expectedInstanceId, accepted: true, mode: 'graceful' });
    assert.equal((await call(endpoint, 'daemon.lifecycleStatus') as { state: string }).state, 'draining');
    assert.equal(received, '');
    assert.deepEqual(await call(endpoint, 'daemon.shutdown', { ...request, mode: 'immediate' }), { operationId: 'stop',
      instanceId: request.expectedInstanceId, accepted: true, mode: 'immediate' });
    assert.deepEqual(await closed, [0, null]);
    assert.equal(await waitFor(() => received.includes('\n')), true);
    assert.deepEqual(JSON.parse(received), readShutdownExit(f.location, request));
    assert.deepEqual(events.at(-1), { kind: 'exit', exit: { exitCode: 0, signal: null } });
    assert.equal(existsSync(skipped), false);
  } finally {
    await stopOwnedChildren(children);
    await new Promise<void>(resolve => completion.close(() => resolve()));
    await runtime.cleanup();
    await f.cleanup();
  }
});

import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { initializeManagedTempAuthority, openManagedTempAuthority } from '../managed-temp-authority.js';
import { ManagedTempOwnership, currentManagedTempOwner } from '../managed-temp-ownership.js';
import type { LaunchReservation, TempLease } from '../managed-temp-ownership.js';
import { readProcessIdentity } from '../daemon-process.js';
import { runManagedTempProcess } from '../process-group.js';

const execute = promisify(execFile);
const controllerFixture = fileURLToPath(new URL('./fixtures/managed-temp-launch.fixture.ts', import.meta.url));
const nativeSource = fileURLToPath(new URL('../../native/source-actor/main.c', import.meta.url));

async function waitFor<T>(read: () => Promise<T>, message: string): Promise<T> {
  const deadline = Date.now() + 10_000;
  while (true) {
    try { return await read(); } catch (cause) {
      if (Date.now() >= deadline) throw new Error(message, { cause });
    }
    await delay(30);
  }
}

async function setup(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'insrc-managed-launch-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const state = join(root, 'state'), base = join(root, 'payload'), checkout = join(root, 'checkout');
  await mkdir(base);
  await mkdir(checkout);
  const binary = join(root, 'native');
  await execute(process.env['CC'] || 'cc', ['-std=c11', '-O2', '-Wall', '-Wextra', '-Werror', nativeSource, '-o', binary]);
  const authority = await initializeManagedTempAuthority(base, state);
  const scope = await authority.resolve(checkout);
  const leaseFile = join(root, 'lease.json'), marker = join(root, 'payload-marker.json');
  const registryFile = join(state, 'scopes', scope.projectKey, 'entries.json');
  const registry = async () => JSON.parse(await readFile(registryFile, 'utf8')) as {
    entries: { state: string; launches: { id: string; monitor: { pid: number } | null; settled: boolean }[] }[];
  };
  const run = (mode: string) => ['--import', 'tsx', controllerFixture, mode, state, checkout, binary, leaseFile, marker];
  return { root, state, scope, authority, binary, marker, registry, run, leaseFile };
}

test('a launcher crash before spawn leaves an unbound durable launch reservation', async t => {
  const f = await setup(t);
  await assert.rejects(execute(process.execPath, f.run('before-spawn')), { code: 23 });
  const ownership = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 10, launchSupervisor: f.binary });
  const reservation = JSON.parse(await readFile(`${f.leaseFile}.reservation`, 'utf8')) as LaunchReservation;
  await ownership.observeInactivity(f.scope);
  assert.equal((await f.registry()).entries[0]?.state, 'active');
  await assert.rejects(ownership.confirmQuiescence(reservation.reservationId), /no verified borrower/);
  await assert.rejects(stat(f.marker), { code: 'ENOENT' });
});

test('EOF after native readiness and before borrower binding prevents the real command from executing', async t => {
  const f = await setup(t);
  await assert.rejects(execute(process.execPath, f.run('before-bind')), { code: 23 });
  const reservation = JSON.parse(await readFile(`${f.leaseFile}.reservation`, 'utf8')) as LaunchReservation;
  await waitFor(() => readFile(join(reservation.receiptDirectory, 'closed'), 'utf8'), 'native pre-bind EOF was not acknowledged');
  await assert.rejects(stat(f.marker), { code: 'ENOENT' });
  const ownership = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 10, launchSupervisor: f.binary });
  await ownership.observeInactivity(f.scope);
  assert.equal((await f.registry()).entries[0]?.state, 'active');
  assert.equal((await f.registry()).entries[0]?.launches[0]?.monitor, null);
});

test('a crashed launcher leaves bound descendants protected until native drain proof is reconciled', async t => {
  const f = await setup(t);
  const launcher = spawn(process.execPath, f.run('bound'), { stdio: 'ignore' });
  const exited = once(launcher, 'exit');
  try {
    const children = await waitFor(async () => JSON.parse(await readFile(f.marker, 'utf8')) as {
      child: number; grandchild: number;
    }, 'supervised command did not create the detached grandchild');
    const rootBirth = readProcessIdentity(children.child);
    const grandchildBirth = readProcessIdentity(children.grandchild);
    assert.ok(rootBirth);
    assert.ok(grandchildBirth);
    const lease = JSON.parse(await readFile(f.leaseFile, 'utf8')) as TempLease;
    const active = (await f.registry()).entries[0];
    assert.equal(active?.state, 'active');
    assert.ok(active.launches[0]?.monitor);
    assert.equal(active.launches[0].settled, false);
    const reservationId = `${lease.leaseId}.${active.launches[0].id}`;
    const ownership = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 10, launchSupervisor: f.binary });
    await assert.rejects(ownership.confirmQuiescence(reservationId), /no drain proof/);

    launcher.kill('SIGKILL');
    await exited;
    await ownership.observeInactivity(f.scope);
    assert.equal((await f.registry()).entries[0]?.state, 'active');
    await waitFor(() => ownership.confirmQuiescence(reservationId), 'crash did not produce a native descendant drain receipt');
    assert.equal(readProcessIdentity(children.child), undefined);
    assert.equal(readProcessIdentity(children.grandchild), undefined);
    await ownership.observeInactivity(f.scope);
    assert.equal((await f.registry()).entries[0]?.state, 'orphaned');
  } finally {
    if (launcher.exitCode === null && launcher.signalCode === null) launcher.kill('SIGKILL');
    await exited;
  }
});

test('a managed launch can release after verified drain while missing supervision keeps the lease protected', async t => {
  const f = await setup(t);
  const owner = currentManagedTempOwner();
  const native = new ManagedTempOwnership(f.authority, { leaseMs: 2000, launchSupervisor: f.binary });
  const lease = await native.allocate(f.scope, 'cache', owner);
  const processResult = await runManagedTempProcess(native, lease.leaseId, process.execPath,
    ['-e', 'process.stdout.write(process.env.INSRC_MANAGED_TEST_PAYLOAD)'],
    { timeoutMs: 5000, env: { INSRC_MANAGED_TEST_PAYLOAD: lease.entry.path } });
  assert.equal(processResult.stdout, lease.entry.path);
  assert.equal(processResult.exitCode, 0);
  assert.equal((await f.registry()).entries[0]?.launches[0]?.settled, true);
  await native.release(lease.leaseId, owner);

  const unavailable = new ManagedTempOwnership(f.authority, { leaseMs: 2000, launchSupervisor: join(f.root, 'missing') });
  const next = await unavailable.allocate(f.scope, 'cache', owner);
  await assert.rejects(runManagedTempProcess(unavailable, next.leaseId, process.execPath, ['-e', 'process.exit()'], { timeoutMs: 5000 }),
    /supervisor is unavailable/);
  await assert.rejects(unavailable.release(next.leaseId, owner), /launch remains protected/);
});

import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { Duplex } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { initializeManagedTempAuthority, openManagedTempAuthority } from '../managed-temp-authority.js';
import { MANAGED_TEMP_LAUNCH_MODE, ManagedTempOwnership, currentManagedTempOwner } from '../managed-temp-ownership.js';
import type { LaunchReservation } from '../managed-temp-ownership.js';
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
  const marker = join(root, 'payload-marker.json');
  const registryFile = join(state, 'scopes', scope.projectKey, 'entries.json');
  const registry = async () => JSON.parse(await readFile(registryFile, 'utf8')) as {
    entries: { state: string; launches: { id: string; monitor: { pid: number } | null; settled: boolean }[] }[];
  };
  const run = (mode: string) => ['--import', 'tsx', controllerFixture, mode, state, checkout, binary, marker];
  return { root, state, scope, authority, binary, marker, registry, run, registryFile };
}

test('restart discovers and settles a never-started reservation with no returned identifier', async t => {
  const f = await setup(t);
  await assert.rejects(execute(process.execPath, f.run('before-spawn')), { code: 23 });
  const ownership = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 10, launchSupervisor: f.binary });
  assert.equal((await f.registry()).entries[0]?.state, 'active');
  const recovery = await ownership.reconcileLaunches(f.scope);
  assert.equal(recovery.length, 1);
  assert.equal(recovery[0]?.kind, 'never-started');
  await ownership.observeInactivity(f.scope);
  assert.equal((await f.registry()).entries[0]?.state, 'orphaned');
  await assert.rejects(stat(f.marker), { code: 'ENOENT' });
});

test('legacy launch state without a verified borrower stays protected on restart', async t => {
  const f = await setup(t);
  await assert.rejects(execute(process.execPath, f.run('before-spawn')), { code: 23 });
  const legacy = await f.registry();
  const entry = legacy.entries[0];
  assert.ok(entry);
  entry.launches = entry.launches.map(({ id, monitor, settled }) => ({ id, monitor, settled }));
  await writeFile(f.registryFile, JSON.stringify({ ...legacy, version: 2 }));
  const ownership = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 10, launchSupervisor: f.binary });
  const [unproven] = await ownership.reconcileLaunches(f.scope);
  assert.equal(unproven?.kind, 'protected');
  assert.match(unproven.reason, /no verified borrower/);
  await ownership.observeInactivity(f.scope);
  assert.equal((await f.registry()).entries[0]?.state, 'active');
});

test('EOF after native readiness and before borrower binding prevents the real command from executing', async t => {
  const f = await setup(t);
  await assert.rejects(execute(process.execPath, f.run('before-bind')), { code: 23 });
  await assert.rejects(stat(f.marker), { code: 'ENOENT' });
  const ownership = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 10, launchSupervisor: f.binary });
  await ownership.observeInactivity(f.scope);
  assert.equal((await f.registry()).entries[0]?.state, 'orphaned');
  assert.equal((await f.registry()).entries[0]?.launches[0]?.monitor, null);
});

test('restart discovers a crashed launch and reconciles its native descendant drain receipt', async t => {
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
    const active = (await f.registry()).entries[0];
    assert.equal(active?.state, 'active');
    assert.ok(active.launches[0]?.monitor);
    assert.equal(active.launches[0].settled, false);
    const ownership = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 10, launchSupervisor: f.binary });
    const pending = await ownership.reconcileLaunches(f.scope);
    assert.equal(pending.length, 1);
    assert.equal(pending[0]?.kind, 'protected');

    launcher.kill('SIGKILL');
    await exited;
    await waitFor(async () => {
      const result = await ownership.reconcileLaunches(f.scope);
      assert.equal(result[0]?.kind, 'drained');
      assert.equal(result[0]?.reservationId, pending[0]?.reservationId);
    }, 'crash did not produce a native descendant drain receipt');
    assert.equal(readProcessIdentity(children.child), undefined);
    assert.equal(readProcessIdentity(children.grandchild), undefined);
    await ownership.observeInactivity(f.scope);
    assert.equal((await f.registry()).entries[0]?.state, 'orphaned');
  } finally {
    if (launcher.exitCode === null && launcher.signalCode === null) launcher.kill('SIGKILL');
    await exited;
  }
});

test('restart preserves an armed launch with missing or mismatched drain proof', async t => {
  const f = await setup(t);
  await assert.rejects(execute(process.execPath, f.run('armed-no-go')), { code: 23 });
  const ownership = new ManagedTempOwnership(await openManagedTempAuthority(f.state), { leaseMs: 10, launchSupervisor: f.binary });
  const [pending, unarmed] = await ownership.reconcileLaunches(f.scope);
  assert.equal(pending?.kind, 'protected');
  assert.match(pending.reason, /no drain proof/);
  assert.equal(unarmed?.kind, 'never-started');
  const launchId = pending.reservationId.split('.').at(-1);
  const receipt = join(dirname(f.registryFile), `launch-${launchId}`, 'closed');
  await writeFile(receipt, 'CLOSED different-launch\n', { mode: 0o600 });

  const [mismatched] = await ownership.reconcileLaunches(f.scope);
  assert.equal(mismatched?.kind, 'protected');
  assert.match(mismatched.reason, /differs from the bound borrower/);
  await ownership.observeInactivity(f.scope);
  assert.equal((await f.registry()).entries[0]?.state, 'active');
  await assert.rejects(stat(f.marker), { code: 'ENOENT' });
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

test('native exec requires an exact durable arm even after the gate receives GO', async t => {
  const f = await setup(t);
  const owner = currentManagedTempOwner();
  const ownership = new ManagedTempOwnership(f.authority, { leaseMs: 2000, launchSupervisor: f.binary });
  const lease = await ownership.allocate(f.scope, 'scratch', owner);
  const reservation = await ownership.reserveLaunch(lease.leaseId, owner);
  const native = spawn(f.binary, [
    MANAGED_TEMP_LAUNCH_MODE, reservation.receiptDirectory, reservation.token, String(owner.pid),
    process.execPath, '-e', 'require("node:fs").writeFileSync(process.argv[1], "unexpected exec")', f.marker,
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] });
  const exited = once(native, 'exit');
  const gate = native.stdio[3] as Duplex;
  // A rejecting monitor closes the socket without reading the environment.
  gate.on('error', () => gate.destroy());
  try {
    const [ready] = await once(gate, 'data') as [Buffer];
    assert.ok(ready.toString().startsWith(`WAITING ${reservation.token} `));
    assert.ok(native.pid);
    const monitor = readProcessIdentity(native.pid);
    assert.ok(monitor);
    await assert.rejects(ownership.armBorrower(reservation.reservationId, {
      owner, monitor: { pid: monitor.pid, identity: monitor.startedAt },
    }), /no eligible bound monitor/);
    gate.write(`GO ${reservation.token}\nENV 0\n`);
    assert.equal((await exited)[0], 125);
    await assert.rejects(stat(f.marker), { code: 'ENOENT' });
    await assert.rejects(stat(join(reservation.receiptDirectory, 'closed')), { code: 'ENOENT' });
  } finally {
    gate.destroy();
    await exited;
  }
});

test('a prepared launch runs once and refuses a reservation from a different scope', async t => {
  const f = await setup(t);
  const owner = currentManagedTempOwner();
  const ownership = new ManagedTempOwnership(f.authority, { leaseMs: 2000, launchSupervisor: f.binary });
  const lease = await ownership.allocate(f.scope, 'scratch', owner);
  const reservation = await ownership.reserveLaunch(lease.leaseId, owner);
  const otherScope = await f.authority.daemonScope();
  const otherLease = await ownership.allocate(otherScope, 'scratch', owner);
  const otherReservation = await ownership.reserveLaunch(otherLease.leaseId, owner);
  const run = (prepared: LaunchReservation) => runManagedTempProcess(
    ownership, prepared, process.execPath,
    ['-e', 'require("node:fs").appendFileSync(process.argv[1], "exec\\n")', f.marker],
    { timeoutMs: 5000 },
  );
  await assert.rejects(run({ ...reservation, reservationId: otherReservation.reservationId }), /verify the supervised/);
  await assert.rejects(stat(f.marker), { code: 'ENOENT' });
  assert.equal((await run(reservation)).exitCode, 0);
  assert.equal((await f.registry()).entries[0]?.launches.length, 1);
  await assert.rejects(run(reservation), /cannot be bound/);
  assert.equal(await readFile(f.marker, 'utf8'), 'exec\n');
  await ownership.release(lease.leaseId, owner);
});

test('arming rejects a bound monitor from another scope and refuses a second grant', async t => {
  const f = await setup(t);
  const owner = currentManagedTempOwner();
  const ownership = new ManagedTempOwnership(f.authority, { leaseMs: 2000, launchSupervisor: f.binary });
  const scopes = [f.scope, await f.authority.daemonScope()];
  const monitors = [];
  for (const scope of scopes) {
    const lease = await ownership.allocate(scope, 'scratch', owner);
    const reservation = await ownership.reserveLaunch(lease.leaseId, owner);
    const native = spawn(f.binary, [
      MANAGED_TEMP_LAUNCH_MODE, reservation.receiptDirectory, reservation.token, String(owner.pid),
      process.execPath, '-e', 'require("node:fs").appendFileSync(process.argv[1], "exec\\n")', f.marker,
    ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] });
    const exited = once(native, 'exit');
    const gate = native.stdio[3] as Duplex;
    gate.on('error', () => gate.destroy());
    t.after(async () => { gate.destroy(); await exited; });
    await once(gate, 'data');
    assert.ok(native.pid);
    const identity = readProcessIdentity(native.pid);
    assert.ok(identity);
    const proof = { owner, monitor: { pid: identity.pid, identity: identity.startedAt } };
    await ownership.bindBorrower(reservation.reservationId, proof);
    monitors.push({ reservation, proof, gate, exited });
  }
  const [first, second] = monitors;
  assert.ok(first && second);
  await assert.rejects(ownership.armBorrower(second.reservation.reservationId, first.proof), /no eligible bound monitor/);
  const arm = await ownership.armBorrower(first.reservation.reservationId, first.proof);
  await assert.rejects(ownership.armBorrower(first.reservation.reservationId, first.proof), /no eligible bound monitor/);
  second.gate.write(`GO ${arm}\nENV 0\n`);
  assert.equal((await second.exited)[0], 125);
  await assert.rejects(stat(f.marker), { code: 'ENOENT' });
  first.gate.write(`GO ${arm}\nENV 0\n`);
  assert.equal((await first.exited)[0], 0);
  await ownership.confirmQuiescence(first.reservation.reservationId);
  assert.equal(await readFile(f.marker, 'utf8'), 'exec\n');
});

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, copyFile, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { Worker } from 'node:worker_threads';
import { initializeManagedTempAuthority, openManagedTempAuthority } from '../../shared/managed-temp-authority.js';
import { currentManagedTempClock, currentManagedTempOwner } from '../../shared/managed-temp-ownership.js';
import { activateDaemonServing } from '../managed-daemon-probation.js';
import { readManagedRootPage } from '../managed-temp-discovery.js';
import { managedTempSweepPolicy, sampleManagedTempVolume } from '../managed-temp-policy.js';
import { ManagedTempRemoval } from '../managed-temp-removal.js';
import { runManagedTempSweep } from '../managed-temp-sweep.js';
import { readManagedTempStability, writeManagedTempStability } from '../managed-temp-stability.js';
import { directDispatch } from '../server.js';
import { ThreadServices } from '../threads/main-services.js';
import { ManagedTempSweepService } from '../threads/managed-temp-sweep-service.js';
import { startWorker } from '../threads/workers.js';

const execute = promisify(execFile);
const source = fileURLToPath(new URL('../../native/managed-temp-removal/main.c', import.meta.url));

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'insrc-temp-sweep-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const payload = join(root, 'payload'), state = join(root, 'state'), binary = join(root, 'actor');
  const checkout = join(root, 'checkout');
  await mkdir(payload);
  await mkdir(checkout);
  await execute(process.env['CC'] ?? 'cc', [
    '-std=c11', '-O2', '-Wall', '-Wextra', '-Werror', '-DINSRC_MANAGED_TEMP_LEGACY_FIXTURE=1', source, '-o', binary,
  ]);
  const authority = await initializeManagedTempAuthority(payload, state);
  const removal = new ManagedTempRemoval(authority, { binary, legacyFixture: true });
  const scope = await authority.resolve(checkout);
  const owner = currentManagedTempOwner();
  const lease = await removal.storage.allocate(scope, 'scratch', owner);
  await writeFile(join(lease.entry.path, 'data'), 'fixture data');
  await removal.storage.release(lease.leaseId, owner);
  return { root, state, binary, authority, removal, scope, lease, checkout, owner };
}

async function eventually(check: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!await check()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for managed temp fixture');
    await delay(15);
  }
}

const exists = (path: string) => lstat(path).then(() => true,
  error => { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error; });

test('ordinary startup and committed update promotion both start background services after serving', async () => {
  const forward = directDispatch({});
  const events: string[] = [];
  const start = () => { events.push('start'); };
  await activateDaemonServing(undefined, async () => { events.push('listen'); }, forward, start);
  assert.deepEqual(events, ['listen', 'start']);
  events.length = 0;
  await activateDaemonServing({
    activate(dispatch) {
      assert.equal(dispatch, forward);
      events.push('activate');
    },
  }, async () => { assert.fail('the probation socket is already listening'); }, forward, start);
  assert.deepEqual(events, ['activate', 'start']);
});

test('a scoped discovery fault preserves healthy normal cleanup and global binding failure blocks it', async t => {
  const f = await fixture(t);
  const loose = join(f.scope.root, 'loose');
  await writeFile(loose, 'unregistered');
  const policy = managedTempSweepPolicy({ INSRC_MANAGED_TEMP_SCRATCH_RETENTION_MS: '1' });
  const sample: typeof sampleManagedTempVolume = async scope => ({
    ...await sampleManagedTempVolume(scope), mode: 'normal', usedPct: 40,
  });
  const common = {
    removal: f.removal, policy, discoveryBinary: f.binary, admitted: async () => true,
    priorNativeDrained: async () => true, stopped: () => false, sample,
  };
  const before = await runManagedTempSweep({
    ...common, authority: { ...f.authority, listScopes: async () => { throw new Error('authority binding replaced'); } },
  });
  assert.equal(before.coverage, 'inconclusive');
  assert.match(before.blockedReason ?? '', /binding replaced/);
  assert.equal(await exists(f.lease.entry.path), true);
  const after = await runManagedTempSweep({
    ...common, authority: {
      ...f.authority, listScopes: async () => ({
        scopes: [f.scope], faults: [{ scopeKey: 'corrupt-scope', reason: 'scope registry invalid' }],
      }),
    },
  });
  assert.equal(after.coverage, 'partial');
  assert.deepEqual(after.coveredScopeKeys, []);
  assert.deepEqual(after.faults, [
    { scopeKey: 'corrupt-scope', reason: 'scope registry invalid' },
    { scopeKey: f.scope.projectKey, reason: 'Managed scope directory changed before discovery acknowledgement' },
  ]);
  assert.equal(after.report?.mode, 'normal');
  assert.equal(await exists(f.lease.entry.path), false);
  assert.equal(await readFile(loose, 'utf8'), 'unregistered');
});

test('dedicated APFS pressure is reported independently of the shared payload parent', async t => {
  const f = await fixture(t);
  const volume = await sampleManagedTempVolume(f.scope);
  const result = await runManagedTempSweep({
    authority: { ...f.authority, listScopes: async () => ({ scopes: [f.scope], faults: [],
      dedicatedApfs: [{ scopeKey: f.scope.projectKey, device: volume.device, mount: volume.mount }] }) },
    removal: f.removal, discoveryBinary: f.binary, policy: managedTempSweepPolicy({}),
    admitted: async () => true, priorNativeDrained: async () => true, stopped: () => false,
    sample: async scope => scope.root === f.scope.root ? { ...volume, mode: 'pressure', usedPct: 96 }
      : { device: '999999', mount: '999999', mode: 'normal', usedPct: 10 },
  });
  assert.equal(result.blockedReason, undefined);
  assert.equal(result.dedicatedExt4, undefined);
  assert.deepEqual(result.dedicatedApfs, [{ scopeKey: f.scope.projectKey, filesystemId: volume.device,
    beforePct: 96, afterPct: 96, mode: 'pressure', pressurePersists: true }]);
  assert.equal(await exists(f.lease.entry.path), true, 'normal retention still protects the released entry');
});

test('a same-process replacement waits for the prior actor and recovers the lost claim result', { timeout: 20_000 }, async t => {
  const f = await fixture(t);
  const actor = join(f.root, 'controlled');
  const entered = actor + '.entered';
  const proceed = actor + '.proceed';
  await copyFile(f.binary, actor + '.native');
  await writeFile(actor, [
    '#!/bin/sh',
    'if [ "$1" != remove ] || [ -f "$0.entered" ]; then exec "$0.native" "$@"; fi',
    ': > "$0.entered"',
    'while [ ! -f "$0.proceed" ]; do sleep .02; done',
    '"$0.native" stage "$2" "$3" "$4" "$5" "$6" "$7" "$8" || exit 24',
    'exit 23',
    '',
  ].join('\n'), { mode: 0o700 });
  const keys = {
    INSRC_MANAGED_TEMP_STATE: f.state,
    INSRC_MANAGED_TEMP_SWEEP_INTERVAL_MS: '35',
    INSRC_MANAGED_TEMP_SCRATCH_RETENTION_MS: '1',
  };
  const original = Object.fromEntries(Object.keys(keys).map(key => [key, process.env[key]]));
  Object.assign(process.env, keys);
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const services = new ThreadServices(() => ({ startedAt: 0, modelState: { status: 'ready' }, installedCommit: '' }));
  const generations: Worker[] = [];
  const service = new ManagedTempSweepService(services, async () => [{ path: f.checkout }],
    (svc, name, script, extra, created) => startWorker(svc, name, script, extra, (worker, reclaimed) => {
      generations.push(worker);
      created?.(worker, reclaimed);
    }),
    authority => new ManagedTempRemoval(authority, { binary: actor, legacyFixture: true, bindNativeToDaemon: true }),
  );
  try {
    service.start();
    await eventually(() => exists(entered));
    assert.equal(generations.length, 1);
    const [worker] = generations;
    assert.ok(worker);
    await worker.terminate();
    await delay(140);
    assert.equal(generations.length, 1, 'replacement cannot start while prior native operations are outstanding');
    assert.equal(await exists(f.lease.entry.path), true);
    await writeFile(proceed, '');
    await eventually(async () => generations.length > 1 && !await exists(f.lease.entry.path)
      && (await f.removal.storage.listCleanupClaims(f.scope).catch(() => [undefined])).length === 0);
  } finally {
    if (!await exists(proceed)) await writeFile(proceed, '');
    await service.stop();
  }
});

test('unwritable control storage records a blocked attempt before fresh claims', async t => {
  const f = await fixture(t);
  await chmod(f.state, 0o500);
  try {
    const attempt = await runManagedTempSweep({
      authority: f.authority, removal: f.removal,
      policy: managedTempSweepPolicy({ INSRC_MANAGED_TEMP_SCRATCH_RETENTION_MS: '1' }),
      admitted: async () => true, priorNativeDrained: async () => true, stopped: () => false,
    });
    assert.equal(attempt.coverage, 'inconclusive');
    assert.ok(attempt.blockedReason);
    assert.equal(attempt.report, undefined);
    assert.equal(await exists(f.lease.entry.path), true);
    assert.deepEqual(await f.removal.storage.listCleanupClaims(f.scope), []);
  } finally {
    await chmod(f.state, 0o700);
  }
});

test('completed scope passes alternate first priority across authority restart', async t => {
  const f = await fixture(t);
  const checkout = join(f.root, 'second');
  await mkdir(checkout);
  const second = await f.authority.resolve(checkout);
  await f.removal.storage.allocate(second, 'cache', f.owner);
  const deniedCheckout = join(f.root, 'denied');
  await mkdir(deniedCheckout);
  const denied = await f.authority.resolve(deniedCheckout);
  await f.removal.storage.allocate(denied, 'cache', f.owner);
  const keys = [f.scope.projectKey, second.projectKey].sort();
  const sweep = async () => runManagedTempSweep({
    authority: await openManagedTempAuthority(f.state), removal: f.removal, discoveryBinary: f.binary,
    policy: managedTempSweepPolicy({}), admitted: async scope => scope.root !== denied.root,
    priorNativeDrained: async () => true, stopped: () => false,
  });
  assert.deepEqual((await sweep()).coveredScopeKeys, keys);
  assert.deepEqual((await sweep()).coveredScopeKeys, [...keys].reverse());
  assert.deepEqual((await sweep()).coveredScopeKeys, keys);
});

test('wide scope pages replay after invalid or unacknowledged cursors and find registered entries after restart', async t => {
  const f = await fixture(t);
  const padding = Array.from({ length: 4100 }, () => randomUUID());
  for (const name of padding) await mkdir(join(f.scope.root, name), { mode: 0o700 });
  const volume = await sampleManagedTempVolume(f.scope);
  const first = await readManagedRootPage(f.state, f.scope, volume, f.binary);
  assert.equal(first.names.length, 4096);
  assert.ok(first.next);
  const names = new Set(first.names);
  const late = padding.find(name => !names.has(name));
  assert.ok(late);
  const lease = await f.removal.storage.registerExisting(f.scope, late, 'scratch', f.owner);
  await f.removal.storage.release(lease.leaseId, f.owner);
  const prior = await f.removal.storage.observe(f.scope, late);
  assert.equal(prior.kind, 'registered');
  const original = f.lease.entry.id;
  const cursorPath = join(f.state, `sweep-discovery-${f.scope.projectKey}.json`);
  let churn = true;
  const examined: string[] = [];
  const sweep = async () => runManagedTempSweep({
    authority: await openManagedTempAuthority(f.state), discoveryBinary: f.binary,
    policy: managedTempSweepPolicy({ INSRC_MANAGED_TEMP_SCRATCH_RETENTION_MS: '1' }),
    admitted: async () => true, priorNativeDrained: async () => true, stopped: () => false,
    removal: {
      storage: {
        observe: async (scope, target) => {
          examined.push(target);
          if (churn) {
            churn = false;
            await chmod(f.scope.root, 0o500);
            await chmod(f.scope.root, 0o700);
          }
          if (target === late) return f.removal.storage.observe(scope, target);
          if (target === original) return { ...prior, target, entryId: target, protectedEntry: true };
          return { ...prior, target, kind: 'proven-absent' };
        },
        observeInactivity: scope => f.removal.storage.observeInactivity(scope),
        listCleanupClaims: scope => f.removal.storage.listCleanupClaims(scope),
      },
      remove: (observation, proof) => f.removal.remove(observation, proof),
      removeRegisteredBatch: (observation, mount) => f.removal.removeRegisteredBatch(observation, mount),
      recover: (claim, drained) => f.removal.recover(claim, drained),
      retireSettled: () => f.removal.retireSettled(),
    },
  });
  const changed = await sweep();
  assert.ok(changed.faults.some(fault => /directory changed before discovery acknowledgement/.test(fault.reason)));
  assert.equal(await exists(cursorPath), false);
  assert.equal(await exists(lease.entry.path), true);

  const partial = await sweep();
  assert.equal(partial.coverage, 'partial');
  assert.equal(await exists(lease.entry.path), true);
  const cursor = JSON.parse(await readFile(cursorPath, 'utf8')) as { witness: string };
  await writeFile(cursorPath, JSON.stringify({ ...cursor, witness: 'ffff' }));
  const reset = await sweep();
  assert.ok(reset.faults.some(fault => /saved directory cursor changed/.test(fault.reason)));
  assert.equal(await exists(lease.entry.path), true);

  examined.length = 0;
  await sweep();
  assert.ok(examined.includes(late), 'the recovered continuation processes the actual registered entry');
  assert.ok(examined.length < 16, 'resume seeks directly, without replaying the first 4,096 names');
  assert.equal(await exists(lease.entry.path), false);

  await rename(f.scope.root, f.scope.root + '.original');
  await mkdir(f.scope.root, { mode: 0o700 });
  const replacement = join(f.scope.root, late);
  await mkdir(replacement, { mode: 0o700 });
  const replacedPage = await readManagedRootPage(f.state, f.scope, volume, f.binary);
  assert.equal(replacedPage.discarded, true);
  assert.deepEqual(replacedPage.names, [late]);
  examined.length = 0;
  const replacedSweep = await sweep();
  assert.deepEqual(examined, []);
  assert.ok(replacedSweep.faults.some(fault => /scope identity changed/.test(fault.reason)));
  assert.equal(await exists(replacement), true);
});

test('a full pressure checkpoint does not stop registered discovery later in the same page', async t => {
  const f = await fixture(t);
  for (let i = 0; i < 12; ++i) await mkdir(join(f.scope.root, randomUUID()), { mode: 0o700 });
  const volume = await sampleManagedTempVolume(f.scope);
  const page = await readManagedRootPage(f.state, f.scope, volume, f.binary);
  const last = page.names.at(-1);
  assert.ok(last);
  const original = f.lease.entry.id;
  // Use the real enumeration order to put an eligible registered candidate after pressure faults.
  if (last !== original) {
    const lease = await f.removal.storage.registerExisting(f.scope, last, 'cache', f.owner);
    await f.removal.storage.release(lease.leaseId, f.owner);
  }
  const state = await readManagedTempStability(f.state, volume);
  const now = currentManagedTempClock();
  for (let i = 0; i < 256; ++i) {
    state.endpoints.push({ scopeKey: f.scope.projectKey, target: `pending-${i}`, fingerprint: 'a'.repeat(64), completedAt: now });
  }
  await writeManagedTempStability(f.state, state);
  const examined: string[] = [];
  const report = await runManagedTempSweep({
    authority: f.authority, discoveryBinary: f.binary,
    policy: managedTempSweepPolicy(last === original
      ? { INSRC_MANAGED_TEMP_SCRATCH_RETENTION_MS: '1' } : { INSRC_MANAGED_TEMP_CACHE_RETENTION_MS: '1' }),
    sample: async scope => ({ ...await sampleManagedTempVolume(scope), mode: 'pressure', usedPct: 95 }),
    admitted: async () => true, priorNativeDrained: async () => true, stopped: () => false,
    removal: {
      storage: {
        observe: async (scope, target) => {
          examined.push(target);
          return f.removal.storage.observe(scope, target);
        },
        observeInactivity: scope => f.removal.storage.observeInactivity(scope),
        listCleanupClaims: scope => f.removal.storage.listCleanupClaims(scope),
      },
      remove: (observation, proof) => f.removal.remove(observation, proof),
      removeRegisteredBatch: (observation, mount) => f.removal.removeRegisteredBatch(observation, mount),
      recover: (claim, drained) => f.removal.recover(claim, drained),
      retireSettled: () => f.removal.retireSettled(),
    },
  });
  assert.ok(report.faults.some(fault => /checkpoint budget exhausted/.test(fault.reason)));
  assert.equal(examined.at(-1), last);
  assert.equal(await exists(join(f.scope.root, last)), false);
});

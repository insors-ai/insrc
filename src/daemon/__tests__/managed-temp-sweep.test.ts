import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmod, copyFile, lstat, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { Worker } from 'node:worker_threads';
import { initializeManagedTempAuthority } from '../../shared/managed-temp-authority.js';
import { currentManagedTempOwner } from '../../shared/managed-temp-ownership.js';
import { activateDaemonServing } from '../managed-daemon-probation.js';
import { managedTempSweepPolicy, sampleManagedTempVolume } from '../managed-temp-policy.js';
import { ManagedTempRemoval } from '../managed-temp-removal.js';
import { runManagedTempSweep } from '../managed-temp-sweep.js';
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
    removal: f.removal, policy, admitted: async () => true,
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
  assert.deepEqual(after.coveredScopeKeys, [f.scope.projectKey]);
  assert.deepEqual(after.faults, [{ scopeKey: 'corrupt-scope', reason: 'scope registry invalid' }]);
  assert.equal(after.report?.mode, 'normal');
  assert.equal(await exists(f.lease.entry.path), false);
  assert.equal(await readFile(loose, 'utf8'), 'unregistered');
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

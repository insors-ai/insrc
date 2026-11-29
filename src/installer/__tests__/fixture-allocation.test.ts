import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import childProcess from 'node:child_process';
import http from 'node:http';
import { join } from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
import { once } from 'node:events';
import { createRun } from '../../../scripts/test-harness/context.mjs';
import { withRun } from '../../../scripts/test-harness/process.mjs';
import { spawnFixture, stopOwnedChildren } from '../../daemon/tools/__tests__/_proc.js';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
import { managerFixture } from './_manager-fixture.js';
import { ollamaFixture } from './_ollama-fixture.js';
import { ControllerStore } from '../controller-store.js';
import { trackRuntimeFixtureConsumer } from './_runtime-fixture.js';

test('fixture registration allocation failure occurs before any detached actor starts', async () => {
  const capture = await ownedRuntimeHome('insrc-admission-');
  try {
    const original = createRun(capture.root, { mode: 'build' });
    const run = { ...original, environment: () => ({ ...original.environment(), INSRC_BUILD_CONFIRM_CLOSURE: '1' }) };
    await withRun(run, async () => {
      const mkdir = fs.mkdirSync, spawn = childProcess.spawn, keys = ['INSRC_TEST_RUN_ID', 'INSRC_TEST_ROOT'] as const;
      const saved = keys.map(key => process.env[key]), environment: NodeJS.ProcessEnv = run.environment();
      let starts = 0;
      try {
        for (const key of keys) process.env[key] = environment[key];
        fs.mkdirSync = ((path: fs.PathLike, ...args: unknown[]) => {
          if (String(path) === join(run.workspace, 'actors')) throw Object.assign(new Error('fixture marker allocation failed'), { code: 'ENOSPC' });
          return Reflect.apply(mkdir, fs, [path, ...args]);
        }) as typeof fs.mkdirSync;
        childProcess.spawn = ((...args: Parameters<typeof childProcess.spawn>) => { starts++; return spawn(...args); }) as typeof childProcess.spawn;
        syncBuiltinESMExports();
        assert.throws(() => spawnFixture(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' }), {
          code: 'ENOSPC', message: 'fixture marker allocation failed',
        });
        assert.equal(starts, 0, 'disk-pressure registration failure must not create an actor without its owner');
      } finally {
        fs.mkdirSync = mkdir; childProcess.spawn = spawn; syncBuiltinESMExports();
        keys.forEach((key, index) => { if (saved[index] === undefined) delete process.env[key]; else process.env[key] = saved[index]; });
      }
    });
  } finally { await capture.cleanup(); }
});

test('fixture disposal never readdresses an original group after confirmed release', async () => {
  const capture = await ownedRuntimeHome('insrc-released-');
  const child = capture.trackChild(spawnFixture(process.execPath, ['-e', '0'], { stdio: 'ignore' }));
  const kill = process.kill; let probes = 0;
  try {
    assert.deepEqual(await once(child, 'close'), [0, null]); await stopOwnedChildren([child]);
    assert.equal(typeof child.pid, 'number');
    process.kill = ((pid: number, signal?: string | number) => {
      if (pid === -child.pid!) { probes++; if (signal !== 0) throw Error('released group must not be signalled'); return true; }
      return kill(pid, signal as NodeJS.Signals | number);
    }) as typeof process.kill;
    await stopOwnedChildren([child]); await capture.cleanup();
    assert.equal(probes, 0, 'a reused numeric group is unrelated to the original terminal disposal');
  } finally { process.kill = kill; await capture.cleanup(); }
});

test('owned command marker allocation failure closes its log before any actor starts', async () => {
  const capture = await ownedRuntimeHome('insrc-command-admission-');
  try {
    const original = createRun(capture.root, { mode: 'build' });
    const run = { ...original, environment: () => ({ ...original.environment(), INSRC_BUILD_CONFIRM_CLOSURE: '1' }) };
    const work = withRun(run, async scope => {
      const mkdir = fs.mkdirSync, open = fs.openSync, spawn = childProcess.spawn;
      let starts = 0, descriptor: number | undefined;
      try {
        fs.mkdirSync = ((path: fs.PathLike, ...args: unknown[]) => {
          if (String(path) === join(run.workspace, 'actors')) throw Object.assign(new Error('command marker allocation failed'), { code: 'ENOSPC' });
          return Reflect.apply(mkdir, fs, [path, ...args]);
        }) as typeof fs.mkdirSync;
        fs.openSync = ((...args: Parameters<typeof fs.openSync>) => {
          const fd = open(...args); if (String(args[0]).startsWith(run.workspace) && String(args[0]).endsWith('.log')) descriptor = fd; return fd;
        }) as typeof fs.openSync;
        childProcess.spawn = ((...args: Parameters<typeof childProcess.spawn>) => { starts++; return spawn(...args); }) as typeof childProcess.spawn;
        syncBuiltinESMExports();
        await assert.rejects(scope.start(process.execPath, ['-e', 'setInterval(()=>{},1000)']), { code: 'ENOSPC', message: 'command marker allocation failed' });
        assert.equal(starts, 0); assert.equal(typeof descriptor, 'number');
        assert.throws(() => fs.fstatSync(descriptor!), { code: 'EBADF' }, 'the original opened log descriptor is positively closed');
      } finally { fs.mkdirSync = mkdir; fs.openSync = open; childProcess.spawn = spawn; syncBuiltinESMExports(); }
    });
    capture.trackResource(work); await work;
    const cleanup = JSON.parse(fs.readFileSync(join(run.workspace, 'cleanup.json'), 'utf8'));
    assert.equal(cleanup.confirmedClosed, true); assert.equal(cleanup.closureMode, 'owned-groups');
  } finally { await capture.cleanup(); }
});

test('manager fixture initialization failure closes its original store and disposes its captured root', async t => {
  const mkdtemp = fs.mkdtempSync, close = ControllerStore.prototype.close;
  let root: string | undefined, closes = 0;
  try {
    t.mock.method(fs, 'mkdtempSync', (...args: Parameters<typeof fs.mkdtempSync>) => {
      const value = Reflect.apply(mkdtemp, fs, args) as string;
      if (String(args[0]).includes('insrc-mgr-')) root = value;
      return value;
    });
    t.mock.method(ControllerStore.prototype, 'commit', () => { throw Object.assign(Error('fixture controller disk full'), { code: 'ENOSPC' }); });
    t.mock.method(ControllerStore.prototype, 'close', function(this: ControllerStore) { closes++; return close.call(this); });
    syncBuiltinESMExports();
    await assert.rejects(managerFixture(), { code: 'ENOSPC', message: 'fixture controller disk full' });
    assert.equal(closes, 1); assert.equal(typeof root, 'string'); assert.equal(fs.existsSync(root!), false);
  } finally { t.mock.restoreAll(); syncBuiltinESMExports(); }
});

test('dependency fixture initialization failure closes its private server before disposing its captured root', async t => {
  const mkdtemp = fs.mkdtempSync, write = fs.writeFileSync, createServer = http.createServer;
  let root: string | undefined, server: ReturnType<typeof http.createServer> | undefined, closes = 0;
  try {
    t.mock.method(fs, 'mkdtempSync', (...args: Parameters<typeof fs.mkdtempSync>) => {
      const value = Reflect.apply(mkdtemp, fs, args) as string;
      if (String(args[0]).includes('iop-')) root = value;
      return value;
    });
    t.mock.method(fs, 'writeFileSync', (...args: Parameters<typeof fs.writeFileSync>) => {
      if (root && String(args[0]) === join(root, 'home/config.json')) throw Object.assign(Error('fixture configuration disk full'), { code: 'ENOSPC' });
      return Reflect.apply(write, fs, args);
    });
    t.mock.method(http, 'createServer', (...args: Parameters<typeof http.createServer>) => {
      server = Reflect.apply(createServer, http, args) as ReturnType<typeof http.createServer>;
      server.on('close', () => { closes++; }); return server;
    });
    syncBuiltinESMExports();
    await assert.rejects(ollamaFixture(), { code: 'ENOSPC', message: 'fixture configuration disk full' });
    assert.ok(server); assert.equal(server.listening, false); assert.ok(closes >= 1);
    assert.equal(typeof root, 'string'); assert.equal(fs.existsSync(root!), false);
  } finally { t.mock.restoreAll(); syncBuiltinESMExports(); }
});

test('failed fixture program retains its protected home when nested completion is unconfirmed', async t => {
  const capture = await ownedRuntimeHome('insrc-consumer-failure-');
  const child = trackRuntimeFixtureConsumer(capture, spawnFixture(process.execPath, ['-e', 'process.exitCode=7'], { stdio: 'ignore' }));
  const closed = once(child, 'close'); fs.chmodSync(capture.root, 0o500);
  assert.deepEqual(await closed, [7, null]);
  await assert.rejects(capture.cleanup(), { code: 'fixture-cleanup-uncertain' });
  assert.equal(fs.lstatSync(capture.root).mode & 0o7777, 0o500);
  t.diagnostic(`Deliberate negative fixture retained without unsealing: ${capture.root}`);
});

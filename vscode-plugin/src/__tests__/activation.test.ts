/**
 * Story E20260921ad0d45c9:S001 / t6 — activation shell tests.
 * Uses fakes for the ipc client + status surface; no VS Code host.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { activateExtension, createDaemonConnection, createInstallerActivation, runReachabilityProbe } from '../activation.js';
import { resolveInstallationLocation } from '../../../src/installer/location.js';
import type { InstallationInspection } from '../../../src/installer/manager-observation.js';
import type { StatusSnapshot, StatusSurface } from '../surfaces/status-surface.js';
import type { IpcClient, DaemonReachability, DaemonStatus } from '../../../src/shared/ipc-client.js';

const HERE = dirname(fileURLToPath(import.meta.url));
// VS Code owns the real event loop; this standalone fixture owns a ref while
// exercising production's intentionally unrefed probe deadlines.
let keepAlive:ReturnType<typeof setInterval>;
before(()=>{keepAlive=setInterval(()=>{},1000);});
after(()=>clearInterval(keepAlive));
const PKG = join(HERE, '..');

class FakeStatus implements StatusSurface {
  snapshot: StatusSnapshot = { state: 'unknown' };
  set(next: StatusSnapshot): void {
    this.snapshot = next;
  }
  current(): StatusSnapshot {
    return this.snapshot;
  }
}

function clientReturning(reachability: DaemonReachability | (() => Promise<DaemonReachability>)): IpcClient {
  return {
    rpc: async () => undefined as never,
    status: async () => ({ uptime: 0, repos: [], queueDepth: 0, embeddingsPending: 0 } as DaemonStatus),
    reachability: typeof reachability === 'function' ? reachability : async () => reachability,
  };
}

test('runReachabilityProbe pushes the derived running/stopped/errored state into the status surface', async () => {
  for (const state of ['running', 'stopped', 'errored'] as const) {
    const status = new FakeStatus();
    await runReachabilityProbe({ client: clientReturning(state), status });
    assert.equal(status.current().state, state);
  }
});

test('runReachabilityProbe degrades a hung probe to errored within the bounded deadline', async () => {
  const status = new FakeStatus();
  // A reachability() that never settles — the bounded timeout must win.
  const hung = clientReturning(() => new Promise<DaemonReachability>(() => {}));
  await runReachabilityProbe({ client: hung, status, probeTimeoutMs: 20 });
  assert.equal(status.current().state, 'errored');
});

test('runReachabilityProbe never throws even if reachability() rejects', async () => {
  const status = new FakeStatus();
  const throwing = clientReturning(async () => {
    throw new Error('unexpected');
  });
  await runReachabilityProbe({ client: throwing, status, probeTimeoutMs: 50 });
  assert.equal(status.current().state, 'errored');
});

test('activateExtension returns synchronously without throwing and leaves status at unknown until the probe resolves', () => {
  const status = new FakeStatus();
  let resolveProbe: (r: DaemonReachability) => void = () => {};
  const client = clientReturning(() => new Promise<DaemonReachability>((r) => { resolveProbe = r; }));

  // Must not throw and must not block on the probe.
  assert.doesNotThrow(() => activateExtension({ client, status }));
  assert.equal(status.current().state, 'unknown', 'activation does not await the probe');

  // Once the probe resolves, the status updates (fire-and-forget completion).
  resolveProbe('running');
});

// ---- t2: scaffold + thin-boundary source scan ------------------------------

test('the extension package is scaffolded (package.json + tsconfig + activate/deactivate entry)', () => {
  const pkg = JSON.parse(readFileSync(join(PKG, '..', 'package.json'), 'utf8'));
  assert.equal(pkg.main, './out/extension.js');
  assert.ok(pkg.engines?.vscode, 'declares an engines.vscode range');
  assert.deepEqual(pkg.activationEvents, ['onStartupFinished']);
  // Marketplace listing metadata is delivered by Story S006 (publish scaffolding).
  assert.equal(typeof pkg.publisher, 'string', 'S006 added the Marketplace publisher');

  const entry = readFileSync(join(PKG, 'extension.ts'), 'utf8');
  assert.match(entry, /export function activate\(/);
  assert.match(entry, /export function deactivate\(/);
});

test('only extension.ts imports vscode, and it reaches the daemon only via the shared ipc-client (k2/k5)', () => {
  const entry = readFileSync(join(PKG, 'extension.ts'), 'utf8');
  assert.match(entry, /createDaemonConnection\(/);
  assert.match(readFileSync(join(PKG, 'activation.ts'), 'utf8'), /from '\.\.\/\.\.\/src\/shared\/ipc-client\.js'/);

  // No reasoning/cloud path anywhere in the extension sources (k2/lc2).
  const files = [
    'extension.ts',
    'activation.ts',
    'surfaces/status-surface.ts',
    'surfaces/command-registry.ts',
    'surfaces/consent-gate.ts',
    'surfaces/types.ts',
  ];
  for (const f of files) {
    const src = readFileSync(join(PKG, f), 'utf8');
    assert.doesNotMatch(src, /https?:\/\//, `${f} opens no cloud/HTTP path`);
    assert.doesNotMatch(src, /\bfetch\(|undici|axios\b/, `${f} makes no HTTP call`);
    // The activation core + surfaces must NOT import vscode (only extension.ts may).
    if (f !== 'extension.ts') {
      assert.doesNotMatch(src, /from 'vscode'/, `${f} must not import vscode (injectable boundary)`);
    }
  }
});
/** A client whose reachability answers one value per call, the last one repeating. */
const sequenced = (...answers: DaemonReachability[]): IpcClient => {
  let n = 0;
  return clientReturning(async () => answers[Math.min(n++, answers.length - 1)]!);
};
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 10));

test('runReachabilityProbe answers the state it pushed into the status surface', async () => {
  for (const state of ['running', 'stopped', 'errored'] as const) {
    const status = new FakeStatus();
    assert.equal(await runReachabilityProbe({ client: clientReturning(state), status }), state);
    assert.equal(status.current().state, state);
  }
  // A hung or throwing probe answers errored, as it shows.
  const hung = new FakeStatus();
  assert.equal(await runReachabilityProbe({ client: clientReturning(() => new Promise<DaemonReachability>(() => {})), status: hung, probeTimeoutMs: 10 }), 'errored');
  assert.equal(hung.current().state, 'errored');
});

test('activation settles once after reachable, stopped, rejected and timed out probes', async () => {
 for (const answer of ['running','stopped','errored'] as const) {
  let calls=0;const status=new FakeStatus();activateExtension({client:clientReturning(answer),status,onSettled:()=>{calls++;}});
  await settle();assert.equal(calls,1);assert.equal(status.current().state,answer);
 }
 let calls=0;activateExtension({client:clientReturning(async()=>{throw new Error('probe');}),status:new FakeStatus(),onSettled:()=>{calls++;}});await settle();assert.equal(calls,1);
 let timedOut=0;activateExtension({client:clientReturning(()=>new Promise(()=>{})),status:new FakeStatus(),probeTimeoutMs:10,onSettled:()=>{timedOut++;}});await new Promise(r=>setTimeout(r,40));assert.equal(timedOut,1);
 const status=new FakeStatus();activateExtension({client:clientReturning('running'),status,onSettled:()=>{throw new Error('callback');}});await settle();assert.equal(status.current().state,'running');
});
test('settings pull and onboarding are driven by the selected daemon readiness binding', () => {
 const src=readFileSync(join(PKG,'extension.ts'),'utf8');
 assert.match(src,/createInstallerActivation\(\{[^}]+onReady: onDaemonReady/);
 assert.match(src,/async function onDaemonReady[\s\S]*await configSync\.pullFromDaemon\(signal\)[\s\S]*await runOnboarding/);
 assert.match(src,/installerActivation\.start\(\)/);
});

function selectedHome(home = '/tmp/insrc-activation') {
  const location = resolveInstallationLocation('active', { os: 'linux', home });
  const selection = (releaseId: string) => ({
    mode: 'bundle' as const, releaseId, endpoint: location.daemonEndpoint, node: join(home, 'runtimes', 'node'),
    managerEntry: join(home, 'releases', releaseId, 'manager.mjs'), mcpEntry: join(home, 'releases', releaseId, 'out/bin/insrc-mcp.js'),
  });
  const observation = (status: InstallationInspection['status']): InstallationInspection => ({
    schemaVersion: 1, installationId: location.installationId, target: { os: 'linux', arch: 'x64', baseline: 'test' }, status,
    ...(status === 'stopped' ? { selected: selection('release-1') } : {}),
  });
  const ready = (releaseId: string, instanceId: string): InstallationInspection => ({
    ...observation('ready'), selected: selection(releaseId), daemon: { releaseId, instanceId, endpoint: location.daemonEndpoint },
  });
  return { location, selection, observation, ready };
}

test('startup-classifies-managed-legacy-missing-busy-and-corrupt', async () => {
  const f = selectedHome();
  const cases = [
    [f.ready('release-1', 'instance-1'), 'running', 0, true],
    [f.observation('unmanaged'), 'running', 1, false],
    [f.observation('missing'), 'stopped', 0, undefined],
    [f.observation('busy'), 'unknown', 0, undefined],
    [f.observation('blocked'), 'errored', 0, undefined],
    [{ ...f.observation('uncertain'), code: 'controller-corrupt' }, 'errored', 0, undefined],
  ] as const;
  for (const [view, state, legacyProbes, reconnect] of cases) {
    const status = new FakeStatus();
    let probes = 0;
    const ready: boolean[] = [];
    const settled = Promise.withResolvers<void>();
    const activation = createInstallerActivation({ status,
      client: clientReturning(async () => { probes++; return 'running'; }),
      control: { location: f.location, inspect: async () => view, execute: async () => assert.fail('unexpected managed mutation') },
      onSettled: settled.resolve, onReady: (_signal, managed) => { ready.push(managed); },
    });
    try {
      activation.start();
      assert.equal(status.current().state, 'unknown');
      await settled.promise;
      assert.equal(status.current().state, state);
      assert.equal(probes, legacyProbes);
      assert.deepEqual(ready, reconnect === undefined ? [] : [reconnect]);
    } finally { activation.dispose(); }
  }
});

test('startup timeout aborts the owner probe without admitting an autostart', async () => {
  const f = selectedHome();
  const settled = Promise.withResolvers<void>();
  const status = new FakeStatus();
  let signal: AbortSignal | undefined;
  const activation = createInstallerActivation({ status, client: clientReturning('running'), onReady: () => assert.fail('unverified ready'),
    probeTimeoutMs: 20, onSettled: settled.resolve, control: { location: f.location, inspect: async options => {
      signal = options?.signal;
      return new Promise(() => {});
    }, execute: async () => assert.fail('unverified start') },
  });
  try {
    activation.start();
    assert.equal(signal, undefined, 'no discovery work on the activation call stack');
    await settled.promise;
    assert.equal(signal?.aborted, true);
    assert.equal(status.current().state, 'errored');
  } finally { activation.dispose(); }
});

test('autostart-uses-verified-control-on-selected-endpoint', async () => {
  const path = await mkdtemp(join(await realpath('/tmp'), 'insrc-vsc-'));
  const f = selectedHome(path);
  const requests: string[] = [];
  const server = createServer(socket => socket.once('data', raw => {
    const request = JSON.parse(raw.toString());
    requests.push(request.method);
    socket.end(JSON.stringify(request.stream
      ? { id: request.id, stream: 'progress', data: 'selected' }
      : { id: request.id, result: 'selected' }) + '\n');
  }));
  server.listen(f.location.daemonEndpoint.address);
  await once(server, 'listening');
  const connection = createDaemonConnection(f.location.daemonEndpoint.address);
  const status = new FakeStatus();
  const finished = Promise.withResolvers<void>();
  const settled = Promise.withResolvers<void>();
  const ready = Promise.withResolvers<void>();
  let view = f.observation('stopped');
  let starts = 0;
  const activation = createInstallerActivation({ client: connection.client, status,
    control: { location: f.location, inspect: async () => view,
      execute: async (request, options) => {
        starts++;
        assert.equal(request.action, 'start');
        assert.deepEqual(options.selected, f.selection('release-1'));
        await finished.promise;
        view = f.ready('release-1', 'instance-1');
        return { protocolVersion: 1, kind: 'result', operationId: request.operationId, retryable: false,
          state: { operationId: request.operationId, phase: 'ready' } };
      },
    },
    onSettled: settled.resolve, onReady: ready.resolve,
  });
  try {
    activation.start();
    await settled.promise;
    assert.equal(starts, 1);
    assert.equal(status.current().state, 'unknown', 'settlement does not wait for the manager');
    await activation.refresh();
    assert.equal(starts, 1);
    finished.resolve();
    await ready.promise;
    assert.equal(status.current().state, 'running');
    assert.equal(await connection.client.status(), 'selected');
    assert.equal(await connection.client.rpc('repo.list'), 'selected');
    assert.equal(await connection.read('config.show', {}, 1000), 'selected');
    const frame = await new Promise<unknown>((resolve, reject) => {
      connection.client.stream!('workflow.subscribe', {}, resolve, reject);
    });
    assert.equal((frame as { data: unknown }).data, 'selected');
    assert.deepEqual(requests, ['daemon.status', 'repo.list', 'config.show', 'workflow.subscribe']);
  } finally {
    finished.resolve();
    activation.dispose();
    server.close();
    await once(server, 'close');
    await rm(path, { recursive: true, force: true });
  }
});

test('initial-settlement-and-one-reconnect-per-verified-ready-identity', async () => {
  const f = selectedHome();
  const status = new FakeStatus();
  const reconnects: AbortSignal[] = [];
  let settlements = 0;
  let view = f.ready('release-1', 'instance-1');
  const delayed = Promise.withResolvers<InstallationInspection>();
  let blockNext = false;
  const activation = createInstallerActivation({
    client: clientReturning('stopped'), status, onSettled: () => { settlements++; },
    control: { location: f.location, inspect: async () => {
      if (blockNext) { blockNext = false; return delayed.promise; }
      return view;
    }, execute: async () => assert.fail('unexpected managed mutation') },
    onReady: signal => { reconnects.push(signal); },
  });
  try {
    activation.start();
    await settle();
    await activation.refresh();
    assert.equal(settlements, 1);
    assert.equal(reconnects.length, 1);
    assert.deepEqual(activation.mcpTarget()?.args.slice(-2), [f.selection('release-1').node, f.selection('release-1').mcpEntry]);
    blockNext = true;
    const stale = activation.refresh();
    view = f.ready('release-2', 'instance-2');
    await activation.refresh();
    delayed.resolve(f.ready('release-3', 'late'));
    await stale;
    assert.equal(reconnects.length, 2);
    assert.equal(reconnects[0]!.aborted, true);
    assert.deepEqual(activation.mcpTarget()?.args.slice(-2), [f.selection('release-2').node, f.selection('release-2').mcpEntry]);
    view = f.ready('release-2', 'instance-3');
    await activation.refresh();
    await activation.refresh();
    assert.equal(reconnects.length, 3);
    activation.dispose();
    assert.equal(reconnects[2]!.aborted, true);
    assert.equal(activation.mcpTarget(), undefined);
    assert.equal(settlements, 1);
  } finally { activation.dispose(); }
});

test('activation observes a busy installation becoming ready and later instance changes', async () => {
  const f = selectedHome();
  const status = new FakeStatus();
  let view = f.observation('busy');
  let reads = 0;
  let settlements = 0;
  const signals: AbortSignal[] = [];
  const ready = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const activation = createInstallerActivation({ status, client: clientReturning('stopped'),
    control: { location: f.location, inspect: async () => { reads++; return view; },
      execute: async () => assert.fail('the observer admits no mutation') },
    pollMs: 10, onSettled: () => { settlements++; },
    onReady: signal => { signals.push(signal); ready[signals.length - 1]?.resolve(); },
  });
  try {
    activation.start();
    await settle();
    assert.equal(settlements, 1);
    assert.equal(status.current().state, 'unknown');
    view = f.ready('release-1', 'instance-1');
    await ready[0]!.promise;
    await settle();
    assert.equal(signals.length, 1);
    view = f.ready('release-1', 'instance-2');
    await ready[1]!.promise;
    assert.equal(signals[0]!.aborted, true);
    assert.equal(status.current().state, 'running');
    const beforeDispose = reads;
    activation.dispose();
    await settle();
    assert.equal(reads, beforeDispose);
    assert.equal(signals[1]!.aborted, true);
    assert.equal(settlements, 1);
  } finally { activation.dispose(); }
});

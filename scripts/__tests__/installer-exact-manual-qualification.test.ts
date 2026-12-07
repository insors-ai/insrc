import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { canonicalJson, digest } from '../../src/installer/release-descriptor.js';
import { privateRuntimeIdentity, runtimePolicy, runtimeProfile } from '../../src/installer/runtime-policy.js';
import { qualificationDeliveryFor, qualificationDeliveryHint, qualificationDeliverySocket } from '../../src/installer/qualification-delivery.js';
import type { QualificationDeliveryScope } from '../../src/installer/qualification-delivery.js';
import { openInstallerPrivateDelivery, qualificationDeliveryLifetime } from '../installer-private-delivery.mjs';
import { assessExactManualObservation, finalizeExactQualificationPhase } from '../run-exact-installer-qualification.mjs';
import { createCandidateInventory, verifyExactCandidatePhase } from '../installer-qualification-candidate.mjs';
import { snapshotQualificationHost } from '../installer-qualification-preflight.mjs';
import { executeQualificationTerminal } from '../installer-qualification-terminal.mjs';
import { createRun, recoverRun } from '../test-harness/context.mjs';
import { actorsClosed, processScope, registerChild, withRun } from '../test-harness/process.mjs';

// macOS needs a short Unix socket path. Linux needs its configured local
// test directory when /tmp is tmpfs and cannot host installer control files.
const brokerScratch = process.platform === 'linux' ? tmpdir() : '/tmp';

test('manual qualification carries coordinator input into a native terminal and closes its owned group', {
  skip: !['darwin', 'linux'].includes(process.platform),
}, async t => {
  const root = await mkdtemp(join(await realpath('/tmp'), 'iq-terminal-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const launcher = join(root, 'launcher with spaces.sh');
  await writeFile(launcher, `#!/bin/sh
set -e
test -t 0 && test -t 1 && test -t 2 || exit 10
test "$1" = --home && test "$2" = 'home with spaces' || exit 11
printf 'Delivery mode: bundle or dev\n'
IFS= read -r mode
test "$mode" = bundle
printf 'Install this installation at home? [y/N]\n'
IFS= read -r consent
test "$consent" = y
stty -icanon min 1
printf 'activating\n'
printf ' 1:Daemon  2:Repos  3:Workflows  4:Setup            checking…\n'
printf ' : command   1-6/Tab switch   r refresh   C clear messages   q quit\n'
test "$(dd bs=1 count=1 2>/dev/null)" = q
printf 'TUI exited\n'
`);
  const owner = createRun(root, { budgets: { fileMs: 8_000, cleanupMs: 3_000 } });
  const run = { ...owner, get record() { return owner.record; },
    environment: () => ({ ...owner.environment(), INSRC_BUILD_CONFIRM_CLOSURE: '1' }) };
  const interactiveBudgetMs = 12_000;
  const report = await withRun(run, commands => {
    const scope = { start(...args: Parameters<typeof commands.start>) {
      assert.equal(args[2]?.budgetMs, interactiveBudgetMs);
      return commands.start(...args);
    } };
    return executeQualificationTerminal({ run, scope, launcher,
      location: { home: 'home with spaces', installationId: 'terminal-fixture' }, mode: 'bundle',
      source: { repository: 'https://example.invalid/source', branch: 'installer' }, operationId: 'terminal-fixture',
      env: { ...run.environment(), TERM: 'xterm-256color' }, evidenceRoot: root, signal: AbortSignal.timeout(interactiveBudgetMs),
      upgrade: false, installOllama: false, interactiveBudgetMs });
  });
  assert.match(await readFile(join(root, report.path), 'utf8'), /TUI exited/);
  const cleanup = JSON.parse(await readFile(join(run.workspace, 'cleanup.json'), 'utf8'));
  assert.equal(cleanup.closureMode, 'owned-groups');
  assert.equal(cleanup.confirmedClosed, true);
});

test('evidence assessment requires actual transitions and positive actor closure', () => {
  const scenario = { id: 'install-upgrade', surface: 'manual', mode: 'bundle' };
  const predecessor = { releaseId: 'before', sourceCommit: '1'.repeat(40) };
  const successor = { releaseId: 'after', sourceCommit: '2'.repeat(40) };
  const artifact = { bytes: 3, sha256: 'a'.repeat(64) };
  const roles = ['launcher', 'bootstrap', 'nativeBinding', 'runtimeArchive', 'runtimeExecutable',
    'predecessorBundle', 'predecessorManifest', 'successorBundle', 'successorManifest'];
  const artifacts = Object.fromEntries(roles.map(role => [role, artifact]));
  const inventory = { predecessor, successor, artifacts };
  const cleanup = { confirmedClosed: true, closureMode: 'owned-groups', transportClosed: true };
  const observed = {
    terminals: { predecessor: 'first terminal capture', successor: 'second terminal capture' },
    exits: { predecessor: 'first daemon exit evidence', successor: 'second daemon exit evidence' },
    predecessor: { ...predecessor, runtime: artifact, instanceId: 'first' },
    successor: { ...successor, runtime: artifact, instanceId: 'second' }, consumed: artifacts,
  };
  assert.throws(() => assessExactManualObservation({ inventory, scenario, observed: { consumed: artifacts }, cleanup }), /no live install/);
  assert.throws(() => assessExactManualObservation({ inventory, scenario, observed,
    cleanup: { ...cleanup, confirmedClosed: false } }), /closed actor evidence/);
  assert.throws(() => assessExactManualObservation({ inventory, scenario, observed,
    cleanup: { ...cleanup, transportClosed: false } }), /closed actor evidence/);
  assert.throws(() => assessExactManualObservation({ inventory, scenario, observed: { ...observed, consumed: {} }, cleanup }), /consume/);
  assert.throws(() => assessExactManualObservation({ inventory, scenario, observed: { ...observed, successor: observed.predecessor }, cleanup }), /outside the candidate/);
  assert.deepEqual(assessExactManualObservation({ inventory, scenario, observed, cleanup }), {
    transition: { predecessor, successor }, consumed: artifacts,
  });
});

test('native-receipt-rejects-preflight-only-execution-and-unclosed-actor', async t => {
  const root = await mkdtemp(join(await realpath('/tmp'), 'iq-proof-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const target = { os: 'linux', arch: 'arm64', baseline: 'test-native' } as const;
  const runtime = { nodeVersion: runtimePolicy.nodeVersion, npmVersion: runtimePolicy.npmVersion, abi: '127' };
  const profile = runtimeProfile(target), identity = privateRuntimeIdentity(target);
  const reference = (path: string) => ({ path, sha256: digest(path), bytes: path.length });
  const inventory = createCandidateInventory({ schemaVersion: 1, kind: 'installer-qualification-candidate', target, runtime,
    source: { repository: 'https://example.invalid/qualification.git', branch: 'installer' },
    predecessor: { releaseId: 'before', sourceCommit: '1'.repeat(40) }, successor: { releaseId: 'after', sourceCommit: '2'.repeat(40) },
    ide: { vscode: { successor: '2.0' }, jetbrains: { successor: '2.0' } },
    artifacts: { ...Object.fromEntries(['predecessorBundle', 'predecessorManifest', 'successorBundle', 'successorManifest',
      'launcher', 'bootstrap', 'nativeBinding', 'vscode', 'jetbrains'].map(role => [role, reference(role)])),
    runtimeArchive: { path: 'node.tar.gz', bytes: profile.archiveBytes, sha256: identity.sha256 },
    runtimeExecutable: { path: 'node', bytes: 1, sha256: profile.nodeSha256 } } });
  const protectedInstallation = { home: join(root, 'protected'), endpoint: join(root, 'protected/daemon.sock') };
  await mkdir(protectedInstallation.home);
  const scenario = { id: 'install-upgrade', surface: 'manual', mode: 'bundle' };
  for (const stall of [false, true]) {
    const checkout = join(root, stall ? 'stalled' : 'preflight-only');
    const evidenceRoot = join(checkout, 'evidence');
    await mkdir(evidenceRoot, { recursive: true });
    const run = createRun(checkout, { budgets: { cleanupMs: 250 } });
    const commands = processScope({ ...run, environment: () => ({ ...run.environment(), INSRC_BUILD_CONFIRM_CLOSURE: '1' }) });
    const admission = { target, scenario, candidateSha256: inventory.candidateSha256, runId: stall ? 'stalled-run' : 'preflight-run',
      owner: { coordinatorRunId: run.runId, actorNonce: '5'.repeat(64) }, environment: { platform: 'linux', osVersion: '22.04', kernelVersion: '6.12',
        baseline: target.baseline, processArchitecture: 'arm64', kernelArchitecture: 'arm64', virtualization: 'orbstack', translation: 'native', filesystem: 'ext4', profile: 'normal' },
      protectedHostSha256: await snapshotQualificationHost(protectedInstallation), startedAt: new Date().toISOString(),
      deadlineAt: new Date(Date.now() + 60_000).toISOString() };
    const preflight = await commands.start(run.runtime.executable, ['-e', 'process.stdout.write("preflight only\\n")'], {
      logPath: join(evidenceRoot, 'preflight.inspect.log'),
    });
    assert.equal(preflight.code, 0);
    await writeFile(join(evidenceRoot, 'jetbrains-install.desktop.json'), JSON.stringify({ ok: false, terminal: 'Delivery mode: bundle or dev' }));
    await writeFile(join(evidenceRoot, 'jetbrains-install-progress.terminal.log'), 'Started native installer action\n');
    const held = stall ? registerChild(spawn(run.runtime.executable,
      ['-e', 'require("node:fs").writeFileSync(process.argv[1], "actor still owns the terminal\\n");process.stdin.resume();process.stdout.write("ready")',
        join(evidenceRoot, 'running.terminal.log')], { stdio: ['pipe', 'pipe', 'ignore'] }), run) : undefined;
    const closed = held && once(held, 'close');
    try {
      if (held) await once(held.stdout!, 'data');
      run.transition('draining');
      const actorClosed = await commands.drain();
      assert.equal(actorClosed, !stall);
      await assert.rejects(finalizeExactQualificationPhase({ run, evidenceRoot, protectedInstallation, admission, inventory,
        observed: {}, actorClosed, daemonClosed: true, transportClosed: true, cancellationErrors: commands.cancellationErrors,
        evidenceErrors: commands.evidenceErrors }), stall ? /closure|closed/i : /no live install/);
      const receipt = JSON.parse(await readFile(join(evidenceRoot, 'exact-receipt.json'), 'utf8'));
      assert.equal(receipt.outcome, 'failed');
      assert.equal(receipt.cleanup, stall ? 'uncertain' : 'confirmed');
      await assert.rejects(verifyExactCandidatePhase(evidenceRoot, receipt, admission, inventory), /successful closed result/);
      const owner = JSON.parse(await readFile(join(evidenceRoot, 'exact-owner-evidence.json'), 'utf8'));
      assert.equal(owner.owner.coordinatorRunId, run.runId);
      assert.ok(owner.snapshots.some((row: { name: string }) => row.name === 'child-admissions.jsonl'));
      for (const name of ['jetbrains-install.desktop.json', 'jetbrains-install-progress.terminal.log']) {
        const retained = owner.snapshots.find((row: { name: string }) => row.name === name).reference;
        assert.deepEqual(await readFile(join(evidenceRoot, retained.path)), await readFile(join(evidenceRoot, name)));
        assert.ok(receipt.evidence.some((row: { path: string }) => row.path === retained.path));
      }
      if (stall) {
        assert.ok(owner.snapshots.some((row: { name: string }) => row.name.startsWith('actor-')));
        const live = owner.snapshots.find((row: { name: string }) => row.name === 'running.terminal.log').reference;
        assert.equal(digest(await readFile(join(evidenceRoot, live.path))), live.sha256);
        assert.ok(receipt.evidence.some((row: { path: string }) => row.path === live.path));
        assert.equal(JSON.parse(await readFile(join(run.active, 'run.json'), 'utf8')).phase, 'blocked');
      }
    } finally {
      if (held) {
        held.stdin!.end();
        await closed;
        assert.ok(actorsClosed(run));
        recoverRun(checkout, { runId: run.runId, confirmedActorsEnded: true });
      }
    }
  }
});

test('private-delivery-capability-rejects-other-owner-and-candidate-roles', async t => {
  const root = await mkdtemp(join(await realpath(brokerScratch), 'iq-'));
  const home = join(root, 'home'), scratch = join(root, 'scratch');
  await mkdir(home, { mode: 0o700 });
  await mkdir(scratch, { mode: 0o700 });
  const target = { os: process.platform === 'linux' ? 'linux' : 'darwin', arch: process.arch === 'x64' ? 'x64' : 'arm64',
    baseline: 'native-test' } as const;
  const scope: QualificationDeliveryScope = { target, home, scratch, installationId: 'iid-a', runId: 'phase-a',
    coordinatorRunId: 'coordinator-a', actorNonce: '1'.repeat(64), candidateSha256: '2'.repeat(64),
    scenarioId: 'install-upgrade', mode: 'bundle', surface: 'manual' };
  const archive = Buffer.from('sealed payload');
  await writeFile(join(root, 'payload.zip'), archive);
  const reference = { path: 'payload.zip', bytes: archive.length, sha256: digest(archive) };
  const url = new URL('https://example.invalid/after.zip');
  const before = new URL('https://example.invalid/before.zip');
  const manifest = { schemaVersion: 1, releaseId: 'before', sourceCommit: 'a'.repeat(40), target,
    runtime: privateRuntimeIdentity(target), payloadSha256: reference.sha256, daemonEntry: 'out/daemon/index.js',
    managerEntry: 'manager.mjs', tuiEntry: 'out/cli/index.js', protocolVersion: 1, compatiblePredecessors: [], migrations: [] };
  const manifestBytes = JSON.stringify(manifest);
  await writeFile(join(root, 'before.json'), manifestBytes);
  const asset = { url: before.href, bytes: reference.bytes, sha256: reference.sha256 };
  const descriptor = { schemaVersion: 3 as const, kind: 'installer-release-content' as const, manifest,
    inventorySha256: '3'.repeat(64), payload: asset, bootstrap: asset, native: asset };
  let ownerPresent = true;
  const broker = await openInstallerPrivateDelivery({ root, scope,
    assertOwner() { if (!ownerPresent) throw new Error('Owner lease disappeared'); },
    assets: new Map([[url.href, { role: 'successorBundle', reference, endpoint: 'successor' }],
      [before.href, { role: 'predecessorBundle', reference, endpoint: 'predecessor' }]]),
    descriptors: { predecessor: { content: descriptor, manifest: { path: 'before.json', bytes: Buffer.byteLength(manifestBytes), sha256: digest(manifestBytes) } } },
  });
  const oldHint = process.env[qualificationDeliveryHint];
  t.after(async () => {
    await broker.close();
    if (oldHint === undefined) delete process.env[qualificationDeliveryHint];
    else process.env[qualificationDeliveryHint] = oldHint;
    await rm(root, { recursive: true, force: true });
  });
  process.env[qualificationDeliveryHint] = broker.hint;
  const client = qualificationDeliveryFor(home, target, scope.installationId);
  assert.ok(client);
  const direct = async (scopeHeader: QualificationDeliveryScope, secret: string) => new Promise<number | undefined>((resolve, reject) => {
    const req = get({ socketPath: join(root, qualificationDeliverySocket), path: '/asset/' + Buffer.from(before.href).toString('base64url'),
      headers: { 'x-insrc-qualification-secret': secret, 'x-insrc-qualification-scope': Buffer.from(canonicalJson(scopeHeader)).toString('base64url') },
    }, result => { result.resume(); result.once('end', () => resolve(result.statusCode)); });
    req.once('error', reject);
  });
  const auth = JSON.parse(broker.hint) as { secret: string };
  assert.equal(await direct({ ...scope, coordinatorRunId: 'other-coordinator' }, auth.secret), 403);
  assert.equal(await direct({ ...scope, candidateSha256: 'e'.repeat(64) }, auth.secret), 403);
  assert.equal(await direct({ ...scope, home: join(root, 'another') }, auth.secret), 403);
  assert.equal(await direct(scope, '0'.repeat(64)), 403);
  assert.throws(() => qualificationDeliveryFor(join(root, 'another'), target), /no matching live owner/);

  const signal = AbortSignal.timeout(3000);
  assert.deepEqual(await client.resolve(undefined, signal), descriptor);
  await assert.rejects(client.assertContent({ ...descriptor, inventorySha256: '4'.repeat(64) }, signal), /no matching live owner/);
  const denied = await client.transport(url, signal);
  assert.equal(denied.status, 404);
  denied.body.resume();
  await denied.closed;
  const allowed = await client.transport(before, signal);
  assert.equal(allowed.status, 200);
  const chunks: Buffer[] = [];
  for await (const chunk of allowed.body) chunks.push(Buffer.from(chunk as Uint8Array));
  await allowed.closed;
  assert.deepEqual(Buffer.concat(chunks), archive);
  assert.deepEqual(await broker.observe(), { timing: [], consumed: {
    predecessorManifest: { bytes: Buffer.byteLength(manifestBytes), sha256: digest(manifestBytes) },
    predecessorBundle: { bytes: archive.length, sha256: digest(archive) },
  }, errors: [] });
  broker.advance();
  const deniedOldRole = await client.transport(before, signal);
  assert.equal(deniedOldRole.status, 404);
  deniedOldRole.body.resume();
  await deniedOldRole.closed;
  ownerPresent = false;
  const missing = await client.transport(url, signal);
  assert.equal(missing.status, 500);
  missing.body.resume();
  await missing.closed;
  await broker.close();
  await assert.rejects(client.transport(url, signal), /no matching live owner/);
});

test('uncertain private transport startup survives cleanup without a broker handle', async () => {
  const uncertainty = Object.assign(new Error('Start failed after accepting a socket'), { code: 'resource-close-uncertain' });
  const uncertain = qualificationDeliveryLifetime(async () => { throw uncertainty; });
  await assert.rejects(uncertain.open({}), { code: 'resource-close-uncertain' });
  await uncertain.close();
  assert.equal(uncertain.confirmedClosed, false);

  const rejected = qualificationDeliveryLifetime(async () => { throw new Error('Bind failed with no retained socket'); });
  await assert.rejects(rejected.open({}), /Bind failed/);
  await rejected.close();
  assert.equal(rejected.confirmedClosed, true);
});

test('private control timing requires a live broker and survives a fresh Node process', async t => {
  const root = await mkdtemp(join(await realpath(brokerScratch), 'iq-timing-'));
  const home = join(root, 'home'), scratch = join(root, 'scratch');
  await mkdir(home, { mode: 0o700 });
  await mkdir(scratch, { mode: 0o700 });
  const target = { os: process.platform, arch: process.arch, baseline: 'private-timing-test' };
  const scope = { target, home, scratch, installationId: 'proof', scenarioId: 'install-upgrade', mode: 'bundle', surface: 'manual',
    runId: 'phase', coordinatorRunId: 'coordinator', actorNonce: 'a'.repeat(64), candidateSha256: 'b'.repeat(64) };
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = new URL('../../out/installer/qualification-delivery.js', import.meta.url).href;
  const policy = new URL('../../out/installer/operation-time-budgets.mjs', import.meta.url).href;
  const child = `const { admitOwnedQualificationTiming } = await import(${JSON.stringify(source)});
    const { operationTimeBudgets } = await import(${JSON.stringify(policy)});
    await admitOwnedQualificationTiming(${JSON.stringify(home)}, ${JSON.stringify(target)}, 'proof', 'dev-preparation');
    process.stdout.write(JSON.stringify(operationTimeBudgets()));`;
  const managerInspections = (count: number) => `
    const { admitOwnedQualificationTiming } = await import(${JSON.stringify(source)});
    for (let index = 0; index < ${count}; index++) {
      await admitOwnedQualificationTiming(${JSON.stringify(home)}, ${JSON.stringify(target)}, 'proof', 'manager');
    }`;
  const installedEntry = new URL('../../out/installer/lifetime-entry.js', import.meta.url);
  const launchModule = new URL('managed-launch.js', installedEntry).href;
  const wrapperModule = new URL('lifetime-wrapper.js', installedEntry).href;
  const testLaunch = { location: { home, installationId: scope.installationId }, target };
  // Keep the real installed entry point and timing client. Isolate startup and
  // report the policy at the point where the wrapper would wait for its child.
  const wrapperChild = `
    import { registerHooks } from 'node:module';
    registerHooks({ load(url, context, next) {
      if (url === ${JSON.stringify(launchModule)}) return {
        format: 'module', shortCircuit: true,
        source: ${JSON.stringify(`export async function readInstalledLaunch() { return ${JSON.stringify(testLaunch)}; }`)},
      };
      if (url === ${JSON.stringify(wrapperModule)}) return {
        format: 'module', shortCircuit: true,
        source: ${JSON.stringify(`import { operationTimeBudgets } from ${JSON.stringify(policy)};
          export async function runLifetime() { process.stdout.write(JSON.stringify(operationTimeBudgets())); }`)},
      };
      return next(url, context);
    } });
    await import(${JSON.stringify(installedEntry.href)});`;
  function invoke(hint?: string, code = child) {
    const env: NodeJS.ProcessEnv = { ...process.env, INSRC_QUALIFICATION_PROFILE: 'slow-vm' };
    if (hint) env[qualificationDeliveryHint] = hint;
    else delete env[qualificationDeliveryHint];
    return promisify(execFile)(process.execPath, ['--input-type=module', '-e', code], { env, timeout: 15_000 });
  }
  assert.equal(JSON.parse((await invoke()).stdout).profile, 'normal');
  assert.equal(JSON.parse((await invoke(undefined, wrapperChild)).stdout).runtime.verificationMs, 120_000);
  const profiles = ['darwin', 'linux'].includes(process.platform) ? ['slow-vm', 'normal'] : ['normal'];
  for (const timingProfile of profiles) {
    const broker = await openInstallerPrivateDelivery({ root, scope, assertOwner() {}, assets: new Map(), descriptors: {}, timingProfile });
    try {
      const granted = JSON.parse((await invoke(broker.hint)).stdout);
      assert.equal(granted.profile, timingProfile);
      assert.equal(granted.manager.buildMs, (timingProfile === 'slow-vm' ? 40 : 10) * 60_000);
      const installed = JSON.parse((await invoke(broker.hint, wrapperChild)).stdout);
      assert.equal(installed.profile, timingProfile);
      assert.equal(installed.runtime.verificationMs, (timingProfile === 'slow-vm' ? 8 : 2) * 60_000);
      assert.deepEqual((await broker.observe()).timing, [
        { endpoint: 'predecessor', role: 'dev-preparation', profile: timingProfile },
        { endpoint: 'predecessor', role: 'lifetime-wrapper', profile: timingProfile },
      ]);
      await invoke(broker.hint, managerInspections(1));
      broker.advance();
      // The next wrapper is the 129th authenticated timing request.
      await invoke(broker.hint, managerInspections(125));
      const successor = JSON.parse((await invoke(broker.hint, wrapperChild)).stdout);
      assert.equal(successor.profile, timingProfile);
      assert.equal(successor.runtime.verificationMs, (timingProfile === 'slow-vm' ? 8 : 2) * 60_000);
      assert.deepEqual((await broker.observe()).timing, [
        { endpoint: 'predecessor', role: 'dev-preparation', profile: timingProfile },
        { endpoint: 'predecessor', role: 'lifetime-wrapper', profile: timingProfile },
        { endpoint: 'predecessor', role: 'manager', profile: timingProfile },
        { endpoint: 'successor', role: 'manager', profile: timingProfile },
        { endpoint: 'successor', role: 'lifetime-wrapper', profile: timingProfile },
      ]);
    } finally { await broker.close(); }
    await assert.rejects(invoke(broker.hint), /no matching live owner/);
    await assert.rejects(invoke(broker.hint, wrapperChild), /admission-unavailable/);
  }
});

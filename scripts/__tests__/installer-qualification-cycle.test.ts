import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { constants } from 'node:fs';
import { chmod, link, mkdtemp, mkdir, open, readFile, readdir, realpath, rename, rm, rmdir, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { privateRuntimeIdentity, runtimePolicy, runtimeProfile } from '../../out/installer/runtime-policy.js';
import { serviceAdmission, serviceFact, serviceLogIdentity, serviceLogPaths, serviceLogReceipt } from '../../out/installer/ollama-service-records.js';
import { canonicalJson, digest } from '../../out/installer/release-descriptor.js';
import { createOllamaOffer, dependencyAttemptPaths, ollamaPolicySha256, ollamaPayloadRelativePath } from '../../out/installer/ollama-policy.js';
import type { OllamaPolicy } from '../../out/installer/ollama-policy.js';
import { resolveInstallationLocation } from '../../out/installer/location.js';
import { buildJetBrainsQualificationDriver } from '../installer-exact-desktop.mjs';
import { verifyFailedScenarioShutdown, verifyRawNativeEvidence } from '../installer-promotion-evidence.mjs';
import { unavailableExactIdeMedia } from '../run-exact-installer-qualification.mjs';
import { runInstallerQualificationPhase } from '../run-installer-qualification.mjs';
import { createCandidateInventory } from '../installer-qualification-candidate.mjs';
import { describeQualificationEvidence } from '../installer-qualification-evidence.mjs';
import { captureQualificationWorkspace, qualificationOllamaFileIdentity, retireQualificationWorkspace, snapshotQualificationOllama,
  snapshotQualificationWorkspace } from '../installer-qualification-workspace.mjs';
import { runRetainedQualificationPhase, verifyPhaseClosure, verifyQualificationOllamaFacts } from '../run-installer-qualification-cycle.mjs';

async function fixture(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'insrc-cycle-')));
  t.after(async () => {
    for (const path of ['workspace/runtime', 'nested/workspace/runtime', 'original/runtime']) {
      await chmod(join(root, path), 0o700).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }
    await rm(root, { recursive: true, force: true });
  });
  return { root, cycle: 's8', target: 'darwin-arm64', phases: [
    { id: 'no-bundle', mode: 'bundle', surface: 'manual', kind: 'unavailable', reason: 'Exact predecessor ZIP absent' },
    { id: 'windows', mode: 'shared', surface: 'suite', kind: 'deferred', reason: 'Windows deferred' },
  ] };
}

test('retained cycle preserves unavailable and deferred rows and refuses changed or out-of-order admission', async t => {
  const input = await fixture(t);
  await assert.rejects(runRetainedQualificationPhase(input, 'windows'), /Previous qualification phase/);
  const first = await runRetainedQualificationPhase(input, 'no-bundle');
  assert.equal(first.status, 'unavailable');
  assert.equal(first.closure, 'not-run');
  assert.deepEqual(await runRetainedQualificationPhase(input, 'no-bundle'), first);
  const deferred = await runRetainedQualificationPhase(input, 'windows');
  assert.equal(deferred.status, 'deferred');
  await assert.rejects(runRetainedQualificationPhase({ ...input, phases: input.phases.toReversed() }, 'no-bundle'), /Previous qualification phase/);
  await assert.rejects(runRetainedQualificationPhase({ ...input, cycle: undefined }, 'no-bundle'), /Invalid qualification cycle identity/);
});

test('retained cycle never reopens an interrupted phase without positive closure', async t => {
  const input = await fixture(t);
  const journal = join(input.root, input.cycle, input.target);
  await mkdir(journal, { recursive: true });
  const previous = join(journal, 'no-bundle.start.json');
  await writeFile(previous, '{"unresolved":true}\n');
  await assert.rejects(runRetainedQualificationPhase(input, 'no-bundle'), { code: 'EEXIST' });
  await assert.rejects(runRetainedQualificationPhase(input, 'windows'), /Previous qualification phase/);
  assert.equal(await readFile(previous, 'utf8'), '{"unresolved":true}\n');
});

test('phase closure requires exact sentinels, owned disposal and intact evidence', async t => {
  const { root } = await fixture(t);
  const file = join(root, 'phase.json');
  const record = join(root, 'results.json');
  await writeFile(record, '{"test":"passed"}\n');
  const evidence = [await describeQualificationEvidence(root, 'results.json')];
  const cleanup = { confirmedClosed: true, closureMode: 'owned-groups', cancellationErrors: [], evidenceErrors: [] };
  const hostSentinel = { before: 'a'.repeat(64), after: 'a'.repeat(64) };
  await writeFile(file, JSON.stringify({ resultCode: 0, evidence, cleanup }));
  await assert.rejects(verifyPhaseClosure(root), /positive owned closure/);
  await writeFile(file, JSON.stringify({ resultCode: 0, evidence, cleanup, hostSentinel, scope: 'guest-fixture' }));
  assert.equal((await verifyPhaseClosure(root)).report.scope, 'guest-fixture');
  await writeFile(record, '{"test":"failed"}\n');
  await assert.rejects(verifyPhaseClosure(root), /evidence changed/);
});

async function completedWorkspace(t: TestContext, { kind = 'candidate', captureErrors = [], candidateAlias = false,
  sharedScratch = false, nested = false, mismatchedEnvironment = false, nextCandidate = false, nativeEvidence = true,
  incompleteConsumption = false, incompleteProbe = false, unboundLog = false, unclosedTransport = false, legacy = false,
  laterCandidateArtifact = '', launchFailure, uncertainOllama = false, reportScope, ollamaDirectory = false,
  closedPreparation = false, installUpgrade = false, direct = false, ollamaService }:
  { kind?: 'candidate' | 'fixture'; captureErrors?: string[]; candidateAlias?: boolean; sharedScratch?: boolean | 'symlink' | 'chained';
    nested?: boolean; mismatchedEnvironment?: boolean; nextCandidate?: boolean; nativeEvidence?: boolean;
    incompleteConsumption?: boolean; incompleteProbe?: boolean; unboundLog?: boolean; unclosedTransport?: boolean; legacy?: boolean;
    laterCandidateArtifact?: 'artifact' | 'metadata'; launchFailure?: 'failed' | 'unavailable' | 'inconsistent';
    uncertainOllama?: boolean | 'orphan-lock'; reportScope?: string; ollamaDirectory?: boolean; closedPreparation?: boolean;
    installUpgrade?: boolean; direct?: boolean;
    ollamaService?: 'worker-closed' | 'worker-lock-missing' | 'manager-not-started' | 'worker-logged' } = {}) {
  const { root, cycle: defaultCycle, target, phases } = await fixture(t);
  const status = launchFailure === 'inconsistent' ? 'failed' : launchFailure ?? 'passed';
  const evidenceRoot = join(root, 'evidence'), checkout = join(root, 'checkout');
  const phaseRoot = nested ? join(root, 'nested') : root;
  const workspace = join(phaseRoot, 'workspace'), candidateRoot = join(root, 'sealed');
  const scratchRoot = join(root, 'scratch'), scratch = join(scratchRoot, 'q-Ab12xy');
  const home = kind === 'candidate' ? join(workspace, 'home') : workspace;
  const protectedHome = join(root, 'protected');
  const protectedInstallation = { home: protectedHome, endpoint: join(protectedHome, 'daemon.sock') };
  const cycle = direct ? 'direct-' + digest(evidenceRoot) : defaultCycle;
  const journal = join(root, cycle, target);
  for (const path of [evidenceRoot, checkout, workspace, scratch, protectedHome, journal]) {
    await mkdir(path, { recursive: true });
  }
  if (candidateAlias) {
    const inside = join(workspace, 'retained-candidate');
    await mkdir(inside);
    await symlink(inside, candidateRoot);
  } else await mkdir(candidateRoot);
  const platform = { os: 'darwin', arch: 'arm64', baseline: 'macos' };
  const runtime = { nodeVersion: runtimePolicy.nodeVersion, npmVersion: runtimePolicy.npmVersion, abi: '127' };
  const profile = runtimeProfile(platform);
  const artifact = (path: string) => ({ path, bytes: 1, sha256: createHash('sha256').update(path).digest('hex') });
  const artifacts = {
    predecessorBundle: artifact('before.zip'), successorBundle: artifact('after.zip'),
    predecessorManifest: artifact('before.json'), successorManifest: artifact('after.json'),
    launcher: artifact('install.sh'), bootstrap: artifact('bootstrap.mjs'), nativeBinding: artifact('control.node'),
    runtimeArchive: { path: 'runtime.tar.gz', bytes: profile.archiveBytes, sha256: privateRuntimeIdentity(platform).sha256 },
    runtimeExecutable: { path: 'node', bytes: 1, sha256: profile.nodeSha256 },
    vscode: artifact('extension.vsix'), jetbrains: artifact('idea.zip'),
  };
  const inventory = createCandidateInventory({
    schemaVersion: 1, kind: 'installer-qualification-candidate', target: platform, runtime, artifacts,
    source: { repository: 'https://example.invalid/qualification.git', branch: 'installer' },
    predecessor: { releaseId: 'before', sourceCommit: 'a'.repeat(40) },
    successor: { releaseId: 'after', sourceCommit: 'b'.repeat(40) },
    ide: { vscode: { successor: '2.0' }, jetbrains: { successor: '2.0' } },
  });
  const { candidateSha256 } = inventory;
  const scenario = launchFailure || installUpgrade
    ? { id: 'install-upgrade', mode: 'bundle', surface: 'jetbrains' }
    : { id: 'native-control', mode: 'bundle', surface: 'manual' };
  const environment = { platform: 'darwin', osVersion: '27', kernelVersion: '27', baseline: 'macos',
    processArchitecture: 'arm64', kernelArchitecture: 'arm64', virtualization: 'utm', translation: 'native', filesystem: 'APFS', profile: 'slow-vm' };
  const spec = { root: phaseRoot, checkout, evidenceRoot, candidateRoot, scratchRoot, protectedInstallation, scenario,
    expectedEnvironment: mismatchedEnvironment ? { ...environment, virtualization: 'orbstack' } : environment,
    installation: { home, endpoint: join(home, 'daemon.sock') }, ...(kind === 'candidate' && { inventory }) };
  const phase = { id: 'native', kind, mode: scenario.mode, surface: scenario.surface, spec };
  const config = { root, cycle, target, phases: direct ? [phase] : [phase, phases[1]!] };
  const nextEvidence = join(root, 'next-evidence');
  if (nextCandidate) {
    await mkdir(nextEvidence);
    const nextHome = join(root, 'next-workspace', 'home');
    const laterArtifacts = laterCandidateArtifact === 'artifact'
      ? { ...artifacts, launcher: { ...artifacts.launcher, path: 'workspace/generated' } } : artifacts;
    if (laterCandidateArtifact === 'metadata') await symlink(join(workspace, 'generated'), join(root, 'candidate-stage.json'));
    config.phases[1] = { ...phase, id: 'next-native', spec: { ...spec, evidenceRoot: nextEvidence,
      ...(laterCandidateArtifact && { candidateRoot: root, inventory: { ...inventory, artifacts: laterArtifacts } }),
      installation: { home: nextHome, endpoint: join(nextHome, 'daemon.sock') } } };
  }
  const runId = randomUUID();
  const coordinator = join(checkout, '.insrc/tmp/test-harness/runs', runId);
  const laterScratch = join(workspace, 'later-scratch');
  if (sharedScratch) {
    if (sharedScratch === 'symlink' || sharedScratch === 'chained') await symlink(scratchRoot, laterScratch);
    else await mkdir(laterScratch);
    const selectedScratch = sharedScratch === 'chained' ? join(root, 'scratch-link') : laterScratch;
    if (sharedScratch === 'chained') await symlink(laterScratch, selectedScratch);
    config.phases.push({ id: 'later', mode: 'bundle', surface: 'manual', kind: 'fixture',
      spec: { ...spec, scratchRoot: selectedScratch, installation: { home: join(root, 'later-home'), endpoint: join(root, 'later-home/daemon.sock') } } });
  }
  const cycleStart = { schemaVersion: 1, target, mode: phase.mode, surface: phase.surface, kind, id: phase.id,
    configSha256: createHash('sha256').update(JSON.stringify(config)).digest('hex'), startedAt: '2026-12-22T04:59:59.000Z' };
  await writeFile(join(journal, 'native.start.json'), JSON.stringify(cycleStart));
  const result = join(evidenceRoot, 'terminal.log');
  await writeFile(result, 'retained result');
  const sentinel = 'a'.repeat(64);
  const hostSentinel = { before: sentinel, after: sentinel };
  const cleanup = { confirmedClosed: true, closureMode: 'owned-groups', cancellationErrors: [], evidenceErrors: [],
    actorClosed: true, daemonClosed: true, transportClosed: true };
  const evidence = [await describeQualificationEvidence(evidenceRoot, 'terminal.log')];
  const owner = { coordinatorRunId: runId, actorNonce: 'c'.repeat(64) };
  const admission = {
    target: platform, candidateSha256, runId: randomUUID(), owner, scenario, environment,
    startedAt: '2026-12-22T05:00:00.000Z', deadlineAt: '2026-12-22T06:00:00.000Z', protectedHostSha256: sentinel,
  };
  let receipt;
  const closes = join(evidenceRoot, 'exact-child-results.jsonl');
  const rawDisposals = join(coordinator, 'child-disposals.jsonl');
  let disposableWorkspace, ownerEvidence: Awaited<ReturnType<typeof describeQualificationEvidence>>[] = [];
  if (kind === 'candidate') {
    if (!legacy) {
      const transport = 'exact-transport-closure.json';
      await writeFile(join(evidenceRoot, transport), JSON.stringify({ schemaVersion: 1, owner,
        state: unclosedTransport ? 'unknown' : 'not-opened' }));
      evidence.push(await describeQualificationEvidence(evidenceRoot, transport));
    }
    disposableWorkspace = await captureQualificationWorkspace(workspace);
    const generatedRuntime = join(workspace, 'runtime');
    await mkdir(generatedRuntime);
    await writeFile(join(generatedRuntime, 'generated'), 'private copy', { mode: 0o400 });
    await chmod(generatedRuntime, 0o500);
    await writeFile(join(workspace, 'generated'), 'disposable');
    await link(join(workspace, 'generated'), join(workspace, 'generated-link'));
    await writeFile(join(workspace, 'already-deleted'), 'disposable');
    await symlink(candidateRoot, join(workspace, 'candidate-link'));
    if (ollamaDirectory) await mkdir(join(home, 'deps', 'ollama'), { recursive: true, mode: 0o700 });
    if (uncertainOllama || closedPreparation || ollamaService) {
      const directories = [home, join(home, 'deps'), join(home, 'deps/ollama'), join(home, 'deps/ollama/.attempts'),
        join(home, 'deps/ollama/.attempts/install')];
      for (const directory of directories) await mkdir(directory, { mode: 0o700 });
      const nonce = 'a'.repeat(32);
      if (closedPreparation || ollamaService) {
        const absence = { binary: 'missing', endpoint: 'refused', destination: 'absent', searchSha256: sentinel } as const;
        const identity = { schemaVersion: 1, installationId: 'qualification-' + admission.runId.slice(0, 8),
          operationId: 'install', attemptNonce: nonce, offerId: sentinel, policySha256: sentinel,
          payloadRelativePath: 'deps/ollama/1.0.0/' + platform.os + '-' + platform.arch + '/' + sentinel,
          ...dependencyAttemptPaths('install', nonce) };
        const attempt = { schemaVersion: 1, identity, actor: 'in-process-preparation', externalActors: 0, absence } as const;
        const journals: Record<string, unknown> = { '.json': attempt };
        if (ollamaService) {
          const policy: OllamaPolicy = {
            schemaVersion: 1, target: platform, version: '1.0.0',
            asset: { url: 'https://github.com/ollama/ollama/releases/download/v1.0.0/ollama.zip',
              sha256: sentinel, bytes: 100, format: 'zip' },
            limits: { expandedBytes: 1000, fileBytes: 500, files: 8, windowBytes: 1024 },
            layout: { executable: 'bin/ollama', requiredFiles: ['bin/ollama'], aliases: [] },
            endpoint: 'http://127.0.0.1:11434', modelsRelativePath: 'deps/ollama/data/models',
            logsRelativePath: 'deps/ollama/logs/server', start: true,
          };
          policy.qualification = { policySha256: ollamaPolicySha256(policy), native: true, evidence: 'fixture.json',
            checks: { version: true, readiness: true, reuse: true, decline: true, userOnly: true } };
          const location = resolveInstallationLocation(identity.installationId, { home });
          const offer = createOllamaOffer(location, policy, absence)!;
          Object.assign(identity, { offerId: offer.id, policySha256: offer.policySha256, payloadRelativePath: ollamaPayloadRelativePath(policy) });
          const service = serviceAdmission(attempt, sentinel, 'b'.repeat(64));
          journals['.service.json'] = service;
          journals['.service-input.json'] = { schemaVersion: 1, location, policy, attempt, admission: service };
          await mkdir(join(home, 'deps/ollama/logs'), { mode: 0o700 });
          await mkdir(join(home, policy.logsRelativePath), { mode: 0o700 });
          const suffix = ollamaService === 'manager-not-started' ? '.service-result.json' : '.service-exit.json';
          journals[suffix] = serviceFact(service, 'not-started');
          if (ollamaService === 'worker-closed' || ollamaService === 'worker-logged') {
            await writeFile(join(directories.at(-1)!, nonce + '.service.lock'), '', { mode: 0o600 });
          }
          if (ollamaService === 'worker-logged') {
            journals['.service-launch.json'] = serviceFact(service, 'launch-admitted');
            journals['.service-running.json'] = serviceFact(service, 'spawned');
            journals['.service-exit.json'] = serviceFact(service, 'closed', { code: 0, signal: null });
            await writeFile(join(home, policy.logsRelativePath, 'ollama-' + service.nonce + '.log'), 'phase log', { mode: 0o600 });
          }
        }
        const binding = { schemaVersion: 1, identitySha256: digest(canonicalJson(identity)) };
        journals['.closed.json'] = { ...binding, closed: true,
          ...(ollamaService ? { outcome: 'prepared', inventorySha256: sentinel } : { outcome: 'cancelled' }) };
        journals['.cleanup.json'] = { ...binding, purpose: 'private-stage-disposal' };
        journals['.disposed.json'] = { ...binding, closed: true, stageRemoved: true };
        for (const [suffix, value] of Object.entries(journals)) {
          await writeFile(join(directories.at(-1)!, nonce + suffix), canonicalJson(value), { mode: 0o600 });
        }
      } else {
        const suffix = uncertainOllama === 'orphan-lock' ? '.service.lock' : '.service.json';
        await writeFile(join(directories.at(-1)!, nonce + suffix), '{}', { mode: 0o600 });
      }
    }
    if (sharedScratch === true) await writeFile(join(laterScratch, 'shared-test-input'), 'used by a later phase');
    evidence.push(await snapshotQualificationWorkspace(disposableWorkspace, evidenceRoot));
    if (nativeEvidence && !launchFailure) {
      const nativeOutput = 'native-control.inspect.log';
      await writeFile(join(evidenceRoot, nativeOutput), [
        'TAP version 13',
        'ok 1 - OS lock excludes another writer and releases on owned fixture self exit',
        'ok 2 - atomic replacement crash points preserve one valid snapshot',
        '1..2',
        '',
      ].join('\n'));
      evidence.push(await describeQualificationEvidence(evidenceRoot, nativeOutput));
    }
    await mkdir(join(coordinator, 'actors'), { recursive: true });
    await mkdir(join(evidenceRoot, 'diagnostics'));
    const child = { runId, childId: randomUUID() };
    const identity = { phaseRunId: admission.runId, candidateSha256, actorNonce: owner.actorNonce, scenario: admission.scenario };
    const journalEntries = [
      ['admissions', 'child-admissions.jsonl', child],
      ['closes', 'child-results.jsonl', { ...child, closedAt: '2026-12-22T05:01:00.000Z', timedOut: false, launchError: null,
        ...(!incompleteProbe && { log: join(evidenceRoot, 'native-control.inspect.log'), code: 0, signal: null }),
        ...(launchFailure && launchFailure !== 'inconsistent' && { launchError: 'spawn graphics probe ENOENT', code: -2, signal: null }) }],
      ['disposals', 'child-disposals.jsonl', { ...child, state: launchFailure ? 'not-started' : 'closed' }],
    ] as const;
    const journals: Record<string, Awaited<ReturnType<typeof describeQualificationEvidence>>> = {}, snapshots = [];
    for (const [role, name, entry] of journalEntries) {
      const raw = JSON.stringify(entry) + '\n';
      await writeFile(join(coordinator, name), raw);
      await writeFile(join(evidenceRoot, 'diagnostics', name), raw);
      const reference = await describeQualificationEvidence(evidenceRoot, 'diagnostics/' + name);
      evidence.push(reference);
      snapshots.push({ name, state: 'snapshot', changedWhileReading: false, truncated: false, reference });
      await writeFile(join(evidenceRoot, 'exact-' + name), JSON.stringify({ ...entry, ...identity }) + '\n');
      Object.assign(journals, { [role]: await describeQualificationEvidence(evidenceRoot, 'exact-' + name) });
    }
    await writeFile(join(evidenceRoot, 'exact-owner-evidence.json'), JSON.stringify({
      kind: 'installer-exact-candidate-owner-evidence', owner, cleanup, captureErrors, snapshots,
    }));
    evidence.push(await describeQualificationEvidence(evidenceRoot, 'exact-owner-evidence.json'));
    const closureName = 'exact-owner-closure.json';
    await writeFile(join(evidenceRoot, closureName), JSON.stringify({
      schemaVersion: 1, kind: 'installer-exact-candidate-closure', runId: admission.runId, candidateSha256,
      scenario: admission.scenario, owner, confirmedClosed: true, closureMode: 'owned-groups',
      cancellationErrors: [], evidenceErrors: [], journals,
    }));
    const ownerClosure = await describeQualificationEvidence(evidenceRoot, closureName);
    ownerEvidence = [ownerClosure, ...Object.values(journals)];
    const consumed = incompleteConsumption ? {} : Object.fromEntries(
      (['runtimeArchive', 'runtimeExecutable', 'nativeBinding'] as const).map(role => {
        const { bytes, sha256 } = artifacts[role];
        return [role, { bytes, sha256 }];
      }));
    await writeFile(join(evidenceRoot, 'exact-receipt.json'), JSON.stringify({
      ...admission, schemaVersion: 1, kind: 'installer-exact-candidate-phase',
      runtime, finishedAt: '2026-12-22T05:02:00.000Z',
      outcome: status, cleanup: 'confirmed', hostSentinel, consumed, transition: null, evidence,
      ownerClosure,
    }));
    receipt = await describeQualificationEvidence(evidenceRoot, 'exact-receipt.json');
    evidence.push(receipt);
  }
  const report = { scope: reportScope ?? (kind === 'candidate' ? 'guest-exact-candidate' : 'guest-fixture'), runId,
    resultCode: status === 'passed' ? 0 : 1, cleanup, daemonLaunchAttempted: false,
    ...(kind === 'candidate' && !legacy && { disposableWorkspace, retainedCycle: cycleStart }),
    hostSentinel, evidence: [...(unboundLog ? evidence.filter(item => item.path !== 'native-control.inspect.log') : evidence),
      ...(legacy ? [] : ownerEvidence)] };
  await writeFile(join(evidenceRoot, 'phase.json'), JSON.stringify(report));
  const outcomePath = join(journal, 'native.outcome.json');
  const outcome = { ...cycleStart, status, closure: 'confirmed', reportScope: report.scope,
    phaseEvidence: await describeQualificationEvidence(evidenceRoot, 'phase.json'), finishedAt: '2026-12-22T05:02:00.000Z' };
  await writeFile(outcomePath, JSON.stringify(outcome));
  const released = join(coordinator, 'exact-phase-released.json');
  const prepared = { version: 1, phase: 'preparing', runId, canonicalRoot: checkout, workspace: coordinator,
    mode: 'test', runtimeVersion: 'v22.22.1' };
  if (kind === 'candidate') {
    await writeFile(join(coordinator, 'exact-phase-coordinator.json'), JSON.stringify(prepared));
    await writeFile(join(coordinator, 'exact-phase-start.json'), JSON.stringify(admission));
    await writeFile(join(evidenceRoot, 'exact-phase-start.json'), JSON.stringify(admission));
    await writeFile(join(coordinator, 'exact-phase-bound.json'), JSON.stringify({
      schemaVersion: 1, kind: 'installer-exact-owned-phase', evidenceRoot, report: outcome.phaseEvidence, receipt, admission,
      coordinator: { ...prepared, phase: 'draining' },
    }));
    await writeFile(released, JSON.stringify({ schemaVersion: 1, kind: 'installer-exact-released-coordinator', runId, actorsRemaining: 0,
      releasedAt: '2026-12-22T05:03:00.000Z',
      bound: await describeQualificationEvidence(coordinator, 'exact-phase-bound.json', { singleLink: true }) }));
  }
  return { config, root, workspace, candidateRoot, result, outcome, outcomePath, runId, scratch, checkout,
    released, closes, rawDisposals, laterScratch, coordinator, evidenceRoot, nextEvidence };
}

const native = { skip: process.platform === 'win32' };
const retirementStaging = '.insrc-retirement';

async function assertWorkspaceRetired(path: string) {
  assert.deepEqual(await readdir(path), []);
}

async function legacyStagingInventory(workspace: string, evidenceRoot: string, file: string) {
  const stage = join(workspace, retirementStaging);
  await mkdir(stage, { mode: 0o700 });
  const info = await stat(stage, { bigint: true });
  const path = join(evidenceRoot, file);
  const inventory = await readFile(path, 'utf8');
  const identity = [info.dev, info.ino, info.uid, info.mode & 0o170000n].join(',');
  await writeFile(path, inventory.replace(/^\{/, `{"staging":[${identity}],`));
  return describeQualificationEvidence(evidenceRoot, file, { singleLink: true });
}

test('completed native phases retire read-only generated files before the next phase and preserve evidence', native, async t => {
  const fx = await completedWorkspace(t);
  const sealed = join(fx.candidateRoot, 'payload.zip');
  await writeFile(sealed, 'sealed payload');

  const replays = await Promise.all([runRetainedQualificationPhase(fx.config, 'native'),
    runRetainedQualificationPhase(fx.config, 'native')]);
  assert.deepEqual(replays, [fx.outcome, fx.outcome]);
  assert.equal((await runRetainedQualificationPhase(fx.config, 'windows')).status, 'deferred');
  await assertWorkspaceRetired(fx.workspace);
  assert.equal(await readFile(sealed, 'utf8'), 'sealed payload');
  assert.equal(await readFile(fx.result, 'utf8'), 'retained result');
  assert.deepEqual(await runRetainedQualificationPhase(fx.config, 'native'), fx.outcome);
});

test('retained native outcomes resume interrupted retirement without running the phase again', native, async t => {
  const fx = await completedWorkspace(t);
  await rm(join(fx.workspace, 'already-deleted'));
  const remaining = join(fx.workspace, 'generated');
  const unexpected = join(fx.workspace, 'unrelated');
  await writeFile(unexpected, 'keep');
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /Unrecorded or changed entry/);
  assert.equal(await readFile(remaining, 'utf8'), 'disposable');
  assert.equal(await readFile(unexpected, 'utf8'), 'keep');
  await rm(unexpected);
  assert.deepEqual(await runRetainedQualificationPhase(fx.config, 'native'), fx.outcome);
  await assertWorkspaceRetired(fx.workspace);
  const marker = join(fx.root, fx.config.cycle, fx.config.target, 'native.retired-' + fx.outcome.phaseEvidence.sha256);
  await rmdir(marker);
  assert.deepEqual(await runRetainedQualificationPhase(fx.config, 'native'), fx.outcome);
  await rename(fx.workspace, join(fx.root, 'retired-anchor'));
  await mkdir(fx.workspace);
  await writeFile(join(fx.workspace, 'replacement'), 'new owner');
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /workspace changed/);
  assert.equal(await readFile(join(fx.workspace, 'replacement'), 'utf8'), 'new owner');
});

test('interrupted retirement preserves a modified single-link file with its original size and mtime', native, async t => {
  const { root } = await fixture(t);
  const directory = join(root, 'workspace');
  await mkdir(directory, { mode: 0o700 });
  const path = join(directory, 'generated');
  const removed = join(directory, 'already-deleted');
  const timestamp = 1766381000;
  await writeFile(path, 'original');
  await writeFile(removed, 'disposable');
  await utimes(path, timestamp, timestamp);
  const workspace = await captureQualificationWorkspace(directory);
  const inventory = await snapshotQualificationWorkspace(workspace, root);
  await rm(removed);
  await new Promise(resolve => setTimeout(resolve, 25));
  await writeFile(path, 'modified');
  await utimes(path, timestamp, timestamp);
  await assert.rejects(retireQualificationWorkspace(workspace, { evidenceRoot: root, inventory }), /Unrecorded or changed entry/);
  assert.equal(await readFile(path, 'utf8'), 'modified');
});

test('retirement preserves unresolved legacy staging when its directory timestamp advances', native, async t => {
  const { root } = await fixture(t);
  const directory = join(root, 'workspace');
  await mkdir(directory, { mode: 0o700 });
  const path = join(directory, 'generated');
  const other = join(directory, 'untouched');
  const timestamp = 1766381000;
  await writeFile(path, 'original');
  await writeFile(other, 'disposable');
  await utimes(path, timestamp, timestamp);
  const workspace = await captureQualificationWorkspace(directory);
  const initial = await snapshotQualificationWorkspace(workspace, root);
  const inventory = await legacyStagingInventory(directory, root, initial.path);
  const stage = join(directory, retirementStaging);
  const staged = join(stage, digest('generated'));
  await rename(path, staged);
  await writeFile(staged, 'modified');
  await utimes(staged, timestamp, timestamp);
  const advanced = Date.now() / 1000 + 60;
  await utimes(stage, advanced, advanced);
  await assert.rejects(retireQualificationWorkspace(workspace, { evidenceRoot: root, inventory }), /Unresolved legacy qualification staging/);
  assert.equal(await readFile(staged, 'utf8'), 'modified');
  assert.equal(await readFile(other, 'utf8'), 'disposable');

  await rm(staged);
  await retireQualificationWorkspace(workspace, { evidenceRoot: root, inventory });
  assert.deepEqual(await readdir(directory), [retirementStaging]);
  assert.deepEqual(await readdir(stage), []);
});

test('interrupted retirement preserves a changed hard link after its sibling was removed', native, async t => {
  const { root } = await fixture(t);
  const directory = join(root, 'workspace');
  await mkdir(directory, { mode: 0o700 });
  const path = join(directory, 'generated');
  const sibling = join(directory, 'hard-link');
  const timestamp = 1766381000;
  await writeFile(path, 'original');
  await utimes(path, timestamp, timestamp);
  await link(path, sibling);
  const workspace = await captureQualificationWorkspace(directory);
  const inventory = await snapshotQualificationWorkspace(workspace, root);
  await rm(sibling);
  await writeFile(path, 'modified');
  await utimes(path, timestamp, timestamp);
  await assert.rejects(retireQualificationWorkspace(workspace, { evidenceRoot: root, inventory }), /hard link contents changed/);
  assert.equal(await readFile(path, 'utf8'), 'modified');
});

test('retirement refuses same-user files added or replaced after the recorded phase closure', native, async t => {
  const fx = await completedWorkspace(t);
  const added = join(fx.workspace, 'unrelated-later-file');
  const generated = join(fx.workspace, 'generated');
  await writeFile(added, 'preserved');
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /Unrecorded or changed entry/);
  assert.equal(await readFile(added, 'utf8'), 'preserved');
  assert.equal(await readFile(generated, 'utf8'), 'disposable');
  await rm(added);
  await rename(generated, join(fx.root, 'original-generated'));
  await writeFile(generated, 'replacement');
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /Unrecorded or changed entry/);
  assert.equal(await readFile(generated, 'utf8'), 'replacement');
});

test('native supervisor replays a completed phase without reopening its original supervisor records', native, async t => {
  const fx = await completedWorkspace(t);
  const plan = join(fx.root, 'plan.json');
  const start = join(fx.root, 'evidence', 'supervisor-start.json');
  await writeFile(plan, JSON.stringify(fx.config));
  await writeFile(start, 'original supervisor admission');
  await rm(fx.outcomePath);
  const supervisor = fileURLToPath(new URL('../supervise-exact-installer-qualification.mjs', import.meta.url));
  const { stdout } = await promisify(execFile)(process.execPath, [supervisor, plan, 'native'], { timeout: 25_000 });
  assert.deepEqual(JSON.parse(stdout), {
    kind: 'installer-exact-guest-supervisor', phaseId: 'native', status: 'passed', closure: 'confirmed', replayed: true,
  });
  await assertWorkspaceRetired(fx.workspace);
  assert.equal(await readFile(start, 'utf8'), 'original supervisor admission');
  assert.deepEqual(JSON.parse(await readFile(fx.outcomePath, 'utf8')), fx.outcome);
});

test('later phases recover an interrupted outcome only with matching admission and positive native release', native, async t => {
  const fx = await completedWorkspace(t);
  await rm(fx.outcomePath);
  const startPath = join(fx.root, fx.config.cycle, fx.config.target, 'native.start.json');
  const start = JSON.parse(await readFile(startPath, 'utf8'));
  const report = join(fx.evidenceRoot, 'phase.json');
  await rename(report, report + '.saved');
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /no matching sentinel/);
  await assert.rejects(stat(fx.outcomePath), { code: 'ENOENT' });
  await rename(report + '.saved', report);
  await writeFile(startPath, JSON.stringify({ ...start, startedAt: '2026-12-22T04:59:00.000Z' }));
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /matching retained admission/);
  await writeFile(startPath, JSON.stringify(start));
  const release = await readFile(fx.released);
  await rm(fx.released);
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /exact-phase-released.json/);
  await assert.rejects(stat(fx.outcomePath), { code: 'ENOENT' });
  assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
  await writeFile(fx.released, release);
  assert.equal((await runRetainedQualificationPhase(fx.config, 'windows')).status, 'deferred');
  assert.deepEqual(JSON.parse(await readFile(fx.outcomePath, 'utf8')), fx.outcome);
  await assertWorkspaceRetired(fx.workspace);
});

test('after blocked retirement the next phase supervisor can start and record its fresh child exit', native, async t => {
  const fx = await completedWorkspace(t, { nextCandidate: true });
  const plan = join(fx.root, 'plan.json');
  await writeFile(plan, JSON.stringify(fx.config));
  const generated = join(fx.workspace, 'generated');
  const actors = join(fx.coordinator, 'actors');
  await rmdir(actors);
  const supervisor = fileURLToPath(new URL('../supervise-exact-installer-qualification.mjs', import.meta.url));
  await assert.rejects(promisify(execFile)(process.execPath, [supervisor, plan, 'next-native'], { timeout: 10_000 }),
    /actor journal is missing/);
  assert.deepEqual(await readdir(fx.nextEvidence), []);
  assert.equal(await readFile(generated, 'utf8'), 'disposable');
  await mkdir(actors);
  // The fresh child refuses the deliberately unfrozen fixture checkout before any real installer work.
  await assert.rejects(promisify(execFile)(process.execPath, [supervisor, plan, 'next-native'], { timeout: 25_000 }), { code: 1 });
  await assertWorkspaceRetired(fx.workspace);
  const outcome = JSON.parse(await readFile(join(fx.nextEvidence, 'supervisor-outcome.json'), 'utf8'));
  assert.equal(outcome.phaseId, 'next-native');
  assert.equal(outcome.code, 1);
  assert.equal(outcome.closure, 'uncertain');
  assert.equal(outcome.status, 'missing');
  const childOutcome = join(fx.root, fx.config.cycle, fx.config.target, 'next-native.outcome.json');
  await assert.rejects(stat(childOutcome), { code: 'ENOENT' });
  assert.match(await readFile(join(fx.nextEvidence, 'supervisor.log'), 'utf8'), /frozen candidate checkout/);
  assert.equal(outcome.retryablePreflight, true);
  await assert.rejects(promisify(execFile)(process.execPath, [supervisor, plan, 'next-native'], { timeout: 25_000 }), { code: 1 });
  const attempts = (await readdir(fx.nextEvidence)).filter(name => name.startsWith('supervisor-retry-'));
  assert.equal(attempts.length, 1);
  const retry = JSON.parse(await readFile(join(fx.nextEvidence, attempts[0]!, 'supervisor-outcome.json'), 'utf8'));
  assert.equal(retry.retryablePreflight, true);
  assert.match(await readFile(join(fx.nextEvidence, attempts[0]!, 'supervisor.log'), 'utf8'), /frozen candidate checkout/);
});

test('the direct native CLI remains eligible for retry after a preflight rejection', native, async t => {
  const fx = await completedWorkspace(t, { nextCandidate: true });
  const spec = fx.config.phases.at(-1)!.spec;
  const plan = join(fx.root, 'direct.json');
  await writeFile(plan, JSON.stringify(spec));
  const cli = fileURLToPath(new URL('../run-installer-qualification.mjs', import.meta.url));
  for (let attempt = 0; attempt < 2; attempt++) {
    await assert.rejects(promisify(execFile)(process.execPath, [cli, plan], { timeout: 25_000 }), /frozen candidate checkout/);
  }
  const key = createHash('sha256').update(fx.nextEvidence).digest('hex');
  const outcome = join(fx.root, 'direct-' + key, fx.config.target, 'native.outcome.json');
  await assert.rejects(stat(outcome), { code: 'ENOENT' });
});

test('the standalone native API retires and replays a completed phase through the retained cycle', native, async t => {
  const fx = await completedWorkspace(t, { direct: true });
  const { spec } = fx.config.phases[0]!;
  assert.deepEqual(await runInstallerQualificationPhase(spec), { code: 0 });
  await assertWorkspaceRetired(fx.workspace);
  assert.deepEqual(await runInstallerQualificationPhase(spec), { code: 0 });
});

test('replay and later phase admission reject outcome status that conflicts with the exact receipt', native, async t => {
  const fx = await completedWorkspace(t);
  for (const forged of [{ status: 'failed' }, { closure: 'not-run', status: 'unavailable', phaseEvidence: undefined }]) {
    await writeFile(fx.outcomePath, JSON.stringify({ ...fx.outcome, ...forged }));
    await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /conflicts with verified phase evidence|no verified not-run disposition/);
    await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /conflicts with verified phase evidence|no verified not-run disposition/);
    assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
  }
});

test('an exact unavailable outcome needs independent proof that the phase never started', native, async t => {
  const fx = await completedWorkspace(t);
  const { spec } = fx.config.phases[0]!;
  const missingMedia = unavailableExactIdeMedia(spec.inventory, { surface: 'jetbrains' });
  assert.deepEqual(missingMedia, {
    code: 1, status: 'unavailable', reason: 'Missing exact predecessor and successor IDE archives', retained: false,
  });
  assert.equal(unavailableExactIdeMedia(spec.inventory, { surface: 'manual' }), undefined);
  assert.equal(unavailableExactIdeMedia({ artifacts: { vscode: {}, predecessorVscode: {} } }, { surface: 'vscode' }), undefined);
  await rm(join(fx.evidenceRoot, 'phase.json'));
  await chmod(join(fx.workspace, 'runtime'), 0o700);
  await rm(fx.workspace, { recursive: true });
  const cycle = join(fx.root, fx.config.cycle, fx.config.target);
  const unavailable = { ...fx.outcome, status: 'unavailable', closure: 'not-run', phaseEvidence: undefined, reason: missingMedia!.reason };
  await writeFile(fx.outcomePath, JSON.stringify(unavailable));
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /no verified not-run disposition/);
  const admission = JSON.parse(await readFile(join(cycle, 'native.start.json'), 'utf8'));
  await writeFile(join(cycle, 'native.not-run.json'), JSON.stringify({
    schemaVersion: 1, kind: 'exact-native-not-run', admission, reason: unavailable.reason, finishedAt: unavailable.finishedAt,
  }));
  assert.equal((await runRetainedQualificationPhase(fx.config, 'windows')).status, 'deferred');
});

test('retirement preserves phase files when detached Ollama closure cannot be proved', native, async t => {
  const fx = await completedWorkspace(t, { uncertainOllama: true });
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /no verified Ollama closure/);
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /no verified Ollama closure/);
  await rm(join(fx.workspace, 'home', 'deps', 'ollama'), { recursive: true });
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), error =>
    error instanceof Error && error.cause instanceof Error
      && /^Recorded qualification Ollama evidence is missing or aliased: home\/deps\/ollama(?:\/|$)/.test(error.cause.message));
  assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
});

test('retirement refuses an Ollama lock that has no matching attempt record', native, async t => {
  const fx = await completedWorkspace(t, { uncertainOllama: 'orphan-lock' });
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), error =>
    error instanceof Error && error.cause instanceof Error && /lock has no matching attempt/.test(error.cause.message));
  assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
});

test('replay retains finite Ollama preparation and disposal proof without a service launch', native, async t => {
  const fx = await completedWorkspace(t, { closedPreparation: true });
  const directory = join(fx.root, fx.config.cycle, fx.config.target);
  const proofPath = join(directory, 'native.ollama-closed-' + fx.outcome.phaseEvidence.sha256 + '.json');
  await runRetainedQualificationPhase(fx.config, 'native');
  await assertWorkspaceRetired(fx.workspace);
  const stored = JSON.parse(await readFile(proofPath, 'utf8'));
  assert.equal(stored.attempts.length, 1);
  assert.equal(stored.attempts[0].service, undefined);
  assert.equal(stored.attempts[0].preparation.closure.outcome, 'cancelled');
  assert.equal(stored.attempts[0].preparation.disposed.stageRemoved, true);
  assert.deepEqual(await runRetainedQualificationPhase(fx.config, 'native'), fx.outcome);
});

test('Ollama worker exit needs a released worker lock even when the binary never started', native, async t => {
  const unsafe = await completedWorkspace(t, { ollamaService: 'worker-lock-missing' });
  await assert.rejects(runRetainedQualificationPhase(unsafe.config, 'native'), error =>
    error instanceof Error && error.cause instanceof Error && /no closed worker lock evidence/.test(error.cause.message));
  assert.equal(await readFile(join(unsafe.workspace, 'generated'), 'utf8'), 'disposable');

  for (const ollamaService of ['worker-closed', 'manager-not-started'] as const) {
    const fx = await completedWorkspace(t, { ollamaService });
    assert.deepEqual(await runRetainedQualificationPhase(fx.config, 'native'), fx.outcome);
    await assertWorkspaceRetired(fx.workspace);
    assert.deepEqual(await runRetainedQualificationPhase(fx.config, 'native'), fx.outcome);
  }
});

test('retirement preserves a late service log when the Ollama supervisor never started', native, async t => {
  const fx = await completedWorkspace(t, { ollamaService: 'manager-not-started' });
  const path = join(fx.workspace, 'home/deps/ollama/logs/server', 'ollama-' + 'b'.repeat(64) + '.log');
  await writeFile(path, 'unbound log', { mode: 0o600 });
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /Unrecorded or changed entry/);
  assert.equal(await readFile(path, 'utf8'), 'unbound log');
  assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
});

test('retirement refreshes only the original Ollama log after a worker launch', native, async t => {
  const log = join('home/deps/ollama/logs/server', 'ollama-' + 'b'.repeat(64) + '.log');
  const modified = await completedWorkspace(t, { ollamaService: 'worker-logged' });
  await writeFile(join(modified.workspace, log), 'phase log with final output');
  await runRetainedQualificationPhase(modified.config, 'native');
  await assertWorkspaceRetired(modified.workspace);

  const replaced = await completedWorkspace(t, { ollamaService: 'worker-logged' });
  const path = join(replaced.workspace, log);
  await rename(path, join(replaced.root, 'archived-log'));
  await writeFile(path, 'different file', { mode: 0o600 });
  await assert.rejects(runRetainedQualificationPhase(replaced.config, 'native'), /Unrecorded or changed entry/);
  assert.equal(await readFile(path, 'utf8'), 'different file');
});

test('retirement refuses a byte-identical replacement for an inventoried Ollama exit record', native, async t => {
  const fx = await completedWorkspace(t, { ollamaService: 'worker-closed' });
  const record = join(fx.workspace, 'home/deps/ollama/.attempts/install', 'a'.repeat(32) + '.service-exit.json');
  const original = await readFile(record);
  await rename(record, join(fx.root, 'original-exit'));
  await writeFile(record, original, { mode: 0o600 });
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), error =>
    error instanceof Error && error.cause instanceof Error && /service fact was replaced/.test(error.cause.message));
  assert.deepEqual(await readFile(record), original);
  assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
});

test('retirement preserves a new Ollama log whose identity is not bound to the worker after rotation', native, async t => {
  const fx = await completedWorkspace(t, { ollamaService: 'worker-logged' });
  const path = join(fx.workspace, 'home/deps/ollama/logs/server', 'ollama-' + 'b'.repeat(64) + '.log');
  await writeFile(path, Buffer.alloc(1024 * 1024, 32));
  await rename(path, path + '.1');
  await writeFile(path, 'worker continuation', { mode: 0o600 });
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /Unrecorded or changed entry/);
  assert.equal(await readFile(path, 'utf8'), 'worker continuation');
  assert.equal((await stat(path + '.1')).size, 1024 * 1024);
  assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
});

test('retirement reclaims rotated Ollama logs only when they match the closed worker receipt', native, async t => {
  for (const replace of [false, true]) {
    const fx = await completedWorkspace(t, { ollamaService: 'worker-logged' });
    const home = join(fx.workspace, 'home');
    const admission = JSON.parse(await readFile(join(home, 'deps/ollama/.attempts/install', 'a'.repeat(32) + '.service.json'), 'utf8'));
    const paths = serviceLogPaths(join(home, 'deps/ollama/logs/server'), admission);
    await rename(paths.active, paths.rotated);
    await writeFile(paths.active, 'worker continuation', { mode: 0o600 });
    const receipt = serviceLogReceipt(admission, {
      active: serviceLogIdentity(await stat(paths.active, { bigint: true })),
      rotated: serviceLogIdentity(await stat(paths.rotated, { bigint: true })),
    });
    await writeFile(paths.receipt, canonicalJson(receipt), { mode: 0o600 });
    if (replace) {
      await rename(paths.active, join(fx.root, 'original-worker-log'));
      await writeFile(paths.active, 'worker continuation', { mode: 0o600 });
      await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), error =>
        error instanceof Error && error.cause instanceof Error && /log differs from its worker receipt/.test(error.cause.message));
      assert.equal(await readFile(paths.active, 'utf8'), 'worker continuation');
      assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
    } else {
      assert.deepEqual(await runRetainedQualificationPhase(fx.config, 'native'), fx.outcome);
      await assertWorkspaceRetired(fx.workspace);
      assert.deepEqual(await runRetainedQualificationPhase(fx.config, 'native'), fx.outcome);
    }
  }
});

test('a passed upgrade cannot retire with a contradictory never-opened broker', native, async t => {
  const fx = await completedWorkspace(t, { installUpgrade: true });
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /no verified private transport closure/);
  assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
});

test('cleanup cannot mistake a late file for qualified Ollama output without a service admission', native, async t => {
  const fx = await completedWorkspace(t, { ollamaDirectory: true });
  const unrelated = join(fx.workspace, 'home', 'deps', 'ollama', 'later-file');
  await writeFile(unrelated, 'unrelated');
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /Unrecorded or changed entry/);
  assert.equal(await readFile(unrelated, 'utf8'), 'unrelated');
  await rm(unrelated);
  assert.deepEqual(await runRetainedQualificationPhase(fx.config, 'native'), fx.outcome);
  await assertWorkspaceRetired(fx.workspace);
});

test('the dependency inventory extension authorizes only the specified late record', native, async t => {
  const { root } = await fixture(t);
  const path = join(root, 'workspace');
  const dependencies = join(path, 'home', 'deps', 'ollama');
  await mkdir(dependencies, { recursive: true, mode: 0o700 });
  const workspace = await captureQualificationWorkspace(path);
  const inventory = await snapshotQualificationWorkspace(workspace, root);
  const record = join(dependencies, 'attempt.service-exit.json');
  await writeFile(record, 'verified exit fixture', { mode: 0o600 });
  const sibling = join(dependencies, 'unrelated');
  await writeFile(sibling, 'preserve this');
  const relativeRecord = 'home/deps/ollama/attempt.service-exit.json';
  const verified = new Map<string, string[]>();
  async function verifyRecord() {
    await describeQualificationEvidence(path, relativeRecord, {
      inspect: { read(bytes) { assert.equal(bytes.toString(), 'verified exit fixture'); } },
      retainIdentity(stat) { verified.set(relativeRecord, qualificationOllamaFileIdentity(stat)); },
    });
  }
  await verifyRecord();
  const original = join(root, 'original-exit');
  await rename(record, original);
  await writeFile(record, 'different file', { mode: 0o600 });
  await assert.rejects(snapshotQualificationOllama(workspace, root, 'replacement.json', verified), /file changed after verification/);
  assert.equal(await readFile(record, 'utf8'), 'different file');
  await rename(original, record);
  await verifyRecord();
  const snapshot = await snapshotQualificationOllama(workspace, root, 'late.json', verified);
  const inputs = { evidenceRoot: root, inventory, overlay: { ...snapshot, path: join(root, snapshot.path) } };
  await assert.rejects(retireQualificationWorkspace(workspace, inputs), /Unrecorded or changed entry/);
  assert.equal(await readFile(sibling, 'utf8'), 'preserve this');
  await rm(sibling);
  await rename(record, original);
  await writeFile(record, 'different file', { mode: 0o600 });
  await assert.rejects(retireQualificationWorkspace(workspace, inputs), /Unrecorded or changed entry/);
  assert.equal(await readFile(record, 'utf8'), 'different file');
  await rename(original, record);
  await verifyRecord();
  const refreshed = await snapshotQualificationOllama(workspace, root, 'retried.json', verified);
  inputs.overlay = { ...refreshed, path: join(root, refreshed.path) };
  await retireQualificationWorkspace(workspace, inputs);
  await assertWorkspaceRetired(path);
});

test('Ollama retirement distinguishes a supervisor that never started from conflicting service facts', async () => {
  const admission = {
    schemaVersion: 1, kind: 'user-session-ollama', identitySha256: 'a'.repeat(64),
    policySha256: 'b'.repeat(64), inventorySha256: 'c'.repeat(64), nonce: 'd'.repeat(64), retained: true,
  } as const;
  const result = serviceFact(admission, 'not-started');
  const exit = serviceFact(admission, 'closed', { code: 0, signal: null });
  const launch = serviceFact(admission, 'launch-admitted');
  const running = serviceFact(admission, 'spawned');
  assert.equal(await verifyQualificationOllamaFacts(admission, { result }), 'not-started');
  assert.equal(await verifyQualificationOllamaFacts(admission, { launch, running, exit }), 'closed');
  await assert.rejects(verifyQualificationOllamaFacts(admission, { exit }), /contradictory launch and exit evidence/);
  await assert.rejects(verifyQualificationOllamaFacts(admission, { launch, running, exit: result }), /contradictory launch and exit evidence/);
  await assert.rejects(verifyQualificationOllamaFacts(admission, { launch, running, result }), /contradictory launch and exit evidence/);
  await assert.rejects(verifyQualificationOllamaFacts(admission, { launch, running }), /no positive exit evidence/);
});

test('retired outcomes require the durable Ollama closure proof to stay verified', native, async t => {
  const fx = await completedWorkspace(t);
  await runRetainedQualificationPhase(fx.config, 'native');
  const proof = join(fx.root, fx.config.cycle, fx.config.target, 'native.ollama-closed-' + fx.outcome.phaseEvidence.sha256 + '.json');
  const original = await readFile(proof, 'utf8');
  await writeFile(proof, JSON.stringify({ ...JSON.parse(original), attempts: [{}] }));
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /no verified Ollama closure/);
  await rm(proof);
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /no verified Ollama closure/);
  await writeFile(proof, original);
  assert.equal((await runRetainedQualificationPhase(fx.config, 'windows')).status, 'deferred');
});

test('an interrupted Ollama closure write leaves the final record available for retry', native, async t => {
  const fx = await completedWorkspace(t);
  const proof = join(fx.root, fx.config.cycle, fx.config.target, 'native.ollama-closed-' + fx.outcome.phaseEvidence.sha256 + '.json');
  await writeFile(proof + '.pending-' + randomUUID(), '{"schemaVersion":', { mode: 0o600 });
  await assert.rejects(stat(proof), { code: 'ENOENT' });
  await runRetainedQualificationPhase(fx.config, 'native');
  assert.equal(JSON.parse(await readFile(proof, 'utf8')).kind, 'qualification-ollama-closure');
  await assertWorkspaceRetired(fx.workspace);
  assert.equal((await runRetainedQualificationPhase(fx.config, 'windows')).status, 'deferred');
});

test('native retirement preserves a workspace with unconfirmed owners, changed evidence or a replaced directory', native, async t => {
  const fx = await completedWorkspace(t);
  await writeFile(fx.outcomePath, JSON.stringify({ ...fx.outcome, closure: 'uncertain' }));
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /needs owned recovery/);
  assert.ok((await stat(fx.workspace)).isDirectory());
  await writeFile(fx.outcomePath, JSON.stringify(fx.outcome));
  await rename(fx.released, fx.released + '.saved');
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /exact-phase-released.json/);
  assert.ok((await stat(fx.workspace)).isDirectory());
  await rename(fx.released + '.saved', fx.released);
  await writeFile(fx.result, 'changed result');
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /evidence changed/);
  assert.ok((await stat(fx.workspace)).isDirectory());
  await writeFile(fx.result, 'retained result');
  await rename(fx.workspace, join(fx.root, 'original'));
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /missing without removal proof/);
  await mkdir(fx.workspace);
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /workspace changed/);
  assert.ok((await stat(fx.workspace)).isDirectory());
});

test('an existing outcome requires the original cycle start before retirement or advancement', native, async t => {
  const fx = await completedWorkspace(t);
  const path = join(fx.root, fx.config.cycle, fx.config.target, 'native.start.json');
  const original = await readFile(path);
  await rm(path);
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /native\.start\.json/);
  await writeFile(path, JSON.stringify({ ...JSON.parse(original.toString('utf8')), id: 'other' }));
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /cycle admission changed/);
  assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
  await writeFile(path, original);
  assert.equal((await runRetainedQualificationPhase(fx.config, 'windows')).status, 'deferred');
  await assertWorkspaceRetired(fx.workspace);
});

test('retirement accepts a positively closed failed spawn only with matching launch evidence', native, async t => {
  for (const launchFailure of ['failed', 'unavailable'] as const) {
    const fx = await completedWorkspace(t, { launchFailure });
    assert.equal((await runRetainedQualificationPhase(fx.config, 'native')).status, launchFailure);
    await assertWorkspaceRetired(fx.workspace);
    assert.equal((await runRetainedQualificationPhase(fx.config, 'windows')).status, 'deferred');
  }
  const fx = await completedWorkspace(t, { launchFailure: 'inconsistent' });
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /missing a matching launch failure/);
  assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
});

test('native retirement waits for the coordinator lease and rejects incomplete diagnostics', native, async t => {
  const fx = await completedWorkspace(t, { captureErrors: ['child-disposals.jsonl could not be retained'] });
  const active = join(fx.checkout, '.insrc/tmp/test-harness/active');
  await mkdir(active, { recursive: true });
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /active owner/);
  await rm(active, { recursive: true });
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /incomplete retirement diagnostics/);
  assert.ok((await stat(fx.workspace)).isDirectory());
});

test('legacy fixture outcomes leave the borrowed installation and scratch roots intact', native, async t => {
  const fx = await completedWorkspace(t, { kind: 'fixture' });
  await writeFile(join(fx.scratch, 'temporary'), 'fixture output');
  assert.deepEqual(await runRetainedQualificationPhase(fx.config, 'native'), fx.outcome);
  assert.ok((await stat(fx.workspace)).isDirectory());
  assert.equal(await readFile(join(fx.scratch, 'temporary'), 'utf8'), 'fixture output');
});

test('an older exact guest phase cannot advance with unverified files in its workspace', native, async t => {
  const fx = await completedWorkspace(t, { legacy: true });
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /requires manual reclamation before replay/);
  assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
  await chmod(join(fx.workspace, 'runtime'), 0o700);
  await rm(fx.workspace, { recursive: true });
  const release = await readFile(fx.released);
  await rm(fx.released);
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /exact-phase-released.json/);
  await writeFile(fx.released, release);
  assert.equal((await runRetainedQualificationPhase(fx.config, 'windows')).status, 'deferred');
});

test('an older exact guest phase cannot replay success against its verified failure receipt', native, async t => {
  const fx = await completedWorkspace(t, { legacy: true, launchFailure: 'failed' });
  await chmod(join(fx.workspace, 'runtime'), 0o700);
  await rm(fx.workspace, { recursive: true });
  await writeFile(fx.outcomePath, JSON.stringify({ ...fx.outcome, status: 'passed' }));
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /conflicts with verified phase evidence/);
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /conflicts with verified phase evidence/);
  await writeFile(fx.outcomePath, JSON.stringify(fx.outcome));
  assert.equal((await runRetainedQualificationPhase(fx.config, 'native')).status, 'failed');
  assert.equal((await runRetainedQualificationPhase(fx.config, 'windows')).status, 'deferred');
});

test('a native row cannot replay or advance with retained fixture evidence', native, async t => {
  const fx = await completedWorkspace(t, { legacy: true, reportScope: 'guest-fixture' });
  for (const phase of ['native', 'windows']) {
    await assert.rejects(runRetainedQualificationPhase(fx.config, phase), /does not prove exact native closure/);
  }
  assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
});

test('exact retirement refuses changed owner journals and a candidate alias inside the phase workspace', native, async t => {
  const audit = await completedWorkspace(t);
  await writeFile(audit.closes, '{}\n');
  await assert.rejects(runRetainedQualificationPhase(audit.config, 'native'), /Retained qualification evidence changed: exact-child-results.jsonl/);
  assert.ok((await stat(audit.workspace)).isDirectory());

  const alias = await completedWorkspace(t, { candidateAlias: true });
  await assert.rejects(runRetainedQualificationPhase(alias.config, 'native'), /overlaps retained state/);
  assert.ok((await stat(alias.candidateRoot)).isDirectory());
  assert.ok((await stat(alias.workspace)).isDirectory());
});

test('a passed native control receipt needs its raw probe, matching child exit and candidate consumption', native, async t => {
  for (const [options, reason] of [
    [{ nativeEvidence: false }, /Missing exact native control probe output/],
    [{ incompleteProbe: true }, /no successful retained child result/],
    [{ incompleteConsumption: true }, /missing or unregistered artifact consumption/],
    [{ unboundLog: true }, /evidence is missing from the phase report/],
    [{ unclosedTransport: true }, /no verified private transport closure/],
  ] as const) {
    const fx = await completedWorkspace(t, options);
    await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), reason);
    assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
  }
});

test('retirement preserves an exact candidate artifact in the workspace even when its candidate root is outside', native, async t => {
  for (const laterCandidateArtifact of ['artifact', 'metadata'] as const) {
    const fx = await completedWorkspace(t, { nextCandidate: true, laterCandidateArtifact });
    await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /overlaps retained state: .*(workspace\/generated|candidate-stage\.json)/);
    assert.equal(await readFile(join(fx.workspace, 'generated'), 'utf8'), 'disposable');
  }
});

test('manual upgrade cleanup requires actual exit receipts for both observed daemon instances', native, async t => {
  const { root } = await fixture(t);
  const installationId = 'qualification-exit-test';
  const target = { os: 'darwin', arch: 'arm64', baseline: 'macos' };
  const endpoint = { kind: 'unix', address: join(root, 'daemon.sock'), installationId };
  const installation = { installationId, daemonEndpoint: endpoint };
  const evidence = new Map();
  const receipt = {
    scenario: { id: 'install-upgrade', mode: 'bundle', surface: 'manual' },
    transition: { predecessor: { releaseId: 'before' }, successor: { releaseId: 'after' } },
    get evidence() { return [...evidence.values()]; },
  };
  async function retain(path: string, value: unknown) {
    await writeFile(join(root, path), JSON.stringify(value) + '\n');
    evidence.set(path, await describeQualificationEvidence(root, path));
  }
  for (const name of ['initial-install.terminal.log', 'selected-upgrade.terminal.log', 'before.installed.json', 'after.installed.json']) {
    await retain(name, {});
  }
  await retain('after.upgrade-intent.json', {
    intent: { protocolVersion: 1, operationId: 'selected-upgrade', installationId, action: 'upgrade', acceptedOfferId: '1'.repeat(64) },
    result: { operationId: 'selected-upgrade', phase: 'ready', predecessorId: 'before', candidateId: 'after' },
  });
  for (const [releaseId, operationId] of [['before', 'initial-install'], ['after', 'selected-upgrade']]) {
    await retain(releaseId + '.inspect.log', {
      schemaVersion: 1, installationId, target, launch: { operationId, match: 'last' }, revision: 4, status: 'ready',
      selected: { mode: 'bundle', releaseId, node: join(root, 'node'), managerEntry: join(root, 'manager.mjs'), endpoint },
      daemon: { releaseId, instanceId: releaseId + '-instance', endpoint }, last: { operationId, phase: 'ready' },
    });
  }
  const shutdown = (operationId: string, instanceId: string, resourceOwnershipReleased = true) => {
    const identity = { device: '1', inode: '2', completionNonce: '3'.repeat(64) };
    const receipt = { operationId, instanceId, completionNonce: identity.completionNonce, resourceOwnershipReleased };
    const seal = createHmac('sha256', Buffer.from(identity.completionNonce, 'hex'))
      .update(JSON.stringify([identity.device, identity.inode, receipt])).digest('hex');
    return { frame: { schemaVersion: 1, receipt, seal }, identity };
  };
  await retain('selected-upgrade.exit.json', shutdown('selected-upgrade', 'before-instance'));
  await retain('final-stop.exit.json', shutdown('final-stop', 'after-instance'));
  const uncheckedIntent = { ...receipt, evidence: receipt.evidence.map(reference =>
    reference.path === 'after.upgrade-intent.json' ? { ...reference, sha256: '0'.repeat(64) } : reference) };
  await verifyRawNativeEvidence(root, uncheckedIntent);
  await assert.rejects(verifyRawNativeEvidence(root, uncheckedIntent, { verifyShutdown: true, installation }), /Missing exact accepted upgrade intent/);
  await verifyRawNativeEvidence(root, receipt, { verifyShutdown: true, installation });
  await assert.rejects(verifyRawNativeEvidence(root, receipt, {
    verifyShutdown: true, installation: { ...installation, installationId: 'other-installation' },
  }), /differs from the admitted installation/);
  await assert.rejects(verifyRawNativeEvidence(root, receipt, {
    verifyShutdown: true, installation: { ...installation, daemonEndpoint: { ...endpoint, address: join(root, 'other.sock') } },
  }), /has no exact daemon observation/);
  await verifyFailedScenarioShutdown(root, receipt, receipt.transition, true, installation);
  await verifyFailedScenarioShutdown(root, { evidence: [] }, receipt.transition, false, installation);
  await assert.rejects(verifyFailedScenarioShutdown(root, { evidence: [] }, receipt.transition, undefined, installation), /no retained daemon launch decision/);
  await retain('final-stop.exit.json', shutdown('final-stop', 'after-instance', false));
  await assert.rejects(verifyRawNativeEvidence(root, receipt, { verifyShutdown: true, installation }), /does not confirm exact daemon closure: final-stop/);
  await assert.rejects(verifyFailedScenarioShutdown(root, receipt, receipt.transition, true, installation), /does not confirm exact daemon closure: final-stop/);
  await assert.rejects(verifyFailedScenarioShutdown(root, receipt, receipt.transition, false, installation), /does not confirm exact daemon closure: final-stop/);
  await retain('final-stop.exit.json', shutdown('final-stop', 'after-instance'));
  await retain('selected-upgrade.exit.json', shutdown('selected-upgrade', 'after-instance'));
  await assert.rejects(verifyRawNativeEvidence(root, receipt, { verifyShutdown: true, installation }), /does not confirm exact daemon closure: selected-upgrade/);
  const changed = shutdown('selected-upgrade', 'before-instance');
  changed.identity.inode = '4';
  await retain('selected-upgrade.exit.json', changed);
  await assert.rejects(verifyRawNativeEvidence(root, receipt, { verifyShutdown: true, installation }), /does not confirm exact daemon closure: selected-upgrade/);
});

test('retirement preserves a workspace if its original journal changed or a later phase uses its scratch path', native, async t => {
  const audit = await completedWorkspace(t);
  await writeFile(audit.rawDisposals, JSON.stringify({ state: 'closed' }) + '\n');
  await assert.rejects(runRetainedQualificationPhase(audit.config, 'native'), /original coordinator child-disposals/);
  assert.ok((await stat(audit.workspace)).isDirectory());

  const shared = await completedWorkspace(t, { sharedScratch: true });
  const scratch = join(shared.laterScratch, 'shared-test-input');
  await assert.rejects(runRetainedQualificationPhase(shared.config, 'native'), /overlaps retained state/);
  assert.equal(await readFile(scratch, 'utf8'), 'used by a later phase');
});

test('retired outcomes still require intact owner evidence before a later phase can start', native, async t => {
  const fx = await completedWorkspace(t);
  await runRetainedQualificationPhase(fx.config, 'native');
  await assertWorkspaceRetired(fx.workspace);
  await writeFile(fx.rawDisposals, '{}\n');
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /original coordinator child-disposals/);
});

test('retirement preserves a scratch link used by a later fixture even when the target is outside the workspace', native, async t => {
  for (const sharedScratch of ['symlink', 'chained'] as const) {
    const fx = await completedWorkspace(t, { sharedScratch });
    const input = join(fx.laterScratch, 'preserved');
    await writeFile(input, 'later fixture input');
    await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /overlaps retained state/);
    assert.equal(await readFile(input, 'utf8'), 'later fixture input');
  }
});

test('retirement requires the original coordinator preparation and both admission records', native, async t => {
  const fx = await completedWorkspace(t);
  const original = join(fx.coordinator, 'exact-phase-start.json');
  await rename(original, original + '.saved');
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /exact-phase-start.json/);
  await rename(original + '.saved', original);

  const retained = join(fx.evidenceRoot, 'exact-phase-start.json');
  const admission = await readFile(retained);
  await writeFile(retained, '{}');
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /admission or preparation record changed/);
  await writeFile(retained, admission);

  await writeFile(join(fx.coordinator, 'exact-phase-coordinator.json'), '{}');
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'native'), /admission or preparation record changed/);
  assert.ok((await stat(fx.workspace)).isDirectory());
});

test('a nested phase root can retire but a mismatched planned environment cannot', native, async t => {
  const nested = await completedWorkspace(t, { nested: true });
  assert.deepEqual(await runRetainedQualificationPhase(nested.config, 'native'), nested.outcome);
  await assertWorkspaceRetired(nested.workspace);

  const wrong = await completedWorkspace(t, { mismatchedEnvironment: true });
  await writeFile(join(wrong.workspace, 'generated'), 'preserved');
  await assert.rejects(runRetainedQualificationPhase(wrong.config, 'native'), /does not match the planned phase/);
  assert.equal(await readFile(join(wrong.workspace, 'generated'), 'utf8'), 'preserved');
});

test('directory-handle disposal keeps both a moved workspace and its replacement intact', native, async t => {
  const { root } = await fixture(t);
  const path = join(root, 'workspace'), pinned = join(root, 'moved-workspace');
  await mkdir(path);
  await writeFile(join(path, 'original'), 'disposable');
  await link(join(path, 'original'), join(path, 'recorded-hard-link'));
  const inventory = await snapshotQualificationWorkspace(await captureQualificationWorkspace(path), root);
  const handle = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    await rename(path, pinned);
    await mkdir(path);
    await writeFile(join(path, 'replacement'), 'preserved');
    const helper = fileURLToPath(new URL('../installer-qualification-empty-workspace.py', import.meta.url));
    const child = spawn('/usr/bin/python3',
      [helper, '--retire', join(root, inventory.path), inventory.sha256, String(inventory.bytes), path],
      { stdio: ['pipe', 'ignore', 'pipe', handle.fd] });
    let diagnostics = '';
    child.stderr.setEncoding('utf8').on('data', chunk => { diagnostics += chunk; });
    try { assert.deepEqual(await once(child, 'close'), [1, null]); }
    finally { child.stdin.destroy(); }
    assert.match(diagnostics, /workspace moved from its admitted path/);
    assert.equal(await readFile(join(pinned, 'original'), 'utf8'), 'disposable');
    assert.equal(await readFile(join(path, 'replacement'), 'utf8'), 'preserved');
  } finally { await handle.close(); }
});

test('workspace disposal leaves a foreign-owned leaf intact', native, async t => {
  const { root } = await fixture(t);
  const leaf = join(root, 'foreign');
  await writeFile(leaf, 'preserved');
  const helper = fileURLToPath(new URL('../installer-qualification-empty-workspace.py', import.meta.url));
  const script = `
import os
import runpy
import sys
from unittest.mock import patch

inspect = runpy.run_path(sys.argv[1])["inspect"]
workspace = os.fstat(3)
original_stat = os.stat

def stat_with_foreign_owner(path, **kwargs):
    entry = original_stat(path, **kwargs)
    if path != "foreign" or kwargs.get("dir_fd") != 3:
        return entry
    values = list(entry)
    values[4] = workspace.st_uid + 1
    return os.stat_result(values)

with patch("os.stat", side_effect=stat_with_foreign_owner):
    try:
        list(inspect(3, workspace.st_dev, workspace.st_uid, {}))
    except RuntimeError as error:
        assert str(error) == "Foreign entry in qualification workspace: foreign"
    else:
        raise AssertionError("Disposal accepted a foreign-owned file")
`;
  const handle = await open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const child = spawn('/usr/bin/python3', ['-c', script, helper], { stdio: ['pipe', 'ignore', 'inherit', handle.fd] });
    try { assert.deepEqual(await once(child, 'close'), [0, null]); }
    finally { child.stdin.destroy(); }
    assert.equal(await readFile(leaf, 'utf8'), 'preserved');
  } finally { await handle.close(); }
});

test('cleanup stops before using staging or a nested directory moved after opening', native, async t => {
  for (const moved of ['nested', '.insrc-retirement']) {
    const { root } = await fixture(t);
    const workspace = join(root, 'workspace');
    const displaced = join(root, 'displaced');
    await mkdir(join(workspace, 'nested'), { recursive: true });
    await writeFile(join(workspace, 'nested', 'generated'), 'preserved');
    const initial = await snapshotQualificationWorkspace(await captureQualificationWorkspace(workspace), root);
    const inventory = moved === retirementStaging ? await legacyStagingInventory(workspace, root, initial.path) : initial;
    const helper = fileURLToPath(new URL('../installer-qualification-empty-workspace.py', import.meta.url));
    const script = `
import json
import os
import runpy
import sys
from unittest.mock import patch

module = runpy.run_path(sys.argv[1])
workspace = os.fstat(3)
with open(sys.argv[2]) as source:
    snapshot = json.load(source)
original_open = os.open
opens = 0

def move_on_open(path, flags, **kwargs):
    global opens
    handle = original_open(path, flags, **kwargs)
    if path == sys.argv[4] and kwargs.get("dir_fd") == 3 and flags == module["DIRECTORY_FLAGS"]:
        opens += 1
        if opens == (2 if path == "nested" else 1):
            os.rename(path, sys.argv[3], src_dir_fd=3)
            os.mkdir(path, 0o700, dir_fd=3)
    return handle

with patch("os.open", side_effect=move_on_open):
    try:
        module["empty"](3, workspace.st_dev, workspace.st_uid, snapshot)
    except RuntimeError as error:
        assert "moved" in str(error)
    else:
        raise AssertionError("Disposal accepted a moved subdirectory")
`;
    const handle = await open(workspace, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try {
      const child = spawn('/usr/bin/python3', ['-c', script, helper, join(root, inventory.path), displaced, moved],
        { stdio: ['pipe', 'ignore', 'inherit', handle.fd] });
      try { assert.deepEqual(await once(child, 'close'), [0, null]); }
      finally { child.stdin.destroy(); }
      const nested = moved === 'nested' ? displaced : join(workspace, 'nested');
      assert.equal(await readFile(join(nested, 'generated'), 'utf8'), 'preserved');
      assert.deepEqual(await readdir(join(workspace, moved)), []);
    } finally { await handle.close(); }
  }
});

test('in-place retirement rejects a late same-device mount with the original directory inode', native, async t => {
  const { root } = await fixture(t);
  const workspace = join(root, 'workspace');
  const nested = join(workspace, 'nested');
  await mkdir(nested, { recursive: true });
  const file = join(nested, 'generated');
  await writeFile(file, 'preserved');
  const inventory = await snapshotQualificationWorkspace(await captureQualificationWorkspace(workspace), root);
  const helper = fileURLToPath(new URL('../installer-qualification-empty-workspace.py', import.meta.url));
  const script = `
import json
import os
import runpy
import sys
from unittest.mock import patch

module = runpy.run_path(sys.argv[1])
workspace = os.fstat(3)
with open(sys.argv[2]) as source:
    snapshot = json.load(source)
original_open = os.open
opened = 0
changed_mount = None

def open_with_late_mount(path, flags, **kwargs):
    global opened, changed_mount
    handle = original_open(path, flags, **kwargs)
    if path == "nested" and kwargs.get("dir_fd") == 3:
        opened += 1
        # The preflight and the removal pass each pin and reopen the directory.
        # Simulate a new mount on the removal pass's lookup after it is pinned.
        if opened == 4:
            changed_mount = handle
    return handle

def simulated_mount(fd):
    return 2 if fd == changed_mount else 1

with patch("os.open", side_effect=open_with_late_mount), patch.dict(module["empty"].__globals__, {"mount_id": simulated_mount}):
    try:
        module["empty"](3, workspace.st_dev, workspace.st_uid, snapshot)
    except RuntimeError as error:
        assert "Mount changed" in str(error) and opened == 4
    else:
        raise AssertionError("Retirement used the nested directory after its mount changed")
`;
  const handle = await open(workspace, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const child = spawn('/usr/bin/python3', ['-c', script, helper, join(root, inventory.path)],
      { stdio: ['pipe', 'ignore', 'inherit', handle.fd] });
    try { assert.deepEqual(await once(child, 'close'), [0, null]); }
    finally { child.stdin.destroy(); }
    assert.equal(await readFile(file, 'utf8'), 'preserved');
  } finally { await handle.close(); }
});

test('direct retirement rechecks a nested entry at its original path before unlink', native, async t => {
  const { root } = await fixture(t);
  const workspace = join(root, 'workspace');
  await mkdir(join(workspace, 'nested'), { recursive: true });
  await writeFile(join(workspace, 'nested', 'generated'), 'original');
  const inventory = await snapshotQualificationWorkspace(await captureQualificationWorkspace(workspace), root);
  const helper = fileURLToPath(new URL('../installer-qualification-empty-workspace.py', import.meta.url));
  const script = `
import json
import os
import runpy
import sys
from unittest.mock import patch

module = runpy.run_path(sys.argv[1])
workspace = os.fstat(3)
with open(sys.argv[2]) as source:
    snapshot = json.load(source)
owned_entry = module["owned_entry"]
observations = 0

def replace_on_final_observation(fd, name, device, owner):
    global observations
    if name == "generated":
        observations += 1
        if observations == 3:
            os.rename(name, sys.argv[3], src_dir_fd=fd)
            with os.fdopen(os.open(name, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600, dir_fd=fd), "w") as replacement:
                replacement.write("preserve this replacement")
    return owned_entry(fd, name, device, owner)

with patch.dict(module["empty"].__globals__, {"owned_entry": replace_on_final_observation}):
    try:
        module["empty"](3, workspace.st_dev, workspace.st_uid, snapshot)
    except RuntimeError as error:
        assert "Unrecorded or changed entry" in str(error)
        assert observations == 3
    else:
        raise AssertionError("Disposal accepted the replacement file")
`;
  const original = join(root, 'saved-generated');
  const handle = await open(workspace, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const child = spawn('/usr/bin/python3', ['-c', script, helper, join(root, inventory.path), original],
      { stdio: ['pipe', 'ignore', 'inherit', handle.fd] });
    try { assert.deepEqual(await once(child, 'close'), [0, null]); }
    finally { child.stdin.destroy(); }
    assert.equal(await readFile(join(workspace, 'nested', 'generated'), 'utf8'), 'preserve this replacement');
    assert.equal(await readFile(original, 'utf8'), 'original');
  } finally { await handle.close(); }
});

test('retirement rejects missing actor records and a marker for a workspace that still contains generated files', native, async t => {
  const fx = await completedWorkspace(t);
  const actors = join(fx.coordinator, 'actors');
  await rmdir(actors);
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /actor journal is missing/);
  await mkdir(actors);

  await runRetainedQualificationPhase(fx.config, 'native');
  const generated = join(fx.workspace, 'still-here');
  await writeFile(generated, 'generated file');
  await assert.rejects(runRetainedQualificationPhase(fx.config, 'windows'), /workspace is not empty/);
  assert.equal(await readFile(generated, 'utf8'), 'generated file');
});


test('the guest JetBrains driver uses a disposable project including Gradle and plugin state', async t => {
  const { root } = await fixture(t);
  const sidecar = join(root, 'phase', 'driver');
  const checkout = join(root, 'jetbrains-plugin');
  const evidenceRoot = join(root, 'evidence');
  await mkdir(sidecar, { recursive: true });
  const project = join(sidecar, 'jetbrains-plugin');
  const output = join(project, 'build');
  const original = join(checkout, 'build/installer-host');
  await mkdir(original, { recursive: true });
  const originalJar = join(original, 'insrc-installer-host-driver.jar');
  await writeFile(originalJar, 'existing checkout driver');
  await mkdir(join(checkout, 'gradle'));
  await mkdir(join(checkout, 'src'));
  await mkdir(join(checkout, 'scripts'));
  await mkdir(join(root, 'test-fixtures'));
  for (const path of ['gradlew', 'gradle.properties', 'settings.gradle.kts', 'build.gradle.kts']) {
    await writeFile(join(checkout, path), 'fixture');
  }
  await mkdir(join(checkout, '.intellijPlatform'));
  const gradleHome = join(sidecar, 'gradle-user-home');
  const commands = { start: async (program: string, args: string[], opts: { cwd: string; env: NodeJS.ProcessEnv }) => {
    assert.equal(program, join(project, 'gradlew'));
    assert.equal(opts.cwd, project);
    assert.ok(args.includes('installerHostDriverJar'));
    assert.equal(args[args.indexOf('--gradle-user-home') + 1], gradleHome);
    assert.equal(opts.env.GRADLE_USER_HOME, gradleHome);
    assert.equal(await realpath(join(sidecar, 'test-fixtures')), join(root, 'test-fixtures'));
    await assert.rejects(stat(join(project, '.intellijPlatform')), { code: 'ENOENT' });
    await mkdir(join(output, 'installer-host'), { recursive: true });
    await writeFile(join(output, 'installer-host', 'insrc-installer-host-driver.jar'), 'phase driver');
    return { code: 0 };
  } };
  const jar = await buildJetBrainsQualificationDriver({ run: { root, budgets: { buildMs: 20_000 } }, commands,
    native: { root: join(root, 'sdk') }, sidecar, env: { GRADLE_USER_HOME: join(root, 'shared-gradle') }, evidenceRoot, hostSmoke: false });
  assert.equal(jar.toString(), 'phase driver');
  assert.equal(await readFile(originalJar, 'utf8'), 'existing checkout driver');
});

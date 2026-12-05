import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { promisify } from 'node:util';
import { describeQualificationEvidence } from '../installer-qualification-evidence.mjs';
import { preflightInstallerQualification, snapshotQualificationHost } from '../installer-qualification-preflight.mjs';
import { bindQualificationCandidateInputs, observeQualificationEnvironment } from '../run-installer-qualification.mjs';

async function fixture(t: TestContext) {
  const parent = await realpath(await mkdtemp(join(tmpdir(), 'insrc-qual-preflight-')));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, 'isolated');
  const home = join(root, 'home');
  const protectedHome = join(parent, 'protected-v2');
  const evidenceRoot = join(root, 'evidence');
  const controller = join(protectedHome, 'install', 'controller.json');
  await mkdir(join(protectedHome, 'install'), { recursive: true });
  await mkdir(evidenceRoot, { recursive: true });
  await writeFile(controller, '{"release":"v2"}\n');
  await writeFile(join(root, 'candidate.zip'), 'exact candidate bytes');
  const environment = await observeQualificationEnvironment(root, { virtualization: 'host' });
  const runtime = { nodeVersion: process.versions.node, npmVersion: '10.9.4', abi: process.versions.modules, sha256: 'a'.repeat(64) };
  const input = { root, evidenceRoot, installation: { home, endpoint: join(home, 'daemon.sock') },
    protectedInstallation: { home: protectedHome, endpoint: join(protectedHome, 'daemon.sock') },
    environment, expectedEnvironment: { ...environment, baseline: 'fixture-baseline' }, runtime, expectedRuntime: structuredClone(runtime),
    java: { executable: process.execPath, version: 'fixture-java-21' },
    minimumFreeBytes: 1, previousActorsClosed: true, artifacts: [await describeQualificationEvidence(root, 'candidate.zip')],
  };
  return { input, controller };
}

test('qualification-preflight-rejects-conflicting-owner-or-invalid-runtime', async t => {
  const { input } = await fixture(t);
  await assert.rejects(preflightInstallerQualification({ ...input, previousActorsClosed: false }), /ownership is unresolved/);
  await assert.rejects(preflightInstallerQualification({ ...input, runtime: { ...input.runtime, sha256: 'b'.repeat(64) } }), /runtime provenance/);
  await assert.rejects(preflightInstallerQualification({ ...input, installation: input.protectedInstallation }), /owned descendants/);
  if (process.platform !== 'win32') {
    await symlink(input.protectedInstallation.home, input.installation.home);
    await assert.rejects(preflightInstallerQualification(input), /owned descendants/);
    await rm(input.installation.home);
  }
  await mkdir(input.installation.home);
  await writeFile(input.installation.endpoint, 'occupied');
  await assert.rejects(preflightInstallerQualification(input), /endpoint is already occupied/);
  const alternative = { ...input, installation: { ...input.installation, endpoint: join(input.installation.home, 'other.sock') } };
  await assert.rejects(preflightInstallerQualification(alternative), /must be daemon.sock/);
  await rm(input.installation.endpoint);
  await assert.rejects(preflightInstallerQualification(alternative), /must be daemon.sock/);
  if (process.platform !== 'win32') {
    await symlink(join(input.installation.home, 'missing'), input.installation.endpoint);
    await assert.rejects(preflightInstallerQualification(input), /endpoint is already occupied/);
    await rm(input.installation.endpoint);
  }
  await writeFile(join(input.root, 'candidate.zip'), 'different candidate');
  await assert.rejects(preflightInstallerQualification(input), /prerequisite digest/);

  const checkout = join(input.root, 'checkout');
  await mkdir(checkout);
  const run = promisify(execFile);
  const git = async (...args: string[]) => (await run('git', args, { cwd: checkout, timeout: 10_000 })).stdout.trim();
  await git('init', '--initial-branch=installer');
  const commit = (subject: string) => git('-c', 'user.email=fixture@example.invalid', '-c', 'user.name=Fixture', 'commit', '--allow-empty', '-m', subject);
  await commit('predecessor');
  const predecessorCommit = await git('rev-parse', 'HEAD');
  await commit('candidate');
  const sourceCommit = await git('rev-parse', 'HEAD');
  const repository = 'https://example.invalid/installer';
  await git('remote', 'add', 'origin', repository);
  const sha256 = 'a'.repeat(64);
  const files = Object.fromEntries(['bundlePredecessor', 'bundleCandidate', 'bundleManifest', 'privateRuntime', 'bootstrap', 'nativeBinding', 'vscode', 'jetbrains']
    .map(role => [role, { path: `${role}.fixture`, sha256 }]));
  const expectedCandidate = {
    bundle: { predecessorArchiveSha256: sha256, archiveSha256: sha256, manifestSha256: sha256 },
    dev: { repository, branch: 'installer', predecessorCommit, sourceCommit }, runtime: { sha256 },
    scriptSha256: sha256, nativeBindingSha256: sha256, vscode: { sha256 }, jetbrains: { sha256 },
  };
  assert.equal((await bindQualificationCandidateInputs({ expectedCandidate, files }, checkout)).length, 8);
  await assert.rejects(bindQualificationCandidateInputs({ expectedCandidate, files: { ...files, bundlePredecessor: undefined } }, checkout), /bundlePredecessor/);
  await assert.rejects(bindQualificationCandidateInputs({ expectedCandidate, files: { ...files, jetbrains: { sha256: 'b'.repeat(64) } } }, checkout), /jetbrains/);
  await assert.rejects(bindQualificationCandidateInputs({ expectedCandidate: { ...expectedCandidate,
    dev: { ...expectedCandidate.dev, sourceCommit: predecessorCommit } }, files }, checkout), /selected candidate commit/);
  await assert.rejects(bindQualificationCandidateInputs({ expectedCandidate: { ...expectedCandidate,
    dev: { ...expectedCandidate.dev, branch: 'different' } }, files }, checkout), /selected dev branch/);
  await git('switch', '--detach', sourceCommit);
  await assert.rejects(bindQualificationCandidateInputs({ expectedCandidate, files }, checkout), /selected dev branch/);
  await assert.rejects(bindQualificationCandidateInputs({ expectedCandidate: { ...expectedCandidate,
    dev: { ...expectedCandidate.dev, branch: '' } }, files }, checkout), /named branch/);
});

test('qualification-preflight-preserves-native-baseline-and-isolated-host', async t => {
  const { input, controller } = await fixture(t);
  const before = await snapshotQualificationHost(input.protectedInstallation);
  const captured = await preflightInstallerQualification(input);
  assert.equal(captured.hostBefore, before);
  assert.equal(captured.endpoint, join(captured.home, 'daemon.sock'));
  assert.equal(await snapshotQualificationHost(input.protectedInstallation), before);
  assert.deepEqual(captured.runtime, input.runtime);
  assert.deepEqual(captured.environment, input.environment);
  assert.equal(captured.baseline, 'fixture-baseline');
  assert.equal(Object.hasOwn(captured.environment, 'baseline'), false);
  assert.equal(captured.environment.platform, process.platform);
  assert.equal(captured.environment.processArchitecture, process.arch);
  assert.match(captured.environment.filesystem, /^\d+$/);
  assert.deepEqual(captured.artifacts, input.artifacts);
  assert.ok(captured.freeBytes[input.root]! >= input.minimumFreeBytes);
  assert.equal(captured.scratchDirectory, input.root);
  await assert.rejects(preflightInstallerQualification({ ...input, scratchRoot: input.protectedInstallation.home }), /scratch must be in the fixture root/);
  await assert.rejects(preflightInstallerQualification({ ...input, environment: { ...input.environment, translation: 'translated' } }), /baseline mismatch/);
  await assert.rejects(preflightInstallerQualification({ ...input, environment: { ...input.environment, baseline: 'new-baseline' } }), /baseline mismatch/);
  await writeFile(controller, '{"release":"replaced"}\n');
  assert.notEqual(await snapshotQualificationHost(input.protectedInstallation), before);
});

test('usb-macos-slow-profile-propagates-guarded-fixture-and-supervisor-deadlines', async () => {
  const run = promisify(execFile);
  const timing = new URL('../installer-qualification-timing.mjs', import.meta.url).href;
  const policy = new URL('../../src/installer/operation-time-budgets.mjs', import.meta.url).href;
  const preloader = new URL('../../src/installer/qualification-time-budgets.mjs', import.meta.url).href;
  const program = `
    import assert from 'node:assert/strict';
    import { execFileSync } from 'node:child_process';
    import { installerFixtureWaits, installerHostModes, verifySlowGuestQualificationTiming, verifyUsbMacosQualificationTiming } from ${JSON.stringify(timing)};
    import { operationTimeBudgets, qualificationEnvironment, qualificationNodeArguments } from ${JSON.stringify(policy)};
    const config = operationTimeBudgets();
    const request = { platform: 'darwin', coordinator: config.coordinator, concurrency: 1, supervisorMs: 21_600_000,
      remainingMs: 18_900_000, scenariosPerFile: 1 };
    if (config.profile === 'normal') {
      assert.equal(installerFixtureWaits('darwin'), undefined);
      assert.equal(config.coordinator.fileMs, 600_000);
      assert.deepEqual(installerHostModes('darwin'), ['bundle', 'dev']);
      assert.deepEqual(installerHostModes('linux', 'bundle'), ['bundle']);
      assert.throws(() => verifyUsbMacosQualificationTiming(request), /admitted slow-vm/);
      assert.throws(() => verifySlowGuestQualificationTiming({ ...request, platform: 'linux' }), /admitted slow-vm/);
    } else {
      const observed = verifyUsbMacosQualificationTiming(request);
      assert.deepEqual(observed.waits, { storeMs: 120_000, readinessMs: 600_000, scenarioMs: 3_600_000 });
      assert.deepEqual(observed.coordinator, { buildMs: 2_400_000, fileMs: 4_800_000, runMs: 14_400_000, cleanupMs: 30_000 });
      assert.equal(observed.native.runMs, 18_000_000);
      assert.equal(observed.manager.cleanupMs, 120_000);
      assert.equal(observed.lifecycle.shutdownMs, 480_000);
      assert.deepEqual(verifySlowGuestQualificationTiming({ ...request, platform: 'linux' }), observed);
      assert.throws(() => verifySlowGuestQualificationTiming({ ...request, platform: 'win32' }), /admitted slow-vm/);
      assert.throws(() => verifySlowGuestQualificationTiming({ ...request, platform: 'linux', supervisorMs: 14_400_000 }), /headroom/);
      assert.equal(installerFixtureWaits('linux'), undefined);
      assert.deepEqual(installerHostModes('darwin', 'dev'), ['dev']);
      assert.throws(() => installerHostModes('darwin', 'both'), /one explicit/);
      assert.throws(() => verifyUsbMacosQualificationTiming({ ...request, scenariosPerFile: 2 }), /one packaged/);
      assert.throws(() => verifyUsbMacosQualificationTiming({ ...request, remainingMs: 18_899_999 }), /headroom/);
      assert.throws(() => verifyUsbMacosQualificationTiming({ ...request, coordinator: { ...config.coordinator, fileMs: 2_400_000 } }), /preserve all/);
      assert.throws(() => qualificationEnvironment({ INSRC_QUALIFICATION_PROFILE: 'normal' }), /conflicts/);
      const childSource = 'import { operationTimeBudgets } from ' + JSON.stringify(${JSON.stringify(policy)}) + '; process.stdout.write(JSON.stringify(operationTimeBudgets()));';
      const child = execFileSync(process.execPath, qualificationNodeArguments(['--input-type=module', '-e', childSource]),
        { env: qualificationEnvironment({ ...process.env, NODE_OPTIONS: '' }), timeout: 10_000, encoding: 'utf8' });
      assert.deepEqual(JSON.parse(child), config);
    }
  `;
  await run(process.execPath, ['--input-type=module', '-e', program], {
    env: { ...process.env, NODE_OPTIONS: '', INSRC_QUALIFICATION_PROFILE: 'slow-vm' }, timeout: 20_000,
  });
  await run(process.execPath, ['--import', preloader, '--input-type=module', '-e', program], {
    env: { ...process.env, NODE_OPTIONS: '', INSRC_QUALIFICATION_PROFILE: 'slow-vm' }, timeout: 20_000,
  });
});

import '../src/installer/qualification-time-budgets.mjs';
import { execFile } from 'node:child_process';
import { constants, existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, realpath, statfs, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { machine, release } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { operationTimeBudgets } from '../src/installer/operation-time-budgets.mjs';
import { createRun } from './test-harness/context.mjs';
import { BUILD_INPUTS, npmEntrypoint } from './test-harness/build.mjs';
import { withRun } from './test-harness/process.mjs';
import { parseArgs, runHarness } from './test-harness/run.mjs';
import { withQualificationDeadline } from './qualification-containment.mjs';
import { describeQualificationEvidence } from './installer-qualification-evidence.mjs';
import { captureQualificationWorkspace } from './installer-qualification-workspace.mjs';
import { lifecycleQualificationArgs, planLifecycleQualification } from './installer-qualification-lifecycle.mjs';
import { preflightInstallerQualification, snapshotQualificationHost } from './installer-qualification-preflight.mjs';

const command = promisify(execFile);
const architecture = value => ({ aarch64: 'arm64', x86_64: 'x64', amd64: 'x64' })[value] ?? value;

export async function observeQualificationEnvironment(directory, target) {
  const filesystem = String((await statfs(directory)).type);
  const kernelArchitecture = architecture(machine());
  let translated = kernelArchitecture !== process.arch;
  let osVersion = release();
  if (process.platform === 'darwin') {
    osVersion = (await command('/usr/bin/sw_vers', ['-productVersion'], { timeout: 30_000 })).stdout.trim();
    const probe = await command('/usr/sbin/sysctl', ['-in', 'sysctl.proc_translated'], { timeout: 30_000 });
    translated ||= probe.stdout.trim() === '1';
    if (target.virtualization === 'utm') {
      const hypervisor = await command('/usr/sbin/sysctl', ['-in', 'kern.hv_vmm_present'], { timeout: 30_000 });
      if (hypervisor.stdout.trim() !== '1') throw new Error('Expected macOS UTM guest hardware');
    }
  } else if (process.platform === 'linux') {
    const os = await readFile('/etc/os-release', 'utf8');
    osVersion = /^VERSION_ID="?([^"\n]+)"?$/m.exec(os)?.[1] ?? osVersion;
    if (target.virtualization === 'orbstack' && !/orbstack/i.test(release())) throw new Error('Expected an OrbStack guest kernel');
  }
  return { platform: process.platform, osVersion, kernelVersion: release(),
    processArchitecture: process.arch, kernelArchitecture, translation: translated ? 'translated' : 'native',
    virtualization: target.virtualization, filesystem, profile: operationTimeBudgets().profile };
}

export async function bindQualificationCandidateInputs(spec, checkout) {
  const { expectedCandidate: candidate, files } = spec;
  const expectedDigests = {
    bundlePredecessor: candidate?.bundle?.predecessorArchiveSha256, bundleCandidate: candidate?.bundle?.archiveSha256,
    bundleManifest: candidate?.bundle?.manifestSha256, privateRuntime: candidate?.runtime?.sha256,
    bootstrap: candidate?.scriptSha256, nativeBinding: candidate?.nativeBindingSha256,
    vscode: candidate?.vscode?.sha256, jetbrains: candidate?.jetbrains?.sha256,
  };
  for (const [role, sha256] of Object.entries(expectedDigests)) {
    if (!sha256 || files?.[role]?.sha256 !== sha256) throw new Error(`Required qualification artifact is unavailable or mismatched: ${role}`);
  }
  const filesToVerify = Object.keys(expectedDigests).map(role => files[role]);
  await verifyCheckoutIdentity(candidate.dev, checkout, [candidate.dev?.predecessorCommit, candidate.dev?.sourceCommit]);
  return filesToVerify;
}

async function verifyCheckoutIdentity(dev, checkout, commits) {
  if (!dev || typeof dev.branch !== 'string' || !dev.branch.trim()) {
    throw new Error('Exact dev candidate identity requires a named branch');
  }
  for (const commit of commits) {
    if (typeof commit !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit)) throw new Error('Expected a full dev commit ID');
    const resolved = (await command('git', ['rev-parse', '--verify', `${commit}^{commit}`], { cwd: checkout, timeout: 30_000 })).stdout.trim();
    if (resolved !== commit) throw new Error('Dev candidate commit identity mismatch');
  }
  const current = (await command('git', ['rev-parse', 'HEAD'], { cwd: checkout, timeout: 30_000 })).stdout.trim();
  if (current !== dev.sourceCommit) throw new Error('Qualification checkout is not at the selected candidate commit');
  const branch = (await command('git', ['branch', '--show-current'], { cwd: checkout, timeout: 30_000 })).stdout.trim();
  if (!branch || branch !== dev.branch) throw new Error('Qualification checkout is not on the selected dev branch');
  const origin = (await command('git', ['remote', 'get-url', 'origin'], { cwd: checkout, timeout: 30_000 })).stdout.trim();
  if (origin !== dev.repository) throw new Error('Qualification checkout remote identity mismatch');
}

/** Run one selected, owned guest phase and retain verifiable admission and cleanup evidence. */
export async function runInstallerQualificationPhase(spec) {
  if (spec.inventory !== undefined) {
    const { runExactInstallerQualificationPhase } = await import('./run-exact-installer-qualification.mjs');
    return runExactInstallerQualificationPhase(spec, observeQualificationEnvironment);
  }
  return runPhase(spec, false);
}

/** A controlled test phase has real target observations but cannot qualify release inputs. */
export async function runInstallerFixturePhase(spec) {
  return runPhase(spec, true);
}

async function runPhase(spec, fixture) {
  const startedAt = performance.now();
  const checkout = await realpath(spec.checkout);
  const root = await realpath(spec.root);
  const { expectedEnvironment } = spec;
  const expectedCandidate = fixture ? null : spec.expectedCandidate;
  const environment = await observeQualificationEnvironment(root, expectedEnvironment);
  if (environment.translation !== 'native') throw new Error('Translated execution cannot qualify a native release');
  const lifecycle = spec.lifecycleScenarios === undefined ? undefined
    : planLifecycleQualification(environment, spec.mode, spec.lifecycleScenarios);
  const args = spec.args ?? (lifecycle ? [] : undefined);
  if (!Array.isArray(args)) throw new Error('Expected qualification coordinator arguments');
  if (lifecycle && args.some(arg => !/^--(?:concurrency|(?:build|file|run|cleanup)-ms)=\d+$/.test(arg))) {
    throw new Error('Lifecycle scenario selection only accepts coordinator budgets and concurrency');
  }
  const selection = parseArgs(checkout, lifecycle ? [...args, ...lifecycleQualificationArgs(lifecycle)] : args);
  const activeLease = join(checkout, '.insrc/tmp/test-harness/active');
  if (existsSync(activeLease)) throw new Error('Qualification checkout already has a retained coordinator');
  const lifecycleLogs = new Set(), disposableWorkspaces = [];
  let hostBefore, proof, run, status, scratch;
  try {
    const expectedRuntime = fixture ? spec.fixtureRuntime : expectedCandidate?.runtime;
    const privateRuntime = spec.files?.privateRuntime;
    let artifacts;
    if (fixture) {
      await verifyCheckoutIdentity(spec.fixtureSource, checkout, [spec.fixtureSource?.sourceCommit]);
      const gitStatus = await command('git', ['status', '--porcelain', '--untracked-files=all', '--', ...BUILD_INPUTS],
        { cwd: checkout, timeout: 30_000 });
      if (gitStatus.stdout.trim()) throw new Error('Fixture qualification checkout has uncommitted build inputs');
      if (!expectedRuntime || privateRuntime?.sha256 !== expectedRuntime.sha256 || process.versions.node !== '22.22.1') {
        throw new Error('Fixture phase requires the verified Node 22.22.1 archive');
      }
      const actualExecutable = createHash('sha256').update(await readFile(await realpath(process.execPath))).digest('hex');
      if (actualExecutable !== spec.executableSha256) throw new Error('Fixture runtime executable digest mismatch');
      artifacts = [privateRuntime];
    } else artifacts = await bindQualificationCandidateInputs(spec, checkout);
    const runtimeOptions = { cwd: checkout, timeout: 120_000 };
    const npmVersion = (await command(process.execPath, [npmEntrypoint(process.env), '--version'], runtimeOptions)).stdout.trim();
    const java = await command(spec.java.executable, ['-version'], runtimeOptions);
    const version = `${java.stderr}\n${java.stdout}`.match(/(?:java|openjdk) version "([^"]+)"/)?.[1];
    if (version !== spec.java.version) throw new Error('Qualification Java version mismatch');
    proof = await preflightInstallerQualification({ root, installation: spec.installation, protectedInstallation: spec.protectedInstallation,
      evidenceRoot: spec.evidenceRoot, scratchRoot: spec.scratchRoot, expectedEnvironment, environment,
      runtime: { nodeVersion: process.versions.node, abi: process.versions.modules, npmVersion, sha256: privateRuntime.sha256 },
      expectedRuntime, artifacts, java: { executable: spec.java.executable, version },
      minimumFreeBytes: spec.minimumFreeBytes, previousActorsClosed: !existsSync(activeLease),
      ...(expectedEnvironment.platform === 'darwin' && expectedEnvironment.profile === 'slow-vm' ? {
        usbMacosTiming: { ...spec.supervisor, coordinator: selection.budgets, concurrency: selection.concurrency,
          remainingMs: Math.floor(spec.supervisor.supervisorMs - (performance.now() - startedAt)) },
      } : {}),
    });
    const reportPath = join(proof.evidenceDirectory, 'phase.json');
    if (existsSync(reportPath)) throw new Error('Qualification phase evidence already exists');
    hostBefore = proof.hostBefore;
    if (proof.timing && selection.budgets.runMs + selection.budgets.cleanupMs + 8 * 60_000 > proof.timing.remainingMs) {
      throw new Error('Qualification work and cleanup do not fit the remaining supervisor allowance');
    }
    scratch = proof.scratchDirectory;
    const owned = createRun(checkout, { selectedFiles: selection.files, budgets: selection.budgets });
    run = { ...owned, environment: () => {
      const environment = owned.environment();
      delete environment.INSRC_INSTALLATION_ID;
      delete environment.INSRC_QUALIFICATION_HOST_MODE;
      return { ...environment, INSRC_BUILD_CONFIRM_CLOSURE: '1', INSRC_HOME: proof.home, TMPDIR: scratch,
        ...(spec.mode ? { INSRC_QUALIFICATION_HOST_MODE: spec.mode } : {}) };
    } };
    status = await withQualificationDeadline(clock => withRun(run, async scope => {
      clock.attach(scope);
      clock.check();
      try {
        if (fixture && ['utm', 'orbstack'].includes(environment.virtualization)) {
          scratch = await mkdtemp(join(scratch, 'q-'));
          disposableWorkspaces.push(await captureQualificationWorkspace(scratch, 'fixture-scratch'));
          let createdHome = true;
          try {
            await mkdir(proof.home, { mode: 0o700 });
          } catch (error) {
            if (error.code !== 'EEXIST' && error.code !== 'ENOENT') throw error;
            createdHome = false;
          }
          if (createdHome) disposableWorkspaces.push(await captureQualificationWorkspace(proof.home, 'fixture-home'));
        }
        return await runHarness(checkout, selection, { ownedRun: run, ownedScope: scope });
      } finally { clock.finishWork(); }
    }), { budgetMs: selection.budgets.runMs });
    if (lifecycle && status.results.length) {
      const { parseTapRun, resultOfTitle } = await import(pathToFileURL(join(checkout, 'out/daemon/steps/build-step/tap-results.js')).href);
      const observations = new Map();
      for (const result of status.results) {
        const log = await realpath(resolve(checkout, result.log));
        if (dirname(log) !== run.workspace) throw new Error('Lifecycle case log escaped the retained coordinator workspace');
        lifecycleLogs.add(basename(log));
        const tap = parseTapRun(await readFile(log, 'utf8'));
        observations.set(result.file, { tap, result });
      }
      for (const row of lifecycle) {
        if (row.status !== 'selected') continue;
        row.cases = row.cases.map(test => {
          const observation = observations.get(test.file);
          const complete = observation?.result.code === 0 && !observation.result.coverageIncomplete
            && !observation.result.timedOut && !observation.result.interrupted && !observation.result.unconfirmed;
          return { ...test, result: observation ? resultOfTitle(observation.tap, test.title) : 'not found', fileComplete: complete,
            ...(observation && { log: basename(observation.result.log) }) };
        });
        row.fixtureResult = row.cases.every(test => test.result === 'pass' && test.fileComplete) ? 'pass' : 'fail';
      }
      if (lifecycle.some(row => row.fixtureResult === 'fail')) status.code = 1;
    }
    return status;
  } finally {
    if (proof && hostBefore) {
      const hostAfter = await snapshotQualificationHost(spec.protectedInstallation);
      const cleanupPath = run && join(run.workspace, 'cleanup.json');
      const cleanup = cleanupPath && existsSync(cleanupPath) ? JSON.parse(await readFile(cleanupPath, 'utf8')) : null;
      const evidence = [];
      const fixtureLogs = fixture ? (status?.results ?? []).map(result => basename(result.log)) : [];
      const names = new Set(['results.json', 'prepared.json', 'cleanup.json', 'child-results.jsonl', ...lifecycleLogs, ...fixtureLogs]);
      for (const name of names) {
        const source = run && join(run.workspace, name);
        if (source && existsSync(source)) {
          await copyFile(source, join(proof.evidenceDirectory, name), constants.COPYFILE_EXCL);
          evidence.push(await describeQualificationEvidence(proof.evidenceDirectory, name));
        }
      }
      const scope = environment.virtualization === 'host' ? 'host-smoke' : fixture ? 'guest-fixture' : 'guest-phase';
      const report = { schemaVersion: 1, scope, admission: proof, candidate: expectedCandidate, hostSentinel: { before: hostBefore, after: hostAfter },
        elapsedMs: Math.round(performance.now() - startedAt),
        ...(fixture && { fixtureSource: spec.fixtureSource, executableSha256: spec.executableSha256 }),
        ...(disposableWorkspaces.length && { disposableWorkspaces }),
        runId: run?.runId, copyFrom: run?.workspace, resultCode: status?.code ?? 1, cleanup, evidence,
        ...(lifecycle && { lifecycleFixtures: lifecycle }) };
      await writeFile(join(proof.evidenceDirectory, 'phase.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      if (hostBefore !== hostAfter || cleanup?.confirmedClosed !== true || cleanup.closureMode !== 'owned-groups'
        || cleanup.cancellationErrors.length || cleanup.evidenceErrors.length || existsSync(activeLease)) {
        throw new Error('Qualification phase has changed host state or unconfirmed owned cleanup');
      }
    }
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const hostSmoke = process.argv[2] === '--desktop-host-smoke';
    const config = JSON.parse(await readFile(process.argv[hostSmoke ? 3 : 2], 'utf8'));
    if (hostSmoke) {
      const { runExactInstallerHostSmoke } = await import('./run-exact-installer-qualification.mjs');
      process.exitCode = (await runExactInstallerHostSmoke(config, observeQualificationEnvironment)).code;
    } else process.exitCode = (await runInstallerQualificationPhase(config)).code;
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

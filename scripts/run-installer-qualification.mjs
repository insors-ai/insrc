import '../src/installer/qualification-time-budgets.mjs';
import { execFile } from 'node:child_process';
import { constants, existsSync } from 'node:fs';
import { copyFile, readFile, realpath, statfs, writeFile } from 'node:fs/promises';
import { machine, release } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { operationTimeBudgets } from '../src/installer/operation-time-budgets.mjs';
import { createRun } from './test-harness/context.mjs';
import { npmEntrypoint } from './test-harness/build.mjs';
import { withRun } from './test-harness/process.mjs';
import { parseArgs, runHarness } from './test-harness/run.mjs';
import { withQualificationDeadline } from './qualification-containment.mjs';
import { describeQualificationEvidence } from './installer-qualification-evidence.mjs';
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
  const dev = candidate.dev;
  if (!dev || typeof dev.branch !== 'string' || !dev.branch.trim()) {
    throw new Error('Exact dev candidate identity requires a named branch');
  }
  for (const commit of [dev.predecessorCommit, dev.sourceCommit]) {
    if (!/^[a-f0-9]{40,64}$/.test(commit)) throw new Error('Expected a full dev commit ID');
    const resolved = (await command('git', ['rev-parse', '--verify', `${commit}^{commit}`], { cwd: checkout, timeout: 30_000 })).stdout.trim();
    if (resolved !== commit) throw new Error('Dev candidate commit identity mismatch');
  }
  const current = (await command('git', ['rev-parse', 'HEAD'], { cwd: checkout, timeout: 30_000 })).stdout.trim();
  if (current !== dev.sourceCommit) throw new Error('Qualification checkout is not at the selected candidate commit');
  const branch = (await command('git', ['branch', '--show-current'], { cwd: checkout, timeout: 30_000 })).stdout.trim();
  if (!branch || branch !== dev.branch) throw new Error('Qualification checkout is not on the selected dev branch');
  const origin = (await command('git', ['remote', 'get-url', 'origin'], { cwd: checkout, timeout: 30_000 })).stdout.trim();
  if (origin !== dev.repository) throw new Error('Qualification checkout remote identity mismatch');
  return filesToVerify;
}

/** Run one selected, owned guest phase and retain verifiable admission and cleanup evidence. */
export async function runInstallerQualificationPhase(spec) {
  const startedAt = performance.now();
  const checkout = await realpath(spec.checkout);
  const root = await realpath(spec.root);
  const selection = parseArgs(checkout, spec.args);
  const { expectedEnvironment, expectedCandidate } = spec;
  const environment = await observeQualificationEnvironment(root, expectedEnvironment);
  if (environment.translation !== 'native') throw new Error('Translated execution cannot qualify a native release');
  const activeLease = join(checkout, '.insrc/tmp/test-harness/active');
  if (existsSync(activeLease)) throw new Error('Qualification checkout already has a retained coordinator');
  let hostBefore, proof, run, status;
  try {
    const artifacts = await bindQualificationCandidateInputs(spec, checkout);
    const runtimeOptions = { cwd: checkout, timeout: 120_000 };
    const npmVersion = (await command(process.execPath, [npmEntrypoint(process.env), '--version'], runtimeOptions)).stdout.trim();
    const java = await command(spec.java.executable, ['-version'], runtimeOptions);
    const version = `${java.stderr}\n${java.stdout}`.match(/(?:java|openjdk) version "([^"]+)"/)?.[1];
    if (version !== spec.java.version) throw new Error('Qualification Java version mismatch');
    proof = await preflightInstallerQualification({ root, installation: spec.installation, protectedInstallation: spec.protectedInstallation,
      evidenceRoot: spec.evidenceRoot, scratchRoot: spec.scratchRoot, expectedEnvironment, environment,
      runtime: { nodeVersion: process.versions.node, abi: process.versions.modules, npmVersion, sha256: spec.files.privateRuntime.sha256 },
      expectedRuntime: expectedCandidate.runtime, artifacts, java: { executable: spec.java.executable, version },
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
    const owned = createRun(checkout, { selectedFiles: selection.files, budgets: selection.budgets });
    run = { ...owned, environment: () => {
      const environment = owned.environment();
      delete environment.INSRC_INSTALLATION_ID;
      delete environment.INSRC_QUALIFICATION_HOST_MODE;
      return { ...environment, INSRC_BUILD_CONFIRM_CLOSURE: '1', INSRC_HOME: proof.home, TMPDIR: proof.scratchDirectory,
        ...(spec.mode ? { INSRC_QUALIFICATION_HOST_MODE: spec.mode } : {}) };
    } };
    status = await withQualificationDeadline(clock => withRun(run, async scope => {
      clock.attach(scope);
      clock.check();
      try { return await runHarness(checkout, selection, { ownedRun: run, ownedScope: scope }); }
      finally { clock.finishWork(); }
    }), { budgetMs: selection.budgets.runMs });
    return status;
  } finally {
    if (proof && hostBefore) {
      const hostAfter = await snapshotQualificationHost(spec.protectedInstallation);
      const cleanupPath = run && join(run.workspace, 'cleanup.json');
      const cleanup = cleanupPath && existsSync(cleanupPath) ? JSON.parse(await readFile(cleanupPath, 'utf8')) : null;
      const evidence = [];
      for (const name of ['results.json', 'prepared.json', 'cleanup.json', 'child-results.jsonl']) {
        const source = run && join(run.workspace, name);
        if (source && existsSync(source)) {
          await copyFile(source, join(proof.evidenceDirectory, name), constants.COPYFILE_EXCL);
          evidence.push(await describeQualificationEvidence(proof.evidenceDirectory, name));
        }
      }
      const scope = environment.virtualization === 'host' ? 'host-smoke' : 'guest-phase';
      const report = { schemaVersion: 1, scope, admission: proof, candidate: expectedCandidate, hostSentinel: { before: hostBefore, after: hostAfter },
        runId: run?.runId, copyFrom: run?.workspace, resultCode: status?.code ?? 1, cleanup, evidence };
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
    const config = JSON.parse(await readFile(process.argv[2], 'utf8'));
    process.exitCode = (await runInstallerQualificationPhase(config)).code;
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

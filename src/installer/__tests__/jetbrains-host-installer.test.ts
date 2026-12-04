import assert from 'node:assert/strict';
import { once } from 'node:events';
import { copyFileSync, existsSync, globSync, mkdirSync, readFileSync, readdirSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { verifyJetBrainsInstallerZip } from '../../../jetbrains-plugin/scripts/installer-package.js';
import { installerFixtureWaits, installerHostModes } from '../../../scripts/installer-qualification-timing.mjs';
import type { Delivery } from '../contracts.js';
import { probeDataLease } from '../daemon-data-lease.js';
import { InstallerManager } from '../manager.js';
import { observeInstallation } from '../manager-observation.js';
import { productionPeers } from '../production-peers.js';
import { digest } from '../release-descriptor.js';
import { bundleDesktopFixtureControls, runDesktopFixtureProcess, stageDesktopFixtureAssets } from './_desktop-installer-fixture.js';
import { prepareFixtureRelease } from './_installed-migration-fixture.js';
import { ollamaFixture } from './_ollama-fixture.js';

const slowTiming = installerFixtureWaits();

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const plugin = join(repo, 'jetbrains-plugin');

function host() {
  if (process.platform !== 'darwin' && (process.platform !== 'linux' || !process.env['DISPLAY'])) return undefined;
  const roots = process.env['INSRC_JETBRAINS_TEST_HOME'] ? [process.env['INSRC_JETBRAINS_TEST_HOME']] :
    globSync('.gradle/caches/*/transforms/*/transformed/ideaIC-2024.2*', { cwd: homedir() }).map(path => join(homedir(), path));
  for (const root of roots.flatMap(path => [path, join(path, 'Contents')])) {
    const product = ['Resources/product-info.json', 'product-info.json'].map(path => join(root, path)).find(existsSync);
    if (!product) continue;
    const metadata = JSON.parse(readFileSync(product, 'utf8')) as { version: string; buildNumber: string; launch: Array<{
      arch: string; javaExecutablePath: string; vmOptionsFilePath: string; bootClassPathJarNames: string[];
      additionalJvmArguments: string[]; mainClass: string;
    }> };
    const launch = metadata.launch.find(entry => entry.arch === (process.arch === 'arm64' ? 'aarch64' : 'amd64'));
    if (!launch) continue;
    const executable = resolve(dirname(product), launch.javaExecutablePath);
    const config = resolve(dirname(product), launch.vmOptionsFilePath);
    const args = launch.additionalJvmArguments.map(value =>
      value.replaceAll('$APP_PACKAGE/Contents', root).replaceAll('$APP_PACKAGE', root).replaceAll('$IDE_HOME', root));
    const boot = ['-classpath', launch.bootClassPathJarNames.map(name => join(root, 'lib', name)).join(delimiter), launch.mainClass];
    if (existsSync(executable) && existsSync(config)) return { executable, config, args, boot, root, version: metadata.version, build: metadata.buildNumber };
  }
  return undefined;
}

const adapt = {
  application: (source: string) => source.replace("import { writeFileSync }", "import { appendFileSync, existsSync, writeFileSync }")
    .replace("import { join } from 'node:path';", "import { join } from 'node:path';\nimport { qualifiedImmediateExit } from '../installer/native.js';")
    .replace("import { IpcServer }", "import { directDispatch, IpcServer }")
    .replace('  const shutdown = applicationShutdownControl(boot, () => lease.closeResources(async () => {', `
      const shutdown = applicationShutdownControl(boot, async () => {
        while (existsSync(join(location.home, 'vscode-fixture-hold-drain')) &&
          !existsSync(join(location.home, 'vscode-fixture-release-drain'))) await new Promise(resolve => setTimeout(resolve, 25));
        await lease.closeResources(async () => {`)
    .replace('  }));', '    });\n  }, undefined, qualifiedImmediateExit());')
    .replace('new IpcServer(() => () => {},', `new IpcServer(directDispatch({ 'daemon.status': async () => {
      appendFileSync(join(location.home, 'jetbrains-managed-gateway'), 'status\\n'); return { running: true };
    }, 'repo.list': async () => [] }),`),
  tui: (source: string) => source.replace('import { writeFileSync }', 'import { fstatSync, writeFileSync }')
    .replace("  writeFileSync(join(home, 'tui-started'),", "  process.stdout.write('Insrc fixture TUI ready\\n');\n  writeFileSync(join(home, 'tui-started'),")
    .replace('node: process.execPath,', 'node: process.execPath, tty: process.stdin.isTTY, device: fstatSync(0).rdev,'),
};

const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";

async function scenario(ide: NonNullable<ReturnType<typeof host>>, mode: Delivery['mode']) {
  const runtimeSeedHome = process.platform === 'linux' ? process.env['INSRC_JETBRAINS_TEST_RUNTIME_HOME'] : undefined;
  const f = await ollamaFixture('jetbrains-fixture', { prefix: 'ijh-', runtimeSeedHome });
  const { root, home, target, location } = f;
  const parked = join(root, 'parked-home');
  const disposableUser = join(root, 'user');
  const legacyAddress = join(disposableUser, '.insrc/daemon.sock');
  const project = join(root, "Installer Fixture ' Ω");
  let legacyReads = 0;
  const legacy = createServer(socket => {
    socket.setTimeout(4_000, () => socket.destroy());
    socket.once('data', chunk => {
      legacyReads++;
      const request = JSON.parse(chunk.toString());
      socket.end(JSON.stringify({ id: request.id, result: { running: true, stale: true } }) + '\n');
    });
  });
  let scenarioFailure: unknown;
  try {
    f.server.listen(f.port, '127.0.0.1');
    await once(f.server, 'listening');
    mkdirSync(dirname(legacyAddress), { recursive: true });
    legacy.listen(legacyAddress);
    await once(legacy, 'listening');
    mkdirSync(join(project, '.idea'), { recursive: true });
    await bundleDesktopFixtureControls(f);
    const native = readFileSync(join(repo, 'out/installer/native/control.node'));
    const { assetsPath, target: platform } = await stageDesktopFixtureAssets(f, native, script => {
      assert.ok(script.startsWith('#!/bin/sh\n'));
      // Keep preverified runtime and payload inputs outside the missing home until the native shell starts the invocation.
      return script.replace('#!/bin/sh\n', `#!/bin/sh\nif [ "\${1-}" != --inspect ] && [ -d ${quote(parked)} ]; then /bin/mv ${quote(parked)} ${quote(home)} || exit 95; fi\n`);
    });
    const buildEnv = { ...process.env, PATH: [dirname(process.execPath), process.env['PATH']].filter(Boolean).join(delimiter),
      INSRC_INSTALLER_ASSETS: assetsPath, INSRC_INSTALLER_TARGET: platform };
    const fixtureSdk = process.platform === 'linux' ? [`-PinsrcInstallerHostSdk=${ide.root}`] : [];
    const version = /^pluginVersion\s*=\s*(\d+\.\d+\.\d+)\s*$/m.exec(readFileSync(join(plugin, 'gradle.properties'), 'utf8'))?.[1];
    assert.ok(version, 'Expected the current plugin version');
    const [major, minor, patch] = version.split('.').map(Number);
    assert.ok(patch !== undefined);
    const updatedVersion = `${major}.${minor}.${patch + 1}`;
    async function buildArchive(packageVersion: string, buildDriver: boolean) {
      const built = await runDesktopFixtureProcess(f, join(plugin, 'gradlew'), ['--offline', '--no-daemon', '--console=plain',
        ...fixtureSdk, `-PpluginVersion=${packageVersion}`, 'buildPlugin', ...(buildDriver ? ['installerHostDriverJar'] : [])],
        plugin, buildEnv, slowTiming?.readinessMs ?? 240_000);
      assert.deepEqual(built.status, [0, null], built.log);
      const distributions = join(plugin, 'build/distributions');
      const archives = readdirSync(distributions).filter(name => name.endsWith(`-${packageVersion}.zip`));
      assert.equal(archives.length, 1, `Expected one plugin ZIP for ${packageVersion}, found ${archives.join(', ')}`);
      const archive = join(root, archives[0]!);
      copyFileSync(join(distributions, archives[0]!), archive);
      await verifyJetBrainsInstallerZip(archive, assetsPath, platform);
      return { version: packageVersion, archive, sha256: digest(readFileSync(archive)) };
    }
    const originalPackage = await buildArchive(version, true);
    const updatedPackage = await buildArchive(updatedVersion, false);
    assert.notEqual(originalPackage.sha256, updatedPackage.sha256);
    const scriptSha256 = digest(readFileSync(join(assetsPath, 'install.sh')));
    const plugins = join(root, 'plugins');
    async function unpackArchive(archive: string, destination: string) {
      mkdirSync(destination);
      const unpacked = await runDesktopFixtureProcess(f, 'unzip', ['-q', archive, '-d', destination], root, buildEnv, slowTiming?.storeMs ?? 20_000);
      assert.deepEqual(unpacked.status, [0, null], unpacked.log);
      const names = readdirSync(destination);
      assert.equal(names.length, 1, 'One plugin directory expected');
      return join(destination, names[0]!);
    }
    const originalPlugin = await unpackArchive(originalPackage.archive, plugins);
    const updatedPlugin = await unpackArchive(updatedPackage.archive, join(root, 'plugin-update'));
    const driver = join(plugins, 'insrc-installer-host-driver', 'lib');
    mkdirSync(driver, { recursive: true });
    copyFileSync(join(plugin, 'build/installer-host/insrc-installer-host-driver.jar'), join(driver, 'driver.jar'));

    const dependencies = join(home, 'node_modules');
    symlinkSync(join(repo, 'node_modules'), dependencies, 'junction');
    f.capture.allowFixtureSymlink(dependencies);
    const delivery: Delivery = mode === 'bundle' ? { mode, repository: 'insors-ai/insrc', channel: 'stable' }
      : { mode, repository: join(root, 'fixture-source'), branch: 'installer' };
    const initial = await prepareFixtureRelease(f, delivery, 'a', undefined, adapt);
    const declined = await prepareFixtureRelease(f, delivery, 'b', initial.candidate.releaseId, adapt);
    const candidate = await prepareFixtureRelease(f, delivery, 'c', initial.candidate.releaseId, adapt);
    writeFileSync(join(home, 'vscode-fixture-offer.json'), JSON.stringify(initial.offer));
    writeFileSync(join(root, 'declined-offer.json'), JSON.stringify(declined.offer));
    writeFileSync(join(root, 'next-offer.json'), JSON.stringify(candidate.offer));
    if (mode === 'dev') writeFileSync(join(home, 'install/vscode-fixture-interrupt-dependencies'), 'interrupt once');
    renameSync(home, parked);
    const javaTemp = join(root, 'java-tmp');
    mkdirSync(javaTemp);
    const fixtureOptions = [
      `-Didea.home.path=${ide.root}`,
      `-Djava.io.tmpdir=${javaTemp}`,
      `-Duser.home=${disposableUser}`, `-Didea.config.path=${join(root, 'config')}`, `-Didea.system.path=${join(root, 'system')}`,
      `-Didea.plugins.path=${plugins}`, `-Didea.log.path=${join(root, 'log')}`, '-Didea.trust.all.projects=true',
      '-Dide.no.platform.update=true', '-Didea.initially.ask.config=never', '-Djb.consents.confirmation.enabled=false',
      '-Dide.mac.message.dialogs.as.sheets=false',
    ];
    if (process.platform === 'linux') {
      mkdirSync(join(disposableUser, '.config', 'JetBrains'), { recursive: true });
      // The SDK recognizes version 999.999 as a synthetic, preaccepted test document.
      fixtureOptions.push('-Djb.privacy.policy.text=<!--999.999-->Disposable installer test profile');
    }
    const vmOptions = readFileSync(ide.config, 'utf8').split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
    const specFile = join(root, 'scenario.json');
    const immediateCapability = target.os === 'darwin' && target.arch === 'arm64';
    const spec = { project, parked, mode, previous: initial.candidate.releaseId, candidate: candidate.candidate.releaseId,
      declinedCandidate: declined.candidate.releaseId, scriptSha256, endpoint: location.daemonEndpoint.address,
      immediateCapability, immediate: immediateCapability && mode === 'bundle',
      ...(slowTiming ? { readinessMs: slowTiming.readinessMs } : {}),
      deliveryAnswers: [mode, delivery.repository, delivery.mode === 'bundle' ? delivery.channel : delivery.branch] };
    const env = { ...buildEnv, NODE_OPTIONS: undefined, NODE_PATH: undefined, INSRC_HOME: home,
      INSRC_INSTALLATION_ID: location.installationId, INSRC_JETBRAINS_HOST_SCENARIO: specFile };
    const run = async (phase: 'install' | 'upgrade' | 'reopened', packageVersion: string, extra: Record<string, unknown> = {}) => {
      writeFileSync(specFile, JSON.stringify({ ...spec, ...extra, phase, packageVersion }));
      const resultPath = join(root, `jetbrains-${phase}-result.json`);
      const result = await runDesktopFixtureProcess(f, ide.executable,
        [...vmOptions, ...ide.args, ...fixtureOptions, ...ide.boot, project], root, env,
        slowTiming ? 20 * 60_000 : 300_000,
        { reconcileOwnerAfterExit: true }).catch(error => {
        const progress = join(root, 'jetbrains-host-progress');
        throw new Error(`${String(error)}\n${existsSync(progress) ? readFileSync(progress, 'utf8') : 'The fixture driver did not start.'}`, { cause: error });
      });
      const reportText = existsSync(resultPath) ? readFileSync(resultPath, 'utf8') : result.log;
      assert.deepEqual(result.status, [0, null], reportText);
      assert.ok(existsSync(resultPath), `The fixture driver did not write ${phase} evidence. ${result.log}`);
      const report = JSON.parse(reportText) as { ok: boolean; evidence?: Record<string, unknown>; error?: string };
      assert.equal(report.ok, true, report.error);
      assert.ok(report.evidence);
      assert.equal(report.evidence['packageVersion'], packageVersion);
      assert.equal(report.evidence['scriptSha256'], scriptSha256);
      assert.equal(report.evidence['endpoint'], location.daemonEndpoint.address);
      return report.evidence;
    };
    const installation = await run('install', originalPackage.version);
    assert.equal(installation['projectClosed'], true);
    const peers = productionPeers(target, location, f.options.runtime);
    const manager = new InstallerManager(location, target, peers);
    assert.equal((await observeInstallation(manager)).active?.operationId, installation['restart']);
    writeFileSync(join(home, 'vscode-fixture-release-drain'), 'release');
    let restarted = false;
    const restartDeadline = performance.now() + (slowTiming?.readinessMs ?? 120_000);
    while (performance.now() < restartDeadline) {
      const observed = await observeInstallation(manager);
      if (observed.status === 'ready' && observed.last?.operationId === installation['restart']) { restarted = true; break; }
      assert.notEqual(observed.status, 'blocked', 'The admitted restart lost its owner after IDE exit');
      await delay(1_000);
    }
    assert.ok(restarted, 'The admitted restart must finish after the IDE exits');
    renameSync(join(home, 'vscode-fixture-offer.json'), join(root, 'initial-offer.json'));
    renameSync(originalPlugin, join(root, 'original-plugin'));
    renameSync(updatedPlugin, join(plugins, basename(updatedPlugin)));
    const upgrade = await run('upgrade', updatedPackage.version, installation);
    assert.equal(upgrade['reloadedRestart'], installation['restart']);
    assert.equal(upgrade['declinedRelease'], initial.candidate.releaseId);
    const reopened = await run('reopened', updatedPackage.version, upgrade);
    assert.equal(reopened['retainedDiagnostic'], upgrade['blockedDiagnostic']);
    assert.equal(reopened['migrationRetry'], upgrade['blockedUpgrade']);
    assert.equal(reopened['immediate'], spec.immediate);
    assert.equal(reopened['immediateProofAvailable'], spec.immediateCapability);
    assert.ok(readFileSync(join(home, 'jetbrains-managed-gateway'), 'utf8').includes('status'));
    assert.equal(legacyReads, 0, 'An alternate managed home must never use the reachable default fixture');
    assert.ok(['absent', 'released'].includes(probeDataLease(location)));
    return { ...installation, ...upgrade, ...reopened, platform, ideVersion: ide.version, ideBuild: ide.build,
      originalPackage: { version, sha256: originalPackage.sha256 }, updatedPackage: { version: updatedVersion, sha256: updatedPackage.sha256 } };
  } catch (error) {
    scenarioFailure = error;
    f.capture.retain(error);
    throw error;
  } finally {
    try {
      if (existsSync(parked) && !existsSync(home)) renameSync(parked, home);
      if (existsSync(join(home, 'vscode-fixture-hold-drain'))) writeFileSync(join(home, 'vscode-fixture-release-drain'), 'release');
      const peers = productionPeers(target, location, f.options.runtime);
      const observed = await peers.lifecycle!.observe(location);
      if (observed.state === 'present') {
        const stopped = await new InstallerManager(location, target, peers).execute({
          protocolVersion: 1, installationId: location.installationId, operationId: 'jetbrains-fixture-cleanup', action: 'stop',
        });
        assert.equal(stopped.state.phase, 'stopped', stopped.state.message);
      }
      assert.ok(['absent', 'released'].includes(probeDataLease(location)), 'Retain any installation whose owner has not exited');
    } catch (error) { f.capture.retain(error); throw error; }
    finally {
      if (legacy.listening) await new Promise<void>((resolve, reject) => legacy.close(error => error ? reject(error) : resolve()));
      try { await f.cleanup(); }
      catch (cleanup) {
        if (scenarioFailure !== undefined) throw new AggregateError([scenarioFailure, cleanup], `${String(scenarioFailure)}\n${String(cleanup)}`);
        throw cleanup;
      }
    }
  }
}

const ide = host();
// Linux VM storage can spend more than 12 minutes in fixture staging and packaging.
const scenarioTimeoutMs = slowTiming?.scenarioMs ?? (process.platform === 'linux' ? 1_800_000 : 720_000);
for (const mode of installerHostModes()) test(`packaged JetBrains ${mode} host uses the native terminal and reconciles the installed owner`, {
  skip: !ide && 'requires a local IntelliJ IDEA 2024.2 host and graphical session', timeout: scenarioTimeoutMs,
}, async t => {
  assert.ok(ide);
  const evidence = await scenario(ide, mode);
  assert.equal(evidence.sameTerminalTui, true);
  assert.equal(evidence.shellRetained, true);
  assert.equal(evidence.reconnected, true);
  assert.equal(evidence.visibleTui, 'Insrc fixture TUI ready');
  assert.notEqual(evidence.originalPackage.sha256, evidence.updatedPackage.sha256);
  assert.match(String(evidence.retainedDiagnostic), /migration-hook-failed.*Hook graph-format@1 \(run\)/);
  t.diagnostic(`Closed the disposable IDE profiles and daemon leases. ${JSON.stringify(evidence)}`);
});

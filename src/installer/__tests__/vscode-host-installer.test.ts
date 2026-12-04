import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { bundle as bundleExtension } from '../../../vscode-plugin/esbuild.mjs';
import { stageVsCodeInstallerAssets, verifyVsCodeInstallerVsix } from '../../../vscode-plugin/scripts/installer-package.js';
import { readInstallerAssets, verifyInstallerAssets } from '../../../vscode-plugin/src/installer-assets.js';
import { installerFixtureWaits, installerHostModes } from '../../../scripts/installer-qualification-timing.mjs';
import type { HostScenario } from '../../../vscode-plugin/src/__tests__/fixtures/installer-host-test.js';
import type { Delivery } from '../contracts.js';
import { probeDataLease } from '../daemon-data-lease.js';
import { InstallerManager } from '../manager.js';
import { productionPeers } from '../production-peers.js';
import { digest } from '../release-descriptor.js';
import { prepareFixtureRelease } from './_installed-migration-fixture.js';
import { ollamaFixture } from './_ollama-fixture.js';
import { bundleDesktopFixtureControls, runDesktopFixtureProcess, stageDesktopFixtureAssets } from './_desktop-installer-fixture.js';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const plugin = join(repo, 'vscode-plugin');
const native = readFileSync(join(repo, 'out/installer/native/control.node'));
const slowTiming = installerFixtureWaits();
type Fixture = Awaited<ReturnType<typeof ollamaFixture>>;

function editor(): { main: string; cli: string } | undefined {
  const executable = process.env['INSRC_VSCODE_TEST_EXECUTABLE'];
  if (process.platform === 'darwin') {
    const main = executable ?? '/Applications/Visual Studio Code.app/Contents/MacOS/Code';
    const cli = join(dirname(dirname(main)), 'Resources/app/bin/code');
    return existsSync(main) && existsSync(cli) ? { main, cli } : undefined;
  }
  return process.platform === 'linux' && executable && existsSync(executable)
    ? { main: executable, cli: executable } : undefined;
}

async function stage(f: Fixture, env: NodeJS.ProcessEnv) {
  const { assetsPath, target } = await stageDesktopFixtureAssets(f, native);
  const extension = join(f.root, 'vsix-source');
  mkdirSync(join(extension, 'assets'), { recursive: true });
  const packageJson = JSON.parse(readFileSync(join(plugin, 'package.json'), 'utf8'));
  // The isolated build already bundles and stages the exact bytes below.
  // Avoid running the checkout prepublish hook from the disposable directory.
  delete packageJson.scripts['vscode:prepublish'];
  for (const name of ['LICENSE', 'icon.png', 'README.md']) copyFileSync(join(plugin, name), join(extension, name));
  copyFileSync(join(repo, 'src/prompts/steering-block.md'), join(extension, 'assets', 'steering-block.md'));
  await bundleExtension(join(extension, 'out'));
  stageVsCodeInstallerAssets(extension, assetsPath, target);
  const asset = verifyInstallerAssets(readInstallerAssets(assetsPath), target);
  const version = String(packageJson.version);
  const [major, minor, patch] = version.split('.').map(Number);
  assert.ok(/^\d+\.\d+\.\d+$/.test(version) && patch !== undefined);
  async function pack(packageVersion: string) {
    writeFileSync(join(extension, 'package.json'), JSON.stringify({ ...packageJson, version: packageVersion }));
    const vsix = join(f.root, `insrc-host-fixture-${packageVersion}.vsix`);
    const packaged = await runDesktopFixtureProcess(f, 'npm', ['--offline', 'exec', '--yes', '--package=@vscode/vsce@3.2.1', '--',
      'vsce', 'package', '--no-dependencies', '--target', target, '--out', vsix], extension, env, slowTiming?.readinessMs ?? 40_000);
    assert.deepEqual(packaged.status, [0, null], packaged.log);
    await verifyVsCodeInstallerVsix(vsix, assetsPath, target);
    return { vsix, version: packageVersion, sha256: digest(readFileSync(vsix)) };
  }
  return { original: await pack(version), updated: await pack(`${major}.${minor}.${patch + 1}`), scriptSha256: asset.scriptSha256 };
}

async function runScenario(mode: Delivery['mode'], code: NonNullable<ReturnType<typeof editor>>) {
  const f = await ollamaFixture('fixture', { prefix: 'ivh-' });
  const { home, root, target, location } = f;
  const parked = join(root, 'prepared-home');
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: undefined, VSCODE_IPC_HOOK_CLI: undefined,
    NODE_OPTIONS: undefined, NODE_PATH: undefined, INSRC_HOME: join(root, 'packaged-extension-sandbox'),
    INSRC_INSTALLATION_ID: 'packaged-fixture' };
  let restart: ReturnType<InstallerManager['execute']> | undefined;
  try {
    f.server.listen(f.port, '127.0.0.1');
    await once(f.server, 'listening');
    await bundleDesktopFixtureControls(f);
    const packages = await stage(f, env);
    const dependencies = join(home, 'node_modules');
    symlinkSync(join(repo, 'node_modules'), dependencies, 'junction');
    f.capture.allowFixtureSymlink(dependencies);
    const delivery: Delivery = mode === 'bundle' ? { mode, repository: 'insors-ai/insrc', channel: 'stable' }
      : { mode, repository: join(root, 'local-source'), branch: 'installer' };
    const adapt = {
      application: (source: string) => source.replace("import { writeFileSync }", "import { existsSync, writeFileSync }")
        .replace("import { join } from 'node:path';", "import { join } from 'node:path';\nimport { qualifiedImmediateExit } from '../installer/native.js';")
        .replace("  const shutdown = applicationShutdownControl(boot, () => lease.closeResources(async () => {", `
          const shutdown = applicationShutdownControl(boot, async () => {
            while (existsSync(join(location.home, 'vscode-fixture-hold-drain')) &&
              !existsSync(join(location.home, 'vscode-fixture-release-drain'))) await new Promise(resolve => setTimeout(resolve, 25));
            await lease.closeResources(async () => {`)
        .replace('  }));', '    });\n  }, undefined, qualifiedImmediateExit());'),
      tui: (source: string) => source.replace("import { writeFileSync }", "import { fstatSync, writeFileSync }")
        .replace("  writeFileSync(join(home, 'tui-started'),", "  process.stdout.write('Insrc fixture TUI ready for ' + state.snapshot.installation.activeReleaseId + '\\n');\n  writeFileSync(join(home, 'tui-started'),")
        .replace('node: process.execPath,', 'node: process.execPath, tty: process.stdin.isTTY, device: fstatSync(0).rdev,'),
    };
    const old = await prepareFixtureRelease(f, delivery, 'a', undefined, adapt);
    const next = await prepareFixtureRelease(f, delivery, 'b', old.candidate.releaseId, adapt);
    const scenario = { root, home, parked, installationId: location.installationId, delivery, restartId: randomUUID(),
      endpoint: location.daemonEndpoint.address, scriptSha256: packages.scriptSha256,
      ...(slowTiming ? { readinessMs: slowTiming.readinessMs } : {}),
      previous: { releaseId: old.candidate.releaseId, offer: old.offer },
      next: { releaseId: next.candidate.releaseId, offer: next.offer } };
    writeFileSync(join(home, 'vscode-fixture-offer.json'), JSON.stringify(old.offer));
    if (mode === 'dev') writeFileSync(join(home, 'install/vscode-fixture-interrupt-dependencies'), 'interrupt once');
    const scenarioPath = join(root, 'scenario.json');
    const profile = [`--user-data-dir=${join(root, 'user-data')}`, `--extensions-dir=${join(root, 'extensions')}`];
    async function installVsix(vsix: string) {
      const installed = await runDesktopFixtureProcess(f, code.cli, [...profile, '--install-extension', vsix, '--force'], root, env, slowTiming?.readinessMs ?? 45_000);
      assert.deepEqual(installed.status, [0, null], installed.log);
    }
    await installVsix(packages.original.vsix);
    const driver = join(root, 'driver');
    mkdirSync(driver);
    writeFileSync(join(driver, 'package.json'), JSON.stringify({ name: 'installer-host-test', publisher: 'insrc-fixture',
      version: '0.0.0', engines: { vscode: '^1.141.0' }, main: './main.cjs', enabledApiProposals: ['terminalDataWriteEvent'] }));
    writeFileSync(join(driver, 'main.cjs'), 'exports.activate = () => {};\n');
    const suite = join(driver, 'run.cjs');
    await build({ entryPoints: [join(plugin, 'src/__tests__/fixtures/installer-host-test.ts')], bundle: true,
      platform: 'node', format: 'cjs', external: ['vscode'], outfile: suite });
    // Start with a genuinely missing path. The harness supplies already
    // verified runtime and release bytes when the actual terminal is opened.
    renameSync(home, parked);
    async function runEditor(spec: HostScenario) {
      writeFileSync(scenarioPath, JSON.stringify(spec));
      const editorRun = await runDesktopFixtureProcess(f, code.main, [...profile, `--extensionDevelopmentPath=${driver}`, `--extensionTestsPath=${suite}`,
        '--enable-proposed-api', 'insrc-fixture.installer-host-test', '--disable-workspace-trust', '--disable-updates', '--skip-welcome', '--skip-release-notes'], root,
      { ...env, INSRC_VSCODE_HOST_SCENARIO: scenarioPath }, slowTiming ? 20 * 60_000 : 180_000,
      { reconcileOwnerAfterExit: true });
      const resultPath = join(root, `vscode-fixture-${spec.phase}-result.json`);
      const result = existsSync(resultPath) ? readFileSync(resultPath, 'utf8') : '';
      assert.deepEqual(editorRun.status, [0, null], result || editorRun.log);
      assert.ok(result, editorRun.log);
      const observed = JSON.parse(result) as { ok: boolean; editor: string; notes: string[]; previousInstance?: string;
        packageVersion: string; scriptPath: string; scriptSha256: string; endpoint: string; terminalDevice?: number; visibleTui?: string;
        restartAtClose?: { operationId: string; phase: string }; recoveredRestart?: { operationId: string; phase: string };
        declinedSelection?: { releaseId: string }; blockedMigration?: { operationId: string; errorCode: string };
        upgradeId?: string; diagnostic?: string; retryId?: string; restartedInstance?: string };
      assert.equal(observed.ok, true, result);
      assert.equal(observed.endpoint, location.daemonEndpoint.address);
      assert.equal(observed.packageVersion, spec.packageVersion);
      assert.equal(observed.scriptSha256, spec.scriptSha256);
      return observed;
    }

    let editorExited = false;
    const installed = runEditor({ ...scenario, phase: 'install', packageVersion: packages.original.version })
      .finally(() => { editorExited = true; });
    void installed.catch(() => {});
    while (!editorExited && !existsSync(join(home, 'vscode-fixture-close-request'))) await delay(100);
    if (editorExited) await installed;
    assert.equal(editorExited, false, 'The first host must close with an active restart');
    writeFileSync(join(home, 'vscode-fixture-hold-drain'), 'hold');
    const manager = new InstallerManager(location, target, productionPeers(target, location, f.options.runtime));
    restart = manager.execute({ protocolVersion: 1, installationId: location.installationId, operationId: scenario.restartId, action: 'restart' });
    void restart.catch(() => {});
    const first = await installed;
    assert.equal(first.restartAtClose?.operationId, scenario.restartId);
    const active = manager.inspect();
    assert.equal(active.kind, 'present');
    assert.ok(active.snapshot.operation);
    assert.equal(active.snapshot.operation.operationId, scenario.restartId, 'The exact restart owner survived host exit');
    assert.equal(active.snapshot.operation.phase, 'quiescing');
    assert.equal(probeDataLease(location), 'held');
    writeFileSync(join(home, 'vscode-fixture-release-drain'), 'release');
    assert.equal((await restart).state.phase, 'ready');
    rmSync(join(home, 'vscode-fixture-hold-drain'));
    rmSync(join(home, 'vscode-fixture-release-drain'));

    await installVsix(packages.updated.vsix);
    assert.ok(first.previousInstance);
    const updated = await runEditor({ ...scenario, phase: 'updated', packageVersion: packages.updated.version, previousInstance: first.previousInstance });
    assert.equal(updated.recoveredRestart?.operationId, scenario.restartId);
    assert.ok(updated.upgradeId && updated.restartedInstance);
    const reopened = await runEditor({ ...scenario, phase: 'reopened', packageVersion: packages.updated.version,
      blockedUpgradeId: updated.upgradeId, previousInstance: updated.restartedInstance });
    assert.equal(reopened.retryId, updated.upgradeId);
    assert.ok(['absent', 'released'].includes(probeDataLease(location)));
    return { editor: updated.editor, notes: [...first.notes, ...updated.notes, ...reopened.notes],
      package: { original: packages.original.sha256, updated: packages.updated.sha256 }, first, updated, reopened };
  } finally {
    try {
      if (existsSync(parked) && !existsSync(home)) renameSync(parked, home);
      if (existsSync(join(home, 'vscode-fixture-hold-drain'))) writeFileSync(join(home, 'vscode-fixture-release-drain'), 'release');
      await restart?.catch(() => {});
      const peers = productionPeers(target, location, f.options.runtime);
      const observed = await peers.lifecycle!.observe(location);
      if (observed.state === 'present') {
        const stopped = await new InstallerManager(location, target, peers).execute({
          protocolVersion: 1, installationId: location.installationId, operationId: 'fixture-cleanup', action: 'stop',
        });
        assert.equal(stopped.state.phase, 'stopped', stopped.state.message);
      }
      assert.ok(['absent', 'released'].includes(probeDataLease(location)), 'Refuse to dispose an active fixture installation');
    } catch (error) { f.capture.retain(error); throw error; }
    finally { await f.cleanup(); }
  }
}

const host = editor();
if (slowTiming || process.env['INSRC_QUALIFICATION_HOST_MODE']) {
  for (const mode of installerHostModes()) test(`packaged VS Code ${mode} host ${slowTiming ? 'on slow macOS' : 'on current target'}`, {
    skip: !host && 'requires a local VS Code host', timeout: slowTiming?.scenarioMs ?? 720_000,
  }, async t => {
    assert.ok(host);
    const result = await runScenario(mode, host);
    assert.match(result.notes[0]!, /exact owner readiness, reconnect and TUI in the original native terminal/);
    assert.match(result.notes[1]!, new RegExp(`verified ${mode} startup offer, dismissal, terminal revalidation and exact upgrade handoff`));
    assert.match(result.notes[2]!, mode === 'bundle' && process.arch === 'arm64'
      ? /native same-operation immediate shutdown/ : /graceful shutdown/);
    if (mode === 'dev') assert.match(result.notes[0]!, /explicit first-install cleanup and a fresh owner operation/);
    t.diagnostic(`Editor ${result.editor} on ${process.platform}-${process.arch}. Owned profile and daemon home closed. ${JSON.stringify(result)}`);
  });
} else test('VS Code installer host and packaged asset parity', { skip: !host && 'requires a local VS Code host' }, async t => {
  assert.ok(host);
  const bundle = await runScenario('bundle', host);
  await t.test('composed-host-vsix-install-to-ready-to-original-terminal-tui', () => {
    assert.match(bundle.notes[0]!, /exact owner readiness, reconnect and TUI in the original native terminal/);
  });
  const dev = await runScenario('dev', host);
  await t.test('composed-host-bundle-dev-startup-and-exact-upgrade-handoff', () => {
    for (const [mode, result] of [['bundle', bundle], ['dev', dev]] as const) {
      assert.match(result.notes[1]!, new RegExp(`verified ${mode} startup offer, dismissal, terminal revalidation and exact upgrade handoff`));
    }
  });
  await t.test('composed-host-migration-retry-and-platform-appropriate-stop', () => {
    assert.match(dev.notes[0]!, /explicit first-install cleanup and a fresh owner operation/);
    assert.match(dev.notes[2]!, /exact migration retry and graceful shutdown/);
    assert.match(bundle.notes[2]!, process.platform === 'darwin' && process.arch === 'arm64'
      ? /native same-operation immediate shutdown/ : /graceful shutdown/);
  });
  await t.test('shared-terminal-and-selected-endpoint', () => {
    for (const { first, updated } of [bundle, dev]) {
      assert.match(first.scriptPath, /\/assets\/installer\/install\.sh$/);
      assert.match(updated.scriptPath, /\/assets\/installer\/install\.sh$/);
      assert.equal(first.scriptSha256, updated.scriptSha256);
      assert.equal(first.endpoint, updated.endpoint);
      assert.ok(first.terminalDevice && first.terminalDevice > 0);
      assert.match(first.visibleTui ?? '', /^Insrc fixture TUI ready for /);
    }
  });
  await t.test('vscode-packaged-terminal-startup-consent-and-tui', () => {
    for (const { first, updated, reopened, package: packages } of [bundle, dev]) {
      assert.notEqual(packages.original, packages.updated);
      assert.notEqual(first.packageVersion, updated.packageVersion);
      assert.equal(first.restartAtClose?.phase, 'quiescing');
      assert.ok(first.restartAtClose.operationId);
      assert.equal(updated.recoveredRestart?.operationId, first.restartAtClose.operationId);
      assert.equal(updated.recoveredRestart?.phase, 'ready');
      assert.ok(updated.declinedSelection?.releaseId);
      assert.equal(updated.blockedMigration?.operationId, updated.upgradeId);
      assert.equal(updated.blockedMigration?.errorCode, 'migration-hook-failed');
      assert.equal(reopened.packageVersion, updated.packageVersion);
      assert.equal(reopened.retryId, updated.upgradeId);
      assert.match(reopened.diagnostic ?? '', /migration-hook-failed.*graph-format v1 \(run\)/);
    }
  });
  t.diagnostic(`Editor ${bundle.editor} on ${process.platform}-${process.arch}. Both owned profiles and daemon homes closed. ${JSON.stringify({ bundle, dev })}`);
});

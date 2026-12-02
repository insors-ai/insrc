import assert from 'node:assert/strict';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { renderInstallerBootstrap } from '../../../scripts/render-installer-bootstrap.mjs';
import { assertManagerBoundary } from '../../../scripts/package-installer.mjs';
import { bundle as bundleExtension } from '../../../vscode-plugin/esbuild.mjs';
import { stageVsCodeInstallerAssets, verifyVsCodeInstallerVsix } from '../../../vscode-plugin/scripts/installer-package.js';
import { fixtureAssets, writeAssets } from '../../../vscode-plugin/src/__tests__/_installer-assets-fixture.js';
import type { HostScenario } from '../../../vscode-plugin/src/__tests__/fixtures/installer-host-test.js';
import type { InstallerTarget } from '../../../vscode-plugin/src/installer-assets.js';
import { spawnFixture, stopOwnedChildren } from '../../daemon/tools/__tests__/_proc.js';
import type { Delivery } from '../contracts.js';
import { probeDataLease } from '../daemon-data-lease.js';
import { InstallerManager } from '../manager.js';
import { productionPeers } from '../production-peers.js';
import { digest } from '../release-descriptor.js';
import { prepareFixtureRelease } from './_installed-migration-fixture.js';
import { ollamaFixture } from './_ollama-fixture.js';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const plugin = join(repo, 'vscode-plugin');
const native = readFileSync(join(repo, 'out/installer/native/control.node'));
type Fixture = Awaited<ReturnType<typeof ollamaFixture>>;

function editor(): { main: string; cli: string } | undefined {
  if (process.platform === 'darwin') {
    const root = '/Applications/Visual Studio Code.app/Contents';
    const main = join(root, 'MacOS/Code'), cli = join(root, 'Resources/app/bin/code');
    return existsSync(main) && existsSync(cli) ? { main, cli } : undefined;
  }
  const executable = process.env['INSRC_VSCODE_TEST_EXECUTABLE'];
  return process.platform === 'linux' && executable && existsSync(executable)
    ? { main: executable, cli: executable } : undefined;
}

async function runOwned(f: Fixture, command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, ms: number) {
  const child = f.capture.trackChild(spawnFixture(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }));
  let log = '';
  for (const stream of [child.stdout!, child.stderr!]) stream.on('data', chunk => { log = (log + String(chunk)).slice(-16_384); });
  const closed = once(child, 'close');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const status = await Promise.race([closed, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Owned editor fixture deadline expired for ${command}\n${log}`)), ms);
    })]);
    return { status, log };
  } finally {
    clearTimeout(timer);
    await stopOwnedChildren([child]);
  }
}

async function controls(f: Fixture) {
  const names = ['manager-entry', 'terminal-entry', 'discovery-entry'] as const;
  for (const name of names) {
    const output = { 'manager-entry': 'manager.mjs', 'terminal-entry': 'bootstrap.mjs', 'discovery-entry': 'inspect.mjs' }[name];
    const artifact = await build({
      entryPoints: [join(repo, 'src/installer', name + '.ts')], bundle: true, platform: 'node', format: 'esm',
      target: 'node22', outfile: join(f.root, output), metafile: true,
      define: { __INSRC_INSTALLER_TARGET__: JSON.stringify(f.target) },
      banner: { js: 'import {createRequire as __createRequire} from "node:module"; const require=__createRequire(import.meta.url);' },
      plugins: [{
        name: 'isolated-installer-test-inputs',
        setup(hooks) {
          hooks.onResolve({ filter: /^\.\/production-peers\.js$/ }, () => ({ path: join(repo, 'src/installer/__tests__/_vscode-host-peers.ts') }));
          hooks.onLoad({ filter: /\/terminal-main\.ts$/ }, ({ path }) => {
            const source = readFileSync(path, 'utf8');
            assert.ok(source.includes('ask: question => terminal.question(question, { signal: abort.signal })'));
            const instrumented = source.replace('const terminal = createInterface', `
              writeFileSync(join(location.home, 'vscode-fixture-terminal-device'), String(fstatSync(0).rdev));
              const terminal = createInterface`).replace('ask: question => terminal.question(question, { signal: abort.signal })', `
              ask: question => {
                const answer = terminal.question(question, { signal: abort.signal });
                appendFileSync(join(location.home, 'vscode-fixture-prompts'), question + '\\n');
                return answer;
              }`).replace('process.exitCode = result.code;', `
              writeFileSync(join(location.home, 'vscode-fixture-terminal-result'), JSON.stringify(result));
              process.exitCode = result.code;`);
            return { contents: "import {appendFileSync, fstatSync, writeFileSync} from 'node:fs';\n" + instrumented, loader: 'ts' };
          });
        },
      }],
    });
    assertManagerBoundary(artifact.metafile);
  }
}

async function stage(f: Fixture, env: NodeJS.ProcessEnv) {
  const target = `${f.target.os}-${f.target.arch}` as InstallerTarget;
  const bootstrap = readFileSync(join(f.root, 'bootstrap.mjs'));
  const asset = (file: string, bytes: Buffer) => ({ url: 'https://example.invalid/' + file, bytes: bytes.length, sha256: digest(bytes) });
  const control = { target: f.target, bootstrap: asset('bootstrap', bootstrap), native: asset('native', native) };
  const script = renderInstallerBootstrap('posix', { [target]: control }, readFileSync(join(f.root, 'inspect.mjs'), 'utf8'));
  const assets = fixtureAssets(f.target, 'qualified', () => script);
  const descriptor = JSON.parse(assets['release.json'].toString('utf8'));
  assets['release.json'] = Buffer.from(JSON.stringify({ ...descriptor, bootstrap: control.bootstrap, native: control.native }));
  const assetsPath = join(f.root, 'exact-fixture-assets');
  await writeAssets(assetsPath, assets);
  const cached = join(f.home, 'install/bootstrap', `${control.bootstrap.sha256}-${control.native.sha256}`);
  mkdirSync(join(cached, 'native'), { recursive: true, mode: 0o700 });
  writeFileSync(join(cached, 'bootstrap.mjs'), bootstrap, { mode: 0o600 });
  writeFileSync(join(cached, 'native/control.node'), native, { mode: 0o700 });

  const extension = join(f.root, 'vsix-source');
  mkdirSync(join(extension, 'assets'), { recursive: true });
  const packageJson = JSON.parse(readFileSync(join(plugin, 'package.json'), 'utf8'));
  // The isolated build already bundles and stages the exact bytes below.
  // Avoid running the checkout prepublish hook from the disposable directory.
  delete packageJson.scripts['vscode:prepublish'];
  writeFileSync(join(extension, 'package.json'), JSON.stringify(packageJson));
  for (const name of ['LICENSE', 'icon.png', 'README.md']) copyFileSync(join(plugin, name), join(extension, name));
  copyFileSync(join(repo, 'src/prompts/steering-block.md'), join(extension, 'assets', 'steering-block.md'));
  await bundleExtension(join(extension, 'out'));
  stageVsCodeInstallerAssets(extension, assetsPath, target);
  const vsix = join(f.root, 'insrc-host-fixture.vsix');
  const packaged = await runOwned(f, 'npm', ['--offline', 'exec', '--yes', '--package=@vscode/vsce@3.2.1', '--',
    'vsce', 'package', '--no-dependencies', '--target', target, '--out', vsix], extension, env, 40_000);
  assert.deepEqual(packaged.status, [0, null], packaged.log);
  await verifyVsCodeInstallerVsix(vsix, assetsPath, target);
  return vsix;
}

async function runScenario(mode: Delivery['mode'], code: NonNullable<ReturnType<typeof editor>>) {
  const f = await ollamaFixture('fixture', { prefix: 'ivh-' });
  const { home, root, target, location } = f;
  const parked = join(root, 'prepared-home');
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: undefined, VSCODE_IPC_HOOK_CLI: undefined,
    NODE_OPTIONS: undefined, NODE_PATH: undefined, INSRC_HOME: join(root, 'packaged-extension-sandbox'),
    INSRC_INSTALLATION_ID: 'packaged-fixture' };
  try {
    f.server.listen(f.port, '127.0.0.1');
    await once(f.server, 'listening');
    await controls(f);
    const vsix = await stage(f, env);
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
        .replace('node: process.execPath,', 'node: process.execPath, tty: process.stdin.isTTY, device: fstatSync(0).rdev,'),
    };
    const old = await prepareFixtureRelease(f, delivery, 'a', undefined, adapt);
    const next = await prepareFixtureRelease(f, delivery, 'b', old.candidate.releaseId, adapt);
    const scenario: HostScenario = { root, home, parked, installationId: location.installationId, delivery,
      previous: { releaseId: old.candidate.releaseId, offer: old.offer },
      next: { releaseId: next.candidate.releaseId, offer: next.offer } };
    writeFileSync(join(home, 'vscode-fixture-offer.json'), JSON.stringify(old.offer));
    if (mode === 'dev') writeFileSync(join(home, 'install/vscode-fixture-interrupt-dependencies'), 'interrupt once');
    const scenarioPath = join(root, 'scenario.json');
    writeFileSync(scenarioPath, JSON.stringify(scenario));

    const profile = [`--user-data-dir=${join(root, 'user-data')}`, `--extensions-dir=${join(root, 'extensions')}`];
    const installed = await runOwned(f, code.cli, [...profile, '--install-extension', vsix], root, env, 45_000);
    assert.deepEqual(installed.status, [0, null], installed.log);
    const driver = join(root, 'driver');
    mkdirSync(driver);
    writeFileSync(join(driver, 'package.json'), JSON.stringify({ name: 'installer-host-test', publisher: 'insrc-fixture',
      version: '0.0.0', engines: { vscode: '^1.141.0' }, main: './main.cjs' }));
    writeFileSync(join(driver, 'main.cjs'), 'exports.activate = () => {};\n');
    const suite = join(driver, 'run.cjs');
    await build({ entryPoints: [join(plugin, 'src/__tests__/fixtures/installer-host-test.ts')], bundle: true,
      platform: 'node', format: 'cjs', external: ['vscode'], outfile: suite });
    // Start with a genuinely missing path. The harness supplies already
    // verified runtime and release bytes when the actual terminal is opened.
    renameSync(home, parked);
    const editorRun = await runOwned(f, code.main, [...profile, `--extensionDevelopmentPath=${driver}`, `--extensionTestsPath=${suite}`,
      '--disable-workspace-trust', '--disable-updates', '--skip-welcome', '--skip-release-notes'], root,
    { ...env, INSRC_VSCODE_HOST_SCENARIO: scenarioPath }, 180_000);
    const resultPath = join(root, 'vscode-fixture-result.json');
    const result = existsSync(resultPath) ? readFileSync(resultPath, 'utf8') : '';
    assert.deepEqual(editorRun.status, [0, null], result || editorRun.log);
    const evidence = JSON.parse(result) as { ok: boolean; editor: string; notes: string[] };
    assert.equal(evidence.ok, true, result);
    assert.ok(['absent', 'released'].includes(probeDataLease(location)));
    return evidence;
  } finally {
    try {
      if (existsSync(parked) && !existsSync(home)) renameSync(parked, home);
      if (existsSync(join(home, 'vscode-fixture-hold-drain'))) writeFileSync(join(home, 'vscode-fixture-release-drain'), 'release');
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
test('VS Code installer host and packaged asset parity', { skip: !host && 'requires a local VS Code host' }, async t => {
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
  t.diagnostic(`Editor ${bundle.editor} on ${process.platform}-${process.arch}. Both owned profiles and daemon homes closed.`);
});

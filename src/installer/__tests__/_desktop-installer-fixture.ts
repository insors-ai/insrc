import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { renderInstallerBootstrap } from '../../../scripts/render-installer-bootstrap.mjs';
import { assertManagerBoundary } from '../../../scripts/package-installer.mjs';
import { installerFixtureWaits } from '../../../scripts/installer-qualification-timing.mjs';
import { watchDesktopFailure } from '../../../scripts/installer-exact-desktop.mjs';
import { fixtureAssets, writeAssets } from '../../../vscode-plugin/src/__tests__/_installer-assets-fixture.js';
import type { InstallerTarget } from '../../../vscode-plugin/src/installer-assets.js';
import { spawnFixture, stopOwnedChildren } from '../../daemon/tools/__tests__/_proc.js';
import { digest } from '../release-descriptor.js';
import type { ollamaFixture } from './_ollama-fixture.js';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
type Fixture = Awaited<ReturnType<typeof ollamaFixture>>;

export async function runDesktopFixtureProcess(f: Fixture, command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, ms: number,
  options: { reconcileOwnerAfterExit?: boolean } = {}) {
  const jetbrainsScenario = env['INSRC_JETBRAINS_HOST_SCENARIO'];
  const scenarioPath = jetbrainsScenario ?? env['INSRC_VSCODE_HOST_SCENARIO'];
  let failureReportPath: string | undefined;
  if (options.reconcileOwnerAfterExit && scenarioPath) {
    // Desktop drivers publish their result before waiting for the editor's exit.
    const scenario = JSON.parse(readFileSync(scenarioPath, 'utf8')) as { phase: string; output?: string };
    assert.match(scenario.phase, jetbrainsScenario ? /^(install|upgrade|reopened)$/ : /^(install|updated|reopened)$/);
    const prefix = jetbrainsScenario ? 'jetbrains' : 'vscode-fixture';
    failureReportPath = scenario.output ?? join(dirname(scenarioPath), `${prefix}-${scenario.phase}-result.json`);
  }
  const child = f.capture.trackChild(spawnFixture(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }));
  let log = '';
  for (const stream of [child.stdout!, child.stderr!]) stream.on('data', chunk => { log = (log + String(chunk)).slice(-16_384); });
  // A native editor helper can outlive the editor and retain its stdout pipe.
  // Observe the editor itself before reconciling the still-owned operation.
  const completed = once(child, options.reconcileOwnerAfterExit ? 'exit' : 'close');
  let timer: ReturnType<typeof setTimeout> | undefined;
  let exitedNormally = false;
  const watching = new AbortController();
  const failure = failureReportPath ? [watchDesktopFailure(failureReportPath, watching.signal)] : [];
  try {
    const status = await Promise.race([completed, ...failure, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Owned editor fixture deadline expired for ${command}\n${log}`)), ms);
    })]);
    exitedNormally = status[0] === 0 && status[1] === null;
    return { status, log };
  } finally {
    clearTimeout(timer);
    watching.abort();
    // After a clean IDE exit the admitted manager still owns its operation.
    // The fixture retains the group handle until owner reconciliation and final cleanup.
    if (!options.reconcileOwnerAfterExit || !exitedNormally) await stopOwnedChildren([child]);
    else {
      child.stdout?.destroy();
      child.stderr?.destroy();
    }
  }
}

export async function bundleDesktopFixtureControls(f: Fixture) {
  const names = ['manager-entry', 'terminal-entry', 'discovery-entry'] as const;
  // These controls only run in the disposable IDE fixture. Admit the test
  // profile before the bundled manager or terminal main evaluates its policy.
  const preloader = new URL('../qualification-time-budgets.mjs', import.meta.url);
  const admission = installerFixtureWaits() ? `import ${JSON.stringify(preloader.href)};\n` : '';
  for (const name of names) {
    const output = { 'manager-entry': 'manager.mjs', 'terminal-entry': 'bootstrap.mjs', 'discovery-entry': 'inspect.mjs' }[name];
    const artifact = await build({
      entryPoints: [join(repo, 'src/installer', name + '.ts')], bundle: true, platform: 'node', format: 'esm',
      target: 'node22', outfile: join(f.root, output), metafile: true,
      define: { __INSRC_INSTALLER_TARGET__: JSON.stringify(f.target) },
      banner: { js: admission + 'import {createRequire as __createRequire} from "node:module"; const require=__createRequire(import.meta.url);' },
      plugins: [{
        name: 'isolated-installer-test-inputs',
        setup(hooks) {
          hooks.onResolve({ filter: /^\.\/production-peers\.js$/ }, () => ({ path: join(repo, 'src/installer/__tests__/_vscode-host-peers.ts') }));
          hooks.onLoad({ filter: /\/terminal-main\.ts$/ }, ({ path }) => {
            const source = readFileSync(path, 'utf8');
            assert.ok(source.includes('ask: question => terminal.question(question, { signal: abort.signal })'));
            const instrumented = source.replace('const terminal = createInterface', `
              writeFileSync(joinFixturePath(location.home, 'vscode-fixture-terminal-device'), String(fstatSync(0).rdev));
              const terminal = createInterface`).replace('ask: question => terminal.question(question, { signal: abort.signal })', `
              ask: question => {
                const answer = terminal.question(question, { signal: abort.signal });
                appendFileSync(joinFixturePath(location.home, 'vscode-fixture-prompts'), question + '\\n');
                return answer;
              }`).replace('process.exitCode = result.code;', `
              writeFileSync(joinFixturePath(location.home, 'vscode-fixture-terminal-result'), JSON.stringify(result));
              process.exitCode = result.code;`);
            const imports = "import {appendFileSync, fstatSync, writeFileSync} from 'node:fs';\n"
              + "import {join as joinFixturePath} from 'node:path';\n";
            return { contents: imports + instrumented, loader: 'ts' };
          });
        },
      }],
    });
    assertManagerBoundary(artifact.metafile);
  }
}

export async function stageDesktopFixtureAssets(f: Fixture, native: Buffer, decorate: (script: string) => string = script => script) {
  const target = `${f.target.os}-${f.target.arch}` as InstallerTarget;
  const bootstrap = readFileSync(join(f.root, 'bootstrap.mjs'));
  const asset = (file: string, bytes: Buffer) => ({ url: 'https://example.invalid/' + file, bytes: bytes.length, sha256: digest(bytes) });
  const control = { target: f.target, bootstrap: asset('bootstrap', bootstrap), native: asset('native', native) };
  const script = renderInstallerBootstrap('posix', { [target]: control }, readFileSync(join(f.root, 'inspect.mjs'), 'utf8'));
  const assets = fixtureAssets(f.target, 'qualified', () => decorate(script));
  const descriptor = JSON.parse(assets['release.json'].toString('utf8'));
  assets['release.json'] = Buffer.from(JSON.stringify({ ...descriptor, bootstrap: control.bootstrap, native: control.native }));
  const assetsPath = join(f.root, 'exact-fixture-assets');
  await writeAssets(assetsPath, assets);
  const cached = join(f.home, 'install/bootstrap', `${control.bootstrap.sha256}-${control.native.sha256}`);
  mkdirSync(join(cached, 'native'), { recursive: true, mode: 0o700 });
  writeFileSync(join(cached, 'bootstrap.mjs'), bootstrap, { mode: 0o600 });
  writeFileSync(join(cached, 'native/control.node'), native, { mode: 0o700 });

  return { assetsPath, target };
}

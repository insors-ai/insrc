import { createWriteStream, existsSync } from 'node:fs';
import { copyFile, cp, mkdir, open, readFile, realpath, rename, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import yauzl from 'yauzl';
import { assertRelativeFile } from '../out/installer/location.js';
import { describeQualificationEvidence } from './installer-qualification-evidence.mjs';
import { verifiedCandidateContent } from './installer-qualification-candidate.mjs';

const unavailable = message => Object.assign(new Error(message), { code: 'qualification-unavailable' });
const roleName = (surface, endpoint) => endpoint === 'successor' ? surface : surface === 'vscode' ? 'predecessorVscode' : 'predecessorJetbrains';

export async function bindExactIdePackage(root, reference, role, controls, version) {
  if (!reference || !controls || typeof version !== 'string') throw unavailable('Missing sealed IDE package or launcher identity for ' + role);
  const observed = await describeQualificationEvidence(root, reference.path, { singleLink: true });
  if (observed.sha256 !== reference.sha256 || observed.bytes !== reference.bytes) throw new Error('Exact IDE package differs from the sealed archive');
  return { path: join(root, reference.path), reference: observed, role, releaseId: controls.descriptor.manifest.releaseId,
    scriptSha256: controls.scriptSha256, version };
}

export function verifyExactIdeObservation(report, { endpoint, releaseId, packageVersion, scriptSha256 }) {
  const instanceId = report?.daemon?.instanceId ?? report?.instanceId;
  if (report?.ok !== true || report.sawTui !== true || report.consent !== true
    || report.packageVersion !== packageVersion || report.scriptSha256 !== scriptSha256 || report.endpoint !== endpoint
    || (report.selected?.releaseId ?? report.releaseId) !== releaseId || typeof instanceId !== 'string' || !instanceId
    || typeof report.operationId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(report.operationId)) {
    throw new Error('Packaged IDE did not observe exact terminal consent, readiness and TUI launch');
  }
  return { operationId: report.operationId, instanceId };
}

/** Electron's renderer console includes real error notifications from the packaged extension. */
export async function readVSCodeInstallerDiagnostic(logPath) {
  const log = await open(logPath, 'r');
  try {
    const { size } = await log.stat();
    const buffer = Buffer.alloc(Math.min(size, 1024 * 1024));
    const { bytesRead } = await log.read(buffer, { position: size - buffer.length });
    const records = buffer.toString('utf8', 0, bytesRead).matchAll(
      /INFO:CONSOLE:\d+\] "insrc: (.{1,4096})", source:|receiveRequest MainThreadMessageService\.\$showMessage\([^\n]*\b(The selected insrc installation is current\.) /g,
    );
    let latest;
    for (const record of records) latest = record[1] ?? record[2];
    return latest;
  } finally {
    await log.close();
  }
}

export function desktopFailureDetail(report) {
  if (report?.ok !== false || typeof report.error !== 'string') return undefined;
  const summary = report.error.split('\n', 1)[0].slice(0, 4096);
  const installer = Array.isArray(report.failures) ? report.failures.findLast(detail => typeof detail === 'string' && detail.trim()) : undefined;
  return installer ? `${summary}. Installer notification: ${installer.slice(0, 4096)}` : summary;
}

export async function readExactDesktopReport(path, evidence, phase, rendererLog) {
  const report = JSON.parse(await readFile(path, 'utf8'));
  if (report.ok === false) {
    await copyFile(path, evidence);
    const detail = desktopFailureDetail(report) ?? 'the desktop fixture reported failure';
    const diagnostic = rendererLog ? await readVSCodeInstallerDiagnostic(rendererLog).catch(() => undefined) : undefined;
    throw new Error(`${phase}: ${detail}${diagnostic ? `. Installer notification: ${diagnostic}` : ''}`);
  }
  return report;
}

/** Observe a fixture failure without relying on the desktop event queue to complete exit.
 * @returns {Promise<never>}
 */
export async function watchDesktopFailure(path, signal) {
  while (true) {
    signal.throwIfAborted();
    try {
      const report = JSON.parse(await readFile(path, { encoding: 'utf8', signal }));
      if (report.ok === false && report.discoveryFailure === true) {
        throw new Error(desktopFailureDetail(report) ?? 'The desktop fixture reported failure during discovery');
      }
      if (typeof report.ok === 'boolean') return new Promise((_, reject) => {
        if (signal.aborted) reject(signal.reason);
        else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    } catch (error) {
      // A newly written report can still be incomplete when polling sees it.
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    }
    await delay(100, undefined, { signal });
  }
}

export async function exactDesktopHost(surface, nativeOptions, target) {
  if (!nativeOptions) throw unavailable('No configured native IDE for ' + surface);
  if (process.platform === 'linux' && !process.env.DISPLAY) throw unavailable('Native Linux IDE qualification needs a graphical DISPLAY');
  if (surface === 'vscode') {
    const executable = nativeOptions.executable ?? (process.platform === 'darwin'
      ? '/Applications/Visual Studio Code.app/Contents/MacOS/Code' : undefined);
    if (!executable || !existsSync(executable)) throw unavailable('The native VS Code executable is unavailable');
    const main = await realpath(executable);
    const cli = process.platform === 'darwin' ? join(dirname(dirname(main)), 'Resources/app/bin/code') : main;
    if (!existsSync(cli)) throw unavailable('The native VS Code launcher is unavailable');
    return { main, cli };
  }
  const base = nativeOptions.home;
  if (!base) throw unavailable('Native JetBrains qualification requires its product home');
  const productRoot = [base, join(base, 'Contents')].find(path =>
    ['Resources/product-info.json', 'product-info.json'].some(name => existsSync(join(path, name))));
  if (!productRoot) throw unavailable('Native JetBrains product metadata is unavailable');
  const root = await realpath(productRoot);
  const product = ['Resources/product-info.json', 'product-info.json'].map(name => join(root, name)).find(existsSync);
  const metadata = JSON.parse(await readFile(product, 'utf8'));
  const launch = metadata.launch.find(entry => entry.arch === (target.arch === 'arm64' ? 'aarch64' : 'amd64'));
  if (!launch) throw unavailable('No matching JetBrains Runtime in the product metadata');
  const java = resolve(dirname(product), launch.javaExecutablePath), config = resolve(dirname(product), launch.vmOptionsFilePath);
  if (!existsSync(java) || !existsSync(config)) throw unavailable('The native JetBrains Runtime or VM options are unavailable');
  const args = launch.additionalJvmArguments.map(value =>
    value.replaceAll('$APP_PACKAGE/Contents', root).replaceAll('$APP_PACKAGE', root).replaceAll('$IDE_HOME', root));
  return { root, java: await realpath(java), config, args,
    boot: ['-classpath', launch.bootClassPathJarNames.map(name => join(root, 'lib', name)).join(delimiter), launch.mainClass] };
}

async function execute(run, commands, name, args, env, cwd, logPath, budgetMs = run.budgets.fileMs) {
  const result = await commands.start(name, args, { cwd, env, logPath, budgetMs });
  if (result.code !== 0 || result.signal || result.timedOut || result.interrupted || result.launchError) {
    throw new Error('Native IDE operation failed: ' + result.log);
  }
  return result;
}
async function checkNativeGraphics(run, commands, native, surface, cwd, env, log) {
  try {
    if (process.platform === 'darwin') {
      const active = await execute(run, commands, '/usr/bin/stat', ['-f', '%u', '/dev/console'], env, cwd, join(log, 'gui-owner.log'));
      if (Number((await readFile(active.log, 'utf8')).trim()) !== process.getuid()) throw unavailable('No signed-in Aqua owner for the native IDE');
      const session = await execute(run, commands, '/bin/launchctl', ['managername'], env, cwd, join(log, 'gui-session.log'));
      if ((await readFile(session.log, 'utf8')).trim() !== 'Aqua') throw unavailable('The macOS IDE actor is outside the signed-in Aqua session');
    } else {
      await execute(run, commands, 'xdpyinfo', ['-display', env.DISPLAY], env, cwd, join(log, 'gui-display.log'));
    }
    if (surface === 'jetbrains') {
      await execute(run, commands, native.java, ['-Djava.awt.headless=false', join(run.root, 'scripts/InstallerGraphicsProbe.java')],
        env, cwd, join(log, 'jbr-graphics.log'));
    }
  } catch (cause) { throw unavailable('Native graphical qualification unavailable: ' + cause.message); }
}

async function unpackJetBrains(path, destination) {
  await mkdir(destination, { mode: 0o700 });
  const archive = await yauzl.openPromise(path, { lazyEntries: true, strictFileNames: true, validateEntrySizes: true });
  const seen = new Set();
  let expanded = 0;
  try {
    if (archive.entryCount > 8192) throw new Error('JetBrains plugin archive has excessive entries');
    for await (const entry of archive.eachEntry()) {
      const directory = entry.fileName.endsWith('/');
      const name = directory ? entry.fileName.slice(0, -1) : entry.fileName;
      assertRelativeFile(name);
      const key = name.normalize('NFC').toLowerCase();
      if (seen.has(key) || (name !== 'insrc-jetbrains' && !name.startsWith('insrc-jetbrains/')) || (entry.generalPurposeBitFlag & 0x41)) {
        throw new Error('Unexpected JetBrains plugin archive entry');
      }
      seen.add(key);
      const type = (entry.externalFileAttributes >>> 16) & 0o170000;
      if (type && type !== (directory ? 0o040000 : 0o100000)) throw new Error('Nonregular JetBrains plugin archive entry');
      expanded += entry.uncompressedSize;
      if (expanded > 256 * 1024 * 1024) throw new Error('JetBrains archive exceeds its extraction budget');
      const output = join(destination, name);
      if (directory) await mkdir(output, { recursive: true, mode: 0o700 });
      else {
        await mkdir(dirname(output), { recursive: true, mode: 0o700 });
        await pipeline(await archive.openReadStreamPromise(entry), createWriteStream(output, { flags: 'wx', mode: 0o600 }));
      }
    }
  } finally { archive.close(); }
}

/** Build guest driver outputs and the Gradle project cache in the disposable phase. */
export async function buildJetBrainsQualificationDriver({ run, commands, native, sidecar, env, evidenceRoot, hostSmoke }) {
  const source = join(run.root, 'jetbrains-plugin');
  const checkout = hostSmoke ? source : join(sidecar, 'jetbrains-plugin');
  const buildDirectory = join(checkout, 'build');
  const args = ['--no-daemon', '--console=plain', '-PinsrcInstallerHostSdk=' + native.root];
  let buildEnvironment = env;
  if (!hostSmoke) {
    // Copy the small driver project sources only. Kotlin and IntelliJ create
    // local state relative to the Gradle project even when its output is redirected.
    await mkdir(checkout, { mode: 0o700 });
    for (const path of ['gradlew', 'gradle', 'gradle.properties', 'settings.gradle.kts', 'build.gradle.kts', 'src', 'scripts']) {
      await cp(join(source, path), join(checkout, path), { recursive: true, errorOnExist: true, force: false });
    }
    for (const path of ['test-fixtures', 'scripts', 'src', 'node_modules', 'vscode-plugin']) {
      await symlink(join(run.root, path), join(sidecar, path), 'dir');
    }
    const gradleHome = join(sidecar, 'gradle-user-home');
    await mkdir(gradleHome, { mode: 0o700 });
    args.push('--gradle-user-home', gradleHome);
    buildEnvironment = { ...env, GRADLE_USER_HOME: gradleHome };
  }
  args.push('installerHostDriverJar');
  await execute(run, commands, join(checkout, 'gradlew'), args, buildEnvironment, checkout, join(evidenceRoot, 'jetbrains-driver.log'), run.budgets.buildMs);
  return readFile(join(buildDirectory, 'installer-host/insrc-installer-host-driver.jar'));
}

export async function createExactDesktopDriver({ run, commands, inventory, scenario, native, phaseRoot, location, env, evidenceRoot,
  installOllama, interactiveBudgetMs = run.budgets.fileMs, hostSmoke = false }) {
  const profile = join(phaseRoot, 'ide'), project = join(profile, 'project');
  await mkdir(profile, { mode: 0o700 });
  await mkdir(project, { mode: 0o700 });
  await checkNativeGraphics(run, commands, native, scenario.surface, project, env, evidenceRoot);
  const userHome = join(profile, 'user');
  await mkdir(userHome, { mode: 0o700 });
  const isolatedEnv = { ...env, HOME: userHome };
  if (process.platform === 'linux' && !isolatedEnv.XAUTHORITY && existsSync(join(homedir(), '.Xauthority'))) {
    isolatedEnv.XAUTHORITY = join(homedir(), '.Xauthority');
  }
  const { root, ideControls } = await verifiedCandidateContent(inventory);
  const { surface, mode } = scenario;
  const sidecar = join(profile, 'driver');
  await mkdir(sidecar, { mode: 0o700 });
  const pluginRoot = join(profile, 'plugins');
  const extensionProfile = ['--user-data-dir=' + join(profile, 'user-data'), '--extensions-dir=' + pluginRoot];
  let driver;
  if (surface === 'vscode') {
    await writeFile(join(sidecar, 'package.json'), JSON.stringify({ name: 'installer-host-test', publisher: 'insrc-fixture',
      version: '0.0.0', engines: { vscode: '^1.141.0' }, main: './main.cjs', activationEvents: ['*'],
      enabledApiProposals: ['terminalDataWriteEvent'] }));
    await writeFile(join(sidecar, 'main.cjs'), 'exports.activate = () => { process.env.HOME = ' + JSON.stringify(userHome) + '; };\n');
    const settings = join(profile, 'user-data', 'User');
    await mkdir(settings, { recursive: true, mode: 0o700 });
    await writeFile(join(settings, 'settings.json'), JSON.stringify({ 'extensions.autoUpdate': false, 'extensions.autoCheckUpdates': false }),
      { flag: 'wx', mode: 0o600 });
    driver = join(sidecar, 'run.cjs');
    const suite = fileURLToPath(new URL('../vscode-plugin/src/__tests__/fixtures/exact-installer-host-test.ts', import.meta.url));
    if (hostSmoke) {
      const { build } = await import('esbuild');
      await build({ entryPoints: [suite], bundle: true, platform: 'node', format: 'cjs', external: ['vscode'], outfile: driver });
    } else {
      const esbuild = fileURLToPath(import.meta.resolve('esbuild/bin/esbuild'));
      await execute(run, commands, esbuild, [suite, '--bundle', '--platform=node', '--format=cjs', '--external:vscode',
        '--outfile=' + driver], env, run.root, join(evidenceRoot, 'vscode-driver.log'), run.budgets.buildMs);
    }
  } else {
    const jar = await buildJetBrainsQualificationDriver({ run, commands, native, sidecar, env, evidenceRoot, hostSmoke });
    const library = join(pluginRoot, 'insrc-installer-host-driver', 'lib');
    await mkdir(library, { recursive: true, mode: 0o700 });
    await writeFile(join(library, 'driver.jar'), jar, { flag: 'wx', mode: 0o600 });
    await mkdir(join(project, '.idea'));
  }
  return {
    async launch(endpoint, expected, predecessor) {
      const role = roleName(surface, endpoint);
      const pkg = await bindExactIdePackage(root, inventory.artifacts[role], role, ideControls.get(role), inventory.ide[surface][endpoint]);
      const phase = endpoint === 'predecessor' ? 'install' : 'upgrade';
      const output = join(project, surface + '-' + phase + '-result.json');
      const logPath = join(evidenceRoot, surface + '-' + phase + '.terminal.log');
      const spec = { exactPhase: true, phase, project, cwd: project, home: location.home, output, scriptSha256: pkg.scriptSha256,
        installationId: location.installationId, mode, source: inventory.source, userHome,
        endpoint: location.daemonEndpoint.address, packageVersion: pkg.version, previous: predecessor.releaseId, ideLog: logPath,
        ...(surface === 'vscode' && phase === 'upgrade' ? { rendererPortFile: join(profile, 'user-data', 'DevToolsActivePort') } : {}),
        candidate: expected.releaseId, readinessMs: interactiveBudgetMs, installOllama,
        deliveryAnswers: [mode, mode === 'dev' ? inventory.source.repository : 'insors-ai/insrc',
          mode === 'dev' ? inventory.source.branch : 'stable'] };
      const specFile = join(project, surface + '-' + phase + '.json');
      await writeFile(specFile, JSON.stringify(spec) + '\n', { flag: 'wx', mode: 0o600 });
      const desktopEvidence = join(evidenceRoot, surface + '-' + phase + '.desktop.json');
      async function retainFailedReport() {
        if (!existsSync(output)) return undefined;
        await copyFile(output, desktopEvidence);
        return desktopFailureDetail(JSON.parse(await readFile(desktopEvidence, 'utf8')));
      }
      async function launchEditor(executable, args, env) {
        const watching = new AbortController();
        try {
          const launched = execute(run, commands, executable, args, env, project, logPath, interactiveBudgetMs);
          await Promise.race([launched, watchDesktopFailure(output, watching.signal)]);
        } catch (error) {
          commands.stop();
          throw error;
        } finally {
          watching.abort();
        }
      }
      let report;
      if (surface === 'vscode') {
        // Electron resolves its macOS login session before it starts the
        // extension test. Keep that environment and isolate the test host
        // separately from the editor's native startup.
        const editorEnv = process.platform === 'darwin' ? env : isolatedEnv;
        const shell = { ...editorEnv, ELECTRON_RUN_AS_NODE: undefined, VSCODE_IPC_HOOK_CLI: undefined, NODE_OPTIONS: undefined, NODE_PATH: undefined };
        await execute(run, commands, native.cli, [...extensionProfile, '--install-extension', pkg.path, '--force'], shell,
          project, join(evidenceRoot, 'vsix-' + phase + '.manager.log'));
        try {
          await launchEditor(native.main, [...extensionProfile, '--extensionDevelopmentPath=' + sidecar, '--extensionTestsPath=' + driver,
            '--enable-proposed-api', 'insrc-fixture.installer-host-test', '--disable-workspace-trust', '--disable-updates', '--skip-welcome', '--skip-release-notes',
            '--enable-logging=stderr', ...(phase === 'upgrade' ? ['--logExtensionHostCommunication', '--remote-debugging-port=0',
              '--remote-debugging-address=127.0.0.1'] : []), project],
            { ...shell, INSRC_EXACT_IDE_SCENARIO: specFile });
        } catch (error) {
          const failedStage = await retainFailedReport().catch(() => undefined);
          const diagnostic = await readVSCodeInstallerDiagnostic(logPath).catch(() => undefined);
          const details = [failedStage !== error.message && failedStage, diagnostic && `VS Code ${phase} notification: ${diagnostic}`].filter(Boolean);
          if (details.length) throw new Error(`${error.message}. ${details.join('. ')}`, { cause: error });
          throw error;
        }
        report = await readExactDesktopReport(output, desktopEvidence, `VS Code ${phase}`, logPath);
      } else {
        const extracted = join(profile, 'package-' + phase);
        await unpackJetBrains(pkg.path, extracted);
        const plugin = join(pluginRoot, 'insrc-jetbrains');
        if (phase === 'upgrade') await rename(plugin, join(profile, 'retired-predecessor'));
        await rename(join(extracted, 'insrc-jetbrains'), plugin);
        const vm = (await readFile(native.config, 'utf8')).split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
        try {
          await launchEditor(native.java, [...vm, ...native.args, '-Didea.home.path=' + native.root, '-Duser.home=' + userHome,
            '-Didea.config.path=' + join(profile, 'config'), '-Didea.system.path=' + join(profile, 'system'),
            '-Didea.plugins.path=' + pluginRoot, '-Didea.log.path=' + join(profile, 'log'), '-Didea.trust.all.projects=true',
            '-Dide.no.platform.update=true', '-Didea.initially.ask.config=never', '-Djb.consents.confirmation.enabled=false',
            ...(process.platform === 'linux' ? ['-Djb.privacy.policy.text=<!--999.999-->Disposable installer qualification'] : []),
            ...native.boot, project], { ...isolatedEnv, INSRC_JETBRAINS_HOST_SCENARIO: specFile });
        } catch (error) {
          const failedStage = await retainFailedReport().catch(() => undefined);
          if (failedStage) throw new Error(`JetBrains ${phase}: ${failedStage}`, { cause: error });
          throw error;
        } finally {
          for (const [source, name] of [[join(project, 'jetbrains-' + phase + '-screen.log'), 'screen'],
            [join(project, 'jetbrains-host-progress'), 'progress'], [join(profile, 'log', 'idea.log'), 'idea']]) {
            if (existsSync(source)) {
              const saved = join(evidenceRoot, surface + '-' + phase + '-' + name + '.terminal.log');
              await copyFile(source, saved);
            }
          }
        }
        const result = await readExactDesktopReport(output, desktopEvidence, `JetBrains ${phase}`);
        report = { ...result.evidence, ok: result.ok, ...(result.error && { error: result.error }) };
      }
      const evidenceName = surface + '-' + phase + '.desktop.json';
      await writeFile(join(evidenceRoot, evidenceName), JSON.stringify({ ...report, archive: pkg.reference }) + '\n', { flag: 'wx', mode: 0o600 });
      const observed = verifyExactIdeObservation(report, { endpoint: spec.endpoint, releaseId: spec.candidate,
        packageVersion: pkg.version, scriptSha256: pkg.scriptSha256 });
      return { ...observed, role, package: { bytes: pkg.reference.bytes, sha256: pkg.reference.sha256 },
        evidence: await describeQualificationEvidence(evidenceRoot, evidenceName, { singleLink: true }) };
    },
  };
}

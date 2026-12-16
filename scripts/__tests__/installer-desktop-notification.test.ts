import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { desktopFailureDetail, readExactDesktopReport, readVSCodeInstallerDiagnostic, watchDesktopFailure } from '../installer-exact-desktop.mjs';

test('both VS Code installer host fixtures bundle as native editor test drivers', async () => {
  const entries = ['exact-installer-host-test.ts', 'installer-host-test.ts'].map(name =>
    fileURLToPath(new URL(`../../vscode-plugin/src/__tests__/fixtures/${name}`, import.meta.url)));
  await build({ entryPoints: entries, bundle: true, platform: 'node', format: 'cjs', external: ['vscode'],
    outdir: 'fixture-bundles', write: false, logLevel: 'silent' });
});

test('exact VS Code qualification retains the latest installer notification from the renderer log', async t => {
  const root = await mkdtemp(join(tmpdir(), 'iq-vscode-diagnostic-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'desktop.log');
  await writeFile(path, [
    'unrelated startup logs '.repeat(4_000),
    '[123:1216/130212.285478:INFO:CONSOLE:6226] "insrc: The installation could not be selected", source: vscode-file://workbench (6226)',
    '[123:1216/130212.295478:INFO:CONSOLE:6226] "insrc: Installer control timed out", source: vscode-file://workbench (6226)',
    '[123:1216/130212.300000:INFO:CONSOLE:6226] "unrelated notification", source: vscode-file://workbench (6226)',
  ].join('\n'));
  assert.equal(await readVSCodeInstallerDiagnostic(path), 'Installer control timed out');
  await writeFile(path, [
    '[123:1216/130212.300000:INFO:CONSOLE:6226] "%c[LocalProcess][Ext → Win]%c 90 - receiveRequest MainThreadMessageService.$showMessage( color: grey 1 The selected insrc installation is current. [object Object] )", source: vscode-file://workbench (6226)',
    'unrelated message mentioning the installation is current',
  ].join('\n'));
  assert.equal(await readVSCodeInstallerDiagnostic(path), 'The selected insrc installation is current.');
  await writeFile(path, '');
  assert.equal(await readVSCodeInstallerDiagnostic(path), undefined);
});

test('desktop qualification surfaces the failed JetBrains discovery stage rather than the full stack trace', () => {
  const message = 'IllegalStateException: JetBrains installer discovery exceeded 30000 ms while waiting for a new native upgrade terminal';
  assert.equal(desktopFailureDetail({ ok: false, error: `${message}\n\tat test.fixture()` }), message);
  assert.equal(desktopFailureDetail({ ok: true }), undefined);
});

test('the desktop runner observes a failed report while the IDE is still running', async t => {
  const root = await mkdtemp(join(tmpdir(), 'iq-desktop-result-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'results.json');
  const controller = new AbortController();
  t.after(() => controller.abort());
  await writeFile(path, '{"ok":');
  const reported = assert.rejects(Promise.race([
    new Promise(() => {}), // The IDE is still waiting for its UI thread to exit.
    watchDesktopFailure(path, controller.signal),
  ]), /timed out finding the installer terminal. Installer notification: The selected installation changed/);
  await writeFile(path, JSON.stringify({ ok: false, discoveryFailure: true, error: 'timed out finding the installer terminal\nstack trace',
    failures: ['The selected installation changed'] }));
  await reported;
});

test('the watcher allows normal editor shutdown after a failure outside discovery', async t => {
  const root = await mkdtemp(join(tmpdir(), 'iq-desktop-shutdown-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'results.json');
  const controller = new AbortController();
  t.after(() => controller.abort());
  await writeFile(path, JSON.stringify({ ok: false, discoveryFailure: false, error: 'post-install readiness failed' }));
  const normalExit = new Promise(resolve => setTimeout(() => resolve('editor closed'), 130));
  assert.equal(await Promise.race([watchDesktopFailure(path, controller.signal), normalExit]), 'editor closed');
});

test('a clean editor exit still preserves a failed discovery stage and its notification', async t => {
  const root = await mkdtemp(join(tmpdir(), 'iq-desktop-exit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'results.json');
  const evidence = join(root, 'evidence.json');
  const logPath = join(root, 'desktop.log');
  const report = { ok: false, error: 'timed out waiting for the exact offer' };
  await writeFile(path, JSON.stringify(report));
  await writeFile(logPath,
    '[123:1216/130212.295478:INFO:CONSOLE:6226] "insrc: The installation changed", source: vscode-file://workbench (6226)\n');
  await assert.rejects(readExactDesktopReport(path, evidence, 'VS Code upgrade', logPath),
    /VS Code upgrade: timed out waiting for the exact offer. Installer notification: The installation changed/);
  assert.deepEqual(JSON.parse(await readFile(evidence, 'utf8')), report);
});

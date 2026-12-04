import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { ZipFile } from 'yazl';
import { fixtureAssets, writeAssets } from '../../vscode-plugin/src/__tests__/_installer-assets-fixture.js';
import { stageJetBrainsInstallerAssets, verifyJetBrainsInstallerZip } from '../scripts/installer-package.js';
import { jetbrainsPluginRoot, runFocusedJUnit } from '../test-bridge/run-focused-junit.js';

async function zip(entries: Array<[string, Buffer]>): Promise<Buffer> {
  const archive = new ZipFile();
  for (const [name, bytes] of entries) archive.addBuffer(bytes, name);
  archive.end();
  const chunks: Buffer[] = [];
  for await (const chunk of archive.outputStream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

test('JetBrains archive verifies both targets and rejects incomplete and mismatched installer sets', async t => {
  const root = await mkdtemp(join(tmpdir(), 'insrc-jb-package-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const bundle = join(root, 'plugin.zip');
  const source = join(root, 'source');
  async function writeBundle(entries: Array<[string, Buffer]>) {
    const jar = await zip([['META-INF/plugin.xml', Buffer.from('<idea-plugin/>')], ...entries]);
    await writeFile(bundle, await zip([['insrc/lib/insrc.jar', jar]]));
  }
  for (const os of ['darwin', 'linux'] as const) {
    const files = fixtureAssets({ os, arch: 'arm64', baseline: 'package-test' });
    const target = `${os}-arm64`;
    await writeAssets(source, files);
    const entries: Array<[string, Buffer]> = Object.entries(files).map(([name, bytes]) => [`insrc/installer/${name}`, bytes]);
    await writeBundle(entries);
    await verifyJetBrainsInstallerZip(bundle, source, target);
    await assert.rejects(verifyJetBrainsInstallerZip(bundle, source, `${os}-x64`), /target differs/);
    await assert.rejects(verifyJetBrainsInstallerZip(bundle), /Unexpected installer resource/);
    await writeBundle(entries.filter(([name]) => !name.endsWith('/release.json')));
    await assert.rejects(verifyJetBrainsInstallerZip(bundle, source, target), /missing installer resources/);
    await writeBundle([...entries, entries[0]!]);
    await assert.rejects(verifyJetBrainsInstallerZip(bundle, source, target), /Duplicate or split installer resource/);
    await writeBundle(entries.map(([name, bytes]) => [name, name.endsWith('/install.sh') ? Buffer.from('old build') : bytes]));
    await assert.rejects(verifyJetBrainsInstallerZip(bundle, source, target), /Packaged installer resource differs/);
    const badControl = JSON.parse(files['release.json'].toString('utf8'));
    badControl.bootstrap.sha256 = '0'.repeat(64);
    await writeAssets(source, { 'release.json': Buffer.from(JSON.stringify(badControl)) });
    await assert.rejects(verifyJetBrainsInstallerZip(bundle, source, target), /script control digest differs/);
  }
  const mac = { os: 'darwin', arch: 'arm64', baseline: 'package-test' } as const;
  await writeAssets(source, fixtureAssets(mac, 'qualified', script => script.replace('--expected-offer-id)', '--legacy-offer-id)')));
  assert.throws(() => stageJetBrainsInstallerAssets(join(root, 'staged'), source, 'darwin-arm64'), /must support exact upgrade offers/);
  await assert.rejects(verifyJetBrainsInstallerZip(bundle, source, 'darwin-arm64'), /must support exact upgrade offers/);
  await writeBundle([['insrc/install.sh', Buffer.from('left over from legacy staging')]]);
  await assert.rejects(verifyJetBrainsInstallerZip(bundle), /Stale installer resource/);
});

test('the ordinary JetBrains gateway works with the Terminal plugin disabled', { timeout: 300_000 }, () => {
  const name = 'ai.insors.insrc.jetbrains.daemon.TerminalDisabledGatewayTest';
  const env = { ...process.env, JAVA_TOOL_OPTIONS: [process.env['JAVA_TOOL_OPTIONS'],
    '-Didea.load.plugins.id=ai.insors.insrc', '-Dinsrc.test.disableTerminal=true'].filter(Boolean).join(' ') };
  runFocusedJUnit([name], env, directory => {
    const report = readFileSync(join(directory, `TEST-${name}.xml`), 'utf8');
    assert.match(report, /tests="1"/);
    assert.match(report, /failures="0"/);
    assert.match(report, /errors="0"/);
    assert.match(report, /skipped="0"/);
  });
});

test('Gradle replaces changed JetBrains installer assets and removes them from the development ZIP', { timeout: 330_000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'insrc-jb-gradle-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const source = join(root, 'release');
  const build = join(root, 'build');
  const init = join(root, 'isolated.gradle');
  await writeFile(init, `gradle.beforeProject { project ->
    project.layout.buildDirectory.set(project.file(project.findProperty('insrcInstallerTestOutput')))
}
`);
  async function buildPlugin(target?: string) {
    const env = { ...process.env, PATH: [dirname(process.execPath), process.env['PATH']].filter(Boolean).join(delimiter),
      INSRC_INSTALLER_ASSETS: target ? source : '', INSRC_INSTALLER_TARGET: target ?? '' };
    const result = spawnSync('./gradlew', ['--offline', '--console=plain', '-I', init,
      '--project-cache-dir', join(root, 'project-cache'), `-PinsrcInstallerTestOutput=${build}`, 'buildPlugin'],
    { cwd: jetbrainsPluginRoot, encoding: 'utf8', env, timeout: 150_000 });
    assert.equal(result.status, 0, `Gradle plugin build failed:\n${result.error ?? ''}\n${result.stdout}\n${result.stderr}`);
    const directory = join(build, 'distributions');
    const [archive, ...extra] = (await readdir(directory)).filter(file => file.endsWith('.zip'));
    assert.ok(archive);
    assert.equal(extra.length, 0);
    await verifyJetBrainsInstallerZip(join(directory, archive), target ? source : undefined, target);
  }
  const mac = { os: 'darwin', arch: 'arm64', baseline: 'package-test' } as const;
  await writeAssets(source, fixtureAssets(mac, 'qualified', script => `${script}\n# package A\n`));
  await buildPlugin('darwin-arm64');
  await writeAssets(source, fixtureAssets(mac, 'qualified', script => `${script}\n# package B\n`));
  await buildPlugin('darwin-arm64');
  await writeAssets(source, fixtureAssets({ os: 'linux', arch: 'arm64', baseline: 'package-test' }));
  await buildPlugin('linux-arm64');
  await buildPlugin();
});

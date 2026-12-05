import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { appendFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test, type TestContext } from 'node:test';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { bundleDelivery } from '../../src/installer/bundle-delivery.js';
import { readInstalledReceipt } from '../../src/installer/installed-receipt.js';
import { requireEnabledNativeTarget } from '../../src/installer/native-qualification.js';
import { canonicalJson, digest } from '../../src/installer/release-descriptor.js';
import { installationCoverage, launcherAdmission, publicationBase, publicationPrefix, readInstallerPublication } from '../../src/installer/release-publication.js';
import { qualificationScenario } from '../../src/installer/qualification-scenarios.mjs';
import { privateRuntimeIdentity } from '../../src/installer/runtime-policy.js';
import { spawnFixture, stopOwnedChildren } from '../../src/daemon/tools/__tests__/_proc.js';
import { resolveInstallerLaunchAsset } from '../../vscode-plugin/src/installer-assets.js';
import { describeQualificationEvidence } from '../installer-qualification-evidence.mjs';
import { verifyPromotionEvidence } from '../installer-promotion-evidence.mjs';
import { packageInstaller } from '../package-installer.mjs';
import { commitInstallerPublication } from '../promote-installer-candidate.mjs';
import { renderInstallerBootstrap } from '../render-installer-bootstrap.mjs';
import { createRun } from '../test-harness/context.mjs';
import { withRun } from '../test-harness/process.mjs';

const target = { os: process.platform === 'linux' ? 'linux' : 'darwin', arch: process.arch === 'x64' ? 'x64' : 'arm64', baseline: 'publisher-test' } as const;
const repository = 'insors-ai/insrc', tag = 'test-candidate';
const releaseId = 'candidate-two', prefix = publicationPrefix(releaseId, target), base = publicationBase(repository, tag);
const artefact = (name: string, body: string) => ({ url: base + '/' + prefix + name, sha256: digest(body), bytes: Buffer.byteLength(body) });
const payload = artefact('.zip', 'Exact application bytes');
const bootstrap = artefact('.bootstrap.mjs', 'Exact bootstrap'), native = artefact('.control.node', 'Exact native module');
const content = { schemaVersion: 3, kind: 'installer-release-content', inventorySha256: digest('canonical inventory'),
  manifest: { schemaVersion: 1, releaseId, sourceCommit: 'a'.repeat(40), target, runtime: privateRuntimeIdentity(target),
    payloadSha256: payload.sha256, daemonEntry: 'out/daemon/index.js', managerEntry: 'manager.mjs', tuiEntry: 'out/cli/index.js',
    protocolVersion: 1, compatiblePredecessors: ['candidate-one'], migrations: [] }, payload, bootstrap, native };

async function workspace(t: TestContext) {
  const root = await mkdtemp(join(await realpath('/tmp'), 'insrc-promotion-case-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('normal-installer-and-ide-reject-unpromoted-candidate', async t => {
  const root = await workspace(t), nativeKey = target.os + '-' + target.arch;
  const installer = renderInstallerBootstrap('posix', { [nativeKey]: { target, bootstrap, native } }, undefined,
    { url: 'https://qualification.invalid/release.launch-authority', releaseId });
  const directory = join(root, 'assets/installer'), script = join(directory, 'install.sh'), home = join(root, 'home');
  await mkdir(directory, { recursive: true });
  await writeFile(script, installer);
  await writeFile(join(directory, 'release.json'), canonicalJson({ ...content, bootstrap: { ...bootstrap, url: 'https://qualification.invalid/bootstrap.mjs' } }));
  await writeFile(join(directory, 'installer-assets.json'), canonicalJson({
    schemaVersion: 2, kind: 'installer-script-content', scriptVersion: releaseId, sourceCommit: content.manifest.sourceCommit,
    assets: { 'install.sh': { bytes: Buffer.byteLength(installer), sha256: digest(installer) } },
  }));
  await assert.rejects(promisify(execFile)('/bin/sh', [script, '--home', home, '--installation-id', 'proof'],
    { env: { PATH: '/usr/bin:/bin', HOME: root } }), /no public authority/);
  assert.equal((await resolveInstallerLaunchAsset(root, nativeKey, home, 'proof')).kind, 'unavailable');
  const delivery = { mode: 'bundle', repository, channel: tag } as const;
  const transport = (document: unknown, draft = false) => async (url: URL) => ({ status: 200, closed: Promise.resolve(),
    body: Readable.from([JSON.stringify(url.hostname === 'api.github.com'
      ? { draft, tag_name: tag, assets: [{ name: prefix + '.release.json', browser_download_url: base + '/' + prefix + '.release.json' }] }
      : document)]) });
  await assert.rejects(bundleDelivery(target, { transport: transport(content) }).resolve(delivery), /unqualified release descriptor/);
  await assert.rejects(bundleDelivery(target, { transport: transport(content, true) }).resolve(delivery), /Invalid GitHub release metadata/);
  await assert.rejects(readFile(join(home, 'install/controller.json')), { code: 'ENOENT' });
});

test('installed-legacy-offline-control-and-deferred-windows', { timeout: 9 * 60_000 }, async t => {
  const root = await workspace(t), directory = join(root, 'releases', releaseId);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const { schemaVersion: _version, kind: _type, ...body } = content;
  const legacy = { schemaVersion: 2, publication: 'qualified', ...body };
  await writeFile(join(directory, '.release.json'), canonicalJson(legacy));
  const receipt = await readInstalledReceipt(directory, target);
  assert.equal(receipt.mode, 'bundle');
  if (receipt.mode === 'bundle') assert.deepEqual(receipt.descriptor, legacy);
  assert.throws(() => requireEnabledNativeTarget({ os: 'win32', arch: 'arm64', baseline: 'windows' }), /deferred/);
  const title = 'bootstrap reuses verified cached runtime and control offline with quoted Unicode paths';
  const testFile = fileURLToPath(new URL('../../src/installer/__tests__/bootstrap.test.ts', import.meta.url));
  const policy = fileURLToPath(new URL('../../src/installer/qualification-time-budgets.mjs', import.meta.url));
  const child = spawnFixture(process.execPath, ['--import', policy, '--import', 'tsx', '--test',
    '--test-name-pattern=' + title, testFile], { stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, INSRC_QUALIFICATION_PROFILE: 'slow-vm' },
  });
  let output = '';
  child.stdout?.on('data', chunk => { output += String(chunk); });
  child.stderr?.on('data', chunk => { output += String(chunk); });
  try {
    assert.deepEqual(await once(child, 'close', { signal: t.signal }), [0, null], output);
    assert.ok(output.includes(' - ' + title + '\n'), output);
    assert.match(output, /^# pass 1$/m);
  } finally { await stopOwnedChildren([child]); }
});

test('promotion-rejects-fixtures-boolean-evidence-and-incomplete-or-mixed-receipts', async t => {
  const root = await workspace(t);
  const run = createRun(root, { mode: 'build' });
  await withRun(run, async scope => {
    await assert.rejects(packageInstaller(run, scope, { qualification: { nativeExecution: true } }), /explicit exact candidate promotion/);
    await assert.rejects(verifyPromotionEvidence(run, { target }, { 'manual-bundle': root }), /missing required/);
    const fixture = join(root, 'retained-fixture');
    await mkdir(fixture, { mode: 0o700 });
    await writeFile(join(fixture, 'test.log'), 'A controlled host result\n');
    const evidence = [await describeQualificationEvidence(fixture, 'test.log')];
    const closed = { confirmedClosed: true, actorClosed: true, daemonClosed: true, transportClosed: true,
      closureMode: 'owned-groups', evidenceErrors: [], cancellationErrors: [] };
    const sentinel = digest('protected');
    const report = { scope: 'host-smoke', resultCode: 0, runId: '3dbd3652-6919-4697-8955-ec5552f255a5',
      cleanup: closed, evidence, hostSentinel: { before: sentinel, after: sentinel } };
    const paths = Object.fromEntries(installationCoverage.map(key => [key, fixture]));
    await writeFile(join(fixture, 'phase.json'), JSON.stringify(report));
    await assert.rejects(verifyPromotionEvidence(run, { target }, paths), /passed exact guest phase/);
    await writeFile(join(fixture, 'phase.json'), JSON.stringify({ ...report, scope: 'guest-exact-candidate' }));
    await assert.rejects(verifyPromotionEvidence(run, { target }, paths), { code: 'ENOENT' });

    const candidateSha256 = digest('candidate set');
    const inventory = { target, candidateSha256 };
    const rows = Object.fromEntries(await Promise.all(installationCoverage.map(async (key, index) => {
      const directory = join(root, key), coordinatorRunId = '3dbd3652-6919-4697-8955-ec5552f255a' + index;
      const coordinator = join(root, '.insrc/tmp/test-harness/runs', coordinatorRunId);
      await mkdir(directory, { mode: 0o700 });
      await mkdir(coordinator, { recursive: true, mode: 0o700 });
      const scenario = qualificationScenario(key);
      const admission = { target, candidateSha256: index === 0 ? digest('foreign candidate') : candidateSha256,
        runId: '3abb3652-6919-4697-8955-ec5552f255a' + index,
        scenario, startedAt: '2026-12-05T13:00:00.000Z', deadlineAt: '2026-12-05T17:00:00.000Z',
        owner: { coordinatorRunId, actorNonce: digest(coordinatorRunId) }, protectedHostSha256: sentinel,
        environment: { platform: target.os, baseline: target.baseline, processArchitecture: target.arch,
          kernelArchitecture: target.arch, virtualization: target.os === 'darwin' ? 'utm' : 'orbstack', translation: 'native' } };
      const observationName = 'terminal.log';
      await writeFile(join(directory, observationName), 'Test-controlled observation');
      const observation = await describeQualificationEvidence(directory, observationName);
      const initial = { ...admission, schemaVersion: 1, kind: 'installer-exact-candidate-phase',
        runtime: content.manifest.runtime, finishedAt: '2026-12-05T14:00:00.000Z', outcome: 'passed', cleanup: 'confirmed',
        hostSentinel: report.hostSentinel, ownerClosure: observation, evidence: [observation], consumed: {},
        transition: scenario.id === 'native-control' ? null : {
          predecessor: { releaseId: 'candidate-one', sourceCommit: 'b'.repeat(40) }, successor: { releaseId, sourceCommit: content.manifest.sourceCommit },
        } };
      const phase = { ...report, scope: 'guest-exact-candidate', runId: coordinatorRunId, evidence: [observation] };
      async function save(receipt: typeof initial) {
        await writeFile(join(directory, 'exact-receipt.json'), JSON.stringify(receipt));
        const receiptRef = await describeQualificationEvidence(directory, 'exact-receipt.json');
        await writeFile(join(directory, 'phase.json'), JSON.stringify({ ...phase, evidence: [...phase.evidence, receiptRef] }));
      }
      await save(initial);
      return [key, { directory, coordinator, initial, admission, save, observationName }] as const;
    })));
    const completePaths = Object.fromEntries(Object.entries(rows).map(([key, row]) => [key, row.directory]));
    await assert.rejects(verifyPromotionEvidence(run, inventory, completePaths), /mixed candidate or target receipts/);
    const first = rows[installationCoverage[0]]!;
    await first.save({ ...first.initial, candidateSha256 });
    await appendFile(join(first.directory, first.observationName), '\nchanged');
    await assert.rejects(verifyPromotionEvidence(run, inventory, completePaths), /Retained qualification evidence changed/);
    await writeFile(join(first.directory, first.observationName), 'Test-controlled observation');
    const partial = { ...first.admission, candidateSha256 };
    await writeFile(join(first.directory, 'exact-phase-start.json'), JSON.stringify(partial));
    await writeFile(join(first.directory, 'exact-owner-evidence.json'), '{}');
    await writeFile(join(first.coordinator, 'exact-phase-start.json'), JSON.stringify(partial));
    await writeFile(join(first.coordinator, 'exact-phase-bound.json'), '{}');
    await writeFile(join(first.coordinator, 'exact-phase-coordinator.json'), JSON.stringify(run.record));
    await assert.rejects(verifyPromotionEvidence(run, inventory, completePaths),
      (error: NodeJS.ErrnoException) => error.code === 'ENOENT' && error.path?.endsWith('/exact-phase-released.json') === true);
  });
});

async function stagedTransaction(t: TestContext) {
  const root = await workspace(t), parent = join(root, 'export'), stage = join(parent, '.installer-promotion-stage');
  const destination = join(parent, prefix);
  await mkdir(stage, { recursive: true, mode: 0o700 });
  const contents = new Map([['.zip', 'Exact application bytes'], ['.bootstrap.mjs', 'Exact bootstrap'],
    ['.control.node', 'Exact native module'], ['.install.sh', 'Exact launcher'], ['.vsix', 'Exact VSIX'], ['.jetbrains.zip', 'Exact JetBrains ZIP']]
    .map(([suffix, bytes]) => [prefix + suffix, bytes]));
  const hashes = (suffix: string) => ({ bytes: Buffer.byteLength(contents.get(prefix + suffix)!), sha256: digest(contents.get(prefix + suffix)!) });
  const publication = readInstallerPublication({
    schemaVersion: 4, kind: 'installer-publication', repository, tag, candidateSha256: digest('sealed inventory'), content,
    contentSha256: digest(canonicalJson(content)), assets: { launcher: hashes('.install.sh'), vscode: hashes('.vsix'), jetbrains: hashes('.jetbrains.zip') },
    phases: Object.fromEntries(installationCoverage.map(key => [key, digest(key)])),
  }, { repository, tag, target });
  contents.set(prefix + '.release.json', canonicalJson(publication) + '\n');
  contents.set(prefix + '.launch-authority', launcherAdmission(publication));
  for (const [name, bytes] of contents) await writeFile(join(stage, name), bytes, { mode: 0o600 });
  const files = new Map([...contents].map(([name, bytes]) => [name, { bytes: Buffer.byteLength(bytes), sha256: digest(bytes) }]));
  const run = createRun(root, { mode: 'build' });
  return { run, root, parent, stage, destination, contents, files };
}

test('promotion-retains-exact-payload-launcher-and-ide-archive-digests', async t => {
  const { run, contents, ...fixture } = await stagedTransaction(t);
  await withRun(run, async scope => {
    assert.equal(await commitInstallerPublication(run, scope, { ...fixture, async reverify() { run.assertOwner(); } }), 'published');
    for (const [name, bytes] of contents) assert.deepEqual(await readFile(join(fixture.destination, name)), Buffer.from(bytes));
    const descriptor = await readFile(join(fixture.destination, prefix + '.release.json'), 'utf8');
    const assets = [...contents].map(([name, bytes]) => ({ name, size: Buffer.byteLength(bytes), browser_download_url: base + '/' + name }));
    const fromRelease = (rows: typeof assets) => async (url: URL) => ({ status: 200, closed: Promise.resolve(),
      body: Readable.from([url.hostname === 'api.github.com' ? JSON.stringify({ draft: false, tag_name: tag, assets: rows }) : descriptor]) });
    const delivery = { mode: 'bundle', repository, channel: tag } as const;
    const installed = await bundleDelivery(target, { transport: fromRelease(assets) }).resolve(delivery);
    assert.equal(installed.kind, 'bundle');
    if (installed.kind !== 'bundle') throw Error('Expected the qualified bundle offer');
    assert.deepEqual(installed.manifest, content.manifest);
    assert.equal(installed.descriptor?.schemaVersion, 2);
    await assert.rejects(bundleDelivery(target, { transport: fromRelease(assets.filter(asset => !asset.name.endsWith('.vsix'))) }).resolve(delivery),
      /Published installer asset differs/);
  });
});

test('promotion-conflict-interruption-and-idempotent-retry', async t => {
  const { run, ...fixture } = await stagedTransaction(t);
  await withRun(run, async scope => {
    const input = { ...fixture, async reverify() { run.assertOwner(); } };
    await assert.rejects(commitInstallerPublication(run, scope, { ...input, async reverify() { throw Error('Qualification changed'); } }), /Qualification changed/);
    await assert.rejects(commitInstallerPublication(run, { stopped: true }, input), /promotion was interrupted/);
    await assert.rejects(readFile(join(fixture.destination, prefix + '.release.json')), { code: 'ENOENT' });
    assert.equal(await commitInstallerPublication(run, scope, input), 'published');
    assert.equal(await commitInstallerPublication(run, scope, input), 'existing');
    const file = join(fixture.destination, prefix + '.vsix');
    await writeFile(file, 'different');
    await assert.rejects(commitInstallerPublication(run, scope, input), /Immutable publication file differs/);
    assert.equal(await readFile(file, 'utf8'), 'different');
  });
});

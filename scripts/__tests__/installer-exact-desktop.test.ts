import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, open, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { ZipFile } from 'yazl';
import { resolveInstallerLaunchAsset } from '../../vscode-plugin/src/installer-assets.js';
import { digest } from '../../src/installer/release-descriptor.js';
import { bindExactIdePackage, verifyExactIdeObservation } from '../installer-exact-desktop.mjs';
import { openInstallerPrivateDelivery } from '../installer-private-delivery.mjs';
import { readInstallerIdeControls } from '../installer-qualification-archives.mjs';
import { describeQualificationEvidence } from '../installer-qualification-evidence.mjs';
import { renderInstallerBootstrap } from '../render-installer-bootstrap.mjs';
import { verifyPhaseClosure } from '../run-installer-qualification-cycle.mjs';

async function zip(files: Record<string, Buffer | string>) {
  const archive = new ZipFile();
  for (const [name, bytes] of Object.entries(files)) archive.addBuffer(Buffer.from(bytes), name);
  archive.end();
  const chunks: Buffer[] = [];
  for await (const chunk of archive.outputStream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

for (const surface of ['vscode', 'jetbrains'] as const) {
  test(`packaged ${surface} script bytes require the live and correctly scoped owner`, async t => {
    const root = await mkdtemp(join(await realpath('/tmp'), 'iq-desktop-'));
    const previousHint = process.env['INSRC_EXACT_QUALIFICATION'];
    t.after(async () => {
      if (previousHint === undefined) delete process.env['INSRC_EXACT_QUALIFICATION'];
      else process.env['INSRC_EXACT_QUALIFICATION'] = previousHint;
      await rm(root, { recursive: true, force: true });
    });
    const host = { os: process.platform, arch: process.arch, baseline: 'test-native' };
    const target = host.os + '-' + host.arch;
    const before = 'release-a', after = 'release-b';
    async function makePackage(releaseId: string, version: string) {
      const sourceCommit = digest(releaseId).slice(0, 40);
      const endpoint = 'https://qualification.invalid/' + releaseId + '/';
      const native = { sha256: 'a'.repeat(64), url: endpoint + 'control.node' };
      const bootstrap = { sha256: 'b'.repeat(64), url: endpoint + 'bootstrap.mjs' };
      const descriptor = { schemaVersion: 3, kind: 'installer-release-content', manifest: { target: host, releaseId, sourceCommit }, bootstrap, native };
      const script = renderInstallerBootstrap('posix', { [target]: { target: host, bootstrap, native } });
      const metadata = { schemaVersion: 2, kind: 'installer-script-content', scriptVersion: releaseId, sourceCommit,
        assets: { 'install.sh': { bytes: Buffer.byteLength(script), sha256: digest(script) } } };
      const resources = { 'install.sh': script, 'release.json': JSON.stringify(descriptor), 'installer-assets.json': JSON.stringify(metadata) };
      const resourceEntries = (prefix: string) => Object.fromEntries(Object.entries(resources).map(([name, bytes]) => [prefix + name, bytes]));
      const path = releaseId + (surface === 'vscode' ? '.vsix' : '.zip');
      const bytes = surface === 'vscode' ? await zip({
        'extension.vsixmanifest': `<PackageManifest><Metadata><Identity Id="insrc-vscode" Publisher="insors" Version="${version}" TargetPlatform="${target}"/></Metadata></PackageManifest>`,
        'extension/package.json': JSON.stringify({ name: 'insrc-vscode', publisher: 'insors', version }),
        ...resourceEntries('extension/assets/installer/'),
      }) : await zip({
        [`insrc-jetbrains/lib/insrc-jetbrains-${version}.jar`]: await zip({
          'META-INF/plugin.xml': `<idea-plugin><id>ai.insors.insrc</id><version>${version}</version></idea-plugin>`,
          ...resourceEntries('insrc/installer/'),
        }),
      });
      await writeFile(join(root, path), bytes);
      const reference = await describeQualificationEvidence(root, path, { singleLink: true });
      const file = await open(join(root, path));
      let controls;
      try { controls = await readInstallerIdeControls(file, reference.bytes, surface, version, target); }
      finally { await file.close(); }
      assert.deepEqual(controls.script, Buffer.from(script));
      const directory = join(root, releaseId, 'assets/installer');
      await mkdir(directory, { recursive: true });
      for (const [name, content] of Object.entries(resources)) {
        await writeFile(join(directory, name), name === 'install.sh' ? controls.script : content);
      }
      return { reference, controls: { ...controls, scriptSha256: digest(controls.script) }, version };
    }
    const older = await makePackage(before, '1.0.0'), newer = await makePackage(after, '2.0.0');
    for (const mode of ['bundle', 'dev'] as const) {
      const base = join(root, mode), home = join(base, 'home'), scratch = join(base, 'scratch');
      await mkdir(base, { mode: 0o700 }); await mkdir(home, { mode: 0o700 }); await mkdir(scratch, { mode: 0o700 });
      const installationId = 'exact-test';
      const scope = { target: host, mode, surface, home, scratch, installationId, runId: 'phase-a',
        coordinatorRunId: 'coordinator-a', actorNonce: 'c'.repeat(64), candidateSha256: 'd'.repeat(64), scenarioId: 'install-upgrade' };
      const olderScript = { releaseId: before, sha256: older.controls.scriptSha256 };
      const newerScript = { releaseId: after, sha256: newer.controls.scriptSha256 };
      const broker = await openInstallerPrivateDelivery({ root, scope, assertOwner() {}, assets: new Map(), descriptors: {},
        ideScripts: { predecessor: olderScript, successor: newerScript } });
      try {
        process.env['INSRC_EXACT_QUALIFICATION'] = broker.hint;
        const hint = JSON.parse(broker.hint);
        const request = ({ releaseId, sha256 }: typeof olderScript, secret = hint.secret) => new Promise<number>((resolve, reject) => {
          get({ socketPath: join(base, 'qualification.sock'), path: `/ide/${releaseId}/${sha256}`, agent: false,
            headers: { 'x-insrc-qualification-scope': hint.scopeHeader, 'x-insrc-qualification-secret': secret } }, response => {
            response.resume();
            resolve(response.statusCode ?? 0);
          }).on('error', reject);
        });
        assert.equal(await request(olderScript, 'e'.repeat(64)), 403);
        assert.equal(await request(newerScript), 403);
        if (surface === 'vscode') {
          assert.equal((await resolveInstallerLaunchAsset(join(root, before), target, home, 'wrong-installation')).kind, 'unavailable');
          assert.equal((await resolveInstallerLaunchAsset(join(root, before), target, home, installationId)).kind, 'available');
        } else assert.equal(await request(olderScript), 204);
        for (const releaseId of [before, after]) {
          const script = join(root, releaseId, 'assets/installer/install.sh');
          const { stdout } = await promisify(execFile)('/bin/sh', [script, '--inspect', '--home', home, '--installation-id', installationId],
            { env: { INSRC_EXACT_QUALIFICATION: broker.hint } });
          assert.deepEqual(JSON.parse(stdout), { schemaVersion: 1, installationId, target: host, status: 'missing' });
        }
        broker.advance();
        assert.equal(await request(olderScript), 403);
        if (surface === 'vscode') {
          assert.equal((await resolveInstallerLaunchAsset(join(root, after), target, home, installationId)).kind, 'available');
        } else assert.equal(await request(newerScript), 204);
        assert.deepEqual((await broker.observe()).authorizedIde, { predecessor: olderScript, successor: newerScript });
        for (const [role, pkg] of [['predecessor', older], ['successor', newer]] as const) {
          const bound = await bindExactIdePackage(root, pkg.reference, role, pkg.controls, pkg.version);
          await assert.rejects(bindExactIdePackage(root, { ...pkg.reference, sha256: 'f'.repeat(64) }, role, pkg.controls, pkg.version), /sealed archive/);
          const expected = { endpoint: join(home, 'daemon.sock'), releaseId: bound.releaseId, packageVersion: bound.version, scriptSha256: bound.scriptSha256 };
          const report = { ...expected, ok: true, operationId: 'op-1', instanceId: 'native-daemon', sawTui: true, consent: true };
          assert.deepEqual(verifyExactIdeObservation(report, expected), { operationId: 'op-1', instanceId: 'native-daemon' });
          assert.throws(() => verifyExactIdeObservation({ ...report, consent: false }, expected), /did not observe/);
          assert.throws(() => verifyExactIdeObservation({ ...report, scriptSha256: '0'.repeat(64) }, expected), /did not observe/);
          assert.throws(() => verifyExactIdeObservation({ ...report, endpoint: '/wrong.sock' }, expected), /did not observe/);
        }
      } finally { await broker.close(); }
      if (surface === 'vscode') assert.equal((await resolveInstallerLaunchAsset(join(root, after), target, home, installationId)).kind, 'unavailable');
    }
  });

  test(`packaged-${surface}-consumes-exact-archive-and-terminal-script-in-both-modes`, async t => {
    const index = process.env['INSRC_DESKTOP_SMOKE_INDEX'] ?? '.insrc/tmp/desktop-host-smoke.json';
    let files;
    try { files = JSON.parse(await readFile(index, 'utf8')); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      t.skip('An owned native desktop smoke has not been supplied');
      return;
    }
    for (const mode of ['bundle', 'dev'] as const) {
      const directory = files[surface]?.[mode]?.evidenceRoot;
      assert.equal(typeof directory, 'string', `Missing the owned ${surface} ${mode} run`);
      const phase = await verifyPhaseClosure(directory);
      assert.deepEqual(phase.phase, files[surface][mode].phase);
      assert.equal(phase.report.scope, 'host-smoke');
      assert.equal(phase.report.resultCode, 0);
      const receipt = JSON.parse(await readFile(join(directory, 'desktop-host-smoke.json'), 'utf8'));
      assert.equal(receipt.kind, 'installer-exact-host-smoke');
      assert.deepEqual(receipt.scenario, { id: 'install-upgrade', surface, mode });
      assert.equal(receipt.outcome, 'passed');
      assert.equal(receipt.cleanup, 'confirmed');
      assert.equal(receipt.candidateSha256, files.candidateSha256);
      const older = surface === 'vscode' ? 'predecessorVscode' : 'predecessorJetbrains';
      const prior = JSON.parse(await readFile(join(directory, surface + '-install.desktop.json'), 'utf8'));
      const next = JSON.parse(await readFile(join(directory, surface + '-upgrade.desktop.json'), 'utf8'));
      assert.equal(prior.archive.sha256, receipt.consumed[older].sha256);
      assert.equal(next.archive.sha256, receipt.consumed[surface].sha256);
      assert.notEqual(prior.packageVersion, next.packageVersion);
      assert.equal(prior.endpoint, next.endpoint);
      assert.equal(prior.selected?.releaseId ?? prior.releaseId, receipt.transition.predecessor.releaseId);
      assert.equal(next.selected?.releaseId ?? next.releaseId, receipt.transition.successor.releaseId);
      assert.notEqual(prior.daemon?.instanceId ?? prior.instanceId, next.daemon?.instanceId ?? next.instanceId);
    }
  });
}

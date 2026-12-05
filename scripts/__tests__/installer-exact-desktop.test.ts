import assert from 'node:assert/strict';
import { mkdir, mkdtemp, open, realpath, rm, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';
import { ZipFile } from 'yazl';
import { resolveInstallerLaunchAsset } from '../../vscode-plugin/src/installer-assets.js';
import { digest } from '../../src/installer/release-descriptor.js';
import { bindExactIdePackage, verifyExactIdeObservation } from '../installer-exact-desktop.mjs';
import { openInstallerPrivateDelivery } from '../installer-private-delivery.mjs';
import { readInstallerIdeControls } from '../installer-qualification-archives.mjs';
import { describeQualificationEvidence } from '../installer-qualification-evidence.mjs';

async function zip(files: Record<string, Buffer | string>) {
  const archive = new ZipFile();
  for (const [name, bytes] of Object.entries(files)) archive.addBuffer(Buffer.from(bytes), name);
  archive.end();
  const chunks: Buffer[] = [];
  for await (const chunk of archive.outputStream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

for (const surface of ['vscode', 'jetbrains'] as const) {
  test(`packaged-${surface}-consumes-exact-archive-and-terminal-script-in-both-modes`, async t => {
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
    const native = { sha256: 'a'.repeat(64) }, bootstrap = { sha256: 'b'.repeat(64) };
    async function makePackage(releaseId: string, version: string) {
      const sourceCommit = digest(releaseId).slice(0, 40);
      const descriptor = { schemaVersion: 3, kind: 'installer-release-content', manifest: { target: host, releaseId, sourceCommit }, bootstrap, native };
      const script = [
        '#!/bin/sh', 'case "$target" in', target + ')', `bootstrap_sha='${bootstrap.sha256}'`, `native_sha='${native.sha256}'`, ';;', 'esac',
        '# ' + releaseId,
      ].join('\n');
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
      for (const [name, content] of Object.entries(resources)) await writeFile(join(directory, name), content);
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
        broker.advance();
        assert.equal(await request(olderScript), 403);
        if (surface === 'vscode') {
          assert.equal((await resolveInstallerLaunchAsset(join(root, after), target, home, installationId)).kind, 'available');
        } else assert.equal(await request(newerScript), 204);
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
}

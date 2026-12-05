import assert from 'node:assert/strict';
import { link, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { parseReleaseDescriptor } from '../../src/installer/release-descriptor.js';
import { createDevSourceOffer } from '../../src/installer/dev.js';
import { privateRuntimeIdentity, runtimePolicy, runtimeProfile } from '../../src/installer/runtime-policy.js';
import { createCandidateInventory, verifyCandidateInventory, verifyExactCandidatePhase } from '../installer-qualification-candidate.mjs';
import { describeQualificationEvidence } from '../installer-qualification-evidence.mjs';

const target = { os: 'darwin', arch: 'arm64', baseline: 'macos-15' } as const;
const runtimeIdentity = privateRuntimeIdentity(target);
const runtime = { nodeVersion: runtimePolicy.nodeVersion, npmVersion: runtimePolicy.npmVersion, abi: '127' };
const source = { repository: 'https://example.invalid/qualification.git', branch: 'installer' };
const predecessor = { releaseId: 'bundle-1', sourceCommit: 'a'.repeat(40) };
const successor = { releaseId: 'bundle-2', sourceCommit: 'b'.repeat(40) };

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'insrc-candidate-contract-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  async function file(path: string, body: string) {
    await writeFile(join(root, path), body);
    return describeQualificationEvidence(root, path);
  }
  const predecessorBundle = await file('before.zip', 'First application bundle');
  const successorBundle = await file('after.zip', 'Second application bundle');
  const manifest = (release: typeof predecessor, payloadSha256: string, compatiblePredecessors: string[]) => ({
    schemaVersion: 1, ...release, target, runtime: runtimeIdentity, payloadSha256, daemonEntry: 'out/daemon/index.js',
    managerEntry: 'manager.mjs', tuiEntry: 'out/cli/index.js', protocolVersion: 1, compatiblePredecessors, migrations: [],
  });
  const runtimeProfileData = runtimeProfile(target);
  const content = {
    schemaVersion: 1, kind: 'installer-qualification-candidate', target, runtime, source, predecessor, successor,
    ide: { vscode: { predecessor: '1.0', successor: '2.0' }, jetbrains: { successor: '2.0' } },
    artifacts: {
      predecessorBundle, successorBundle,
      predecessorManifest: await file('before.json', JSON.stringify(manifest(predecessor, predecessorBundle.sha256, []))),
      successorManifest: await file('after.json', JSON.stringify(manifest(successor, successorBundle.sha256, [predecessor.releaseId]))),
      launcher: await file('install.sh', '#!/bin/sh'),
      bootstrap: await file('bootstrap.mjs', 'export {};'),
      nativeBinding: await file('control.node', 'control binding fixture'),
      runtimeArchive: { path: 'runtime.tar.gz', bytes: runtimeProfileData.archiveBytes, sha256: runtimeIdentity.sha256 },
      runtimeExecutable: { path: 'node', bytes: 1, sha256: runtimeProfileData.nodeSha256 },
      vscode: await file('after.vsix', 'VS Code successor archive'),
      predecessorVscode: await file('before.vsix', 'VS Code predecessor archive'),
      jetbrains: await file('idea.zip', 'JetBrains successor archive'),
    },
  };
  const sealed = createCandidateInventory(content);
  const expected = {
    target, candidateSha256: sealed.candidateSha256, runId: 'owned-run-ab',
    scenario: { id: 'install-upgrade', mode: 'bundle', surface: 'vscode' },
    environment: { platform: target.os, osVersion: '15.7', kernelVersion: '24.6.0', baseline: target.baseline,
      processArchitecture: target.arch, kernelArchitecture: target.arch, virtualization: 'utm', translation: 'native',
      filesystem: 'apfs', profile: 'slow-vm' },
    startedAt: '2026-12-05T08:00:00Z', deadlineAt: '2026-12-05T12:00:00Z',
  };
  const consumed = Object.fromEntries(Object.entries(content.artifacts)
    .filter(([role]) => role !== 'jetbrains').map(([role, { bytes, sha256 }]) => [role, { bytes, sha256 }]));
  const receipt = {
    schemaVersion: 1, kind: 'installer-exact-candidate-phase', ...expected, runtime,
    finishedAt: '2026-12-05T09:00:00Z', outcome: 'passed', cleanup: 'confirmed',
    hostSentinel: { before: '1'.repeat(64), after: '1'.repeat(64) },
    consumed, transition: { predecessor, successor }, evidence: [await file('observed.log', 'phase output fixture')],
  };
  return { root, content, sealed, expected, receipt, file, manifest };
}

test('sealed-candidate-inventory-rejects-role-digest-and-target-mismatch', async t => {
  const { root, content, sealed, file, manifest } = await fixture(t);
  const relocated = createCandidateInventory({
    ...content, artifacts: Object.fromEntries(Object.entries(content.artifacts)
      .reverse().map(([role, item]) => [role, { ...item, path: 'other/' + item.path }])),
  });
  assert.equal(relocated.candidateSha256, sealed.candidateSha256);
  assert.throws(() => createCandidateInventory({ ...content, target: { ...target, arch: 'x64' } }), /pinned target/);
  assert.throws(() => createCandidateInventory({ ...content, artifacts: { ...content.artifacts, launcher: undefined } }), /inventory/);
  assert.throws(() => createCandidateInventory({ ...content, artifacts: { ...content.artifacts,
    launcher: { ...content.artifacts.launcher, path: 'AFTER.VSIX' } } }), /aliased/);
  assert.throws(() => parseReleaseDescriptor(sealed, { target }), /descriptor/);
  await assert.rejects(verifyCandidateInventory(root, { ...sealed, candidateSha256: '0'.repeat(64) }), /digest mismatch/);

  const wrongManifest = await file('wrong.json', JSON.stringify(manifest(successor, 'c'.repeat(64), [predecessor.releaseId])));
  const wrong = createCandidateInventory({ ...content, artifacts: { ...content.artifacts, successorManifest: wrongManifest } });
  await assert.rejects(verifyCandidateInventory(root, wrong), /does not bind/);

  await writeFile(join(root, 'after.zip'), 'Replaced application bundle');
  await assert.rejects(verifyCandidateInventory(root, sealed), /digest or size mismatch: successorBundle/);
});

test('retained-exact-receipt-rejects-ambiguous-scenario-and-legacy-format-alias', async t => {
  const { root, content, sealed, expected, receipt } = await fixture(t);
  assert.deepEqual(await verifyExactCandidatePhase(root, receipt, expected, sealed), receipt);
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, kind: 'legacy' }, expected, sealed), /phase receipt/);
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, runId: 'other-run' }, expected, sealed), /admission/);
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, finishedAt: '2026-12-05T13:00:00Z' }, expected, sealed), /deadline/);
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, cleanup: 'uncertain' }, expected, sealed), /closed result/);
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, consumed: {} }, expected, sealed), /consumption/);
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt,
    consumed: { ...receipt.consumed, vscode: { bytes: content.artifacts.vscode.bytes, sha256: 'e'.repeat(64) } },
  }, expected, sealed), /different artifact: vscode/);

  const dev = { ...expected, scenario: { ...expected.scenario, mode: 'dev' } };
  const devReceipt = { ...receipt, ...dev, consumed: Object.fromEntries(Object.entries(receipt.consumed)
    .filter(([role]) => !/(Bundle|Manifest)$/.test(role))) };
  await assert.rejects(verifyExactCandidatePhase(root, devReceipt, dev, sealed), /selected release transition/);
  const observed = ({ sourceCommit }: typeof predecessor) => {
    const { releaseId } = createDevSourceOffer({
      kind: 'dev-source', delivery: { mode: 'dev', ...source }, sourceCommit, target,
      runtime: runtimeIdentity, recipeVersion: 'dev-v2-app-only',
    });
    return { sourceCommit, releaseId };
  };
  devReceipt.transition = { predecessor: observed(predecessor), successor: observed(successor) };
  assert.deepEqual(await verifyExactCandidatePhase(root, devReceipt, dev, sealed), devReceipt);

  await link(join(root, 'observed.log'), join(root, 'alias.log'));
  await assert.rejects(verifyExactCandidatePhase(root, receipt, expected, sealed), /hard link/);
});

import assert from 'node:assert/strict';
import { access, copyFile, link, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { ZipFile } from 'yazl';
import { digest, parseReleaseDescriptor } from '../../src/installer/release-descriptor.js';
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

async function zip(files: Record<string, string | Buffer>): Promise<Buffer> {
  const archive = new ZipFile();
  for (const [name, value] of Object.entries(files)) archive.addBuffer(Buffer.from(value), name);
  archive.end();
  const chunks: Buffer[] = [];
  for await (const chunk of archive.outputStream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'insrc-candidate-contract-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  async function file(path: string, body: string | Buffer) {
    await writeFile(join(root, path), body);
    return describeQualificationEvidence(root, path);
  }
  const bootstrap = await file('bootstrap.mjs', 'export {};');
  const nativeBytes = Buffer.alloc(64);
  nativeBytes.writeUInt32LE(0xfeedfacf);
  nativeBytes.writeUInt32LE(0x0100000c, 4);
  nativeBytes.writeUInt32LE(6, 12);
  const nativeBinding = await file('control.node', nativeBytes);
  const archiveInventory = new Map<string, string>();
  async function bundle(path: string, entry: string, control = nativeBytes) {
    const files = { 'out/daemon/index.js': entry, 'out/cli/index.js': 'export {};', 'manager.mjs': 'export {};',
      'bootstrap.mjs': 'export {};', 'native/control.node': control };
    const inventory = JSON.stringify({ schemaVersion: 1, files: Object.entries(files).map(([path, content]) => ({
      path, bytes: Buffer.byteLength(content), sha256: digest(content), mode: 0o644,
    })) });
    const reference = await file(path, await zip({ ...files, 'inventory.json': inventory }));
    archiveInventory.set(reference.sha256, digest(inventory));
    return reference;
  }
  const predecessorBundle = await bundle('before.zip', 'First application bundle');
  const successorBundle = await bundle('after.zip', 'Second application bundle');
  const manifest = (release: typeof predecessor, payloadSha256: string, compatiblePredecessors: string[]) => ({
    schemaVersion: 1, ...release, target, runtime: runtimeIdentity, payloadSha256, daemonEntry: 'out/daemon/index.js',
    managerEntry: 'manager.mjs', tuiEntry: 'out/cli/index.js', protocolVersion: 1, compatiblePredecessors, migrations: [],
  });
  const before = manifest(predecessor, predecessorBundle.sha256, []);
  const after = manifest(successor, successorBundle.sha256, [predecessor.releaseId]);
  const launcherSource = `#!/bin/sh\ncase "$target" in\ndarwin-arm64)\nbootstrap_sha='${bootstrap.sha256}'\nnative_sha='${nativeBinding.sha256}'\n;;\nesac\n`;
  const launcher = await file('install.sh', launcherSource);
  const descriptor = (release: typeof before) => JSON.stringify({ manifest: release, bootstrap, native: nativeBinding,
    inventorySha256: archiveInventory.get(release.payloadSha256) });
  const vsix = (version: string, release: typeof before, platform: string = 'darwin-arm64') => zip({
    'extension.vsixmanifest': `<PackageManifest><Metadata><Identity Id="insrc-vscode" Publisher="insors" Version="${version}" TargetPlatform="${platform}" /></Metadata></PackageManifest>`,
    'extension/package.json': JSON.stringify({ name: 'insrc-vscode', publisher: 'insors', version }),
    'extension/assets/installer/release.json': descriptor(release),
    'extension/assets/installer/install.sh': launcherSource,
  });
  const plugin = await zip({
    'META-INF/plugin.xml': '<idea-plugin><id>ai.insors.insrc</id><version>2.0</version></idea-plugin>',
    'insrc/installer/release.json': descriptor(after),
    'insrc/installer/install.sh': launcherSource,
  });
  const runtimeProfileData = runtimeProfile(target);
  const content = {
    schemaVersion: 1, kind: 'installer-qualification-candidate', target, runtime, source, predecessor, successor,
    ide: { vscode: { predecessor: '1.0', successor: '2.0' }, jetbrains: { successor: '2.0' } },
    artifacts: {
      predecessorBundle, successorBundle,
      predecessorManifest: await file('before.json', JSON.stringify(before)),
      successorManifest: await file('after.json', JSON.stringify(after)),
      launcher, bootstrap, nativeBinding,
      runtimeArchive: { path: 'runtime.tar.gz', bytes: runtimeProfileData.archiveBytes, sha256: runtimeIdentity.sha256 },
      runtimeExecutable: { path: 'node', bytes: 1, sha256: runtimeProfileData.nodeSha256 },
      vscode: await file('after.vsix', await vsix('2.0', after)),
      predecessorVscode: await file('before.vsix', await vsix('1.0', before)),
      jetbrains: await file('idea.zip', await zip({ 'insrc-jetbrains/lib/insrc-jetbrains-2.0.jar': plugin })),
    },
  };
  const sealed = createCandidateInventory(content);
  const expected = {
    target, candidateSha256: sealed.candidateSha256, runId: 'owned-run-ab',
    scenario: { id: 'install-upgrade', mode: 'bundle', surface: 'vscode' },
    environment: { platform: target.os, osVersion: '15.7', kernelVersion: '24.6.0', baseline: target.baseline,
      processArchitecture: target.arch, kernelArchitecture: target.arch, virtualization: 'utm', translation: 'native',
      filesystem: 'apfs', profile: 'slow-vm' },
    owner: { coordinatorRunId: 'coordinator-a', actorNonce: '3'.repeat(64) },
    protectedHostSha256: '1'.repeat(64),
    startedAt: '2026-12-05T08:00:00Z', deadlineAt: '2026-12-05T12:00:00Z',
  };
  const consumed = Object.fromEntries(Object.entries(content.artifacts)
    .filter(([role]) => role !== 'jetbrains').map(([role, { bytes, sha256 }]) => [role, { bytes, sha256 }]));
  function childRecord(admission: typeof expected) {
    return { runId: admission.owner.coordinatorRunId, childId: 'aa907e4a-aa42-4212-a924-95e9e4aa55ba', phaseRunId: admission.runId,
      candidateSha256: admission.candidateSha256, actorNonce: admission.owner.actorNonce, scenario: admission.scenario };
  }
  async function retainClosure(name: string, admission: typeof expected) {
    const child = childRecord(admission);
    const { candidateSha256, runId, owner, scenario } = admission;
    const closure = {
      schemaVersion: 1, kind: 'installer-exact-candidate-closure', candidateSha256, runId, owner, scenario,
      confirmedClosed: true, closureMode: 'owned-groups', cancellationErrors: [], evidenceErrors: [],
      journals: {
        admissions: await file(name + '-admitted.jsonl', JSON.stringify(child) + '\n'),
        closes: await file(name + '-closed.jsonl', JSON.stringify({ ...child, closedAt: '2026-12-05T08:59:59Z', timedOut: false, launchError: null }) + '\n'),
        disposals: await file(name + '-disposed.jsonl', JSON.stringify({ ...child, state: 'closed' }) + '\n'),
      },
    };
    return { closure, ownerClosure: await file(name + '-owner.json', JSON.stringify(closure)) };
  }
  const { closure, ownerClosure } = await retainClosure('bundle', expected);
  const receipt = {
    schemaVersion: 1, kind: 'installer-exact-candidate-phase', ...expected, runtime,
    finishedAt: '2026-12-05T09:00:00Z', outcome: 'passed', cleanup: 'confirmed', ownerClosure,
    hostSentinel: { before: expected.protectedHostSha256, after: expected.protectedHostSha256 },
    consumed, transition: { predecessor, successor }, evidence: [await file('observed.log', 'phase output fixture')],
  };
  return { root, content, sealed, expected, receipt, closure, childRecord, retainClosure, file, manifest, after, bundle, vsix };
}

test('sealed-candidate-inventory-rejects-role-digest-and-target-mismatch', async t => {
  const { root, content, sealed, file, manifest, after, bundle, vsix } = await fixture(t);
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
  const invalidZip = await file('invalid.zip', 'Matching content digest on bytes that are not a ZIP');
  const invalidManifest = await file('invalid.json', JSON.stringify(manifest(successor, invalidZip.sha256, [predecessor.releaseId])));
  const malformed = createCandidateInventory({ ...content, artifacts: { ...content.artifacts,
    successorBundle: invalidZip, successorManifest: invalidManifest } });
  await assert.rejects(verifyCandidateInventory(root, malformed), /successor application ZIP is invalid/);
  const foreignControl = Buffer.alloc(64);
  foreignControl.writeUInt32LE(0xfeedfacf);
  foreignControl.writeUInt32LE(0x01000007, 4);
  foreignControl.writeUInt32LE(6, 12);
  const wrongTargetBundle = await bundle('wrong-target.zip', 'Wrong architecture', foreignControl);
  const wrongTargetManifest = await file('wrong-target.json', JSON.stringify(manifest(successor, wrongTargetBundle.sha256, [predecessor.releaseId])));
  const wrongTargetPayload = createCandidateInventory({ ...content, artifacts: { ...content.artifacts,
    successorBundle: wrongTargetBundle, successorManifest: wrongTargetManifest } });
  await assert.rejects(verifyCandidateInventory(root, wrongTargetPayload), /native binding is not a library/i);
  const swapped = createCandidateInventory({ ...content, artifacts: { ...content.artifacts,
    vscode: content.artifacts.jetbrains, jetbrains: content.artifacts.vscode } });
  await assert.rejects(verifyCandidateInventory(root, swapped), /missing extension\.vsixmanifest/);
  const wrongTarget = await file('wrong.vsix', await vsix('2.0', after, 'linux-arm64'));
  const wrongIde = createCandidateInventory({ ...content, artifacts: { ...content.artifacts, vscode: wrongTarget } });
  await assert.rejects(verifyCandidateInventory(root, wrongIde), /VSIX identity, version or native target mismatch/);
  const controlSwap = createCandidateInventory({ ...content, artifacts: { ...content.artifacts,
    bootstrap: content.artifacts.nativeBinding, nativeBinding: content.artifacts.bootstrap } });
  await assert.rejects(verifyCandidateInventory(root, controlSwap), /control bytes do not match role: bootstrap/);

  await writeFile(join(root, 'after.zip'), await readFile(join(root, 'before.zip')));
  await assert.rejects(verifyCandidateInventory(root, sealed), /digest or size mismatch: successorBundle/);
});

test('retained-exact-receipt-rejects-ambiguous-scenario-and-legacy-format-alias', async t => {
  const { root, content, sealed, expected, receipt, closure, childRecord, retainClosure, file } = await fixture(t);
  await assert.rejects(verifyExactCandidatePhase(root, receipt, expected, sealed), /requires a verified staged inventory/);
  const ambiguous = { ...receipt, scenario: { ...expected.scenario, surfaces: ['vscode', 'jetbrains'] } };
  await assert.rejects(verifyExactCandidatePhase(root, ambiguous, { ...expected, scenario: ambiguous.scenario }, sealed), /phase receipt/);
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, kind: 'legacy' }, expected, sealed), /phase receipt/);
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, runId: 'other-run' }, expected, sealed), /admission/);
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, finishedAt: '2026-12-05T13:00:00Z' }, expected, sealed), /deadline/);
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, cleanup: 'uncertain' }, expected, sealed), /closed result/);
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, hostSentinel: { before: '9'.repeat(64), after: '9'.repeat(64) } },
    expected, sealed), /unchanged host sentinel/);
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, ownerClosure: null }, expected, sealed), /closed result/);
  const stale = await file('stale.json', JSON.stringify({ ...closure, owner: { ...closure.owner, actorNonce: '4'.repeat(64) } }));
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, ownerClosure: stale }, expected, sealed), /owner closure identity mismatch/);
  const unrelated = await file('unrelated.jsonl', JSON.stringify({ ...childRecord(expected),
    childId: 'ed751e86-a421-41cc-ad80-3aea6ba86805', state: 'closed' }) + '\n');
  const reopened = await file('reopened.json', JSON.stringify({ ...closure, journals: { ...closure.journals, disposals: unrelated } }));
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, ownerClosure: reopened }, expected, sealed), /missing matched child evidence/);
  const sibling = await retainClosure('sibling', { ...expected, runId: 'sibling-phase', scenario: { ...expected.scenario, surface: 'manual' } });
  const mixed = await file('mixed-owner.json', JSON.stringify({ ...closure, journals: sibling.closure.journals }));
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, ownerClosure: mixed }, expected, sealed), /journal is from a different phase/);
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt, consumed: {} }, expected, sealed), /consumption/);
  await assert.rejects(verifyExactCandidatePhase(root, { ...receipt,
    consumed: { ...receipt.consumed, vscode: { bytes: content.artifacts.vscode.bytes, sha256: 'e'.repeat(64) } },
  }, expected, sealed), /different artifact: vscode/);

  const dev = { ...expected, scenario: { ...expected.scenario, mode: 'dev' } };
  const devScope = await retainClosure('dev', dev);
  const devReceipt = { ...receipt, ...dev, ownerClosure: devScope.ownerClosure, consumed: Object.fromEntries(Object.entries(receipt.consumed)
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
  await assert.rejects(verifyExactCandidatePhase(root, devReceipt, dev, sealed), /requires a verified staged inventory/);

  await link(join(root, 'observed.log'), join(root, 'alias.log'));
  await assert.rejects(verifyExactCandidatePhase(root, receipt, expected, sealed), /hard link/);
});

test('current verified candidate accepts a positively closed receipt with the pinned runtime', async t => {
  const archive = join(process.execPath, '../../../archive.tar.gz');
  if (process.platform !== target.os || process.arch !== target.arch || process.versions.node !== runtime.nodeVersion) {
    return t.skip('Requires the pinned macOS arm64 Node runtime fixture');
  }
  try { await access(archive); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return t.skip('The verified private runtime archive is unavailable locally');
  }
  const { root, content, expected, receipt, retainClosure } = await fixture(t);
  await copyFile(archive, join(root, 'runtime.tar.gz'));
  await copyFile(process.execPath, join(root, 'node'));
  const runtimeArchive = await describeQualificationEvidence(root, 'runtime.tar.gz');
  const runtimeExecutable = await describeQualificationEvidence(root, 'node');
  const sealed = createCandidateInventory({ ...content, artifacts: { ...content.artifacts, runtimeArchive, runtimeExecutable } });
  const verified = await verifyCandidateInventory(root, sealed);
  const admission = { ...expected, candidateSha256: verified.candidateSha256 };
  const { ownerClosure } = await retainClosure('verified', admission);
  const consumed = { ...receipt.consumed };
  for (const role of ['runtimeArchive', 'runtimeExecutable'] as const) {
    const { bytes, sha256 } = verified.artifacts[role];
    consumed[role] = { bytes, sha256 };
  }
  const observed = { ...receipt, ...admission, consumed, ownerClosure };
  assert.deepEqual(await verifyExactCandidatePhase(root, observed, admission, verified), observed);
  await writeFile(join(root, verified.artifacts.successorBundle.path), 'Replaced application bundle');
  await assert.rejects(verifyExactCandidatePhase(root, observed, admission, verified), /staged file changed/);
});

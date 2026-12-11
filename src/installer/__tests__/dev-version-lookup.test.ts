import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, mkdirSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { spawnFixture } from '../../daemon/tools/__tests__/_proc.js';
import { ControllerStore } from '../controller-store.js';
import type { ControllerSnapshot, Target } from '../contracts.js';
import { createDevSourceOffer, devPreparationPaths } from '../dev.js';
import type { DevReleaseReceipt } from '../dev.js';
import { verifyCandidateIntegrity } from '../candidate-integrity.js';
import { retryCommand, selectInstalledTui } from '../installed-launcher.js';
import { resolveInstalledControl } from '../installed-receipt.js';
import { migrationReceiptPath } from '../lifecycle-evidence.js';
import { wrapperEntry } from '../managed-launch.js';
import { InstallerManager } from '../manager.js';
import { observeInstallation } from '../manager-observation.js';
import { migrationJournalScope } from '../migration-journal.js';
import type { LaunchAdmission, ManagerPeers } from '../peer-contracts.js';
import { canonicalJson, digest } from '../release-descriptor.js';
import { parseInstaller } from '../schemas.js';
import { devRuntimeFixture } from './_dev-runtime-fixture.js';
import { bundleFixtureControl } from './_installed-control-fixture.js';
import { ownedRuntimeHome } from './_owned-runtime-home.js';

const predecessorId = 'old', operationId = 'prepared-op';
const supported = process.platform === 'darwin' || process.platform === 'linux';

async function fixture() {
  const capture = await ownedRuntimeHome('idv-');
  try {
    const target = { os: process.platform, arch: process.arch, baseline: 'fixture' } as Target;
    const { location, runtime } = await devRuntimeFixture(capture.root, target, 'fixture', capture);
    const delivery = { mode: 'dev', repository: join(capture.root, 'missing-source'), branch: 'fixture' } as const;
    const sourceOffer = createDevSourceOffer({ kind: 'dev-source', delivery, sourceCommit: 'a'.repeat(40), target,
      runtime: runtime.identity, recipeVersion: 'dev-v2-app-only' });
    const releaseId = sourceOffer.releaseId;
    const snapshot: ControllerSnapshot = { schemaVersion: 1, revision: 0, installation: { schemaVersion: 1, installationId: 'fixture',
      dataHome: location.home, delivery, operationId }, operation: { operationId, phase: 'preparing', predecessorId } };
    const owner = ControllerStore.acquire(location);
    try {
      owner.commit(snapshot, null);
      const version = owner.reserveDevVersion(operationId, new Date('2026-12-11T02:03:00Z'));
      const attemptId = 'prepared-attempt', directory = join(location.home, version.versionName);
      const preparation = { schemaVersion: 2, installationId: location.installationId, operationId, attemptId, workerNonce: 'n'.repeat(32),
        sourceOffer, predecessorId, stage: 'prepared', coordinatorRunId: '00000000-0000-4000-8000-000000000001', ...version,
        ...devPreparationPaths(operationId, attemptId, version.versionName) };
      const hooks = [{ id: 'fixture', version: '1', module: 'out/hooks/fixture.js' }];
      const payload = new Map<string, Buffer | string>([
        ['package.json', '{"type":"module"}'], ['package-lock.json', '{"packages":{"":{}}}'], ['bootstrap.mjs', '// bootstrap'],
        ['manager.mjs', bundleFixtureControl(new URL('../manager-entry.ts', import.meta.url), target)],
        ['out/daemon/index.js', 'export {};'], ['out/cli/index.js', 'export {};'],
        [wrapperEntry, 'export {};'], [hooks[0]!.module, 'export {};'],
        ['native/control.node', readFileSync(new URL('../../../out/installer/native/control.node', import.meta.url))],
      ]);
      const files = [];
      for (const [path, content] of payload) {
        const file = join(directory, path);
        mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, content, { mode: 0o644 });
        files.push({ path, bytes: Buffer.byteLength(content), sha256: digest(content), mode: 0o644 });
      }
      const inventory = Buffer.from(canonicalJson({ schemaVersion: 2, files, workspaceLinks: [] })), inventorySha256 = digest(inventory);
      const receipt: DevReleaseReceipt = { schemaVersion: 3, mode: 'dev', sourceOffer, inventorySha256, checkoutRelativePath: version.versionName,
        ...version, manifest: { schemaVersion: 1, releaseId, target, sourceCommit: sourceOffer.sourceCommit, runtime: runtime.identity,
          payloadSha256: inventorySha256, daemonEntry: 'out/daemon/index.js', managerEntry: 'manager.mjs', tuiEntry: 'out/cli/index.js',
          protocolVersion: 1, compatiblePredecessors: [predecessorId], migrations: hooks } };
      const receiptPath = join(directory, '.dev-release.json');
      writeFileSync(receiptPath, canonicalJson(receipt), { mode: 0o600 });
      writeFileSync(join(directory, 'inventory.json'), inventory, { mode: 0o600 });
      owner.writeOperationData(operationId, 'dev-preparation', preparation);
      const binding = { schemaVersion: 1 as const, installationId: location.installationId, operationId, releaseId, ...version,
        descriptorSha256: digest(canonicalJson(receipt)), inventorySha256 };
      owner.writeDevVersionBinding(binding);
      return { capture, location, target, runtime, releaseId, directory, inventory, receipt, receiptPath, snapshot, version, binding, preparation };
    } finally { owner.close(); }
  } catch (cause) { await capture.cleanup(); throw cause; }
}

test('canonical version lookup verifies binding, receipt and native runtime without source work', { skip: !supported }, async () => {
  const f = await fixture();
  try {
    const opened = await resolveInstalledControl(f.location, f.releaseId, f.target);
    assert.equal(opened.candidate.directory, f.directory);
    assert.equal(opened.candidate.descriptorSha256, f.binding.descriptorSha256);
    assert.equal(opened.runtime.node, f.runtime.node);
    await verifyCandidateIntegrity(opened.candidate, f.location);

    writeFileSync(f.receiptPath, canonicalJson({ ...f.receipt, directoryIdentity: { ...f.version.directoryIdentity, inode: '1' } }));
    await assert.rejects(resolveInstalledControl(f.location, f.releaseId, f.target), { code: 'candidate-conflict' });
    writeFileSync(f.receiptPath, canonicalJson(f.receipt));

    const writer = ControllerStore.acquire(f.location);
    try {
      writer.writeOperationData(operationId, 'dev-preparation', { ...f.preparation, stage: 'building' }, true);
      await assert.rejects(resolveInstalledControl(f.location, f.releaseId, f.target), { code: 'candidate-conflict' });
      writer.writeOperationData(operationId, 'dev-preparation', f.preparation, true);
    } finally { writer.close(); }

    const addon = join(f.directory, 'native/control.node');
    const addonBytes = readFileSync(addon);
    writeFileSync(addon, Buffer.alloc(addonBytes.length));
    await assert.rejects(resolveInstalledControl(f.location, f.releaseId, f.target), { code: 'candidate-conflict' });
    writeFileSync(addon, addonBytes);

    const bindingRoot = join(f.location.home, 'install', 'dev-versions');
    chmodSync(bindingRoot, 0o755);
    try { await assert.rejects(resolveInstalledControl(f.location, f.releaseId, f.target), { code: 'candidate-conflict' }); }
    finally { chmodSync(bindingRoot, 0o700); }

    const legacy = join(f.location.home, 'releases', f.releaseId);
    mkdirSync(legacy, { recursive: true, mode: 0o700 });
    await assert.rejects(resolveInstalledControl(f.location, f.releaseId, f.target), { code: 'candidate-conflict' });
  } finally { await f.capture.cleanup(); }
});

test('discovery, managed launch, TUI and migrations consume the same physical candidate', { skip: !supported }, async () => {
  const f = await fixture(), { location, target, releaseId, directory } = f;
  try {
    const lastResult = { operationId, phase: 'ready' as const, candidateId: releaseId };
    const owner = ControllerStore.acquire(location);
    try {
      owner.commit({ ...f.snapshot, revision: 1, installation: { ...f.snapshot.installation, activeReleaseId: releaseId, operationId: undefined },
        operation: undefined, lastResult }, 0);
    } finally { owner.close(); }
    const alias = join(location.home, 'daemon');
    symlinkSync(f.version.versionName, alias);
    // The deterministic fixture owns this one permitted symlink for teardown.
    try {
      const observation = await observeInstallation(new InstallerManager(location, target, {}));
      assert.equal(observation.selected?.managerEntry, join(directory, 'manager.mjs'));
      // The packaged reader runs from stdin without a native addon beside it.
      // Only the receipt-bound installed manager can load its own addon.
      const inspectionProgram = bundleFixtureControl(new URL('../discovery-entry.ts', import.meta.url), target);
      const inspector = f.capture.trackChild(spawnFixture(f.runtime.node,
        ['--input-type=module', '-', location.home, location.installationId, ''],
        { cwd: location.home, env: {}, stdio: ['pipe', 'pipe', 'pipe'] }));
      let stdout = '', diagnostic = '';
      inspector.stdout!.on('data', bytes => { stdout += String(bytes); });
      inspector.stderr!.on('data', bytes => { diagnostic += String(bytes); });
      const inspectionClosed = once(inspector, 'close');
      inspector.stdin!.end(inspectionProgram);
      assert.deepEqual(await inspectionClosed, [0, null], diagnostic);
      const inspection = parseInstaller('installationInspection', JSON.parse(stdout) as unknown);
      assert.deepEqual(inspection.selected, observation.selected, stdout);
      assert.ok((await retryCommand(location, target, releaseId)).includes(join(directory, 'bootstrap.mjs')));
      const { candidate } = await resolveInstalledControl(location, releaseId, target);
      const identity = { protocolVersion: 1 as const, installationId: location.installationId, instanceId: 'ready-instance', releaseId, state: 'ready' as const };
      const peers = { dev: {}, lifecycle: { async observe() { return { state: 'present', identity, endpoint: location.daemonEndpoint }; } } } as ManagerPeers;
      const selection = await selectInstalledTui(location, target, peers, { protocolVersion: 1, kind: 'result', operationId, state: lastResult, retryable: false });
      assert.equal(selection.entry, join(directory, candidate.manifest.tuiEntry));
      assert.equal(selection.managerEntry, join(directory, candidate.manifest.managerEntry));

      const id = { installationId: location.installationId, operationId, candidateReleaseId: releaseId, candidateInventorySha256: candidate.inventorySha256,
        sessionId: 'launch-session', childInstanceId: identity.instanceId, completionNonce: 'a'.repeat(64) };
      const admission: LaunchAdmission = { schemaVersion: 1, purpose: 'migration', ownerNonce: 'b'.repeat(64), controllerRevision: 1,
        receiptPath: migrationReceiptPath(location, id), ...id };
      assert.equal(migrationJournalScope(location, candidate, f.inventory, admission, predecessorId).hooks[0]?.id, 'fixture');
      assert.throws(() => migrationJournalScope(location, { ...candidate, directory: alias }, f.inventory, admission, predecessorId));

      const module = new URL('../managed-launch.ts', import.meta.url).href;
      const program = `import { readInstalledLaunch } from ${JSON.stringify(module)};\n`
        + `const launch = readInstalledLaunch(${JSON.stringify(join(directory, wrapperEntry))}, 'wrapper');\n`
        + 'process.send("listening"); const result = await launch; process.send(result.daemonEntry); process.disconnect();';
      const child = spawn(f.runtime.node, ['--import', import.meta.resolve('tsx'), '--input-type=module', '--eval', program], {
        env: { INSRC_HOME: location.home, INSRC_INSTALLATION_ID: location.installationId }, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      });
      let stderr = '';
      child.stderr!.on('data', (data: Buffer) => { stderr += data.toString('utf8'); });
      const messages: unknown[] = [];
      child.on('message', (message: unknown) => {
        messages.push(message);
        if (message === 'listening') child.send({ protocolVersion: 1, installationId: location.installationId, target, admission, reference: {} });
      });
      const closed = once(child, 'close');
      f.capture.trackResource(closed);
      assert.deepEqual(await closed, [0, null], stderr);
      assert.deepEqual(messages, ['listening', join(directory, candidate.manifest.daemonEntry)]);
    } finally { unlinkSync(alias); }
    await assert.rejects(resolveInstalledControl(location, releaseId, target), { code: 'candidate-conflict' });
  } finally { await f.capture.cleanup(); }
});

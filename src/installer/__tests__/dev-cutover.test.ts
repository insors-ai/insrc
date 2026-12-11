import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cpSync, mkdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import type { PreparedCandidate } from '../bundle.js';
import { InstallerError } from '../contracts.js';
import { ControllerStore, inspectController } from '../controller-store.js';
import { readDevCutover, readDevPlacement } from '../dev-cutover.js';
import { createDevSourceOffer, devPreparationPaths } from '../dev.js';
import type { DevReleaseReceipt, DevSourceOffer, DevVersionDirectory } from '../dev.js';
import { canonicalJson, digest } from '../release-descriptor.js';
import { runtimeArchive } from '../runtime-policy.js';
import { requireTerminal } from '../terminal-admission.js';
import { managerFixture } from './_manager-fixture.js';

const supported = process.platform === 'darwin' || process.platform === 'linux';

async function fixture(placement: 'absent' | 'directory' | 'link' | 'fresh' = 'absent') {
  const f = await managerFixture();
  try {
    f.peers.devCutover = true;
    const delivery = { mode: 'dev' as const, repository: '/fixture-source', branch: 'installer' };
    const runtime = { version: '22.22.1', target: f.target, sha256: runtimeArchive(f.target).sha256, relativeExecutable: 'bin/node' };
    const makeOffer = (key: string) => createDevSourceOffer({ kind: 'dev-source', delivery, sourceCommit: key.repeat(40), target: f.target, runtime, recipeVersion: 'dev-v2-app-only' });
    const incumbent = makeOffer('a'), successor = makeOffer('b');
    const predecessorId = placement === 'fresh' ? undefined : incumbent.releaseId;
    function writeRelease(offer: DevSourceOffer, directory: string, version?: DevVersionDirectory): PreparedCandidate {
      const files = [];
      for (const relative of ['bootstrap.mjs', 'manager.mjs', 'out/daemon/index.js', 'out/cli/index.js', 'native/control.node']) {
        const path = join(directory, relative);
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 }); writeFileSync(path, relative, { mode: 0o644 });
        files.push({ path: relative, bytes: Buffer.byteLength(relative), sha256: digest(relative), mode: 0o644 });
      }
      const inventory = version ? { schemaVersion: 2, files, workspaceLinks: [] } : { schemaVersion: 1, files };
      const inventorySha256 = digest(canonicalJson(inventory));
      const receipt: DevReleaseReceipt = { ...(version ? { schemaVersion: 3 as const, ...version } : { schemaVersion: 2 as const }), mode: 'dev',
        sourceOffer: offer, inventorySha256, checkoutRelativePath: version?.versionName ?? 'dev/checkouts/legacy',
        manifest: { schemaVersion: 1, releaseId: offer.releaseId, sourceCommit: offer.sourceCommit, target: f.target, runtime,
          payloadSha256: inventorySha256, protocolVersion: 1, daemonEntry: 'out/daemon/index.js', managerEntry: 'manager.mjs',
          tuiEntry: 'out/cli/index.js', migrations: [], compatiblePredecessors: offer.releaseId === successor.releaseId && predecessorId ? [predecessorId] : [] } };
      writeFileSync(join(directory, 'inventory.json'), canonicalJson(inventory), { mode: 0o600 });
      writeFileSync(join(directory, '.dev-release.json'), canonicalJson(receipt), { mode: 0o600 });
      return { directory, manifest: receipt.manifest, releaseId: offer.releaseId, descriptorSha256: digest(canonicalJson(receipt)),
        payloadSha256: inventorySha256, inventorySha256 };
    }
    const alias = join(f.home, 'daemon');
    const owner = ControllerStore.acquire(f.location);
    let old: PreparedCandidate;
    try {
      const state = owner.inspect();
      assert.equal(state.kind, 'present');
      let revision = state.snapshot.revision;
      if (placement === 'link') {
        const operationId = 'seed', attemptId = 'seed-attempt';
        owner.commit({ ...state.snapshot, revision: ++revision, installation: { ...state.snapshot.installation, delivery, operationId, activeReleaseId: undefined },
          operation: { operationId, phase: 'preparing' } }, revision - 1);
        const version = owner.reserveDevVersion(operationId, new Date('2026-01-01T00:00:00Z'));
        old = writeRelease(incumbent, join(f.home, version.versionName), version);
        owner.writeOperationData(operationId, 'dev-preparation', { schemaVersion: 2, installationId: f.location.installationId, operationId,
          attemptId, sourceOffer: incumbent, coordinatorRunId: randomUUID(), workerNonce: 'n'.repeat(32), stage: 'prepared', ...version,
          ...devPreparationPaths(operationId, attemptId, version.versionName) });
        owner.writeDevVersionBinding({ schemaVersion: 1, installationId: f.location.installationId, operationId, releaseId: old.releaseId, ...version,
          descriptorSha256: old.descriptorSha256, inventorySha256: old.inventorySha256 });
        symlinkSync(version.versionName, alias);
      } else {
        old = writeRelease(incumbent, join(f.home, 'releases', incumbent.releaseId));
        if (placement === 'directory') cpSync(old.directory, alias, { recursive: true, errorOnExist: true, force: false });
      }
      owner.commit({ ...state.snapshot, revision: revision + 1, installation: { ...state.snapshot.installation, activeReleaseId: predecessorId, delivery },
        lastResult: predecessorId ? { operationId: 'previous', phase: 'ready', candidateId: predecessorId } : undefined }, revision);
    } finally { owner.close(); }
    const identity = { protocolVersion: 1 as const, installationId: f.location.installationId, instanceId: 'incumbent-instance', releaseId: old.releaseId, state: 'ready' as const };
    f.state.observation = placement === 'fresh' ? { state: 'absent', resourceOwnershipReleased: true, evidence: { kind: 'never-started' } }
      : { state: 'present', identity, endpoint: f.location.daemonEndpoint };
    let next: PreparedCandidate | undefined;
    f.peers.dev = {
      async resolve() { return successor; },
      async prepare(_lease, offer, context) {
        assert.deepEqual(offer, successor);
        const version = context.reserveVersion!(), attemptId = 'new-attempt';
        const record = { schemaVersion: 2 as const, installationId: f.location.installationId, operationId: context.operationId, attemptId,
          predecessorId, sourceOffer: successor, coordinatorRunId: randomUUID(), workerNonce: 'n'.repeat(32), ...version,
          ...devPreparationPaths(context.operationId, attemptId, version.versionName) };
        context.checkpoint({ ...record, stage: 'accepted' }); context.checkpoint({ ...record, stage: 'building' });
        next = writeRelease(successor, join(f.home, version.versionName), version);
        context.checkpoint({ ...record, stage: 'prepared' });
        context.bindVersion!({ schemaVersion: 1, installationId: f.location.installationId, operationId: context.operationId,
          releaseId: next.releaseId, ...version, descriptorSha256: next.descriptorSha256, inventorySha256: next.inventorySha256 });
        return next;
      },
      async open(_location, id) { return id === old.releaseId ? old : next!; },
      async verify(candidate) { assert.deepEqual(candidate, next); },
    };
    const manager = f.manager();
    return { ...f, old, alias, identity, manager, next: () => next!,
      selection: () => { const state = inspectController(f.location); assert.equal(state.kind, 'present'); return state.snapshot.installation.activeReleaseId; },
      async upgrade() {
        const offer = await manager.checkUpgrade();
        return manager.execute({ protocolVersion: 1, action: 'upgrade', installationId: f.location.installationId, operationId: 'upgrade', acceptedOfferId: offer!.offerId });
      },
      install() { return manager.install(requireTerminal({ stdin: { isTTY: true }, stdout: { isTTY: true }, stderr: { isTTY: true } }), 'upgrade', delivery); },
      async close() {
        for (const name of ['daemon', '.daemon-swap-upgrade']) {
          if (readDevPlacement(f.location, name).kind === 'link') unlinkSync(join(f.home, name));
        }
        await f.cleanup();
      } };
  } catch (cause) { await f.cleanup(); throw cause; }
}

test('authenticated graceful shutdown and migration precede the stable alias switch', { skip: !supported }, async () => {
  const f = await fixture('link');
  try {
    const prior = readDevPlacement(f.location);
    const steps: string[] = [], lifecycle = f.peers.lifecycle!;
    const shutdown = lifecycle.shutdown.bind(lifecycle), completion = lifecycle.waitShutdownCompletion.bind(lifecycle);
    lifecycle.shutdown = async (location, input) => {
      assert.equal(input.mode, 'graceful'); assert.equal(input.expectedInstanceId, f.identity.instanceId);
      assert.equal(readDevCutover(location, 'upgrade')?.phase, 'prepared');
      steps.push('shutdown'); return shutdown(location, input);
    };
    lifecycle.waitShutdownCompletion = async (...args) => { steps.push('exit'); return completion(...args); };
    const migration = lifecycle.launchMigration.bind(lifecycle), hooks = f.peers.migrations!;
    lifecycle.launchMigration = async (...args) => {
      assert.deepEqual(readDevPlacement(f.location), prior);
      assert.equal(readDevCutover(f.location, 'upgrade')?.phase, 'released');
      steps.push('migration'); return migration(...args);
    };
    const journal = hooks.waitForJournal.bind(hooks);
    hooks.waitForJournal = async (...args) => { steps.push('validated'); return journal(...args); };
    const activate = lifecycle.activate.bind(lifecycle);
    lifecycle.activate = async (...args) => {
      assert.equal(readDevCutover(f.location, 'upgrade')?.phase, 'linked');
      assert.notDeepEqual(readDevPlacement(f.location), prior);
      assert.equal(f.selection(), f.old.releaseId);
      steps.push('activation'); return activate(...args);
    };
    const result = await f.upgrade();
    assert.equal(result.state.phase, 'ready', result.state.message);
    assert.deepEqual(steps, ['shutdown', 'exit', 'migration', 'validated', 'activation']);
    assert.equal(f.selection(), f.next().releaseId);
  } finally { await f.close(); }
  const held = await fixture('link');
  try {
    const prior = readDevPlacement(held.location);
    held.state.ownership = 'held';
    const result = await held.upgrade();
    assert.equal(result.state.errorCode, 'recovery-uncertain');
    assert.deepEqual(readDevPlacement(held.location), prior);
    assert.equal(held.selection(), held.old.releaseId);
    assert.equal(held.state.activations.length, 0);
  } finally { await held.close(); }
});

test('real-directory adoption and link rename boundaries preserve exact prior ownership', { skip: !supported }, async () => {
  const boundaries = ['before-legacy', 'after-legacy', 'before-link', 'after-link'] as const;
  for (const boundary of boundaries) {
    const f = await fixture('directory');
    const old = readDevPlacement(f.location), retain = ControllerStore.prototype.retainLegacyDaemon, replace = ControllerStore.prototype.replaceDevDaemonAlias;
    const interrupted = () => new InstallerError('fixture-interrupted', boundary);
    try {
      f.state.observation = { state: 'absent', resourceOwnershipReleased: true, evidence: { kind: 'observed-exit', identity: f.identity } };
      ControllerStore.prototype.retainLegacyDaemon = function (...args) {
        if (boundary === 'before-legacy') throw interrupted();
        retain.apply(this, args);
        if (boundary === 'after-legacy') throw interrupted();
      };
      ControllerStore.prototype.replaceDevDaemonAlias = function (...args) {
        if (boundary === 'before-link') throw interrupted();
        replace.apply(this, args);
        if (boundary === 'after-link') throw interrupted();
      };
      const result = await f.upgrade();
      assert.equal(result.state.errorCode, 'fixture-interrupted', result.state.message);
      const cutover = readDevCutover(f.location, 'upgrade');
      assert.equal(cutover?.phase, boundary.endsWith('legacy') ? 'moving-legacy' : 'switching-link');
      assert.deepEqual(cutover?.prior, old); assert.equal(cutover?.lifecycle.kind, 'stopped');
      assert.equal(f.state.shutdowns.length, 0); assert.equal(f.state.activations.length, 0);
      assert.equal(f.selection(), f.old.releaseId);
      const alias = readDevPlacement(f.location), retained = readDevPlacement(f.location, 'daemon-legacy-upgrade');
      assert.deepEqual(boundary === 'before-legacy' ? alias : retained, old);
      if (boundary === 'after-legacy' || boundary === 'before-link') assert.deepEqual(alias, { kind: 'absent' });
      if (boundary === 'after-link') assert.deepEqual(alias, { kind: 'link', identity: cutover!.linkIdentity, target: cutover!.successor.versionName });
    } finally {
      ControllerStore.prototype.retainLegacyDaemon = retain;
      ControllerStore.prototype.replaceDevDaemonAlias = replace;
      await f.close();
    }
  }
  const edited = await fixture('directory');
  try {
    writeFileSync(join(edited.alias, 'local-edit'), 'preserve this');
    const prior = readDevPlacement(edited.location), result = await edited.upgrade();
    assert.equal(result.state.errorCode, 'dev-cutover-conflict');
    assert.equal(edited.state.shutdowns.length, 0);
    assert.deepEqual(readDevPlacement(edited.location), prior);
    assert.equal(edited.selection(), edited.old.releaseId);
  } finally { await edited.close(); }
});

test('the successor commits selection only after exact instance readiness at the existing endpoint', { skip: !supported }, async () => {
  for (const wrong of ['instance', 'endpoint', undefined]) {
    const f = await fixture();
    try {
      const life = f.peers.lifecycle!, activate = life.activate.bind(life);
      life.activate = async (...args) => {
        assert.equal(f.selection(), f.old.releaseId);
        assert.equal(args[0].directory, f.next().directory);
        const ready = await activate(...args);
        if (wrong === 'instance') ready.identity.instanceId = 'incorrect';
        if (wrong === 'endpoint') ready.endpoint = { ...ready.endpoint, address: f.alias };
        return ready;
      };
      const result = await f.upgrade();
      assert.equal(result.state.phase, wrong ? 'blocked' : 'ready', result.state.message);
      assert.equal(result.state.errorCode, wrong ? 'readiness-uncertain' : undefined);
      assert.equal(f.selection(), wrong ? f.old.releaseId : f.next().releaseId);
      assert.equal(readDevCutover(f.location, 'upgrade')?.phase, wrong ? 'linked' : 'ready');
    } finally { await f.close(); }
  }
  const fresh = await fixture('fresh');
  try {
    const result = await fresh.install();
    assert.equal(result.state.phase, 'ready', result.state.message);
    assert.equal(fresh.selection(), fresh.next().releaseId);
    assert.equal(readDevCutover(fresh.location, 'upgrade')?.lifecycle.kind, 'never-started');
    assert.equal(fresh.state.shutdowns.length, 0);
    assert.equal(fresh.state.migrations.length, 0);
  } finally { await fresh.close(); }
});

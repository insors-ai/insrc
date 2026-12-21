import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import type { PreparedCandidate } from '../bundle.js';
import { InstallerError, LaunchNotStartedError } from '../contracts.js';
import { DaemonDataLease } from '../daemon-data-lease.js';
import type { DaemonIdentityRecord } from '../daemon-identity-record.js';
import { ControllerStore, inspectController, readPrivateOperationData } from '../controller-store.js';
import { readDevCutover, readDevPlacement } from '../dev-cutover.js';
import { verifyCandidateIntegrity } from '../candidate-integrity.js';
import { retirePreviousDevVersion } from '../dev-retirement.js';
import { devActorControlEntry, holdInstalledDevVersion } from '../dev-version-actors.js';
import { createDevSourceOffer, devPreparationPaths } from '../dev.js';
import type { DevReleaseReceipt, DevSourceOffer, DevVersionDirectory } from '../dev.js';
import { canonicalJson, digest } from '../release-descriptor.js';
import { observeInstallation } from '../manager-observation.js';
import { runtimeArchive } from '../runtime-policy.js';
import { requireTerminal } from '../terminal-admission.js';
import { runTerminalInstall } from '../terminal-install.js';
import { managerFixture } from './_manager-fixture.js';

const supported = process.platform === 'darwin' || process.platform === 'linux';

async function fixture(placement: 'absent' | 'directory' | 'link' | 'fresh' = 'absent', legacyUpgrade = false) {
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
      const payload = new Map(['bootstrap.mjs', 'manager.mjs', 'out/daemon/index.js', 'out/cli/index.js', 'native/control.node'].map(relative => [relative, relative]));
      if (version) {
        payload.set('package.json', '{"type":"module"}');
        payload.set('package-lock.json', '{"packages":{"":{}}}');
        payload.set(devActorControlEntry, '{"schemaVersion":1,"versionActorLease":1}');
        mkdirSync(join(directory, '.git'), { mode: 0o700 });
        const evidence = join(directory, '.insrc/tmp/dev-preparation');
        mkdirSync(evidence, { recursive: true, mode: 0o700 });
        for (const name of ['result', 'closure']) writeFileSync(join(evidence, `${name}.json`), canonicalJson({ fixture: name }), { mode: 0o600 });
      }
      for (const [relative, contents] of payload) {
        const path = join(directory, relative);
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 }); writeFileSync(path, contents, { mode: 0o644 });
        files.push({ path: relative, bytes: Buffer.byteLength(contents), sha256: digest(contents), mode: 0o644 });
      }
      const inventory = version ? { schemaVersion: 2, files, workspaceLinks: [] } : { schemaVersion: 1, files };
      const inventorySha256 = digest(canonicalJson(inventory));
      const receipt: DevReleaseReceipt = { ...(version ? { schemaVersion: 3 as const, ...version } : { schemaVersion: 2 as const }), mode: 'dev',
        sourceOffer: offer, inventorySha256, checkoutRelativePath: version?.versionName ?? 'dev/checkouts/legacy',
        manifest: { schemaVersion: 1, releaseId: offer.releaseId, sourceCommit: offer.sourceCommit, target: f.target, runtime,
          payloadSha256: inventorySha256, protocolVersion: 1, daemonEntry: 'out/daemon/index.js', managerEntry: 'manager.mjs',
          tuiEntry: 'out/cli/index.js', migrations: offer.releaseId === successor.releaseId ? [{ id: 'fixture', version: '1', module: 'out/daemon/index.js' }] : [],
          compatiblePredecessors: offer.releaseId === successor.releaseId && predecessorId ? [predecessorId] : [] } };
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
        if (legacyUpgrade) {
          next = writeRelease(successor, join(f.home, 'releases', successor.releaseId));
          return next;
        }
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
      verifyRetirement: (candidate, location) => verifyCandidateIntegrity(candidate, location),
    };
    const manager = f.manager();
    let daemonSocket: ReturnType<typeof createServer> | undefined;
    return { ...f, old, alias, identity, manager, next: () => next!,
      selection: () => { const state = inspectController(f.location); assert.equal(state.kind, 'present'); return state.snapshot.installation.activeReleaseId; },
      async upgrade() {
        const offer = await manager.checkUpgrade();
        return manager.execute({ protocolVersion: 1, action: 'upgrade', installationId: f.location.installationId, operationId: 'upgrade', acceptedOfferId: offer!.offerId });
      },
      install() { return manager.install(requireTerminal({ stdin: { isTTY: true }, stdout: { isTTY: true }, stderr: { isTTY: true } }), 'upgrade', delivery); },
      retry() { return f.manager().execute({ protocolVersion: 1, action: 'retry-migration', installationId: f.location.installationId, operationId: 'upgrade' }); },
      async fixtureIdentity(): Promise<{ record: DaemonIdentityRecord; path: string }> {
        const current = f.state.observation, admission = f.state.activations.at(-1)!;
        assert.equal(current.state, 'present');
        assert.equal(current.identity.instanceId, admission.childInstanceId);
        const address = f.location.daemonEndpoint.address;
        if (!daemonSocket) {
          const server = createServer();
          await new Promise<void>((resolve, reject) => {
            server.once('error', reject);
            server.listen(address, resolve);
          });
          daemonSocket = server;
          chmodSync(address, 0o600);
        }
        const { dev, ino } = lstatSync(address, { bigint: true });
        const record: DaemonIdentityRecord = { schemaVersion: 1, admission, ready: { identity: current.identity, endpoint: current.endpoint,
          sessionId: admission.sessionId, completionNonce: admission.completionNonce, candidateInventorySha256: admission.candidateInventorySha256 },
        socket: { device: String(dev), inode: String(ino) } };
        return { record, path: join(f.home, 'install', 'daemon-identity.json') };
      },
      async close() {
        try {
          const server = daemonSocket;
          if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
          for (const name of ['daemon', '.daemon-swap-upgrade']) {
            if (readDevPlacement(f.location, name).kind === 'link') unlinkSync(join(f.home, name));
          }
        } catch (error) { f.capture?.retain(error); throw error; }
        finally { await f.cleanup(); }
      } };
  } catch (cause) { await f.cleanup(); throw cause; }
}

function observeActivation(f: Awaited<ReturnType<typeof fixture>>, publish = false) {
  const lifecycle = f.peers.lifecycle!, activate = lifecycle.activate.bind(lifecycle);
  lifecycle.activate = async (...args) => {
    const proof = await activate(...args);
    f.state.observation = { state: 'present', identity: proof.identity, endpoint: proof.endpoint };
    if (publish) await publishFixtureIdentity(f);
    return proof;
  };
}

async function withFixtureRelaunch(f: Awaited<ReturnType<typeof fixture>>, operationId: string,
  run: (record: DaemonIdentityRecord, path: string) => Promise<void>) {
  const result = await f.manager.execute({ protocolVersion: 1, installationId: f.location.installationId,
    operationId, action: 'restart', shutdownMode: 'graceful' });
  assert.equal(result.state.phase, 'ready', result.state.message);
  const { record, path } = await f.fixtureIdentity();
  assert.equal(record.admission.operationId, operationId);
  await run(record, path);
}

async function publishFixtureIdentity(f: Awaited<ReturnType<typeof fixture>>) {
  const { record, path } = await f.fixtureIdentity();
  writeFileSync(path, canonicalJson(record), { mode: 0o600 });
}

test('retirement rejects a relaunch with conflicting or changing successor readiness', { skip: !supported }, async () => {
  const f = await fixture('link');
  try {
    (await holdInstalledDevVersion(f.old.directory, f.location))?.();
    observeActivation(f);
    const cutover = await f.upgrade();
    assert.equal(cutover.state.phase, 'ready', cutover.state.message);
    await withFixtureRelaunch(f, 'successor-restart', async (record, path) => {
      const retire = () => retirePreviousDevVersion(f.location, f.target, f.peers, f.next().releaseId);
      const publish = (value: DaemonIdentityRecord) => writeFileSync(path, canonicalJson(value), { mode: 0o600 });
      const assertPending = async () => {
        assert.equal(await retire(), 'pending');
        assert.equal(existsSync(f.old.directory), true);
        assert.equal(existsSync(join(f.home, `.retiring-${basename(f.old.directory)}`)), false);
      };
      await assertPending();
      publish({ ...record, admission: { ...record.admission, controllerRevision: record.admission.controllerRevision - 1 } });
      await assertPending();
      publish({ ...record, socket: { ...record.socket, inode: '0' } });
      await assertPending();
      publish(record);
      const current = f.state.observation;
      assert.equal(current.state, 'present');
      let observations = 0;
      f.peers.lifecycle!.observe = async () => ++observations === 2
        ? { ...current, identity: { ...current.identity, instanceId: 'other-live-instance' } }
        : current;
      await assertPending();
      assert.equal(observations, 2);

      observations = 0;
      const address = f.location.daemonEndpoint.address, moved = address + '.moved';
      f.peers.lifecycle!.observe = async () => {
        if (++observations === 2) renameSync(address, moved);
        return current;
      };
      try {
        await assertPending();
        assert.equal(observations, 2);
        assert.equal(existsSync(moved), true);
      } finally {
        if (existsSync(moved)) renameSync(moved, address);
      }

      const quarantine = join(f.home, `.retiring-${basename(f.old.directory)}`);
      f.peers.lifecycle!.observe = async () => !existsSync(f.old.directory) && !existsSync(quarantine)
        ? { state: 'uncertain' }
        : current;
      assert.equal(await retire(), 'pending');
      assert.equal(existsSync(f.old.directory), false);
      assert.equal(existsSync(quarantine), false);
      const owner = ControllerStore.acquire(f.location);
      try {
        assert.equal((owner.readDevRetirement(f.next().releaseId) as { phase: string }).phase, 'deleting');
      } finally { owner.close(); }
    });
  } finally { await f.close(); }
});

test('predecessor retirement waits for a ready successor and closes all earlier actors', { skip: !supported }, async () => {
  const f = await fixture('link');
  const closeOld = await holdInstalledDevVersion(f.old.directory, f.location);
  try {
    const result = await f.upgrade();
    assert.equal(result.state.phase, 'ready', result.state.message);
    const retire = () => retirePreviousDevVersion(f.location, f.target, f.peers, f.next().releaseId);
    assert.equal(await retire(), 'pending'); // Observation still names the old daemon.
    f.state.observation = { state: 'present', endpoint: f.location.daemonEndpoint,
      identity: { ...f.identity, instanceId: 'different-instance', releaseId: f.next().releaseId } };
    assert.equal(await retire(), 'pending'); // The release matches but its activation instance does not.
    f.state.observation.identity.instanceId = f.state.activations.at(-1)!.childInstanceId;
    await publishFixtureIdentity(f);
    assert.equal(await retire(), 'pending'); // An earlier control/TUI actor still has its OS lock.
    assert.equal(existsSync(f.old.directory), true);
    assert.ok(closeOld); closeOld();
    const lifecycle = f.peers.lifecycle!, observe = lifecycle.observe.bind(lifecycle), address = f.location.daemonEndpoint.address;
    let observations = 0;
    lifecycle.observe = async location => {
      const seen = await observe(location);
      if (++observations === 2) chmodSync(address, 0o660);
      return seen;
    };
    try {
      assert.equal(await retire(), 'pending');
      assert.equal(observations, 2);
      assert.equal(existsSync(f.old.directory), true);
    } finally {
      chmodSync(address, 0o600);
      lifecycle.observe = observe;
    }
    const verification = Promise.withResolvers<void>(), proceed = Promise.withResolvers<void>();
    const verify = f.peers.dev!.verifyRetirement!;
    f.peers.dev!.verifyRetirement = async (...args) => { verification.resolve(); await proceed.promise; return verify(...args); };
    const retirement = retire();
    try {
      assert.equal(await Promise.race([verification.promise.then(() => 'verifying'), retirement]), 'verifying');
      assert.equal((await f.manager.execute({ protocolVersion: 1, installationId: f.location.installationId, operationId: 'ordinary-start', action: 'start' })).state.phase, 'ready');
    } finally { proceed.resolve(); await retirement; }
    assert.equal(await retirement, 'removed');
    assert.equal(existsSync(f.old.directory), false);
    assert.equal(existsSync(f.next().directory), true);
    assert.ok(readPrivateOperationData(f.location, 'upgrade', 'retired-dev-evidence'));
  } finally { closeOld?.(); await f.close(); }
});

test('interrupted cleanup is idempotent and preserves edits, user data, shared runtime and unrelated directories', { skip: !supported }, async context => {
  const f = await fixture('link');
  try {
    (await holdInstalledDevVersion(f.old.directory, f.location))?.();
    observeActivation(f);
    const result = await f.upgrade();
    assert.equal(result.state.phase, 'ready', result.state.message);
    await publishFixtureIdentity(f);
    const retire = () => retirePreviousDevVersion(f.location, f.target, f.peers, f.next().releaseId);
    const quarantine = join(f.home, `.retiring-${basename(f.old.directory)}`), edit = join(f.old.directory, 'bootstrap.mjs');
    const keptScratch = 'dev-preparation/local-notes.txt';
    writeFileSync(join(f.old.directory, '.insrc/tmp', keptScratch), 'Saved test notes');
    writeFileSync(join(f.old.directory, '.git/local-notes'), 'Saved Git notes');
    const keep = ['application-data', 'runtimes/fixture/marker', 'daemon-202001010000/marker'].map(name => join(f.home, name));
    for (const path of keep) { mkdirSync(dirname(path), { recursive: true, mode: 0o700 }); writeFileSync(path, path); }
    writeFileSync(edit, 'external edit');
    assert.equal(await retire(), 'pending');
    assert.equal(existsSync(quarantine), false);
    writeFileSync(edit, 'bootstrap.mjs');
    const original = ControllerStore.prototype.quarantineDevVersion;
    const crash = context.mock.method(ControllerStore.prototype, 'quarantineDevVersion', function (this: ControllerStore, ...args: Parameters<typeof original>) {
      original.apply(this, args);
      throw new Error('interrupted after owned rename');
    });
    assert.equal(await retire(), 'pending');
    crash.mock.restore();
    assert.equal(existsSync(f.old.directory), false);
    assert.equal(existsSync(quarantine), true);
    const unexpected = join(quarantine, 'user-edited-notes');
    writeFileSync(unexpected, 'Keep my edits');
    assert.equal(await retire(), 'pending');
    assert.equal(existsSync(unexpected), true);
    assert.equal(existsSync(join(quarantine, 'bootstrap.mjs')), true);
    unlinkSync(unexpected);
    const checkpoint = ControllerStore.prototype.writeDevRetirement;
    const partial = context.mock.method(ControllerStore.prototype, 'writeDevRetirement', function (this: ControllerStore, ...args: Parameters<typeof checkpoint>) {
      checkpoint.apply(this, args);
      if ((args[1] as { phase?: unknown }).phase === 'deleting') {
        unlinkSync(join(quarantine, 'out/daemon/index.js'));
        throw new Error('interrupted after removing one verified file');
      }
    });
    assert.equal(await retire(), 'pending');
    partial.mock.restore();
    assert.equal(existsSync(join(quarantine, 'out/daemon/index.js')), false);
    const archiveOriginal = ControllerStore.prototype.archiveDevRetirementMetadata;
    const archiveCrash = context.mock.method(ControllerStore.prototype, 'archiveDevRetirementMetadata', function (this: ControllerStore, ...args: Parameters<typeof archiveOriginal>) {
      archiveOriginal.apply(this, args);
      throw new Error('interrupted after moving one metadata directory');
    });
    assert.equal(await retire(), 'pending');
    archiveCrash.mock.restore();
    assert.equal(await retire(), 'removed');
    assert.equal(await retire(), 'removed');
    assert.equal(existsSync(quarantine), false);
    for (const path of keep) assert.equal(existsSync(path), true);
    assert.equal(readFileSync(join(f.home, 'install/dev-retirements', `${f.next().releaseId}.scratch`, keptScratch), 'utf8'), 'Saved test notes');
    assert.equal(readFileSync(join(f.home, 'install/dev-retirements', `${f.next().releaseId}.git`, 'local-notes'), 'utf8'), 'Saved Git notes');
  } finally { await f.close(); }

  const edited = await fixture('link');
  try {
    (await holdInstalledDevVersion(edited.old.directory, edited.location))?.();
    observeActivation(edited);
    const result = await edited.upgrade();
    assert.equal(result.state.phase, 'ready', result.state.message);
    await publishFixtureIdentity(edited);
    const retire = () => retirePreviousDevVersion(edited.location, edited.target, edited.peers, edited.next().releaseId);
    const original = ControllerStore.prototype.quarantineDevVersion;
    const crash = context.mock.method(ControllerStore.prototype, 'quarantineDevVersion', function (this: ControllerStore, ...args: Parameters<typeof original>) {
      original.apply(this, args);
      throw new Error('interrupted after owned rename');
    });
    assert.equal(await retire(), 'pending');
    crash.mock.restore();
    const file = join(edited.home, `.retiring-${basename(edited.old.directory)}`, 'bootstrap.mjs');
    writeFileSync(file, 'retained edit');
    assert.equal(await retire(), 'pending');
    assert.equal(existsSync(file), true);
  } finally { await edited.close(); }
});

test('verified relaunches resume moving and deleting checkpoints and preserve edits', { skip: !supported }, async context => {
  const f = await fixture('link');
  try {
    (await holdInstalledDevVersion(f.old.directory, f.location))?.();
    observeActivation(f);
    const result = await f.upgrade();
    assert.equal(result.state.phase, 'ready', result.state.message);
    await publishFixtureIdentity(f);
    const retire = () => retirePreviousDevVersion(f.location, f.target, f.peers, f.next().releaseId);
    const quarantine = join(f.home, `.retiring-${basename(f.old.directory)}`);
    const original = ControllerStore.prototype.quarantineDevVersion;
    const interruptedRename = context.mock.method(ControllerStore.prototype, 'quarantineDevVersion', function (this: ControllerStore, ...args: Parameters<typeof original>) {
      original.apply(this, args);
      throw new Error('interrupted after moving the predecessor');
    });
    try { assert.equal(await retire(), 'pending'); } finally { interruptedRename.mock.restore(); }
    assert.equal(existsSync(quarantine), true);
    assert.equal(existsSync(f.old.directory), false);

    await withFixtureRelaunch(f, 'moving-relaunch', async (record, identityPath) => {
      writeFileSync(identityPath, canonicalJson(record), { mode: 0o600 });
      const unexpected = join(quarantine, 'retained-user-file');
      writeFileSync(unexpected, 'preserve me');
      assert.equal(await retire(), 'pending');
      assert.equal(readFileSync(unexpected, 'utf8'), 'preserve me');
      unlinkSync(unexpected);

      const write = ControllerStore.prototype.writeDevRetirement;
      const interruptedDeletion = context.mock.method(ControllerStore.prototype, 'writeDevRetirement', function (this: ControllerStore, ...args: Parameters<typeof write>) {
        write.apply(this, args);
        if ((args[1] as { phase?: unknown }).phase === 'deleting') {
          unlinkSync(join(quarantine, 'out/daemon/index.js'));
          throw new Error('interrupted after removing a verified file');
        }
      });
      try { assert.equal(await retire(), 'pending'); } finally { interruptedDeletion.mock.restore(); }
      assert.equal(existsSync(join(quarantine, 'out/daemon/index.js')), false);
      assert.equal(existsSync(join(quarantine, 'bootstrap.mjs')), true);
    });
    await withFixtureRelaunch(f, 'deleting-relaunch', async (record, identityPath) => {
      writeFileSync(identityPath, canonicalJson(record), { mode: 0o600 });
      assert.equal(await retire(), 'removed');
      assert.equal(await retire(), 'removed');
      assert.equal(existsSync(quarantine), false);
      assert.equal(f.selection(), f.next().releaseId);
    });
  } finally { await f.close(); }
});

test('fresh dev install and upgrade use the complete cutover path while first-install cleanup stays separate', { skip: !supported }, async () => {
  for (const placement of ['fresh', 'link'] as const) {
    const f = await fixture(placement);
    try {
      if (placement === 'link') (await holdInstalledDevVersion(f.old.directory, f.location))?.();
      observeActivation(f, placement === 'link');
      const answers = placement === 'fresh' ? ['dev', '/fixture-source', 'installer', 'yes'] : ['yes', 'yes'];
      const output: string[] = [], handoff: string[] = [];
      const outcome = await runTerminalInstall({ location: f.location, target: f.target, peers: f.peers, operationId: 'upgrade',
        ui: { streams: { stdin: { isTTY: true }, stdout: { isTTY: true }, stderr: { isTTY: true } }, async ask() { return answers.shift() ?? ''; },
          write: line => { output.push(line); }, close() {} },
        async select() { return { node: 'fixture', entry: 'fixture', managerEntry: 'fixture', location: f.location, releaseId: f.next().releaseId }; },
        publish() { assert.equal(existsSync(f.old.directory), true); handoff.push('published'); return ''; },
        async launch() { handoff.push('tui'); return { code: 0, signal: null }; },
      });
      assert.equal(outcome.kind, 'completed', output.join(''));
      assert.deepEqual(handoff, ['published', 'tui']);
      assert.equal(f.selection(), f.next().releaseId);
      assert.equal(readDevCutover(f.location, 'upgrade')?.phase, 'ready');
      assert.equal(readPrivateOperationData(f.location, 'upgrade', 'install-retry'), undefined);
      assert.equal(existsSync(f.old.directory), placement === 'fresh');
      assert.equal(f.state.shutdowns.length, placement === 'fresh' ? 0 : 1);
    } finally { await f.close(); }
  }
});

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

test('interrupted dev cutover reconciles symlink and controller without a duplicate owner', { skip: !supported }, async () => {
  for (const fault of ['prepared', 'released', 'legacy-moved', 'link-moved', 'ready', 'commit']) {
    const f = await fixture(fault === 'legacy-moved' ? 'directory' : 'absent');
    const write = ControllerStore.prototype.writeOperationData, commit = ControllerStore.prototype.commit;
    const retain = ControllerStore.prototype.retainLegacyDaemon, replace = ControllerStore.prototype.replaceDevDaemonAlias;
    const interrupted = () => new InstallerError('fixture-interrupted', fault);
    const restoreMethods = () => { ControllerStore.prototype.writeOperationData = write; ControllerStore.prototype.commit = commit;
      ControllerStore.prototype.retainLegacyDaemon = retain; ControllerStore.prototype.replaceDevDaemonAlias = replace; };
    try {
      const lifecycle = f.peers.lifecycle!, original = lifecycle.activate.bind(lifecycle);
      let proof: Awaited<ReturnType<typeof lifecycle.activate>> | undefined;
      lifecycle.activate = async (...args) => { proof = await original(...args); return proof; };
      lifecycle.reconcileActivation = async () => proof;
      ControllerStore.prototype.writeOperationData = function (...args) {
        write.apply(this, args);
        if (args[1] === 'dev-cutover' && (args[2] as { phase: string }).phase === fault) throw interrupted();
      };
      ControllerStore.prototype.retainLegacyDaemon = function (...args) { retain.apply(this, args); if (fault === 'legacy-moved') throw interrupted(); };
      ControllerStore.prototype.replaceDevDaemonAlias = function (...args) { replace.apply(this, args); if (fault === 'link-moved') throw interrupted(); };
      ControllerStore.prototype.commit = function (...args) {
        commit.apply(this, args);
        if (fault === 'commit' && args[0].lastResult?.operationId === 'upgrade' && !args[0].operation) throw interrupted();
      };
      let recovered;
      if (fault === 'commit') {
        await assert.rejects(f.upgrade(), { code: 'revision-conflict' });
        restoreMethods();
        recovered = await f.manager.execute(readPrivateOperationData(f.location, 'upgrade', 'intent'));
      } else {
        const failed = await f.upgrade();
        assert.equal(failed.state.errorCode, 'fixture-interrupted', failed.state.message);
        assert.equal(f.selection(), f.old.releaseId);
        assert.ok(['busy', 'blocked'].includes((await observeInstallation(f.manager)).status));
        restoreMethods();
        recovered = await f.retry();
      }
      assert.equal(recovered.state.phase, 'ready', recovered.state.message);
      assert.equal(f.selection(), f.next().releaseId);
      assert.equal(f.state.shutdowns.length, 1);
      assert.equal(f.state.migrations.length, 1);
      assert.equal(f.state.activations.length, 1);
      assert.equal(readDevCutover(f.location, 'upgrade')?.phase, 'ready');
    } finally { restoreMethods(); await f.close(); }
  }
});

test('failed successor restores and verifies the prior daemon only when data compatibility and actor exit are proved', { skip: !supported }, async () => {
  for (const missing of ['closure', 'compatibility']) {
    const f = await fixture('link');
    try {
      const lease = DaemonDataLease.acquire(f.location);
      await lease.closeResources(async () => {});
      const prior = readDevPlacement(f.location), lifecycle = f.peers.lifecycle!;
      let attempts = 0;
      f.state.performedWork = missing === 'compatibility';
      lifecycle.activate = async () => {
        attempts++;
        if (missing === 'compatibility') throw new LaunchNotStartedError(new Error('Same data compatibility could not be proved'));
        throw new InstallerError('readiness-uncertain', 'Activation may have started');
      };
      lifecycle.reconcileActivation = async () => undefined;
      const result = await f.upgrade();
      assert.equal(result.state.phase, 'blocked', result.state.message);
      const selected = readDevPlacement(f.location);
      assert.notDeepEqual(selected, prior);
      assert.equal(f.selection(), f.old.releaseId);
      assert.equal(readDevCutover(f.location, 'upgrade')?.phase, 'linked');
      assert.equal(attempts, 1);
      if (missing === 'closure') {
        assert.equal((await f.retry()).state.phase, 'blocked');
        assert.equal(attempts, 1);
      }
    } finally { await f.close(); }
  }
});

test('interrupted old-layout dev and bundle operations retain their existing recovery behavior', { skip: !supported }, async () => {
  for (const mode of ['dev', 'bundle']) {
    const dev = mode === 'dev' ? await fixture('absent', true) : undefined;
    const bundle = dev ? undefined : await managerFixture(), f = dev ?? bundle!;
    try {
      const manager = dev ? dev.manager : bundle!.manager();
      const lifecycle = f.peers.lifecycle!, activate = lifecycle.activate.bind(lifecycle);
      let proof: Awaited<ReturnType<typeof lifecycle.activate>> | undefined;
      lifecycle.activate = async (...args) => { proof = await activate(...args); throw new InstallerError('fixture-interrupted', 'Lost response from the original activation'); };
      lifecycle.reconcileActivation = async () => proof;
      const offered = await manager.checkUpgrade(); assert.ok(offered);
      const result = await manager.execute({ protocolVersion: 1, action: 'upgrade', operationId: 'upgrade', installationId: f.location.installationId, acceptedOfferId: offered.offerId });
      assert.equal(result.state.phase, 'blocked');
      assert.equal(readDevCutover(f.location, 'upgrade'), undefined);
      const recovered = await (dev ? dev.retry() : bundle!.manager().execute({ protocolVersion: 1, action: 'retry-migration', operationId: 'upgrade', installationId: f.location.installationId }));
      assert.equal(recovered.state.phase, 'ready', recovered.state.message);
      assert.equal(recovered.state.candidateId, offered.candidateReleaseId);
      assert.equal(f.state.activations.length, 1);
      assert.equal(readDevPlacement(f.location).kind, 'absent');
    } finally { if (dev) await dev.close(); else await bundle!.cleanup(); }
  }
});

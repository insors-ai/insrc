import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withRun } from '../../../scripts/test-harness/process.mjs';
import { verifyCandidateIntegrity } from '../candidate-integrity.js';
import { InstallerError, LaunchNotStartedError } from '../contracts.js';
import { ControllerStore, readPrivateOperationData } from '../controller-store.js';
import { probeDataLease } from '../daemon-data-lease.js';
import { readDevCutover, readDevPlacement } from '../dev-cutover.js';
import { retirePreviousDevVersion } from '../dev-retirement.js';
import { createDevSourceOffer, devPreparationPaths } from '../dev.js';
import type { DevSourceOffer } from '../dev.js';
import { readMigrationExit, readShutdownExit } from '../lifetime-receipts.js';
import { InstallerManager } from '../manager.js';
import { observeInstallation } from '../manager-observation.js';
import { readMigrationCompletion } from '../migration-completion.js';
import type { ShutdownRequest } from '../peer-contracts.js';
import { productionPeers } from '../production-peers.js';
import { requireTerminal } from '../terminal-admission.js';
import { bundleControls, controlRun, prepareFixtureRelease } from './_installed-migration-fixture.js';
import { ollamaFixture } from './_ollama-fixture.js';
import { privateRuntimeTest } from './_private-runtime-test.js';

if (process.platform === 'darwin' || process.platform === 'linux') privateRuntimeTest(import.meta.url,
  'Installed dev cutover authenticates live shutdown, migration and readiness, then upgrades from a verified stop', async () => {
    const f = await ollamaFixture('fixture', { prefix: 'icv-' }), { root, home, location, target, capture } = f;
    const { runtime } = f.options;
    const peers = productionPeers(target, location, runtime), lifecycle = peers.lifecycle!;
    peers.devCutover = true;
    const manager = new InstallerManager(location, target, peers), outputDirectory = join(root, 'compiled');
    const local = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
    const alias = join(home, 'daemon');
    const reserve = ControllerStore.prototype.reserveDevVersion;
    const replace = ControllerStore.prototype.replaceDevDaemonAlias;
    let minute = 0;
    ControllerStore.prototype.reserveDevVersion = function (operationId, now) {
      return reserve.call(this, operationId, this.location.home === home ? new Date(Date.UTC(2026, 0, 1, 0, minute++)) : now);
    };
    try {
      f.server.listen(f.port, '127.0.0.1'); await once(f.server, 'listening');
      // Compile current lifecycle code into the private fixture. Shared emitted
      // assets supply native and publisher files that are unchanged by cutover.
      cpSync(local('out/'), outputDirectory, { recursive: true });
      const run = controlRun(root);
      const built = await withRun(run, scope => scope.start(runtime.node, [local('node_modules/typescript/bin/tsc'), '-p', local('tsconfig.json'),
        '--outDir', outputDirectory, '--sourceMap', 'false', '--declaration', 'false', '--declarationMap', 'false']));
      assert.equal(built.code, 0, readFileSync(built.log, 'utf8'));
      await bundleControls(f);
      const dependencies = join(home, 'node_modules');
      symlinkSync(local('node_modules'), dependencies, 'junction'); capture.allowFixtureSymlink(dependencies);
      const delivery = { mode: 'dev', repository: join(root, 'source'), branch: 'installer' } as const;
      const makeOffer = (value: string) => createDevSourceOffer({ kind: 'dev-source', delivery, target, runtime: runtime.identity,
        sourceCommit: value.repeat(40), recipeVersion: 'dev-v2-app-only' });
      const old = await prepareFixtureRelease(f, delivery, 'a', undefined, { outputDirectory });
      let available: DevSourceOffer = old.offer as DevSourceOffer;
      const port = peers.dev!;
      port.resolve = async () => available;
      port.prepare = async (lease, input, context) => {
        lease.assertHeld(); assert.deepEqual(input, available);
        if (available.releaseId === old.candidate.releaseId) return old.candidate;
        const incumbent = lease.inspect(); assert.equal(incumbent.kind, 'present');
        const predecessorId = incumbent.snapshot.installation.activeReleaseId;
        const version = context.reserveVersion!(), attemptId = randomUUID(), { operationId } = context;
        const record = { schemaVersion: 2 as const, installationId: location.installationId, operationId, attemptId, predecessorId, sourceOffer: available,
          stage: 'building' as const, coordinatorRunId: randomUUID(), workerNonce: randomBytes(32).toString('hex'), ...version,
          ...devPreparationPaths(operationId, attemptId, version.versionName) };
        context.checkpoint({ ...record, stage: 'accepted' }); context.checkpoint(record);
        const generation = available.sourceCommit[0];
        assert.ok(generation === 'b' || generation === 'c' || generation === 'd');
        return (await prepareFixtureRelease(f, delivery, generation, predecessorId, {
          outputDirectory, version: { record, context }, hook: source => source.replace("  throw new Error('Fixture interruption after committing the hook-owned change');", ''),
        })).candidate;
      };
      const tty = { isTTY: true };
      const ready = await manager.install(requireTerminal({ stdin: tty, stdout: tty, stderr: tty }), 'first', delivery);
      assert.equal(ready.state.phase, 'ready', ready.state.message);
      const incumbent = await lifecycle.observe(location);
      assert.equal(incumbent.state, 'present');
      assert.equal(probeDataLease(location), 'held');
      cpSync(old.candidate.directory, alias, { recursive: true });
      const original = readDevPlacement(location);
      assert.equal(original.kind, 'directory');
      const upgrade = async (operationId: string, generation: string) => {
        available = makeOffer(generation);
        const offer = await manager.checkUpgrade(); assert.ok(offer);
        return manager.execute({ protocolVersion: 1, action: 'upgrade', installationId: location.installationId, operationId, acceptedOfferId: offer.offerId });
      };
      const originalActivate = lifecycle.activate.bind(lifecycle);
      let authenticated = 0;
      lifecycle.activate = async (...args) => {
        const [candidate, admission] = args, oldState = manager.inspect();
        assert.equal(oldState.kind, 'present');
        assert.notEqual(oldState.snapshot.installation.activeReleaseId, candidate.releaseId);
        assert.equal(readDevCutover(location, admission.operationId)?.phase, 'linked');
        assert.equal(join(home, readlinkSync(alias)), candidate.directory);
        assert.equal(probeDataLease(location), 'released');
        const proof = await originalActivate(...args);
        assert.equal(proof.identity.instanceId, admission.childInstanceId);
        assert.deepEqual(proof.endpoint, location.daemonEndpoint);
        assert.equal(probeDataLease(location), 'held');
        authenticated++;
        return proof;
      };
      const first = await upgrade('running', 'b');
      assert.equal(first.state.phase, 'ready', first.state.message);
      const journal = readDevCutover(location, 'running');
      assert.equal(journal?.phase, 'ready'); assert.equal(journal.lifecycle.kind, 'running');
      assert.deepEqual(readDevPlacement(location, 'daemon-legacy-running'), original);
      const owner = ControllerStore.acquire(location);
      try {
        const request = owner.readOperationData('running', 'shutdown') as ShutdownRequest;
        assert.equal(request.mode, 'graceful'); assert.equal(request.expectedInstanceId, incumbent.identity.instanceId);
        assert.equal(readShutdownExit(location, request).resourceOwnershipReleased, true);
      } finally { owner.close(); }
      const migrated = await port.open(location, first.state.candidateId!);
      const completion = readMigrationCompletion(location, migrated);
      assert.equal(completion?.kind, 'upgrade'); assert.equal(readMigrationExit(location, completion.admission).exitCode, 0);
      assert.deepEqual(readFileSync(join(home, 'hook-trace'), 'utf8').trim().split('\n').map(line => line.split(' ')[0]), ['check', 'run', 'test']);

      const stopped = await manager.execute({ protocolVersion: 1, action: 'stop', installationId: location.installationId, operationId: 'before-stopped' });
      assert.equal(stopped.state.phase, 'stopped', stopped.state.message);
      const observed = await lifecycle.observe(location);
      assert.equal(observed.state, 'absent'); assert.equal(observed.evidence?.kind, 'observed-exit');
      assert.equal(probeDataLease(location), 'released');
      ControllerStore.prototype.replaceDevDaemonAlias = function (...args) {
        replace.apply(this, args);
        if (this.location.home === home && args[0] === 'stopped') throw new InstallerError('fixture-interrupted', 'Link rename completed before the controller update');
      };
      const interrupted = await upgrade('stopped', 'c');
      ControllerStore.prototype.replaceDevDaemonAlias = replace;
      assert.equal(interrupted.state.errorCode, 'fixture-interrupted', interrupted.state.message);
      assert.equal(readDevCutover(location, 'stopped')?.phase, 'switching-link');
      assert.equal(probeDataLease(location), 'released');
      assert.equal((await observeInstallation(manager)).status, 'blocked');
      const second = await manager.execute({ protocolVersion: 1, action: 'retry-migration', installationId: location.installationId, operationId: 'stopped' });
      assert.equal(second.state.phase, 'ready', second.state.message);
      assert.equal(readDevCutover(location, 'stopped')?.lifecycle.kind, 'stopped');
      assert.equal(authenticated, 2);

      const originalLink = readlinkSync(alias), previousReady = await lifecycle.observe(location);
      assert.equal(previousReady.state, 'present');
      const rejectedRelease = makeOffer('d').releaseId;
      lifecycle.activate = async (...args) => {
        if (args[0].releaseId === rejectedRelease) throw new LaunchNotStartedError(new Error('Fixture refuses to dispatch successor'));
        assert.equal(probeDataLease(location), 'released');
        assert.equal(readlinkSync(alias), originalLink);
        return originalActivate(...args);
      };
      const restored = await upgrade('rollback', 'd');
      assert.equal(restored.state.errorCode, 'upgrade-rolled-back', restored.state.message);
      assert.equal(restored.state.candidateId, previousReady.identity.releaseId);
      const afterwards = await lifecycle.observe(location);
      assert.equal(afterwards.state, 'present'); assert.equal(afterwards.identity.releaseId, previousReady.identity.releaseId);
      assert.notEqual(afterwards.identity.instanceId, previousReady.identity.instanceId);
      assert.equal(probeDataLease(location), 'held');

      const historical = readDevCutover(location, 'stopped');
      assert.equal(historical?.ready?.instanceId, previousReady.identity.instanceId);
      const successorId = afterwards.identity.releaseId;
      const retire = () => retirePreviousDevVersion(location, target, peers, successorId);
      const predecessorGit = join(migrated.directory, '.git'), scratch = join(migrated.directory, '.insrc/tmp/dev-preparation');
      mkdirSync(predecessorGit, { mode: 0o700 });
      mkdirSync(scratch, { recursive: true, mode: 0o700 });
      writeFileSync(join(predecessorGit, 'fixture-note'), 'retained Git metadata');
      writeFileSync(join(scratch, 'result.json'), '{"fixture":"result"}', { mode: 0o600 });
      writeFileSync(join(scratch, 'closure.json'), '{"fixture":"closure"}', { mode: 0o600 });
      // The payload fixture uses synthetic Git identities. Use the same sealed
      // candidate integrity check as production for the predecessor bytes.
      port.verifyRetirement = (candidate, currentLocation) => verifyCandidateIntegrity(candidate, currentLocation);
      assert.equal(await retire(), 'pending'); // The rollback activation came from an upgrade, rather than a normal relaunch.
      assert.equal(existsSync(migrated.directory), true);

      lifecycle.activate = originalActivate;
      const retireStop = await manager.execute({ protocolVersion: 1, action: 'stop', installationId: location.installationId,
        operationId: 'retirement-stop', shutdownMode: 'graceful' });
      assert.equal(retireStop.state.phase, 'stopped', retireStop.state.message);
      assert.equal(probeDataLease(location), 'released');
      const relaunch = await manager.execute({ protocolVersion: 1, action: 'start', installationId: location.installationId,
        operationId: 'retirement-relaunch' });
      assert.equal(relaunch.state.phase, 'ready', relaunch.state.message);
      const reobserved = await lifecycle.observe(location);
      assert.equal(reobserved.state, 'present');
      assert.equal(reobserved.identity.releaseId, successorId);
      assert.notEqual(reobserved.identity.instanceId, afterwards.identity.instanceId);
      assert.notEqual(reobserved.identity.instanceId, historical?.ready?.instanceId);
      assert.deepEqual(reobserved.endpoint, location.daemonEndpoint);
      const noOp = await manager.execute({ protocolVersion: 1, action: 'start', installationId: location.installationId,
        operationId: 'retirement-already-running' });
      assert.equal(noOp.state.phase, 'ready', noOp.state.message);
      assert.deepEqual(await lifecycle.observe(location), reobserved);
      const beforeRetirement = manager.inspect();
      assert.equal(beforeRetirement.kind, 'present');
      assert.equal(beforeRetirement.snapshot.installation.activeReleaseId, successorId);
      assert.equal(readlinkSync(alias), originalLink);

      assert.equal(await retire(), 'removed');
      assert.equal(await retire(), 'removed');
      assert.equal(existsSync(migrated.directory), false);
      const archive = join(home, 'install', 'dev-retirements');
      assert.equal(readFileSync(join(archive, `${successorId}.git`, 'fixture-note'), 'utf8'), 'retained Git metadata');
      assert.equal(readFileSync(join(archive, `${successorId}.scratch`, 'dev-preparation/result.json'), 'utf8'), '{"fixture":"result"}');
      assert.ok(readPrivateOperationData(location, 'stopped', 'retired-dev-evidence'));
      assert.deepEqual(readDevCutover(location, 'stopped'), historical);
      const selected = manager.inspect();
      assert.equal(selected.kind, 'present');
      assert.equal(selected.snapshot.installation.activeReleaseId, successorId);
      assert.equal(readlinkSync(alias), originalLink);
    } finally {
      ControllerStore.prototype.reserveDevVersion = reserve;
      ControllerStore.prototype.replaceDevDaemonAlias = replace;
      try {
        if (probeDataLease(location) === 'held') {
          const drained = await manager.execute({ protocolVersion: 1, action: 'stop', installationId: location.installationId, operationId: 'fixture-cleanup' });
          assert.equal(drained.state.phase, 'stopped', drained.state.message);
        }
        assert.ok(['absent', 'released'].includes(probeDataLease(location)));
        try { if (lstatSync(alias).isSymbolicLink()) unlinkSync(alias); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      } catch (error) { capture.retain(error); throw error; }
      finally { await f.cleanup(); }
    }
  });

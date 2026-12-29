import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, rm, rmdir, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { spawnFixture, stopOwnedChildren, waitFor } from '../../src/daemon/tools/__tests__/_proc.js';
import { bundleFixtureControl, installedControlFixture } from '../../src/installer/__tests__/_installed-control-fixture.js';
import { managerFixture } from '../../src/installer/__tests__/_manager-fixture.js';
import { ownedRuntimeHome } from '../../src/installer/__tests__/_owned-runtime-home.js';
import { ControllerStore } from '../../src/installer/controller-store.js';
import type { LifetimeEvent } from '../../src/installer/lifetime-wrapper.js';
import { openLiveAdmission } from '../../src/installer/live-admission.js';
import { qualificationPolicy } from '../../src/installer/operation-time-budgets.mjs';
import type { LaunchAdmission } from '../../src/installer/peer-contracts.js';
import { qualificationDeliveryFor, qualificationDeliveryHint, qualificationDeliverySocket } from '../../src/installer/qualification-delivery.js';
import { openInstallerPrivateDelivery } from '../installer-private-delivery.mjs';
import { advanceExactPredecessor, retainExactDaemonTiming } from '../run-exact-installer-qualification.mjs';
import { observeExactInstallation } from '../installer-qualification-terminal.mjs';
import { createPrivateQualificationScratch } from './fixtures/private-qualification-scratch.js';
import { createRun } from '../test-harness/context.mjs';
import { withRun } from '../test-harness/process.mjs';

const wrapperEntry = fileURLToPath(new URL('../../src/installer/__tests__/lifetime-wrapper-fixture.mjs', import.meta.url));
const unsupported = !['darwin', 'linux'].includes(process.platform);
const rejectedByBroker = ['failed-delivery', 'no-publication', 'broker-budget'];
type WhileReady = (admission: LaunchAdmission, releaseTiming: () => Promise<void>) => Promise<void>;

async function withTimingFixture<T>(run: (fixture: {
  broker: Awaited<ReturnType<typeof openInstallerPrivateDelivery>>;
  home: string;
  target: Awaited<ReturnType<typeof managerFixture>>['target'];
  launch: (variant: string, release?: 'old' | 'next', whileReady?: WhileReady) => Promise<LifetimeEvent[]>;
  inspect: (admission: LaunchAdmission) => ReturnType<typeof observeExactInstallation>;
}) => Promise<T>, mode: 'bundle' | 'dev' = 'bundle', timingProfile: 'normal' | 'slow-vm' = 'slow-vm', installed = false): Promise<T> {
  const scratchRoot = await createPrivateQualificationScratch('daemon-time-');
  const capture = installed ? await ownedRuntimeHome('phase-', { parent: scratchRoot }) : undefined;
  const root = capture?.root ?? scratchRoot;
  const home = join(root, 'home'), scratch = join(root, 'scratch');
  let broker: Awaited<ReturnType<typeof openInstallerPrivateDelivery>> | undefined;
  let closureFailed = false;
  try {
    await mkdir(home, { mode: 0o700 });
    await mkdir(scratch, { mode: 0o700 });
    const f = await managerFixture(home, true);
    const evidenceRoot = join(root, 'inspection');
    if (installed) {
      await mkdir(evidenceRoot, { mode: 0o700 });
      const manager = bundleFixtureControl(new URL('../../out/installer/manager-entry.js', import.meta.url), f.target);
      for (const candidate of [f.old, f.next]) {
        await writeFile(join(candidate.directory, 'manager.mjs'), manager);
        await installedControlFixture(f.location, f.target, candidate, capture);
      }
    }
    const releases = mode === 'dev' ? { predecessor: 'dev-before', successor: 'dev-after' } : { predecessor: 'old', successor: 'next' };
    const scope = { target: f.target, home, scratch, installationId: 'fixture', scenarioId: 'install-upgrade',
      mode, surface: 'manual', runId: 'run', coordinatorRunId: 'coordinator',
      actorNonce: 'a'.repeat(64), candidateSha256: 'b'.repeat(64) };
    const delivery = broker = await openInstallerPrivateDelivery({
      root, scope, assets: new Map(), descriptors: {}, timingReleases: releases,
      timingProfile, assertOwner() {}, retainClosure: true,
    });
    const barrier = join(home, 'fixture-allow-exit');
    const timingBarrier = join(home, 'fixture-allow-timing');
    async function inspect(admission: LaunchAdmission) {
      const candidate = admission.candidateReleaseId === f.old.releaseId ? f.old : f.next;
      const owner = createRun(root, { budgets: { fileMs: 8000, cleanupMs: 3000 } });
      const run = { ...owner, get record() { return owner.record; },
        environment: () => ({ ...owner.environment(), INSRC_BUILD_CONFIRM_CLOSURE: '1' }) };
      return withRun(run, commands => observeExactInstallation({
        run, scope: commands, location: f.location, mode, expected: candidate.manifest, target: f.target,
        env: { ...run.environment(), [qualificationDeliveryHint]: delivery.hint }, evidenceRoot, operationId: admission.operationId,
        ...(candidate === f.next && { predecessorId: f.old.releaseId }),
      }));
    }
    let sequence = 0;
    async function launch(variant: string, release: 'old' | 'next' = 'old', whileReady?: WhileReady): Promise<LifetimeEvent[]> {
      await rm(barrier, { force: true });
      await rm(timingBarrier, { force: true });
      const candidate = release === 'old' ? f.old : f.next;
      const operationId = 'activate-' + ++sequence, sessionId = 'session-' + sequence;
      let controllerRevision = 1;
      if (installed) {
        const controller = ControllerStore.acquire(f.location);
        try {
          const previous = controller.inspect();
          assert.equal(previous.kind, 'present');
          controllerRevision = previous.snapshot.revision + 1;
          controller.writeOperationData(operationId, 'intent', { protocolVersion: 1, installationId: 'fixture', operationId,
            ...(release === 'old' ? { action: 'install' } : { action: 'upgrade', acceptedOfferId: 'next-offer' }) });
          controller.commit({ ...previous.snapshot, revision: controllerRevision,
            installation: { ...previous.snapshot.installation, activeReleaseId: candidate.releaseId },
            lastResult: { operationId, phase: 'ready', candidateId: candidate.releaseId,
              ...(release === 'next' && { predecessorId: f.old.releaseId }) },
          }, previous.snapshot.revision);
        } finally { controller.close(); }
      }
      const admission: LaunchAdmission = { schemaVersion: 1, purpose: 'activation', installationId: 'fixture',
        operationId, candidateReleaseId: releases[release === 'old' ? 'predecessor' : 'successor'], candidateInventorySha256: candidate.inventorySha256,
        sessionId, childInstanceId: 'instance-' + sequence, completionNonce: 'a'.repeat(64), ownerNonce: 'b'.repeat(64),
        controllerRevision, receiptPath: join(home, 'install', 'receipts', operationId, sessionId + '.json') };
      const owner = await openLiveAdmission(f.location, admission, () => {});
      const child = spawnFixture(process.execPath, [wrapperEntry, 'wrapper'], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
        env: { ...process.env, INSRC_HOME: home, INSRC_TIMING_FRAME_FIXTURE: variant, INSRC_QUALIFICATION_PROFILE: timingProfile,
          [qualificationDeliveryHint]: delivery.hint } });
      const events: LifetimeEvent[] = [];
      let stderr = '';
      let timingSaved = false;
      child.stdout?.resume();
      child.stderr?.on('data', chunk => { stderr = (stderr + String(chunk)).slice(-4096); });
      child.on('message', (message: LifetimeEvent | { kind: 'fixture-timing-saved' }) => {
        if (message.kind === 'fixture-timing-saved') timingSaved = true;
        else events.push(message);
      });
      const closed = once(child, 'close');
      try {
        child.send({ admission, reference: owner.reference });
        const found = (kind: LifetimeEvent['kind']) => events.some(event => event.kind === kind);
        if (whileReady) {
          assert.ok(await waitFor(() => found('ready'), 8000), stderr);
          await whileReady(admission, () => writeFile(timingBarrier, '', { flag: 'wx', mode: 0o600 }));
        }
        const reported = () => ['valid', 'delayed'].includes(variant) ? timingProfile === 'normal' || timingSaved
          : variant === 'replay' ? timingSaved && stderr.includes('child-timing-evidence-invalid')
          : stderr.includes([...rejectedByBroker, 'rollback', 'late'].includes(variant) ? 'child-timing-evidence-unavailable' : 'child-timing-evidence-invalid');
        assert.ok(await waitFor(() => found('ready') && reported(), 8000),
        `${variant} ${JSON.stringify(events)}\n${stderr}`);
        await writeFile(barrier, 'exit', { flag: 'wx', mode: 0o600 });
        assert.deepEqual(await closed, [0, null]);
        assert.deepEqual(events.at(-1), { kind: 'exit', exit: { exitCode: 17, signal: null } });
        return events;
      } finally {
        try { await stopOwnedChildren([child]); }
        catch (error) { closureFailed = true; throw error; }
        finally { await owner.close(); }
      }
    }
    return await run({ broker: delivery, home, target: f.target, launch, inspect });
  } finally {
    await broker?.close();
    if (!closureFailed) {
      if (capture) {
        await capture.cleanup();
        await rmdir(scratchRoot);
      } else await rm(scratchRoot, { recursive: true, force: true });
    }
  }
}

test('The timing verdict matches exact inspected release instance and operation identity', { skip: unsupported }, async () => {
  await withTimingFixture(async ({ broker, launch, inspect }) => {
    const policy = qualificationPolicy('slow-vm');
    await launch('delayed', 'old', async (admission, releaseTiming) => {
      const witness = await inspect(admission);
      const options = { witness, installationId: 'fixture', policy, signal: AbortSignal.timeout(3000) };
      const [observation] = await Promise.all([advanceExactPredecessor(broker, options), releaseTiming()]);
      assert.equal(observation?.instanceId, witness.instanceId);
      assert.equal(observation?.operationId, witness.operationId);
    });
    await launch('valid', 'next', async admission => {
      const witness = await inspect(admission);
      const options = { broker, endpoint: 'successor', witness, installationId: 'fixture', policy, signal: AbortSignal.timeout(3000) };
      const observation = await retainExactDaemonTiming(options);
      assert.equal(observation.instanceId, witness.instanceId);
      assert.equal(observation.operationId, witness.operationId);
      assert.equal(observation.releaseId, witness.releaseId);
      assert.equal(observation.verificationMs, 480_000);
      assert.equal(observation.shutdownMs, 480_000);
      await assert.rejects(retainExactDaemonTiming({ ...options, witness: { ...witness, operationId: 'initial-install' } }), /differs/);
    });
    assert.deepEqual((await broker.observe()).daemonTiming.map(row => row.releaseId), ['old', 'next']);
  }, 'bundle', 'slow-vm', true);
});

test('The exact runner correlates the live predecessor before switching endpoints', { skip: unsupported }, async () => {
  await withTimingFixture(async ({ broker, launch }) => {
    await launch('delayed', 'old', async (admission, releaseTiming) => {
      const witness = { releaseId: admission.candidateReleaseId, instanceId: admission.childInstanceId, operationId: admission.operationId };
      const options = { witness, installationId: 'fixture', policy: qualificationPolicy('slow-vm'), signal: AbortSignal.timeout(3000) };
      const advancing = advanceExactPredecessor(broker, options);
      void advancing.catch(() => {});
      assert.deepEqual(broker.daemonTimingStatus('predecessor'), { observed: undefined, failed: false });
      await assert.rejects(advanceExactPredecessor(broker, { ...options, signal: AbortSignal.timeout(100) }), /was not observed/);
      assert.deepEqual(broker.daemonTimingStatus('predecessor'), { observed: undefined, failed: false });
      await releaseTiming();
      assert.equal((await advancing)?.instanceId, witness.instanceId);
      assert.throws(() => broker.daemonTimingStatus('predecessor'), /no matching live timing endpoint/);
    });
    await launch('valid', 'next');
    assert.deepEqual((await broker.observe()).daemonTiming.map(row => row.releaseId), ['old', 'next']);
  });
  await withTimingFixture(async ({ broker, launch }) => {
    await launch('late', 'old', async (_admission, releaseTiming) => {
      broker.advance();
      assert.throws(() => broker.daemonTimingStatus('predecessor'), /no matching live timing endpoint/);
      await releaseTiming();
    });
    const retained = await broker.observe();
    assert.deepEqual(retained.daemonTiming, []);
    assert.deepEqual(retained.errors, ['qualification-evidence-invalid']);
  });
});

test('Private readiness rejects absent malformed mismatched and replayed daemon timing evidence', { skip: unsupported }, async () => {
  for (const variant of ['missing', 'malformed', 'pid', 'budget', ...rejectedByBroker]) {
    await withTimingFixture(async ({ broker, launch }) => {
      const events = await launch(variant);
      assert.equal(events[0]?.kind, 'ready');
      assert.ok(!events.some(event => event.kind === 'uncertain' && /^child-(?:timing|frame)/.test(event.code)));
      assert.equal(events.filter(event => event.kind === 'ready').length, 1);
      assert.deepEqual((await broker.observe()).daemonTiming, []);
      if (rejectedByBroker.includes(variant)) assert.deepEqual((await broker.observe()).errors, ['qualification-evidence-invalid']);
    });
  }
  await withTimingFixture(async ({ broker, launch }) => {
    const replayed = await launch('replay');
    assert.equal(replayed[0]?.kind, 'ready');
    assert.ok(!replayed.some(event => event.kind === 'uncertain' && /^child-(?:timing|frame)/.test(event.code)));
    assert.equal(replayed.filter(event => event.kind === 'ready').length, 1);
    const confirmed = (await broker.observe()).daemonTiming;
    assert.equal(confirmed.length, 1);
  });
});

test('Source-built exact activation admits the selected release under both private profiles', { skip: unsupported }, async () => {
  for (const profile of ['normal', 'slow-vm'] as const) {
    await withTimingFixture(async ({ broker, launch }) => {
      const events = await launch('valid');
      assert.ok(events.some(event => event.kind === 'ready' && event.evidence.identity.releaseId === 'dev-before'));
      const result = await broker.observe();
      assert.deepEqual(result.errors, []);
      if (profile === 'normal') assert.equal(result.daemonTiming, undefined);
      else assert.equal(result.daemonTiming[0].releaseId, 'dev-before');
    }, 'dev', profile);
  }
});

test('A private source-upgrade rollback restarts the predecessor without supplying successor timing evidence', { skip: unsupported }, async () => {
  for (const profile of ['normal', 'slow-vm'] as const) {
    await withTimingFixture(async ({ broker, launch }) => {
      await launch('valid');
      const predecessor = (await broker.observe()).daemonTiming;
      broker.advance();
      const rollback = await launch(profile === 'normal' ? 'valid' : 'rollback');
      assert.ok(rollback.some(event => event.kind === 'ready' && event.evidence.identity.releaseId === 'dev-before'));
      const retained = await broker.observe();
      assert.deepEqual(retained.daemonTiming, predecessor);
      assert.ok(retained.timing.some(row => row.endpoint === 'successor' && row.role === 'daemon' && row.profile === profile));
    }, 'dev', profile);
  }
});

test('Earlier private daemon timing clients can start without registering a proof launch', { skip: unsupported }, async () => {
  for (const profile of ['normal', 'slow-vm'] as const) {
    await withTimingFixture(async ({ broker, home }) => {
      const { secret, scopeHeader } = JSON.parse(broker.hint);
      const response = await new Promise<{ status?: number | undefined; body: string }>((resolve, reject) => {
        const request = get({ socketPath: join(dirname(home), qualificationDeliverySocket), path: '/timing/daemon', agent: false,
          signal: AbortSignal.timeout(3000), headers: { 'x-insrc-qualification-scope': scopeHeader, 'x-insrc-qualification-secret': secret },
        }, async reply => {
          try {
            let body = '';
            for await (const chunk of reply) body += String(chunk);
            resolve({ status: reply.statusCode, body });
          } catch (error) { reject(error); }
        });
        request.on('error', reject);
      });
      assert.deepEqual(response, profile === 'normal' ? { status: 204, body: '' } : { status: 200, body: 'slow-vm' });
      const retained = await broker.observe();
      assert.deepEqual(retained.timing, [{ endpoint: 'predecessor', role: 'daemon', profile }]);
      assert.deepEqual(retained.daemonTiming ?? [], []);
    }, 'dev', profile);
  }
});

test('The broker retains one matching daemon timing observation per expected endpoint', { skip: unsupported }, async () => {
  await withTimingFixture(async ({ broker, home, target, launch }) => {
    const previousHint = process.env[qualificationDeliveryHint];
    process.env[qualificationDeliveryHint] = broker.hint;
    try {
      const client = qualificationDeliveryFor(home, target, 'fixture');
      assert.ok(client);
      await launch('valid');
      const [first] = (await broker.observe()).daemonTiming;
      assert.deepEqual(broker.daemonTimingStatus('predecessor'), { observed: first, failed: false });
      assert.equal(first.endpoint, 'predecessor');
      assert.equal(first.installationId, 'fixture');
      const { endpoint: _firstEndpoint, installationId: _firstInstallation, ...predecessor } = first;
      await client.recordDaemonTiming(predecessor, AbortSignal.timeout(3000));
      assert.deepEqual((await broker.observe()).daemonTiming, [first]);
      broker.advance();
      assert.throws(() => broker.daemonTimingStatus('predecessor'), /no matching live timing endpoint/);
      assert.deepEqual(broker.daemonTimingStatus('successor'), { observed: undefined, failed: false });
      await launch('valid', 'next');
      const [_, second] = (await broker.observe()).daemonTiming;
      assert.equal(second.endpoint, 'successor');
      assert.notEqual(second.instanceId, predecessor.instanceId);
      const { endpoint: _secondEndpoint, installationId: _secondInstallation, ...successor } = second;
      await assert.rejects(client.recordDaemonTiming(predecessor, AbortSignal.timeout(3000)), { code: 'admission-unavailable' });
      await assert.rejects(client.recordDaemonTiming({ ...successor, pid: successor.pid + 1 }, AbortSignal.timeout(3000)), { code: 'admission-unavailable' });
      assert.deepEqual((await broker.observe()).daemonTiming, [first, second]);
    } finally {
      if (previousHint === undefined) delete process.env[qualificationDeliveryHint];
      else process.env[qualificationDeliveryHint] = previousHint;
    }
  });
});

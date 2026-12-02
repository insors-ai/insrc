import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { test } from 'node:test';
import { childLine, spawnFixture } from '../../daemon/tools/__tests__/_proc.js';
import { InstallerError, LaunchNotStartedError } from '../contracts.js';
import { ControllerStore } from '../controller-store.js';
import { publishMigrationExit, readMigrationExit } from '../lifetime-receipts.js';
import { readMigrationCompletion } from '../migration-completion.js';
import { initialMigrationJournal, migrationJournalScope, readMigrationJournal } from '../migration-journal.js';
import { migrationPort } from '../migration-port.js';
import { controlBinding } from '../native.js';
import type { LaunchAdmission, ReadyEvidence } from '../peer-contracts.js';
import { canonicalJson, digest } from '../release-descriptor.js';
import { managerFixture } from './_manager-fixture.js';

type Fixture = Awaited<ReturnType<typeof managerFixture>>;
const operationId = 'migration-operation';
const request = (action: string, id = operationId) => ({ protocolVersion: 1, installationId: 'fixture', operationId: id, action });

async function upgrade(f: Fixture) {
  const manager = f.manager();
  const offer = await manager.checkUpgrade();
  assert.ok(offer);
  return manager.execute({ ...request('upgrade'), acceptedOfferId: offer.offerId });
}

function useDurableMigrationEvidence(f: Fixture) {
  const inventory = Buffer.from(canonicalJson({ schemaVersion: 1, files: [] }));
  f.next.inventorySha256 = digest(inventory);
  writeFileSync(join(f.next.directory, 'inventory.json'), inventory);
  const journalPath = join(f.home, 'install', 'operations', operationId, 'migration-journal.json');
  const scope = (admission: LaunchAdmission) => migrationJournalScope(f.location, f.next, inventory, admission, f.old.releaseId);
  f.peers.migrations = migrationPort(f.location, 100);
  const launch = f.peers.lifecycle!.launchMigration;
  f.peers.lifecycle!.launchMigration = async (...args) => {
    await launch(...args);
    const journal = { ...initialMigrationJournal(scope(args[1])), status: 'validated', revision: 1 };
    writeFileSync(journalPath, canonicalJson(journal), { mode: 0o600 });
    const native = controlBinding();
    native.close(native.acquire(join(f.home, 'install', 'daemon-data.lock')));
    publishMigrationExit(f.location, args[1], { exitCode: 0, signal: null });
  };
  f.peers.lifecycle!.readMigrationExitReceipt = async admission => readMigrationExit(f.location, admission);
  return { journalPath, scope };
}

test('Manager death and activation admission replacement retain original validated journal and receipt', async () => {
  for (const boundary of ['before-retention', 'after-retention', 'after-activation-launch'] as const) {
    const f = await managerFixture();
    try {
      const { journalPath, scope } = useDurableMigrationEvidence(f);
      const readExit = f.peers.lifecycle!.readMigrationExitReceipt;
      const verify = f.peers.bundle!.verify;
      const activate = f.peers.lifecycle!.activate;
      let interrupted = false, readyEvidence: ReadyEvidence | undefined;
      function interrupt(): never {
        interrupted = true;
        throw new InstallerError('fixture-interrupted', 'Simulated interruption at ' + boundary);
      }
      f.peers.lifecycle!.readMigrationExitReceipt = async (...args) => {
        const receipt = await readExit(...args);
        if (boundary === 'before-retention' && !interrupted) interrupt();
        return receipt;
      };
      f.peers.bundle!.verify = async (...args) => {
        await verify(...args);
        if (boundary === 'after-retention' && !interrupted && readMigrationCompletion(f.location, f.next)) interrupt();
      };
      f.peers.lifecycle!.activate = async (...args) => {
        readyEvidence = await activate(...args);
        if (boundary === 'after-activation-launch' && !interrupted) interrupt();
        return readyEvidence;
      };
      f.peers.lifecycle!.reconcileActivation = async (_candidate, admission) => {
        assert.equal(admission.sessionId, readyEvidence?.sessionId);
        return readyEvidence;
      };
      const blocked = await upgrade(f);
      assert.equal(blocked.state.phase, 'blocked', boundary);
      assert.equal(blocked.state.errorCode, 'fixture-interrupted', boundary);
      assert.equal(f.state.migrations.length, 1);
      const original = f.state.migrations[0]!;
      const journal = readMigrationJournal(scope(original));
      assert.equal(journal?.status, 'validated');
      const receipt = readMigrationExit(f.location, original);
      assert.equal(receipt.exitCode, 0);
      const originalJournal = readFileSync(journalPath);
      const originalReceipt = readFileSync(original.receiptPath);
      assert.equal(readMigrationCompletion(f.location, f.next) !== undefined, boundary !== 'before-retention');
      const recovered = await f.manager().execute(request('retry-migration'));
      assert.equal(recovered.state.phase, 'ready', recovered.state.message);
      assert.equal(f.state.migrations.length, 1, 'completed migration is never replayed');
      assert.equal(f.state.activations.length, 1, 'a recovered activation does not start a second process');
      const completion = readMigrationCompletion(f.location, f.next);
      assert.equal(completion?.kind, 'upgrade');
      assert.deepEqual(completion.admission, original);
      assert.notEqual(f.state.activations[0]?.sessionId, original.sessionId);
      assert.equal(completion.journalSha256, digest(originalJournal));
      assert.deepEqual(readFileSync(journalPath), originalJournal);
      assert.deepEqual(readFileSync(original.receiptPath), originalReceipt);
      assert.deepEqual(readMigrationJournal(scope(completion.admission)), journal);
      assert.deepEqual(readMigrationExit(f.location, completion.admission), receipt);
    } finally { await f.cleanup(); }
  }
});

test('A replacement manager resumes admissions interrupted before launch dispatch', async () => {
  for (const purpose of ['migration', 'activation'] as const) {
    for (const boundary of ['legacy', 'controller', 'dispatch'] as const) {
      const f = await managerFixture();
      try {
        const fixture = fileURLToPath(new URL('./manager-death-fixture.mjs', import.meta.url));
        const owner = f.capture!.trackChild(spawnFixture(process.execPath, ['--import', 'tsx/esm', fixture, 'dispatch-crash',
          f.home, JSON.stringify({ purpose, boundary })], { stdio: ['pipe', 'pipe', 'pipe'] }));
        let diagnostics = '';
        owner.stderr!.on('data', chunk => { diagnostics += String(chunk); });
        assert.equal((await childLine(owner)).trim(), 'owner-ready');
        const { endpoint } = JSON.parse(readFileSync(join(f.home, 'install/operations', operationId, 'owner-control.json'), 'utf8'));
        f.capture!.allowFixtureSocket(endpoint, owner);
        const closed = once(owner, 'close');
        owner.stdin!.end('continue\n');
        assert.deepEqual(await closed, [75, null], diagnostics);

        const store = ControllerStore.acquire(f.location);
        let admission: LaunchAdmission;
        try {
          const inspected = store.inspect();
          assert.equal(inspected.kind, 'present');
          admission = store.readOperationData(operationId, 'admission') as LaunchAdmission;
          assert.equal(admission.purpose, purpose);
          assert.equal(admission.controllerRevision - inspected.snapshot.revision, boundary === 'dispatch' ? 0 : 1);
        } finally { store.close(); }
        const proof = readMigrationCompletion(f.location, f.next);
        assert.equal(proof !== undefined, purpose === 'activation');
        f.peers.lifecycle!.reconcileActivation = async () => assert.fail('Undispatched activation has no ready process');
        if (boundary !== 'legacy') {
          // Advance the controller revision without replacing the admission.
          const inspect = f.peers.dependencies!.inspect;
          f.peers.dependencies!.inspect = async () => { throw new InstallerError('fixture-dependency', 'Temporary dependency failure'); };
          const blocked = await f.manager().execute(request('retry-migration'));
          assert.equal(blocked.state.errorCode, 'fixture-dependency');
          f.peers.dependencies!.inspect = inspect;
        }
        const recovered = await f.manager().execute(request('retry-migration'));
        assert.equal(recovered.state.phase, 'ready', recovered.state.message);
        assert.equal(f.state.shutdowns.length, 0, 'reuses the acknowledged cutoff');
        assert.equal(f.state.migrations.length, purpose === 'migration' ? 1 : 0, 'never replays a completed migration');
        assert.equal(f.state.activations.length, 1);
        const relaunched = purpose === 'migration' ? f.state.migrations[0] : f.state.activations[0];
        assert.notEqual(relaunched?.sessionId, admission.sessionId);
        if (proof) assert.deepEqual(readMigrationCompletion(f.location, f.next), proof);
      } finally { await f.cleanup(); }
    }
  }
});

test('Retry distinguishes exact pre-spawn failure from uncertain launch and never repeats a validated prefix', async () => {
  for (const proven of [true, false]) {
    const f = await managerFixture();
    try {
      const launch = f.peers.lifecycle!.launchMigration;
      let attempted: LaunchAdmission | undefined;
      f.peers.lifecycle!.launchMigration = async (_candidate, admission, authorize) => {
        authorize(); attempted = admission;
        const failure = new InstallerError('fixture-launch-failure', 'Migration launch failed');
        throw proven ? new LaunchNotStartedError(failure) : failure;
      };
      const failure = await upgrade(f);
      assert.equal(failure.state.phase, 'blocked');
      assert.ok(attempted);
      const proof = { schemaVersion: 1, admissionSha256: digest(canonicalJson(attempted)) };
      const store = ControllerStore.acquire(f.location);
      try {
        assert.deepEqual(store.readOperationData(operationId, 'migration-not-started'), proven ? proof : undefined);
        if (proven) store.writeOperationData(operationId, 'migration-not-started', { ...proof, admissionSha256: digest('different') }, true);
      } finally { store.close(); }
      f.peers.lifecycle!.launchMigration = launch;
      const refused = await f.manager().execute(request('retry-migration'));
      assert.equal(refused.state.phase, 'blocked');
      assert.equal(f.state.migrations.length, 0);
      assert.equal(f.state.activations.length, 0);
      if (!proven) continue;
      const repair = ControllerStore.acquire(f.location);
      try { repair.writeOperationData(operationId, 'migration-not-started', proof, true); } finally { repair.close(); }
      const recovered = await f.manager().execute(request('retry-migration'));
      assert.equal(recovered.state.phase, 'ready', recovered.state.message);
      assert.equal(f.state.migrations.length, 1);
      assert.notEqual(f.state.migrations[0]?.sessionId, attempted.sessionId);
      assert.equal(f.state.migrations[0]?.operationId, operationId);
      assert.equal(f.state.shutdowns.length, 1, 'retry preserves the original cutoff');
    } finally { await f.cleanup(); }
  }
});

test('A new cold start verifies the retained upgrade proof without invoking hooks', async () => {
  const f = await managerFixture();
  try {
    const { journalPath } = useDurableMigrationEvidence(f);
    const activate = f.peers.lifecycle!.activate;
    let latest: ReadyEvidence | undefined;
    f.peers.lifecycle!.activate = async (...args) => {
      latest = await activate(...args);
      f.state.observation = { state: 'present', identity: latest.identity, endpoint: latest.endpoint };
      return latest;
    };
    const ready = await upgrade(f);
    assert.equal(ready.state.phase, 'ready', ready.state.message);
    const proof = readMigrationCompletion(f.location, f.next);
    assert.equal(proof?.kind, 'upgrade');
    async function stop(id: string) {
      assert.ok(latest);
      assert.equal((await f.manager().execute(request('stop', id))).state.phase, 'stopped');
      f.state.observation = { state: 'absent', resourceOwnershipReleased: true,
        evidence: { kind: 'observed-exit', identity: latest.identity } };
    }
    await stop('stop-before-fresh-start');
    const cold = await f.manager().execute(request('start', 'new-start'));
    assert.equal(cold.state.phase, 'ready', cold.state.message);
    assert.equal(f.state.migrations.length, 1);
    assert.deepEqual(readMigrationCompletion(f.location, f.next), proof);
    assert.equal(f.state.activations.at(-1)?.operationId, 'new-start');

    await stop('stop-before-invalid-start');
    writeFileSync(journalPath, '{}');
    const blocked = await f.manager().execute(request('start', 'corrupt-proof'));
    assert.equal(blocked.state.phase, 'blocked');
    assert.equal(f.state.activations.length, 2);
    assert.equal(f.state.migrations.length, 1);
  } finally { await f.cleanup(); }
});

test('Restart with missing migration proof leaves the healthy incumbent running', async () => {
  const f = await managerFixture();
  try {
    f.peers.migrations = migrationPort(f.location, 100);
    const manager = f.manager();
    const result = await manager.execute(request('restart'));
    assert.equal(result.state.errorCode, 'migration-unvalidated');
    assert.deepEqual(f.state.shutdowns, []);
    assert.deepEqual(f.state.activations, []);
    const inspected = manager.inspect();
    assert.equal(inspected.kind, 'present');
    assert.equal(inspected.snapshot.operation, undefined);
    assert.equal(inspected.snapshot.installation.activeReleaseId, f.old.releaseId);
    assert.equal((await manager.execute(request('stop', 'explicit-stop'))).state.phase, 'stopped');
  } finally { await f.cleanup(); }
});

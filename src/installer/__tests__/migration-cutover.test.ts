import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ControllerStore } from '../controller-store.js';
import { lifecycleShutdownPeer } from '../lifecycle-peer.js';
import { readMigrationCompletion } from '../migration-completion.js';
import { digest } from '../release-descriptor.js';
import { requireTerminal } from '../terminal-admission.js';
import { managerFixture } from './_manager-fixture.js';
import { ownedRuntimeHome } from './_owned-runtime-home.js';

const hooks = [{ id: 'upgrade-only', version: '1', module: 'out/daemon/hook.js' }];
const delivery = { mode: 'bundle', repository: 'insors-ai/insrc', channel: 'stable' } as const;

async function upgrade(f: Awaited<ReturnType<typeof managerFixture>>, operationId: string) {
  const manager = f.manager();
  const offer = await manager.checkUpgrade();
  assert.ok(offer);
  return manager.execute({ protocolVersion: 1, installationId: f.location.installationId,
    action: 'upgrade', operationId, acceptedOfferId: offer.offerId });
}

test('First install runs no upgrade hooks and no-applicable upgrades record a validated no-op', async () => {
  const home = await ownedRuntimeHome('insrc-fresh-no-hooks-');
  try {
    const f = await managerFixture(home.root, false);
    f.next.manifest.migrations = hooks;
    mkdirSync(f.next.directory, { recursive: true, mode: 0o700 });
    writeFileSync(join(f.next.directory, 'marker'), f.next.releaseId);
    f.peers.lifecycle!.launchMigration = async () => assert.fail('Fresh install cannot launch upgrade hooks');
    f.peers.migrations!.waitForJournal = async () => assert.fail('Fresh install has no upgrade journal');
    const action = requireTerminal({ stdin: { isTTY: true }, stdout: { isTTY: true }, stderr: { isTTY: true } });
    f.state.observation = { state: 'uncertain' };
    const blocked = await f.manager().install(action, 'unproven', delivery);
    assert.equal(blocked.state.phase, 'blocked');
    assert.equal(f.state.activations.length, 0);
    assert.equal(readMigrationCompletion(f.location, f.next), undefined);
    f.state.observation = { state: 'absent', resourceOwnershipReleased: true, evidence: { kind: 'never-started' } };
    const ready = await f.manager().execute({ protocolVersion: 1, installationId: f.location.installationId,
      action: 'retry-migration', operationId: 'unproven' });
    assert.equal(ready.state.phase, 'ready');
    assert.deepEqual(f.state.shutdowns, []);
    assert.deepEqual(f.state.migrations, []);
    assert.equal(f.state.activations.length, 1);
    assert.deepEqual(readMigrationCompletion(f.location, f.next),
      { schemaVersion: 1, kind: 'first-install', installationId: f.location.installationId,
        operationId: 'unproven', candidateReleaseId: f.next.releaseId, candidateInventorySha256: f.next.inventorySha256 });
  } finally { await home.cleanup(); }

  const cleaned = await managerFixture();
  try {
    const store = ControllerStore.acquire(cleaned.location);
    try {
      const current = store.inspect();
      assert.equal(current.kind, 'present');
      const { snapshot } = current;
      const operationId = 'dependency-cleanup';
      store.writeOperationData(operationId, 'install-retry', { schemaVersion: 1, installationId: cleaned.location.installationId,
        home: cleaned.home, operationId, cleanupComplete: true });
      store.commit({ ...snapshot, revision: snapshot.revision + 1, installation: { ...snapshot.installation, activeReleaseId: undefined },
        lastResult: { operationId, phase: 'stopped' } }, snapshot.revision);
    } finally { store.close(); }
    cleaned.peers.lifecycle!.observe = lifecycleShutdownPeer().observe;
    const installed = await cleaned.manager().install(requireTerminal({ stdin: { isTTY: true }, stdout: { isTTY: true }, stderr: { isTTY: true } }),
      'fresh-after-cleanup', delivery);
    assert.equal(installed.state.phase, 'ready', installed.state.message);
    assert.equal(cleaned.state.migrations.length, 0);
  } finally { await cleaned.cleanup(); }

  for (const migrations of [[], hooks]) {
    const f = await managerFixture();
    try {
      f.next.manifest.migrations = migrations;
      const result = await upgrade(f, 'no-migration');
      assert.equal(result.state.phase, 'ready', result.state.message);
      assert.equal(f.state.migrations.length, 1);
      const completion = readMigrationCompletion(f.location, f.next);
      assert.equal(completion?.kind, 'upgrade');
      assert.equal(completion.outcome, 'no-migration');
      assert.deepEqual(completion.admission, f.state.migrations[0]);
    } finally { await f.cleanup(); }
  }
});

test('Validated original migration evidence is committed before exact activation', async () => {
  for (const blocked of ['journal', 'ownership', 'none'] as const) {
    const f = await managerFixture();
    try {
      f.next.manifest.migrations = hooks;
      f.state.performedWork = true;
      if (blocked === 'journal') f.state.journalValidated = false;
      if (blocked === 'ownership') f.state.ownership = 'held';
      const activate = f.peers.lifecycle!.activate;
      f.peers.lifecycle!.activate = async (...args) => {
        assert.equal(blocked, 'none');
        const completion = readMigrationCompletion(f.location, args[0]);
        assert.equal(completion?.kind, 'upgrade');
        assert.equal(completion.outcome, 'migrated');
        assert.equal(completion.fromReleaseId, f.old.releaseId);
        assert.deepEqual(completion.admission, f.state.migrations[0]);
        assert.equal(completion.journalSha256, digest(completion.admission.sessionId + '-journal'));
        assert.notEqual(completion.admission.sessionId, args[1].sessionId);
        return activate(...args);
      };
      const outcome = await upgrade(f, 'exact-cutover');
      if (blocked === 'none') {
        assert.equal(outcome.state.phase, 'ready', outcome.state.message);
        assert.equal(f.state.activations.length, 1);
      } else {
        assert.equal(outcome.state.phase, 'blocked');
        assert.equal(f.state.activations.length, 0);
        assert.equal(readMigrationCompletion(f.location, f.next), undefined);
      }
    } finally { await f.cleanup(); }
  }
});

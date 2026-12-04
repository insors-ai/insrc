import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { spawnFixture } from '../../daemon/tools/__tests__/_proc.js';
import { ControllerStore } from '../controller-store.js';
import { probeDataLease } from '../daemon-data-lease.js';
import { migrationReceiptPath } from '../lifecycle-evidence.js';
import { publishMigrationExit } from '../lifetime-receipts.js';
import { authorizeLiveAdmission, openLiveAdmission } from '../live-admission.js';
import { migrationJournalScope, readMigrationJournal } from '../migration-journal.js';
import type { LaunchAdmission } from '../peer-contracts.js';
import { digest } from '../release-descriptor.js';
import { installedControlFixture } from './_installed-control-fixture.js';
import { managerFixture } from './_manager-fixture.js';

interface HookFixture {
  id: string;
  check: string;
  run?: string;
  test?: string;
}

async function setup(hooks: HookFixture[]) {
  const f = await managerFixture();
  try {
    assert.ok(f.capture);
    const capture = f.capture, candidate = f.next;
    const out = fileURLToPath(new URL('../../../out/', import.meta.url));
    cpSync(join(out, 'installer'), join(candidate.directory, 'out', 'installer'), { recursive: true });
    const daemon = join(candidate.directory, 'out', 'daemon');
    mkdirSync(daemon, { recursive: true });
    for (const file of ['index.js', 'managed-boot.js', 'upgrade-hooks.js']) cpSync(join(out, 'daemon', file), join(daemon, file));
    writeFileSync(join(daemon, 'application.js'), "throw new Error('Ordinary application boot was entered');\n");
    candidate.manifest.migrations = hooks.map(({ id }) => ({ id, version: '1', module: `out/daemon/${id}.js` }));
    for (const { id, check, run = '', test: validate = "return { passed: true, detail: 'ok' };" } of hooks) {
      writeFileSync(join(daemon, id + '.js'), `
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { registerUpgradeResource } from './upgrade-hooks.js';
function trace(context, stage) { appendFileSync(join(context.dataHome, 'hook-trace'), '${id}:' + stage + '\\n'); }
export async function check(context) { trace(context, 'check'); ${check} }
export async function run(context) {
  trace(context, 'run');
  const journal = JSON.parse(readFileSync(join(context.dataHome, 'install', 'operations', context.operationId, 'migration-journal.json')));
  assert.equal(journal.hooks.find(hook => hook.id === '${id}').runStarted, true);
  ${run}
}
export async function test(context) { trace(context, 'test'); ${validate} }
`);
    }
    const runtime = await installedControlFixture(f.location, f.target, candidate, capture);
    const dependencies = join(candidate.directory, 'node_modules');
    symlinkSync(fileURLToPath(new URL('../../../node_modules', import.meta.url)), dependencies, 'junction');
    capture.allowFixtureSymlink(dependencies);
    const entry = join(daemon, 'index.js');
    const inventory = readFileSync(join(candidate.directory, 'inventory.json'));
    const tracePath = join(f.home, 'hook-trace');
    function trace(): string[] { return existsSync(tracePath) ? readFileSync(tracePath, 'utf8').trim().split('\n') : []; }
    function child(ipc: boolean) {
      return capture.trackChild(spawnFixture(runtime.node, [entry], { stdio: ipc ? ['ignore', 'ignore', 'pipe', 'ipc'] : ['ignore', 'ignore', 'pipe'],
        env: { ...process.env, INSRC_HOME: f.home, INSRC_INSTALLATION_ID: f.location.installationId, NODE_OPTIONS: '', NODE_PATH: '' } }));
    }
    async function run(sessionId: string, options: { forge?: boolean; retainsPriorJournal?: boolean } = {}) {
      const { forge, retainsPriorJournal } = options;
      const store = ControllerStore.acquire(f.location);
      let owner: Awaited<ReturnType<typeof openLiveAdmission>> | undefined;
      try {
        const state = store.inspect();
        assert.equal(state.kind, 'present');
        const snapshot = state.snapshot;
        const identity = { installationId: f.location.installationId, operationId: 'upgrade', candidateReleaseId: candidate.releaseId,
          candidateInventorySha256: candidate.inventorySha256, sessionId, childInstanceId: sessionId + '-instance', completionNonce: digest(sessionId) };
        const admission: LaunchAdmission = { ...identity, schemaVersion: 1, purpose: 'migration', ownerNonce: digest(sessionId + '-owner'),
          controllerRevision: snapshot.revision + 1, receiptPath: migrationReceiptPath(f.location, identity) };
        store.writeOperationData(identity.operationId, 'admission', admission, snapshot.operation !== undefined);
        store.commit({ ...snapshot, revision: admission.controllerRevision,
          installation: { ...snapshot.installation, operationId: identity.operationId },
          operation: { operationId: identity.operationId, candidateId: candidate.releaseId, predecessorId: f.old.releaseId, phase: 'migrating' } }, snapshot.revision);
        owner = await openLiveAdmission(f.location, admission, () => {
          store.assertHeld();
          assert.deepEqual(store.readOperationData(identity.operationId, 'admission'), admission);
        });
        await authorizeLiveAdmission(f.location, admission, owner.reference, 'spawn');
        const actor = child(true);
        const closed = once(actor, 'close');
        let log = '';
        actor.stderr?.on('data', data => { log = (log + String(data)).slice(-8192); });
        const frames: unknown[] = [];
        actor.on('message', frame => { frames.push(frame); });
        const reference = forge ? { ...owner.reference, capability: 'a'.repeat(64) } : owner.reference;
        actor.send({ protocolVersion: 1, installationId: f.location.installationId, target: f.target, admission, reference });
        const [exitCode, signal] = await closed as [number, null];
        assert.equal(signal, null, log);
        if (!forge) assert.deepEqual(frames, [{ kind: 'migration-admitted', admission }], log);
        else assert.deepEqual(frames, [], log);
        const journal = !forge && !retainsPriorJournal ? readMigrationJournal(migrationJournalScope(f.location, candidate, inventory, admission, f.old.releaseId)) : undefined;
        return { admission, journal, exitCode, log };
      } finally {
        try { await owner?.close(); } finally { store.close(); }
      }
    }
    return { ...f, trace, run, child };
  } catch (cause) {
    await f.cleanup();
    throw cause;
  }
}

const needed = "return { needed: true, reason: 'planned' };";
const skip = "return { needed: false, reason: 'no change needed' };";

test('Ordered hooks skip clean checks, record before mutation and stop at the first failed stage', async () => {
  const f = await setup([{ id: 'skip-first', check: skip }, { id: 'failing', check: needed,
    test: "return { passed: false, detail: 'test rejected the mutation' };" }, { id: 'never', check: needed }]);
  try {
    const result = await f.run('first');
    assert.equal(result.exitCode, 1, result.log);
    assert.deepEqual(f.trace(), ['skip-first:check', 'failing:check', 'failing:run', 'failing:test']);
    assert.equal(result.journal?.status, 'blocked');
    assert.equal(result.journal?.detail, 'test rejected the mutation');
    assert.deepEqual(result.journal?.hooks.map(hook => hook.stage), ['skipped', 'test', 'pending']);
  } finally { await f.cleanup(); }
});

test('An interrupted run still requires a passing test when retry says not needed', async () => {
  const f = await setup([{ id: 'validated-first', check: needed }, { id: 'interrupted', check: `
    return { needed: !existsSync(join(context.dataHome, 'mutated')), reason: 'inspect prior work' };
  `, run: `writeFileSync(join(context.dataHome, 'mutated'), 'applied'); throw new Error('interrupted after mutation');`,
  test: `return { passed: readFileSync(join(context.dataHome, 'mutated'), 'utf8') === 'applied', detail: 'verified' };` }]);
  try {
    const first = await f.run('interrupted-first');
    assert.equal(first.exitCode, 1, first.log);
    assert.equal(first.journal?.hooks[1]?.runStarted, true);
    assert.equal(first.journal?.hooks[1]?.testPassed, false);
    publishMigrationExit(f.location, first.admission, { exitCode: first.exitCode, signal: null });
    const second = await f.run('interrupted-retry');
    assert.equal(second.exitCode, 0, second.log);
    assert.deepEqual(f.trace(), ['validated-first:check', 'validated-first:run', 'validated-first:test', 'interrupted:check', 'interrupted:run', 'interrupted:check', 'interrupted:test']);
    assert.equal(second.journal?.status, 'validated');
  } finally { await f.cleanup(); }
});

test('Repeated migration retries preserve the validated hook prefix and completed attempt receipts', async () => {
  const f = await setup([{ id: 'validated-first', check: needed }, { id: 'interrupted', check: `
    return { needed: !existsSync(join(context.dataHome, 'mutated')), reason: 'inspect prior work' };
  `, run: `writeFileSync(join(context.dataHome, 'mutated'), 'applied'); throw new Error('interrupted after mutation');`,
  test: `return { passed: existsSync(join(context.dataHome, 'validated')), detail: 'external validation' };` }]);
  try {
    const first = await f.run('multi-first');
    assert.equal(first.exitCode, 1, first.log);
    const prefix = first.journal?.hooks[0];
    assert.equal(prefix?.stage, 'passed');
    assert.equal(prefix?.testPassed, true);
    assert.equal(first.journal?.hooks[1]?.stage, 'run');
    publishMigrationExit(f.location, first.admission, { exitCode: first.exitCode, signal: null });
    const originalReceipt = readFileSync(first.admission.receiptPath);

    const second = await f.run('multi-retry-one');
    assert.equal(second.exitCode, 1, second.log);
    assert.equal(second.admission.operationId, first.admission.operationId);
    assert.deepEqual(second.journal?.hooks[0], prefix);
    assert.equal(second.journal?.hooks[1]?.stage, 'test');
    assert.equal(second.journal?.hooks[1]?.runStarted, true);
    publishMigrationExit(f.location, second.admission, { exitCode: second.exitCode, signal: null });
    const retryReceipt = readFileSync(second.admission.receiptPath);

    writeFileSync(join(f.home, 'validated'), 'passed');
    const third = await f.run('multi-retry-two');
    assert.equal(third.exitCode, 0, third.log);
    assert.equal(third.admission.operationId, first.admission.operationId);
    assert.equal(third.journal?.status, 'validated');
    assert.deepEqual(third.journal?.hooks[0], prefix);
    assert.equal(third.journal?.hooks[1]?.testPassed, true);
    assert.deepEqual(readFileSync(first.admission.receiptPath), originalReceipt);
    assert.deepEqual(readFileSync(second.admission.receiptPath), retryReceipt);
    assert.deepEqual(f.trace(), ['validated-first:check', 'validated-first:run', 'validated-first:test',
      'interrupted:check', 'interrupted:run', 'interrupted:check', 'interrupted:test', 'interrupted:check', 'interrupted:test']);
  } finally { await f.cleanup(); }
});

test('Managed migration dispatch requires exact admission and lease and closes only hook resources', async () => {
  const f = await setup([{ id: 'owned', check: needed, run: `
    registerUpgradeResource(() => trace(context, 'close-first'));
    registerUpgradeResource(() => { trace(context, 'close-failing'); throw Error('could not close fixture resource'); });
  ` }]);
  try {
    const ordinary = f.child(false);
    assert.deepEqual(await once(ordinary, 'close'), [1, null]);
    assert.deepEqual(f.trace(), []);
    assert.equal(probeDataLease(f.location), 'absent');
    const forged = await f.run('forged', { forge: true });
    assert.equal(forged.exitCode, 1, forged.log);
    assert.deepEqual(f.trace(), []);
    assert.equal(probeDataLease(f.location), 'absent');
    const admitted = await f.run('admitted');
    assert.equal(admitted.exitCode, 1, admitted.log);
    assert.deepEqual(f.trace(), ['owned:check', 'owned:run', 'owned:test', 'owned:close-failing', 'owned:close-first']);
    assert.equal(admitted.journal?.status, 'closure-uncertain');
    assert.match(admitted.journal?.detail ?? '', /closure is unconfirmed/);
    assert.equal(probeDataLease(f.location), 'released');
    publishMigrationExit(f.location, admitted.admission, { exitCode: admitted.exitCode, signal: null });
    const retry = await f.run('closure-retry', { retainsPriorJournal: true });
    assert.equal(retry.exitCode, 1, retry.log);
    assert.match(retry.log, /Previous hook resource closure is unconfirmed/);
    assert.deepEqual(f.trace(), ['owned:check', 'owned:run', 'owned:test', 'owned:close-failing', 'owned:close-first']);
  } finally { await f.cleanup(); }
});

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { describeQualificationEvidence } from '../installer-qualification-evidence.mjs';
import { runRetainedQualificationPhase, verifyPhaseClosure } from '../run-installer-qualification-cycle.mjs';

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'insrc-cycle-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, cycle: 's8', target: 'darwin-arm64', phases: [
    { id: 'no-bundle', mode: 'bundle', surface: 'manual', kind: 'unavailable', reason: 'Exact predecessor ZIP absent' },
    { id: 'windows', mode: 'shared', surface: 'suite', kind: 'deferred', reason: 'Windows deferred' },
  ] };
}

test('retained cycle preserves unavailable and deferred rows and refuses changed or out-of-order admission', async t => {
  const input = await fixture(t);
  await assert.rejects(runRetainedQualificationPhase(input, 'windows'), /Previous qualification phase/);
  const first = await runRetainedQualificationPhase(input, 'no-bundle');
  assert.equal(first.status, 'unavailable');
  assert.equal(first.closure, 'not-run');
  assert.deepEqual(await runRetainedQualificationPhase(input, 'no-bundle'), first);
  const deferred = await runRetainedQualificationPhase(input, 'windows');
  assert.equal(deferred.status, 'deferred');
  await assert.rejects(runRetainedQualificationPhase({ ...input, phases: input.phases.toReversed() }, 'no-bundle'), /Previous qualification phase/);
  await assert.rejects(runRetainedQualificationPhase({ ...input, cycle: undefined }, 'no-bundle'), /Invalid qualification cycle identity/);
});

test('retained cycle never reopens an interrupted phase without positive closure', async t => {
  const input = await fixture(t);
  const journal = join(input.root, input.cycle, input.target);
  await mkdir(journal, { recursive: true });
  const previous = join(journal, 'no-bundle.start.json');
  await writeFile(previous, '{"unresolved":true}\n');
  await assert.rejects(runRetainedQualificationPhase(input, 'no-bundle'), { code: 'EEXIST' });
  await assert.rejects(runRetainedQualificationPhase(input, 'windows'), /Previous qualification phase/);
  assert.equal(await readFile(previous, 'utf8'), '{"unresolved":true}\n');
});

test('phase closure requires exact sentinels, owned disposal and intact evidence', async t => {
  const { root } = await fixture(t);
  const file = join(root, 'phase.json');
  const record = join(root, 'results.json');
  await writeFile(record, '{"test":"passed"}\n');
  const evidence = [await describeQualificationEvidence(root, 'results.json')];
  const cleanup = { confirmedClosed: true, closureMode: 'owned-groups', cancellationErrors: [], evidenceErrors: [] };
  const hostSentinel = { before: 'a'.repeat(64), after: 'a'.repeat(64) };
  await writeFile(file, JSON.stringify({ resultCode: 0, evidence, cleanup }));
  await assert.rejects(verifyPhaseClosure(root), /positive owned closure/);
  await writeFile(file, JSON.stringify({ resultCode: 0, evidence, cleanup, hostSentinel, scope: 'guest-fixture' }));
  assert.equal((await verifyPhaseClosure(root)).report.scope, 'guest-fixture');
  await writeFile(record, '{"test":"failed"}\n');
  await assert.rejects(verifyPhaseClosure(root), /evidence changed/);
});

import assert from 'node:assert/strict';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { assessQualificationRun, describeQualificationEvidence } from '../installer-qualification-evidence.mjs';

const hash = (digit: string) => digit.repeat(64);
const graceful = { mode: 'bundle', surface: 'vscode', id: 'graceful-stop' };
const refusal = { mode: 'bundle', surface: 'manual', id: 'immediate-refusal' };
const immediate = { mode: 'bundle', surface: 'manual', id: 'native-immediate-exit' };

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'insrc-installer-evidence-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'result.tap'), 'TAP version 13\n# pass 1\n');
  const evidence = await describeQualificationEvidence(root, 'result.tap');
  const environment = { platform: 'linux', osVersion: 'Ubuntu 22.04.5', kernelVersion: '6.12', baseline: 'jammy',
    processArchitecture: 'arm64', kernelArchitecture: 'arm64', virtualization: 'orbstack', translation: 'native',
    filesystem: 'ext4', profile: 'normal' };
  const candidate = { bundle: { predecessorArchiveSha256: hash('a'), archiveSha256: hash('b'), manifestSha256: hash('c'), releaseId: 'bundle-2' },
    dev: { repository: 'https://example.invalid/fixture', branch: 'test', predecessorCommit: 'a'.repeat(40), sourceCommit: 'b'.repeat(40), releaseId: 'dev-2' },
    runtime: { nodeVersion: '22.22.1', npmVersion: '10.9.4', abi: '127', sha256: hash('d') }, scriptSha256: hash('e'), nativeBindingSha256: hash('f'),
    vscode: { version: '1.95.0', sha256: hash('1') }, jetbrains: { version: '2024.2', sha256: hash('2') } };
  const passed = { status: 'passed', observed: 'Recorded exit proof', cleanup: 'confirmed', evidence: [evidence] };
  const run = { schemaVersion: 1, environment, candidate, startedAt: '2026-12-05T10:00:00Z', finishedAt: '2026-12-05T10:05:00Z',
    hostSentinel: { before: hash('3'), after: hash('3') }, scenarios: [{ ...graceful, ...passed }] };
  return { root, run, passed, expected: { environment: structuredClone(environment), candidate: structuredClone(candidate), required: [graceful] } };
}

test('exact-evidence-identity-and-provenance', async t => {
  const { root, run, expected } = await fixture(t);
  assert.deepEqual(await assessQualificationRun(root, run, expected), { qualified: true, blockers: [] });

  for (const change of [
    (value: typeof run) => { value.environment.translation = 'translated'; },
    (value: typeof run) => { value.candidate.dev.sourceCommit = 'c'.repeat(40); },
    (value: typeof run) => { value.candidate.bundle.archiveSha256 = hash('0'); },
    (value: typeof run) => { value.candidate.runtime.sha256 = hash('0'); },
    (value: typeof run) => { value.candidate.vscode.sha256 = hash('0'); },
    (value: typeof run) => { value.candidate.jetbrains.version = '2025.1'; },
  ]) {
    const mismatched = structuredClone(run);
    change(mismatched);
    await assert.rejects(assessQualificationRun(root, mismatched, expected), /identity mismatch/);
  }

  for (const path of ['../result.tap', '/result.tap', '..\\result.tap', 'C:result.tap']) {
    await assert.rejects(describeQualificationEvidence(root, path), /invalid qualification evidence path/i);
  }
  if (process.platform !== 'win32') {
    await symlink(join(root, 'result.tap'), join(root, 'alias.tap'));
    await assert.rejects(describeQualificationEvidence(root, 'alias.tap'), /alias/);
  }
  await writeFile(join(root, 'result.tap'), 'TAP version 13\n# fail 1\n');
  await assert.rejects(assessQualificationRun(root, run, expected), /digest or size mismatch/);
});

test('matrix-required-row-and-status-accounting', async t => {
  const { root, run, passed, expected } = await fixture(t);
  run.scenarios.push({ ...refusal, ...passed, observed: 'Immediate exit was explicitly refused' });
  expected.required.push(refusal, immediate);
  const rowKey = JSON.stringify([immediate.mode, immediate.surface, immediate.id]);
  assert.deepEqual(await assessQualificationRun(root, run, expected), { qualified: false, blockers: [{ scenario: rowKey, reason: 'missing' }] });
  for (const status of ['failed', 'unavailable', 'deferred']) {
    const withImmediate = { ...run, scenarios: [...run.scenarios, { ...immediate, ...passed, status }] };
    assert.deepEqual(await assessQualificationRun(root, withImmediate, expected), { qualified: false, blockers: [{ scenario: rowKey, reason: status }] });
  }
  await assert.rejects(assessQualificationRun(root, run, { ...expected, required: [] }), /Invalid qualification expectation/);
  await assert.rejects(assessQualificationRun(root, { ...run, scenarios: [...run.scenarios, ...run.scenarios] }, expected), /Duplicate qualification scenario/);
});

test('owned-cleanup-and-host-sentinel-gate', async t => {
  const { root, run, passed, expected } = await fixture(t);
  const rowKey = JSON.stringify([graceful.mode, graceful.surface, graceful.id]);
  const withoutProof = { ...run, scenarios: [{ ...graceful, ...passed, cleanup: 'uncertain', evidence: [] }] };
  assert.deepEqual(await assessQualificationRun(root, withoutProof, expected), {
    qualified: false, blockers: [{ scenario: rowKey, reason: 'cleanup-unconfirmed' }, { scenario: rowKey, reason: 'missing-provenance' }],
  });
  const missingRuntime = { ...run.candidate, runtime: null };
  assert.deepEqual(await assessQualificationRun(root, { ...run, candidate: missingRuntime }, { ...expected, candidate: missingRuntime }), {
    qualified: false, blockers: [{ scenario: rowKey, reason: 'missing-provenance' }],
  });
  const hostChanged = { ...run, hostSentinel: { ...run.hostSentinel, after: hash('4') } };
  assert.deepEqual(await assessQualificationRun(root, hostChanged, expected), { qualified: false, blockers: [{ reason: 'host-state-changed' }] });
});

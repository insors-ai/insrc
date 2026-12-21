import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRepoLifecycle } from '../../workflow/artifact-core/repo-lifecycle.js';
import { artifact } from '../../workflow/artifact-core/__tests__/store-kit.js';
import { artifactJsonPath } from '../../workflow/storage.js';
import { QA_RELEASE_CANDIDATE_MARKER, QA_ROLLOUT_BUILD_ID } from '../../shared/qa-release-approval.js';
import { handleQaReleaseApproval } from '../qa-release-approval.js';
import { buildHandlerRuntime } from '../handler-runtime.js';
const actor = { id: 'person:release-fixture', kind: 'person' as const, properties: {} };
test('native release approval requires current logged BUILD approval and candidate binding', async () => {
  // Private temporary lifecycle fixture; never a real workflow approval or
  // qualification receipt. The handler itself exposes no mutation operation.
  const repo = mkdtempSync(join(tmpdir(), 'qa-release-approval-')), runtime = createRepoLifecycle(repo), candidateHash = 'a'.repeat(64);
  const deps = { lifecycle: () => runtime }, request = { repo, candidateHash };
  try {
    const build = { ...artifact(QA_ROLLOUT_BUILD_ID), payload: { body: { summary: 'Fixture only\n' + QA_RELEASE_CANDIDATE_MARKER + candidateHash }, citations: [] } };
    await runtime.store.write(build, actor);
    const path = artifactJsonPath(repo, QA_ROLLOUT_BUILD_ID), draft = readFileSync(path, 'utf8');
    assert.deepEqual(await handleQaReleaseApproval(request, [repo], deps), { kind: 'unavailable', reason: 'not-approved' });
    await runtime.service.apply(QA_ROLLOUT_BUILD_ID, 'approve', actor, { override: { reason: 'temporary fixture only' } });
    const current = await handleQaReleaseApproval(request, [repo], deps); assert.equal(current.kind, 'current', JSON.stringify(current));
    if (current.kind !== 'current') throw Error('No fixture approval');
    assert.equal(current.approval.candidateHash, candidateHash); assert.equal(current.approval.integrity, true);
    const none = {} as never;
    const handlers = buildHandlerRuntime({ db: none, configStore: none, queue: none, indexer: none,
      registeredRepos: async () => new Set([repo]), startedAt: 0, shutdown() {}, attachedClients: () => [], understandingService: () => undefined });
    assert.deepEqual(await handlers.rpcHandlers['workflow.releaseApproval']!(request), current, 'registered IPC composition reads the same native lifecycle binding');
    assert.deepEqual(await handleQaReleaseApproval({ ...request, approved: true }, [repo], deps), { kind: 'unavailable', reason: 'invalid-request' });
    assert.deepEqual(await handleQaReleaseApproval(request, [], deps), { kind: 'unavailable', reason: 'not-registered' });
    assert.deepEqual(await handleQaReleaseApproval({ ...request, candidateHash: 'b'.repeat(64) }, [repo], deps), { kind: 'unavailable', reason: 'candidate-mismatch' });
    const approved = readFileSync(path, 'utf8'), raw = JSON.parse(approved);
    raw.meta.lifecycle.approval.revision++;
    writeFileSync(path, JSON.stringify(raw)); assert.equal((await handleQaReleaseApproval(request, [repo], deps)).kind, 'unavailable');
    writeFileSync(path, approved);
    await runtime.service.updateContent(QA_ROLLOUT_BUILD_ID, actor, { body: { summary: 'Changed source evidence\n' + QA_RELEASE_CANDIDATE_MARKER + candidateHash }, citations: [] });
    assert.deepEqual(await handleQaReleaseApproval(request, [repo], deps), { kind: 'unavailable', reason: 'not-approved' });
    await runtime.service.apply(QA_ROLLOUT_BUILD_ID, 'approve', actor, { override: { reason: 'temporary changed fixture only' } });
    const changed = await handleQaReleaseApproval(request, [repo], deps); assert.equal(changed.kind, 'current');
    if (changed.kind === 'current') { assert.notEqual(changed.approval.contentHash, current.approval.contentHash); assert.ok(changed.approval.revision > current.approval.revision); }
    const stale = JSON.parse(draft); stale.meta.lifecycle.status = 'approved'; stale.meta.lifecycle.approval = JSON.parse(approved).meta.lifecycle.approval;
    writeFileSync(path, JSON.stringify(stale)); assert.equal((await handleQaReleaseApproval(request, [repo], deps)).kind, 'unavailable', 'JSON approval label cannot replace current audit history');
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

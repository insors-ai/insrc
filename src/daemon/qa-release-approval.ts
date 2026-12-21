/** Read current human-gated BUILD evidence through the daemon's lifecycle
 * store, never by accepting an 'approved' field from installed/workspace JSON. */
import { realpath } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { QA_RELEASE_CANDIDATE_MARKER, QA_ROLLOUT_BUILD_ID } from '../shared/qa-release-approval.js';
import type { QaReleaseApprovalResponse } from '../shared/qa-release-approval.js';
import { checkIntegrity } from '../workflow/artifact-core/lifecycle.js';
import { lifecycleFor } from './lifecycle-registry.js';
import type { RepoLifecycle } from './lifecycle-registry.js';

export async function handleQaReleaseApproval(params: unknown, registered: readonly string[],
  deps: { readonly lifecycle?: ((repo: string) => Pick<RepoLifecycle, 'store'>) | undefined } = {}): Promise<QaReleaseApprovalResponse> {
  const unavailable = (reason: Extract<QaReleaseApprovalResponse, { kind: 'unavailable' }>['reason']): QaReleaseApprovalResponse => ({ kind: 'unavailable', reason });
  if (!params || typeof params !== 'object' || Array.isArray(params) || Object.keys(params).sort().join(',') !== 'candidateHash,repo') return unavailable('invalid-request');
  const p = params as Record<string, unknown>, candidate = p['candidateHash'], repo = p['repo'];
  if (typeof candidate !== 'string' || !/^[a-f0-9]{64}$/.test(candidate) || typeof repo !== 'string' || repo.length > 4096 || !isAbsolute(repo)) return unavailable('invalid-request');
  try {
    const root = await realpath(repo);
    if (!registered.includes(root)) return unavailable('not-registered');
    const { store } = (deps.lifecycle ?? lifecycleFor)(root);
    await store.finishPending(QA_ROLLOUT_BUILD_ID);
    const artifact = await store.readWithHistory(QA_ROLLOUT_BUILD_ID), lc = artifact.lifecycle;
    const revision = lc.revision, approval = lc.approval;
    if (!/^[a-f0-9]{64}$/.test(revision.contentHash) || revision.number < 1 ||
        !checkIntegrity({ description: artifact.description, payload: artifact.payload, lifecycle: lc }, artifact.changeLog).ok) return unavailable('integrity');
    if (!['approved', 'completed'].includes(lc.status) || !approval || approval.revision !== revision.number) return unavailable('not-approved');
    // Strict history baseline: legacy empty hashes/unlogged approvals are not
    // release authority, even where ordinary lifecycle compatibility allows them.
    const lastRevision = [...artifact.changeLog].reverse().find(e => e.revision !== undefined);
    const approved = [...artifact.changeLog].reverse().find(e => e.operation === 'approve');
    const lastStatus = [...artifact.changeLog].reverse().find(e => e.status !== undefined);
    if (lastRevision?.revision?.number !== revision.number || lastRevision.revision.contentHash !== revision.contentHash ||
        approved?.revision?.number !== revision.number || approved.revision.contentHash !== revision.contentHash ||
        approved.actor.id !== approval.by.id || approved.actor.kind !== approval.by.kind ||
        approved.status?.to !== 'approved' || lastStatus?.status?.to !== lc.status) return unavailable('integrity');
    const summary = artifact.payload.body['summary'];
    const markers = typeof summary === 'string' ? summary.split(/\r?\n/).filter(s => s.startsWith(QA_RELEASE_CANDIDATE_MARKER)) : [];
    if (markers.length !== 1 || markers[0] !== QA_RELEASE_CANDIDATE_MARKER + candidate) return unavailable('candidate-mismatch');
    return { kind: 'current', approval: { version: 1, buildId: QA_ROLLOUT_BUILD_ID, revision: revision.number,
      contentHash: revision.contentHash, candidateHash: candidate, integrity: true, status: lc.status as 'approved' | 'completed' } };
  } catch { return unavailable('unavailable'); }
}

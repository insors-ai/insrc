/** Native release approval read contract. No operation here can approve a BUILD. */
export const QA_ROLLOUT_BUILD_ID = 'BUILD-04c4bdff636fc8b9-s1';
export const QA_RELEASE_CANDIDATE_MARKER = 'Qa release candidate SHA256: ';
export interface QaReleaseApprovalBinding {
  readonly version: 1;
  readonly buildId: typeof QA_ROLLOUT_BUILD_ID;
  readonly revision: number;
  readonly contentHash: string;
  readonly candidateHash: string;
}
export interface QaCurrentReleaseApproval extends QaReleaseApprovalBinding {
  readonly integrity: true;
  readonly status: 'approved' | 'completed';
}
export type QaReleaseApprovalResponse = { readonly kind: 'current'; readonly approval: QaCurrentReleaseApproval }
  | { readonly kind: 'unavailable'; readonly reason: 'invalid-request' | 'not-registered' | 'not-approved' | 'integrity' | 'candidate-mismatch' | 'unavailable' };
export function readQaCurrentReleaseApproval(value: unknown): QaCurrentReleaseApproval | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).sort().join(',') !== 'buildId,candidateHash,contentHash,integrity,revision,status,version') return undefined;
  const v = value as Record<string, unknown>;
  if (v['version'] !== 1 || v['buildId'] !== QA_ROLLOUT_BUILD_ID || v['integrity'] !== true ||
      !['approved', 'completed'].includes(v['status'] as string) || !Number.isSafeInteger(v['revision']) || (v['revision'] as number) < 1 ||
      typeof v['contentHash'] !== 'string' || !/^[a-f0-9]{64}$/.test(v['contentHash']) ||
      typeof v['candidateHash'] !== 'string' || !/^[a-f0-9]{64}$/.test(v['candidateHash'])) return undefined;
  return { version: 1, buildId: QA_ROLLOUT_BUILD_ID, revision: v['revision'] as number, contentHash: v['contentHash'],
    candidateHash: v['candidateHash'], integrity: true, status: v['status'] as 'approved' | 'completed' };
}

/** Release data is evidence, never authority supplied by a workspace or webview.
 * The native composition must independently obtain the CURRENT approved BUILD
 * binding. Parsing this catalog alone cannot enable authoring. */
import type { QaInstalledTuple } from './qa-authoring-readiness.js';
import { qaMetadataHash, qaMetadataJson } from './qa-origin-binding.js';
import { QA_ROLLOUT_BUILD_ID } from '../../../src/shared/qa-release-approval.js';
import type { QaReleaseApprovalBinding } from '../../../src/shared/qa-release-approval.js';
export type { QaCurrentReleaseApproval } from '../../../src/shared/qa-release-approval.js';
import type { QaCurrentReleaseApproval } from '../../../src/shared/qa-release-approval.js';

export const QA_RELEASE_CANDIDATE = 'qa-release/candidate.json';
export const QA_RELEASE_APPROVAL = 'qa-release/approval.json';
export const QA_RELEASE_BUILD = QA_ROLLOUT_BUILD_ID;
export const QA_PROOF_KINDS = ['native-preservation', 'native-concurrency', 'browser-ux', 'performance', 'cli', 'installed-vsix', 'source-review'] as const;
export type QaProofKind = typeof QA_PROOF_KINDS[number];
export interface QaReleaseFile { readonly path: string; readonly bytes: number; readonly sha256: string }
export interface QaReleaseProof extends QaReleaseFile { readonly kind: QaProofKind }
export interface QaReleaseEnvironment { readonly platform: string; readonly arch: string; readonly node: string; readonly vscode: string }
export interface QaReleaseQualification {
  readonly tuple: QaInstalledTuple;
  readonly environment: QaReleaseEnvironment;
  readonly proofPaths: readonly string[];
}
/** A preapproval test input, never a release catalog or a passing qualification.
 * It lives outside the application payload and requires native trial authority. */
export interface QaReleaseTrial {
  readonly version: 1; readonly kind: 'candidate-trial';
  readonly sources: readonly QaReleaseFile[]; readonly payload: readonly QaReleaseFile[];
  readonly runtimes: readonly { readonly tuple: QaInstalledTuple; readonly environment: QaReleaseEnvironment }[];
}
export interface QaReleaseCandidate {
  readonly version: 1;
  readonly buildId: typeof QA_RELEASE_BUILD;
  /** Canonical registered source authority whose current approved BUILD is read
   * through daemon IPC. This is part of the approved candidate, never a setting. */
  readonly authorityRepo: string;
  readonly sources: readonly QaReleaseFile[];
  readonly payload: readonly QaReleaseFile[];
  readonly proofs: readonly QaReleaseProof[];
  readonly qualifications: readonly QaReleaseQualification[];
  /** Evidence cannot be pruned automatically while installation/recovery is unresolved. */
  readonly retention: { readonly maxFiles: 512; readonly maxBytes: 1073741824; readonly retirement: 'explicit-after-recovery' };
}
export interface QaReleaseApproval extends QaReleaseApprovalBinding {}
/** Native lifecycle read, not a serialized catalog field or approval boolean.
 * T13 owns the only production construction and checks lifecycle integrity,
 * current revision/approval and the BUILD's exact candidate binding via IPC. */
const digest = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 4096 && !/[\x00-\x1f]/.test(v);
export const qaReleasePath = (v: unknown): v is string => text(v) && v.length <= 512 && !v.includes('\\') && !v.startsWith('/') &&
  v.split('/').every(p => p !== '' && p !== '.' && p !== '..' && !p.includes(':'));
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const keys = (v: unknown, names: string): v is Record<string, unknown> => object(v) && Object.keys(v).sort().join(',') === names.split(',').sort().join(',');
function file(v: unknown): v is QaReleaseFile {
  return object(v) && qaReleasePath(v['path']) && Number.isSafeInteger(v['bytes']) && (v['bytes'] as number) >= 0 &&
    (v['bytes'] as number) <= 128 * 1024 * 1024 && digest(v['sha256']);
}
function files(v: unknown, proof = false): v is QaReleaseFile[] {
  return Array.isArray(v) && v.length > 0 && v.length <= (proof ? 512 : 8192) && v.every((f, i) =>
    keys(f, proof ? 'path,bytes,sha256,kind' : 'path,bytes,sha256') && file(f) &&
    (!proof || QA_PROOF_KINDS.includes(f['kind'] as QaProofKind)) && (i === 0 || v[i - 1].path < f.path));
}
function tuple(v: unknown): v is QaInstalledTuple {
  if (!keys(v, 'provider,binaryPath,version,artifactHashes,runConfig,permissionMode') ||
      !['claude', 'codex', 'vibe'].includes(v['provider'] as string) || !text(v['binaryPath']) || !v['binaryPath'].startsWith('/') || !text(v['version']) ||
      !['manual', 'edit-auto', 'auto'].includes(v['permissionMode'] as string) || !object(v['runConfig']) ||
      Object.entries(v['runConfig']).some(([k, val]) => !['model', 'effort'].includes(k) || !text(val)) ||
      !object(v['artifactHashes']) || Object.keys(v['artifactHashes']).length < 2 || Object.keys(v['artifactHashes']).length > 32 ||
      Object.entries(v['artifactHashes']).some(([k, val]) => !/^[a-z][a-z0-9-]{0,63}$/.test(k) || !digest(val))) return false;
  return digest(v['artifactHashes']['launcher']) && digest(v['artifactHashes']['executable']);
}
function bounded(v: unknown): unknown { return JSON.parse(qaMetadataJson(v)); }
export function readQaReleaseTrial(value: unknown): QaReleaseTrial | undefined {
  try {
    const v = bounded(value);
    if (!keys(v, 'version,kind,sources,payload,runtimes') || v['version'] !== 1 || v['kind'] !== 'candidate-trial' ||
        !files(v['sources']) || !files(v['payload']) || !Array.isArray(v['runtimes']) || !v['runtimes'].length || v['runtimes'].length > 64 ||
        v['payload'].some(f => [QA_RELEASE_CANDIDATE, QA_RELEASE_APPROVAL].includes(f.path))) return undefined;
    for (const r of v['runtimes']) if (!keys(r, 'tuple,environment') || !tuple(r['tuple']) ||
      !keys(r['environment'], 'platform,arch,node,vscode') || !Object.values(r['environment']).every(text)) return undefined;
    return v as unknown as QaReleaseTrial;
  } catch { return undefined; }
}
/** Deep copy into closed, bounded data. Unknown fields and unsorted/duplicate paths fail closed. */
export function readQaReleaseCandidate(value: unknown): QaReleaseCandidate | undefined {
  try {
    const v = bounded(value);
    if (!keys(v, 'version,buildId,authorityRepo,sources,payload,proofs,qualifications,retention') || v['version'] !== 1 || v['buildId'] !== QA_RELEASE_BUILD ||
        !text(v['authorityRepo']) || !v['authorityRepo'].startsWith('/') || v['authorityRepo'].split('/').some(p => p === '.' || p === '..') ||
        !files(v['sources']) || !files(v['payload']) || !files(v['proofs'], true) ||
        !keys(v['retention'], 'maxFiles,maxBytes,retirement') || v['retention']['maxFiles'] !== 512 || v['retention']['maxBytes'] !== 1073741824 ||
        v['retention']['retirement'] !== 'explicit-after-recovery' ||
        (v['proofs'] as QaReleaseProof[]).reduce((n, p) => n + p.bytes, 0) > 1073741824 ||
        !Array.isArray(v['qualifications']) || v['qualifications'].length < 1 || v['qualifications'].length > 64 ||
        (v['payload'] as QaReleaseFile[]).some(f => [QA_RELEASE_CANDIDATE, QA_RELEASE_APPROVAL].includes(f.path)) ||
        !(v['payload'] as QaReleaseFile[]).some(f => f.path === 'out/extension.js') ||
        !(v['payload'] as QaReleaseFile[]).some(f => f.path === 'package.json')) return undefined;
    const proofs = v['proofs'] as QaReleaseProof[], seen = new Set<string>();
    for (const q of v['qualifications']) {
      if (!keys(q, 'tuple,environment,proofPaths') || !tuple(q['tuple']) ||
          !keys(q['environment'], 'platform,arch,node,vscode') || !Object.values(q['environment']).every(text) ||
          !Array.isArray(q['proofPaths']) || q['proofPaths'].length > 512 || !q['proofPaths'].every(qaReleasePath) ||
          new Set(q['proofPaths']).size !== q['proofPaths'].length) return undefined;
      const identity = qaMetadataHash([q['tuple'], q['environment']]); if (seen.has(identity)) return undefined; seen.add(identity);
      const paths = q['proofPaths'] as string[], selected = proofs.filter(p => paths.includes(p.path));
      if (selected.length !== q['proofPaths'].length || QA_PROOF_KINDS.some(k => !selected.some(p => p.kind === k))) return undefined;
    }
    return v as unknown as QaReleaseCandidate;
  } catch { return undefined; }
}
export function readQaReleaseApproval(value: unknown): QaReleaseApproval | undefined {
  try {
    const v = bounded(value);
    if (!keys(v, 'version,buildId,revision,contentHash,candidateHash') || v['version'] !== 1 || v['buildId'] !== QA_RELEASE_BUILD ||
        !Number.isSafeInteger(v['revision']) || (v['revision'] as number) < 1 || !digest(v['contentHash']) || !digest(v['candidateHash'])) return undefined;
    return v as unknown as QaReleaseApproval;
  } catch { return undefined; }
}
/** No 'approved' label inside the candidate. Approval is a separate exact-revision overlay. */
export function qaReleaseApprovalOverlay(candidate: QaReleaseCandidate, current: QaCurrentReleaseApproval): QaReleaseApproval {
  const parsed = readQaReleaseCandidate(candidate);
  if (!parsed || current.integrity !== true || !['approved', 'completed'].includes(current.status) ||
      current.candidateHash !== qaMetadataHash(parsed)) throw Error('Release approval is not current');
  const overlay = readQaReleaseApproval({ version: current.version, buildId: current.buildId, revision: current.revision,
    contentHash: current.contentHash, candidateHash: current.candidateHash });
  if (!overlay) throw Error('Release approval binding is invalid');
  return overlay;
}
export function qaReleaseApproved(candidate: QaReleaseCandidate, overlay: QaReleaseApproval, current: QaCurrentReleaseApproval,
  installed: QaInstalledTuple, environment: QaReleaseEnvironment): boolean {
  try {
    const parsed = readQaReleaseCandidate(candidate), approval = readQaReleaseApproval(overlay);
    return !!parsed && !!approval && qaMetadataHash(approval) === qaMetadataHash(qaReleaseApprovalOverlay(parsed, current)) &&
      parsed.qualifications.some(q => qaMetadataHash(q.tuple) === qaMetadataHash(installed) && qaMetadataHash(q.environment) === qaMetadataHash(environment));
  } catch { return false; }
}

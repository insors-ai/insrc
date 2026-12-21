/** Native installed composition. Settings/webviews never supply these ports. */
import { constants, lstatSync, realpathSync, watch } from 'node:fs';
import type { FSWatcher, Stats } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { readQaCurrentReleaseApproval } from '../../../src/shared/qa-release-approval.js';
import type { QaCurrentReleaseApproval } from '../../../src/shared/qa-release-approval.js';
import { nativeQaQueuePath, nativeQaQueueRepoKey } from './chat-queue-store.js';
import type { SessionQueueStore } from './chat-queue-store.js';
import { QA_AUTHORING_DISABLED } from './qa-authoring-readiness.js';
import type { QaAuthoringPolicy, QaInstalledTuple, QaRuntimeToken } from './qa-authoring-readiness.js';
import { qaMetadataHash } from './qa-origin-binding.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
import { QA_RELEASE_APPROVAL, QA_RELEASE_CANDIDATE, qaReleaseApproved, qaReleaseApprovalOverlay,
  readQaReleaseApproval, readQaReleaseCandidate, readQaReleaseTrial } from './qa-release-catalog.js';
import type { QaReleaseCandidate, QaReleaseEnvironment, QaReleaseTrial } from './qa-release-catalog.js';
import { qaReleaseEnvelopeBytes, qaReleaseEvidenceRoot, qaReleasePayload, verifyQaReleaseCandidate } from './qa-release-files.js';
import { createQaRuntimePreparer } from './qa-runtime-preparation.js';
import type { QaRuntimeInvocation } from './qa-runtime-preparation.js';
import { discoverQaRuntimeLayout } from './qa-runtime-layout.js';
import { openQaPublishedGeneration, readQaVerifiedGeneration } from './qa-generation-selection.js';
import type { QaVerifiedGeneration } from './qa-generation-selection.js';
import { bindQaCandidateTrial, readQaCandidateDomain, readQaCandidateGeneration } from './qa-candidate-domain.js';
import type { QaCandidateDomain } from './qa-candidate-domain.js';
import type { QaCreatedGeneration } from './qa-generation-ownership.js';

export interface QaReleasePolicyController {
  readonly policy: QaAuthoringPolicy;
  readonly kind: 'disabled' | 'installed' | 'candidate';
  refresh(): Promise<boolean>;
  dispose(): void;
  settled(): Promise<void>;
}
export interface QaInstalledPolicyContext {
  readonly extensionRoot: string;
  readonly extensionMode: number;
  readonly vscodeVersion: string;
  readonly generation: QaVerifiedGeneration | undefined;
  /** Native daemon IPC read with a bounded deadline; never a model callback. */
  readApproval(request: { repo: string; candidateHash: string }): Promise<unknown>;
}
const disabled = (): QaReleasePolicyController => Object.freeze({ policy: QA_AUTHORING_DISABLED, kind: 'disabled' as const, async refresh() { return false; }, dispose() {}, async settled() {} });
const stamp = (s: Stats) => [s.dev, s.ino, s.uid, s.mode, s.size, s.mtimeMs, s.ctimeMs, s.nlink].join(':');
async function envelope(root: string, name: string) {
  const path = join(root, name), before = await lstat(path), fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    if (!before.isFile() || before.nlink !== 1 || before.uid !== process.getuid?.() || before.size > 4 * 1024 * 1024 || stamp(before) !== stamp(await fd.stat())) throw Error('Release envelope unavailable');
    const bytes = await fd.readFile('utf8');
    if (stamp(before) !== stamp(await fd.stat()) || stamp(before) !== stamp(await lstat(path))) throw Error('Release envelope changed');
    return { path, bytes, stamp: stamp(before) };
  } finally { await fd.close(); }
}
const environment = (vscode: string): QaReleaseEnvironment => ({ platform: process.platform, arch: process.arch, node: process.versions.node, vscode });
const matches = (tuple: QaInstalledTuple, intent: QaProducerIntent) => tuple.provider === intent.provider && tuple.permissionMode === intent.permissionMode &&
  qaMetadataHash(tuple.runConfig) === qaMetadataHash(intent.runConfig);

interface Source {
  kind: 'installed' | 'candidate'; payload: string; generation: QaVerifiedGeneration; environment: QaReleaseEnvironment;
  sourceHash: string; runtimes: readonly QaInstalledTuple[];
  check(): Promise<boolean>; guard(): boolean; qualification(tuple: QaInstalledTuple): { qualificationHash: string; humanBuildApproval: string } | undefined;
  initial: boolean; extraWatches: readonly string[];
}
function controller(source: Source): QaReleasePolicyController {
  const preparer = createQaRuntimePreparer(), watchers: FSWatcher[] = [], grants = new Map<string, { value: QaRuntimeInvocation; at: number }>();
  let disposed = false, dirty = false, approved = source.initial, approvalAt = source.initial ? performance.now() : 0;
  let checkFlight: Promise<boolean> | undefined;
  const native = readQaVerifiedGeneration(source.generation), root = lstatSync(source.payload), rootIdentity = [root.dev, root.ino, root.uid].join(':');
  const guard = () => {
    try {
      const current = lstatSync(source.payload);
      return !disposed && !dirty && realpathSync(source.payload) === source.payload && current.isDirectory() &&
        [current.dev, current.ino, current.uid].join(':') === rootIdentity &&
        readQaVerifiedGeneration(source.generation).paths.queuePath === native.paths.queuePath && source.guard();
    } catch { return false; }
  };
  const fresh = () => guard() && approved && performance.now() - approvalAt <= 5000;
  const check = (): Promise<boolean> => {
    if (checkFlight) return checkFlight;
    checkFlight = (async () => {
      const ok = guard() && await source.check(); approved = ok && guard(); approvalAt = approved ? performance.now() : 0; return approved;
    })().catch(() => { approved = false; approvalAt = 0; return false; }).finally(() => { checkFlight = undefined; });
    return checkFlight;
  };
  const prepare = async (scope: unknown, intent: QaProducerIntent): Promise<boolean> => {
    const candidates = source.runtimes.filter(t => matches(t, intent)); if (!candidates.length) return false;
    if (!await check()) return false;
    try {
      const layout = await discoverQaRuntimeLayout(intent.provider);
      for (const tuple of candidates) {
        if (tuple.binaryPath !== layout.binaryPath) continue;
        if (await preparer.prepare(scope, intent, { ...layout, tuple })) {
          if (await check() && guard()) return true;
          preparer.invalidate(scope, intent); return false;
        }
      }
    } catch { /* unknown layout remains unsupported */ }
    return false;
  };
  const key = (token: QaRuntimeToken, intent: QaProducerIntent, turnId: string) => qaMetadataHash({ token, intent, turnId });
  const policy: QaAuthoringPolicy = Object.freeze({
    enabled: () => guard() && approved,
    admits(store: SessionQueueStore) { return guard() && nativeQaQueuePath(store) === native.paths.queuePath && nativeQaQueueRepoKey(store) === native.identity.repoKey; },
    async select(intent: QaProducerIntent) {
      const scope = { kind: 'native-selection', nonce: randomUUID() };
      try { return await prepare(scope, intent); } finally { preparer.invalidate(scope, intent); }
    },
    sourceHash: () => guard() ? source.sourceHash : '',
    qualifications: () => fresh() ? source.runtimes.flatMap(tuple => {
      const q = source.qualification(tuple); return q ? [{ tuple, sourceHash: source.sourceHash, ...q }] : [];
    }) : [],
    installed: (intent: QaProducerIntent, token?: QaRuntimeToken) => token && fresh() ? preparer.installed(token, intent) : undefined,
    prepare,
    claimLaunch(token: QaRuntimeToken, intent: QaProducerIntent, turnId: string) {
      if (!fresh()) return false;
      for (const [id, g] of grants) if (performance.now() - g.at > 5000) grants.delete(id);
      if (grants.size >= 128) return false;
      const value = preparer.claimLaunch(token, intent, turnId); if (!value) return false;
      grants.set(key(token, intent, turnId), { value, at: performance.now() }); return true;
    },
    invocation(token: QaRuntimeToken, intent: QaProducerIntent, turnId: string) {
      const id = key(token, intent, turnId), grant = grants.get(id); grants.delete(id);
      return fresh() && grant && performance.now() - grant.at <= 5000 ? grant.value : undefined;
    },
  });
  try {
    for (const path of [source.payload, ...source.extraWatches]) {
      const w = watch(path, { recursive: true, persistent: false }, () => { dirty = true; }); w.on('error', () => { dirty = true; }); watchers.push(w);
    }
  } catch { dirty = true; }
  const poll = source.kind === 'installed' ? setInterval(() => { void check(); }, 30000) : undefined; poll?.unref();
  return Object.freeze({ policy, kind: source.kind, refresh: check,
    dispose() { disposed = true; if (poll) clearInterval(poll); for (const w of watchers) w.close(); preparer.dispose(); grants.clear(); },
    async settled() { await preparer.settled(); await checkFlight; },
  });
}

/** Must receive the real activation context and already verified generation.
 * Unqualified development installations continue ordinary chat by default. */
export async function openQaInstalledPolicy(ctx: QaInstalledPolicyContext): Promise<QaReleasePolicyController> {
  if (ctx.extensionMode !== 1 || !ctx.generation) return disabled();
  try {
    readQaVerifiedGeneration(ctx.generation);
    const root = await realpath(ctx.extensionRoot), candidateFile = await envelope(root, QA_RELEASE_CANDIDATE), approvalFile = await envelope(root, QA_RELEASE_APPROVAL);
    const candidate = readQaReleaseCandidate(JSON.parse(candidateFile.bytes)), overlay = readQaReleaseApproval(JSON.parse(approvalFile.bytes));
    if (!candidate || !overlay || qaReleaseEnvelopeBytes(candidate) !== candidateFile.bytes || qaReleaseEnvelopeBytes(overlay) !== approvalFile.bytes) return disabled();
    const proofs = qaReleaseEvidenceRoot(candidate), env = environment(ctx.vscodeVersion);
    let current: QaCurrentReleaseApproval | undefined, validated = false;
    const check = async () => {
      if (!validated) {
        validated = await verifyQaReleaseCandidate(candidate, { payload: root, evidence: proofs });
        if (!validated) return false;
      }
      const response = await ctx.readApproval({ repo: candidate.authorityRepo, candidateHash: qaMetadataHash(candidate) });
      if (!response || typeof response !== 'object' || Array.isArray(response) || Object.keys(response).sort().join(',') !== 'approval,kind' ||
          (response as { kind?: unknown }).kind !== 'current') { current = undefined; return false; }
      current = readQaCurrentReleaseApproval((response as { approval: unknown }).approval);
      try { return !!current && qaMetadataHash(qaReleaseApprovalOverlay(candidate, current)) === qaMetadataHash(overlay); } catch { current = undefined; return false; }
    };
    const runtimes = candidate.qualifications.filter(q => qaMetadataHash(q.environment) === qaMetadataHash(env)).map(q => q.tuple);
    if (!runtimes.length) return disabled();
    const result = controller({ kind: 'installed', payload: root, generation: ctx.generation, environment: env, sourceHash: qaMetadataHash(candidate.sources), runtimes,
      initial: false, check, extraWatches: [proofs], guard: () => stamp(lstatSync(candidateFile.path)) === candidateFile.stamp && stamp(lstatSync(approvalFile.path)) === approvalFile.stamp,
      qualification(tuple) {
        if (!current || !qaReleaseApproved(candidate, overlay, current, tuple, env)) return undefined;
        const q = candidate.qualifications.find(q => qaMetadataHash(q.tuple) === qaMetadataHash(tuple) && qaMetadataHash(q.environment) === qaMetadataHash(env));
        return q ? { qualificationHash: qaMetadataHash(candidate.proofs.filter(p => q.proofPaths.includes(p.path))),
          humanBuildApproval: `${current.buildId}:${current.revision}:${current.contentHash}` } : undefined;
      } });
    await result.refresh(); return result;
  } catch { return disabled(); }
}

/** Preapproval testing has its own native authority, no approval overlay and
 * no fabricated passing-proof/human-approval values. It cannot bind old stores. */
export async function openQaCandidatePolicy(domain: QaCandidateDomain, generation: QaCreatedGeneration,
  input: QaReleaseTrial, vscodeVersion: string): Promise<QaReleasePolicyController> {
  const roots = readQaCandidateDomain(domain), owned = readQaCandidateGeneration(domain, generation), trial = readQaReleaseTrial(input);
  if (!trial) throw Error('Candidate trial payload mismatch');
  const published = await openQaPublishedGeneration(owned.scope), env = environment(vscodeVersion);
  const runtimes = trial.runtimes.filter(r => qaMetadataHash(r.environment) === qaMetadataHash(env)).map(r => r.tuple);
  if (!runtimes.length) throw Error('Candidate native environment is not selected');
  let validated = false;
  const result = controller({ kind: 'candidate', payload: roots.payloadRoot, generation: published, environment: env, sourceHash: qaMetadataHash(trial.sources), runtimes,
    initial: false, extraWatches: [], check: async () => {
      if (!validated) validated = qaMetadataHash(await qaReleasePayload(roots.payloadRoot)) === qaMetadataHash(trial.payload);
      return validated;
    }, guard: () => !!readQaCandidateGeneration(domain, generation), qualification: () => undefined });
  try {
    if (!await result.refresh()) throw Error('Candidate payload changed during verification');
    bindQaCandidateTrial(result.policy, domain, generation, published, runtimes); return result;
  } catch (error) { result.dispose(); await result.settled(); throw error; }
}

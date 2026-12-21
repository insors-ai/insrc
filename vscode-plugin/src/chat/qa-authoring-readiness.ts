/** Host composition only. No settings, webview message or model output can activate this policy. */
import type { SessionQueueStore } from './chat-queue-store.js';
import type { QaProducerToken } from './qa-queue-gates.js';
import type { QaDispatchToken } from './qa-dispatch-ledger.js';
import { readQaRestartPermit } from './qa-restart-binding.js';
import type { QaRestartPermit } from './qa-restart-binding.js';
import type { QaRestartRuntimeGate } from './qa-restart-initializer.js';
import { nativeQaQueueGeneration, nativeQaQueueRepoKey } from './chat-queue-store.js';
import { qaMetadataHash } from './qa-origin-binding.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
import { inspectNativeQaCapability, nativeQaWritable } from './qa-session-routing.js';
import type { QaSessionCapability } from './qa-session-routing.js';
import type { QaRuntimeInvocation } from './qa-runtime-preparation.js';
import { qaCandidateTrialAllows } from './qa-candidate-domain.js';

export interface QaInstalledTuple {
  readonly provider: QaProducerIntent['provider'];
  readonly binaryPath: string;
  readonly version: string;
  /** Launcher, executable and any interpreted runtime package must all be bound. */
  readonly artifactHashes: Readonly<Record<string, string>>;
  readonly runConfig: QaProducerIntent['runConfig'];
  readonly permissionMode: QaProducerIntent['permissionMode'];
}
export interface QaAuthoringQualification {
  readonly tuple: QaInstalledTuple;
  readonly sourceHash: string;
  readonly qualificationHash: string;
  readonly humanBuildApproval: string;
}
export interface QaRestartLaunchToken { readonly kind: 'qa-restart'; readonly sessionId: string; readonly turnId: string; readonly epoch: string }
export type QaRuntimeToken = QaProducerToken | QaDispatchToken | QaRestartLaunchToken;
export interface QaAuthoringPolicy {
  enabled(): boolean;
  /** Pre-reservation support check; false continues ordinary chat. */
  select?(intent: QaProducerIntent): Promise<boolean>;
  admits?(store: SessionQueueStore): boolean;
  sourceHash(): string;
  qualifications(): readonly QaAuthoringQualification[];
  /** Fresh installed runtime inspection, not a cached --version string. */
  installed(intent: QaProducerIntent, token?: QaRuntimeToken): QaInstalledTuple | undefined;
  /** Optional only for existing fixture/disabled policies. The trusted native
   * production policy supplies both preparation and single-launch consumption. */
  prepare?(token: QaRuntimeToken, intent: QaProducerIntent): Promise<boolean>;
  claimLaunch?(token: QaRuntimeToken, intent: QaProducerIntent, turnId: string): boolean;
  invocation?(token: QaRuntimeToken, intent: QaProducerIntent, turnId: string): QaRuntimeInvocation | undefined;
}
/** Deliberately no active qualification catalog before final S004 approval. */
export const QA_AUTHORING_DISABLED: QaAuthoringPolicy = Object.freeze({
  enabled: () => false, sourceHash: () => '', qualifications: () => [], installed: () => undefined,
});
const hash = (s: string): boolean => /^[a-f0-9]{64}$/.test(s);
function admits(policy: QaAuthoringPolicy, store?: SessionQueueStore): boolean {
  try { return !policy.admits || !!store && policy.admits(store); } catch { return false; }
}
/** Shared exact runtime/release comparison. Outcome delivery is independent of
 * the new-authoring enabled flag, but never independent of runtime qualification. */
function qualified(policy: QaAuthoringPolicy, token: QaRuntimeToken, intent: QaProducerIntent, store?: SessionQueueStore): boolean {
  const tuple = policy.installed(intent, token), source = policy.sourceHash();
  if (!tuple || !hash(source) || tuple.provider !== intent.provider || tuple.permissionMode !== intent.permissionMode ||
      qaMetadataHash(tuple.runConfig) !== qaMetadataHash(intent.runConfig) || !tuple.binaryPath.startsWith('/') || !tuple.version ||
      Object.keys(tuple.artifactHashes).length === 0 || !Object.values(tuple.artifactHashes).every(hash)) return false;
  if (store && qaCandidateTrialAllows(policy, store, tuple)) return true;
  return policy.qualifications().some(q => q.sourceHash === source && hash(q.qualificationHash) &&
    q.humanBuildApproval.trim().length > 0 && qaMetadataHash(q.tuple) === qaMetadataHash(tuple));
}
/** Restart uses its own real broker permit and epoch; a structural browser
 * object cannot start preparation, consume a launch or acquire an old handle. */
export function createQaRestartReadiness(policy: QaAuthoringPolicy, store?: SessionQueueStore): QaRestartRuntimeGate {
  const scope = (permit: Parameters<QaRestartRuntimeGate['ready']>[0]) => {
    const grant = readQaRestartPermit(permit);
    if (!grant || !grant.epoch || !grant.current() || !admits(policy, store)) return undefined;
    return { grant, token: { kind: 'qa-restart' as const, sessionId: grant.sessionId, turnId: grant.turnId, epoch: grant.epoch } };
  };
  const current = (permit: QaRestartPermit): boolean => {
    try { const s = scope(permit); return !!s && qualified(policy, s.token, s.grant.intent, store); } catch { return false; }
  };
  const ready = async (permit: QaRestartPermit): Promise<boolean> => {
      try {
        const s = scope(permit); if (!s || !policy.prepare || !policy.claimLaunch || !await policy.prepare(s.token, s.grant.intent)) return false;
        const actual = scope(permit);
        return !!actual && qaMetadataHash(actual.token) === qaMetadataHash(s.token) && qualified(policy, actual.token, actual.grant.intent, store);
      } catch { return false; }
  };
  return Object.freeze({ ready, ensure: async (permit: QaRestartPermit) => current(permit) || await ready(permit),
    ...(policy.invocation ? { invocation(permit: QaRestartPermit, turnId: string) {
      const s = scope(permit); return s && s.grant.turnId === turnId ? policy.invocation!(s.token, s.grant.intent, turnId) : undefined;
    } } : {}),
    beforeSpawn(permit: QaRestartPermit, turnId: string) {
      try {
        const s = scope(permit);
        return !!s && turnId === s.grant.turnId && !!policy.prepare && !!policy.claimLaunch && qualified(policy, s.token, s.grant.intent, store) &&
          policy.claimLaunch(s.token, s.grant.intent, turnId);
      } catch { return false; }
    },
  });
}
/** Native dispatch ledger guards the original attempt; no ordinary row or
 * fabricated producer token is used to prepare an outcome launch. */
export function createQaOutcomeReadiness(store: SessionQueueStore, policy: QaAuthoringPolicy) {
  const current = (token: QaDispatchToken, intent: QaProducerIntent): boolean => {
    try { return admits(policy, store) && !!policy.prepare && !!policy.claimLaunch && store.qaDispatch?.canSpawn(token) === true && qualified(policy, token, intent, store); }
    catch { return false; }
  };
  const ready = async (token: QaDispatchToken, intent: QaProducerIntent): Promise<boolean> => {
      try { return admits(policy, store) && store.qaDispatch?.canSpawn(token) === true && !!policy.prepare && !!policy.claimLaunch && await policy.prepare(token, intent) && current(token, intent); }
      catch { return false; }
  };
  return Object.freeze({ ready, ensure: async (token: QaDispatchToken, intent: QaProducerIntent) => current(token, intent) || await ready(token, intent),
    ...(policy.invocation ? { invocation: (token: QaDispatchToken, intent: QaProducerIntent, turnId: string) =>
      admits(policy, store) && store.qaDispatch?.canSpawn(token) === true ? policy.invocation!(token, intent, turnId) : undefined } : {}),
    beforeSpawn(token: QaDispatchToken, intent: QaProducerIntent, turnId?: string): boolean {
      try { return current(token, intent) && (turnId === undefined || policy.claimLaunch!(token, intent, turnId)); }
      catch { return false; }
    },
  });
}
export function createQaAuthoringReadiness(store: SessionQueueStore, capability: QaSessionCapability,
  policy: QaAuthoringPolicy = QA_AUTHORING_DISABLED) {
  const generation = nativeQaQueueGeneration(store);
  const enabled = (): boolean => { try { return admits(policy, store) && policy.enabled() === true; } catch { return false; } };
  const current = (token: QaProducerToken, intent: QaProducerIntent): boolean => {
    try {
      if (!enabled() || !generation || nativeQaQueueGeneration(store) !== generation || !store.qaProducer?.current(token)) return false;
      const repoKey = nativeQaQueueRepoKey(store);
      if (!repoKey || !nativeQaWritable(capability, { repoKey, sessionId: token.sessionId })) return false;
      return qualified(policy, token, intent, store);
    } catch { return false; }
  };
  const ready = async (token: QaProducerToken, intent: QaProducerIntent): Promise<boolean> => {
    try {
      if (!enabled() || !generation || nativeQaQueueGeneration(store) !== generation || !store.qaProducer?.current(token)) return false;
      const key = nativeQaQueueRepoKey(store);
      if (!key || !nativeQaWritable(capability, { repoKey: key, sessionId: token.sessionId })) return false;
      if (policy.prepare && !await policy.prepare(token, intent)) return false;
      if (!current(token, intent)) return false;
      const repoKey = nativeQaQueueRepoKey(store); if (!repoKey) return false;
      const head = await inspectNativeQaCapability(capability, { repoKey, sessionId: token.sessionId });
      return !!head && head.kind !== 'unsupported' && head.capability.supportedVersion === 2 && head.capability.safeToMutate && current(token, intent);
    } catch { return false; }
  };
  return Object.freeze({ enabled, current, ready, ensure: async (token: QaProducerToken, intent: QaProducerIntent) => current(token, intent) || await ready(token, intent),
    ...(policy.invocation ? { invocation: (token: QaProducerToken, intent: QaProducerIntent, turnId: string) =>
      admits(policy, store) && store.qaProducer?.current(token) ? policy.invocation!(token, intent, turnId) : undefined } : {}),
    async select(sessionId: string, intent: QaProducerIntent): Promise<boolean> {
      try {
        const repoKey = nativeQaQueueRepoKey(store);
        return enabled() && !!repoKey && nativeQaQueueGeneration(store) === generation &&
          nativeQaWritable(capability, { repoKey, sessionId }) && (await policy.select?.(intent) ?? true);
      } catch { return false; }
    },
    beforeSpawn(token: QaProducerToken, intent: QaProducerIntent, turnId?: string): boolean {
      if (!current(token, intent)) return false;
      try { return turnId === undefined || (policy.claimLaunch?.(token, intent, turnId) ?? true); } catch { return false; }
    },
  });
}

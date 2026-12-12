/** Host composition only. No settings, webview message or model output can activate this policy. */
import type { SessionQueueStore } from './chat-queue-store.js';
import type { QaProducerToken } from './qa-queue-gates.js';
import { nativeQaQueueGeneration, nativeQaQueueRepoKey } from './chat-queue-store.js';
import { qaMetadataHash } from './qa-origin-binding.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
import { inspectNativeQaCapability, nativeQaWritable } from './qa-session-routing.js';
import type { QaSessionCapability } from './qa-session-routing.js';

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
export interface QaAuthoringPolicy {
  enabled(): boolean;
  sourceHash(): string;
  qualifications(): readonly QaAuthoringQualification[];
  /** Fresh installed runtime inspection, not a cached --version string. */
  installed(intent: QaProducerIntent): QaInstalledTuple | undefined;
}
/** Deliberately no active qualification catalog before final S004 approval. */
export const QA_AUTHORING_DISABLED: QaAuthoringPolicy = Object.freeze({
  enabled: () => false, sourceHash: () => '', qualifications: () => [], installed: () => undefined,
});
const hash = (s: string): boolean => /^[a-f0-9]{64}$/.test(s);
export function createQaAuthoringReadiness(store: SessionQueueStore, capability: QaSessionCapability,
  policy: QaAuthoringPolicy = QA_AUTHORING_DISABLED) {
  const generation = nativeQaQueueGeneration(store);
  const enabled = (): boolean => { try { return policy.enabled() === true; } catch { return false; } };
  const current = (token: QaProducerToken, intent: QaProducerIntent): boolean => {
    try {
      if (!enabled() || !generation || nativeQaQueueGeneration(store) !== generation || !store.qaProducer?.current(token)) return false;
      const repoKey = nativeQaQueueRepoKey(store);
      if (!repoKey || !nativeQaWritable(capability, { repoKey, sessionId: token.sessionId })) return false;
      const tuple = policy.installed(intent), source = policy.sourceHash();
      if (!tuple || !hash(source) || tuple.provider !== intent.provider || tuple.permissionMode !== intent.permissionMode ||
          qaMetadataHash(tuple.runConfig) !== qaMetadataHash(intent.runConfig) || !tuple.binaryPath.startsWith('/') || !tuple.version ||
          Object.keys(tuple.artifactHashes).length === 0 || !Object.values(tuple.artifactHashes).every(hash)) return false;
      return policy.qualifications().some(q => q.sourceHash === source && hash(q.qualificationHash) &&
        q.humanBuildApproval.trim().length > 0 && qaMetadataHash(q.tuple) === qaMetadataHash(tuple));
    } catch { return false; }
  };
  return Object.freeze({ enabled, current,
    async ready(token: QaProducerToken, intent: QaProducerIntent): Promise<boolean> {
      if (!current(token, intent)) return false;
      try {
        const repoKey = nativeQaQueueRepoKey(store); if (!repoKey) return false;
        const head = await inspectNativeQaCapability(capability, { repoKey, sessionId: token.sessionId });
        return !!head && head.kind !== 'unsupported' && head.capability.supportedVersion === 2 && head.capability.safeToMutate && current(token, intent);
      } catch { return false; }
    },
  });
}

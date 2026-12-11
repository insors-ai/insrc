/** Required ports, implemented by their owning stories. No app/runtime imports. */
import type { DependencyDecision, DependencyReport, Delivery, InstallationLocation, LocalEndpoint, MigrationContext, ReleaseManifest } from './contracts.js';
import type { PreparedCandidate, PreparationLease } from './bundle.js';
import type { DevSourceOffer, PreparationContext } from './dev.js';
import type { IntegrityOperation } from './operation-integrity.js';
import type { BundleDescriptor } from './release-descriptor.js';
export interface DaemonIdentity { instanceId: string; installationId: string; releaseId: string; protocolVersion: 1; state: 'ready' | 'draining' | 'migration-blocked' }
export interface ImmediateStopStatus { operationId: string; identity: DaemonIdentity; eligible: boolean }
export interface ShutdownRequest { operationId: string; expectedInstanceId: string; mode: 'graceful' | 'immediate'; completionEndpoint: string; completionNonce: string }
export interface ShutdownAccepted { operationId: string; instanceId: string; accepted: true; mode: 'graceful' | 'immediate' }
export interface ShutdownCompletion { operationId: string; instanceId: string; completionNonce: string; resourceOwnershipReleased: true }
export interface MigrationExitReceiptIdentity { installationId: string; operationId: string; candidateReleaseId: string; candidateInventorySha256: string; sessionId: string; childInstanceId: string; completionNonce: string }
export interface MigrationExitReceipt extends MigrationExitReceiptIdentity { schemaVersion: 1; purpose: 'migration'; exitCode: number | null; signal: string | null }
/** Internal manager admission, not a change to OperationRecord's wire contract. */
export interface LaunchAdmission extends MigrationExitReceiptIdentity {
  schemaVersion: 1; purpose: 'migration' | 'activation'; ownerNonce: string; controllerRevision: number; receiptPath: string;
}
export interface ReadyEvidence { identity: DaemonIdentity; endpoint: LocalEndpoint; sessionId: string; completionNonce: string; candidateInventorySha256: string }
export type DaemonObservation = { state: 'present'; identity: DaemonIdentity; endpoint: LocalEndpoint }
  | { state: 'absent'; resourceOwnershipReleased: true; evidence: { kind: 'never-started' } | { kind: 'observed-exit'; identity: DaemonIdentity } } | { state: 'uncertain' };
export interface DeliveryPort {
  resolve(delivery: Delivery, signal?: AbortSignal): Promise<PreparedReleaseOffer>;
  prepare(store: PreparationLease, offer: PreparedReleaseOffer, context: PreparationContext): Promise<PreparedCandidate>;
  resumePreparation?(store: PreparationLease, context: PreparationContext): Promise<PreparedCandidate>;
  open(location: InstallationLocation, releaseId: string, integrity?: import('./candidate-integrity.js').CandidateIntegrityOperation): Promise<PreparedCandidate>;
  verify(candidate: PreparedCandidate, location: InstallationLocation, integrity?: import('./candidate-integrity.js').CandidateIntegrityOperation): Promise<void>;
  verifyRetirement?(candidate: PreparedCandidate, location: InstallationLocation, signal: AbortSignal): Promise<void>;
}
export interface BundleReleaseOffer { kind: 'bundle'; manifest: ReleaseManifest; descriptorSha256: string; descriptor?: BundleDescriptor | undefined }
export type PreparedReleaseOffer = BundleReleaseOffer | DevSourceOffer;
/** Private TypeScript capabilities only; these are never accepted on the wire. */
export interface DependencyProbeContext { signal?: AbortSignal | undefined }
export interface DependencyOperationContext extends DependencyProbeContext {
  operationId: string; attemptNonce: string;
  assertCurrent(): void;
  progress(stage: string, detail: string): void;
}
export interface DependencyPort {
  inspect(location: InstallationLocation, context?: DependencyProbeContext): Promise<DependencyReport>;
  decide(location: InstallationLocation, decision: DependencyDecision, context?: DependencyOperationContext): Promise<DependencyReport>;
  /** Internal, explicit install-retry capability; never a wire decision. */
  cleanupInstall?(location: InstallationLocation, context: DependencyOperationContext): Promise<void>;
}
export interface LifecyclePort {
  observe(location: InstallationLocation): Promise<DaemonObservation>;
  inspectImmediate?(location: InstallationLocation, releaseId: string, request: ShutdownRequest, signal: AbortSignal): Promise<boolean>;
  shutdown(location: InstallationLocation, request: ShutdownRequest): Promise<ShutdownAccepted>;
  waitShutdownCompletion(location: InstallationLocation, request: ShutdownRequest): Promise<ShutdownCompletion>;
  reconcileShutdown(location: InstallationLocation, request: ShutdownRequest): Promise<ShutdownCompletion | undefined>;
  launchMigration(candidate: PreparedCandidate, admission: LaunchAdmission, assertLiveOwner: () => void, integrity?: IntegrityOperation): Promise<void>;
  readMigrationExitReceipt(expected: MigrationExitReceiptIdentity): Promise<MigrationExitReceipt>;
  migrationOwnership(expected: MigrationExitReceiptIdentity): Promise<'released' | 'held' | 'unknown'>;
  activate(candidate: PreparedCandidate, admission: LaunchAdmission, assertLiveOwner: () => void, integrity?: IntegrityOperation): Promise<ReadyEvidence>;
  reconcileActivation(candidate: PreparedCandidate, admission: LaunchAdmission, integrity?: IntegrityOperation): Promise<ReadyEvidence | undefined>;
}
export interface MigrationEvidence {
  installationId: string;
  operationId: string;
  candidateReleaseId: string;
  candidateInventorySha256: string;
  sessionId: string;
  validated: boolean;
  journalSha256?: string | undefined;
  performedWork?: boolean | undefined;
  hooks: Array<{ id: string; version: string; passed: boolean }>;
}
export interface MigrationPort {
  waitForJournal(candidate: PreparedCandidate, admission: LaunchAdmission): Promise<MigrationEvidence>;
  reconcileJournal(candidate: PreparedCandidate, admission: LaunchAdmission): Promise<MigrationEvidence>;
  allowRetry(candidate: PreparedCandidate, admission: LaunchAdmission): Promise<boolean>;
  verifyInstalled(candidate: PreparedCandidate, context: MigrationContext): Promise<boolean>;
}
export interface ManagerPeers {
  /** Private composition flag while dev cutover recovery and retirement are gated. */
  devCutover?: true;
  preflightUpgrade?(candidate: PreparedCandidate, predecessorId: string, delivery: Delivery, integrity?: IntegrityOperation): Promise<void>;
  bundle?: DeliveryPort | undefined; dev?: DeliveryPort | undefined; dependencies?: DependencyPort | undefined; lifecycle?: LifecyclePort | undefined; migrations?: MigrationPort | undefined }

import { join } from 'node:path';
import type { ControllerSnapshot, ImmediateStopEligibility, InstallationLocation, LocalEndpoint, OperationRecord, Target } from './contracts.js';
import { inspectController } from './controller-store.js';
import { parseDevDelivery } from './dev.js';
import { readDevCutover } from './dev-cutover.js';
import { resolveInstalledControl } from './installed-receipt.js';
import { parseLaunchAdmission } from './lifecycle-evidence.js';
import { observeInstalledDaemon } from './lifecycle-peer.js';
import type { InstallerManager } from './manager.js';
import { migrationJournalScope, privateRecord, readMigrationJournal, readMigrationOperationData } from './migration-journal.js';
import { BUNDLE_LIMITS, canonicalJson } from './release-descriptor.js';
import { readBoundedFile } from './safe-zip.js';
import { assertRuntimeBinding } from './runtime-binding.js';
import { observeOperationOwner } from './operation-control.js';

export const managerInspectionFlag = '--inspect-v1';

interface ObservedOperation {
  operationId: string;
  phase: OperationRecord['phase'];
  errorCode?: string;
  hook?: { id: string; version: string; stage: NonNullable<OperationRecord['hookStage']> };
}

export interface InstallationInspection {
  schemaVersion: 1;
  installationId: string;
  target: Target;
  status: 'missing' | 'unmanaged' | 'unsupported' | 'uncertain' | 'ready' | 'stopped' | 'busy' | 'blocked';
  code?: 'inspection-unsupported' | 'inspection-uncertain' | 'controller-corrupt' | 'candidate-conflict';
  revision?: number;
  selected?: { mode: 'bundle' | 'dev'; releaseId: string; node: string; managerEntry: string; endpoint: LocalEndpoint;
    /** Canonical discovery supplies this after checking the selected release inventory and bytes. */
    mcpEntry?: string };
  daemon?: { releaseId: string; instanceId: string; endpoint: LocalEndpoint };
  active?: ObservedOperation;
  last?: ObservedOperation;
  /** Canonical discovery projection from the live operation owner. */
  immediateStop?: ImmediateStopEligibility;
  launch?: { operationId: string; match: 'active' | 'last' | 'uncorrelated' };
  retry?: { kind: 'install-cleanup' | 'upgrade'; operationId: string };
}

async function observeHook(manager: InstallerManager, operation: OperationRecord, revision: number, signal?: AbortSignal):
  Promise<ObservedOperation['hook']> {
  const { location, target } = manager;
  const { operationId, candidateId, predecessorId } = operation;
  if (!candidateId || !predecessorId || (operation.phase !== 'migrating' && operation.phase !== 'blocked')) return undefined;
  try {
    const raw = readMigrationOperationData(location, operationId, 'admission');
    const admission = parseLaunchAdmission(raw, location, raw as Parameters<typeof parseLaunchAdmission>[2]);
    if (admission.operationId !== operationId || admission.candidateReleaseId !== candidateId ||
      admission.controllerRevision > revision || admission.purpose !== 'migration') return undefined;
    const { candidate } = await resolveInstalledControl(location, candidateId, target, { signal });
    const { releaseId, descriptorSha256, payloadSha256, inventorySha256 } = candidate;
    const retained = readMigrationOperationData(location, operationId, 'candidate');
    if (canonicalJson(retained) !== canonicalJson({ releaseId, descriptorSha256, payloadSha256, inventorySha256 })) return undefined;
    const bytes = await readBoundedFile(join(candidate.directory, 'inventory.json'), BUNDLE_LIMITS.inventoryBytes);
    const scope = migrationJournalScope(location, candidate, bytes, admission, predecessorId);
    const hook = readMigrationJournal(scope)?.hooks.find(({ stage }) => stage === 'check' || stage === 'run' || stage === 'test');
    if (!hook || (hook.stage !== 'check' && hook.stage !== 'run' && hook.stage !== 'test')) return undefined;
    if ((operation.hookId && operation.hookId !== hook.id) || (operation.hookStage && operation.hookStage !== hook.stage)) return undefined;
    return { id: hook.id, version: hook.version, stage: hook.stage };
  } catch { return undefined; }
}

function operationView(operation: OperationRecord): ObservedOperation {
  const { operationId, phase, errorCode } = operation;
  return { operationId, phase, ...(errorCode ? { errorCode } : {}) };
}

function hasRetryPhase(manager: InstallerManager, operation: OperationRecord): boolean {
  try {
    const phase = operation.phase === 'blocked'
      ? privateRecord(readMigrationOperationData(manager.location, operation.operationId, 'interruption'), ['phase'])['phase']
      : operation.phase;
    return ['preparing', 'quiescing', 'migrating', 'activating'].some(value => phase === value);
  } catch { return false; }
}

export function uncorrelatedLaunch(operationId: string | undefined): Pick<InstallationInspection, 'launch'> {
  return operationId ? { launch: { operationId, match: 'uncorrelated' } } : {};
}

function launchMatch(location: InstallationLocation, snapshot: ControllerSnapshot, result: InstallationInspection): void {
  const launch = result.launch;
  if (!launch) return;
  const { operationId } = launch, { operation, lastResult } = snapshot;
  const active = operation?.operationId === operationId && ['busy', 'blocked'].includes(result.status);
  const last = !operation && result.status === 'ready' && lastResult?.operationId === operationId && lastResult.phase === 'ready'
    && !lastResult.errorCode && lastResult.candidateId === result.selected?.releaseId;
  if (!active && !last) return;
  try {
    const intent = readMigrationOperationData(location, operationId, 'intent');
    if (canonicalJson(intent) !== canonicalJson({ protocolVersion: 1, installationId: location.installationId, operationId, action: 'install' })) return;
    launch.match = active ? 'active' : 'last';
  } catch { /* An unavailable intent cannot correlate a launch. */ }
}

/** Advisory projection. Only installed manager entry callers supply the running entry for executable binding. */
export async function observeInstallation(manager: InstallerManager, options: { entry?: string; signal?: AbortSignal; operationId?: string | undefined } = {}):
  Promise<InstallationInspection> {
  const { location, target } = manager;
  const base = { schemaVersion: 1 as const, installationId: location.installationId, target };
  const uncertain = { ...base, ...uncorrelatedLaunch(options.operationId), status: 'uncertain', code: 'inspection-uncertain' } as const;
  if (target.os === 'win32') return { ...base, ...uncorrelatedLaunch(options.operationId), status: 'unsupported', code: 'inspection-unsupported' };
  const initial = manager.inspect();
  if (initial.kind === 'corrupt') return { ...uncertain, code: 'controller-corrupt' };
  // Only the canonical bootstrap can classify a truly fresh home.
  if (initial.kind === 'missing') return uncertain;

  const { snapshot } = initial;
  const { operation, lastResult, revision, installation } = snapshot;
  const result: InstallationInspection = { ...base, ...uncorrelatedLaunch(options.operationId), revision, status: 'uncertain', code: 'inspection-uncertain' };
  try {
    options.signal?.throwIfAborted();
    const cutover = operation && installation.delivery.mode === 'dev' ? readDevCutover(location, operation.operationId) : undefined;
    if (installation.activeReleaseId) {
      const { candidate, installed, runtime } = await resolveInstalledControl(location, installation.activeReleaseId, target, options);
      const managerEntry = join(candidate.directory, candidate.manifest.managerEntry);
      if (options.entry !== undefined) {
        if (options.entry !== managerEntry) return { ...uncertain, code: 'candidate-conflict' };
        assertRuntimeBinding(location, runtime);
      }
      if (installed.mode !== installation.delivery.mode ||
        (installed.mode === 'dev' && canonicalJson(parseDevDelivery(installation.delivery)) !== canonicalJson(installed.receipt.sourceOffer.delivery))) {
        return { ...uncertain, code: 'candidate-conflict' };
      }
      result.selected = { mode: installed.mode, releaseId: candidate.releaseId, node: runtime.node, managerEntry, endpoint: location.daemonEndpoint };
      if (!cutover) {
        const lifecycle = await observeInstalledDaemon(location, snapshot, candidate);
        if (lifecycle.state === 'conflict') return uncertain;
        if (lifecycle.state === 'present' && lifecycle.identity.state === 'ready') {
          result.status = 'ready';
          result.daemon = { releaseId: lifecycle.identity.releaseId, instanceId: lifecycle.identity.instanceId, endpoint: lifecycle.endpoint };
        } else if (lifecycle.state === 'absent') {
          result.status = 'stopped';
        }
      }
    } else if (options.entry !== undefined) {
      return { ...uncertain, code: 'candidate-conflict' };
    }

    if (operation) {
      const retry = initial.upgradeRetryOperationId !== undefined && hasRetryPhase(manager, operation)
        ? { kind: 'upgrade' as const, operationId: initial.upgradeRetryOperationId }
        : initial.installRetryOperationId !== undefined
          ? { kind: 'install-cleanup' as const, operationId: initial.installRetryOperationId } : undefined;
      const owner = await observeOperationOwner(location, operation.operationId);
      const blocked = owner !== 'present' && (operation.phase === 'blocked' || owner === 'unreachable');
      result.status = blocked ? 'blocked' : 'busy';
      // Older operations lack the full-lifetime owner endpoint. Preserve busy
      // while exposing the exact retry for explicit re-admission by the manager.
      if (retry && owner !== 'present') result.retry = retry;
      result.active = operationView(operation);
      const hook = operation.predecessorId === installation.activeReleaseId
        ? await observeHook(manager, operation, revision, options.signal) : undefined;
      if (hook) result.active.hook = hook;
    } else if (initial.installRetryOperationId !== undefined && !initial.snapshot.installation.activeReleaseId) {
      result.status = 'blocked';
      result.retry = { kind: 'install-cleanup', operationId: initial.installRetryOperationId };
    }
    if (lastResult) result.last = operationView(lastResult);
    if (result.status !== 'uncertain') delete result.code;
    launchMatch(location, snapshot, result);
    options.signal?.throwIfAborted();
    const current = inspectController(location);
    return current.kind === 'present' && canonicalJson(current.snapshot) === canonicalJson(snapshot) ? result : uncertain;
  } catch {
    if (operation && installation.delivery.mode === 'dev') {
      try {
        if (readDevCutover(location, operation.operationId)) return { ...uncertain, status: 'blocked', code: 'candidate-conflict',
          revision, active: operationView(operation), ...(lastResult ? { last: operationView(lastResult) } : {}) };
      } catch { /* Unreadable journal remains uncertain. */ }
    }
    return uncertain;
  }
}

/** Release-built POSIX stdin entry for canonical read-only installation discovery. */
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { INSTALLED_MCP_ENTRY, InstallerError, MAX_CONTROL_BYTES } from './contracts.js';
import type { ControllerSnapshot, InstallationLocation, OperationRecord, Target } from './contracts.js';
import { inspectController } from './controller-store.js';
import { parseDevDelivery } from './dev.js';
import { resolveInstalledControl } from './installed-receipt.js';
import { readDevCutover } from './dev-cutover.js';
import { assertToken, resolveInstallationLocation } from './location.js';
import { InstallerManager } from './manager.js';
import { managerInspectionFlag, observeInstallation, uncorrelatedLaunch } from './manager-observation.js';
import type { InstallationInspection } from './manager-observation.js';
import { observeImmediateStop } from './operation-control.js';
import { operationTimeBudgets } from './operation-time-budgets.mjs';
import { canonicalJson, digest } from './release-descriptor.js';
import { assertRuntimeBinding, resolveControlRuntime } from './runtime-binding.js';
import { privateRuntimeIdentity } from './runtime-policy.js';
import { readBoundedFile } from './safe-zip.js';
import { parseInstaller } from './schemas.js';
import { bundleDelivery } from './bundle-delivery.js';
import { devDelivery } from './dev-delivery.js';
import { qualificationDeliveryFor, qualificationDeliveryHint } from './qualification-delivery.js';

declare const __INSRC_INSTALLER_TARGET__: unknown;
type Selected = NonNullable<InstallationInspection['selected']>;
type ObservedOperation = NonNullable<InstallationInspection['active']>;

const invalid = () => new InstallerError('inspection-uncertain', 'Inspection could not bind the selected installation');

async function inspectManager(location: InstallationLocation, selected: Selected, operationId: string, signal: AbortSignal) {
  const args = [selected.managerEntry, managerInspectionFlag, '--home', location.home, '--installation-id', location.installationId];
  if (operationId) args.push('--operation-id', operationId);
  signal.throwIfAborted();
  const bytes = await new Promise<Buffer>((resolve, reject) => {
    // This read-only manager has no process children. Keep it in the script's
    // group so terminating an owned inspection also terminates the manager.
    const child = spawn(selected.node, args, { env: { [qualificationDeliveryHint]: process.env[qualificationDeliveryHint] },
      stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    let size = 0, invalidOutput = false;
    const cancel = () => { child.kill('SIGKILL'); };
    const rejectOutput = () => { invalidOutput = true; cancel(); };
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
    child.stdout.on('data', (chunk: Buffer) => {
      if (invalidOutput) return;
      size += chunk.length;
      if (size > MAX_CONTROL_BYTES) rejectOutput();
      else chunks.push(chunk);
    });
    child.stderr.on('data', rejectOutput);
    child.on('error', () => { invalidOutput = true; });
    child.once('close', code => {
      signal.removeEventListener('abort', cancel);
      if (code !== 0 || invalidOutput || signal.aborted) reject(invalid());
      else resolve(Buffer.concat(chunks, size));
    });
  });
  const frame = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (!frame.endsWith('\n') || frame.indexOf('\n') !== frame.length - 1) throw invalid();
  return parseInstaller('installationInspection', JSON.parse(frame) as unknown);
}

function sameOperation(observed?: ObservedOperation, retained?: OperationRecord): boolean {
  return observed?.operationId === retained?.operationId && observed?.phase === retained?.phase && observed?.errorCode === retained?.errorCode;
}

function matchObservation(result: InstallationInspection, location: InstallationLocation, target: Target,
  snapshot: ControllerSnapshot, selected: Selected, operationId: string): void {
  if (result.immediateStop !== undefined || result.installationId !== location.installationId || canonicalJson(result.target) !== canonicalJson(target)
    || result.revision !== snapshot.revision || canonicalJson(result.selected) !== canonicalJson(selected)
    || !sameOperation(result.active, snapshot.operation) || !sameOperation(result.last, snapshot.lastResult)) throw invalid();
  if (result.launch && (result.launch.operationId !== operationId
    || (result.launch.match === 'active' && snapshot.operation?.operationId !== operationId)
    || (result.launch.match === 'last' && (snapshot.operation || result.status !== 'ready' || snapshot.lastResult?.operationId !== operationId)))) throw invalid();
  const phase = snapshot.operation?.phase;
  if (phase ? !['busy', 'blocked'].includes(result.status) : !['ready', 'stopped', 'uncertain'].includes(result.status)) throw invalid();
  if ((result.status === 'ready' && !result.daemon) || (result.status === 'stopped' && result.daemon)
    || (result.daemon && (result.daemon.releaseId !== selected.releaseId ||
      canonicalJson(result.daemon.endpoint) !== canonicalJson(selected.endpoint)))) throw invalid();
  if (result.retry && (!['busy', 'blocked'].includes(result.status) || result.retry.kind !== 'upgrade'
    || result.retry.operationId !== snapshot.operation?.operationId || snapshot.operation.predecessorId !== selected.releaseId
    || !['preparing', 'quiescing', 'migrating', 'activating', 'blocked'].includes(snapshot.operation.phase))) throw invalid();
}

async function discover(location: InstallationLocation, target: Target, operationId: string, signal: AbortSignal): Promise<InstallationInspection> {
  const base = { schemaVersion: 1 as const, installationId: location.installationId, target, ...uncorrelatedLaunch(operationId) };
  const initial = inspectController(location);
  if (initial.kind !== 'present') return { ...base, status: 'uncertain', code: initial.kind === 'corrupt' ? 'controller-corrupt' : 'inspection-uncertain' };
  const { snapshot } = initial, { activeReleaseId, delivery } = snapshot.installation;
  if (!activeReleaseId || (delivery.mode === 'dev' && snapshot.operation && readDevCutover(location, snapshot.operation.operationId))) {
    await resolveControlRuntime(location, privateRuntimeIdentity(target), { signal });
    // Pre-selection operations can provide exact first-install retry evidence.
    // There is no selected manager or ready daemon to launch in this state.
    const result = await observeInstallation(new InstallerManager(location, target, {}), { signal, operationId });
    signal.throwIfAborted();
    const current = inspectController(location);
    if (current.kind !== 'present' || canonicalJson(current.snapshot) !== canonicalJson(snapshot)) throw invalid();
    return result;
  }
  const { candidate, installed, inventory, runtime } = await resolveInstalledControl(location, activeReleaseId, target, { signal });
  assertRuntimeBinding(location, runtime);
  if (installed.mode !== delivery.mode || (installed.mode === 'dev' &&
    canonicalJson(installed.receipt.sourceOffer.delivery) !== canonicalJson(parseDevDelivery(delivery)))) throw invalid();
  const entry = candidate.manifest.managerEntry;
  const record = inventory.files.find(file => file.path === entry);
  if (!record) throw invalid();
  const selected = { mode: installed.mode, releaseId: activeReleaseId, node: runtime.node, managerEntry: join(candidate.directory, entry),
    endpoint: location.daemonEndpoint };
  const bytes = await readBoundedFile(selected.managerEntry, record.bytes);
  if (bytes.length !== record.bytes || digest(bytes) !== record.sha256) throw invalid();
  const current = inspectController(location);
  if (current.kind !== 'present' || canonicalJson(current.snapshot) !== canonicalJson(snapshot)) throw invalid();
  // A verified older manager has no typed-mode switch. Its legacy handler
  // must never receive a request as part of discovery.
  if (!bytes.includes(managerInspectionFlag)) return { ...base, status: 'unsupported', code: 'inspection-unsupported' };
  const result = await inspectManager(location, selected, operationId, signal);
  matchObservation(result, location, target, snapshot, selected, operationId);
  const operation = snapshot.operation;
  const proof = result.status === 'busy' && operation?.phase === 'quiescing'
    ? await observeImmediateStop(location, operation.operationId, signal) : undefined;
  const final = inspectController(location);
  if (final.kind !== 'present' || canonicalJson(final.snapshot) !== canonicalJson(snapshot)) throw invalid();
  // resolveInstalledControl checked this file's bytes if it was in the receipt-bound inventory.
  if (inventory.files.some(file => file.path === INSTALLED_MCP_ENTRY)) {
    result.selected = { ...selected, mcpEntry: join(candidate.directory, INSTALLED_MCP_ENTRY) };
  }
  if (proof?.releaseId === activeReleaseId && (!result.daemon || result.daemon.instanceId === proof.instanceId)) {
    result.immediateStop = proof;
  }
  return { ...uncorrelatedLaunch(operationId), ...result };
}

/** Uncached terminal control must not be fetched or published for stale offers. */
async function checkExpectedOffer(location: InstallationLocation, target: Target, expectedOfferId: string, signal: AbortSignal): Promise<void> {
  const initial = inspectController(location);
  if (initial.kind !== 'present' || initial.snapshot.operation || !initial.snapshot.installation.activeReleaseId) throw invalid();
  const { activeReleaseId, delivery } = initial.snapshot.installation;
  const { candidate, installed, runtime } = await resolveInstalledControl(location, activeReleaseId, target, { signal });
  assertRuntimeBinding(location, runtime);
  if (installed.mode !== delivery.mode ||
    (installed.mode === 'dev' && canonicalJson(installed.receipt.sourceOffer.delivery) !== canonicalJson(parseDevDelivery(delivery)))) throw invalid();
  const manager = new InstallerManager(location, target, {
    bundle: bundleDelivery(target, { qualification: qualificationDeliveryFor(location.home, target, location.installationId) }),
    dev: devDelivery(target, { workerEntrypoint: join(candidate.directory, 'bootstrap.mjs') }),
  });
  const offer = await manager.checkUpgrade(signal);
  const current = inspectController(location);
  if (offer?.offerId !== expectedOfferId || current.kind !== 'present' ||
    canonicalJson(current.snapshot) !== canonicalJson(initial.snapshot)) throw invalid();
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const [home, installationId, operationId, expectedOfferId] = args;
  if (args.length < 3 || args.length > 4 || !home || !installationId || operationId === undefined ||
    (expectedOfferId !== undefined && (operationId || !/^[a-f0-9]{64}$/.test(expectedOfferId)))) throw invalid();
  assertToken(installationId);
  if (operationId) assertToken(operationId);
  const target = parseInstaller('target', __INSRC_INSTALLER_TARGET__);
  const base = { schemaVersion: 1 as const, installationId, target, ...uncorrelatedLaunch(operationId) };
  const controller = new AbortController();
  const abort = () => controller.abort();
  const signals = ['SIGTERM', 'SIGINT', 'SIGHUP'] as const;
  for (const name of signals) process.on(name, abort);
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(operationTimeBudgets().manager.fileMs)]);
  try {
    const location = resolveInstallationLocation(installationId, { home });
    if (location.home !== home || !['darwin', 'linux'].includes(target.os) || target.os !== process.platform || target.arch !== process.arch) throw invalid();
    if (expectedOfferId !== undefined) {
      await checkExpectedOffer(location, target, expectedOfferId, signal);
      return;
    }
    const result = parseInstaller('installationInspection', await discover(location, target, operationId, signal));
    signal.throwIfAborted();
    process.stdout.write(JSON.stringify(result) + '\n');
  } catch {
    if (expectedOfferId !== undefined) {
      process.exitCode = controller.signal.aborted ? 130 : 1;
      return;
    }
    const result: InstallationInspection = { ...base, status: 'uncertain', code: 'inspection-uncertain' };
    process.stdout.write(JSON.stringify(result) + '\n');
  } finally {
    for (const name of signals) process.off(name, abort);
  }
}
await main();

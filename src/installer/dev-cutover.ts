/** Private placement transaction. Daemon ownership comes from the existing lifecycle peer. */
import { Ajv } from 'ajv';
import { lstatSync, readlinkSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import type { PreparedCandidate } from './bundle.js';
import { InstallerError } from './contracts.js';
import type { InstallationLocation, Target } from './contracts.js';
import { readPrivateOperationData, resolveInstalledReleaseDirectory } from './controller-store.js';
import type { ControllerStore } from './controller-store.js';
import { assertDevVersionName, devHashSchema, devObjectSchema, devTokenSchema, parseDevRecord, parseDevVersionBinding } from './dev.js';
import type { DevVersionBinding, DevVersionDirectory } from './dev.js';
import { resolveInstalledMetadata } from './installed-receipt.js';
import { readMigrationCompletion } from './migration-completion.js';
import { assertRelativeFile } from './location.js';
import type { DaemonObservation, LaunchAdmission, ReadyEvidence, ShutdownCompletion, ShutdownRequest } from './peer-contracts.js';
import { BUNDLE_LIMITS, canonicalJson, digest } from './release-descriptor.js';
import { readBoundedFile, verifyPayloadInventory } from './safe-zip.js';

type Identity = DevVersionDirectory['directoryIdentity'];
export type DevPlacement = { kind: 'absent' } | { kind: 'link'; identity: Identity; target: string } | { kind: 'directory'; identity: Identity };
type PriorLifecycle = { kind: 'never-started' } | { kind: 'running' | 'stopped'; releaseId: string; instanceId: string };
type Phase = 'prepared' | 'released' | 'moving-legacy' | 'legacy-retained' | 'switching-link' | 'linked' | 'ready';
export interface DevCutoverRecord {
  schemaVersion: 1;
  operationId: string;
  successor: DevVersionBinding;
  prior: DevPlacement;
  lifecycle: PriorLifecycle;
  phase: Phase;
  legacyReceiptSha256?: string;
  releaseProofSha256?: string;
  linkIdentity?: Identity;
  ready?: { sessionId: string; instanceId: string; proofSha256: string };
}

const identitySchema = devObjectSchema({ device: { type: 'string', pattern: '^(0|[1-9][0-9]{0,19})$' }, inode: { type: 'string', pattern: '^[1-9][0-9]{0,19}$' } });
const fields = {
  schemaVersion: { const: 1 }, operationId: devTokenSchema, successor: { type: 'object' },
  prior: { oneOf: [devObjectSchema({ kind: { const: 'absent' } }), devObjectSchema({ kind: { const: 'directory' }, identity: identitySchema }),
    devObjectSchema({ kind: { const: 'link' }, identity: identitySchema, target: devTokenSchema })] },
  lifecycle: { oneOf: [devObjectSchema({ kind: { const: 'never-started' } }), devObjectSchema({ kind: { enum: ['running', 'stopped'] }, releaseId: devTokenSchema, instanceId: devTokenSchema })] },
  phase: { enum: ['prepared', 'released', 'moving-legacy', 'legacy-retained', 'switching-link', 'linked', 'ready'] },
  legacyReceiptSha256: devHashSchema, releaseProofSha256: devHashSchema, linkIdentity: identitySchema,
  ready: devObjectSchema({ sessionId: devTokenSchema, instanceId: devTokenSchema, proofSha256: devHashSchema }),
};
const validator = new Ajv({ strict: true }).compile<DevCutoverRecord>(devObjectSchema(fields, ['schemaVersion', 'operationId', 'successor', 'prior', 'lifecycle', 'phase']));
const conflict = (message: string, cause?: unknown) => new InstallerError('dev-cutover-conflict', message, { cause });

export function readDevCutover(location: InstallationLocation, operationId: string): DevCutoverRecord | undefined {
  const input = readPrivateOperationData(location, operationId, 'dev-cutover');
  if (input === undefined) return undefined;
  const record = parseDevRecord(validator, input);
  const successor = parseDevVersionBinding(record.successor);
  if (record.operationId !== operationId || successor.operationId !== operationId || successor.installationId !== location.installationId
    || (record.prior.kind === 'directory') !== (record.legacyReceiptSha256 !== undefined)
    || (record.phase !== 'prepared') !== (record.releaseProofSha256 !== undefined)
    || ['switching-link', 'linked', 'ready'].includes(record.phase) !== (record.linkIdentity !== undefined)
    || (record.phase === 'ready') !== (record.ready !== undefined)
    || (record.lifecycle.kind === 'never-started' && record.prior.kind !== 'absent')) throw conflict('Dev cutover journal has a conflicting identity or phase');
  if (record.prior.kind === 'link') assertDevVersionName(record.prior.target);
  return record;
}

export function readDevPlacement(location: InstallationLocation, name = 'daemon'): DevPlacement {
  assertRelativeFile(name);
  if (name.includes('/')) throw conflict('Dev placement must name one installation entry');
  const { home } = location, path = join(home, name);
  let stat;
  try { stat = lstatSync(path, { bigint: true }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { kind: 'absent' }; throw error; }
  if (stat.uid !== BigInt(process.getuid?.() ?? -1) || stat.dev !== lstatSync(home, { bigint: true }).dev) throw conflict('Dev placement is outside the owned installation filesystem');
  const identity = { device: String(stat.dev), inode: String(stat.ino) };
  if (stat.isSymbolicLink()) return { kind: 'link', identity, target: readlinkSync(path) };
  if (stat.isDirectory() && (stat.mode & 0o022n) === 0n && realpathSync(path) === path) return { kind: 'directory', identity };
  throw conflict('Dev placement is not an owned directory or link');
}

function checkPlacement(actual: DevPlacement, expected: DevPlacement): void {
  if (canonicalJson(actual) !== canonicalJson(expected)) throw conflict('Dev daemon placement changed outside the journaled cutover');
}

function write(store: ControllerStore, record: DevCutoverRecord, phase: Phase, extra: Partial<DevCutoverRecord> = {}): DevCutoverRecord {
  const next = { ...record, ...extra, phase };
  store.writeOperationData(record.operationId, 'dev-cutover', next, phase !== 'prepared');
  return next;
}

function checkOperation(store: ControllerStore, record: DevCutoverRecord): void {
  store.assertHeld();
  const state = store.inspect();
  const previous = record.lifecycle.kind === 'never-started' ? undefined : record.lifecycle.releaseId;
  if (state.kind !== 'present' || state.snapshot.operation?.operationId !== record.operationId
    || state.snapshot.operation.candidateId !== record.successor.releaseId || state.snapshot.installation.activeReleaseId !== previous
    || state.snapshot.operation.predecessorId !== previous) throw conflict('Dev cutover no longer belongs to its original operation');
  const current = resolveInstalledReleaseDirectory(store.location, record.successor.releaseId);
  if (canonicalJson(current.binding ?? null) !== canonicalJson(record.successor)) throw conflict('Dev cutover successor binding changed');
}

async function verifyLegacyDirectory(location: InstallationLocation, releaseId: string, target: Target, signal?: AbortSignal): Promise<string> {
  const expected = await resolveInstalledMetadata(location, releaseId, target, signal);
  if (expected.installed.mode !== 'dev' || expected.installed.receipt.schemaVersion !== 2 || expected.inventory.schemaVersion !== 1) {
    throw conflict('Legacy daemon directory requires its original managed dev receipt');
  }
  const directory = join(location.home, 'daemon');
  const receipt = await readBoundedFile(join(directory, '.dev-release.json'), BUNDLE_LIMITS.descriptorBytes);
  const inventory = await readBoundedFile(join(directory, 'inventory.json'), BUNDLE_LIMITS.inventoryBytes);
  if (digest(receipt) !== expected.candidate.descriptorSha256 || digest(inventory) !== expected.candidate.inventorySha256) {
    throw conflict('Legacy daemon directory does not match the verified incumbent release');
  }
  await verifyPayloadInventory(directory, expected.inventory, { receipt: '.dev-release.json', signal });
  return digest(receipt);
}

/** Retain the prior placement while the incumbent is still addressable. */
export async function beginDevCutover(store: ControllerStore, candidate: PreparedCandidate, observed: DaemonObservation, target: Target,
  signal?: AbortSignal): Promise<DevCutoverRecord> {
  const { location } = store, { binding, directory } = resolveInstalledReleaseDirectory(location, candidate.releaseId);
  if (!binding || directory !== candidate.directory || binding.descriptorSha256 !== candidate.descriptorSha256
    || binding.inventorySha256 !== candidate.inventorySha256) throw conflict('Cannot journal an unbound dev version');
  const prior = readDevPlacement(location);
  if (readDevPlacement(location, `.daemon-swap-${binding.operationId}`).kind !== 'absent'
    || (prior.kind === 'directory' && readDevPlacement(location, `daemon-legacy-${binding.operationId}`).kind !== 'absent')) {
    throw conflict('Dev cutover staging or legacy retention path is already occupied');
  }
  let lifecycle: PriorLifecycle;
  if (observed.state === 'present' && canonicalJson(observed.endpoint) === canonicalJson(location.daemonEndpoint)
    && observed.identity.installationId === location.installationId && observed.identity.protocolVersion === 1 && observed.identity.state === 'ready') {
    lifecycle = { kind: 'running', releaseId: observed.identity.releaseId, instanceId: observed.identity.instanceId };
  } else if (observed.state === 'absent' && observed.resourceOwnershipReleased === true && observed.evidence?.kind === 'observed-exit'
    && observed.evidence.identity.installationId === location.installationId && observed.evidence.identity.protocolVersion === 1) {
    lifecycle = { kind: 'stopped', releaseId: observed.evidence.identity.releaseId, instanceId: observed.evidence.identity.instanceId };
  } else if (observed.state === 'absent' && observed.resourceOwnershipReleased === true && observed.evidence?.kind === 'never-started') {
    lifecycle = { kind: 'never-started' };
  } else throw conflict('Cannot establish ownership of the incumbent daemon');
  const record: DevCutoverRecord = { schemaVersion: 1, operationId: binding.operationId, successor: binding, prior, lifecycle, phase: 'prepared' };
  checkOperation(store, record);
  if (prior.kind !== 'absent' && lifecycle.kind === 'never-started') throw conflict('A first install cannot adopt an unverified daemon placement');
  if (prior.kind === 'link' && lifecycle.kind !== 'never-started') {
    const previous = resolveInstalledReleaseDirectory(location, lifecycle.releaseId);
    if (!previous.binding || previous.binding.versionName !== prior.target || realpathSync(join(location.home, 'daemon')) !== previous.directory) {
      throw conflict('Stable dev link does not identify the authenticated incumbent');
    }
  }
  if (prior.kind === 'directory' && lifecycle.kind !== 'never-started') {
    try { record.legacyReceiptSha256 = await verifyLegacyDirectory(location, lifecycle.releaseId, target, signal); }
    catch (cause) { throw conflict('Legacy daemon directory is edited or its original release cannot be verified', cause); }
  }
  checkOperation(store, record); checkPlacement(readDevPlacement(location), prior);
  return write(store, record, 'prepared');
}

export function retainDevCutoverRelease(store: ControllerStore, record: DevCutoverRecord,
  proof: { request: ShutdownRequest; completion: ShutdownCompletion } | DaemonObservation): DevCutoverRecord {
  checkOperation(store, record);
  if (record.phase !== 'prepared') throw conflict('The dev cutover was not awaiting its original shutdown');
  if (record.lifecycle.kind === 'running') {
    if (!('request' in proof) || proof.request.mode !== 'graceful' || proof.request.operationId !== record.operationId
      || proof.request.expectedInstanceId !== record.lifecycle.instanceId || proof.completion.instanceId !== record.lifecycle.instanceId
      || proof.completion.operationId !== record.operationId || proof.completion.completionNonce !== proof.request.completionNonce
      || proof.completion.resourceOwnershipReleased !== true) throw conflict('Dev cutover lacks complete graceful shutdown proof');
  } else if ('request' in proof || proof.state !== 'absent' || proof.resourceOwnershipReleased !== true
    || (record.lifecycle.kind === 'stopped' ? proof.evidence?.kind !== 'observed-exit'
      || proof.evidence.identity.instanceId !== record.lifecycle.instanceId || proof.evidence.identity.releaseId !== record.lifecycle.releaseId
      : proof.evidence?.kind !== 'never-started')) throw conflict('Dev cutover lacks the exact stopped incumbent proof');
  checkPlacement(readDevPlacement(store.location), record.prior);
  return write(store, record, 'released', { releaseProofSha256: digest(canonicalJson(proof)) });
}

export async function switchDevCutover(store: ControllerStore, record: DevCutoverRecord, candidate: PreparedCandidate, target: Target,
  signal?: AbortSignal): Promise<DevCutoverRecord> {
  checkOperation(store, record);
  const completion = readMigrationCompletion(store.location, candidate);
  if (record.phase !== 'released' || candidate.releaseId !== record.successor.releaseId || candidate.descriptorSha256 !== record.successor.descriptorSha256
    || completion?.operationId !== record.operationId) throw conflict('The dev link requires confirmed shutdown and completed migration checks');
  const { location } = store;
  const prior = record.prior;
  checkPlacement(readDevPlacement(location), prior);
  if (prior.kind === 'directory' && record.lifecycle.kind !== 'never-started') {
    if (await verifyLegacyDirectory(location, record.lifecycle.releaseId, target, signal) !== record.legacyReceiptSha256) {
      throw conflict('Admitted legacy daemon was edited while shutting down');
    }
    checkOperation(store, record); checkPlacement(readDevPlacement(location), prior);
    record = write(store, record, 'moving-legacy');
    store.retainLegacyDaemon(record.operationId, prior.identity);
    checkPlacement(readDevPlacement(location, `daemon-legacy-${record.operationId}`), prior);
    checkPlacement(readDevPlacement(location), { kind: 'absent' });
    record = write(store, record, 'legacy-retained');
  }
  checkOperation(store, record); signal?.throwIfAborted();
  const linkIdentity = store.stageDevDaemonAlias(record.operationId, record.successor);
  record = write(store, record, 'switching-link', { linkIdentity });
  store.replaceDevDaemonAlias(record.operationId, record.successor, linkIdentity, record.prior.kind === 'link' ? record.prior : undefined);
  checkPlacement(readDevPlacement(location), { kind: 'link', identity: linkIdentity, target: record.successor.versionName });
  return write(store, record, 'linked');
}

export function retainDevCutoverReady(store: ControllerStore, record: DevCutoverRecord, admission: LaunchAdmission, proof: ReadyEvidence): void {
  checkOperation(store, record);
  if (record.phase !== 'linked' || !record.linkIdentity || admission.operationId !== record.operationId || admission.purpose !== 'activation'
    || admission.candidateReleaseId !== record.successor.releaseId || proof.identity.instanceId !== admission.childInstanceId
    || canonicalJson(store.readOperationData(record.operationId, 'admission')) !== canonicalJson(admission)) {
    throw conflict('Dev cutover has no exact successor readiness');
  }
  checkPlacement(readDevPlacement(store.location), { kind: 'link', target: record.successor.versionName, identity: record.linkIdentity });
  write(store, record, 'ready', { ready: { sessionId: admission.sessionId, instanceId: admission.childInstanceId, proofSha256: digest(canonicalJson(proof)) } });
}

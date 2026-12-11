import { Ajv } from 'ajv';
import { lstat, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { InstallerError, MAX_CONTROL_BYTES } from './contracts.js';
import type { InstallationLocation, Target } from './contracts.js';
import { assertSelectedDevVersion, ControllerStore, resolveInstalledReleaseDirectory } from './controller-store.js';
import { readDevCutover, readDevPlacement } from './dev-cutover.js';
import type { DevCutoverRecord } from './dev-cutover.js';
import { devObjectSchema, devTokenSchema, parseDevRecord, parseDevVersionBinding } from './dev.js';
import type { DevVersionBinding } from './dev.js';
import { verifiesDevActorContract, withClosedDevVersionActors } from './dev-version-actors.js';
import { flushDirectory } from './durability.js';
import { resolveInstalledMetadata } from './installed-receipt.js';
import { operationTimeBudgets } from './operation-time-budgets.mjs';
import type { ManagerPeers } from './peer-contracts.js';
import { canonicalJson } from './release-descriptor.js';
import { readBoundedFile } from './safe-zip.js';

type Phase = 'pending' | 'moving' | 'deleting' | 'removed';
interface DevRetirement {
  schemaVersion: 1;
  operationId: string;
  predecessor: DevVersionBinding;
  successor: DevVersionBinding;
  phase: Phase;
}
const parse = new Ajv({ strict: true }).compile<DevRetirement>(devObjectSchema({ schemaVersion: { const: 1 }, operationId: devTokenSchema,
  predecessor: { type: 'object' }, successor: { type: 'object' }, phase: { enum: ['pending', 'moving', 'deleting', 'removed'] } }));
const uncertain = (detail: string) => new InstallerError('dev-retirement-uncertain', detail);

function read(store: ControllerStore, successorId: string): DevRetirement | undefined {
  const input = store.readDevRetirement(successorId);
  if (!input) return undefined;
  const record = parseDevRecord(parse, input), predecessor = parseDevVersionBinding(record.predecessor), successor = parseDevVersionBinding(record.successor);
  if (record.operationId !== successor.operationId || successor.releaseId !== successorId || predecessor.releaseId === successorId
    || predecessor.installationId !== store.location.installationId || successor.installationId !== store.location.installationId
    || predecessor.versionName === successor.versionName) throw uncertain('Retirement names a different installation or release');
  return record;
}

/** Persist intent before commit. Execution independently requires committed, authentic readiness. */
export function nominateDevRetirement(store: ControllerStore, cutover: DevCutoverRecord): void {
  if (cutover.phase !== 'ready' || cutover.lifecycle.kind === 'never-started' || cutover.prior.kind !== 'link') return;
  const { binding } = resolveInstalledReleaseDirectory(store.location, cutover.lifecycle.releaseId);
  if (!binding || binding.versionName !== cutover.prior.target) throw uncertain('Retirement predecessor differs from the prior link');
  const record: DevRetirement = { schemaVersion: 1, operationId: cutover.operationId, predecessor: binding, successor: cutover.successor, phase: 'pending' };
  const existing = read(store, record.successor.releaseId);
  if (existing) {
    if (canonicalJson({ ...existing, phase: 'pending' }) !== canonicalJson(record)) throw uncertain('A different retirement is already recorded');
  } else store.writeDevRetirement(record.successor.releaseId, record);
}

async function readBuildEvidence(record: DevRetirement, directory: string) {
  const source = join(directory, '.insrc', 'tmp', 'dev-preparation');
  const receipt = JSON.parse((await readBoundedFile(join(directory, '.dev-release.json'), MAX_CONTROL_BYTES)).toString('utf8')) as unknown;
  const result = JSON.parse((await readBoundedFile(join(source, 'result.json'), MAX_CONTROL_BYTES)).toString('utf8')) as unknown;
  const closure = JSON.parse((await readBoundedFile(join(source, 'closure.json'), MAX_CONTROL_BYTES)).toString('utf8')) as unknown;
  return { schemaVersion: 1, predecessor: record.predecessor, receipt, result, closure };
}

function preserveBuildEvidence(store: ControllerStore, record: DevRetirement, proof: Awaited<ReturnType<typeof readBuildEvidence>>): void {
  const previous = store.readOperationData(record.operationId, 'retired-dev-evidence');
  if (previous === undefined) store.writeOperationData(record.operationId, 'retired-dev-evidence', proof);
  else if (canonicalJson(previous) !== canonicalJson(proof)) throw uncertain('Retained predecessor evidence changed');
}

function withController<T>(location: InstallationLocation, run: (store: ControllerStore) => T): T {
  const store = ControllerStore.acquire(location);
  try { return run(store); } finally { store.close(); }
}

function assertRetirementSelection(store: ControllerStore, record: DevRetirement): void {
  const state = store.inspect(), successorId = record.successor.releaseId;
  if (state.kind !== 'present' || state.snapshot.operation || state.snapshot.installation.activeReleaseId !== successorId) {
    throw new InstallerError('busy', 'Dev retirement requires an idle, committed successor');
  }
  if (canonicalJson(read(store, successorId)) !== canonicalJson(record)) throw uncertain('Retirement checkpoint changed');
  const selected = resolveInstalledReleaseDirectory(store.location, successorId);
  if (canonicalJson(selected.binding) !== canonicalJson(record.successor)) throw uncertain('Committed successor binding changed');
  assertSelectedDevVersion(store.location, record.successor, selected.directory);
}

async function verifyRemovalRoot(directory: string, identity: DevVersionBinding['directoryIdentity'], signal: AbortSignal): Promise<void> {
  const root = await lstat(directory, { bigint: true });
  if (!root.isDirectory() || String(root.dev) !== identity.device || String(root.ino) !== identity.inode
    || root.uid !== BigInt(process.getuid?.() ?? -1) || (root.mode & 0o077n) !== 0n) throw uncertain('Retained predecessor directory changed');
  let count = 0;
  async function visit(path: string, depth: number): Promise<void> {
    signal.throwIfAborted();
    if (++count > 200_000 || depth > 64) throw uncertain('Retained predecessor exceeds the removal bounds');
    const stat = await lstat(path, { bigint: true });
    if (stat.uid !== root.uid || stat.dev !== root.dev || (!stat.isDirectory() && !stat.isSymbolicLink() && (!stat.isFile() || stat.nlink !== 1n))) {
      throw uncertain('Retained predecessor contains a foreign or special entry');
    }
    if (stat.isDirectory()) for (const name of await readdir(path)) await visit(join(path, name), depth + 1);
  }
  await visit(directory, 0);
}

export async function retirePreviousDevVersion(location: InstallationLocation, target: Target, peers: ManagerPeers,
  successorId: string): Promise<'none' | 'pending' | 'removed'> {
  if (target.os === 'win32' || !peers.dev?.verifyRetirement || !peers.lifecycle) return 'none';
  const verify = peers.dev.verifyRetirement, lifecycle = peers.lifecycle;
  try {
    const existing = withController(location, store => read(store, successorId));
    if (!existing || existing.phase === 'removed') return existing ? 'removed' : 'none';
    let record = existing;
    const transition = readDevCutover(location, record.operationId);
    if (transition?.phase !== 'ready' || transition.lifecycle.kind === 'never-started' || transition.lifecycle.releaseId !== record.predecessor.releaseId
      || transition.prior.kind !== 'link' || transition.prior.target !== record.predecessor.versionName
      || canonicalJson(transition.successor) !== canonicalJson(record.successor)) throw uncertain('Retirement lacks committed cutover evidence');
    const ready = async () => {
      const observed = await lifecycle.observe(location);
      return observed.state === 'present' && observed.identity.protocolVersion === 1 && observed.identity.state === 'ready'
        && observed.identity.releaseId === successorId && observed.identity.installationId === location.installationId
        && canonicalJson(observed.endpoint) === canonicalJson(location.daemonEndpoint);
    };
    if (!await ready()) return 'pending';
    const signal = AbortSignal.timeout(operationTimeBudgets().manager.fileMs);
    const previous = record.predecessor;
    const source = join(location.home, previous.versionName), leaf = `.retiring-${previous.versionName}`, quarantine = join(location.home, leaf);
    return await withClosedDevVersionActors<'pending' | 'removed'>(location, previous.releaseId, async () => {
      const save = (store: ControllerStore, phase: Phase) => {
        const next = { ...record, phase };
        store.writeDevRetirement(successorId, next, true); record = next;
      };
      withController(location, store => assertRetirementSelection(store, record));
      if (record.phase === 'pending' || (record.phase === 'moving' && readDevPlacement(location, leaf).kind === 'absent')) {
        const installed = await resolveInstalledMetadata(location, previous.releaseId, target, signal);
        if (installed.candidate.directory !== source || installed.candidate.descriptorSha256 !== previous.descriptorSha256
          || !await verifiesDevActorContract(source, installed.inventory.files)) return 'pending';
        await verify(installed.candidate, location, signal);
        await verifyRemovalRoot(source, previous.directoryIdentity, signal);
        const proof = await readBuildEvidence(record, source);
        if (!await ready()) return 'pending';
        signal.throwIfAborted();
        withController(location, store => {
          assertRetirementSelection(store, record);
          preserveBuildEvidence(store, record, proof);
          if (readDevPlacement(location, leaf).kind !== 'absent') throw uncertain('Retirement quarantine is already occupied');
          if (record.phase === 'pending') save(store, 'moving');
          store.quarantineDevVersion(previous, successorId);
        });
      }
      if (!await ready()) return 'pending';
      signal.throwIfAborted();
      if (record.phase === 'moving') {
        withController(location, store => {
          assertRetirementSelection(store, record);
          if (readDevPlacement(location, previous.versionName).kind !== 'absent') throw uncertain('Predecessor still occupies its original path');
          const retained = readDevPlacement(location, leaf);
          if (retained.kind !== 'directory' || canonicalJson(retained.identity) !== canonicalJson(previous.directoryIdentity)) throw uncertain('Quarantined predecessor identity changed');
          save(store, 'deleting');
        });
      }
      if (readDevPlacement(location, previous.versionName).kind !== 'absent') throw uncertain('Predecessor path was reoccupied');
      if (readDevPlacement(location, leaf).kind !== 'absent') {
        await verifyRemovalRoot(quarantine, previous.directoryIdentity, signal);
        signal.throwIfAborted();
        await rm(quarantine, { recursive: true });
      }
      flushDirectory(location.home);
      withController(location, store => {
        if (canonicalJson(read(store, successorId)) !== canonicalJson(record)) throw uncertain('Retirement checkpoint changed after removal');
        save(store, 'removed');
      });
      return 'removed';
    });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'busy') process.stderr.write(`Dev predecessor retirement remains pending (${code ?? 'retirement-failed'}).\n`);
    return 'pending';
  }
}

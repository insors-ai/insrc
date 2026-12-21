import { Ajv } from 'ajv';
import { lstat, readdir, rmdir, unlink } from 'node:fs/promises';
import type { BigIntStats } from 'node:fs';
import { join } from 'node:path';
import { InstallerError, MAX_CONTROL_BYTES } from './contracts.js';
import type { InstallationLocation, Target } from './contracts.js';
import { assertSelectedDevVersion, ControllerStore, resolveInstalledReleaseDirectory } from './controller-store.js';
import { daemonSocketMatch, readDaemonIdentity } from './daemon-identity-record.js';
import type { DaemonIdentityRecord } from './daemon-identity-record.js';
import { readDevCutover, readDevPlacement } from './dev-cutover.js';
import type { DevCutoverRecord } from './dev-cutover.js';
import { devHashSchema, devObjectSchema, devTokenSchema, parseDevRecord, parseDevVersionBinding } from './dev.js';
import type { DevVersionBinding } from './dev.js';
import { verifiesDevActorContract, withClosedDevVersionActors } from './dev-version-actors.js';
import { flushDirectory } from './durability.js';
import { resolveInstalledMetadata } from './installed-receipt.js';
import { operationTimeBudgets } from './operation-time-budgets.mjs';
import type { ManagerPeers } from './peer-contracts.js';
import { canonicalJson, digest } from './release-descriptor.js';
import { readBoundedFile } from './safe-zip.js';
import { parseManagerRequest } from './schemas.js';

type Phase = 'pending' | 'moving' | 'deleting' | 'removed';
interface DevRetirement {
  schemaVersion: 1;
  operationId: string;
  predecessor: DevVersionBinding;
  successor: DevVersionBinding;
  phase: Phase;
  treeSha256?: string;
}
const parse = new Ajv({ strict: true }).compile<DevRetirement>(devObjectSchema({ schemaVersion: { const: 1 }, operationId: devTokenSchema,
  predecessor: { type: 'object' }, successor: { type: 'object' }, phase: { enum: ['pending', 'moving', 'deleting', 'removed'] },
  treeSha256: devHashSchema }, ['schemaVersion', 'operationId', 'predecessor', 'successor', 'phase']));
const uncertain = (detail: string) => new InstallerError('dev-retirement-uncertain', detail);

function read(store: ControllerStore, successorId: string): DevRetirement | undefined {
  const input = store.readDevRetirement(successorId);
  if (!input) return undefined;
  const record = parseDevRecord(parse, input), predecessor = parseDevVersionBinding(record.predecessor), successor = parseDevVersionBinding(record.successor);
  if (record.operationId !== successor.operationId || successor.releaseId !== successorId || predecessor.releaseId === successorId
    || predecessor.installationId !== store.location.installationId || successor.installationId !== store.location.installationId
    || predecessor.versionName === successor.versionName || (record.phase === 'pending') !== (record.treeSha256 === undefined)) {
    throw uncertain('Retirement names a different installation, release or tree');
  }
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
    const { treeSha256: _tree, ...intent } = existing;
    if (canonicalJson({ ...intent, phase: 'pending' }) !== canonicalJson(record)) throw uncertain('A different retirement is already recorded');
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

function assertRetirementSelection(store: ControllerStore, record: DevRetirement): number {
  const state = store.inspect(), successorId = record.successor.releaseId;
  if (state.kind !== 'present' || state.snapshot.operation || state.snapshot.installation.activeReleaseId !== successorId) {
    throw new InstallerError('busy', 'Dev retirement requires an idle, committed successor');
  }
  if (canonicalJson(read(store, successorId)) !== canonicalJson(record)) throw uncertain('Retirement checkpoint changed');
  const selected = resolveInstalledReleaseDirectory(store.location, successorId);
  if (canonicalJson(selected.binding) !== canonicalJson(record.successor)) throw uncertain('Committed successor binding changed');
  assertSelectedDevVersion(store.location, record.successor, selected.directory);
  return state.snapshot.revision;
}

function assertRelaunchAdmission(store: ControllerStore, record: DevRetirement, relaunch: DaemonIdentityRecord, revision: number): void {
  const { admission } = relaunch;
  const intent = parseManagerRequest(store.readOperationData(admission.operationId, 'intent'));
  if ((intent.action !== 'start' && intent.action !== 'restart') || intent.operationId !== admission.operationId
    || intent.installationId !== store.location.installationId || admission.controllerRevision > revision
    || admission.candidateInventorySha256 !== record.successor.inventorySha256
    || canonicalJson(store.readOperationData(admission.operationId, 'admission')) !== canonicalJson(admission)) {
    throw uncertain('Successor relaunch lacks a matching manager admission');
  }
}

type TreeEntry = [path: string, identity: string];
const maximumEntries = 200_000;
const retainedMetadata = { '.insrc/tmp': 'scratch', '.git': 'git' } as const;

function entryIdentity(stat: BigIntStats): string {
  const modeAndIdentity = `${stat.dev}:${stat.ino}:${stat.uid}:${stat.mode}`;
  // Removing children changes directory timestamps. File and symlink changes
  // must still match their original metadata even across interrupted deletion.
  return stat.isDirectory() ? modeAndIdentity : `${modeAndIdentity}:${stat.nlink}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
}

async function captureRemovalTree(directory: string, identity: DevVersionBinding['directoryIdentity'], signal: AbortSignal): Promise<TreeEntry[]> {
  const root = await lstat(directory, { bigint: true });
  if (!root.isDirectory() || String(root.dev) !== identity.device || String(root.ino) !== identity.inode
    || root.uid !== BigInt(process.getuid?.() ?? -1) || (root.mode & 0o077n) !== 0n) throw uncertain('Retained predecessor directory changed');
  const entries: TreeEntry[] = [];
  let count = 0;
  async function visit(relative: string, depth: number): Promise<void> {
    signal.throwIfAborted();
    if (++count > maximumEntries || depth > 64) throw uncertain('Retained predecessor exceeds the removal bounds');
    const path = join(directory, relative), stat = await lstat(path, { bigint: true });
    if (stat.uid !== root.uid || stat.dev !== root.dev || (!stat.isDirectory() && !stat.isSymbolicLink() && (!stat.isFile() || stat.nlink !== 1n))) {
      throw uncertain('Retained predecessor contains a foreign or special entry');
    }
    if (Object.hasOwn(retainedMetadata, relative)) {
      if (!stat.isDirectory()) throw uncertain('Predecessor metadata is outside its owned directory');
    } else if (stat.isDirectory()) {
      for (const name of (await readdir(path)).sort()) await visit(join(relative, name), depth + 1);
    }
    entries.push([relative, entryIdentity(stat)]);
  }
  await visit('', 0);
  if (entries.at(-1)?.[1] !== entryIdentity(root)) throw uncertain('Retained predecessor changed during the walk');
  return entries;
}

function retainedTree(store: ControllerStore, successorId: string, sha256: string): Map<string, string> {
  const input = store.readDevRetirementTree(successorId);
  if (!Array.isArray(input) || input.length > maximumEntries || digest(canonicalJson(input)) !== sha256) throw uncertain('Retirement tree proof changed');
  const tree = new Map<string, string>();
  for (const item of input) {
    if (!Array.isArray(item) || item.length !== 2 || typeof item[0] !== 'string' || typeof item[1] !== 'string' || tree.has(item[0])) throw uncertain('Retirement tree proof is malformed');
    tree.set(item[0], item[1]);
  }
  return tree;
}

function assertTreeSubset(tree: Map<string, string>, entries: TreeEntry[], allowMissing: boolean) {
  if ((!allowMissing && tree.size !== entries.length) || entries.some(([path, identity]) => tree.get(path) !== identity)) {
    throw uncertain('Retiring predecessor was edited or contains a foreign entry');
  }
}

async function removeVerifiedEntries(directory: string, entries: TreeEntry[], signal: AbortSignal): Promise<void> {
  for (const [relative, identity] of entries) {
    signal.throwIfAborted();
    const path = join(directory, relative), stat = await lstat(path, { bigint: true });
    if (entryIdentity(stat) !== identity) throw uncertain('Retiring predecessor changed during removal');
    if (stat.isDirectory()) await rmdir(path);
    else await unlink(path);
  }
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
    if (transition?.phase !== 'ready' || !transition.ready || transition.lifecycle.kind === 'never-started' || transition.lifecycle.releaseId !== record.predecessor.releaseId
      || transition.prior.kind !== 'link' || transition.prior.target !== record.predecessor.versionName
      || canonicalJson(transition.successor) !== canonicalJson(record.successor)) throw uncertain('Retirement lacks committed cutover evidence');
    const observeReady = async () => {
      const observed = await lifecycle.observe(location);
      return observed.state === 'present' && observed.identity.protocolVersion === 1 && observed.identity.state === 'ready'
        && observed.identity.releaseId === successorId && observed.identity.installationId === location.installationId
        && canonicalJson(observed.endpoint) === canonicalJson(location.daemonEndpoint) ? observed : undefined;
    };
    const initial = await observeReady();
    if (!initial) return 'pending';
    const instanceId = initial.identity.instanceId;
    const relaunched = instanceId !== transition.ready.instanceId;
    const relaunch = relaunched ? readDaemonIdentity(location) : undefined;
    if (relaunched && (!relaunch || canonicalJson(relaunch.ready.identity) !== canonicalJson(initial.identity)
      || canonicalJson(relaunch.ready.endpoint) !== canonicalJson(initial.endpoint))) return 'pending';
    const sameRelaunch = () => !relaunch || (daemonSocketMatch(location, relaunch) === 'exact'
      && canonicalJson(readDaemonIdentity(location)) === canonicalJson(relaunch));
    const assertSelection = (store: ControllerStore) => {
      const revision = assertRetirementSelection(store, record);
      if (relaunch) {
        assertRelaunchAdmission(store, record, relaunch, revision);
        if (!sameRelaunch()) throw uncertain('Successor relaunch identity or socket changed');
      }
    };
    const ready = async () => {
      if (!sameRelaunch()) return false;
      const observed = await observeReady();
      return observed?.identity.instanceId === instanceId && sameRelaunch();
    };
    withController(location, assertSelection);
    if (relaunch && !await ready()) return 'pending';
    const signal = AbortSignal.timeout(operationTimeBudgets().manager.fileMs);
    const previous = record.predecessor;
    const source = join(location.home, previous.versionName), leaf = `.retiring-${previous.versionName}`, quarantine = join(location.home, leaf);
    return await withClosedDevVersionActors<'pending' | 'removed'>(location, previous.releaseId, async () => {
      const save = (store: ControllerStore, phase: Phase, treeSha256 = record.treeSha256) => {
        const next = { ...record, phase, ...(treeSha256 ? { treeSha256 } : {}) };
        store.writeDevRetirement(successorId, next, true); record = next;
      };
      withController(location, assertSelection);
      let tree = record.treeSha256 ? withController(location, store => retainedTree(store, successorId, record.treeSha256!)) : undefined;
      if (record.phase === 'pending' || (record.phase === 'moving' && readDevPlacement(location, leaf).kind === 'absent')) {
        const installed = await resolveInstalledMetadata(location, previous.releaseId, target, signal);
        if (installed.candidate.directory !== source || installed.candidate.descriptorSha256 !== previous.descriptorSha256
          || !await verifiesDevActorContract(source, installed.inventory.files)) return 'pending';
        await verify(installed.candidate, location, signal);
        const entries = await captureRemovalTree(source, previous.directoryIdentity, signal);
        if (tree) assertTreeSubset(tree, entries, false);
        const proof = await readBuildEvidence(record, source);
        const encoded = canonicalJson(entries);
        if (!await ready()) return 'pending';
        signal.throwIfAborted();
        withController(location, store => {
          assertSelection(store);
          preserveBuildEvidence(store, record, proof);
          if (readDevPlacement(location, leaf).kind !== 'absent') throw uncertain('Retirement quarantine is already occupied');
          if (record.phase === 'pending') {
            store.writeDevRetirementTree(successorId, encoded);
            save(store, 'moving', digest(encoded));
          }
          store.quarantineDevVersion(previous, successorId);
        });
        tree ??= new Map(entries);
      }
      if (!await ready()) return 'pending';
      signal.throwIfAborted();
      if (!tree) throw uncertain('Retirement has no verified tree');
      if (readDevPlacement(location, previous.versionName).kind !== 'absent') throw uncertain('Predecessor path was reoccupied');
      const retained = readDevPlacement(location, leaf);
      const remaining = retained.kind === 'absent' ? [] : await captureRemovalTree(quarantine, previous.directoryIdentity, signal);
      assertTreeSubset(tree, remaining, record.phase === 'deleting');
      if (!await ready()) return 'pending';
      signal.throwIfAborted();
      if (record.phase === 'moving') {
        withController(location, store => {
          assertSelection(store);
          if (readDevPlacement(location, previous.versionName).kind !== 'absent') throw uncertain('Predecessor still occupies its original path');
          const retained = readDevPlacement(location, leaf);
          if (retained.kind !== 'directory' || canonicalJson(retained.identity) !== canonicalJson(previous.directoryIdentity)) throw uncertain('Quarantined predecessor identity changed');
          save(store, 'deleting');
        });
      }
      for (const [path, kind] of Object.entries(retainedMetadata)) {
        const expected = tree.get(path), stillPresent = remaining.some(([entry]) => entry === path);
        const [device, inode] = expected?.split(':') ?? [];
        if (!device || !inode) throw uncertain('Retirement metadata has no verified identity');
        if (stillPresent) {
          withController(location, store => {
            assertSelection(store);
            store.archiveDevRetirementMetadata(previous, successorId, kind, { device, inode });
          });
        }
        const archive = join(location.home, 'install', 'dev-retirements', `${successorId}.${kind}`);
        const archived = await lstat(archive, { bigint: true });
        if (!archived.isDirectory() || entryIdentity(archived) !== expected) throw uncertain('Preserved predecessor metadata changed');
      }
      if (!await ready()) return 'pending';
      withController(location, assertSelection);
      await removeVerifiedEntries(quarantine, remaining.filter(([path]) => !Object.hasOwn(retainedMetadata, path)), signal);
      flushDirectory(location.home);
      if (!await ready()) return 'pending';
      signal.throwIfAborted();
      withController(location, store => {
        assertSelection(store);
        if (readDevPlacement(location, previous.versionName).kind !== 'absent' || readDevPlacement(location, leaf).kind !== 'absent') {
          throw uncertain('Retired predecessor paths were reoccupied');
        }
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

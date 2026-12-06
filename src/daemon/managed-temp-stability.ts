import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import type { BigIntStats } from 'node:fs';
import { lstat, open, opendir, rename, unlink } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { currentManagedTempClock, managedTempInactiveElapsed } from '../shared/managed-temp-ownership.js';
import { readManagedApfsChildren, readManagedApfsTree } from '../shared/managed-temp-apfs.js';
import type { ProvenAbsentObservation, RegisteredObservation, TempInactivityAnchor } from '../shared/managed-temp-ownership.js';
import { managedTempMountId } from './managed-temp-policy.js';
import type { ManagedTempVolumeSample } from './managed-temp-policy.js';

const windowMs = 86_400_000;
const maxRecords = 256;
const maxCheckpointBytes = 4 * 1024 * 1024;
const maxDirectoryWindow = 4096;
const maxRestarts = 3;
const scopeKey = z.string().regex(/^(?:[a-f0-9]{64}|daemon-[a-f0-9-]{36})$/);
const inode = z.string().regex(/^\d+$/);
const anchor = z.object({
  boot: z.string().uuid(), wallMs: z.number().int().nonnegative().safe(), uptimeMs: z.number().int().nonnegative().safe(),
}).strict();
const endpoint = z.object({
  scopeKey, target: z.string().min(1).max(4096), fingerprint: z.string().regex(/^[a-f0-9]{64}$/), completedAt: anchor,
  changes: z.number().int().nonnegative().max(maxRestarts).optional(),
}).strict();
const endpointFault = z.object({
  scopeKey, target: z.string().min(1).max(4096), completedAt: anchor, reason: z.string().min(1),
}).strict();
const traversal = z.object({
  scopeKey, target: z.string().min(1).max(4096), generation: z.string().min(1).max(512),
  offset: z.number().int().min(0).max(maxDirectoryWindow),
  restarts: z.number().int().nonnegative().max(maxRestarts).optional(),
  retriesAtOffset: z.number().int().nonnegative().max(maxRestarts).optional(),
  status: z.enum(['partial', 'split', 'unqualifiable']),
  reason: z.string().min(1).max(1024),
}).strict();
const checkpoint = z.object({
  version: z.literal(2), device: inode, mount: inode, cursor: scopeKey.nullable(),
  endpoints: z.array(endpoint).max(maxRecords), traversal: z.array(traversal).max(maxRecords),
  endpointFaults: z.array(endpointFault).max(maxRecords).default([]),
}).strict();
export type TempStabilityCheckpoint = z.infer<typeof checkpoint>;

interface TempTreeEntry {
  readonly path: string;
  readonly device: string;
  readonly inode: string;
  readonly changeNs: string;
  readonly modifiedNs: string;
  readonly size: string;
  readonly blocks: string;
  readonly links: string;
  readonly mode: string;
  readonly type: 'directory' | 'file';
}

export interface TempSubtreeProof {
  readonly scopeKey: string;
  readonly target: string;
  readonly rootIdentity: ProvenAbsentObservation['rootIdentity'];
  readonly identity: ProvenAbsentObservation['identity'];
  readonly mount: string;
  readonly entries: readonly TempTreeEntry[];
  readonly fingerprint: string;
  readonly startedAt: TempInactivityAnchor;
  readonly completedAt: TempInactivityAnchor;
}

export type TempSubtreeScan =
  | { readonly kind: 'complete'; readonly proof: TempSubtreeProof }
  | { readonly kind: 'bounded'; readonly frontier: readonly string[]; readonly reason: string }
  | { readonly kind: 'uncertain'; readonly reason: string };

export type TempStabilityDecision =
  | { readonly kind: 'protected'; readonly reason: string }
  | { readonly kind: 'waiting' }
  | { readonly kind: 'ready'; readonly firstAt: TempInactivityAnchor; readonly proof: TempSubtreeProof };

class ScanBound extends Error {}

function entry(path: string, stat: BigIntStats): TempTreeEntry {
  if (!stat.isDirectory() && !stat.isFile()) throw new Error('Managed subtree contains an unsupported entry type');
  return {
    path, device: String(stat.dev), inode: String(stat.ino), changeNs: String(stat.ctimeNs),
    modifiedNs: String(stat.mtimeNs), size: String(stat.size), links: String(stat.nlink),
    blocks: String(stat.blocks),
    mode: String(stat.mode), type: stat.isDirectory() ? 'directory' : 'file',
  };
}

function scopeOf(observation: ProvenAbsentObservation | RegisteredObservation): string {
  return observation.scope.kind === 'project' ? observation.scope.projectKey : observation.scope.scopeKey;
}

function targetParts(target: string): string[] {
  const parts = target.split('/');
  if (parts.length > 33 || parts.some(part => !part || part === '.' || part === '..' || part.includes('\\') || part.includes('\0'))) {
    throw new Error('Invalid managed subtree target');
  }
  return parts;
}

const heldPath = (fd: number) => `/proc/self/fd/${fd}`;
const directoryFlags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_DIRECTORY;

function completeSubtreeProof(
  observation: ProvenAbsentObservation | RegisteredObservation,
  volume: Pick<ManagedTempVolumeSample, 'device' | 'mount'>, entries: TempTreeEntry[],
  startedAt: TempInactivityAnchor, clock: () => TempInactivityAnchor,
): TempSubtreeScan {
  const first = entries[0], expected = observation.identity;
  if (!first || first.device !== expected.device || first.inode !== expected.inode
    || first.changeNs !== expected.changeNs || first.type !== expected.type
    || observation.rootIdentity.device !== volume.device || entries.some(item => item.device !== volume.device)) {
    throw new Error('Managed subtree target no longer matches observation');
  }
  entries.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const metadata = { scopeKey: scopeOf(observation), target: observation.target,
    rootIdentity: observation.rootIdentity, identity: expected, mount: volume.mount, entries };
  const completedAt = clock();
  if (managedTempInactiveElapsed(startedAt, completedAt) === undefined) throw new Error('Managed subtree clock changed during observation');
  return { kind: 'complete', proof: {
    ...metadata, fingerprint: createHash('sha256').update(JSON.stringify(metadata)).digest('hex'), startedAt, completedAt,
  } };
}

/** Capture a bounded, read-only endpoint. Frontier hints require independent authority observations. */
export async function scanManagedTempSubtree(
  observation: ProvenAbsentObservation | RegisteredObservation,
  volume: Pick<ManagedTempVolumeSample, 'device' | 'mount'>,
  maxNodes = 256,
  clock = currentManagedTempClock,
): Promise<TempSubtreeScan> {
  const target = observation.target;
  const frontier = new Set<string>();
  const entries: TempTreeEntry[] = [];
  const startedAt = clock();
  if (process.platform === 'darwin') {
    try {
      targetParts(target);
      if (target !== target.normalize('NFC')) throw new Error('Managed APFS target is not canonical');
      if (!Number.isSafeInteger(maxNodes) || maxNodes < 1 || maxNodes > 4096) throw new Error('Invalid managed subtree scan budget');
      const scan = await readManagedApfsTree(observation.scope.root, observation.rootIdentity, volume.mount, target, maxNodes);
      if (!scan.complete) {
        const paths = [...scan.entries.map(item => item.path), ...(scan.hint ? [scan.hint] : [])];
        return { kind: 'bounded', frontier: [...new Set(paths.filter(Boolean).map(path => `${target}/${path}`))],
          reason: 'Managed subtree exceeds the scan budget' };
      }
      return completeSubtreeProof(observation, volume, scan.entries, startedAt, clock);
    } catch (error) {
      return { kind: 'uncertain', reason: error instanceof Error ? error.message : String(error) };
    }
  }
  const walk = async (parent: FileHandle, name: string, relative: string, depth: number): Promise<void> => {
    if (depth !== 0) frontier.add(`${target}/${relative}`);
    if (entries.length >= maxNodes || depth > 32) throw new ScanBound('Managed subtree exceeds the scan budget');
    const path = join(heldPath(parent.fd), name);
    const before = entry(relative, await lstat(path, { bigint: true }));
    const opened = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
      | (before.type === 'directory' ? constants.O_DIRECTORY : 0));
    try {
      if (before.device !== volume.device || await managedTempMountId(opened.fd) !== volume.mount
        || !isDeepStrictEqual(before, entry(relative, await opened.stat({ bigint: true })))) {
        throw new Error('Managed subtree identity or mount changed');
      }
      entries.push(before);
      if (before.type === 'directory') {
        const directory = await opendir(heldPath(opened.fd));
        const names = new Set<string>();
        for await (const child of directory) {
          if (names.has(child.name)) throw new Error('Managed subtree has ambiguous file names');
          names.add(child.name);
          await walk(opened, child.name, relative ? `${relative}/${child.name}` : child.name, depth + 1);
        }
      }
      if (!isDeepStrictEqual(before, entry(relative, await lstat(path, { bigint: true })))) {
        throw new Error('Managed subtree changed during observation');
      }
    } finally {
      await opened.close();
    }
  };
  const parents: FileHandle[] = [];
  const ancestors: { path: string; device: bigint; inode: bigint }[] = [];
  try {
    const parts = targetParts(target);
    if (!Number.isSafeInteger(maxNodes) || maxNodes <= 0 || maxNodes > 4096) throw new Error('Invalid managed subtree scan budget');
    const root = await open(observation.scope.root, directoryFlags);
    parents.push(root);
    const verifyRoot = async () => {
      const current = await lstat(observation.scope.root, { bigint: true });
      if (!current.isDirectory() || String(current.dev) !== observation.rootIdentity.device
        || String(current.ino) !== observation.rootIdentity.inode || observation.rootIdentity.device !== volume.device) {
        throw new Error('Managed scope root changed');
      }
    };
    await verifyRoot();
    const rootStat = await root.stat({ bigint: true });
    if (String(rootStat.dev) !== volume.device || String(rootStat.ino) !== observation.rootIdentity.inode
      || await managedTempMountId(root.fd) !== volume.mount) throw new Error('Managed scope mount changed');
    let parent = root;
    for (const part of parts.slice(0, -1)) {
      const path = join(heldPath(parent.fd), part);
      parent = await open(path, directoryFlags);
      parents.push(parent);
      if (await managedTempMountId(parent.fd) !== volume.mount) throw new Error('Managed subtree parent crosses a mount');
      const info = await parent.stat({ bigint: true });
      ancestors.push({ path, device: info.dev, inode: info.ino });
    }
    await walk(parent, parts.at(-1) ?? '', '', 0);
    for (const ancestor of ancestors) {
      const info = await lstat(ancestor.path, { bigint: true });
      if (!info.isDirectory() || info.dev !== ancestor.device || info.ino !== ancestor.inode) {
        throw new Error('Managed subtree parent changed during observation');
      }
    }
    await verifyRoot();
    return completeSubtreeProof(observation, volume, entries, startedAt, clock);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return error instanceof ScanBound ? { kind: 'bounded', frontier: [...frontier], reason } : { kind: 'uncertain', reason };
  } finally {
    for (const parent of parents.reverse()) await parent.close();
  }
}

/** Stable round-robin ordering even when the last scope has been removed. */
export function rotateManagedTempScopes(keys: readonly string[], cursor: string | null): string[] {
  const ordered = [...keys].sort();
  if (cursor === null) return ordered;
  const next = ordered.findIndex(key => key > cursor);
  return next < 0 ? ordered : [...ordered.slice(next), ...ordered.slice(0, next)];
}

export interface TempTraversalPage {
  readonly targets: readonly string[];
  readonly status: 'partial' | 'split' | 'unqualifiable' | 'deferred';
  readonly reason: string;
  readonly evicted?: { readonly scopeKey: string; readonly target: string; readonly reason: string } | undefined;
  readonly resumeFirst?: { readonly scopeKey: string; readonly target: string } | undefined;
  readonly advance?: {
    readonly scopeKey: string;
    readonly target: string;
    readonly generation: string;
    readonly from: number;
    readonly to: number;
  } | undefined;
}

/** Advance only after the worker has handled every hint without a retryable failure.
 * Persist the cursor together with new endpoints in the same checkpoint write. */
export function completeManagedTempTraversalPage(state: TempStabilityCheckpoint, page: TempTraversalPage): void {
  const advance = page.advance;
  if (advance === undefined) return;
  if (page.status === 'deferred') throw new Error('Deferred managed temp traversal cannot advance');
  const index = state.traversal.findIndex(item => item.scopeKey === advance.scopeKey && item.target === advance.target);
  const row = state.traversal[index];
  if (row === undefined || row.generation !== advance.generation || row.offset !== advance.from) {
    throw new Error('Managed temp traversal page is stale');
  }
  row.offset = advance.to;
  row.status = page.status;
  row.reason = page.reason;
  row.retriesAtOffset = 0;
  state.traversal.splice(index, 1);
  state.traversal.push(row);
}

/** Resume independent-child discovery for a tree too large for one complete proof.
 * A page is only a routing hint. Each returned target needs its own S1 observation
 * and two complete endpoints, even if earlier pages saw the same subtree. */
export async function resumeManagedTempTraversal(
  state: TempStabilityCheckpoint, observation: ProvenAbsentObservation, pageSize = 32,
): Promise<TempTraversalPage> {
  if (!Number.isSafeInteger(pageSize) || pageSize <= 0 || pageSize > 256) throw new RangeError('Invalid managed temp traversal page size');
  const key = scopeOf(observation);
  const target = observation.target;
  const generation = JSON.stringify([observation.rootIdentity, observation.identity, state.mount]);
  const priorIndex = state.traversal.findIndex(item => item.scopeKey === key && item.target === target);
  const previous = state.traversal[priorIndex];
  const offset = previous?.generation === generation ? previous.offset : 0;
  const restarts = previous === undefined ? 0 : Math.min(maxRestarts,
    (previous.restarts ?? 0) + (previous.generation === generation ? 0 : 1));
  const retriesAtOffset = previous?.generation === generation ? Math.min(maxRestarts, (previous.retriesAtOffset ?? 0) + 1) : 0;
  let evicted: TempTraversalPage['evicted'];
  state.cursor = key;
  forgetManagedTempStability(state, key, target);
  const finish = (status: Exclude<TempTraversalPage['status'], 'deferred'>, reason: string, next: number, targets: readonly string[] = []): TempTraversalPage => {
    const reasonText = reason.slice(0, 1024);
    const buffered = targets.length > 0;
    const row = {
      scopeKey: key, target, generation, offset: buffered ? offset : next, restarts, retriesAtOffset,
      status: buffered ? 'partial' as const : status,
      reason: buffered ? 'Independent child page awaits processing' : reasonText,
    };
    if (priorIndex >= 0) state.traversal[priorIndex] = row;
    else if (state.traversal.length < maxRecords) state.traversal.push(row);
    return { status, reason: reasonText, targets, ...(evicted === undefined ? {} : { evicted }), ...(buffered ? {
      advance: { scopeKey: key, target, generation, from: offset, to: next },
    } : {}) };
  };
  if (previous === undefined && state.traversal.length >= maxRecords) {
    const split = state.traversal.findIndex(row => row.status === 'split');
    const terminal = state.traversal.findIndex(row => row.status === 'unqualifiable');
    const replace = split >= 0 ? split : terminal;
    if (replace < 0) {
      const first = state.traversal[0];
      return {
        status: 'deferred', reason: 'Complete an admitted traversal page before admitting another directory', targets: [],
        ...(first === undefined ? {} : { resumeFirst: { scopeKey: first.scopeKey, target: first.target } }),
      };
    }
    const [old] = state.traversal.splice(replace, 1);
    if (old !== undefined) evicted = { scopeKey: old.scopeKey, target: old.target, reason: old.reason };
  }
  if (previous?.generation === generation && (previous.status === 'split' || previous.offset >= maxDirectoryWindow)) {
    return { status: previous.status, reason: previous.reason, targets: [] };
  }
  if (restarts >= maxRestarts || retriesAtOffset >= maxRestarts) {
    return finish('unqualifiable', 'Managed subtree repeatedly changed or made no acknowledged traversal progress', offset);
  }
  const handles: FileHandle[] = [];
  try {
    if (observation.identity.type !== 'directory' || observation.rootIdentity.device !== state.device) {
      throw new Error('Managed temp traversal is outside the verified directory and filesystem');
    }
    if (process.platform === 'darwin') {
      targetParts(target);
      if (target !== target.normalize('NFC')) throw new Error('Managed APFS target is not canonical');
      const page = await readManagedApfsChildren(observation.scope.root, observation.rootIdentity, state.mount, target, offset, pageSize);
      if (!isDeepStrictEqual(page.identity, observation.identity)) throw new Error('Managed temp traversal generation changed');
      const targets = page.names.map(name => `${target}/${name}`);
      if (!page.more) return finish('split', 'Whole subtree remains ineligible; independent child observations are required', page.examined, targets);
      if (page.examined >= maxDirectoryWindow) {
        return finish('unqualifiable', 'Directory exceeds the bounded independent-child discovery window', page.examined, targets);
      }
      return finish('partial', 'Independent child discovery has more entries', page.examined, targets);
    }
    const root = await open(observation.scope.root, directoryFlags);
    handles.push(root);
    const rootInfo = await root.stat({ bigint: true });
    if (String(rootInfo.dev) !== state.device || String(rootInfo.ino) !== observation.rootIdentity.inode
      || await managedTempMountId(root.fd) !== state.mount) throw new Error('Managed temp traversal root changed');
    let parent = root;
    const parts = targetParts(target);
    for (const part of parts) {
      parent = await open(join(heldPath(parent.fd), part), directoryFlags);
      handles.push(parent);
      if (await managedTempMountId(parent.fd) !== state.mount) throw new Error('Managed temp traversal crosses a mount');
    }
    const verifyTarget = async () => {
      const current = await lstat(join(observation.scope.root, target), { bigint: true });
      const pinned = await parent.stat({ bigint: true });
      if (!current.isDirectory() || current.dev !== pinned.dev || current.ino !== pinned.ino
        || current.ctimeNs !== pinned.ctimeNs || String(pinned.dev) !== observation.identity.device
        || String(pinned.ino) !== observation.identity.inode || String(pinned.ctimeNs) !== observation.identity.changeNs) {
        throw new Error('Managed temp traversal generation changed');
      }
    };
    await verifyTarget();
    const targets: string[] = [];
    let examined = 0;
    let more = false;
    const directory = await opendir(heldPath(parent.fd));
    for await (const child of directory) {
      if (examined >= maxDirectoryWindow || targets.length >= pageSize) { more = true; break; }
      if (examined++ < offset) continue;
      targets.push(`${target}/${child.name}`);
    }
    await verifyTarget();
    if (!more) return finish('split', 'Whole subtree remains ineligible; independent child observations are required', examined, targets);
    if (examined >= maxDirectoryWindow) {
      return finish('unqualifiable', 'Directory exceeds the bounded independent-child discovery window', examined, targets);
    }
    return finish('partial', 'Independent child discovery has more entries', examined, targets);
  } catch (error) {
    return finish('unqualifiable', error instanceof Error ? error.message : String(error), offset);
  } finally {
    for (const handle of handles.reverse()) await handle.close();
  }
}

/** Reobserve matured checkpoints before spending budget on new first endpoints. */
export function readyManagedTempStabilityTargets(
  state: TempStabilityCheckpoint, key: string, now: TempInactivityAnchor,
): string[] {
  return state.endpoints
    .filter(first => first.scopeKey === key && (managedTempInactiveElapsed(first.completedAt, now) ?? -1) >= windowMs)
    .map(first => first.target);
}

export function forgetManagedTempStability(state: TempStabilityCheckpoint, key: string, target: string): void {
  const index = state.endpoints.findIndex(item => item.scopeKey === key && item.target === target);
  if (index >= 0) state.endpoints.splice(index, 1);
}

export function trackManagedTempStability(
  state: TempStabilityCheckpoint, key: string, target: string, scan: TempSubtreeScan,
): TempStabilityDecision {
  const index = state.endpoints.findIndex(item => item.scopeKey === key && item.target === target);
  const prior = state.endpoints[index];
  if (scan.kind !== 'complete' || scan.proof.mount !== state.mount || scan.proof.rootIdentity.device !== state.device
    || scan.proof.scopeKey !== key || scan.proof.target !== target) {
    forgetManagedTempStability(state, key, target);
    return { kind: 'protected', reason: scan.kind === 'complete' ? 'Stability proof does not match the verified candidate' : scan.reason };
  }
  const { proof } = scan;
  const faultIndex = state.endpointFaults.findIndex(item => item.scopeKey === key && item.target === target);
  const fault = state.endpointFaults[faultIndex];
  if (fault !== undefined) {
    const elapsed = managedTempInactiveElapsed(fault.completedAt, proof.startedAt);
    if (elapsed === undefined) fault.completedAt = proof.completedAt;
    if (elapsed === undefined || elapsed < windowMs) return { kind: 'protected', reason: fault.reason };
    state.endpointFaults.splice(faultIndex, 1);
  }
  if (prior?.fingerprint === proof.fingerprint) {
    const elapsed = managedTempInactiveElapsed(prior.completedAt, proof.startedAt);
    if (elapsed !== undefined) return elapsed >= windowMs
      ? { kind: 'ready', firstAt: prior.completedAt, proof } : { kind: 'waiting' };
  }
  forgetManagedTempStability(state, key, target);
  if (state.endpoints.length >= maxRecords) {
    // Ready endpoints are revisited before admitting fresh work. Keep the
    // first complete observation through the entire 24-hour waiting period.
    return { kind: 'protected', reason: 'Managed temp complete checkpoint budget exhausted' };
  }
  const comparable = prior !== undefined && managedTempInactiveElapsed(prior.completedAt, proof.startedAt) !== undefined;
  const changes = comparable && prior.fingerprint !== proof.fingerprint ? (prior.changes ?? 0) + 1 : 0;
  if (changes >= maxRestarts) {
    const reason = 'Managed subtree repeatedly changed before its stability window completed';
    if (state.endpointFaults.length >= maxRecords) state.endpointFaults.shift();
    state.endpointFaults.push({ scopeKey: key, target, completedAt: proof.completedAt, reason });
    return { kind: 'protected', reason };
  }
  state.endpoints.push({ scopeKey: key, target, fingerprint: proof.fingerprint, completedAt: proof.completedAt, changes });
  return { kind: 'waiting' };
}

function checkpointPath(directory: string, device: string): string {
  return join(directory, `sweep-stability-${inode.parse(device)}.json`);
}

export async function readManagedTempStability(
  directory: string, volume: Pick<ManagedTempVolumeSample, 'device' | 'mount'>,
): Promise<TempStabilityCheckpoint> {
  const empty: TempStabilityCheckpoint = { version: 2, device: volume.device, mount: volume.mount, cursor: null, endpoints: [], traversal: [], endpointFaults: [] };
  const file = await open(checkpointPath(directory, volume.device), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    .catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return undefined; throw error; });
  if (file === undefined) return empty;
  try {
    const info = await file.stat();
    if (!info.isFile() || info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0 || info.size > maxCheckpointBytes) {
      throw new Error('Managed temp stability checkpoint is not a private, bounded file');
    }
    const bytes = Buffer.alloc(info.size + 1);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== info.size) throw new Error('Managed temp stability checkpoint changed during read');
    const state = checkpoint.parse(JSON.parse(bytes.subarray(0, bytesRead).toString('utf8')));
    if (state.device !== volume.device) throw new Error('Managed temp stability checkpoint belongs to another filesystem');
    return state.mount === volume.mount ? state : empty;
  } finally {
    await file.close();
  }
}

/** The supervisor serializes checkpoint writers by backing filesystem. */
export async function writeManagedTempStability(directory: string, state: TempStabilityCheckpoint): Promise<void> {
  const body = JSON.stringify(checkpoint.parse(state));
  if (Buffer.byteLength(body) > maxCheckpointBytes) throw new Error('Managed temp stability checkpoint exceeds its storage budget');
  const staging = join(directory, `.sweep-stability-${randomUUID()}`);
  const target = checkpointPath(directory, state.device);
  const file = await open(staging, 'wx', 0o600);
  try {
    try { await file.writeFile(body); await file.sync(); } finally { await file.close(); }
    await rename(staging, target);
    const parent = await open(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try { await parent.sync(); } finally { await parent.close(); }
  } finally {
    await unlink(staging).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
  }
}

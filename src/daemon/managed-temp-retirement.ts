import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, mkdir, open, unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { z } from 'zod';
import type { ManagedTempAuthority } from '../shared/managed-temp-authority.js';
import { managedExt4Uuid } from '../shared/managed-temp-ext4.js';
import { managedApfsBindingSchema } from '../shared/managed-temp-apfs.js';
import type { ManagedApfsBinding } from '../shared/managed-temp-apfs.js';
import { managedTempNativeAt } from '../shared/managed-temp-native.js';
import { managedTempCleanupClaimSchema } from '../shared/managed-temp-ownership.js';
import type { ManagedTempCleanupClaim, ManagedTempOwnership, RemovalOutcome } from '../shared/managed-temp-ownership.js';
import { acknowledgeManagedRootPage, readManagedRootPage } from './managed-temp-discovery.js';
import { managedTempMountId } from './managed-temp-policy.js';
import { claimPaths, cleanupIdPattern, journalSchema, readRecoveryFile, recoveryDigest, unlinkRecoveryFile } from './managed-temp-recovery-records.js';

const pageSize = 64;
const markerLimit = 32 * 1024;
const identity = z.string().regex(/^\d+:\d+:-?\d+:[a-f0-9]{64}$/);
const markerFields = z.object({
  version: z.literal(1),
  settledRevision: z.number().int().positive().safe(),
  claim: managedTempCleanupClaimSchema,
  ext4Uuid: z.string().regex(managedExt4Uuid).optional(),
  apfs: z.never().optional(),
  files: z.object({ journal: identity.optional(), manifest: identity.optional(), progress: identity.optional(), receipt: identity.optional() })
    .strict().refine(files => Object.values(files).some(value => value !== undefined)),
}).strict();
const markerSchema = z.discriminatedUnion('version', [markerFields,
  markerFields.extend({ version: z.literal(2), ext4Uuid: z.never().optional(), apfs: managedApfsBindingSchema })]);
const execute = promisify(execFile);
type Marker = z.infer<typeof markerSchema>;
const members = ['manifest', 'progress', 'receipt', 'journal'] as const;
type Member = typeof members[number];
type RecoveryFile = NonNullable<Awaited<ReturnType<typeof readRecoveryFile>>>;
type HeldDirectory = Awaited<ReturnType<typeof openControl>>;
export type RetirementBoundary = (stage: 'prepare' | 'prepared' | 'unlink' | 'sync', path: string) => void;

async function openControl(path: string, expected?: { device: string; inode: string }) {
  const handle = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  const verify = async () => {
    const pinned = await handle.stat({ bigint: true });
    const named = await lstat(path, { bigint: true });
    if (!named.isDirectory() || named.dev !== pinned.dev || named.ino !== pinned.ino
      || (expected !== undefined && (String(pinned.dev) !== expected.device || String(pinned.ino) !== expected.inode))
      || named.uid !== BigInt(process.getuid?.() ?? -1) || (named.mode & 0o077n) !== 0n) {
      throw new Error('Managed temp retirement control directory changed');
    }
  };
  try { await verify(); }
  catch (error) { await handle.close(); throw error; }
  return { handle, verify, path, anchored: `${process.platform === 'darwin' ? '/dev/fd' : '/proc/self/fd'}/${handle.fd}` };
}

async function openQueue(control: HeldDirectory) {
  if (process.platform === 'darwin') {
    await control.verify();
    const response = await managedTempNativeAt(['control-queue'], control.handle.fd);
    const identity = /^DIRECTORY (\d+) (\d+)\n$/.exec(response.toString('ascii'));
    if (!identity?.[1] || !identity[2]) throw new Error('Invalid native retirement queue identity');
    const queue = await openControl(join(control.path, 'sweep-retirement'), { device: identity[1], inode: identity[2] });
    try { await control.verify(); return queue; }
    catch (error) { await queue.handle.close(); throw error; }
  }
  const path = join(control.anchored, 'sweep-retirement');
  try { await mkdir(path, { mode: 0o700 }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  const queue = await openControl(path);
  try {
    // Make the queue name durable before a settlement can rely on a marker in it.
    await control.handle.sync();
    return queue;
  } catch (error) {
    await queue.handle.close();
    throw error;
  }
}

function journalFrom(file: RecoveryFile, id: string) {
  const journal = journalSchema.parse(JSON.parse(file.contents.toString('utf8')));
  if (journal.claim.claimId !== id) throw new Error('Managed temp retirement journal belongs to another claim');
  return journal;
}

async function buildMarker(
  files: ReturnType<typeof claimPaths>, journalFile: RecoveryFile, revision: number, removed: boolean,
) {
  const id = basename(files.journal, '.json').slice('sweep-removal-'.length);
  const journal = journalFrom(journalFile, id);
  const digest = recoveryDigest(journalFile.contents);
  const [manifest, progress, receipt] = await Promise.all([
    readRecoveryFile(files.manifest), readRecoveryFile(files.progress), readRecoveryFile(files.receipt, 256),
  ]);
  if (journal.version === 1 || journal.version === 4) {
    if ((manifest ? recoveryDigest(manifest.contents) !== journal.manifestHash : removed) || progress !== undefined) {
      throw new Error('Managed temp retirement manifest or progress does not match its journal');
    }
  } else if (manifest !== undefined || !progress || !progress.contents.subarray(0, 96).toString('ascii').startsWith(`INTENT unlink ${digest}\n`)) {
    throw new Error('Managed temp retirement batch progress does not match its journal');
  }
  if (removed ? !receipt?.contents.equals(Buffer.from(`REMOVED ${digest}\n`, 'ascii')) : receipt !== undefined) {
    throw new Error('Managed temp retirement receipt does not match durable settlement');
  }
  return markerSchema.parse({
    version: journal.apfs === undefined ? 1 : 2, claim: journal.claim, settledRevision: revision,
    ...(journal.ext4Uuid === undefined ? {} : { ext4Uuid: journal.ext4Uuid }),
    ...(journal.apfs === undefined ? {} : { apfs: journal.apfs }),
    files: {
      journal: journalFile.identity,
      ...(manifest === undefined ? {} : { manifest: manifest.identity }),
      ...(progress === undefined ? {} : { progress: progress.identity }),
      ...(receipt === undefined ? {} : { receipt: receipt.identity }),
    },
  });
}

function verifyStagedManifest(file: RecoveryFile, claim: ManagedTempCleanupClaim): void {
  const text = file.contents.toString('utf8');
  const rows = text.split('\n');
  const first = rows.shift();
  const fields = first?.split(' ');
  const id = claim.identity;
  const format = /^\d+ \d+ -?\d+ -?\d+ \d+ \d+ \d+ (?:-|(?:[0-9a-f]{2})+)$/;
  if (!id || !first || !fields || !format.test(first) || fields[0] !== id.device || fields[1] !== id.inode
    || fields[2] !== id.changeNs || fields[7] !== '-' || rows.pop() !== '' || rows.length > 4095
    || rows.some(row => !format.test(row) || row.endsWith(' -'))) {
    throw new Error('Managed temp retirement cannot bind the staged manifest to its claim');
  }
  if ((BigInt(fields[5] ?? 0) & 0o170000n) !== (id.type === 'directory' ? 0o040000n : 0o100000n)) {
    throw new Error('Managed temp retirement staged manifest target type changed');
  }
}

function readMarker(file: RecoveryFile, id: string): Marker {
  const marker = markerSchema.parse(JSON.parse(file.contents.toString('utf8')));
  if (marker.claim.claimId !== id) throw new Error('Managed temp retirement marker belongs to another claim');
  return marker;
}

async function publishMarker(queue: HeldDirectory, path: string, marker: Marker, boundary?: RetirementBoundary) {
  await queue.verify();
  const prior = await readRecoveryFile(path, markerLimit);
  if (prior === undefined) {
    const contents = JSON.stringify(marker);
    if (Buffer.byteLength(contents) > markerLimit) throw new Error('Managed temp retirement marker exceeds its limit');
    boundary?.('prepare', path);
    const name = `.settlement-${randomUUID()}`;
    if (process.platform === 'darwin') {
      await managedTempNativeAt(['control-publish', basename(path), name], queue.handle.fd, contents);
    } else {
      const temporary = join(queue.anchored, name);
      const file = await open(temporary, 'wx', 0o600);
      try {
        try { await file.writeFile(contents); await file.sync(); } finally { await file.close(); }
        await link(temporary, path);
      } finally {
        await unlink(temporary).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
      }
    }
  } else {
    const saved = readMarker(prior, marker.claim.claimId);
    if (saved.settledRevision > marker.settledRevision
      || !isDeepStrictEqual({ ...saved, settledRevision: marker.settledRevision }, marker)) {
      throw new Error('Managed temp retirement marker differs from the settlement being retried');
    }
  }
  await queue.handle.sync();
  boundary?.('prepared', path);
}

export async function prepareManagedTempRetirement(
  directory: string, claim: ManagedTempCleanupClaim, settledRevision: number, result: Exclude<RemovalOutcome, 'unresolved'>,
  ext4Uuid: string | undefined, boundary?: RetirementBoundary, apfs?: ManagedApfsBinding,
): Promise<void> {
  const control = await openControl(directory);
  try {
    const files = claimPaths(control.anchored, claim.claimId);
    const journal = await readRecoveryFile(files.journal);
    let marker: Marker;
    if (journal) {
      marker = await buildMarker(files, journal, settledRevision, result !== 'unchanged');
      if (!isDeepStrictEqual(marker.claim, claim) || marker.ext4Uuid !== ext4Uuid || !isDeepStrictEqual(marker.apfs, apfs)) {
        throw new Error('Managed temp retirement claim or volume differs from its journal');
      }
    } else {
      const [manifest, receipt, progress] = await Promise.all([
        readRecoveryFile(files.manifest), readRecoveryFile(files.receipt, 256), readRecoveryFile(files.progress),
      ]);
      if (result !== 'unchanged' || receipt !== undefined || progress !== undefined) {
        throw new Error('Managed temp retirement cannot verify recovery evidence without a journal');
      }
      if (!manifest) return;
      // Older daemons wrote the manifest before publishing its journal.
      // Authority has already verified that the original is unchanged.
      verifyStagedManifest(manifest, claim);
      marker = markerSchema.parse({
        version: 1, claim, settledRevision, files: { manifest: manifest.identity },
        ...(ext4Uuid === undefined ? {} : { ext4Uuid }),
      });
    }
    const queue = await openQueue(control);
    try { await publishMarker(queue, claimPaths(queue.anchored, claim.claimId).retirement, marker, boundary); }
    finally { await queue.handle.close(); }
  } finally {
    await control.handle.close();
  }
}

async function retireRecords(
  control: HeldDirectory, queue: HeldDirectory, files: ReturnType<typeof claimPaths>, marker: Marker, boundary?: RetirementBoundary,
  beforeRetire?: () => Promise<void>,
) {
  const markerPath = claimPaths(queue.anchored, marker.claim.claimId).retirement;
  const saved = await readRecoveryFile(markerPath, markerLimit);
  if (!saved || !isDeepStrictEqual(readMarker(saved, marker.claim.claimId), marker)) {
    throw new Error('Managed temp retirement marker changed before removal');
  }
  const check = async (member: Member) => {
    const file = await readRecoveryFile(files[member]);
    if (file && file.identity !== marker.files[member]) throw new Error(`Managed temp retirement ${member} was replaced`);
    return file !== undefined;
  };
  // Validate the full set before consuming any part of it, and keep the marker through the data fsync.
  for (const member of members) await check(member);
  await beforeRetire?.();
  for (const member of members) {
    await control.verify();
    await queue.verify();
    boundary?.('unlink', files[member]);
    if (await check(member)) {
      const expected = marker.files[member];
      if (expected === undefined) throw new Error('Unrecorded recovery file cannot retire');
      await unlinkRecoveryFile(files[member], expected);
    }
  }
  boundary?.('sync', files.directory);
  await control.handle.sync();
  await control.verify();
  await queue.verify();
  const current = await readRecoveryFile(markerPath, markerLimit);
  if (!current || current.identity !== saved.identity) throw new Error('Managed temp retirement marker was replaced');
  await unlinkRecoveryFile(markerPath, current.identity);
  await queue.handle.sync();
}

export interface ManagedTempRetirementReport {
  readonly retired: number;
  readonly faults: readonly { readonly scopeKey: string; readonly reason: string }[];
}

export async function reconcileManagedTempRetirement(
  authority: ManagedTempAuthority, storage: ManagedTempOwnership, binary: string, boundary?: RetirementBoundary,
): Promise<ManagedTempRetirementReport> {
  const directory = authority.stateDirectory;
  const daemon = await authority.daemonScope();
  const control = await openControl(directory);
  const faults: { scopeKey: string; reason: string }[] = [];
  let retired = 0;
  const unseal = (marker: Marker) => async () => {
    if (marker.apfs === undefined) return;
    const hash = marker.files.journal?.split(':').at(-1);
    if (!hash || !/^[a-f0-9]{64}$/.test(hash)) throw new Error('APFS retirement lacks its exact journal digest');
    await execute(binary, ['settle-apfs', marker.claim.scope.root, directory, hash], { env: {}, timeout: 30_000, maxBuffer: 1024 });
  };
  try {
    const queue = await openQueue(control);
    try {
      const visited = new Set<string>();
      const sweep = async (legacy: boolean) => {
        const source = legacy ? control : queue;
        const scope = { ...daemon, root: legacy ? directory : join(directory, 'sweep-retirement') };
        const volume = {
          device: String((await source.handle.stat({ bigint: true })).dev),
          mount: await managedTempMountId(source.handle.fd),
        };
        const page = await readManagedRootPage(directory, scope, volume, binary, pageSize,
          legacy ? 'retirement-legacy' : 'retirement-queue');
        for (const name of page.names) {
          const suffix = legacy ? '.json' : '.retire';
          if (!name.startsWith('sweep-removal-') || !name.endsWith(suffix)) continue;
          const id = name.slice('sweep-removal-'.length, -suffix.length);
          if (!cleanupIdPattern.test(id) || visited.has(id)) continue;
          visited.add(id);
          try {
            const files = claimPaths(control.anchored, id);
            const markerPath = claimPaths(queue.anchored, id).retirement;
            const markerFile = await readRecoveryFile(markerPath, markerLimit);
            if (markerFile) {
              if (legacy) continue; // Its independent queue cursor owns the retry.
              const marker = readMarker(markerFile, id);
              if (await storage.withVacatedCleanupClaim(marker.claim, marker.ext4Uuid, marker.settledRevision,
                () => retireRecords(control, queue, files, marker, boundary, unseal(marker)), marker.apfs)) retired++;
            } else if (legacy) {
              const journalFile = await readRecoveryFile(files.journal);
              if (!journalFile || !await readRecoveryFile(files.receipt, 256)) continue;
              const journal = journalFrom(journalFile, id);
              if (await storage.withVacatedCleanupClaim(journal.claim, journal.ext4Uuid, undefined, async revision => {
                const marker = await buildMarker(files, journalFile, revision, true);
                await publishMarker(queue, markerPath, marker, boundary);
                await retireRecords(control, queue, files, marker, boundary, unseal(marker));
              }, journal.apfs)) retired++;
            }
          } catch (error) {
            faults.push({ scopeKey: id.split('.')[0] ?? daemon.scopeKey, reason: error instanceof Error ? error.message : String(error) });
          }
        }
        await source.verify();
        await acknowledgeManagedRootPage(directory, scope, volume, page, binary);
      };
      await sweep(false);
      await sweep(true);
    } finally {
      await queue.handle.close();
    }
  } finally {
    await control.handle.close();
  }
  return { retired, faults };
}

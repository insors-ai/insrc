import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { managedExt4Uuid } from '../shared/managed-temp-ext4.js';
import { managedApfsBindingSchema } from '../shared/managed-temp-apfs.js';
import { darwinControlPath, managedTempNativeAt } from '../shared/managed-temp-native.js';
import { managedTempCleanupClaimSchema } from '../shared/managed-temp-ownership.js';
import type { ManagedTempCleanupClaim } from '../shared/managed-temp-ownership.js';

export const cleanupIdPattern = /^(?:[a-f0-9]{64}|daemon-[a-f0-9-]{36})\.[a-f0-9-]{36}$/;
const limit = 8 * 1024 * 1024;
export const recoveryDigest = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const hex = z.string().regex(/^[a-f0-9]{64}$/);
export const manifestSchema = z.object({
  version: z.literal(1),
  claim: managedTempCleanupClaimSchema,
  mount: z.string().regex(/^[1-9][0-9]*$/),
  fingerprint: hex,
  manifestHash: hex,
  ext4Uuid: z.string().regex(managedExt4Uuid).optional(),
  apfs: z.never().optional(),
}).strict();
export const batchSchema = manifestSchema.omit({ fingerprint: true, manifestHash: true }).extend({
  version: z.literal(2),
  ext4Uuid: z.string().regex(managedExt4Uuid),
});
export const apfsBatchSchema = batchSchema.extend({ version: z.literal(3), ext4Uuid: z.never().optional(), apfs: managedApfsBindingSchema });
export const apfsManifestSchema = manifestSchema.extend({ version: z.literal(4), ext4Uuid: z.never().optional(), apfs: managedApfsBindingSchema });
export const journalSchema = z.discriminatedUnion('version', [manifestSchema, batchSchema, apfsBatchSchema, apfsManifestSchema]);

export function claimPaths(directory: string, id: string) {
  if (!cleanupIdPattern.test(id)) throw new Error('Invalid managed temp removal claim identifier');
  const root = join(directory, `sweep-removal-${id}`);
  return {
    directory, journal: `${root}.json`, manifest: `${root}.manifest`, receipt: `${root}.receipt`,
    progress: `${root}.progress`, retirement: `${root}.retire`,
  };
}

export async function readRecoveryFile(path: string, maximum = limit) {
  const anchored = darwinControlPath(path);
  if (anchored !== undefined) {
    if (!Number.isSafeInteger(maximum) || maximum < 0 || maximum > limit) throw new Error('Invalid recovery file bound');
    const response = await managedTempNativeAt(['control-read', anchored.name, String(maximum)], anchored.fd);
    if (response.equals(Buffer.from('ABSENT\n'))) return undefined;
    const newline = response.indexOf(10);
    const match = /^CONTROL (\d+) (\d+) (-?\d+) (-?\d+) (\d+)$/.exec(response.subarray(0, newline).toString('ascii'));
    if (newline < 0 || !match || !match[1] || !match[2] || !match[3] || !match[5]
      || Number(match[5]) > maximum || response.length - newline - 1 !== Number(match[5])) {
      throw new Error('Invalid native recovery record observation');
    }
    const contents = response.subarray(newline + 1);
    return { contents, identity: [match[1], match[2], match[3], recoveryDigest(contents)].join(':') };
  }
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    .catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return undefined; throw error; });
  if (file === undefined) return undefined;
  try {
    const info = await file.stat({ bigint: true });
    if (!info.isFile() || info.uid !== BigInt(process.getuid?.() ?? -1) || (info.mode & 0o077n) !== 0n
      || info.nlink !== 1n || info.size > BigInt(maximum)) {
      throw new Error('Managed temp removal record is not a bounded private file');
    }
    const bytes = Buffer.alloc(Number(info.size) + 1);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    const named = await lstat(path, { bigint: true });
    if (BigInt(bytesRead) !== info.size || named.dev !== info.dev || named.ino !== info.ino
      || named.ctimeNs !== info.ctimeNs || named.mtimeNs !== info.mtimeNs || named.size !== info.size) {
      throw new Error('Managed temp removal record changed while reading');
    }
    const contents = bytes.subarray(0, bytesRead);
    return { contents, identity: [info.dev, info.ino, info.ctimeNs, recoveryDigest(contents)].join(':') };
  } finally {
    await file.close();
  }
}

/** Consume the exact observed member through its retained control-directory descriptor. */
export async function unlinkRecoveryFile(path: string, identity: string): Promise<void> {
  const anchored = darwinControlPath(path);
  if (anchored === undefined) { await unlink(path); return; }
  const match = /^(\d+):(\d+):(-?\d+):[a-f0-9]{64}$/.exec(identity);
  if (!match?.[1] || !match[2] || !match[3]) throw new Error('Invalid recovery retirement identity');
  await managedTempNativeAt(['control-unlink', anchored.name, match[1], match[2], match[3]], anchored.fd);
}

export async function readPrivate(path: string): Promise<Buffer | undefined> {
  return (await readRecoveryFile(path))?.contents;
}

export async function writeRecord(path: string, contents: string, directory: string): Promise<void> {
  if (Buffer.byteLength(contents) > limit) throw new Error('Managed temp removal record exceeds its limit');
  const file = await open(path, 'wx', 0o600);
  try { await file.writeFile(contents); await file.sync(); } finally { await file.close(); }
  const parent = await open(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try { await parent.sync(); } finally { await parent.close(); }
}

export async function readJournal(claim: ManagedTempCleanupClaim, paths: ReturnType<typeof claimPaths>) {
  const bytes = await readPrivate(paths.journal);
  if (bytes === undefined) return undefined;
  const journal = journalSchema.parse(JSON.parse(bytes.toString('utf8')));
  if (!isDeepStrictEqual(journal.claim, claim)) throw new Error('Managed temp removal journal belongs to a different claim');
  return { journal, hash: recoveryDigest(bytes) };
}

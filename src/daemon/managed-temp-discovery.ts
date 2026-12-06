import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { ManagedTempScope } from '../shared/managed-temp-authority.js';
import { currentManagedTempClock } from '../shared/managed-temp-ownership.js';
import type { ManagedTempVolumeSample } from './managed-temp-policy.js';

const execute = promisify(execFile);
const defaultBinary = fileURLToPath(new URL('../../out/bin/insrc-managed-temp-removal', import.meta.url));
const generation = z.string().max(320).regex(/^-?\d+(?::-?\d+){9}$/);
const encodedName = z.string().max(2046).regex(/^(?:[a-f0-9]{2})+$/);
const cursor = z.object({
  version: z.literal(1), boot: z.string().uuid(), generation,
  position: z.string().regex(/^(?:[1-9]\d{0,18}|apfs:(?:0|[1-9]\d{0,18}):(?:0|[1-9]\d{0,3}))$/), witness: encodedName,
  partial: z.boolean().optional(),
}).strict();
const scopeKey = z.string().regex(/^(?:[a-f0-9]{64}|daemon-[a-f0-9-]{36})$/);
const stateLimit = 4096;
const pageLimit = 4096;
type Cursor = z.infer<typeof cursor>;
type Volume = Pick<ManagedTempVolumeSample, 'device' | 'mount'>;
type CursorMode = 'payload' | 'retirement-queue' | 'retirement-legacy';

export interface ManagedRootPage {
  readonly names: string[];
  readonly generation: string;
  readonly boot: string;
  readonly next: Cursor | undefined;
  readonly complete: boolean;
  readonly discarded: boolean;
  readonly priorPartial: boolean;
  readonly unsupportedCursor: boolean;
  readonly skippedNames: number;
  readonly mode: CursorMode;
}

function recordPath(directory: string, scope: ManagedTempScope, mode: CursorMode): string {
  const key = scopeKey.parse(scope.kind === 'project' ? scope.projectKey : scope.scopeKey);
  return join(directory, mode === 'payload' ? `sweep-discovery-${key}.json` : `sweep-${mode}-${key}.json`);
}

async function readCursor(path: string): Promise<Cursor | 'invalid' | undefined> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    .catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return undefined; throw error; });
  if (file === undefined) return undefined;
  try {
    const info = await file.stat();
    if (!info.isFile() || info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0 || info.nlink !== 1) {
      throw new Error('Managed temp discovery cursor is not a private file');
    }
    if (info.size > stateLimit) return 'invalid';
    const bytes = Buffer.alloc(info.size + 1);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== info.size) throw new Error('Managed temp discovery cursor changed during read');
    try { return cursor.parse(JSON.parse(bytes.subarray(0, bytesRead).toString('utf8'))); }
    catch { return 'invalid'; }
  } finally {
    await file.close();
  }
}

/** The cursor and its look-ahead entry are routing hints. Authority still evaluates every candidate. */
export async function readManagedRootPage(
  directory: string, scope: ManagedTempScope, volume: Volume, binary = defaultBinary, pageSize = pageLimit,
  mode: CursorMode = 'payload',
): Promise<ManagedRootPage> {
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > pageLimit) throw new RangeError('Invalid managed temp page size');
  const boot = currentManagedTempClock().boot;
  const saved = await readCursor(recordPath(directory, scope, mode));
  const prior = saved !== 'invalid' && saved?.boot === boot ? saved : undefined;
  let discarded = saved !== undefined && prior === undefined;
  const read = (position?: Cursor) => execute(binary, [
    mode === 'payload' ? 'root-page' : 'retirement-page', scope.root, volume.device, volume.mount,
    position?.generation ?? '-', position?.position ?? '-', position?.witness ?? '-',
    ...(pageSize === pageLimit ? [] : [String(pageSize)]),
  ], { env: {}, timeout: 10_000, maxBuffer: 9 * 1024 * 1024 });
  const { stdout } = await read(prior).catch((error: { code?: number | string }) => {
    if (prior === undefined || error.code !== 22) throw error;
    discarded = true;
    return read();
  });
  const lines = stdout.trimEnd().split('\n');
  const verified = generation.parse(lines.shift());
  const end = lines.pop();
  if (lines.length > pageSize || end === undefined) throw new Error('Managed temp discovery exceeded its page bound');
  const names: string[] = [];
  let skippedNames = 0;
  for (const line of lines) {
    const bytes = Buffer.from(encodedName.parse(line), 'hex');
    const name = bytes.toString('utf8');
    if (!Buffer.from(name).equals(bytes) || name.includes('\\') || name.includes('/') || name.includes('\0')
      || name === '.' || name === '..') skippedNames++;
    else names.push(process.platform === 'darwin' ? name.normalize('NFC') : name);
  }
  let next: Cursor | undefined;
  if (end !== 'END' && end !== 'LIMIT') {
    const [tag, position, witness, extra] = end.split(' ');
    if (tag !== 'NEXT' || extra !== undefined || lines.length !== pageSize) {
      throw new Error('Invalid managed temp discovery continuation');
    }
    next = cursor.parse({ version: 1, boot, generation: verified, position, witness });
  }
  return {
    names, generation: verified, boot, next, complete: end === 'END', discarded,
    priorPartial: !discarded && prior?.partial === true, unsupportedCursor: end === 'LIMIT', skippedNames, mode,
  };
}

/** Persist only after the caller has handled the page and synced its pressure observations. */
export async function acknowledgeManagedRootPage(
  directory: string, scope: ManagedTempScope, volume: Volume, page: ManagedRootPage, binary = defaultBinary, partial = false,
): Promise<boolean> {
  const target = recordPath(directory, scope, page.mode);
  const result = await execute(binary, [page.mode === 'payload' ? 'root-generation' : 'root-identity', scope.root, volume.device, volume.mount],
    { env: {}, timeout: 1000, maxBuffer: 1024 }).catch((error: { code?: number | string }) => {
    if (error.code === 4) return undefined;
    throw error;
  });
  if (result === undefined) return false;
  const { stdout } = result;
  if (page.boot !== currentManagedTempClock().boot || page.generation !== stdout.trimEnd()) return false;
  const parent = await open(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    if (page.next === undefined) {
      try { await unlink(target); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return true; throw error; }
    } else {
      const staging = join(directory, `.sweep-discovery-${randomUUID()}`);
      const file = await open(staging, 'wx', 0o600);
      try {
        try {
          await file.writeFile(JSON.stringify({ ...page.next, partial: page.priorPartial || partial }));
          await file.sync();
        } finally { await file.close(); }
        await rename(staging, target);
      } finally {
        await unlink(staging).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
      }
    }
    await parent.sync();
    return true;
  } finally {
    await parent.close();
  }
}

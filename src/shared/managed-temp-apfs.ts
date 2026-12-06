import { execFile } from 'node:child_process';
import { isDeepStrictEqual, promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { basename } from 'node:path';
import { z } from 'zod';

const execute = promisify(execFile);
const binary = fileURLToPath(new URL('../../out/bin/insrc-managed-temp-removal', import.meta.url));
const uuid = z.string().regex(/^(?!00000000-0000-0000-0000-000000000000$)[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i)
  .transform(value => value.toLowerCase());
const bytes = z.number().int().nonnegative().safe();
const volumeSchema = z.object({
  APFSVolumeUUID: uuid, DeviceIdentifier: z.string().regex(/^disk\d+s\d+$/),
  CapacityInUse: bytes, CapacityQuota: bytes, CapacityReserve: bytes,
});
const containerSchema = z.object({
  APFSContainerUUID: uuid, CapacityCeiling: bytes.positive(), CapacityFree: bytes,
  Volumes: z.array(volumeSchema),
});
const catalogSchema = z.object({ Containers: z.array(z.unknown()) });

export const managedApfsBindingSchema = z.object({
  volumeUuid: uuid, containerUuid: uuid, quota: z.string()
    .refine(value => /^[1-9]\d{0,15}$/.test(value) && BigInt(value) <= BigInt(Number.MAX_SAFE_INTEGER)),
}).strict();
export type ManagedApfsBinding = z.infer<typeof managedApfsBindingSchema>;

export interface ManagedApfsRoot {
  readonly volumeUuid: string;
  readonly device: string;
  readonly inode: string;
  readonly mount: string;
  readonly source: string;
  readonly mountpoint: string;
  readonly readOnly: boolean;
  readonly caseSensitive: boolean;
}

/** Decode only the bounded, versioned native observation; this is never an admission grant. */
export function parseManagedApfsRoot(output: string): ManagedApfsRoot {
  const newline = output.indexOf('\n');
  const fields = output.slice(0, newline).split(' ');
  const [source, mountpoint, end, ...rest] = output.slice(newline + 1).split('\0');
  if (newline < 0 || fields.length !== 12 || fields[0] !== 'APFS2'
    || fields.slice(2).some(value => !/^\d+$/.test(value))
    || !source || !/^\/dev\/disk\d+s\d+$/.test(source) || !mountpoint?.startsWith('/') || end !== '' || rest.length !== 0) {
    throw new Error('Invalid APFS native observation');
  }
  const values = fields.slice(2).map(value => BigInt(value));
  const [device, inode, first, second, flags, blockSize, blocks, free, available, caseSensitive] = values;
  if (device === undefined || inode === undefined || first === undefined || second === undefined || flags === undefined
    || blockSize === undefined || blocks === undefined || free === undefined || available === undefined
    || inode === 0n || first > 0xffffffffn || second > 0xffffffffn || flags > 0xffffffffn
    || blockSize === 0n || blocks === 0n || free > blocks || available > free
    || (caseSensitive !== 0n && caseSensitive !== 1n)) throw new Error('Invalid APFS native counters');
  const mount = (first << 32n) | second;
  if (mount === 0n) throw new Error('APFS mount identity is unavailable');
  return {
    volumeUuid: uuid.parse(fields[1]), device: String(device), inode: String(inode), mount: String(mount),
    source, mountpoint, readOnly: (flags & 1n) !== 0n, caseSensitive: caseSensitive === 1n,
  };
}

export async function readManagedApfsRoot(root: string, dedicated = true): Promise<ManagedApfsRoot> {
  if (process.platform !== 'darwin') throw new Error('Managed temp APFS observation requires macOS');
  const { stdout } = await execute(binary, [dedicated ? 'probe-apfs' : 'inspect-apfs', root],
    { env: {}, maxBuffer: 16 * 1024, timeout: 2000 });
  const result = parseManagedApfsRoot(stdout);
  if (dedicated && (result.mountpoint !== root || !result.caseSensitive)) {
    throw new Error('Managed APFS scope is not an independent case-sensitive volume root');
  }
  return result;
}

/** Authenticated broker observation, not a mutation grant. A pending busy seal
 * may still have its public mount; a completed seal must name its private view. */
export function parseManagedApfsScope(output: string, root: string, uid: number) {
  const newline = output.indexOf('\n');
  const match = /^SCOPE1 ([01]) ([01])$/.exec(output.slice(0, newline));
  const key = basename(root);
  if (!match || newline < 0 || !Number.isSafeInteger(uid) || uid <= 0 || uid >= 0xffffffff
    || !/^(?:[a-f0-9]{64}|daemon-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(key)) {
    throw new Error('Invalid managed APFS broker observation');
  }
  const identity = parseManagedApfsRoot(output.slice(newline + 1));
  const sealed = match[1] === '1';
  const privateMount = `/private/var/run/insrc/private/${uid}-${key}`;
  if (!identity.caseSensitive || identity.readOnly
    || (identity.mountpoint !== root && (!sealed || identity.mountpoint !== privateMount))) {
    throw new Error('Managed APFS broker returned an unrelated or unsupported volume');
  }
  return { ...identity, sealed, mutationQualified: match[2] === '1' };
}

export async function readManagedApfsScope(root: string, state: string) {
  if (process.platform !== 'darwin') throw new Error('Dedicated managed APFS scopes require macOS');
  const read = async () => {
    const { stdout } = await execute(binary, ['scope-apfs', root, state], { env: {}, maxBuffer: 16 * 1024, timeout: 2000 });
    return parseManagedApfsScope(stdout, root, process.getuid?.() ?? -1);
  };
  const before = await read();
  const capacity = managedApfsCapacity(before, await readApfsCatalog(), await read());
  const binding = managedApfsBindingSchema.parse({ volumeUuid: before.volumeUuid,
    containerUuid: capacity.containerUuid, quota: String(capacity.quota) });
  return { ...before, binding };
}

/** Metadata only: every path component is opened relative to a retained root. */
export async function readManagedApfsTarget(
  root: string, identity: { readonly device: string; readonly inode: string }, target: string,
): Promise<{ device: string; inode: string; changeNs: string; type: 'directory' | 'file' } | undefined> {
  if (process.platform !== 'darwin') throw new Error('Managed APFS target observation requires macOS');
  if (target !== target.normalize('NFC') || Buffer.byteLength(target) >= 4096 || target.split('/').length > 33
    || target.split('/').some(part => !part || part === '.' || part === '..' || part.includes('\\') || part.includes('\0'))) {
    throw new Error('Invalid or noncanonical managed APFS target');
  }
  const { stdout } = await execute(binary, ['target-apfs', root, identity.device, identity.inode, target],
    { env: {}, timeout: 2000, maxBuffer: 1024 });
  if (stdout === 'ABSENT\n') return undefined;
  const match = /^TARGET (\d+) (\d+) (-?\d+) (directory|file)\n$/.exec(stdout);
  if (!match?.[1] || !match[2] || !match[3] || (match[4] !== 'directory' && match[4] !== 'file')
    || match[1] !== identity.device) throw new Error('Invalid native APFS target observation');
  return { device: match[1], inode: match[2], changeNs: match[3], type: match[4] };
}

export interface ManagedApfsTreeEntry {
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

function treePath(encoded: string): string {
  if (encoded === '-') return '';
  if (!/^(?:[a-f0-9]{2})+$/.test(encoded) || encoded.length > 8190) throw new Error('Invalid APFS tree name');
  const bytes = Buffer.from(encoded, 'hex'), path = bytes.toString('utf8');
  if (!Buffer.from(path).equals(bytes) || path.split('/').some(part => !part || part === '.' || part === '..'
    || part.includes('\\') || part.includes('\0'))) throw new Error('Invalid APFS tree path');
  return path;
}

/** Native observations carry no authority. Reject an incomplete or malformed frame. */
export function parseManagedApfsTree(output: string, maximum: number) {
  if (!Number.isSafeInteger(maximum) || maximum < 1 || maximum > 4096 || !output.endsWith('\n')
    || Buffer.byteLength(output) > 9 * 1024 * 1024) throw new Error('Invalid APFS tree bound');
  const lines = output.slice(0, -1).split('\n');
  if (lines.shift() !== 'TREE1') throw new Error('Invalid APFS tree protocol');
  const end = lines.pop();
  if (!end || (end !== 'END' && !end.startsWith('BOUND ')) || lines.length === 0 || lines.length > maximum) {
    throw new Error('Invalid APFS tree completion');
  }
  const entries: ManagedApfsTreeEntry[] = [];
  const names = new Map<string, 'directory' | 'file'>();
  for (const line of lines) {
    const fields = line.split(' ');
    const [device, inode, changeNs, modifiedNs, size, blocks, links, mode, type, encoded] = fields;
    if (fields.length !== 10 || !device || !inode || !changeNs || !modifiedNs || !size || !blocks || !links || !mode || !encoded
      || !/^\d+ \d+ -?\d+ -?\d+ \d+ \d+ [1-9]\d* \d+$/.test(fields.slice(0, 8).join(' '))
      || (type !== 'directory' && type !== 'file') || BigInt(inode) === 0n
      || [changeNs, modifiedNs].some(value => BigInt(value) < -(1n << 63n) || BigInt(value) >= (1n << 63n))
      || [device, inode, size, blocks, links].some(value => BigInt(value) >= (1n << 64n))
      || BigInt(mode) > 0xffffffffn || (BigInt(mode) & 0o170000n) !== (type === 'directory' ? 0o040000n : 0o100000n)
      || (type === 'file' && links !== '1')) throw new Error('Invalid APFS tree metadata');
    const path = treePath(encoded);
    if (names.has(path) || (entries.length === 0) !== (path === '')) throw new Error('Ambiguous APFS tree observation');
    const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    if (path && names.get(parent) !== 'directory') throw new Error('APFS tree parent is missing');
    names.set(path, type);
    entries.push({ path, device, inode, changeNs, modifiedNs, size, blocks, links, mode, type });
  }
  const hint = end === 'END' ? undefined : treePath(end.slice(6));
  return { entries, complete: end === 'END', hint };
}

export async function readManagedApfsTree(
  root: string, identity: { readonly device: string; readonly inode: string }, mount: string, target: string, maximum: number,
) {
  if (process.platform !== 'darwin') throw new Error('Managed APFS subtree observation requires macOS');
  const { stdout } = await execute(binary, ['tree-apfs', root, identity.device, identity.inode, mount, target, String(maximum)],
    { env: {}, timeout: 10_000, maxBuffer: 9 * 1024 * 1024 });
  return parseManagedApfsTree(stdout, maximum);
}

/** Routing hints for oversized unregistered trees; no hint grants eligibility. */
export async function readManagedApfsChildren(
  root: string, identity: { readonly device: string; readonly inode: string }, mount: string,
  target: string, offset: number, maximum: number,
) {
  if (process.platform !== 'darwin') throw new Error('Managed APFS child observation requires macOS');
  if (!Number.isInteger(offset) || offset < 0 || offset > 4096 || !Number.isInteger(maximum) || maximum < 1 || maximum > 256) {
    throw new Error('Invalid APFS child observation bound');
  }
  const { stdout } = await execute(binary, ['children-apfs', root, identity.device, identity.inode, mount, target,
    String(offset), String(maximum)], { env: {}, timeout: 10_000, maxBuffer: 1024 * 1024 });
  if (!stdout.endsWith('\n')) throw new Error('Incomplete APFS child observation');
  const lines = stdout.slice(0, -1).split('\n');
  const header = /^CHILDREN1 (\d+) ([1-9]\d*) (-?\d+)$/.exec(lines.shift() ?? '');
  const end = /^(END|MORE|LIMIT) (\d+)$/.exec(lines.pop() ?? '');
  if (!header?.[1] || !header[2] || !header[3] || !end?.[1] || !end[2] || lines.length > maximum) {
    throw new Error('Invalid APFS child observation');
  }
  const examined = Number(end[2]);
  if (!Number.isSafeInteger(examined) || examined < lines.length || examined > 4096
    || (end[1] === 'MORE' && (examined >= 4096 || lines.length !== maximum))
    || (end[1] === 'LIMIT' && examined !== 4096)) throw new Error('Invalid APFS child continuation');
  const names = lines.map(line => {
    const name = treePath(line);
    if (!name || name.includes('/')) throw new Error('Invalid APFS child name');
    return name.normalize('NFC');
  });
  return { identity: { device: header[1], inode: header[2], changeNs: header[3], type: 'directory' as const },
    names: [...new Set(names)], examined, more: end[1] !== 'END' };
}

/** Bind capacity to the same native volume on both sides of the telemetry read. */
export function managedApfsCapacity(before: ManagedApfsRoot, telemetry: unknown, after: ManagedApfsRoot) {
  if (!isDeepStrictEqual(before, after)) throw new Error('APFS volume identity changed during sampling');
  const catalog = catalogSchema.parse(telemetry);
  const matches: unknown[] = [];
  for (const candidate of catalog.Containers) {
    const listing = z.object({ Volumes: z.array(z.unknown()) }).safeParse(candidate);
    if (!listing.success) continue;
    for (const candidateVolume of listing.data.Volumes) {
      const identifier = z.object({ APFSVolumeUUID: z.string() }).safeParse(candidateVolume);
      if (identifier.success && identifier.data.APFSVolumeUUID.toLowerCase() === before.volumeUuid) matches.push(candidate);
    }
  }
  if (matches.length !== 1) throw new Error('APFS capacity cannot identify exactly one bound volume');
  const container = containerSchema.parse(matches[0]);
  const volume = container.Volumes.find(candidate => candidate.APFSVolumeUUID === before.volumeUuid);
  if (!volume || '/dev/' + volume.DeviceIdentifier !== before.source) throw new Error('APFS capacity volume was substituted');
  const used = BigInt(volume.CapacityInUse), free = BigInt(container.CapacityFree);
  const ceiling = BigInt(container.CapacityCeiling), quota = BigInt(volume.CapacityQuota);
  if (free > ceiling || used + free > ceiling) throw new Error('Invalid APFS container capacity');
  // Capacity promised to a sibling volume cannot be spent by this scope.
  const reserved = container.Volumes.filter(item => item !== volume).reduce((sum, item) => {
    const unused = BigInt(item.CapacityReserve) - BigInt(item.CapacityInUse);
    return sum + (unused > 0n ? unused : 0n);
  }, 0n);
  const sharedAvailable = free > reserved ? free - reserved : 0n;
  const quotaAvailable = quota === 0n ? sharedAvailable : quota > used ? quota - used : 0n;
  const available = sharedAvailable < quotaAvailable ? sharedAvailable : quotaAvailable;
  // A small scope can be unable to grow in an exhausted container even while
  // its own used/(used+free) ratio is low. Evaluate both allocation constraints.
  let pressureUsed = ceiling - free;
  let pressureCapacity = pressureUsed + sharedAvailable;
  let pressureBasis: 'container' | 'quota' = 'container';
  const quotaUsed = used < quota ? used : quota;
  if (quota > 0n && quotaUsed * pressureCapacity > pressureUsed * quota) {
    pressureUsed = quotaUsed;
    pressureCapacity = quota;
    pressureBasis = 'quota';
  }
  return { volumeUuid: volume.APFSVolumeUUID, containerUuid: container.APFSContainerUUID, used, available, quota,
    containerFree: free, containerCapacity: ceiling, pressureUsed, pressureCapacity, pressureBasis };
}

export async function sampleManagedApfsCapacity(root: string, identity?: { readonly device: string; readonly inode: string }) {
  const before = await readManagedApfsRoot(root, false);
  if (identity !== undefined && (before.device !== identity.device || before.inode !== identity.inode)) {
    throw new Error('Managed APFS root changed before sampling');
  }
  const capacity = managedApfsCapacity(before, await readApfsCatalog(), await readManagedApfsRoot(root, false));
  return { ...capacity, device: before.device, mount: before.mount };
}

async function readApfsCatalog(): Promise<unknown> {
  const { stdout: plist } = await execute('/usr/sbin/diskutil', ['apfs', 'list', '-plist'],
    { env: {}, maxBuffer: 1024 * 1024, timeout: 5000 });
  const json = await new Promise<string>((resolve, reject) => {
    const converter = execFile('/usr/bin/plutil', ['-convert', 'json', '-o', '-', '-'],
      { env: {}, maxBuffer: 1024 * 1024, timeout: 5000 }, (error, stdout) => error ? reject(error) : resolve(stdout));
    converter.stdin?.on('error', () => {});
    converter.stdin?.end(plist);
  });
  return JSON.parse(json);
}

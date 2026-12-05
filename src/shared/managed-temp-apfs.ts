import { execFile } from 'node:child_process';
import { isDeepStrictEqual, promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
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

export interface ManagedApfsRoot {
  readonly volumeUuid: string;
  readonly device: string;
  readonly inode: string;
  readonly mount: string;
  readonly source: string;
  readonly mountpoint: string;
  readonly readOnly: boolean;
}

/** Decode only the bounded, versioned native observation; this is never an admission grant. */
export function parseManagedApfsRoot(output: string): ManagedApfsRoot {
  const newline = output.indexOf('\n');
  const fields = output.slice(0, newline).split(' ');
  const [source, mountpoint, end, ...rest] = output.slice(newline + 1).split('\0');
  if (newline < 0 || fields.length !== 11 || fields[0] !== 'APFS1'
    || fields.slice(2).some(value => !/^\d+$/.test(value))
    || !source || !/^\/dev\/disk\d+s\d+$/.test(source) || !mountpoint?.startsWith('/') || end !== '' || rest.length !== 0) {
    throw new Error('Invalid APFS native observation');
  }
  const values = fields.slice(2).map(value => BigInt(value));
  const [device, inode, first, second, flags, blockSize, blocks, free, available] = values;
  if (device === undefined || inode === undefined || first === undefined || second === undefined || flags === undefined
    || blockSize === undefined || blocks === undefined || free === undefined || available === undefined
    || inode === 0n || first > 0xffffffffn || second > 0xffffffffn || flags > 0xffffffffn
    || blockSize === 0n || blocks === 0n || free > blocks || available > free) throw new Error('Invalid APFS native counters');
  const mount = (first << 32n) | second;
  if (mount === 0n) throw new Error('APFS mount identity is unavailable');
  return {
    volumeUuid: uuid.parse(fields[1]), device: String(device), inode: String(inode), mount: String(mount),
    source, mountpoint, readOnly: (flags & 1n) !== 0n,
  };
}

export async function readManagedApfsRoot(root: string, dedicated = true): Promise<ManagedApfsRoot> {
  if (process.platform !== 'darwin') throw new Error('Managed temp APFS observation requires macOS');
  const { stdout } = await execute(binary, [dedicated ? 'probe-apfs' : 'inspect-apfs', root],
    { env: {}, maxBuffer: 16 * 1024, timeout: 2000 });
  const result = parseManagedApfsRoot(stdout);
  if (dedicated && result.mountpoint !== root) throw new Error('Managed APFS scope is not an independent volume root');
  return result;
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
  const { stdout: plist } = await execute('/usr/sbin/diskutil', ['apfs', 'list', '-plist'],
    { env: {}, maxBuffer: 1024 * 1024, timeout: 5000 });
  const json = await new Promise<string>((resolve, reject) => {
    const converter = execFile('/usr/bin/plutil', ['-convert', 'json', '-o', '-', '-'],
      { env: {}, maxBuffer: 1024 * 1024, timeout: 5000 }, (error, stdout) => error ? reject(error) : resolve(stdout));
    converter.stdin?.on('error', () => {});
    converter.stdin?.end(plist);
  });
  const capacity = managedApfsCapacity(before, JSON.parse(json), await readManagedApfsRoot(root, false));
  return { ...capacity, device: before.device, mount: before.mount };
}

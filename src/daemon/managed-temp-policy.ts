import { constants } from 'node:fs';
import { open, readFile, statfs } from 'node:fs/promises';
import type { ManagedTempScope } from '../shared/managed-temp-authority.js';
import { sampleManagedApfsCapacity } from '../shared/managed-temp-apfs.js';
import { managedTempNativeAt } from '../shared/managed-temp-native.js';
import { managedTempInactiveElapsed } from '../shared/managed-temp-ownership.js';
import type { EligibilityObservation, ManagedTempOwnership, TempClass, TempInactivityAnchor } from '../shared/managed-temp-ownership.js';

const hour = 3_600_000;
const day = 24 * hour;
const maxTimerMs = 2_147_483_647;

export interface ManagedTempSweepPolicy {
  readonly intervalMs: number;
  readonly retentionMs: Readonly<Record<TempClass, number>>;
}

export type ManagedTempSweepMode = 'normal' | 'pressure';

export function managedTempSweepPolicy(env: NodeJS.ProcessEnv = process.env): ManagedTempSweepPolicy {
  const millis = (key: string, fallback: number, max = Number.MAX_SAFE_INTEGER) => {
    const raw = env[key];
    if (raw === undefined) return fallback;
    const value = Number(raw);
    if (!/^[0-9]+$/.test(raw) || !Number.isSafeInteger(value) || value <= 0 || value > max) {
      throw new RangeError(`${key} must be a positive integer up to ${max} milliseconds`);
    }
    return value;
  };
  return {
    intervalMs: millis('INSRC_MANAGED_TEMP_SWEEP_INTERVAL_MS', hour, maxTimerMs),
    retentionMs: {
      scratch: millis('INSRC_MANAGED_TEMP_SCRATCH_RETENTION_MS', hour),
      cache: millis('INSRC_MANAGED_TEMP_CACHE_RETENTION_MS', day),
      evidence: millis('INSRC_MANAGED_TEMP_EVIDENCE_RETENTION_MS', 7 * day),
    },
  };
}

interface VolumeCounters {
  readonly blocks: bigint;
  readonly bfree: bigint;
  readonly bavail: bigint;
}

export interface ManagedTempVolumeSample {
  readonly device: string;
  readonly mount: string;
  readonly mode: ManagedTempSweepMode;
  readonly usedPct: number;
}

/** Match usable filesystem capacity, excluding blocks reserved from ordinary writers. */
export function managedTempVolumeUsage({ blocks, bfree, bavail }: VolumeCounters): Pick<ManagedTempVolumeSample, 'mode' | 'usedPct'> {
  if (blocks <= 0n || bfree < 0n || bfree > blocks || bavail < 0n || bavail > bfree) {
    throw new RangeError('Invalid managed temp filesystem block counts');
  }
  const used = blocks - bfree;
  const capacity = used + bavail;
  if (capacity === 0n) throw new RangeError('Managed temp filesystem has no usable capacity');
  const usedPct = Number(used) / Number(capacity) * 100;
  if (!Number.isFinite(usedPct)) throw new RangeError('Invalid managed temp filesystem usage');
  return { usedPct, mode: used * 100n > capacity * 85n ? 'pressure' : 'normal' };
}

export async function sampleManagedTempVolume(
  scope: ManagedTempScope, rootIdentity?: { readonly device: string; readonly inode: string },
): Promise<ManagedTempVolumeSample> {
  if (process.platform === 'darwin') {
    const { device, mount, available, pressureUsed, pressureCapacity } = await sampleManagedApfsCapacity(scope.root, rootIdentity);
    const usage = available === 0n ? { mode: 'pressure' as const, usedPct: 100 }
      : managedTempVolumeUsage({ blocks: pressureCapacity, bfree: pressureCapacity - pressureUsed,
        bavail: pressureCapacity - pressureUsed });
    return { device, mount, ...usage };
  }
  const root = await open(scope.root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const info = await root.stat({ bigint: true });
    const device = String(info.dev);
    if (rootIdentity !== undefined && (device !== rootIdentity.device || String(info.ino) !== rootIdentity.inode)) {
      throw new Error('Managed temp volume root changed before sampling');
    }
    // Query the held directory so a pathname replacement cannot redirect statfs.
    const mount = await managedTempMountId(root.fd);
    const stats = await statfs(`/proc/self/fd/${root.fd}`, { bigint: true });
    return { device, mount, ...managedTempVolumeUsage(stats) };
  } finally {
    await root.close();
  }
}

export async function managedTempMountId(fd: number): Promise<string> {
  if (process.platform === 'darwin') {
    const response = await managedTempNativeAt(['mount-id'], fd);
    const mount = /^([1-9]\d*)\n$/.exec(response.toString('ascii'))?.[1];
    if (mount === undefined) throw new Error('Darwin mount identity is unavailable');
    return mount;
  }
  const fdInfo = await readFile(`/proc/self/fdinfo/${fd}`, 'utf8');
  const mount = /^mnt_id:[ \t]+([1-9][0-9]*)$/m.exec(fdInfo)?.[1];
  if (mount === undefined) throw new Error('Managed temp volume mount identity is unavailable');
  return mount;
}

type MountIdentity = Pick<ManagedTempVolumeSample, 'device' | 'mount'>;

export function sameManagedTempVolume(before: MountIdentity, after: MountIdentity): boolean {
  return before.device === after.device && before.mount === after.mount;
}

export async function prepareManagedTempSweepScope(
  storage: Pick<ManagedTempOwnership, 'observeInactivity'>,
  scope: ManagedTempScope,
  sample: (scope: ManagedTempScope) => Promise<ManagedTempVolumeSample> = sampleManagedTempVolume,
): Promise<ManagedTempVolumeSample> {
  const volume = await sample(scope);
  await storage.observeInactivity(scope);
  return volume;
}

export function managedTempSweepEligibility(
  observation: EligibilityObservation, mode: ManagedTempSweepMode, now: TempInactivityAnchor, policy: ManagedTempSweepPolicy,
): 'registered' | 'needs-stability' | 'skip' {
  if (observation.kind === 'uncertain') return 'skip';
  if (observation.kind === 'proven-absent') return mode === 'pressure' ? 'needs-stability' : 'skip';
  if (observation.protectedEntry || observation.retentionAnchor === null) return 'skip';
  const elapsed = managedTempInactiveElapsed(observation.retentionAnchor, now);
  return elapsed !== undefined && elapsed >= policy.retentionMs[observation.retentionClass] ? 'registered' : 'skip';
}

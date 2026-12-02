/** Private per-installation discovery written only by the admitted data owner. */
import { randomUUID } from 'node:crypto';
import { fsyncSync, lstatSync, openSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { InstallerError } from './contracts.js';
import type { InstallationLocation } from './contracts.js';
import { readPrivateControlRecord } from './controller-store.js';
import type { DaemonDataLease } from './daemon-data-lease.js';
import { flushDirectory } from './durability.js';
import { parseLaunchAdmission, parseReadyEvidence } from './lifecycle-evidence.js';
import { assertPrivateLifecycleRoot } from './lifecycle-root.js';
import { closeOwnedDescriptor } from './owned-file.js';
import type { LaunchAdmission, ReadyEvidence } from './peer-contracts.js';
import { canonicalJson } from './release-descriptor.js';

export interface DaemonIdentityRecord {
  schemaVersion: 1;
  admission: LaunchAdmission;
  ready: ReadyEvidence;
  socket: { device: string; inode: string };
}
const unavailable = () => new InstallerError('lifecycle-identity-unavailable', 'Selected daemon identity or socket ownership is uncertain');
const recordName = (location: InstallationLocation) => join(location.home, 'install', 'daemon-identity.json');

function socketIdentity(location: InstallationLocation): DaemonIdentityRecord['socket'] {
  if (location.daemonEndpoint.kind !== 'unix') throw unavailable();
  const info = lstatSync(location.daemonEndpoint.address, { bigint: true });
  if (!info.isSocket() || info.uid !== BigInt(process.getuid?.() ?? -1) || (info.mode & 0o777n) !== 0o600n) throw unavailable();
  return { device: info.dev.toString(), inode: info.ino.toString() };
}

export function publishDaemonIdentity(location: InstallationLocation, admission: LaunchAdmission,
  ready: ReadyEvidence, lease: DaemonDataLease): void {
  lease.assertHeldFor(location);
  const record: DaemonIdentityRecord = { schemaVersion: 1, admission: parseLaunchAdmission(admission, location, admission),
    ready: parseReadyEvidence(ready, location, admission), socket: socketIdentity(location) };
  const path = recordName(location), temp = path + '.' + randomUUID();
  const fd = openSync(temp, 'wx', 0o600);
  try { writeFileSync(fd, canonicalJson(record)); fsyncSync(fd); }
  finally { closeOwnedDescriptor(fd); }
  lease.assertHeldFor(location);
  renameSync(temp, path);
  flushDirectory(join(location.home, 'install'));
  lease.assertHeldFor(location);
}

export function readDaemonIdentity(location: InstallationLocation): DaemonIdentityRecord | undefined {
  assertPrivateLifecycleRoot(location);
  let input: unknown;
  try { input = readPrivateControlRecord(recordName(location)); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  if (!input || typeof input !== 'object' || Object.keys(input).sort().join(',') !== 'admission,ready,schemaVersion,socket') throw unavailable();
  const frame = input as DaemonIdentityRecord;
  if (frame.schemaVersion !== 1 || !frame.socket || Object.keys(frame.socket).sort().join(',') !== 'device,inode'
    || typeof frame.socket.device !== 'string' || typeof frame.socket.inode !== 'string'
    || !/^\d{1,21}$/.test(frame.socket.device) || !/^\d{1,21}$/.test(frame.socket.inode)) throw unavailable();
  const admission = parseLaunchAdmission(frame.admission, location, frame.admission);
  return { schemaVersion: 1, admission, ready: parseReadyEvidence(frame.ready, location, admission), socket: frame.socket };
}

/** An inspector may compare the retained endpoint anchor without removing it. */
export function daemonSocketMatch(location: InstallationLocation, record: DaemonIdentityRecord): 'exact' | 'absent' | 'different' {
  try {
    const current = socketIdentity(location);
    return current.device === record.socket.device && current.inode === record.socket.inode ? 'exact' : 'different';
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'absent' : 'different';
  }
}

/** Caller holds the manager operation lock and has exact wrapper exit and
 * released lease evidence. Only the departed actor's captured inode is removed. */
export function removeExitedSocket(location: InstallationLocation, record: DaemonIdentityRecord): void {
  assertPrivateLifecycleRoot(location);
  let current: DaemonIdentityRecord['socket'];
  try { current = socketIdentity(location); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  if (current.device !== record.socket.device || current.inode !== record.socket.inode) throw unavailable();
  unlinkSync(location.daemonEndpoint.address);
}

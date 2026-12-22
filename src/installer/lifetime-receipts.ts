/** Wrapper-owned, immutable exit evidence. These records carry no hook verdict. */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { constants, fchmodSync, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { InstallerError, MAX_CONTROL_BYTES } from './contracts.js';
import type { InstallationLocation } from './contracts.js';
import { flushParents } from './durability.js';
import { migrationReceiptPath, parseLaunchAdmission, parseMigrationExitReceipt, parseShutdownCompletion } from './lifecycle-evidence.js';
import { assertPrivateLifecycleRoot } from './lifecycle-root.js';
import { assertRelativeFile, assertToken } from './location.js';
import { controlBinding } from './native.js';
import { closeOwnedDescriptor } from './owned-file.js';
import type { LaunchAdmission, MigrationExitReceipt, MigrationExitReceiptIdentity, ShutdownCompletion, ShutdownRequest } from './peer-contracts.js';
import type { ChildExit } from './lifetime-wrapper.js';

const uncertain = () => new InstallerError('lifetime-receipt-uncertain', 'Exact durable child exit evidence is unavailable');

export type ReceiptPublicationPoint = 'temp-written' | 'file-flushed' | 'linked' | 'directory-flushed';

function rootFor(location: InstallationLocation, path: string, create: boolean): string {
  if (process.platform === 'win32') throw uncertain();
  assertPrivateLifecycleRoot(location);
  const install = join(location.home, 'install');
  const root = dirname(path);
  for (const directory of [dirname(root), root]) {
    if (create) {
      try { mkdirSync(directory, { mode: 0o700 }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
    }
    if (!controlBinding().safePath(directory, true, true)) throw uncertain();
  }
  return install;
}

function receiptSeal(value: unknown, stat: { dev: bigint; ino: bigint }, nonce: string): Buffer {
  return createHmac('sha256', Buffer.from(nonce, 'hex'))
    .update(JSON.stringify([stat.dev.toString(), stat.ino.toString(), value])).digest();
}

function verifiedPayload(input: unknown, identity: { dev: bigint; ino: bigint }, nonce: string): unknown {
  const frame = input as Record<string, unknown>;
  if (!frame || Object.keys(frame).length !== 3 || frame['schemaVersion'] !== 1 || !Object.hasOwn(frame, 'receipt')
    || typeof frame['seal'] !== 'string' || !/^[a-f0-9]{64}$/.test(frame['seal'])
    || !timingSafeEqual(receiptSeal(frame['receipt'], identity, nonce), Buffer.from(frame['seal'], 'hex'))) throw uncertain();
  return frame['receipt'];
}

function publish(location: InstallationLocation, path: string, value: object, nonce: string,
  point?: (point: ReceiptPublicationPoint) => void): void {
  const base = rootFor(location, path, true);
  const temp = join(dirname(path), '.' + randomUUID() + '.json');
  const fd = openSync(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try {
    const identity = fstatSync(fd, { bigint: true });
    writeFileSync(fd, JSON.stringify({ schemaVersion: 1, receipt: value, seal: receiptSeal(value, identity, nonce).toString('hex') }));
    point?.('temp-written');
    fchmodSync(fd, 0o400);
    fsyncSync(fd);
    point?.('file-flushed');
  } finally { closeOwnedDescriptor(fd); }
  rootFor(location, path, false);
  // The destination can exist only once. A crash while the temporary alias
  // still exists is uncertain and the reader rejects its multiple links.
  linkSync(temp, path);
  point?.('linked');
  unlinkSync(temp);
  flushParents(dirname(path), base);
  point?.('directory-flushed');
}

function read(location: InstallationLocation, path: string, nonce: string, settle = true) {
  try {
    const base = rootFor(location, path, false);
    const before = lstatSync(path, { bigint: true });
    if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1n || before.uid !== BigInt(process.getuid?.() ?? -1)
      || (before.mode & 0o7777n) !== 0o400n || before.size < 1n || before.size > BigInt(MAX_CONTROL_BYTES)) throw uncertain();
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const opened = fstatSync(fd, { bigint: true });
      if (opened.dev !== before.dev || opened.ino !== before.ino) throw uncertain();
      const bytes = Buffer.alloc(Number(before.size) + 1);
      let n = 0, count: number;
      while (n < bytes.length && (count = readSync(fd, bytes, n, bytes.length - n, null)) > 0) n += count;
      const after = lstatSync(path, { bigint: true });
      if (BigInt(n) !== before.size || after.dev !== before.dev || after.ino !== before.ino
        || after.size !== before.size || after.mode !== before.mode || after.nlink !== 1n
        || after.ctimeNs !== before.ctimeNs || after.mtimeNs !== before.mtimeNs) throw uncertain();
      const frame: unknown = JSON.parse(bytes.subarray(0, n).toString('utf8'));
      const receipt = verifiedPayload(frame, opened, nonce);
      // Recovery can finish directory durability if the exact private,
      // single-link, file-flushed receipt survived a publication interruption.
      if (settle) flushParents(dirname(path), base);
      return { receipt, frame, identity: { device: opened.dev.toString(), inode: opened.ino.toString(), completionNonce: nonce } };
    } finally { closeOwnedDescriptor(fd); }
  } catch (cause) { throw new InstallerError('lifetime-receipt-uncertain', 'Exact durable child exit evidence is unavailable', { cause }); }
}

export function publishMigrationExit(location: InstallationLocation, input: LaunchAdmission, exit: ChildExit,
  point?: (point: ReceiptPublicationPoint) => void): MigrationExitReceipt {
  const admission = parseLaunchAdmission(input, location, input);
  if (admission.purpose !== 'migration') throw uncertain();
  const { installationId, operationId, candidateReleaseId, candidateInventorySha256, sessionId, childInstanceId, completionNonce } = admission;
  const receipt = parseMigrationExitReceipt({ schemaVersion: 1, purpose: 'migration', installationId, operationId, candidateReleaseId,
    candidateInventorySha256, sessionId, childInstanceId, completionNonce, exitCode: exit.exitCode, signal: exit.signal }, admission);
  publish(location, admission.receiptPath, receipt, admission.completionNonce, point);
  return receipt;
}

export function readMigrationExit(location: InstallationLocation, expected: MigrationExitReceiptIdentity): MigrationExitReceipt {
  return parseMigrationExitReceipt(read(location, migrationReceiptPath(location, expected), expected.completionNonce).receipt, expected);
}

function shutdownPath(location: InstallationLocation, request: ShutdownRequest): string {
  assertToken(request.operationId); assertRelativeFile(request.operationId);
  if (!/^[a-f0-9]{64}$/.test(request.completionNonce)) throw uncertain();
  return join(location.home, 'install', 'shutdown-receipts', request.operationId, request.completionNonce + '.json');
}

export function publishShutdownExit(location: InstallationLocation, request: ShutdownRequest, completion: ShutdownCompletion): void {
  publish(location, shutdownPath(location, request), parseShutdownCompletion(completion, request), request.completionNonce);
}

export function readShutdownExit(location: InstallationLocation, request: ShutdownRequest, options: { readOnly?: boolean } = {}): ShutdownCompletion {
  return parseShutdownCompletion(read(location, shutdownPath(location, request), request.completionNonce, !options.readOnly).receipt, request);
}

/** Capture the verified frame from its original descriptor for qualification evidence. */
export function captureShutdownExitEvidence(location: InstallationLocation, request: ShutdownRequest) {
  const { receipt, frame, identity } = read(location, shutdownPath(location, request), request.completionNonce, false);
  parseShutdownCompletion(receipt, request);
  return { frame, identity };
}

/** Verify the archived frame against the original captured filesystem identity. */
export function verifyShutdownExitEvidence(input: unknown, expected: Omit<ShutdownRequest, 'completionNonce'>): ShutdownCompletion {
  const value = input as { frame?: unknown; identity?: { device?: string; inode?: string; completionNonce?: string } };
  const { device, inode, completionNonce } = value?.identity ?? {};
  if (typeof device !== 'string' || !/^\d+$/.test(device) || typeof inode !== 'string' || !/^\d+$/.test(inode)
    || typeof completionNonce !== 'string' || !/^[a-f0-9]{64}$/.test(completionNonce)) throw uncertain();
  const receipt = verifiedPayload(value.frame, { dev: BigInt(device), ino: BigInt(inode) }, completionNonce);
  return parseShutdownCompletion(receipt, { ...expected, completionNonce });
}

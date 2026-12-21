/** Native destination verification, outside SQL and under the existing file lock.
 * A serialized receipt is audit data, not authority to publish queue rows. */
import { createHash } from 'node:crypto';
import { constants, openSync, closeSync, fstatSync, fsyncSync, realpathSync, lstatSync, existsSync, readSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { AttachmentRef } from './attachment-store.js';
import { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS_PER_MESSAGE } from './attachment-store.js';
import { sessionPaths, readHead, nodeSessionFilesFs } from './session-file-store.js';
import { sessionFileName } from './session-output.js';
import { acquireSessionFileLock } from './session-file-lock.js';
import { qaHostWritesAllowed } from './qa-host-admission.js';
import { readQaTransferReservation } from './qa-transfer-ledger.js';
import type { QaTransferReservation } from './qa-transfer-ledger.js';
export interface QaTransferPreparation { readonly kind: 'native-transfer-preparation' }
interface Prepared {
  reservationHash: string; headHash: string;
  attachments: { sourceKey: string; refs: readonly AttachmentRef[] }[];
  files: { source: string; destination: string; hash: string; size: number }[];
}
const observations = new WeakMap<QaTransferPreparation, { value: Prepared; current(): boolean }>();
export function readQaTransferPreparation(proof: QaTransferPreparation): Prepared | undefined {
  const observed = observations.get(proof); return observed?.current() ? structuredClone(observed.value) : undefined;
}
const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
/** T13 creates/copies first. This native verifier only grants a commit while all
 * files are verified and the cooperating destination lock remains held. */
export function withQaTransferPreparation<T>(packet: QaTransferReservation,
  mapping: Readonly<Record<string, readonly AttachmentRef[]>>, consume: (proof: QaTransferPreparation) => T): T {
  const grant = readQaTransferReservation(packet); if (!grant?.current()) throw Error('Recovery transfer has no current native reservation');
  const r = grant.data, { paths } = r;
  if (!qaHostWritesAllowed(paths.lockRoot) || realpathSync(paths.sessionRoot) !== resolve(paths.sessionRoot)) throw Error('Recovery destination storage changed');
  const release = acquireSessionFileLock(paths.lockRoot, paths.sessionRoot, r.destinationSessionId, 250);
  if (!release) throw Error('Recovery destination is busy');
  const retained: { path: string; fd: number; digest: string; size: number; parentDev: number; parentIno: number }[] = [];
  const descriptors: number[] = [], synced = new Set<string>(), digests = new Map<string, { hash: string; size: number }>();
  let active = true;
  const syncDirectory = (path: string) => {
    for (let at = path;;) {
      if (!synced.has(at)) { const fd = openSync(at, constants.O_RDONLY | constants.O_NOFOLLOW); try { if (!fstatSync(fd).isDirectory()) throw Error('Recovery path is not a directory'); fsyncSync(fd); synced.add(at); } finally { closeSync(fd); } }
      const parent = dirname(at); if (parent === at) break; at = parent;
    }
  };
  const bytes = (fd: number, size: number) => {
    const buffer = Buffer.alloc(size); let offset = 0;
    while (offset < size) { const n = readSync(fd, buffer, offset, size - offset, offset); if (n === 0) throw Error('Recovery file ended during verification'); offset += n; }
    return buffer;
  };
  const retain = (path: string, fd: number, data: Uint8Array) => { const parent = lstatSync(dirname(path)); retained.push({ path, fd, digest: hash(data), size: data.byteLength, parentDev: parent.dev, parentIno: parent.ino }); };
  const unchanged = () => {
    if (!active) return false;
    try {
      if (!grant.current() || realpathSync(paths.sessionRoot) !== resolve(paths.sessionRoot)) return false;
      for (const file of retained) {
        const held = fstatSync(file.fd), actual = lstatSync(file.path), parent = lstatSync(dirname(file.path));
        if (parent.dev !== file.parentDev || parent.ino !== file.parentIno || realpathSync(dirname(file.path)) !== resolve(dirname(file.path))) return false;
        if (!actual.isFile() || actual.ino !== held.ino || actual.dev !== held.dev || actual.nlink !== 1 || held.size !== file.size || hash(bytes(file.fd, file.size)) !== file.digest) return false;
        fsyncSync(file.fd);
      }
      return true;
    } catch { return false; }
  };
  const ownedFile = (directory: string, ref: AttachmentRef) => {
    if (!ref || Object.keys(ref).sort().join(',') !== 'id,kind,name,path,size' || typeof ref.id !== 'string' || !ref.id || basename(ref.id) !== ref.id || ['.','..'].includes(ref.id) || typeof ref.name !== 'string' || !['file','image'].includes(ref.kind) || !Number.isSafeInteger(ref.size) || ref.size < 0 || ref.size > MAX_ATTACHMENT_BYTES || ref.path !== join(directory, ref.id) || realpathSync(directory) !== resolve(directory)) throw Error('Recovery attachment is outside its owned directory or limits');
    let digest = digests.get(ref.path);
    if (!digest) {
      const fd = openSync(ref.path, constants.O_RDONLY | constants.O_NOFOLLOW); descriptors.push(fd);
      const stat = fstatSync(fd); if (!stat.isFile() || stat.size !== ref.size || stat.size > MAX_ATTACHMENT_BYTES || stat.nlink !== 1) throw Error('Recovery attachment is not a bounded independent regular file');
      const data = bytes(fd, stat.size); if (data.byteLength !== stat.size || fstatSync(fd).size !== stat.size) throw Error('Recovery attachment changed while being verified');
      retain(ref.path, fd, data); fsyncSync(fd); syncDirectory(directory); digest = { hash: hash(data), size: data.byteLength }; digests.set(ref.path, digest);
    }
    if (digest.size !== ref.size) throw Error('Recovery attachment receipt changed'); return digest;
  };
  try {
    const files = sessionPaths(paths.sessionRoot, r.destinationSessionId), fd = openSync(files.head, constants.O_RDONLY | constants.O_NOFOLLOW); descriptors.push(fd);
    const stat = fstatSync(fd); if (!stat.isFile() || stat.nlink !== 1 || stat.size > 1024 * 1024) throw Error('Recovery destination head is not a bounded owned file');
    const headBytes = bytes(fd, stat.size); retain(files.head, fd, headBytes);
    const text = headBytes.toString('utf8'), raw = JSON.parse(text) as Record<string, unknown>, head = readHead({ ...nodeSessionFilesFs, readText: path => path === files.head ? text : undefined }, files.head);
    if (!head || head.id !== r.destinationSessionId || raw['v'] !== 1 || raw['rows'] !== 0 || Object.hasOwn(raw, 'qaState') || Object.hasOwn(raw, 'transcript') || head.nativeSessionId !== undefined || head.liveTurn !== undefined || head.observerCheckpoint !== undefined || (head.pendingRequests?.length ?? 0) !== 0 || head.queueSnapshot !== undefined || head.provider !== r.intent.provider || head.model !== r.intent.runConfig.model || head.effort !== r.intent.runConfig.effort || (head.mode ?? 'manual') !== r.intent.permissionMode || existsSync(files.backup) || existsSync(files.rows) && (lstatSync(files.rows).isSymbolicLink() || lstatSync(files.rows).size !== 0)) throw Error('Recovery destination is not the reserved fresh independent chat');
    fsyncSync(fd);
    if (existsSync(files.rows)) { const rows = openSync(files.rows, constants.O_RDONLY | constants.O_NOFOLLOW); descriptors.push(rows); retain(files.rows, rows, Buffer.alloc(0)); if (!fstatSync(rows).isFile()) throw Error('Recovery rows are not regular'); fsyncSync(rows); }
    syncDirectory(paths.sessionRoot);
    const expectedKeys = r.selected.map(s => s.key).sort();
    if (Object.keys(mapping).sort().join('\0') !== expectedKeys.join('\0')) throw Error('Recovery attachment mapping is incomplete');
    const prepared: Prepared = { reservationHash: hash(JSON.stringify(r)), headHash: hash(text), files: [], attachments: [] };
    const from = join(paths.attachmentRoot, sessionFileName(r.sourceSessionId)), to = join(paths.attachmentRoot, sessionFileName(r.destinationSessionId));
    for (const selected of r.selected) {
      const refs = mapping[selected.key]; if (!Array.isArray(refs) || refs.length !== selected.attachments.length || refs.length > MAX_ATTACHMENTS_PER_MESSAGE) throw Error('Recovery attachment mapping changed');
      for (let i = 0; i < refs.length; i++) {
        const original = selected.attachments[i]!, copied = refs[i]!;
        const resolved=grant.attachmentSource?.(original);
        const source = resolved ? ownedFile(dirname(resolved), {...original,id:basename(resolved),path:resolved}) : ownedFile(from, original), destination = ownedFile(to, copied);
        if (original.name !== copied.name || original.kind !== copied.kind || original.size !== copied.size || source.hash !== destination.hash) throw Error('Recovery attachment copy differs from its source');
        prepared.files.push({ source: original.path, destination: copied.path, hash: destination.hash, size: destination.size });
      }
      prepared.attachments.push({ sourceKey: selected.key, refs: structuredClone(refs) });
    }
    if (!grant.current()) throw Error('Recovery preparation changed before commit');
    const proof: QaTransferPreparation = Object.freeze({ kind: 'native-transfer-preparation' });
    observations.set(proof, { value: prepared, current: unchanged }); return consume(proof);
  } finally { active = false; for (const fd of descriptors) closeSync(fd); release(); }
}

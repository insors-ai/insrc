/** Native recovery preparation. Staged files remain pinned until the ledger's
 * exact receipt is confirmed; observer deadlines never cancel accepted IO. */
import { constants } from 'node:fs';
import { open, mkdir, lstat, realpath } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import type { AttachmentRef } from './attachment-store.js';
import { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS_PER_MESSAGE } from './attachment-store.js';
import { headOf, sessionPaths, nodeSessionFilesFs } from './session-file-store.js';
import { publishQaHead, syncQaHead } from './qa-session-files.js';
import { waitForSessionFileLock } from './session-file-lock.js';
import { sessionFileName } from './session-output.js';
import { qaHostWritesAllowed } from './qa-host-admission.js';
import { readQaTransferReservation } from './qa-transfer-ledger.js';
import type { QaTransferLedger, QaTransferReservation, QaTransferReceipt } from './qa-transfer-ledger.js';
import { withQaTransferPreparation } from './qa-transfer-preparation.js';

export const nativeQaTransferIo = { open, mkdir, lstat, realpath };
export type QaTransferIo = typeof nativeQaTransferIo;
export type QaTransferProgress = 'creating' | 'copying' | 'verifying' | 'publishing';
export type QaTransferDestinationResult = QaTransferReceipt | {
  readonly kind: 'retained'; readonly destinationSessionId: string; readonly recoveryId: string;
  readonly phase: QaTransferProgress; readonly reason: string;
};
interface OwnedFile { path: string; dev: number; ino: number; size: number; hash: string; complete: boolean }
interface Journal {
  version: 1; commandHash: string; recoveryId: string; sourceSessionId: string; destinationSessionId: string;
  head: string; files: OwnedFile[];
}
const hash = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const inFlight = new Map<string, { commandHash: string; work: Promise<QaTransferDestinationResult> }>();
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';
const chunkSize = 256 * 1024;

/** Host-only seam: a structural packet never supplies native file authority.
 * IO substitution cannot bypass the final native verifier/SQL receipt. */
export function createQaTransferPreparer(ledger: QaTransferLedger, deps: {
  io?: QaTransferIo; progress?: (phase: QaTransferProgress) => void;
} = {}) {
  const io = deps.io ?? nativeQaTransferIo;
  function run(packet: QaTransferReservation): Promise<QaTransferDestinationResult> {
    const grant = readQaTransferReservation(packet);
    if (!grant) return Promise.reject(Error('Recovery preparation requires a native reservation'));
    const r = grant.data, key = r.queuePath + '\0' + r.recoveryId;
    const prior = inFlight.get(key);
    if (prior) return prior.commandHash === r.commandHash ? prior.work : Promise.reject(Error('Conflicting recovery work'));
    const work = prepare(packet, r, grant.current, grant.attachmentSource);
    inFlight.set(key, { commandHash: r.commandHash, work });
    void work.finally(() => { if (inFlight.get(key)?.work === work) inFlight.delete(key); }).catch(() => {});
    return work;
  }
  async function prepare(packet: QaTransferReservation, r: QaTransferReservation, current: () => boolean, attachmentSource?: (ref: AttachmentRef) => string): Promise<QaTransferDestinationResult> {
    let phase: QaTransferProgress = 'creating', release: (() => void) | undefined;
    const { paths } = r;
    const owns = () => {
      if (!current() || !qaHostWritesAllowed(paths.lockRoot)) throw Error('Recovery preparation ownership changed');
    };
    const progress = (next: QaTransferProgress) => { phase = next; deps.progress?.(next); owns(); };
    const root = async (path: string, create: boolean) => {
      owns(); if (create) await io.mkdir(path, { recursive: true, mode: 0o700 });
      owns(); if (await io.realpath(path) !== resolve(path) || !(await io.lstat(path)).isDirectory()) throw Error('Recovery directory changed');
    };
    // Reads use a bounded descriptor, never an unbounded pathname readFile.
    const read = async (path: string, limit: number) => {
      if (await io.realpath(dirname(path)) !== resolve(dirname(path))) throw Error('Recovery file parent is not canonical');
      const fd = await io.open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const stat = await fd.stat();
        if (!stat.isFile() || stat.nlink !== 1 || stat.size > limit) throw Error('Recovery file is not bounded and independent');
        const bytes = Buffer.alloc(stat.size); let at = 0;
        while (at < bytes.length) { owns(); const got = await fd.read(bytes, at, Math.min(chunkSize, bytes.length - at), at); if (!got.bytesRead) throw Error('Recovery file ended early'); at += got.bytesRead; }
        const final = await fd.stat(), actual = await io.lstat(path);
        if (await io.realpath(dirname(path)) !== resolve(dirname(path)) || final.size !== stat.size || final.mtimeMs !== stat.mtimeMs || final.ctimeMs !== stat.ctimeMs || actual.ino !== stat.ino || actual.dev !== stat.dev || !actual.isFile()) throw Error('Recovery file changed during read');
        owns(); return { bytes, stat };
      } finally { await fd.close(); }
    };
    try {
      const receipt = ledger.receipt(r.recoveryId);
      if (receipt) {
        if (receipt.commandHash !== r.commandHash || receipt.destinationSessionId !== r.destinationSessionId) throw Error('Recovery receipt identity changed');
        return receipt;
      }
      owns(); await root(paths.sessionRoot, true);
      release = await waitForSessionFileLock(paths.lockRoot, paths.sessionRoot, r.destinationSessionId);
      if (!release) throw Error('Recovery destination is busy'); owns();
      const headPath = sessionPaths(paths.sessionRoot, r.destinationSessionId).head;
      const journalPath = join(paths.sessionRoot, sessionFileName(r.destinationSessionId) + '.recovery.json');
      const from = join(paths.attachmentRoot, sessionFileName(r.sourceSessionId)), to = join(paths.attachmentRoot, sessionFileName(r.destinationSessionId));
      const mapping: Record<string, AttachmentRef[]> = {};
      const allowed = new Set([headPath]);
      for (const selected of r.selected) {
        if (selected.attachments.length > MAX_ATTACHMENTS_PER_MESSAGE) throw Error('Too many recovery attachments');
        mapping[selected.key] = selected.attachments.map(ref => {
          if (!ref || Object.keys(ref).sort().join(',') !== 'id,kind,name,path,size' || typeof ref.id !== 'string' || !ref.id || basename(ref.id) !== ref.id || ['.','..'].includes(ref.id) || typeof ref.name !== 'string' || !['file','image'].includes(ref.kind) || !Number.isSafeInteger(ref.size) || ref.size < 0 || ref.size > MAX_ATTACHMENT_BYTES || (!attachmentSource && ref.path !== join(from, ref.id))) throw Error('Attachment reference is outside source custody');
          const copied = { ...ref, path: join(to, ref.id) }; allowed.add(copied.path); return copied;
        });
      }
      let journal: Journal, before: string;
      try {
        const existing = await read(journalPath, 4 * 1024 * 1024); before = existing.bytes.toString('utf8'); journal = JSON.parse(before) as Journal;
        if (!journal || Object.keys(journal).sort().join(',') !== 'commandHash,destinationSessionId,files,head,recoveryId,sourceSessionId,version' || journal.version !== 1 || journal.commandHash !== r.commandHash || journal.recoveryId !== r.recoveryId || journal.sourceSessionId !== r.sourceSessionId || journal.destinationSessionId !== r.destinationSessionId || typeof journal.head !== 'string' || !Array.isArray(journal.files) || journal.files.length > allowed.size || new Set(journal.files.map(f => f.path)).size !== journal.files.length || journal.files.some(f => !f || Object.keys(f).sort().join(',') !== 'complete,dev,hash,ino,path,size' || !allowed.has(f.path) || !Number.isSafeInteger(f.dev) || !Number.isSafeInteger(f.ino) || !Number.isSafeInteger(f.size) || f.size < 0 || f.size > MAX_ATTACHMENT_BYTES || typeof f.complete !== 'boolean' || !/^[a-f0-9]{64}$/.test(f.hash))) throw Error('Recovery journal is inconsistent; staged files retained');
        syncQaHead(nodeSessionFilesFs, journalPath, before);
      } catch (error) {
        if (!missing(error)) throw error;
        const sessions = sessionPaths(paths.sessionRoot, r.destinationSessionId);
        for (const path of [sessions.head, sessions.rows, sessions.backup]) { try { await io.lstat(path); throw Error('Unrecorded destination orphan retained'); } catch (e) { if (!missing(e)) throw e; } }
        const at = new Date().toISOString();
        const head = JSON.stringify(headOf({ id: r.destinationSessionId, provider: r.intent.provider, createdAt: at, title: 'Recovery chat', editMode: 'auto', mode: r.intent.permissionMode, ...r.intent.runConfig, transcript: [], recoveryOrigin: { repoKey: r.repoKey, sessionId: r.sourceSessionId, recoveryId: r.recoveryId } }, at));
        journal = { version: 1, commandHash: r.commandHash, recoveryId: r.recoveryId, sourceSessionId: r.sourceSessionId, destinationSessionId: r.destinationSessionId, head, files: [] };
        before = JSON.stringify(journal); const fd = await io.open(journalPath, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
        try { owns(); await fd.writeFile(before); await fd.sync(); } finally { await fd.close(); }
        syncQaHead(nodeSessionFilesFs, journalPath, before);
      }
      const persist = () => { owns(); const next = JSON.stringify(journal); publishQaHead(nodeSessionFilesFs, journalPath, before, next, { owns: () => current() && qaHostWritesAllowed(paths.lockRoot) }); before = next; };
      const write = async (path: string, bytes: Buffer) => {
        owns(); if (await io.realpath(dirname(path)) !== resolve(dirname(path))) throw Error('Recovery destination parent changed');
        let record = journal.files.find(f => f.path === path);
        const digest = hash(bytes);
        if (record?.complete) {
          const actual = await read(path, bytes.length);
          if (record.dev !== actual.stat.dev || record.ino !== actual.stat.ino || record.size !== bytes.length || record.hash !== digest || hash(actual.bytes) !== digest) throw Error('Completed recovery copy changed; retained for inspection');
          return;
        }
        const fd = await io.open(path, constants.O_RDWR | constants.O_NOFOLLOW | (record ? 0 : constants.O_CREAT | constants.O_EXCL), 0o600);
        try {
          const stat = await fd.stat(); if (!stat.isFile() || stat.nlink !== 1) throw Error('Recovery destination file is not independent');
          if (record) {
            if (stat.ino !== record.ino || stat.dev !== record.dev || record.hash !== digest || record.size !== bytes.length || stat.size > bytes.length) throw Error('Staged copy ownership changed');
            const prior = await read(path, bytes.length);
            if (!prior.bytes.equals(bytes.subarray(0, prior.bytes.length))) throw Error('Staged copy content changed');
          } else { record = { path, dev: stat.dev, ino: stat.ino, size: bytes.length, hash: digest, complete: false }; journal.files.push(record); persist(); }
          for (let at = stat.size; at < bytes.length;) {
            owns(); const written = await fd.write(bytes, at, Math.min(chunkSize, bytes.length - at), at);
            if (!written.bytesWritten) throw Error('Recovery copy made no progress'); at += written.bytesWritten;
          }
          owns(); await fd.sync(); owns();
          const actual = await io.lstat(path);
          if (!actual.isFile() || actual.dev !== stat.dev || actual.ino !== stat.ino || actual.nlink !== 1 || actual.size !== bytes.length) throw Error('Recovery copy pathname changed');
          const dir = await io.open(dirname(path), constants.O_RDONLY | constants.O_NOFOLLOW); try { await dir.sync(); } finally { await dir.close(); }
          record.complete = true; persist();
        } finally { await fd.close(); }
      };
      progress('creating'); await write(headPath, Buffer.from(journal.head));
      progress('copying');
      if (allowed.size > 1) { await root(paths.attachmentRoot, true); if(!attachmentSource)await root(from, false); await root(to, true); }
      for (const selected of r.selected) for (let i = 0; i < selected.attachments.length; i++) {
        const source = selected.attachments[i]!, copied = mapping[selected.key]![i]!;
        const sourcePath=attachmentSource?.(source)??source.path;
        await root(dirname(sourcePath), false); await root(to, false);
        const actual = await read(sourcePath, MAX_ATTACHMENT_BYTES);
        if (actual.bytes.length !== source.size) throw Error('Source attachment size differs from its reference');
        await write(copied.path, actual.bytes);
      }
      progress('verifying');
      // The verifier takes the same lock. There is no async gap between releasing
      // creation custody and its synchronous re-acquisition/revalidation.
      release(); release = undefined;
      progress('publishing');
      const result = withQaTransferPreparation(packet, mapping, proof => ledger.commit(packet, proof));
      const confirmed = ledger.receipt(r.recoveryId);
      if (!result || !confirmed || result.commandHash !== r.commandHash || result.destinationSessionId !== r.destinationSessionId || JSON.stringify(result) !== JSON.stringify(confirmed)) throw Error('Recovery transfer publication is unconfirmed');
      return confirmed;
    } catch (error) {
      return { kind: 'retained', recoveryId: r.recoveryId, destinationSessionId: r.destinationSessionId, phase, reason: error instanceof Error ? error.message : 'Recovery preparation is unconfirmed' };
    } finally { release?.(); }
  }
  return { run };
}

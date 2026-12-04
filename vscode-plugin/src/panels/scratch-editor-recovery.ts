/** Private extension storage, separate from note files and s7 identity metadata.
 * Each window/pane keeps its latest pending record; independent origins never
 * overwrite one another. There is no automatic replay or age-based deletion. */
import { SCRATCH_JOURNAL_BYTES, ScratchPendingJournal, parseScratchJournalHeader, parseScratchJournalFrame, parseScratchJournalCheckpoint, sameScratchJournalIdentity, type ScratchJournalHeader, type ScratchJournalFrame, type ScratchJournalReceipt, type ScratchJournalCheckpoint } from './scratch-pending-journal.js';
import { constants } from 'node:fs';
import { mkdir, lstat, open, readdir, rename, unlink } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { isAbsolute, join, resolve } from 'node:path';
import { errCode } from '../chat/async-util.js';
import { parseScratchEditorMessage, sameScratchDraft, scratchUtf8Bytes, SCRATCH_MESSAGE_BYTES, type ScratchDraftProposal } from './scratch-editor-protocol.js';

const nodeIO = { mkdir, lstat, open, readdir, rename, unlink };
export type ScratchRecoveryIO = typeof nodeIO;
export const SCRATCH_RECOVERY_BYTES = SCRATCH_MESSAGE_BYTES + 32_768;
const hash = (value: string): string => createHash('sha256').update(value).digest('hex');
// Instances in one extension host may discover/clear the same origin. Each
// real window generates a unique origin; revision files remain immutable even
// when another process explicitly discards an old recovery.
const recoveryQueues = new Map<string, Promise<unknown>>();
// Same-host store instances share committed journal heads under the same serial
// origin queue. Cross-window/pane/epoch streams have independent immutable names.
const journalHeads = new Map<string, ScratchPendingJournal>();
const journalBaseNames = new WeakMap<ScratchPendingJournal, string>();
const journalPrefix = (identity: { documentUri: string; windowSessionId: string; paneSessionId: string; epoch: string }): string =>
  `v2-${hash(identity.documentUri)}-${hash(`${identity.windowSessionId}\0${identity.paneSessionId}\0${identity.epoch}`)}`;
const journalBaseName = (header: ScratchJournalHeader): string => `${journalPrefix(header)}-base-${hash(JSON.stringify(header))}.json`;
const journalFrameName = (frame: ScratchJournalFrame): string => `${journalPrefix(frame)}-${frame.toSeq}-${hash(JSON.stringify(frame))}.json`;
export interface ScratchJournalRecoveryRecord {
  readonly header: ScratchJournalHeader;
  readonly frames: readonly ScratchJournalFrame[];
  readonly durableThroughSeq: number;
}
export interface ScratchJournalRecoveryDiscovery {
  readonly records: readonly ScratchJournalRecoveryRecord[];
  readonly problems: readonly { readonly file: string; readonly message: string }[];
}
const validToken = (value: string): boolean => parseScratchEditorMessage({ type: 'editor-ready', paneSessionId: value }) !== undefined;
function canonicalUri(value: string): string {
  const uri = new URL(value);
  if (uri.protocol !== 'file:' || uri.search || uri.hash || uri.username || uri.password || value.length > 16_384) throw new Error('Invalid scratchpad recovery URI');
  return uri.href;
}
export interface ScratchRecoveryRecord {
  readonly schemaVersion: 1;
  readonly documentUri: string;
  readonly windowSessionId: string;
  readonly draft: ScratchDraftProposal;
}
function recordName(record: ScratchRecoveryRecord): string {
  return `${hash(record.documentUri)}-${hash(`${record.windowSessionId}\0${record.draft.paneSessionId}`)}-${hash(JSON.stringify({ type: 'draft', paneSessionId: record.draft.paneSessionId, draftSeq: record.draft.draftSeq, editId: record.draft.editId, baseVersion: record.draft.baseVersion, baseDigest: record.draft.baseDigest, parentEditId: record.draft.parentEditId, apply: record.draft.apply, markdown: record.draft.markdown }))}.json`;
}
function validRecord(value: unknown, documentUri: string): value is ScratchRecoveryRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  return Object.keys(r).length === 4 && r.schemaVersion === 1 && r.documentUri === documentUri &&
    typeof r.windowSessionId === 'string' && validToken(r.windowSessionId) && parseScratchEditorMessage(r.draft)?.type === 'draft';
}

export class ScratchRecoveryStore {
  private readonly root: string;
  private readonly io: ScratchRecoveryIO;
  readonly windowSessionId: string;

  constructor(root: string, options: { readonly windowSessionId?: string; readonly io?: Partial<ScratchRecoveryIO> } = {}) {
    if (!isAbsolute(root)) throw new Error('Recovery storage needs an absolute extension-owned directory');
    this.root = resolve(root); this.windowSessionId = options.windowSessionId ?? randomUUID();
    if (!validToken(this.windowSessionId)) throw new Error('Invalid recovery window session');
    this.io = { ...nodeIO, ...options.io };
  }
  private async directory(create: boolean): Promise<boolean> {
    if (create) await this.io.mkdir(this.root, { recursive: true, mode: 0o700 });
    let stat;
    try { stat = await this.io.lstat(this.root); } catch (error) { if (!create && errCode(error) === 'ENOENT') return false; throw error; }
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Recovery directory is not a plain directory');
    return true;
  }
  private async syncDirectory(): Promise<void> {
    // Directory fsync is supported on the qualified POSIX hosts. Windows has
    // no portable directory handle flush; file sync + atomic rename still run.
    if (process.platform === 'win32') return;
    const handle = await this.io.open(this.root, constants.O_RDONLY | constants.O_NOFOLLOW);
    try { await handle.sync(); } finally { await handle.close(); }
  }
  private async readJson(name: string, limit: number): Promise<unknown> {
    let handle;
    try { handle = await this.io.open(join(this.root, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); }
    catch (error) { if (errCode(error) === 'ENOENT') return undefined; throw error; }
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > limit) throw new Error('Recovery record is not a bounded regular file');
      // Bound bytes independently of stat in case an external writer grows it.
      const bytes = Buffer.alloc(limit + 1);
      let size = 0;
      for (;;) {
        const { bytesRead } = await handle.read(bytes, size, bytes.length - size, null);
        size += bytesRead;
        if (size > limit) throw new Error('Recovery record exceeds its byte limit');
        if (!bytesRead) break;
      }
      let record: unknown;
      try { record = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size))); } catch { throw new Error('Recovery record is malformed; it was retained'); }
      return record;
    } finally { await handle.close(); }
  }
  private async readRecord(name: string, uri: string): Promise<ScratchRecoveryRecord | undefined> {
    const record = await this.readJson(name, SCRATCH_RECOVERY_BYTES);
    if (record === undefined) return undefined;
    if (!validRecord(record, uri) || recordName(record) !== name) throw new Error('Recovery record identity is invalid; it was retained');
    return record;
  }
  /** Publish one immutable record; durable acknowledgement must await this. */
  private async publish(name: string, data: Buffer): Promise<void> {
    const temporary = join(this.root, `.tmp-${randomUUID()}`);
    let published = false, created = false;
    try {
      const handle = await this.io.open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      created = true;
      try { await handle.writeFile(data); await handle.sync(); } finally { await handle.close(); }
      await this.io.rename(temporary, join(this.root, name)); published = true;
      await this.syncDirectory();
    } finally {
      if (created && !published) try { await this.io.unlink(temporary); } catch (error) { if (errCode(error) !== 'ENOENT') throw error; }
    }
  }
  private serial<T>(name: string, action: () => Promise<T>): Promise<T> {
    const key = `${this.root}\0${name.slice(0, 129)}`; // document + origin, across all revisions
    const next = (recoveryQueues.get(key) ?? Promise.resolve()).catch(() => {}).then(action);
    recoveryQueues.set(key, next);
    void next.finally(() => { if (recoveryQueues.get(key) === next) recoveryQueues.delete(key); }).catch(() => {});
    return next;
  }
  async retain(documentUri: string, value: ScratchDraftProposal): Promise<void> {
    const uri = canonicalUri(documentUri), draft = parseScratchEditorMessage(value);
    if (draft?.type !== 'draft') throw new Error('Invalid recovery draft');
    const record: ScratchRecoveryRecord = { schemaVersion: 1, documentUri: uri, windowSessionId: this.windowSessionId, draft: { ...draft } };
    const name = recordName(record), data = Buffer.from(JSON.stringify(record), 'utf8');
    if (data.length > SCRATCH_RECOVERY_BYTES) throw new Error('Recovery record exceeds its byte limit');
    await this.serial(name, async () => {
      await this.directory(true);
      const existing = (await this.list(uri)).filter(r => r.windowSessionId === record.windowSessionId && r.draft.paneSessionId === draft.paneSessionId);
      const previous = existing[0];
      if (previous) {
        const old = previous.draft;
        const sameBase = old.baseVersion === draft.baseVersion && old.baseDigest === draft.baseDigest;
        const promotion = old.apply === false && draft.apply === true && old.parentEditId === draft.parentEditId &&
          (sameBase || old.parentEditId !== undefined) &&
          sameScratchDraft({ ...old, apply: true, baseVersion: draft.baseVersion, baseDigest: draft.baseDigest }, draft);
        if (old.draftSeq > draft.draftSeq || old.draftSeq === draft.draftSeq && !sameScratchDraft(old, draft) && !promotion) throw new Error('Stale or conflicting recovery write');
      }
      await this.publish(name, data);
      // Publish before pruning: a crash leaves extra recovery, never lost text.
      for (const old of existing) if (recordName(old) !== name) await this.io.unlink(join(this.root, recordName(old))).catch(error => { if (errCode(error) !== 'ENOENT') throw error; });
      await this.syncDirectory();
    });
  }
  private async publishJournal(name: string, value: ScratchJournalHeader | ScratchJournalFrame): Promise<void> {
    const existing = await this.readJson(name, SCRATCH_MESSAGE_BYTES);
    if (existing !== undefined) {
      const parsed = value.type === 'journal-open' ? parseScratchJournalHeader(existing) : parseScratchJournalFrame(existing);
      if (!parsed || JSON.stringify(parsed) !== JSON.stringify(value)) throw new Error('Conflicting or corrupt immutable journal file; retained');
      const handle = await this.io.open(join(this.root, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try { const stat = await handle.stat(); if (!stat.isFile()) throw new Error('Journal is not a regular file'); await handle.sync(); } finally { await handle.close(); }
      await this.syncDirectory(); return;
    }
    await this.publish(name, Buffer.from(JSON.stringify(value)));
  }
  private journalKey(prefix: string): string { return `${this.root}\0${prefix}`; }
  private journalReceipt(journal: ScratchPendingJournal): ScratchJournalReceipt {
    const { type: _type, markdown: _markdown, startSeq: _startSeq, ...identity } = journal.header;
    return { ...identity, type: 'journal-receipt', durableThroughSeq: journal.throughSeq };
  }
  private async readJournal(prefix: string, names: readonly string[]): Promise<ScratchPendingJournal> {
    const bases = names.filter(name => name.startsWith(`${prefix}-base-`));
    if (bases.length !== 1) throw new Error('Journal base is missing or ambiguous; all files retained');
    const header = parseScratchJournalHeader(await this.readJson(bases[0]!, SCRATCH_MESSAGE_BYTES));
    if (!header || journalPrefix(header) !== prefix || journalBaseName(header) !== bases[0]) throw new Error('Unsupported or corrupt journal base; file retained');
    const journal = new ScratchPendingJournal(header); journalBaseNames.set(journal, bases[0]!);
    const frames: ScratchJournalFrame[] = [];
    const headerStat = await this.io.lstat(join(this.root, bases[0]!));
    let bytes = Math.max(headerStat.size, scratchUtf8Bytes(JSON.stringify(header)));
    for (const name of names) {
      if (name === bases[0]) continue;
      const stat = await this.io.lstat(join(this.root, name));
      if (!stat.isFile() || stat.isSymbolicLink() || bytes + stat.size > SCRATCH_JOURNAL_BYTES) throw new Error('Journal exceeds its bounded epoch or has a nonregular frame; files retained');
      const frame = parseScratchJournalFrame(await this.readJson(name, SCRATCH_MESSAGE_BYTES));
      if (!frame || journalFrameName(frame) !== name) throw new Error('Unsupported or corrupt journal frame; file retained');
      bytes += Math.max(stat.size, scratchUtf8Bytes(JSON.stringify(frame)));
      if (bytes > SCRATCH_JOURNAL_BYTES) throw new Error('Journal exceeds its bounded epoch; files retained');
      frames.push(frame);
    }
    frames.sort((a, b) => a.toSeq - b.toSeq);
    for (const frame of frames) if (journal.admit(frame) !== 'accepted') throw new Error('Ambiguous journal sequence; files retained');
    return journal;
  }
  /** Capture the immutable base once. Does not apply source or advertise a
   * capability; native negotiation is a separate controller responsibility. */
  async beginJournal(value: ScratchJournalHeader): Promise<ScratchJournalReceipt> {
    const header = parseScratchJournalHeader(value);
    if (!header || header.windowSessionId !== this.windowSessionId) throw new Error('Journal belongs to another window or has an invalid base');
    const prefix = journalPrefix(header), key = this.journalKey(prefix);
    return this.serial(prefix, async () => {
      await this.directory(true);
      try {
        let journal = journalHeads.get(key);
        if (!journal) {
          const names = (await this.io.readdir(this.root)).filter(name => name.startsWith(`${prefix}-`) && name.endsWith('.json'));
          journal = names.length ? await this.readJournal(prefix, names) : new ScratchPendingJournal(header);
          if (JSON.stringify(journal.header) !== JSON.stringify(header)) throw new Error('Journal epoch base changed; original retained');
          if (!names.length) await this.publishJournal(journalBaseName(header), header);
          else await this.syncDirectory();
          journalBaseNames.set(journal, journalBaseName(header));
          journalHeads.set(key, journal);
        } else {
          if (JSON.stringify(journal.header) !== JSON.stringify(header)) throw new Error('Journal epoch base changed; original retained');
          const existing = parseScratchJournalHeader(await this.readJson(journalBaseNames.get(journal)!, SCRATCH_MESSAGE_BYTES));
          if (!existing || JSON.stringify(existing) !== JSON.stringify(header)) throw new Error('Journal base changed or disappeared; pending data retained');
        }
        return this.journalReceipt(journal);
      } catch (error) { journalHeads.delete(key); throw error; }
    });
  }
  /** Persist only this changed payload. The base and earlier frames are never
   * rewritten. Promise ownership survives pane detach and controller disposal. */
  async appendJournal(value: ScratchJournalFrame): Promise<ScratchJournalReceipt> {
    const frame = parseScratchJournalFrame(value);
    if (!frame || frame.windowSessionId !== this.windowSessionId) throw new Error('Invalid journal frame or foreign window');
    const prefix = journalPrefix(frame), key = this.journalKey(prefix);
    return this.serial(prefix, async () => {
      const journal = journalHeads.get(key);
      if (!journal || !sameScratchJournalIdentity(journal.header, frame)) throw new Error('Journal must have a durable matching base before frames');
      try {
        if (!await this.directory(false)) throw new Error('Journal recovery directory disappeared; data retained');
        // Confirm the immutable base still exists without reading, serializing or
        // hashing its full Markdown on each edit.
        const baseName = journalBaseNames.get(journal);
        if (!baseName) throw new Error('Journal base ownership is unavailable');
        const baseHandle = await this.io.open(join(this.root, baseName), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        try { const stat = await baseHandle.stat(); if (!stat.isFile() || stat.size > SCRATCH_MESSAGE_BYTES) throw new Error('Journal base is not a bounded regular file'); } finally { await baseHandle.close(); }
        if (journal.check(frame) === 'duplicate') {
          const existing = parseScratchJournalFrame(await this.readJson(journalFrameName(frame), SCRATCH_MESSAGE_BYTES));
          if (!existing || JSON.stringify(existing) !== JSON.stringify(frame)) throw new Error('Missing or corrupt duplicate journal frame; retained');
          await this.publishJournal(journalFrameName(frame), frame); return this.journalReceipt(journal);
        }
        await this.publishJournal(journalFrameName(frame), frame);
        journal.admit(frame); // sequence/bytes advance only after file+directory sync
        return this.journalReceipt(journal);
      } catch (error) { journalHeads.delete(key); throw error; }
    });
  }
  /** Finish already admitted writes, then release memory only. On-disk recovery
   * remains discoverable across closed panes and prior extension-host sessions. */
  async releaseJournal(value: ScratchJournalHeader): Promise<void> {
    const header = parseScratchJournalHeader(value);
    if (!header || header.windowSessionId !== this.windowSessionId) throw new Error('Invalid journal release owner');
    const prefix = journalPrefix(header);
    await this.serial(prefix, async () => { journalHeads.delete(this.journalKey(prefix)); });
  }
  /** Explicit read-only recovery discovery. Unsupported versions/fingerprints,
   * malformed/gapped records and IO failures remain on disk with diagnostics. */
  async listJournals(documentUri: string, codecFingerprint?: string): Promise<ScratchJournalRecoveryDiscovery> {
    const uri = canonicalUri(documentUri), uriHash = hash(uri), records: ScratchJournalRecoveryRecord[] = [], problems: { file: string; message: string }[] = [];
    if (!await this.directory(false)) return { records, problems };
    const names = await this.io.readdir(this.root), prefixes = new Map<string, string[]>();
    const matcher = new RegExp(`^v([0-9]+)-${uriHash}-([a-f0-9]{64})-`);
    for (const name of names) {
      const match = matcher.exec(name);
      if (!match || !name.endsWith('.json')) {
        if (/^v[0-9]+-/.test(name) && name.includes(uriHash)) problems.push({ file: name, message: 'Malformed journal filename; file retained' });
        continue;
      }
      if (match[1] !== '2') { problems.push({ file: name, message: 'Unsupported journal version; file retained' }); continue; }
      const prefix = `v2-${uriHash}-${match[2]}`;
      const files = prefixes.get(prefix) ?? []; files.push(name); prefixes.set(prefix, files);
    }
    for (const [prefix, files] of prefixes) {
      // A snapshot is read under the same origin queue as append/clear, never
      // across the middle of a successfully admitted local write.
      await this.serial(prefix, async () => {
        try {
          const current = (await this.io.readdir(this.root)).filter(name => name.startsWith(`${prefix}-`) && name.endsWith('.json'));
          if (!current.length) return;
          const journal = await this.readJournal(prefix, current);
          if (journal.header.documentUri !== uri || codecFingerprint !== undefined && journal.header.codecFingerprint !== codecFingerprint) throw new Error('Incompatible journal codec; files retained');
          const frames: ScratchJournalFrame[] = [];
          for (let sequence = journal.header.startSeq + 1; sequence <= journal.throughSeq; sequence++) frames.push(journal.getFrame(sequence)!);
          records.push({ header: journal.header, frames: Object.freeze(frames), durableThroughSeq: journal.throughSeq });
        } catch (error) { journalHeads.delete(this.journalKey(prefix)); problems.push({ file: files[0]!, message: error instanceof Error ? error.message : 'Journal recovery failed; files retained' }); }
      });
    }
    return { records, problems };
  }
  /** Whole-epoch clear only after the native owner has proved this checkpoint
   * current and closed the old epoch. Never use this for an older applied prefix
   * or an active typing stream. The native-only callback must verify current
   * applied source and a closed old epoch; it is never supplied by message data. */
  async clearAppliedJournal(value: ScratchJournalHeader, valueCheckpoint: ScratchJournalCheckpoint, ownsAppliedCheckpoint: () => boolean): Promise<boolean> {
    const header = parseScratchJournalHeader(value), checkpoint = parseScratchJournalCheckpoint(valueCheckpoint);
    if (!header || !checkpoint || header.windowSessionId !== this.windowSessionId || !sameScratchJournalIdentity(header, checkpoint)) throw new Error('Invalid journal clear ownership');
    const prefix = journalPrefix(header), key = this.journalKey(prefix);
    return this.serial(prefix, async () => {
      if (!await this.directory(false)) return false;
      const names = (await this.io.readdir(this.root)).filter(name => name.startsWith(`${prefix}-`) && name.endsWith('.json'));
      if (!names.length) return false;
      const journal = await this.readJournal(prefix, names);
      if (JSON.stringify(journal.header) !== JSON.stringify(header) || checkpoint.draftSeq !== journal.throughSeq || typeof ownsAppliedCheckpoint !== 'function' || !ownsAppliedCheckpoint()) return false;
      // Header is removed last. A failed partial clear is retained as inert,
      // never replayed as a complete journal. Native source already owns all
      // covered bytes; clearing has no source/undo authority of its own.
      journalHeads.delete(key);
      const baseName = journalBaseName(header);
      for (const name of names.filter(name => name !== baseName)) await this.io.unlink(join(this.root, name));
      await this.io.unlink(join(this.root, baseName)); await this.syncDirectory(); return true;
    });
  }
  /** Read-only discovery, including records from a prior window/session. */
  async list(documentUri: string): Promise<ScratchRecoveryRecord[]> {
    const uri = canonicalUri(documentUri);
    if (!await this.directory(false)) return [];
    const prefix = `${hash(uri)}-`, records: ScratchRecoveryRecord[] = [];
    for (const name of await this.io.readdir(this.root)) {
      if (!name.startsWith(prefix) || !name.endsWith('.json')) continue;
      if (!/^[a-f0-9]{64}-[a-f0-9]{64}-[a-f0-9]{64}\.json$/.test(name)) throw new Error('Unrecognized recovery file; it was retained');
      const record = await this.readRecord(name, uri);
      if (record) records.push(record);
    }
    return records.sort((a, b) => b.draft.draftSeq - a.draft.draftSeq || Number(b.draft.apply === true) - Number(a.draft.apply === true));
  }
  async clearApplied(documentUri: string, draft: ScratchDraftProposal): Promise<boolean> {
    const record: ScratchRecoveryRecord = { schemaVersion: 1, documentUri: canonicalUri(documentUri), windowSessionId: this.windowSessionId, draft };
    return this.discard(record);
  }
  /** Caller must obtain an explicit user decision before discarding an unapplied
   * recovery. Exact comparison prevents a stale UI choice from deleting newer text. */
  async discard(expected: ScratchRecoveryRecord): Promise<boolean> {
    const uri = canonicalUri(expected.documentUri);
    if (!validRecord(expected, uri)) throw new Error('Invalid recovery discard');
    const name = recordName(expected);
    return this.serial(name, async () => {
      if (!await this.directory(false)) return false;
      const current = await this.readRecord(name, uri);
      if (!current || !sameScratchDraft(current.draft, expected.draft)) return false;
      await this.io.unlink(join(this.root, name)); await this.syncDirectory(); return true;
    });
  }
}

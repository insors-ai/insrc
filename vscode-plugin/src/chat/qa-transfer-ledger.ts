import { readQaMigrationTransfer } from './qa-migration-recovery.js';
import type { QaMigrationTransferAuthority } from './qa-migration-recovery.js';
import { withQaTransferReservationFence, readQaRetainedTransferSessions, QA_RETAINED_TRANSFER_PREFIX, QA_RETAINED_TRANSFER_BOUND } from './qa-transfer-retention.js';
/** Atomic selected-row recovery. Preparation does native IO outside SQLite;
 * the final short transaction rechecks every source and records one receipt. */
import { qaCanonicalJson } from '../../../src/shared/chat-qa-validation.js';
import { resolve } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import type { LeaseClaim, SqliteDatabase } from './chat-queue-store.js';
import { QUEUE_RECORD_BOUND } from './chat-queue-store.js';
import type { AttachmentRef } from './attachment-store.js';
import { observeProcess, processDeparted } from './session-lock.js';
import { qaGateId, qaGateHash } from './qa-queue-gates.js';
import { qaMetadataJson, readQaProducerIntent } from './qa-origin-binding.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
import { nativeQaStoragePaths, readQaStorageCoverage } from './qa-storage-inventory.js';
import type { QaStorageRegistration } from './qa-storage-inventory.js';
import { readQaTransferPreparation } from './qa-transfer-preparation.js';
import type { QaTransferPreparation } from './qa-transfer-preparation.js';
export interface QaTransferSelection { readonly seq: number; readonly key: string; readonly hash: string }
export interface QaTransferCommand {
  readonly sourceSessionId: string; readonly recoveryId: string;
  readonly selected: readonly Pick<QaTransferSelection, 'seq'|'hash'>[];
  readonly intent: QaProducerIntent;
}
export interface QaTransferSource extends QaTransferSelection { readonly attachments: readonly AttachmentRef[]; readonly destinationTurnId: string }
export interface QaTransferReservation {
  readonly kind: 'reserved'; readonly recoveryId: string; readonly repoKey: string; readonly queuePath: string;
  readonly sourceSessionId: string; readonly destinationSessionId: string;
  readonly epoch: string; readonly selectionHash: string; readonly owner: LeaseClaim; readonly commandHash: string;
  readonly intent: QaProducerIntent; readonly selected: readonly QaTransferSource[];
  readonly paths: ReturnType<typeof nativeQaStoragePaths>;
}
export interface QaTransferReceipt {
  readonly kind: 'committed'; readonly recoveryId: string; readonly repoKey: string; readonly queuePath: string;
  readonly sourceSessionId: string; readonly destinationSessionId: string;
  readonly commandHash: string; readonly preparationHash: string;
  readonly preparation: NonNullable<ReturnType<typeof readQaTransferPreparation>>;
  readonly moved: readonly { sourceSeq: number; sourceKey: string; destinationSeq: number; destinationKey: string }[];
}
const grants = new WeakMap<QaTransferReservation, { data: QaTransferReservation; current(): boolean; migration?: QaMigrationTransferAuthority | undefined }>();
export function readQaTransferReservation(token: QaTransferReservation) {
  const grant = grants.get(token); return grant ? { data: structuredClone(grant.data), current: grant.current, ...(grant.migration ? { attachmentSource: (ref: AttachmentRef) => { const proof=readQaMigrationTransfer(grant.migration); if(!proof) throw Error('Migration transfer authority changed'); return proof.resolve(ref); } } : {}) } : undefined;
}
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
// SQL columns have fixed scalar values; no caller serializer or aggregate wire
// limit can truncate an ordinary queued message's content hash.
const rowHash = (row: Record<string, unknown>) => digest(Object.keys(row).sort().map(key => [key, row[key]]));
export const qaTransferRowHash = rowHash;
// AUTOINCREMENT sequences are never reused. Markers can be retired once the row
// is gone; a new explicit resend has a distinct sequence and user intent.
export const qaMessageClaimKey = (seq: number, _key: string) => 'qa_message_claim/' + seq;
export interface QaTransferLedger {
  readonly repoKey: string;
  operations(sourceSessionId: string, afterCursor?: number): { readonly operations: readonly { readonly recoveryId: string; readonly destinationSessionId: string }[]; readonly nextCursor?: number | undefined };
  select(sourceSessionId: string): readonly QaTransferSelection[];
  reserve(command: QaTransferCommand, owner: LeaseClaim, migration?: QaMigrationTransferAuthority): QaTransferReservation | QaTransferReceipt | undefined;
  status(sourceSessionId: string, recoveryId: string): { readonly kind: 'prepared'; readonly command: QaTransferCommand; readonly destinationSessionId: string; readonly owner: LeaseClaim } | QaTransferReceipt | undefined;
  receipt(recoveryId: string): QaTransferReceipt | undefined;
  pinnedSessionIds(): ReadonlySet<string>;
  commit(reservation: QaTransferReservation, preparation: QaTransferPreparation): QaTransferReceipt | undefined;
}
interface Preparation {
  version: 1; epoch: string; selectionHash: string; owner: LeaseClaim; intent: QaProducerIntent; commandHash: string;
  paths: QaTransferReservation['paths'];
}
export function createQaTransferLedger(db: SqliteDatabase, path: string, repoKey: string, registration: QaStorageRegistration,
  now: () => number, write: <T>(work: () => T) => T): QaTransferLedger {
  path = resolve(path);
  const nativePaths = nativeQaStoragePaths(registration, path);
  const registeredRoot = (root: string) => readQaStorageCoverage(db, path).roots.includes(root);
  const birthEpoch = (JSON.parse(String(db.prepare("SELECT value FROM meta WHERE key='qa_storage_birth'").get()?.['value'])) as { epoch: string }).epoch;
  const row = (id: string) => db.prepare('SELECT * FROM qa_transfers WHERE recovery_id=?').get(id);
  const source = (seq: number) => db.prepare('SELECT * FROM messages WHERE seq=?').get(seq);
  const native = (owner: LeaseClaim) => {
    const actual = observeProcess(process.pid), presence = db.prepare('SELECT * FROM presence WHERE window_key=?').get(owner.windowKey);
    return qaGateId(owner.windowKey) && actual.kind === 'present' && owner.pid === process.pid && owner.pidStartedAt === actual.startedAt && presence?.['pid'] === owner.pid && presence['pid_started_at'] === actual.startedAt;
  };
  const unstarted = (r: Record<string, unknown>) => r['state'] === 'queued' && r['attempts'] === 0 && !db.prepare('SELECT key FROM meta WHERE key=?').get(qaMessageClaimKey(Number(r['seq']), String(r['key']))) && !db.prepare('SELECT session_id FROM session_leases WHERE seq=?').get(Number(r['seq']));
  const current = (r: QaTransferReservation) => {
    const held = row(r.recoveryId); if (r.queuePath !== path || r.repoKey !== repoKey || !held || held['state'] !== 'prepared' || held['from_session_id'] !== r.sourceSessionId || held['to_session_id'] !== r.destinationSessionId || !native(r.owner)) return false;
    const prep = JSON.parse(String(held['preparation_json'])) as Preparation;
    return qaMetadataJson(prep) === qaMetadataJson({ version: 1, epoch: r.epoch, selectionHash: r.selectionHash, owner: r.owner, intent: r.intent, commandHash: r.commandHash, paths: r.paths }) && digest(JSON.parse(String(held['selection_json']))) === r.selectionHash && digest(r.selected) === r.selectionHash;
  };
  const receipt = (id: string): QaTransferReceipt | undefined => {
    const held = row(id); if (held?.['state'] !== 'committed') return undefined;
    try {
      const result = JSON.parse(String(held['receipt_json'])) as QaTransferReceipt, prep = JSON.parse(String(held['preparation_json'])) as Preparation, selected = JSON.parse(String(held['selection_json'])) as QaTransferSource[];
      return result.kind === 'committed' && result.recoveryId === id && result.repoKey === repoKey && result.queuePath === path && result.sourceSessionId === held['from_session_id'] && result.destinationSessionId === held['to_session_id'] && result.commandHash === prep.commandHash && result.preparation && result.preparationHash === digest(result.preparation) && result.moved.length === selected.length && result.moved.every((m,i) => m.sourceSeq === selected[i]?.seq && m.sourceKey === selected[i]?.key && m.destinationKey === result.destinationSessionId + '::' + selected[i]?.destinationTurnId && Number.isSafeInteger(m.destinationSeq) && m.destinationSeq > 0) ? result : undefined;
    } catch { return undefined; }
  };
  const issue = (held: Record<string, unknown>, migration?: QaMigrationTransferAuthority): QaTransferReservation => {
    const prep = JSON.parse(String(held['preparation_json'])) as Preparation;
    const reservation: QaTransferReservation = { kind: 'reserved', recoveryId: String(held['recovery_id']), repoKey, queuePath: path, sourceSessionId: String(held['from_session_id']), destinationSessionId: String(held['to_session_id']), ...prep, selected: JSON.parse(String(held['selection_json'])) as QaTransferSource[] };
    if (prep.version !== 1 || !qaGateId(prep.epoch) || !qaGateHash(prep.selectionHash) || !registeredRoot(prep.paths.sessionRoot) || prep.paths.attachmentRoot !== nativePaths.attachmentRoot || prep.paths.lockRoot !== nativePaths.lockRoot || !readQaProducerIntent(prep.intent) || prep.intent.resumeSessionId !== undefined || !qaGateId(reservation.sourceSessionId) || !qaGateId(reservation.destinationSessionId) || reservation.sourceSessionId === reservation.destinationSessionId || digest(reservation.selected) !== prep.selectionHash || digest({ repoKey, queuePath: path, sourceSessionId: reservation.sourceSessionId, recoveryId: reservation.recoveryId, selected: reservation.selected.map(s => ({ seq: s.seq, hash: s.hash })), intent: reservation.intent }) !== reservation.commandHash) throw Error('Recovery transfer reservation is inconsistent');
    grants.set(reservation, { data: structuredClone(reservation), migration, current: () => current(reservation) && (!migration || !!readQaMigrationTransfer(migration)) }); return reservation;
  };
  return Object.freeze({
    repoKey,
    operations(sourceSessionId: string, afterCursor = 0) {
      if (!qaGateId(sourceSessionId) || !Number.isSafeInteger(afterCursor) || afterCursor < 0) return { operations: [] };
      const rows = db.prepare("SELECT rowid,recovery_id,to_session_id FROM qa_transfers WHERE from_session_id=? AND state IN ('prepared','committed') AND rowid>? ORDER BY rowid LIMIT 21").all(sourceSessionId, afterCursor);
      const page = rows.slice(0, 20);
      return { operations: page.map(row => ({ recoveryId: String(row['recovery_id']), destinationSessionId: String(row['to_session_id']) })), ...(rows.length > 20 ? { nextCursor: Number(page.at(-1)!['rowid']) } : {}) };
    },
    select(sourceSessionId: string) {
      if (!qaGateId(sourceSessionId)) return [];
      return db.prepare('SELECT * FROM messages WHERE session_id=? ORDER BY seq').all(sourceSessionId).filter(unstarted).map(r => ({ seq: Number(r['seq']), key: String(r['key']), hash: rowHash(r) }));
    },
    receipt,
    status(sourceSessionId: string, recoveryId: string) {
      const held = row(recoveryId); if (!held || held['from_session_id'] !== sourceSessionId) return undefined;
      if (held['state'] === 'committed') return receipt(recoveryId);
      if (held['state'] !== 'prepared') return undefined;
      try {
        const prep = JSON.parse(String(held['preparation_json'])) as Preparation, selected = JSON.parse(String(held['selection_json'])) as QaTransferSource[];
        const command: QaTransferCommand = { sourceSessionId, recoveryId, intent: prep.intent, selected: selected.map(s => ({ seq: s.seq, hash: s.hash })) };
        if (digest({ repoKey, queuePath: path, sourceSessionId, recoveryId, selected: command.selected, intent: command.intent }) !== prep.commandHash || digest(selected) !== prep.selectionHash) return undefined;
        return { kind: 'prepared' as const, command, destinationSessionId: String(held['to_session_id']), owner: prep.owner };
      } catch { return undefined; }
    },
    pinnedSessionIds() {
      return new Set([...readQaRetainedTransferSessions(db), ...db.prepare("SELECT from_session_id,to_session_id FROM qa_transfers WHERE state='prepared'").all().flatMap(r => [String(r['from_session_id']), String(r['to_session_id'])])]);
    },
    reserve(unsafe: QaTransferCommand, owner: LeaseClaim, migration?: QaMigrationTransferAuthority) {
      const canonical = qaCanonicalJson(unsafe, true); if (!canonical.ok) return undefined;
      const input = JSON.parse(canonical.value) as QaTransferCommand;
      if (!input || Object.keys(input).sort().join(',') !== 'intent,recoveryId,selected,sourceSessionId') return undefined;
      if (!native(owner) || migration && !readQaMigrationTransfer(migration)) return undefined;
      return withQaTransferReservationFence(path, birthEpoch, () => write(() => {
      const intent = readQaProducerIntent(input.intent);
      if (!native(owner) || !intent || intent.resumeSessionId !== undefined || !qaGateId(input.sourceSessionId) || !qaGateId(input.recoveryId) || input.recoveryId.length > 256 || !Array.isArray(input.selected) || input.selected.length > QUEUE_RECORD_BOUND || input.selected.some(s => !Number.isSafeInteger(s.seq) || s.seq <= 0 || !qaGateHash(s.hash)) || new Set(input.selected.map(s => s.seq)).size !== input.selected.length) return undefined;
      const selected = input.selected.map(s => ({ seq: s.seq, hash: s.hash })).sort((a,b) => a.seq - b.seq);
      const commandHash = digest({ repoKey, queuePath: path, sourceSessionId: input.sourceSessionId, recoveryId: input.recoveryId, selected, intent });
      const held = row(input.recoveryId);
      if (held) {
        const prep = JSON.parse(String(held['preparation_json'])) as Preparation;
        if (prep.commandHash !== commandHash || held['from_session_id'] !== input.sourceSessionId) return undefined;
        if (held['state'] === 'committed') return receipt(input.recoveryId);
        if (held['state'] !== 'prepared') return undefined;
        if (qaMetadataJson(prep.owner) !== qaMetadataJson(owner)) {
          if (!processDeparted(observeProcess(prep.owner.pid), prep.owner.pidStartedAt)) return undefined;
          // A profile cannot open another profile's private fallback. Retain
          // its uncommitted staging and prepare a fresh native destination;
          // neither a dead owner's files nor its permissions are inherited.
          issue(held, migration); // Validate the old reservation before custody changes.
          let destination = String(held['to_session_id']);
          if (prep.paths.sessionRoot !== nativePaths.sessionRoot) {
            if (readQaRetainedTransferSessions(db).length >= QA_RETAINED_TRANSFER_BOUND) return undefined;
            db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run(QA_RETAINED_TRANSFER_PREFIX + destination, JSON.stringify({ version: 1, recoveryId: input.recoveryId, destinationSessionId: destination, sessionRoot: prep.paths.sessionRoot }));
            destination = 'recovery-' + randomUUID();
          }
          db.prepare('UPDATE qa_transfers SET preparation_json=?,to_session_id=? WHERE recovery_id=?').run(JSON.stringify({ ...prep, paths: structuredClone(nativePaths), owner, epoch: randomUUID() }), destination, input.recoveryId);
        }
        return issue(row(input.recoveryId)!,migration);
      }
      const rows: QaTransferSource[] = [];
      for (const selection of selected) {
        const actual = source(selection.seq);
        if (!actual || actual['session_id'] !== input.sourceSessionId || !(migration ? readQaMigrationTransfer(migration)?.allows(actual) : unstarted(actual)) || rowHash(actual) !== selection.hash) return undefined;
        rows.push({ ...selection, key: String(actual['key']), attachments: JSON.parse(String(actual['attachments_json'])) as AttachmentRef[], destinationTurnId: 'recovered-' + randomUUID() });
      }
      if (!rows.length && !db.prepare('SELECT session_id FROM qa_gates WHERE session_id=?').get(input.sourceSessionId) && !db.prepare('SELECT seq FROM messages WHERE session_id=?').get(input.sourceSessionId) && !readQaMigrationTransfer(migration)) return undefined;
      for (const staged of db.prepare("SELECT selection_json FROM qa_transfers WHERE from_session_id=? AND state='prepared'").all(input.sourceSessionId)) {
        const existing = JSON.parse(String(staged['selection_json'])) as QaTransferSource[];
        if (existing.some(s => selected.some(candidate => candidate.seq === s.seq))) return undefined;
      }
      const preparation: Preparation = { version: 1, owner, epoch: randomUUID(), selectionHash: digest(rows), intent, commandHash, paths: structuredClone(nativePaths) };
      db.prepare("INSERT INTO qa_transfers(recovery_id,from_session_id,to_session_id,selection_json,preparation_json,state) VALUES (?,?,?,?,?,'prepared')")
        .run(input.recoveryId, input.sourceSessionId, 'recovery-' + randomUUID(), JSON.stringify(rows), JSON.stringify(preparation));
      return issue(row(input.recoveryId)!,migration);
    })); },
    commit(reservation: QaTransferReservation, preparation: QaTransferPreparation) {
      // Native file revalidation and fsync finish before BEGIN IMMEDIATE.
      const proof = readQaTransferPreparation(preparation);
      return write(() => {
      const grant = grants.get(reservation), r = grant?.data;
      if (!r || r.repoKey !== repoKey || r.queuePath !== path) return undefined;
      const prior = receipt(r.recoveryId); if (prior) return prior.commandHash === r.commandHash ? prior : undefined;
      if (!grant.current() || !proof || proof.reservationHash !== digest(r) || !registeredRoot(r.paths.sessionRoot) || proof.attachments.length !== r.selected.length ||
          db.prepare('SELECT seq FROM messages WHERE session_id=?').get(r.destinationSessionId) || db.prepare('SELECT session_id FROM session_leases WHERE session_id=?').get(r.destinationSessionId) || db.prepare('SELECT session_id FROM qa_gates WHERE session_id=?').get(r.destinationSessionId)) return undefined;
      const originals: Record<string, unknown>[] = [];
      for (const s of r.selected) {
        const actual = source(s.seq); if (!actual || actual['session_id'] !== r.sourceSessionId || actual['key'] !== s.key || digest(JSON.parse(String(actual['attachments_json']))) !== digest(s.attachments) || !(grant.migration ? readQaMigrationTransfer(grant.migration)?.allows(actual) : unstarted(actual)) || rowHash(actual) !== s.hash) return undefined; originals.push(actual);
      }
      const moved: QaTransferReceipt['moved'][number][] = [];
      for (let i = 0; i < originals.length; i++) {
        const actual = originals[i]!, selection = r.selected[i]!, mapping = proof.attachments[i]!;
        if (mapping.sourceKey !== selection.key) throw Error('Transfer preparation order changed');
        const destinationKey = r.destinationSessionId + '::' + selection.destinationTurnId;
        const inserted = db.prepare("INSERT INTO messages(key,session_id,turn_id,window_key,origin,text,attachments_json,state,attempts,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'queued',0,?,?)")
          .run(destinationKey, r.destinationSessionId, selection.destinationTurnId, r.owner.windowKey, String(actual['origin']), String(actual['text']), JSON.stringify(mapping.refs), Number(actual['created_at']), now());
        moved.push({ sourceSeq: selection.seq, sourceKey: selection.key, destinationSeq: Number(inserted.lastInsertRowid), destinationKey });
      }
      for (const s of r.selected) if (Number(db.prepare('DELETE FROM messages WHERE seq=? AND key=?').run(s.seq, s.key).changes) !== 1) throw Error('Recovery source changed during transfer');
      const committed: QaTransferReceipt = { kind: 'committed', recoveryId: r.recoveryId, repoKey, queuePath: path, sourceSessionId: r.sourceSessionId, destinationSessionId: r.destinationSessionId, commandHash: r.commandHash, preparationHash: digest(proof), preparation: proof, moved };
      db.prepare("UPDATE qa_transfers SET state='committed',receipt_json=? WHERE recovery_id=? AND state='prepared'").run(JSON.stringify(committed), r.recoveryId); return committed;
    }); },
  });
}

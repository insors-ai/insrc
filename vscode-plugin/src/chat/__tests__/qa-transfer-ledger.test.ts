import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, symlinkSync, unlinkSync, existsSync, renameSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { createChatQueueStore, sessionQueueWait } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { registerQaStorageFunction } from '../qa-storage-inventory.js';
import { createFileChatSessionStore, sessionPaths } from '../session-file-store.js';
import { observeProcess } from '../session-lock.js';
import { withQaTransferPreparation } from '../qa-transfer-preparation.js';
import type { QaTransferPreparation } from '../qa-transfer-preparation.js';
import type { QaTransferReservation } from '../qa-transfer-ledger.js';
import type { QaProducerIntent } from '../qa-origin-binding.js';
import { sessionFileName } from '../session-output.js';
import { createAttachmentStore, nodeAttachmentFs } from '../attachment-store.js';
import type { AttachmentRef } from '../attachment-store.js';
const titles = ['recovery transfer transactions move selected unstarted rows once in original order', 'concurrent source claims and changed selections refuse recovery transfer atomically'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const run = spawnSync('unshare', ['-Urpf', '--mount-proc', '--kill-child=SIGKILL', process.execPath, '--import', 'tsx', '--test', '--test-reporter=tap', '--test-name-pattern=' + title, fileURLToPath(import.meta.url)], { env, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(run.status, 0, run.stdout + run.stderr); assert.match(run.stdout, /# fail 0/);
  });
} else {
function fixture(attachment = false) {
  const f = qaQueueFixture(), a = f.upgrade(), b = createChatQueueStore({ ...f.deps, qa: {} });
  const native = observeProcess(process.pid); assert.equal(native.kind, 'present'); if (native.kind !== 'present') throw Error('native owner');
  const owner = { windowKey: 'A', pid: process.pid, pidStartedAt: native.startedAt }; a.presence(owner);
  const intent: QaProducerIntent = { provider: 'codex', cwd: f.workspaceRoot, permissionMode: 'manual', runConfig: { model: 'captured', effort: 'high' } };
  const refs: AttachmentRef[] = [];
  if (attachment) {
    const dir = join(f.home, 'chat-attachments', sessionFileName('source')); mkdirSync(dir, { recursive: true });
    const path = join(dir, 'one.txt'); writeFileSync(path, 'owned bytes'); refs.push({ id: 'one.txt', path, name: 'user name.txt', kind: 'file', size: 11 });
  }
  const rows = Array.from({ length: 3 }, (_, i) => {
    const sent = a.enqueue({ key: 'source::t' + i, sessionId: 'source', turnId: 't' + i, windowKey: 'A', origin: i === 2 ? 'review-pane' : 'typed', text: 'message-' + i, attachments: i === 2 ? refs : [] }); assert.ok(sent.ok); return sent.message;
  });
  const raw = new DatabaseSync(f.path); raw.function('insrc_queue_v3_writer', () => 1); raw.function('insrc_queue_v4_writer', () => 1); registerQaStorageFunction(raw as unknown as SqliteDatabase, f.path, f.storageRegistration);
  const command = { sourceSessionId: 'source', recoveryId: 'recover', selected: a.qaTransfers!.select('source').filter(s => s.seq !== rows[1]!.seq).reverse(), intent };
  const reserved = a.qaTransfers!.reserve(command, owner); assert.equal(reserved?.kind, 'reserved'); if (reserved?.kind !== 'reserved') throw Error('reservation failed');
  const prepare = (r = reserved) => {
    const sessions = createFileChatSessionStore({ root: r.paths.sessionRoot, lockRoot: r.paths.lockRoot, genId: () => r.destinationSessionId });
    const session = sessions.create(r.intent.provider, r.intent.runConfig); session.mode = r.intent.permissionMode; sessions.save(session);
    const mapping: Record<string, AttachmentRef[]> = {};
    for (const selected of r.selected) {
      mapping[selected.key] = selected.attachments.map(ref => {
        const dir = join(r.paths.attachmentRoot, sessionFileName(r.destinationSessionId)); mkdirSync(dir, { recursive: true });
        const copied = { ...ref, path: join(dir, ref.id) }; copyFileSync(ref.path, copied.path); return copied;
      });
    }
    return { sessions, mapping, head: sessionPaths(r.paths.sessionRoot, r.destinationSessionId).head };
  };
  return { ...f, a, b, raw, owner, intent, rows, command, reserved, prepare, closeAll() { raw.close(); a.close(); b.close(); f.close(); } };
}
async function nativeRetentionAcrossDeath() {
  const f = qaQueueFixture(), store = f.upgrade();
  let child: ReturnType<typeof spawn> | undefined, closed: Promise<unknown> | undefined;
  try {
    const actual = observeProcess(process.pid); assert.equal(actual.kind, 'present'); if (actual.kind !== 'present') throw Error('native owner');
    const owner = { windowKey: 'A', pid: process.pid, pidStartedAt: actual.startedAt }; store.presence(owner);
    const root = join(f.home, 'chat-attachments'), assets = createAttachmentStore({ root, now: () => Date.now() + 10000 });
    const picked = join(f.dir, 'picked.txt'); writeFileSync(picked, 'retained staged bytes');
    const source = await assets.addFile('source', picked);
    const sourceStore = createFileChatSessionStore({ root: f.fallbackRoot, lockRoot: join(f.home, 'chat-file-locks'), genId: () => 'source' }); sourceStore.create('codex');
    const sent = store.enqueue({ key: 'source::retained', sessionId: 'source', turnId: 'retained', windowKey: 'A', origin: 'typed', text: 'recover this only', attachments: [source] }); assert.ok(sent.ok);
    child = spawn(process.execPath, ['--import','tsx',fileURLToPath(new URL('./qa-transfer-owner-child.ts', import.meta.url)),JSON.stringify({ home: f.home, workspaceRoot: f.workspaceRoot, globalStorageRoot: f.globalStorageRoot, path: f.path })], { stdio: ['ignore','pipe','pipe'] });
    closed = once(child, 'close'); let errors = ''; child.stderr!.on('data', data => { errors += String(data); });
    const ready = await Promise.race([once(child.stdout!, 'data').then(([data]) => JSON.parse(String(data)) as { destinationSessionId: string }), closed.then(() => { throw Error('Native preparer ended before readiness: ' + errors); }), new Promise<never>((_, reject) => { const timeout = setTimeout(() => reject(Error('Native preparer readiness deadline: ' + errors)), 10000); timeout.unref(); })]);
    const destination = ready.destinationSessionId, copied = join(root, sessionFileName(destination), source.id);
    const pressure = createFileChatSessionStore({ root: f.fallbackRoot, lockRoot: join(f.home, 'chat-file-locks'), maxSessions: 1, genId: (() => { let n = 0; return () => 'pressure-' + n++; })() });
    pressure.create('codex');
    assert.ok(existsSync(sessionPaths(f.fallbackRoot, 'source').head)); assert.ok(existsSync(sessionPaths(f.fallbackRoot, destination).head), 'normal native cap eviction honors staged destination pins');
    await assets.remove('source', source.id); await assets.removeSession('source'); await assets.removeSession(destination); await assets.sweep({ keep: new Set(), olderThanMs: 0 });
    assert.ok(existsSync(source.path)); assert.ok(existsSync(copied), 'normal attachment removal and sweep honor durable transfer pins');
    assert.equal(child.kill('SIGKILL'), true); await closed;
    pressure.create('codex'); await assets.removeSession(destination);
    assert.ok(existsSync(sessionPaths(f.fallbackRoot, destination).head)); assert.ok(existsSync(copied), 'preparer death cannot expire staged custody');
    const status = store.qaTransfers!.status('source', 'preparer-death'); assert.equal(status?.kind, 'prepared'); if (status?.kind !== 'prepared') throw Error('missing durable selection');
    const resumed = store.qaTransfers!.reserve(status.command, owner); assert.equal(resumed?.kind, 'reserved'); if (resumed?.kind !== 'reserved') throw Error('native handoff refused');
    assert.equal(resumed.destinationSessionId, destination, 'native owner replacement keeps the original destination');
    const mapping = Object.fromEntries(resumed.selected.map(selected => [selected.key, selected.attachments.map(ref => ({ ...ref, path: join(root, sessionFileName(destination), ref.id) }))]));
    assert.ok(withQaTransferPreparation(resumed, mapping, proof => store.qaTransfers!.commit(resumed, proof)));
    pressure.create('codex'); await assets.removeSession(destination); assert.ok(existsSync(copied), 'published destination queue ownership replaces staging pins without a deletion gap');
    let entered!: () => void, unblock!: () => void;
    const started = new Promise<void>(resolve => { entered = resolve; }), drain = new Promise<void>(resolve => { unblock = resolve; });
    const paused = createAttachmentStore({ root, fs: { ...nodeAttachmentFs, async rm(path) { entered(); await drain; await nodeAttachmentFs.rm(path); } } });
    await paused.addFile('race-only', picked);
    const removing = paused.removeSession('race-only');
    try {
      await started;
      const row = store.enqueue({ key: 'source2::new', sessionId: 'source2', turnId: 'new', windowKey: 'A', origin: 'typed', text: 'never started', attachments: [] }); assert.ok(row.ok);
      const command = { sourceSessionId: 'source2', recoveryId: 'removal-fence', selected: store.qaTransfers!.select('source2'), intent: status.command.intent };
      await Promise.race([removing, Promise.resolve('observer deadline')]);
      assert.equal(store.qaTransfers!.reserve(command, owner), undefined, 'an observer deadline cannot release an actual in-flight removal fence');
      assert.equal(store.qaTransfers!.status('source2', 'removal-fence'), undefined, 'no destination is allocated across active destructive work');
      unblock(); await removing;
      assert.equal(store.qaTransfers!.reserve(command, owner)?.kind, 'reserved', 'explicit retry succeeds after actual removal settles');
    } finally { unblock(); await removing; }
    const extra = await assets.addFile('unrelated', picked), catalog = join(f.home, 'chat-transfer-queues.json');
    const validCatalog = readFileSync(catalog, 'utf8'); writeFileSync(catalog, '{torn');
    await assets.removeSession('unrelated'); assert.ok(existsSync(extra.path), 'corrupt catalog data cannot stand in for empty ownership');
    writeFileSync(catalog, validCatalog);

    renameSync(catalog, catalog + '.held');
    await assets.removeSession('unrelated'); assert.ok(existsSync(extra.path), 'missing retention catalog is unknown, never an empty pin set');
    renameSync(catalog + '.held', catalog);
    renameSync(f.path, f.path + '.held');
    await assets.removeSession('unrelated'); assert.ok(existsSync(extra.path), 'a missing expected queue cannot authorize deletion');
    renameSync(f.path + '.held', f.path);
    await assets.removeSession('unrelated'); assert.equal(existsSync(extra.path), false, 'unrelated assets remain removable under a verified clear inventory');
  } finally { if (child?.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await closed; store.close(); f.close(); }
}
test(titles[0]!, () => {
  const f = fixture(true);
  try {
    const transfer = f.a.qaTransfers!, r = f.reserved;
    assert.equal(r.selected[0]?.seq, f.rows[0]!.seq); assert.equal(r.selected[1]?.seq, f.rows[2]!.seq);
    const again = f.b.qaTransfers!.reserve(f.command, f.owner); assert.equal(again?.destinationSessionId, r.destinationSessionId);
    assert.equal(transfer.reserve({ ...f.command, sourceSessionId: 'another' }, f.owner), undefined);
    assert.equal(transfer.reserve({ ...f.command, selected: [] }, f.owner), undefined);
    assert.equal(transfer.reserve({ ...f.command, recoveryId: 'bad-owner' }, { ...f.owner, pidStartedAt: f.owner.pidStartedAt + 1 }), undefined);
    assert.equal(transfer.reserve({ ...f.command, recoveryId: 'old-native', intent: { ...f.intent, resumeSessionId: 'uncertain-old' } }, f.owner), undefined);
    const otherOwner = { ...f.owner, windowKey: 'B' }; f.b.presence(otherOwner); assert.equal(f.b.qaTransfers!.reserve(f.command, otherOwner), undefined, 'a second live owner cannot steal preparation');
    assert.deepEqual([...transfer.pinnedSessionIds()].sort(), ['source', r.destinationSessionId].sort());
    const staged = f.a.enqueue({ key: r.destinationSessionId + '::intruder', sessionId: r.destinationSessionId, turnId: 'intruder', windowKey: 'A', origin: 'typed', text: 'not selected', attachments: [] }); assert.ok(staged.ok);
    assert.equal(sessionQueueWait(staged.message, f.b.snapshot(1000)), 'qa-recovering'); assert.equal(f.b.acknowledge(staged.message.seq, f.owner), undefined); assert.equal(f.a.cancel(staged.message.seq), true);
    const restored = f.b.qaTransfers!.status('source', 'recover'); assert.equal(restored?.kind, 'prepared');
    if (restored?.kind === 'prepared') assert.equal(f.b.qaTransfers!.reserve(restored.command, f.owner)?.destinationSessionId, r.destinationSessionId, 'persisted explicit selection survives a new observer');
    assert.equal(f.b.qaTransfers!.status('another', 'recover'), undefined);
    const prepared = f.prepare();
    assert.throws(() => withQaTransferPreparation(structuredClone(r), prepared.mapping, () => undefined), /native reservation/);
    assert.equal(transfer.commit(r, { kind: 'native-transfer-preparation' }), undefined);
    assert.equal(r.paths.sessionRoot, f.fallbackRoot, 'recovery never bypasses unsafe project-local storage with an unguarded write');
    mkdirSync(f.localRoot, { recursive: true }); const sourceHead = sessionPaths(f.localRoot, 'source').head; writeFileSync(sourceHead, 'corrupt source preserved'); const old = readFileSync(sourceHead);
    let expired: QaTransferPreparation | undefined;
    withQaTransferPreparation(r, prepared.mapping, proof => { expired = proof; }); assert.ok(expired); assert.equal(transfer.commit(r, expired), undefined, 'a released file lock cannot authorize later publication');
    const late = f.a.enqueue({ key: 'source::late', sessionId: 'source', turnId: 'late', windowKey: 'A', origin: 'typed', text: 'typed during preparation', attachments: [] }); assert.ok(late.ok);
    const receipt = withQaTransferPreparation(r, prepared.mapping, proof => transfer.commit(r, proof)); assert.ok(receipt);
    assert.deepEqual(readFileSync(sourceHead), old, 'source head and uncertain native context are untouched');
    assert.deepEqual(f.b.list().filter(row => row.sessionId === r.destinationSessionId).map(row => [row.text, row.origin]), [['message-0','typed'], ['message-2','review-pane']]);
    assert.deepEqual(f.b.list().filter(row => row.sessionId === 'source').map(row => row.key), [f.rows[1]!.key, late.message.key]);
    assert.equal(f.b.list().find(row => row.sessionId === r.destinationSessionId && row.origin === 'review-pane')?.attachments[0]?.path, prepared.mapping[f.rows[2]!.key]?.[0]?.path);
    assert.equal(f.b.cancel(f.rows[0]!.seq), false); assert.equal(f.b.resendFrom(f.rows[0]!.seq, 'repeat', 'A').ok, false); f.b.dismiss(f.rows[0]!.seq);
    assert.deepEqual(f.b.qaTransfers!.reserve(f.command, f.owner), receipt); assert.deepEqual(transfer.commit(r, expired), receipt, 'committed receipt replay never repeats file preparation or queue publication');
    assert.equal(transfer.pinnedSessionIds().size, 0); assert.equal(receipt.moved.length, 2); assert.equal(receipt.preparation.files.length, 1);
    assert.equal(receipt.preparation.files[0]?.hash.length, 64, 'actual copy manifest survives transfer publication');
    const reopened = createChatQueueStore({ ...f.deps, qa: {} }); try { assert.deepEqual(reopened.qaTransfers!.reserve(f.command, f.owner), receipt); assert.equal(reopened.list().length, 4); } finally { reopened.close(); }
  } finally { f.closeAll(); }
});
test(titles[1]!, async () => {
  for (const fault of ['claim','changed','cancel','aba','destination','head','symlink','changed-file','prior-retry','corrupt-selection','sql-insert','sql-receipt'] as const) {
    const f = fixture(fault === 'symlink' || fault === 'changed-file');
    try {
      const prepared = f.prepare(), transfer = f.a.qaTransfers!;
      const before = f.a.list().map(row => row.key);
      if (fault === 'claim' || fault === 'aba') { assert.ok(f.b.acknowledge(f.rows[0]!.seq, f.owner)); if (fault === 'aba') { f.raw.prepare('DELETE FROM session_leases WHERE seq=?').run(f.rows[0]!.seq); f.raw.prepare("UPDATE messages SET state='queued' WHERE seq=?").run(f.rows[0]!.seq); assert.equal(transfer.select('source').some(s => s.seq === f.rows[0]!.seq), false, 'claim history survives a queued-looking ABA'); } }
      if (fault === 'prior-retry') { f.raw.prepare('UPDATE messages SET attempts=1 WHERE seq=?').run(f.rows[0]!.seq); assert.equal(transfer.select('source').some(s => s.seq === f.rows[0]!.seq), false); }
      if (fault === 'corrupt-selection') { const selected = JSON.parse(String(f.raw.prepare('SELECT selection_json FROM qa_transfers').get()?.['selection_json'])); selected[0].key = 'forged-key'; f.raw.prepare('UPDATE qa_transfers SET selection_json=?').run(JSON.stringify(selected)); assert.throws(() => transfer.reserve(f.command, f.owner), /inconsistent/); }
      if (fault === 'changed') f.raw.prepare('UPDATE messages SET text=? WHERE seq=?').run('edited after selection', f.rows[2]!.seq);
      if (fault === 'cancel') assert.equal(f.b.cancel(f.rows[2]!.seq), true);
      if (fault === 'destination') { const row = f.b.enqueue({ key: f.reserved.destinationSessionId + '::new', sessionId: f.reserved.destinationSessionId, turnId: 'new', windowKey: 'A', origin: 'typed', text: 'unexpected user data', attachments: [] }); assert.ok(row.ok); }
      if (fault === 'sql-insert') {
        const key = f.reserved.destinationSessionId + '::' + f.reserved.selected[1]!.destinationTurnId;
        f.raw.exec("CREATE TRIGGER transfer_insert_fault BEFORE INSERT ON messages WHEN NEW.key='" + key.replaceAll("'", "''") + "' BEGIN SELECT RAISE(ABORT,'transfer fixture failure'); END");
      }
      if (fault === 'sql-receipt') f.raw.exec("CREATE TRIGGER transfer_receipt_fault BEFORE UPDATE ON qa_transfers WHEN NEW.state='committed' BEGIN SELECT RAISE(ABORT,'transfer fixture failure'); END");
      if (fault === 'head') { const head = JSON.parse(readFileSync(prepared.head, 'utf8')); head.nativeSessionId = 'uncertain-old-native'; writeFileSync(prepared.head, JSON.stringify(head)); }
      if (fault === 'symlink') { const copied = prepared.mapping[f.rows[2]!.key]![0]!; unlinkSync(copied.path); symlinkSync(f.rows[2]!.attachments[0]!.path, copied.path); }
      if (fault === 'head' || fault === 'symlink' || fault === 'corrupt-selection' || fault === 'sql-insert' || fault === 'sql-receipt') assert.throws(() => withQaTransferPreparation(f.reserved, prepared.mapping, proof => transfer.commit(f.reserved, proof)));
      else assert.equal(withQaTransferPreparation(f.reserved, prepared.mapping, proof => { if (fault === 'changed-file') writeFileSync(prepared.mapping[f.rows[2]!.key]![0]!.path, 'other bytes'); return transfer.commit(f.reserved, proof); }), undefined);
      const remaining = f.b.list();
      assert.equal(remaining.filter(row => row.sessionId === f.reserved.destinationSessionId).length, fault === 'destination' ? 1 : 0, 'no selected destination row is partially published');
      assert.ok(remaining.some(row => row.key === f.rows[0]!.key));
      assert.equal(transfer.receipt('recover'), undefined); assert.ok(transfer.pinnedSessionIds().has('source')); assert.ok(transfer.pinnedSessionIds().has(f.reserved.destinationSessionId));
      if (fault !== 'cancel') assert.ok(before.every(key => remaining.some(row => row.key === key)));
    } finally { f.closeAll(); }
  }
  await nativeRetentionAcrossDeath();
});
}

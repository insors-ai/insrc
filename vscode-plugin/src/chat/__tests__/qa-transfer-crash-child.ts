/** T18 owns every path/process. Wrappers witness actual native I/O and SQL. */
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { writeSync, readFileSync, writeFileSync, existsSync, statSync, unlinkSync, renameSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { createQaStorageRegistration } from '../qa-storage-inventory.js';
import { observeProcess } from '../session-lock.js';
import { createAttachmentStore } from '../attachment-store.js';
import { createQaTransferPreparer, nativeQaTransferIo } from '../qa-transfer-destination.js';
import { createFileChatSessionStore, sessionPaths, nodeSessionFilesFs } from '../session-file-store.js';
import { createChatPanelHost } from '../chat-panel.js';
import type { ChatPanelChannel } from '../chat-panel.js';
import { createSessionQueueWorker } from '../chat-queue-worker.js';
import type { ProviderRegistry } from '../cli-adapter.js';
const input = JSON.parse(process.argv[2]!);
const status = (v: unknown) => writeSync(1, JSON.stringify(v) + '\n');
const hash = (p: string) => existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : null;
const owner = () => { const p = observeProcess(process.pid); assert.equal(p.kind, 'present'); if (p.kind !== 'present') throw Error('Native identity'); return { windowKey: 't18-' + process.pid, pid: process.pid, pidStartedAt: p.startedAt }; };
if (input.mode === 'cold') {
  const m = JSON.parse(readFileSync(input.metadata, 'utf8'));
  const registration = createQaStorageRegistration({ insrcHome: m.home, workspaceRoot: m.workspaceRoot, globalStorageRoot: m.globalStorageRoot });
  const q = createChatQueueStore({ path: m.path, openDatabase: p => new DatabaseSync(p) as unknown as SqliteDatabase, now: () => Date.now(), mode: 'session-leases', protectLegacyWriters: true, pluginVersion: 't18-cold', storageRegistration: registration, qa: {} });
  const claim = owner(); q.presence(claim);
  const state = () => { const s = q.qaTransfers!.status('source', 't18-recovery'); const destination = s?.destinationSessionId ?? m.destination;
    const rows = q.list(); return { status: s, rows, pins: [...q.qaTransfers!.pinnedSessionIds()], sourceHeadHash: hash(m.sourceHead), sourceHashes: m.refs.map((r: any) => hash(r.path)), destinationHashes: destination ? m.refs.map((r: any) => hash(join(m.attachmentRoot, destination, r.id))) : [], destination }; };
  try {
    const before = state(); let result: unknown, committedState: unknown, cleanup: unknown;
    if (input.action === 'claim') { writeFileSync(m.claimRequest, 'claim through independent native connection'); result = { requested: true }; }
    if (input.action === 'change') { assert.equal(q.cancel(m.rows[2].seq), true); result = { cancelled: true }; }
    const assets = createAttachmentStore({ root: m.attachmentRoot, now: () => Date.now() + 100000 });
    if (input.action === 'retain') {
      const retainedPaths = [m.sourceHead, ...m.refs.map((r: any) => r.path), ...(before.destination ? [sessionPaths(m.sessionRoot, before.destination).head, ...m.refs.map((r: any) => join(m.attachmentRoot, before.destination, r.id))] : [])].filter((p: string) => existsSync(p));
      const retainedFiles = retainedPaths.map((path: string) => ({path,hash:hash(path)}));
      await assets.removeSession('source'); if (before.destination) await assets.removeSession(before.destination);
      await assets.sweep({ keep: new Set(), olderThanMs: 0 });
      const pressure = createFileChatSessionStore({ root: m.sessionRoot, lockRoot: m.lockRoot, maxSessions: 1, genId: () => 'retention-pressure-' + process.pid }); pressure.create('codex');
      assert.equal(hash(m.sourceHead), m.sourceHeadHash); assert.deepEqual(m.refs.map((r: any) => hash(r.path)), m.sourceHashes);
      for (const file of retainedFiles) assert.equal(hash(file.path), file.hash, 'staged native head and partial copy bytes survive destructive retention pressure');
      result = { retained: true, retainedFiles };
    }
    if (input.action === 'resume') {
      const r = q.qaTransfers!.reserve(m.command, claim); assert.ok(r);
      result = r.kind === 'committed' ? r : await createQaTransferPreparer(q.qaTransfers!).run(r);
      if ((result as any).kind === 'committed') {
        const receipt = result as any;
        for (const file of receipt.preparation.files) { assert.equal(hash(file.destination), file.hash); assert.equal(statSync(file.source).ino === statSync(file.destination).ino, false); }
        committedState = state(); assert.equal(q.cancel(m.rows[1].seq), true, 'explicitly remove the unselected source row before deleting that chat');
        await assets.removeSession('source'); assert.ok(m.refs.every((r: any) => !existsSync(r.path)), 'source attachments can be removed after publication');
        unlinkSync(m.sourceHead);
        for (const file of receipt.preparation.files) assert.equal(hash(file.destination), file.hash, 'destination owns independent bytes after source deletion');
        assert.deepEqual(q.qaTransfers!.reserve(m.command, claim), receipt, 'receipt replay needs no source head or bytes'); cleanup = { sourceDeleted: !existsSync(m.sourceHead), sourceHashes: m.refs.map((r: any) => hash(r.path)), destinationHashes: state().destinationHashes };
      }
    }
    status({ cold: true, action: input.action, before, result, after: committedState ?? state(), cleanup });
  } finally { q.close(); }
} else {
  let armed = false, operation = '', transaction = false, fired = false;
  let m: any, metadata = '';
  const stop = new Int32Array(new SharedArrayBuffer(4));
  // The parent may still read the admitted snapshot while this actor advances.
  // Publish complete observation bytes; these are not product fault targets.
  const saveMetadata = () => {
    const temporary = metadata + '.next';
    writeFileSync(temporary, JSON.stringify(m), { flag: 'wx' });
    renameSync(temporary, metadata);
  };
  const checkpoint = (point: string) => {
    if (!armed || fired || point !== input.point) return;
    fired = true; m.reached = point; m.insideTransaction = transaction; saveMetadata(); status({ reached: point, metadata, insideTransaction: transaction });
    if (input.fault) throw Error('Reached T18 I/O fault: ' + point);
    if (input.pause) { while (!existsSync(m.release)) Atomics.wait(stop, 0, 0, 5); if (existsSync(m.claimRequest)) { const other = createChatQueueStore({ ...f.deps, qa: {} }); try { assert.ok(other.acknowledge(m.rows[0].seq, claim), 'actual originating owner claims through an independent SQLite handle'); m.independentClaim = true; saveMetadata(); } finally { other.close(); } } } else Atomics.wait(stop, 0, 0);
  };
  const database = (db: SqliteDatabase): SqliteDatabase => ({
    close() { db.close(); }, function(n, f) { db.function!(n, f); },
    exec(sql) { if (operation && /^COMMIT/i.test(sql)) checkpoint(operation + ':commit-before'); db.exec(sql); if (/^BEGIN/i.test(sql)) transaction = true; if (/^(COMMIT|ROLLBACK)/i.test(sql)) transaction = false; if (operation && /^COMMIT/i.test(sql)) checkpoint(operation + ':commit-after'); },
    prepare(sql) { const s = db.prepare(sql); return { get: (...a) => s.get(...a), all: (...a) => s.all(...a), run(...a) { const r = s.run(...a); if (armed && operation) {
      if (/INSERT INTO qa_transfers/i.test(sql)) checkpoint('reservation:row');
      if (/INSERT INTO messages/i.test(sql)) checkpoint('transfer:insert-' + (++m.inserts));
      if (/DELETE FROM messages/i.test(sql)) checkpoint('transfer:delete-' + (++m.deletes));
      if (/UPDATE qa_transfers SET state='committed'/i.test(sql)) checkpoint('transfer:receipt-row');
    } return r; } }; },
  });
  const f = qaQueueFixture(true, database), queue = f.upgrade(), claim = owner(); queue.presence(claim);
  const assets = createAttachmentStore({ root: join(f.home, 'chat-attachments') });
  const refs = [];
  for (let i = 0; i < 2; i++) { const file = join(f.dir, 'picked-' + i + '.txt'); writeFileSync(file, Buffer.alloc(512 * 1024 + 31 + i, 57 + i)); refs.push(await assets.addFile('source', file)); }
  let id = 0;
  const sessions = createFileChatSessionStore({ root: f.fallbackRoot, lockRoot: join(f.home, 'chat-file-locks'), genId: () => id++ === 0 ? 'source' : 'other-' + id });
  const source = sessions.create('codex'); source.nativeSessionId = 'uncertain-source-native'; source.model = 'captured'; source.effort = 'high'; sessions.save(source);
  const rows = Array.from({ length: 3 }, (_, i) => { const r = queue.enqueue({ key: 'source::t' + i, sessionId: 'source', turnId: 't' + i, windowKey: claim.windowKey, origin: i === 2 ? 'review-pane' : 'typed', text: 'whole-message-' + i, attachments: i === 0 ? refs : [] }); assert.ok(r.ok); return r.message; });
  const selected = queue.qaTransfers!.select('source').filter(s => s.seq !== rows[1]!.seq).reverse();
  const command = { sourceSessionId: 'source', recoveryId: 't18-recovery', selected, intent: { provider: 'codex', cwd: f.workspaceRoot, permissionMode: source.mode ?? 'manual', runConfig: { model: 'captured', effort: 'high' } } };
  const sourceHead = sessionPaths(f.fallbackRoot, 'source').head;
  m = { dir: f.dir, home: f.home, workspaceRoot: f.workspaceRoot, globalStorageRoot: f.globalStorageRoot, path: f.path, sessionRoot: f.fallbackRoot, lockRoot: join(f.home, 'chat-file-locks'), attachmentRoot: join(f.home, 'chat-attachments'), refs, rows, command, sourceHead, sourceHeadHash: hash(sourceHead), sourceHashes: refs.map(r => hash(r.path)), inserts: 0, deletes: 0, release: join(f.dir, 'release-t18'), claimRequest: join(f.dir, 'claim-request') };
  metadata = join(f.dir, 't18-metadata.json');
  const transfer = { ...queue.qaTransfers!, reserve(...a: Parameters<NonNullable<typeof queue.qaTransfers>['reserve']>) { operation = 'reservation'; const r = queue.qaTransfers!.reserve(...a); operation = ''; if (r) { m.destination = r.destinationSessionId; saveMetadata(); } checkpoint('reservation:returned'); return r; }, commit(...a: Parameters<NonNullable<typeof queue.qaTransfers>['commit']>) { checkpoint('transfer:verified'); operation = 'transfer'; const r = queue.qaTransfers!.commit(...a); operation = ''; checkpoint('transfer:receipt-returned'); return r; } };
  const originalOpen = nativeQaTransferIo.open;
  const writes = new Map<string, number>();
  nativeQaTransferIo.open = (async (...args: Parameters<typeof originalOpen>) => {
    const fd = await originalOpen(...args), path = String(args[0]);
    const label = () => path.endsWith('.recovery.json') ? 'journal' : m.destination && path === sessionPaths(f.fallbackRoot, m.destination).head ? 'head' : refs.some(r => path === join(m.attachmentRoot, m.destination ?? '', r.id)) ? 'attachment-' + refs.findIndex(r => path === join(m.attachmentRoot, m.destination, r.id)) : m.destination && path === join(m.attachmentRoot, m.destination) ? 'attachment-directory' : '';
    if (Number(args[1]) & 64) checkpoint(label() + ':created');
    return new Proxy(fd, { get(target, key) {
      if (['write','writeFile','sync'].includes(String(key))) return async (...values: unknown[]) => { const value = await (target[key as 'write'] as Function).apply(target, values); const l = label(); if (l) { if (key === 'write') { const n = (writes.get(path) ?? 0) + 1; writes.set(path, n); checkpoint(l + ':write-' + n); } else if (l === 'attachment-directory' && key === 'sync') { const n = (writes.get(path) ?? 0) + 1; writes.set(path, n); checkpoint(l + ':sync-' + n); } else checkpoint(l + ':' + key); } return value; };
      const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value;
    } });
  }) as typeof originalOpen;
  const originalRename = nodeSessionFilesFs.rename, originalSync = nodeSessionFilesFs.syncFile!, originalExclusive = nodeSessionFilesFs.writeExclusive!;
  nodeSessionFilesFs.rename = (a, b) => { if (b.endsWith('.recovery.json')) checkpoint('journal:rename-before'); originalRename(a, b); if (b.endsWith('.recovery.json')) checkpoint('journal:rename-after'); };
  nodeSessionFilesFs.writeExclusive = (p, b) => { originalExclusive(p, b); if (p.includes('.recovery.json.') && p.endsWith('.tmp')) checkpoint('journal:temp'); };
  nodeSessionFilesFs.syncFile = p => { originalSync(p); if (p.includes('.recovery.json.') && p.endsWith('.tmp')) checkpoint('journal:temp-sync'); };
  let listener: ((v: unknown) => void) | undefined, disposed: (() => void) | undefined, generation = 0, current = '', calls = 0;
  const channel: ChatPanelChannel = { setHtml() {}, postMessage(value) { const v = value.payload; if (v.type === 'session-restored') { if (armed && v.sessionId !== 'source') checkpoint('view:before'); current = v.sessionId; generation = v.viewGeneration ?? 0; if (armed && v.sessionId !== 'source') { m.switched = current; checkpoint('view:after'); } } }, onMessage(fn) { listener = fn; }, onDidDispose(fn) { disposed = fn; }, reveal() {}, dispose() { disposed?.(); } };
  const providers: ProviderRegistry = { available: ['codex'], get: () => ({ async *run() { calls++; }, async *resume() { calls++; }, cancel() {}, decide() { calls++; return { delivered: true }; }, capabilities: { resume: true } }) };
  const host = createChatPanelHost({ createPanel: () => channel, providers, store: sessions, qaRepoKey: basename(f.path, '.sqlite'), cwd: () => f.workspaceRoot, queue: runner => createSessionQueueWorker({ store: { ...queue, qaTransfers: transfer }, claim, runner, now: () => Date.now(), timers: { setTimeout: () => 0, clearTimeout() {} }, qaAdmission: { intent: () => undefined, capability: sessions.qa! } }) });
  try {
    host.open(); listener?.({ v: 1, payload: { type: 'open-chat', chatId: 'source' } }); assert.equal(current, 'source');
    m.sourceHeadHash = hash(sourceHead); saveMetadata(); status({ admitted: true, metadata }); armed = true;
    const work = host.recoverQueuedChat({ repoKey: basename(f.path, '.sqlite'), sessionId: 'source', viewGeneration: generation, recoveryId: command.recoveryId, selected });
    if (input.mode === 'new-view') listener?.({ v: 1, payload: { type: 'new-chat', provider: 'codex' } });
    const result = await work; assert.equal(calls, 0); if (input.mode === 'new-view') assert.notEqual(current, result?.destinationSessionId);
    status({ done: true, result, current, calls });
  } catch (e) { status({ done: true, error: String(e), calls }); }
  finally { armed = false; nativeQaTransferIo.open = originalOpen; nodeSessionFilesFs.rename = originalRename; nodeSessionFilesFs.syncFile = originalSync; nodeSessionFilesFs.writeExclusive = originalExclusive; host.dispose(); queue.close(); f.legacy.close(); }
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createChatQueueStore, StoreUnavailable } from '../chat-queue-store.js';
import type { NewMessage, SqliteDatabase } from '../chat-queue-store.js';
import type { QaCutoverAuthority, QaCutoverInventory } from '../qa-queue-schema.js';
import { observeProcess } from '../session-lock.js';
import { createQueueFactory } from '../chat-queue-setup.js';
import { qaNativeTemp } from './qa-native-temp.js';

const open = (path: string): SqliteDatabase => new DatabaseSync(path) as unknown as SqliteDatabase;
const message = (id: string): NewMessage => ({ key: id + '::' + id, sessionId: id, turnId: id, windowKey: 'old', origin: 'typed', text: 'message-' + id, attachments: [] });
function fixture() {
  const dir = qaNativeTemp('queue-v4-'), path = join(dir, 'queue.sqlite');
  const deps = { path, openDatabase: open, now: () => 1000, pluginVersion: 'test', mode: 'session-leases' as const, protectLegacyWriters: true };
  const legacy = createChatQueueStore(deps);
  const inventory: QaCutoverInventory = { queuePath: path, generation: 'fixture-cold-start', mode: 'controlled-cold-start',
    hostRegistryProof: 'owned-host-census', sessionLockProof: 'owned-session-lock-census', headWriterProof: 'owned-head-writer-census', writers: [], noChildProofs: [] };
  let held = true;
  const authority: QaCutoverAuthority = { capture: () => structuredClone(inventory), holds: value => held && value.generation === inventory.generation };
  return { dir, path, deps, legacy, inventory, authority, upgrade: () => createChatQueueStore({ ...deps, qa: { authority } }),
    set held(v: boolean) { held = v; }, close: () => { legacy.close(); rmSync(dir, { recursive: true, force: true }); } };
}

test('protected Q&A schema4 migration preserves ordinary rows and fences open v3 writers', () => {
  const f = fixture(); const old = new DatabaseSync(f.path); old.function('insrc_queue_v3_writer', () => 1);
  try {
    assert.ok(f.legacy.enqueue(message('first')).ok); assert.ok(f.legacy.enqueue(message('second')).ok);
    old.exec("UPDATE messages SET state='retrying',attempts=2,next_attempt_at=1234,error='retained' WHERE session_id='first'");
    const before = old.prepare('SELECT * FROM messages ORDER BY seq').all();
    const prepared = old.prepare("INSERT INTO presence(window_key,pid,heartbeat_at) VALUES ('stale',1000000000,1)");
    const upgraded = f.upgrade();
    try {
      assert.deepEqual(old.prepare('SELECT * FROM messages ORDER BY seq').all(), before);
      const backupPath = old.prepare("SELECT value FROM meta WHERE key='qa_backup_path'").get()!['value'] as string;
      assert.ok(existsSync(backupPath));
      const backup = new DatabaseSync(backupPath, { readOnly: true });
      try { assert.deepEqual(backup.prepare('SELECT * FROM messages ORDER BY seq').all(), before); assert.equal(backup.prepare("SELECT value FROM meta WHERE key='schema_version'").get()!['value'], '3'); }
      finally { backup.close(); }
      assert.throws(() => prepared.run(), /insrc_queue_v4_writer/);
      for (const table of ['messages', 'presence', 'meta', 'session_leases', 'qa_gates', 'qa_continuations', 'qa_attempts', 'qa_controls', 'qa_transfers'])
        assert.throws(() => old.exec(`DELETE FROM ${table}`), /insrc_queue_v4_writer/, table);
      const refused = f.legacy.enqueue(message('old-writer'));
      assert.ok(!refused.ok && refused.reason === 'unavailable' && /newer plugin/.test(refused.note));
      assert.ok(upgraded.enqueue(message('new-writer')).ok);
    } finally { upgraded.close(); }
    const reopened = createChatQueueStore({ ...f.deps, qa: {} });
    try { assert.equal(reopened.list().length, 3); } finally { reopened.close(); }
    assert.throws(() => createChatQueueStore(f.deps), StoreUnavailable, 'older queue cannot silently reopen schema4');
    const raw = new DatabaseSync(f.path); raw.function('insrc_queue_v3_writer', () => 1); raw.function('insrc_queue_v4_writer', () => 1);
    try { raw.exec('DROP TRIGGER queue_v4_messages_insert'); } finally { raw.close(); }
    assert.throws(() => createChatQueueStore({ ...f.deps, qa: {} }), /incomplete schema4/);
  } finally { old.close(); f.close(); }
});

test('Q&A cutover refuses unproven old hosts and native processes', async () => {
  const f = fixture();
  const child = spawn(process.execPath, ['-e', "process.stdout.write('ready');setInterval(()=>{},10000)"], { stdio: ['ignore', 'pipe', 'pipe'] });
  const closed = once(child, 'close');
  try {
    await once(child.stdout!, 'data'); assert.ok(child.pid);
    const observation = observeProcess(child.pid); assert.equal(observation.kind, 'present');
    if (observation.kind !== 'present') throw Error('native start identity unavailable');
    const physical: QaCutoverAuthority = { ...f.authority, capture: path => ({ ...f.inventory, queuePath: path,
      writers: [{ kind: 'head-writer', reference: 'owned-head-writer', pid: child.pid!, startedAt: observation.startedAt }] }) };
    assert.throws(() => createChatQueueStore({ ...f.deps, qa: { authority: physical } }), /positive exit proof/);
    f.legacy.presence({ windowKey: 'old', pid: 1000000000, pidStartedAt: 1 });
    const enqueued = f.legacy.enqueue(message('owned')); assert.ok(enqueued.ok);
    const lease = f.legacy.acknowledge(enqueued.message.seq, { windowKey: 'old', pid: 1000000000, pidStartedAt: 1 }); assert.ok(lease);
    assert.ok(f.legacy.attachCli(lease, { pid: child.pid, startedAt: observation.startedAt }));
    assert.throws(f.upgrade, /positive exit proof/);
    assert.equal(f.legacy.list().length, 1, 'failed pre-cutover qualification keeps ordinary schema3 usable');
    child.kill('SIGTERM'); await closed;
    const upgraded = f.upgrade(); upgraded.close();
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await closed; f.close();
  }
  const missing = fixture();
  try {
    assert.throws(() => createChatQueueStore({ ...missing.deps, qa: {} }), /inventory unavailable/);
    for (const observe of [() => ({ kind: 'unknown' as const }), () => ({ kind: 'present' as const, startedAt: 1 })]) {
      const claim = { windowKey: 'old', pid: 1000000000, pidStartedAt: 1 }; missing.legacy.presence(claim);
      assert.throws(() => createChatQueueStore({ ...missing.deps, observe, qa: { authority: missing.authority } }), /positive exit proof/);
    }
    missing.held = false; assert.throws(missing.upgrade, /complete current/);
    missing.held = true;
    const incomplete: QaCutoverAuthority = { ...missing.authority, capture: path => ({ ...missing.inventory, queuePath: path, headWriterProof: '' }) };
    assert.throws(() => createChatQueueStore({ ...missing.deps, qa: { authority: incomplete } }), /complete current/);
    assert.ok(missing.legacy.enqueue(message('still-available')).ok);
  } finally { missing.close(); }
});

test('schema4 lease constraints and no-child proof do not infer missing receipt safety', () => {
  const f = fixture();
  try {
    const claim = { windowKey: 'old', pid: 1000000000, pidStartedAt: 1 };
    f.legacy.presence(claim); const message = f.legacy.enqueue({ key: 'old::turn', sessionId: 'old', turnId: 'turn', windowKey: 'old', origin: 'typed', text: 'retained', attachments: [] });
    assert.ok(message.ok); const token = f.legacy.acknowledge(message.message.seq, claim); assert.ok(token);
    assert.throws(f.upgrade, /no complete CLI\/no-child proof/);
    const authority: QaCutoverAuthority = { ...f.authority, capture: path => ({ ...f.inventory, queuePath: path,
      noChildProofs: [{ epoch: token.epoch, reference: 'owned-lifetime-no-child' }] }) };
    const upgraded = createChatQueueStore({ ...f.deps, qa: { authority } });
    try {
      const raw = new DatabaseSync(f.path); raw.function('insrc_queue_v3_writer', () => 1); raw.function('insrc_queue_v4_writer', () => 1);
      try {
        assert.equal(raw.prepare('PRAGMA journal_mode').get()!['journal_mode'], 'wal');
        assert.throws(() => raw.prepare('UPDATE session_leases SET seq=NULL,continuation_key=NULL').run(), /CHECK/);
        assert.throws(() => raw.prepare("UPDATE session_leases SET continuation_key='both'").run(), /CHECK/);
        const old = raw.prepare('SELECT * FROM session_leases').get()!; assert.equal(old['seq'], token.seq); assert.equal(old['continuation_key'], null);
      } finally { raw.close(); }
    } finally { upgraded.close(); }
  } finally { f.close(); }
  const ordinary = fixture();
  try {
    const notifications: string[] = [];
    const factory = createQueueFactory({ ...ordinary.deps, qa: {}, claim: { windowKey: 'current', pid: process.pid },
      isAlive: () => true, notify: note => notifications.push(note), log: { warn() {}, error() {} } });
    assert.ok(factory); assert.deepEqual(notifications, [], 'unavailable optional cutover does not disable ordinary chat');
    const worker = factory({ run: async () => { throw Error('not dispatched'); } }); worker.dispose();
    assert.ok(ordinary.legacy.enqueue(message('ordinary-still-works')).ok);
  } finally { ordinary.close(); }
});

test('Q&A cutover rejects backup races and verifies complete persisted fencing', () => {
  const f = fixture();
  try {
    assert.ok(f.legacy.enqueue(message('before-backup')).ok);
    const raced = (path: string): SqliteDatabase => {
      const db = open(path);
      return { exec: sql => db.exec(sql), close: () => db.close(), function: (name, fn) => db.function!(name, fn),
        prepare(sql) {
          const statement = db.prepare(sql);
          if (sql !== 'VACUUM INTO ?') return statement;
          return { get: (...args) => statement.get(...args), all: (...args) => statement.all(...args), run(...args) {
            const result = statement.run(...args); assert.ok(f.legacy.enqueue(message('during-backup')).ok); return result;
          } };
        } };
    };
    assert.throws(() => createChatQueueStore({ ...f.deps, openDatabase: raced, qa: { authority: f.authority } }), /queue changed during Q&A backup/);
    assert.equal(f.legacy.list().length, 2);
    const upgraded = f.upgrade(); upgraded.close();
    const raw = new DatabaseSync(f.path); raw.function('insrc_queue_v3_writer', () => 1); raw.function('insrc_queue_v4_writer', () => 1);
    try {
      raw.exec('DROP TRIGGER queue_v4_messages_insert');
      raw.exec('CREATE TRIGGER queue_v4_messages_insert BEFORE INSERT ON messages BEGIN SELECT insrc_queue_v4_writer() WHERE 0; END');
    } finally { raw.close(); }
    assert.throws(() => createChatQueueStore({ ...f.deps, qa: {} }), /incomplete schema4 writer fencing/, 'merely mentioning the function does not establish a working fence');
    const notices: string[] = [];
    assert.equal(createQueueFactory({ ...f.deps, qa: {}, claim: { windowKey: 'current', pid: process.pid }, isAlive: () => true,
      notify: note => notices.push(note), log: { warn() {}, error() {} } }), undefined);
    assert.match(notices[0]!, /incomplete schema4 writer fencing/, 'failed fallback retains the actionable v4 cause');
  } finally { f.close(); }
});

test('schema4 interruption preserves schema3 and retained backup without downgrade repair', () => {
  const f = fixture();
  try {
    assert.ok(f.legacy.enqueue(message('preserved')).ok);
    const faulty = (path: string): SqliteDatabase => {
      const db = new DatabaseSync(path);
      return { exec(sql) { if (sql.startsWith('CREATE TABLE qa_controls')) throw Error('owned migration fault'); db.exec(sql); },
        prepare: sql => db.prepare(sql) as unknown as ReturnType<SqliteDatabase['prepare']>, close: () => db.close(), function: (name, fn) => db.function(name, fn) };
    };
    assert.throws(() => createChatQueueStore({ ...f.deps, openDatabase: faulty, qa: { authority: f.authority } }), /owned migration fault/);
    assert.equal(f.legacy.list().length, 1);
    assert.ok(readdirSync(f.dir).some(name => name.includes('.pre-v4-')), 'failed migration backup remains evidence');
    const raw = new DatabaseSync(f.path);
    try { assert.equal(raw.prepare("SELECT value FROM meta WHERE key='schema_version'").get()!['value'], '3'); assert.equal(raw.prepare("SELECT 1 FROM sqlite_schema WHERE name='qa_gates'").get(), undefined); }
    finally { raw.close(); }
    const upgraded = f.upgrade(); upgraded.close();
    assert.throws(() => createChatQueueStore({ ...f.deps, qa: {}, openDatabase: path => { const db = open(path); return { exec: sql => db.exec(sql), prepare: sql => db.prepare(sql), close: () => db.close() }; } }), /runtime cannot safely/);
  } finally { f.close(); }
});

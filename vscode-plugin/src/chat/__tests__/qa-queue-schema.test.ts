import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readdirSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createChatQueueStore, StoreUnavailable } from '../chat-queue-store.js';
import type { NewMessage, SqliteDatabase } from '../chat-queue-store.js';
import type { QaCutoverAuthority } from '../qa-queue-schema.js';
import { createQaColdStartAuthority, nativeQaDomain } from '../qa-cutover-census.js';
import { observeProcess } from '../session-lock.js';
import { createQueueFactory } from '../chat-queue-setup.js';
import { qaQueueFixture as fixture } from './qa-queue-fixture.js';
import { createFileChatSessionStore, nodeSessionFilesFs, sessionPaths } from '../session-file-store.js';
import { createQaFileBinding } from '../qa-session-store.js';
import { qaPending } from './qa-session-fixture.js';
import { createQaStorageRegistration, registerQaStorageFunction } from '../qa-storage-inventory.js';
import { projectChatSessionsRoot } from '../project-local-store.js';
import { createHash } from 'node:crypto';

const open = (path: string): SqliteDatabase => new DatabaseSync(path) as unknown as SqliteDatabase;
const message = (id: string): NewMessage => ({ key: id + '::' + id, sessionId: id, turnId: id, windowKey: 'old', origin: 'typed', text: 'message-' + id, attachments: [] });

const titles = [
  'protected Q&A schema4 migration preserves ordinary rows and fences open v3 writers',
  'Q&A cutover refuses unproven old hosts and native processes',
  'schema4 lease constraints and no-child proof do not infer missing receipt safety',
  'Q&A cutover rejects backup races and verifies complete persisted fencing',
  'schema4 interruption preserves schema3 and retained backup without downgrade repair',
  'Q&A cutover tolerates unrelated process churn while binding actual writer identities',
];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  // A real kernel PID namespace provides complete native cold-start coverage
  // without stopping or hiding any host IDE/CLI session. No fake census callbacks.
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' };
    delete env['NODE_TEST_CONTEXT'];
    const result = spawnSync('unshare', ['-Urpf', '--mount-proc', '--kill-child=SIGKILL', process.execPath,
      '--import', 'tsx', '--test', '--test-reporter=tap', '--test-name-pattern=' + title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), fileURLToPath(import.meta.url)],
      { env, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /# fail 0/);
  });
} else {

test('Q&A cutover tolerates unrelated process churn while binding actual writer identities', async () => {
  const f = fixture();
  const children: ReturnType<typeof spawn>[] = [];
  const start = async (command: string, args: string[], detached = false) => {
    const child = spawn(command, args, { stdio: 'ignore', detached });
    children.push(child);
    await once(child, 'spawn');
    assert.ok(child.pid);
    return child;
  };
  const stop = async (child: ReturnType<typeof spawn>) => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const closed = once(child, 'close'); child.kill(); await closed;
  };
  try {
    const inventory = f.authority.capture(f.path);
    assert.ok(f.authority.holds(inventory));
    const unrelated = await start('/usr/bin/sleep', ['30']);
    assert.ok(f.authority.holds(inventory), 'unrelated process start must preserve the permit');
    await stop(unrelated);
    assert.ok(f.authority.holds(inventory), 'unrelated process exit must preserve the permit');

    const host = await start(process.execPath, ['-e', 'setInterval(()=>{},10000)', '--', '--type=extensionHost']);
    assert.equal(f.authority.holds(inventory), false, 'a newly detected IDE host invalidates the permit');
    assert.match(f.authority.refusalReason?.() ?? '', /writer identities/);
    await stop(host);

    const referenced = await start('/usr/bin/sleep', ['30'], true);
    const recorded = f.authority.capture(f.path, [], [referenced.pid!]);
    assert.ok(f.authority.holds(recorded));
    await stop(referenced);
    assert.equal(f.authority.holds(recorded), false, 'a referenced host lifetime change invalidates its permit');

    const groupMember = await start('/usr/bin/sleep', ['30'], true);
    const group = f.authority.capture(f.path, [groupMember.pid!]);
    assert.ok(group.writers.some(w => w.pid === groupMember.pid && w.reference.startsWith('native-group:')));
    assert.ok(f.authority.holds(group));
    await stop(groupMember);
    assert.equal(f.authority.holds(group), false, 'a referenced process group change invalidates its permit');
    f.authority.release?.();

    // Start an unrelated process inside the actual queue backup window. The
    // verifier rechecks its authority before schema mutation and commit.
    const duringBackup = (path: string): SqliteDatabase => {
      const db = open(path);
      return { exec: sql => db.exec(sql), close: () => db.close(), function: (name, fn) => db.function!(name, fn),
        prepare(sql) {
          const statement = db.prepare(sql);
          if (sql !== 'VACUUM INTO ?') return statement;
          return { get: (...args) => statement.get(...args), all: (...args) => statement.all(...args), run(...args) {
            const result = statement.run(...args);
            children.push(spawn('/usr/bin/sleep', ['30'], { stdio: 'ignore' }));
            return result;
          } };
        } };
    };
    const upgraded = createChatQueueStore({ ...f.deps, openDatabase: duringBackup, qa: { authority: f.authority } });
    upgraded.close();
    const raw = new DatabaseSync(f.path, { readOnly: true });
    try { assert.equal(raw.prepare("SELECT value FROM meta WHERE key='schema_version'").get()!['value'], '4'); }
    finally { raw.close(); }
  } finally {
    f.authority.release?.();
    for (const child of children) await stop(child);
    f.close();
  }
});

test('protected Q&A schema4 migration preserves ordinary rows and fences open v3 writers', async () => {
  const f = fixture(); const old = new DatabaseSync(f.path); old.function('insrc_queue_v3_writer', () => 1);
  try {
    assert.throws(() => old.prepare('DELETE FROM presence').run(), /insrc_queue_inventory_writer/, 'pre-feature writers cannot enter a queue tracked from birth');
    registerQaStorageFunction(old as unknown as SqliteDatabase, f.path, f.storageRegistration);
    assert.equal(old.prepare('PRAGMA synchronous').get()!['synchronous'], 2, 'native registration is durable before physical head writes');
    // Neither caller-selected roots nor a hash-only census can authorize cutover.
    // Every updated head writer must honor the same exclusive admission fence.
    const lockRoot = join(f.home, 'chat-file-locks');
    const stores = [f.localRoot, f.fallbackRoot].map((root, index) => {
      const id = 'root-' + index, repoKey = '/repo';
      const store = createFileChatSessionStore({ root, lockRoot, repoKey, genId: () => id });
      const session = store.create('codex'), paths = sessionPaths(root, id);
      const pending = qaPending({ repoKey, sessionId: id });
      const proof = { originTurnId: pending.identity.originTurnId, nativeSessionId: id, terminalObserved: true, processExitVerified: true };
      const binding = createQaFileBinding({ root, lockRoot, paths, fs: nodeSessionFilesFs,
        context: { identity: pending.identity, currentViewGeneration: () => 1, owns: () => true, verifiesProducer: () => true } });
      return { store, session, paths, binding, command: { kind: 'admit' as const, identity: pending.identity, request: pending.request, proof } };
    });
    const inventory = f.authority.capture(f.path); assert.ok(f.authority.holds(inventory));
    try {
      assert.throws(() => createChatQueueStore(f.deps), /storage inventory coverage/, 'a new host cannot register while maintenance owns the global fence');
      for (const entry of stores) {
        const before = readFileSync(entry.paths.head, 'utf8');
        assert.throws(() => entry.store.save({ ...entry.session, title: 'must not publish' }));
        const refused = await entry.binding.commitHost(entry.command); assert.ok(!refused.ok && refused.code === 'storage');
        assert.equal(readFileSync(entry.paths.head, 'utf8'), before);
      }
      const late = createFileChatSessionStore({ root: join(f.dir, 'late'), lockRoot, repoKey: '/repo', genId: () => 'late' });
      assert.throws(() => late.create('codex'), 'new writers cannot enter during cutover');
    } finally { f.authority.release?.(); }
    assert.equal(f.authority.holds(inventory), false, 'a released permit never authorizes an old census');
    for (const entry of stores) {
      entry.store.save({ ...entry.session, title: 'released' });
      assert.ok((await entry.binding.commitHost(entry.command)).ok, 'ordinary and conditional writes resume after fence release');
    }
    assert.ok(f.legacy.enqueue(message('first')).ok); assert.ok(f.legacy.enqueue(message('second')).ok);
    const writer = new DatabaseSync(f.path); writer.function('insrc_queue_v3_writer', () => 1); registerQaStorageFunction(writer as unknown as SqliteDatabase, f.path, f.storageRegistration);
    try { writer.exec("UPDATE messages SET state='retrying',attempts=2,next_attempt_at=1234,error='retained' WHERE session_id='first'"); } finally { writer.close(); }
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
    const domainDb = new DatabaseSync(f.path); domainDb.function('insrc_queue_v3_writer', () => 1); registerQaStorageFunction(domainDb as unknown as SqliteDatabase, f.path, f.storageRegistration); domainDb.function('insrc_queue_v4_writer', () => 1);
    const currentDomain = nativeQaDomain(), previous = { ...JSON.parse(currentDomain), boot: '00000000-0000-0000-0000-000000000000' };
    try { domainDb.prepare("UPDATE meta SET value=? WHERE key='qa_native_domain'").run(JSON.stringify(previous)); } finally { domainDb.close(); }
    const afterBoot = createChatQueueStore({ ...f.deps, qa: {} }); afterBoot.close();
    assert.equal(old.prepare("SELECT value FROM meta WHERE key='qa_native_domain'").get()!['value'], currentDomain, 'verified new boot refreshes the persisted native domain');
    assert.throws(() => createChatQueueStore(f.deps), StoreUnavailable, 'older queue cannot silently reopen schema4');
    const raw = new DatabaseSync(f.path); raw.function('insrc_queue_v3_writer', () => 1); registerQaStorageFunction(raw as unknown as SqliteDatabase, f.path, f.storageRegistration); raw.function('insrc_queue_v4_writer', () => 1);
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
    const headLocks = join(f.home, 'chat-file-locks'); mkdirSync(headLocks, { recursive: true });
    const headWriter = join(headLocks, 'owned-head-writer');
    writeFileSync(headWriter, JSON.stringify({ pid: child.pid, token: 'owned', acquiredAt: Date.now() }));
    assert.throws(f.upgrade, /positive exit proof/);
    rmSync(headWriter);
    // A second native workspace/profile keeps its footprint after its connection closes.
    // None of these checkpoints has SQL or global-lock receipts to mask missing root coverage.
    const sibling = join(f.workspaceRoot, 'nested'), secondProfile = join(f.dir, 'second-profile');
    // A nested workspace shares a queue only when native Git resolves both
    // folders to the same repository. Outside Git they are distinct identities.
    const initialized = spawnSync('git', ['init', '--quiet', f.workspaceRoot], { encoding: 'utf8' });
    assert.equal(initialized.status, 0, initialized.stderr);
    mkdirSync(sibling, { recursive: true });
    const secondRegistration = createQaStorageRegistration({ insrcHome: f.home, workspaceRoot: sibling, globalStorageRoot: secondProfile });
    assert.equal(secondRegistration.queuePath, f.path);
    createChatQueueStore({ ...f.deps, storageRegistration: secondRegistration }).close();
    const catalogue = new DatabaseSync(f.path); catalogue.function('insrc_queue_v3_writer', () => 1);
    registerQaStorageFunction(catalogue as unknown as SqliteDatabase, f.path, f.storageRegistration);
    try {
      assert.throws(() => catalogue.exec("DELETE FROM meta WHERE key GLOB 'qa_storage_host/*'"), /immutable storage inventory/);
      assert.throws(() => catalogue.exec("UPDATE meta SET value='{}' WHERE key GLOB 'qa_storage_host/*'"), /immutable storage inventory/);
      const entry = catalogue.prepare("SELECT key,value FROM meta WHERE key GLOB 'qa_storage_host/*' LIMIT 1").get()!;
      assert.throws(() => catalogue.prepare('INSERT OR REPLACE INTO meta(key,value) VALUES (?,?)').run(entry['key'] as string, '{}'), /immutable storage inventory/, 'REPLACE must not bypass deletion protection when recursive triggers are off');
      assert.throws(() => catalogue.prepare("UPDATE OR REPLACE meta SET key=?,value='{}' WHERE key='created_by'").run(entry['key'] as string), /immutable storage inventory/, 'an unrelated key cannot replace a registered footprint');
      assert.equal(catalogue.prepare('SELECT value FROM meta WHERE key=?').get(entry['key'] as string)!['value'], entry['value']);
    } finally { catalogue.close(); }
    const roots = [f.localRoot, f.fallbackRoot, projectChatSessionsRoot(sibling), join(secondProfile, 'chat-sessions', createHash('sha256').update(sibling).digest('hex').slice(0, 16))];
    for (const root of roots) {
      mkdirSync(root, { recursive: true }); const head = join(root, 'unproven.head.json');
      const missing = JSON.stringify({ v: 1, id: 'unproven', liveTurn: { ownerHostPid: 1000000000 } });
      writeFileSync(head, missing);
      assert.throws(f.upgrade, /no verified CLI lifetime receipt/, root);
      assert.equal(readFileSync(head, 'utf8'), missing, 'qualification preserves the uncertain checkpoint');
      writeFileSync(head, JSON.stringify({ v: 1, id: 'unproven', liveTurn: { ownerHostPid: 1000000000, pid: child.pid, startedAt: observation.startedAt } }));
      assert.throws(f.upgrade, /positive exit proof/, root);
      rmSync(head);
    }
    f.legacy.presence({ windowKey: 'old', pid: 1000000000, pidStartedAt: 1 });
    const enqueued = f.legacy.enqueue(message('owned')); assert.ok(enqueued.ok);
    const lease = f.legacy.acknowledge(enqueued.message.seq, { windowKey: 'old', pid: 1000000000, pidStartedAt: 1 }); assert.ok(lease);
    assert.ok(f.legacy.attachCli(lease, { pid: child.pid, startedAt: observation.startedAt }));
    assert.throws(f.upgrade, /positive exit proof/);
    assert.equal(f.legacy.list().length, 1, 'failed pre-cutover qualification keeps ordinary schema3 usable');
    child.kill('SIGTERM'); await closed;
    const unregistered = spawn(process.execPath, ['-e', "process.stdout.write('ready');setInterval(()=>{},10000)", '--', '--type=extensionHost'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const hostClosed = once(unregistered, 'close');
    try {
      await once(unregistered.stdout!, 'data');
      assert.throws(f.upgrade, /positive exit proof/, 'unregistered native IDE hosts are included without SQL or lock receipts');
    } finally { unregistered.kill('SIGTERM'); await hostClosed; }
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
    const incomplete: QaCutoverAuthority = { capture: path => ({ queuePath: path, generation: 'fake', mode: 'controlled-cold-start', hostRegistryProof: 'fake', sessionLockProof: 'fake', headWriterProof: 'fake', writers: [] }), holds: () => true };
    assert.throws(() => createChatQueueStore({ ...missing.deps, qa: { authority: incomplete } }), /verified native census/);
    const locks = join(missing.home, 'chat-file-locks'); mkdirSync(locks, { recursive: true });
    const damaged = join(locks, 'damaged'); writeFileSync(damaged, '<absent>');
    assert.throws(missing.upgrade, /damaged physical lock/, 'file text cannot masquerade as an absent census entry'); rmSync(damaged);
    const heads = join(missing.home, 'chat-sessions'); mkdirSync(heads, { recursive: true });
    const uncertain = join(heads, 'uncertain.head.json'); writeFileSync(uncertain, JSON.stringify({ v: 1, id: 'uncertain', liveTurn: { ownerHostPid: 1000000000 } }));
    assert.throws(missing.upgrade, /no verified CLI lifetime receipt/); rmSync(uncertain);
    const raw = new DatabaseSync(missing.path); raw.function('insrc_queue_v3_writer', () => 1); registerQaStorageFunction(raw as unknown as SqliteDatabase, missing.path, missing.storageRegistration);
    try { raw.prepare("UPDATE meta SET value='outside-pid-domain' WHERE key='qa_native_domain'").run(); }
    finally { raw.close(); }
    assert.throws(missing.upgrade, /PID domain/, 'an isolated census cannot qualify an outside queue');
    assert.ok(missing.legacy.enqueue(message('still-available')).ok);
  } finally { missing.close(); }
  const legacy = fixture(false);
  try {
    assert.ok(legacy.legacy.enqueue(message('ordinary-legacy')).ok);
    // Even a genuine registration today cannot certify old, unregistered history.
    createChatQueueStore({ ...legacy.deps, storageRegistration: legacy.storageRegistration }).close();
    assert.throws(() => createChatQueueStore({ ...legacy.deps, storageRegistration: legacy.storageRegistration, qa: { authority: legacy.authority } }), /storage inventory coverage/);
    assert.equal(legacy.legacy.list().length, 1);
    assert.ok(legacy.legacy.enqueue(message('still-ordinary')).ok);
  } finally { legacy.close(); }
});

test('schema4 lease constraints and no-child proof do not infer missing receipt safety', () => {
  const f = fixture();
  try {
    const claim = { windowKey: 'old', pid: 1000000000, pidStartedAt: 1 };
    f.legacy.presence(claim); const message = f.legacy.enqueue({ key: 'old::turn', sessionId: 'old', turnId: 'turn', windowKey: 'old', origin: 'typed', text: 'retained', attachments: [] });
    assert.ok(message.ok); const token = f.legacy.acknowledge(message.message.seq, claim); assert.ok(token);
    assert.throws(f.upgrade, /no complete CLI lifetime proof/);
    const fake: QaCutoverAuthority = { ...f.authority, capture: path => ({ ...f.authority.capture(path), noChildProofs: [{ epoch: token.epoch, reference: 'arbitrary' }] }) };
    assert.throws(() => createChatQueueStore({ ...f.deps, qa: { authority: fake } }), /verified native census/);
  } finally { f.close(); }
  const constraints = fixture();
  try {
    const queued = constraints.legacy.enqueue(message('constraint')); assert.ok(queued.ok);
    const upgraded = constraints.upgrade();
    try {
      const raw = new DatabaseSync(constraints.path); raw.function('insrc_queue_v3_writer', () => 1); registerQaStorageFunction(raw as unknown as SqliteDatabase, constraints.path, constraints.storageRegistration); raw.function('insrc_queue_v4_writer', () => 1);
      try {
        assert.equal(raw.prepare('PRAGMA journal_mode').get()!['journal_mode'], 'wal');
        raw.prepare('INSERT INTO session_leases(session_id,seq,epoch,window_key,pid,heartbeat_at) VALUES (?,?,?,?,?,?)')
          .run('constraint', queued.message.seq, 'qualified-v4', 'new', process.pid, 1);
        assert.throws(() => raw.prepare('UPDATE session_leases SET seq=NULL,continuation_key=NULL').run(), /CHECK/);
        assert.throws(() => raw.prepare("UPDATE session_leases SET continuation_key='both'").run(), /CHECK/);
        const old = raw.prepare('SELECT * FROM session_leases').get()!; assert.equal(old['seq'], queued.message.seq); assert.equal(old['continuation_key'], null);
      } finally { raw.close(); }
    } finally { upgraded.close(); }
  } finally { constraints.close(); }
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
    const raw = new DatabaseSync(f.path); raw.function('insrc_queue_v3_writer', () => 1); registerQaStorageFunction(raw as unknown as SqliteDatabase, f.path, f.storageRegistration); raw.function('insrc_queue_v4_writer', () => 1);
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
    assert.ok(readdirSync(join(f.home, 'chat-queue')).some(name => name.includes('.pre-v4-')), 'failed migration backup remains evidence');
    const raw = new DatabaseSync(f.path);
    try { assert.equal(raw.prepare("SELECT value FROM meta WHERE key='schema_version'").get()!['value'], '3'); assert.equal(raw.prepare("SELECT 1 FROM sqlite_schema WHERE name='qa_gates'").get(), undefined); }
    finally { raw.close(); }
    const upgraded = f.upgrade(); upgraded.close();
    assert.throws(() => createChatQueueStore({ ...f.deps, qa: {}, openDatabase: path => { const db = open(path); return { exec: sql => db.exec(sql), prepare: sql => db.prepare(sql), close: () => db.close() }; } }), /runtime cannot safely/);
  } finally { f.close(); }
});
}

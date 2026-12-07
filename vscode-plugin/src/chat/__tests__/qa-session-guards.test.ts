import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createFileChatSessionStore, migrateChatSessionsFromMemento, sessionPaths } from '../session-file-store.js';
import type { SessionFilesFs } from '../session-file-store.js';
import { createFallbackEvictionGuard, createMementoChatSessionStore, createMergedChatSessionStore, createVerifiedStore, shouldRemoveAssetsOnEvict, INDEX_KEY, SESSION_PREFIX } from '../session-store.js';
import type { ChatSession, MementoLike } from '../session-store.js';
import type { QaRecord } from '../../../../src/shared/chat-qa.js';
import { parseQaProtectedHead, QaSessionWriteRefused } from '../qa-session-guards.js';
import { fakeSessionFs } from './fake-session-fs.js';
import { qaPending, qaResolved, qaScope, qaState } from './qa-session-fixture.js';

function fixture() {
  const locks = mkdtempSync(join(tmpdir(), 'insrc-qa-guards-')), root = '/sessions';
  const fake = fakeSessionFs(), events: string[] = []; let next = 0;
  const fs: SessionFilesFs = { ...fake.fs,
    writeExclusive(path, data) { if (fake.files.has(path)) throw new Error('EEXIST'); fake.fs.writeText(path, data); },
    syncFile(path) { assert.ok(fake.files.has(path)); events.push('sync-file:' + path); },
    syncDirectory(path) { events.push('sync-dir:' + path); },
    rename(from, to) { events.push('rename:' + to); fake.fs.rename(from, to); },
  };
  const make = (maxSessions?: number) => createFileChatSessionStore({ root, lockRoot: locks, fs, repoKey: qaScope.repoKey,
    genId: () => next++ === 0 ? qaScope.sessionId : 'session' + next, ...(maxSessions === undefined ? {} : { maxSessions }) });
  const original = make(), held = original.create('codex');
  held.transcript.push({ role: 'user', text: 'Original message', at: held.createdAt }); original.save(held);
  const paths = sessionPaths(root, held.id);
  const seed = (state: unknown) => { const h = JSON.parse(fake.files.get(paths.head)!); h.qaState = state; fake.files.set(paths.head, JSON.stringify(h)); };
  seed(qaState([qaPending()]));
  const store = make(); fake.clear(); events.length = 0;
  return { root, locks, fake, fs, events, paths, held, store, make, seed,
    head: () => JSON.parse(fake.files.get(paths.head)!) as ChatSession,
    close: () => rmSync(locks, { recursive: true, force: true }) };
}
function memento(values: Map<string, unknown>): MementoLike {
  return { get: <T>(key: string) => values.get(key) as T | undefined, update: (key, value) => { if (value === undefined) values.delete(key); else values.set(key, value); } };
}

test('generic stale and forged session saves cannot replace canonical Q&A', () => {
  const f = fixture();
  try {
    const original = qaPending();
    f.held.title = 'Ordinary title'; f.store.save(f.held);
    assert.deepEqual(f.head().qaState, qaState([original]), 'missing stale snapshot preserves disk authority');
    const stale = structuredClone(f.store.get(f.held.id)!);
    const terminal = qaResolved(original); f.seed(qaState([terminal]));
    stale.title = 'New title from old view'; f.store.save(stale);
    assert.deepEqual(f.head().qaState, qaState([terminal]));
    const saved = f.store.get(f.held.id)!;
    const conflicts = [qaState([{ ...terminal, revision: terminal.revision + 1 }]),
      qaState([qaResolved(original, { kind: 'rejected' })]),
      qaState([terminal, { ...original, identity: { ...original.identity, originTurnId: 'new-turn' } }]),
      { version: 2, minimumQaReader: 2, records: [terminal] }];
    for (const state of conflicts) {
      const before = f.fake.files.get(f.paths.head); f.fake.clear();
      assert.throws(() => f.store.save({ ...saved, qaState: state }), QaSessionWriteRefused);
      assert.equal(f.fake.files.get(f.paths.head), before);
      assert.deepEqual(f.fake.ops('writeText', 'appendText', 'rename', 'truncate', 'remove'), []);
    }
    const missing = { ...saved }; delete missing.qaState; f.store.save(missing);
    assert.deepEqual(f.head().qaState, qaState([terminal]));
    for (const writable of [true, false]) for (const configurable of [true, false]) {
      const hidden = { ...saved }; delete hidden.qaState;
      Object.defineProperty(hidden, 'qaState', { value: undefined, enumerable: false, writable, configurable });
      f.store.save(hidden);
      assert.deepEqual(f.head().qaState, qaState([terminal]), 'canonical Q&A serializes independently of non-enumerable/nonwritable caller descriptors');
    }
    const incremental = f.store.get(f.held.id)!;
    Object.defineProperty(incremental, 'qaState', { value: undefined, enumerable: false, writable: false });
    f.fake.clear(); f.store.save(incremental);
    assert.deepEqual(f.head().qaState, qaState([terminal]), 'tracked incremental replacement preserves canonical Q&A too');
    assert.equal(f.fake.ops('rename').some(c => c.path === f.paths.rows), false, 'this case reaches the incremental head branch');
    const customJson = Object.assign({ ...saved }, { toJSON: () => ({ ...saved, qaState: undefined }) });
    f.store.save(customJson);
    assert.deepEqual(f.head().qaState, qaState([terminal]), 'caller toJSON cannot remove canonical Q&A');
    const poisoned = f.store.get(f.held.id)!;
    (poisoned.qaState as { records: QaRecord[] }).records[0] = qaResolved(original, { kind: 'rejected' });
    assert.throws(() => f.store.save(poisoned), QaSessionWriteRefused);
    assert.deepEqual(f.store.get(f.held.id)!.qaState, qaState([terminal]), 'mutable get result is not canonical authority');
    const other = f.store.create('codex'); other.qaState = qaState([qaPending({ ...qaScope, sessionId: other.id })]);
    assert.throws(() => f.store.save(other), QaSessionWriteRefused, 'generic creation cannot seed Q&A');
    assert.equal(JSON.parse(f.fake.files.get(sessionPaths(f.root, other.id).head)!).qaState, undefined);
    delete other.qaState;
    Object.assign(other, { toJSON: () => ({ ...other, qaState: qaState([]) }) });
    f.store.save(other);
    assert.equal(JSON.parse(f.fake.files.get(sessionPaths(f.root, other.id).head)!).qaState, undefined, 'custom serializer cannot inject Q&A into an ordinary head');

    const values = new Map<string, unknown>([[INDEX_KEY, [saved.id]], [SESSION_PREFIX + saved.id, saved]]);
    const memo = createMementoChatSessionStore({ memento: memento(values), maxSessions: 1 });
    const copy = memo.get(saved.id)!; copy.title = 'Changed local copy';
    assert.throws(() => memo.save(copy), QaSessionWriteRefused);
    assert.equal((values.get(SESSION_PREFIX + saved.id) as ChatSession).title, saved.title);
    memo.create('codex'); assert.ok(values.has(SESSION_PREFIX + saved.id), 'unsupported Memento writer cannot evict Q&A');
    values.set(SESSION_PREFIX + saved.id, { id: saved.id, provider: 'future', qaState: saved.qaState });
    assert.throws(() => memo.save({ ...saved, qaState: undefined }), QaSessionWriteRefused, 'invalid core head cannot hide existing Q&A');

    const plainValues = new Map<string, unknown>();
    const plainMemo = createMementoChatSessionStore({ memento: memento(plainValues) });
    const retained = plainMemo.create('codex');
    assert.throws(() => { retained.qaState = qaState([qaPending({ ...qaScope, sessionId: retained.id })]); }, TypeError);
    assert.equal((plainValues.get(SESSION_PREFIX + retained.id) as ChatSession).qaState, undefined, 'create reserves Q&A before sharing a legacy object');
    assert.throws(() => Object.defineProperty(retained, 'qaState', { value: qaState([]) }), TypeError);
    const loaded = plainMemo.get(retained.id)!;
    assert.throws(() => { loaded.qaState = qaState([qaPending({ ...qaScope, sessionId: retained.id })]); }, TypeError);
    assert.equal(plainMemo.get(retained.id)!.qaState, undefined, 'ordinary get cannot inject Q&A by alias');
    assert.throws(() => plainMemo.save({ ...loaded, qaState: qaState([]) }), QaSessionWriteRefused);
    assert.throws(() => Object.defineProperty(loaded, 'toJSON', { value: () => ({ qaState: qaState([]) }) }), TypeError);
    const fresh = plainMemo.draft('codex'); plainMemo.save(fresh);
    assert.throws(() => { fresh.qaState = qaState([]); }, TypeError, 'first save reserves a retained draft too');
    assert.equal(JSON.stringify(plainValues.get(SESSION_PREFIX + fresh.id)).includes('qaState'), false, 'the reservation adds no stored schema field');

  } finally { f.close(); }
});

test('Q&A retention repair replay and metadata writes preserve state and durability', () => {
  const f = fixture();
  try {
    const s = f.store.get(f.held.id)!; s.title = 'Metadata update'; f.store.save(s);
    const publish = f.events.lastIndexOf('rename:' + f.paths.head);
    assert.ok(f.events.lastIndexOf('sync-file:' + f.paths.rows) < publish);
    assert.ok(f.events.lastIndexOf('sync-file:' + f.paths.head) > publish);
    assert.ok(f.events.lastIndexOf('sync-dir:' + f.root) > publish);
    assert.deepEqual(f.head().qaState, qaState([qaPending()]));

    const healthyHead = f.fake.files.get(f.paths.head)!, healthyRows = f.fake.files.get(f.paths.rows)!;
    const damaged = JSON.parse(healthyHead); damaged.rows++;
    f.fake.files.set(f.paths.head, JSON.stringify(damaged)); f.fake.fs.appendText(f.paths.rows, '{damaged'); f.fake.clear();
    const damagedRows = f.fake.files.get(f.paths.rows);
    assert.equal(f.make().get(s.id), undefined);
    assert.deepEqual(f.fake.ops('truncate'), [], 'a potentially committed torn row is evidence, not an uncommitted tail to discard');
    assert.throws(() => f.make().save(s), QaSessionWriteRefused);
    assert.equal(f.fake.files.get(f.paths.rows), damagedRows);
    f.fake.files.set(f.paths.head, healthyHead); f.fake.files.set(f.paths.rows, healthyRows);
    f.events.length = 0;
    const replay = f.store.get(s.id)!; replay.transcript = [{ role: 'user', text: 'Replayed', at: replay.createdAt }];
    f.store.save(replay, { replaceFrom: 0 });
    assert.ok(f.events.indexOf('sync-file:' + f.paths.backup) < f.events.indexOf('rename:' + f.paths.rows));
    assert.ok(f.events.indexOf('sync-dir:' + f.root) < f.events.indexOf('rename:' + f.paths.rows));
    assert.deepEqual(f.head().qaState, qaState([qaPending()]));

    const future = { version: 2, minimumQaReader: 2, records: [qaPending()], future: 'preserve raw payload' };
    f.seed(future); f.fake.fs.appendText(f.paths.rows, '{torn'); f.fake.clear();
    const futureBytes = f.fake.files.get(f.paths.head), rowBytes = f.fake.files.get(f.paths.rows);
    assert.ok(f.make().get(s.id)); assert.deepEqual(f.fake.ops('truncate'), []);
    assert.throws(() => f.make().save(replay), QaSessionWriteRefused);
    assert.equal(f.fake.files.get(f.paths.head), futureBytes); assert.equal(f.fake.files.get(f.paths.rows), rowBytes);
    const fallbackSession = { ...s }; delete fallbackSession.qaState;
    const fallbackValues = new Map<string, unknown>([[INDEX_KEY, [s.id]], [SESSION_PREFIX + s.id, fallbackSession]]);
    let promotions = 0;
    const routed = createVerifiedStore({ local: f.make(), fallback: createMementoChatSessionStore({ memento: memento(fallbackValues) }),
      isLocalSafe: () => false, promoted: { ids: () => new Set(), note: () => { promotions++; } } });
    assert.throws(() => routed.save(fallbackSession), QaSessionWriteRefused);
    assert.equal(promotions, 0, 'unsupported root cannot be handed off even through a legacy snapshot');
    assert.equal(f.fake.files.get(f.paths.head), futureBytes);
    assert.equal((fallbackValues.get(SESSION_PREFIX + s.id) as ChatSession).qaState, undefined);
    const local = f.make();
    const transientGet = { ...local, get: () => undefined };
    const transientRouter = createVerifiedStore({ local: transientGet, fallback: createMementoChatSessionStore({ memento: memento(fallbackValues) }),
      isLocalSafe: () => false, promoted: { ids: () => new Set(), note: () => { promotions++; } } });
    assert.throws(() => transientRouter.save(fallbackSession), QaSessionWriteRefused, 'raw presence survives a failed ordinary get');
    const invalidSignal = { ...local, qa: { presence: () => undefined as unknown as 'absent' } };
    const invalidRouter = createVerifiedStore({ local: invalidSignal, fallback: createMementoChatSessionStore({ memento: memento(fallbackValues) }), isLocalSafe: () => false });
    assert.throws(() => invalidRouter.save(fallbackSession), QaSessionWriteRefused, 'an invalid capability result cannot become absence');
    let firstRead = true;
    f.fake.failOn = call => call.op === 'readText' && call.path === f.paths.head && firstRead ? (firstRead = false, new Error('Transient head read failure')) : undefined;
    assert.throws(() => routed.save(fallbackSession), QaSessionWriteRefused, 'unknown raw presence never becomes absence');
    f.fake.failOn = undefined;
    const merged = createMergedChatSessionStore(createMementoChatSessionStore({ memento: memento(fallbackValues) }), local);
    assert.throws(() => merged.save(fallbackSession), QaSessionWriteRefused, 'legacy primary cannot shadow Q&A in another owner');
    assert.equal(promotions, 0); assert.equal(f.fake.files.get(f.paths.head), futureBytes);
    let evictionNotes = 0;
    const evictionGuard = createFallbackEvictionGuard({ local, fallback: createMementoChatSessionStore({ memento: memento(fallbackValues) }),
      promoted: { ids: () => new Set(), note: () => { promotions++; } },
      evicted: { ids: () => new Set(), note: () => { evictionNotes++; }, has: () => true } });
    assert.equal(evictionGuard(s.id), false);
    assert.equal(promotions, 0); assert.equal(evictionNotes, 0, 'retention cannot promote/suppress a Q&A-bearing sibling by transcript equality');
    f.fake.failOn = call => call.op === 'readText' && call.path === f.paths.head ? new Error('Unreadable presence') : undefined;
    assert.equal(evictionGuard(s.id), false); assert.equal(evictionNotes, 0);
    assert.equal(shouldRemoveAssetsOnEvict(s.id, [{ ...local, list: () => [] }]), false, 'unlisted/unreadable Q&A ownership retains shared assets');
    f.fake.failOn = undefined;
    assert.equal(shouldRemoveAssetsOnEvict(s.id, [{ ...local, list: () => [] }]), false);

    // A different writer may introduce Q&A after initial routing checks. Recheck before note().
    const legacyHead = JSON.parse(futureBytes!); delete legacyHead.qaState;
    f.fake.files.set(f.paths.head, JSON.stringify(legacyHead));
    const fallback = createMementoChatSessionStore({ memento: memento(fallbackValues) });
    let introduced = false;
    const introducingFallback = { ...fallback, save(session: ChatSession) { introduced = true; f.seed(future); fallback.save(session); } };
    const racingRouter = createVerifiedStore({ local, fallback: introducingFallback, isLocalSafe: () => false,
      promoted: { ids: () => new Set(), note: () => { promotions++; } } });
    assert.throws(() => racingRouter.save({ ...fallbackSession, title: 'Concurrent ordinary write' }), QaSessionWriteRefused);
    assert.equal(introduced, true); assert.equal(promotions, 0);
    assert.deepEqual(f.head().qaState, future, 'concurrent Q&A is not hidden by transcript-only promotion proof');
    f.fake.fs.appendText(f.paths.rows, '{torn');
    f.seed(qaState([qaPending()])); f.fake.clear(); assert.ok(f.make().get(s.id));
    assert.ok(f.fake.ops('truncate').length > 0, 'supported repair remains available under lock and sync');
    assert.equal(f.fake.files.get(f.paths.rows)?.endsWith('{torn'), false);

    const good = f.fake.files.get(f.paths.head)!;
    const duplicate = good.replace('"version":1', '"\\u0076ersion":2,"version":1');
    f.fake.files.set(f.paths.head, duplicate);
    assert.throws(() => f.make().save(replay), QaSessionWriteRefused);
    assert.equal(f.fake.files.get(f.paths.head), duplicate, 'duplicate escaped keys stay preserved');
    const legacySource = { ...replay }; delete legacySource.qaState;
    const values = new Map<string, unknown>([[INDEX_KEY, [s.id]], [SESSION_PREFIX + s.id, legacySource]]);
    const migrated = migrateChatSessionsFromMemento({ memento: memento(values), root: f.root, lockRoot: f.locks, fs: f.fs });
    assert.deepEqual(migrated.kept, [s.id]); assert.equal(f.fake.files.get(f.paths.head), duplicate);
    assert.equal((values.get(SESSION_PREFIX + s.id) as ChatSession).id, s.id);
    assert.throws(() => parseQaProtectedHead(duplicate), QaSessionWriteRefused);
    const embedded = good.replace('Questions', 'Text with \\"duplicate\\": 1 inside a string');
    assert.doesNotThrow(() => parseQaProtectedHead(embedded), 'quoted prose is not a duplicate-key token');
  } finally { f.close(); }

  const pending = qaPending(), resolved = qaResolved();
  for (const state of [qaState([pending]), qaState([resolved]),
    qaState([{ ...resolved, delivery: { state: 'blocked', resolutionId: 'resolution', reason: 'failed', message: 'Retry required' } }]),
    { version: 2, minimumQaReader: 2, records: [] }]) {
    const held = fixture();
    try { held.seed(state); held.make(1).create('codex'); assert.ok(held.fake.files.has(held.paths.head), 'live undelivered and unsupported Q&A is never auto-evicted'); }
    finally { held.close(); }
  }
  const complete = fixture();
  try {
    complete.seed(qaState([{ ...resolved, delivery: { state: 'completed', resolutionId: 'resolution', continuationTurnId: 'next' } }]));
    complete.make(1).create('codex'); assert.equal(complete.fake.files.has(complete.paths.head), false, 'safe completed sessions keep existing retention policy');
  } finally { complete.close(); }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { QaMemoryContext, QaMutationResult, QaRecoveryAuthorization, QaRecoveryCommit } from '../../../../src/shared/chat-qa.js';
import { createFileChatSessionStore, sessionPaths } from '../session-file-store.js';
import { createMergedChatSessionStore, createVerifiedStore } from '../session-store.js';
import { QaSessionWriteRefused } from '../qa-session-guards.js';
import { QaStorageRefused } from '../qa-session-files.js';
import { qaNativeTemp } from './qa-native-temp.js';
import { qaPending, qaScope } from './qa-session-fixture.js';

function saved(result: QaMutationResult) { assert.ok(result.ok, JSON.stringify(result)); if (!result.ok) throw Error(result.code); return result.record; }
function fixture(retentionProof = true) {
  const dir = qaNativeTemp('v2-wrappers-'), locks = join(dir, 'locks'), roots = { local: join(dir, 'local'), fallback: join(dir, 'fallback'), global: join(dir, 'global') };
  const pins = new Set<string>(); let safe = true, n = 0;
  const stores = Object.fromEntries(Object.entries(roots).map(([key, root]) => [key, createFileChatSessionStore({ root, lockRoot: locks,
    repoKey: qaScope.repoKey, genId: () => ++n === 1 ? qaScope.sessionId : key + n, maxSessions: 1,
    writeGuard: () => key !== 'local' || safe,
    ...(retentionProof ? { qaRetentionGuard: () => pins.size === 0 } : {}) })])) as Record<keyof typeof roots, ReturnType<typeof createFileChatSessionStore>>;
  const promoted = new Set<string>();
  const verified = createVerifiedStore({ local: stores.local, fallback: stores.fallback, isLocalSafe: () => safe,
    promoted: { ids: () => new Set(promoted), has: id => promoted.has(id), note: id => { promoted.add(id); } } });
  const merged = createMergedChatSessionStore(verified, createMergedChatSessionStore(stores.fallback, stores.global));
  const pending = qaPending(), session = stores.local.create('codex');
  const commands = new Map<string, QaRecoveryCommit>(), auth = new Map<string, QaRecoveryAuthorization>(), attemptIds: string[] = [];
  const base: QaMemoryContext = { identity: pending.identity, currentViewGeneration: () => 1, owns: token => token === 'owner', verifiesProducer: () => true };
  const context: QaMemoryContext = { ...base, qaVersion: 2, authorizeRecovery: request => auth.get(request.recoveryId),
    recoveryHistory: identity => { assert.deepEqual(identity, pending.identity); return { commands, attemptIds }; } };
  const bytes = () => readFileSync(sessionPaths(roots.local, session.id).head, 'utf8');
  const initialize = async () => {
    const port = await merged.qa!.bind!({ ...base, qaVersion: 1 });
    const proof = { originTurnId: pending.identity.originTurnId, nativeSessionId: 'fixture', terminalObserved: true, processExitVerified: true };
    saved(await port.commitHost({ kind: 'admit', identity: pending.identity, request: pending.request, proof }));
    saved(await port.commitHost({ kind: 'activate', identity: pending.identity, expectedRevision: 0, proof }));
    return saved(await port.mutate({ kind: 'resolve', target: { identity: pending.identity, expectedRevision: 1, viewGeneration: 1 }, resolutionId: 'decision',
      outcome: { kind: 'submitted', answers: [{ questionId: 'q', value: { type: 'boolean', value: false } }], omittedQuestionIds: [] } }));
  };
  const recover = async (action: 'retry-delivery' | 'skip-delivery', id: string) => {
    const port = await merged.qa!.bind!(context), record = await port.read(pending.identity); assert.ok(record?.terminal);
    const prior = attemptIds.at(-1);
    const command: QaRecoveryCommit = { kind: 'recover', request: { identity: pending.identity, expectedRevision: record.revision, recoveryId: id, action,
      resolutionId: record.terminal.resolutionId, ...(prior ? { expectedAttemptId: prior } : {}) },
      proof: { authorizationId: 'authorize-' + id, ownershipToken: 'owner', processProofRef: 'proof-' + id } };
    auth.set(id, { request: command.request, proof: command.proof, at: '2026-12-11T12:00:00.000Z', priorProcess: 'exit-proven',
      ...(prior ? { priorAttemptId: prior } : {}), ...(action === 'retry-delivery' ? { nextAttemptId: 'attempt-' + id, bindingHash: 'b'.repeat(64) } : {}) });
    commands.set(id, structuredClone(command));
    const next = saved(await port.commitHost(command));
    if (next.delivery?.state === 'launch-intent') attemptIds.push(next.delivery.attemptId);
    return { next, command };
  };
  return { ...stores, verified, merged, roots, locks, context, base, session, pending, bytes, initialize, recover, pins, promoted,
    set safe(v: boolean) { safe = v; }, close: () => rmSync(dir, { recursive: true, force: true }) };
}

test('generic session writes preserve canonical v2 recovery audit', async () => {
  const f = fixture();
  try {
    const original = await f.initialize(), stale = structuredClone(f.merged.get(f.session.id)!);
    await f.recover('retry-delivery', 'retry');
    const current = JSON.parse(f.bytes()).qaState;
    assert.throws(() => f.merged.save({ ...f.merged.get(f.session.id)!, qaState: { ...current, recoveryEvents: [] } }), QaSessionWriteRefused,
      'an equal-revision v2 attempt cannot strip its audit even if that record alone is valid');
    stale.title = 'Title from stale v1 view'; f.merged.save(stale);
    assert.equal(JSON.stringify(JSON.parse(f.bytes()).qaState), JSON.stringify(current));
    const oldV2 = structuredClone(f.merged.get(f.session.id)!);
    await f.recover('skip-delivery', 'skip');
    const canonical = JSON.parse(f.bytes()).qaState;
    oldV2.title = 'Title from older v2 view'; f.merged.save(oldV2);
    assert.equal(JSON.stringify(JSON.parse(f.bytes()).qaState), JSON.stringify(canonical));
    const missing = { ...f.merged.get(f.session.id)! }; delete missing.qaState; f.merged.save(missing);
    assert.deepEqual(JSON.parse(f.bytes()).qaState, canonical);
    for (const changed of [
      { ...canonical, recoveryEvents: [] },
      { ...canonical, recoveryEvents: canonical.recoveryEvents.slice(0, 1) },
      { ...canonical, recoveryEvents: canonical.recoveryEvents.map((e: object, i: number) => i ? e : { ...e, bindingHash: 'c'.repeat(64) }) },
      { ...canonical, records: [{ ...canonical.records[0], revision: canonical.records[0].revision + 1 }] },
      { ...canonical, records: [{ ...original, revision: canonical.records[0].revision }] },
    ]) {
      const before = f.bytes();
      assert.throws(() => f.merged.save({ ...f.merged.get(f.session.id)!, qaState: changed }), QaSessionWriteRefused);
      assert.equal(f.bytes(), before);
    }
    const ordinary = f.merged.get(f.session.id)!;
    ordinary.transcript.push({ role: 'user', text: 'A later ordinary message', at: new Date().toISOString() });
    f.merged.save(ordinary);
    assert.equal(JSON.stringify(JSON.parse(f.bytes()).qaState), JSON.stringify(canonical));
    const replay = f.merged.get(f.session.id)!;
    const beforeReplay = f.bytes();
    assert.throws(() => f.merged.save({ ...replay, transcript: [] }, { replaceFrom: 0 }), QaSessionWriteRefused, 'replay cannot erase immutable Q&A anchors');
    assert.equal(f.bytes(), beforeReplay);
    replay.transcript = [...replay.transcript.filter(row => row.role === 'qa'), { role: 'user', text: 'Explicit replay replacement', at: replay.createdAt }];
    f.merged.save(replay, { replaceFrom: 0 });
    f.merged.append(f.session.id, { role: 'user', text: 'Append after replay', at: replay.createdAt });
    assert.equal(JSON.stringify(JSON.parse(f.bytes()).qaState), JSON.stringify(canonical));
    assert.deepEqual(JSON.parse(f.bytes()).qaState.records[0].terminal, original.terminal);
    const legacy = await f.merged.qa!.bind!({ ...f.base, qaVersion: 1 });
    await assert.rejects(legacy.read(f.pending.identity), QaStorageRefused);
  } finally { f.close(); }
});

test('v2 generic reads preserve damaged committed prefixes and recover only safe tails', async () => {
  const f = fixture();
  try {
    await f.initialize(); await f.recover('skip-delivery', 'prefix');
    const paths = sessionPaths(f.roots.local, f.session.id), head = f.bytes(), rows = readFileSync(paths.rows, 'utf8'), snapshot = f.local.get(f.session.id)!;
    const orphan = JSON.stringify({ role: 'user', text: 'orphan', at: snapshot.createdAt }) + '\n';
    const damaged = '{"damaged":\n' + rows + orphan + '{"torn":';
    writeFileSync(paths.rows, damaged);
    assert.equal(f.local.get(f.session.id), undefined);
    assert.throws(() => f.local.save(snapshot), QaSessionWriteRefused);
    assert.equal((await f.local.qa!.inspect!(qaScope)).capability.safeToMutate, false);
    assert.equal(readFileSync(paths.rows, 'utf8'), damaged); assert.equal(f.bytes(), head);
    writeFileSync(paths.rows, rows + orphan + '{"torn":');
    assert.ok(f.local.get(f.session.id));
    assert.equal(readFileSync(paths.rows, 'utf8'), rows + orphan);
    assert.equal(f.bytes(), head);
  } finally { f.close(); }
});

test('explicit v2 admission preserves legacy history while default admissions stay v1', async () => {
  const f = fixture();
  try {
    const record = await f.initialize(), before = JSON.parse(f.bytes()).qaState;
    assert.equal(before.version, 1);
    const context = { ...f.context, identity: { ...record.identity, originTurnId: 'next-origin' } };
    const proof = { originTurnId: 'next-origin', nativeSessionId: 'fixture', terminalObserved: true, processExitVerified: true };
    const port = await f.merged.qa!.bind!(context);
    saved(await port.commitHost({ kind: 'admit', identity: context.identity, request: record.request, proof }));
    const state = JSON.parse(f.bytes()).qaState;
    assert.equal(state.version, 2); assert.equal(state.minimumQaReader, 2);
    assert.deepEqual(state.recoveryEvents, []);
    assert.equal(JSON.stringify(state.records[0]), JSON.stringify(before.records[0]));
    assert.equal(state.records[1].phase, 'preparing');
  } finally { f.close(); }
});

test('v2 capability routing and retention preserve physical ownership and staging pins', async () => {
  const f = fixture();
  try {
    await f.initialize(); const { command } = await f.recover('skip-delivery', 'skip');
    for (const store of [f.local, f.verified, f.merged]) {
      const inspection = await store.qa!.inspect!(qaScope);
      assert.equal(inspection.kind, 'supported'); assert.equal(inspection.capability.supportedVersion, 2);
      assert.equal(inspection.capability.safeToMutate, true);
      const port = await store.qa!.bind!(f.context); saved(await port.commitHost(command));
      assert.equal((await port.migrate!('owner')).kind, 'supported');
    }
    assert.equal(f.promoted.size, 0);
    assert.equal(existsSync(sessionPaths(f.roots.fallback, f.session.id).head), false);
    assert.equal(existsSync(sessionPaths(f.roots.global, f.session.id).head), false);
    for (const pin of ['execution', 'control', 'transfer-staging']) {
      f.pins.add(pin); assert.equal(f.merged.qa!.canEvict!(f.session.id), false);
      f.pins.delete(pin); assert.equal(f.merged.qa!.canEvict!(f.session.id), true);
    }
    f.safe = false; assert.equal((await f.merged.qa!.inspect!(qaScope)).capability.safeToMutate, false); f.safe = true;
    const copy = sessionPaths(f.roots.fallback, f.session.id); mkdirSync(f.roots.fallback, { recursive: true });
    writeFileSync(copy.head, f.bytes());
    writeFileSync(copy.rows, readFileSync(sessionPaths(f.roots.local, f.session.id).rows));
    assert.equal((await f.merged.qa!.inspect!(qaScope)).capability.safeToMutate, false);
    assert.equal(f.merged.qa!.canEvict!(f.session.id), false);
    const before = f.bytes(); assert.equal((await (await f.merged.qa!.bind!(f.context)).commitHost(command)).ok, false); assert.equal(f.bytes(), before);
  } finally { f.close(); }
  const retained = fixture(false);
  try {
    await retained.initialize(); await retained.recover('skip-delivery', 'no-proof');
    assert.equal(retained.merged.qa!.canEvict!(retained.session.id), false, 'v2 cleanup without trusted quiescence is refused');
  } finally { retained.close(); }
  const evicted = fixture();
  try {
    await evicted.initialize(); await evicted.recover('skip-delivery', 'explicit-cleanup');
    const session = evicted.local.get(evicted.session.id)!; session.status = 'done'; evicted.local.save(session);
    evicted.local.create('codex');
    assert.equal(existsSync(sessionPaths(evicted.roots.local, evicted.session.id).head), false, 'explicit quiescent skipped cleanup follows ordinary cap policy');
  } finally { evicted.close(); }
});

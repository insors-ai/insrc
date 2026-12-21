import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, symlinkSync, unlinkSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createFileChatSessionStore, nodeSessionFilesFs, sessionPaths } from '../session-file-store.js';
import { createFallbackEvictionGuard, createInMemoryChatSessionStore, createMementoChatSessionStore, createMergedChatSessionStore, createVerifiedStore, INDEX_KEY, SESSION_PREFIX } from '../session-store.js';
import type { ChatSessionStore, MementoLike } from '../session-store.js';
import type { QaHostStore, QaMemoryContext, QaMutationResult, QaRecord } from '../../../../src/shared/chat-qa.js';
import { createQaRetentionGuard } from '../qa-session-routing.js';
import { QaStorageRefused } from '../qa-session-files.js';
import { QaSessionWriteRefused } from '../qa-session-guards.js';
import { qaPending, qaScope, qaState } from './qa-session-fixture.js';

function fixture(home: 'local' | 'fallback' = 'local', cap?: number) {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-qa-routing-')), lockRoot = join(dir, 'locks');
  const roots = { local: join(dir, 'local'), fallback: join(dir, 'fallback'), global: join(dir, 'global') };
  let safe = true, notes = 0, saves = 0;
  let evictionGuard: (id: string) => boolean = () => true;
  const ids = new Set<string>(), evicted = new Set<string>();
  const promoted = { ids: () => new Set(ids), has: (id: string) => ids.has(id), note: (id: string) => { notes++; ids.add(id); } };
  const evictionLog = { ids: () => new Set(evicted), has: (id: string) => evicted.has(id), note: (id: string) => { evicted.add(id); } };
  const make = (kind: keyof typeof roots) => {
    let n = 0;
    const store = createFileChatSessionStore({ root: roots[kind], lockRoot, repoKey: qaScope.repoKey,
      genId: () => ++n === 1 ? qaScope.sessionId : kind + n, ...(cap === undefined ? {} : { maxSessions: cap }),
      ...(kind === 'local' ? { writeGuard: () => safe, repairOnRead: () => safe } : {}),
      ...(kind === 'fallback' ? { evictGuard: (id: string) => evictionGuard(id) } : {}) });
    const save = store.save; store.save = (...args) => { saves++; save(...args); }; return store;
  };
  const local = make('local'), fallback = make('fallback'), global = make('global');
  const note = (raw: ChatSessionStore): ChatSessionStore => ({ ...raw, qa: raw.qa, save: (s, opts) => raw.save(s, opts) });
  const compose = (localHint = () => safe) => {
    const verified = createVerifiedStore({ local, fallback, isLocalSafe: localHint, promoted, evicted: () => evicted });
    const merged = createMergedChatSessionStore(note(verified), createMergedChatSessionStore(note(fallback), global));
    return { verified, merged, noted: note(merged) };
  };
  const stores = compose();
  const initial = (home === 'local' ? local : fallback).create('codex');
  initial.transcript.push({ role: 'user', text: 'Original', at: initial.createdAt }); (home === 'local' ? local : fallback).save(initial);
  const record = qaPending(), context: QaMemoryContext = { identity: record.identity, currentViewGeneration: () => 1, owns: t => t === 'owner', verifiesProducer: p => p.nativeSessionId === 'native' && p.originTurnId === record.identity.originTurnId };
  const proof = { originTurnId: record.identity.originTurnId, nativeSessionId: 'native', terminalObserved: true, processExitVerified: true };
  const port = async (store = stores.merged): Promise<QaHostStore> => { assert.ok(store.qa?.bind); return store.qa.bind(context); };
  const admit = async (store = stores.merged) => { const p = await port(store); saved(await p.commitHost({ kind: 'admit', identity: record.identity, request: record.request, proof })); saved(await p.commitHost({ kind: 'activate', identity: record.identity, expectedRevision: 0, proof })); return p; };
  const bytes = (kind: keyof typeof roots) => { try { return readFileSync(sessionPaths(roots[kind], initial.id).head, 'utf8'); } catch { return undefined; } };
  const patch = (expectedRevision: number) => ({ kind: 'patch-draft' as const, target: { identity: record.identity, expectedRevision, viewGeneration: 1 }, questionId: 'q', answer: { questionId: 'q', value: { type: 'boolean' as const, value: false } }, activeQuestionId: 'q' });
  saves = 0;
  return { ...stores, local, fallback, global, note, compose, roots, lockRoot, context, record, proof, initial, port, admit, bytes, patch, promoted, evictionLog,
    get evictionGuard(){return evictionGuard;}, set evictionGuard(guard: (id: string) => boolean) { evictionGuard = guard; },
    get safe(){return safe;}, set safe(value: boolean) { safe = value; }, get saves() { return saves; }, get notes() { return notes; }, close: () => rmSync(dir, { recursive: true, force: true }) };
}
function saved(result: QaMutationResult): QaRecord { assert.equal(result.ok, true); return result.record; }
function refused(result: QaMutationResult, code: string) { assert.equal(result.ok, false); if (!result.ok) assert.equal(result.code, code); }

test('all session wrappers forward or refuse Q&A capability without generic-save fallback', async () => {
  const f = fixture();
  try {
    const first = await f.admit(); let rev = 1;
    for (const store of [f.local, f.verified, f.merged, f.noted]) {
      assert.ok(store.qa?.inspect); const inspection = await store.qa.inspect(qaScope);
      assert.equal(inspection.kind, 'supported'); assert.equal(inspection.capability.safeToMutate, true);
      const port = await f.port(store); assert.equal((await port.read(f.record.identity))?.revision, rev);
      rev = saved(await port.mutate(f.patch(rev))).revision;
    }
    assert.equal(f.saves, 0, 'conditional operations never invoke ordinary session save');
    assert.equal(f.notes, 0, 'Q&A forwarding never seeds/promotes an owner');
    assert.equal(f.bytes('fallback'), undefined); assert.equal(f.bytes('global'), undefined);
    const alias = createFileChatSessionStore({ root: f.roots.local, lockRoot: f.lockRoot, repoKey: qaScope.repoKey });
    const lockAlias = join(f.roots.local, '..', 'lock-alias'); symlinkSync(f.lockRoot, lockAlias, 'dir');
    const aliasedLocks = createFileChatSessionStore({ root: f.roots.local, lockRoot: lockAlias, repoKey: qaScope.repoKey });
    const aliases = createMergedChatSessionStore(createMergedChatSessionStore(f.merged, alias), aliasedLocks);
    assert.equal((await aliases.qa!.inspect!(qaScope)).capability.safeToMutate, true, 'independent aliases of one physical root are deduplicated');
    f.safe = false;
    refused(await (await aliases.qa!.bind!(f.context)).mutate(f.patch(rev)), 'storage');
    f.safe = true;
    const foreign = { ...f.context, identity: { ...f.record.identity, repoKey: 'another-repository' } };
    refused(await (await f.merged.qa!.bind!(foreign)).mutate({ ...f.patch(rev), target: { ...f.patch(rev).target, identity: foreign.identity } }), 'unsupported');
    assert.equal((await f.merged.qa!.inspect!({ ...qaScope, repoKey: foreign.identity.repoKey })).capability.safeToMutate, false);
    const session = f.local.get(f.initial.id)!;
    const values = new Map<string, unknown>([[INDEX_KEY, [session.id]], [SESSION_PREFIX + session.id, session]]);
    const memento: MementoLike = { get: <T>(key: string) => values.get(key) as T | undefined, update: (key, value) => { values.set(key, value); } };
    const memo = createMementoChatSessionStore({ memento });
    const inspection = await memo.qa!.inspect!(qaScope); assert.equal(inspection.capability.safeToMutate, false); assert.equal(inspection.records.length, 1);
    refused(await (await memo.qa!.bind!(f.context)).mutate(f.patch(rev)), 'unsupported');
    const opaque = { ...f.local, qa: undefined };
    const missing = createMergedChatSessionStore(opaque, createInMemoryChatSessionStore());
    assert.equal((await missing.qa!.inspect!(qaScope)).capability.safeToMutate, false);
    refused(await (await missing.qa!.bind!(f.context)).mutate(f.patch(rev)), 'unsupported');
    assert.equal((await first.read(f.record.identity))?.revision, rev);
    assert.deepEqual((values.get(SESSION_PREFIX + session.id) as typeof session).qaState, qaState([(await first.read(f.record.identity))!]));
  } finally { f.close(); }
});

test('Q&A physical ownership remains pinned across unsafe roots stale copies and merged histories', async () => {
  const f = fixture();
  try {
    const port = await f.admit(), before = f.bytes('local');
    f.safe = false;
    refused(await port.mutate(f.patch(1)), 'storage');
    assert.throws(() => f.merged.save(f.initial), QaSessionWriteRefused);
    assert.equal(f.bytes('local'), before); assert.equal(f.bytes('fallback'), undefined); assert.equal(f.notes, 0);
    assert.equal((await f.merged.qa!.inspect!(qaScope)).capability.safeToMutate, false);
    f.safe = true;
    f.initial.title = 'Stale metadata update'; f.merged.save(f.initial);
    const restored = f.merged.get(f.initial.id)!;
    assert.equal(restored.title, f.initial.title); assert.equal(restored.transcript.filter(r => r.role === 'qa').length, 1, 'ordinary stale save retains the admitted anchor');
    assert.deepEqual(restored.qaState, qaState([(await port.read(f.record.identity))!]));
    saved(await port.mutate(f.patch(1)));
    const directStale = { ...f.initial, transcript: f.initial.transcript.filter(row => row.role !== 'qa') };
    f.local.save(directStale);
    assert.equal(f.local.get(f.initial.id)!.transcript.filter(row => row.role === 'qa').length, 1, 'concrete stale save also preserves the canonical anchor');
    const replay = f.merged.get(f.initial.id)!; replay.transcript = [];
    const priorReplay = f.bytes('local');
    assert.throws(() => f.merged.save(replay, { replaceFrom: 0 }), QaSessionWriteRefused); assert.equal(f.bytes('local'), priorReplay);
    // A second window with a stale routing hint still finds the same physical Q&A home.
    const staleWindow = f.compose(() => false).merged;
    saved(await (await f.port(staleWindow)).mutate(f.patch(2)));
    assert.equal(f.bytes('fallback'), undefined); assert.equal(f.notes, 0);
    // A distinct physical copy, even with a higher revision, confers no merge authority.
    mkdirSync(f.roots.fallback, { recursive: true });
    const localPaths = sessionPaths(f.roots.local, f.initial.id), fallbackPaths = sessionPaths(f.roots.fallback, f.initial.id);
    const duplicate = JSON.parse(f.bytes('local')!); duplicate.title = 'Misleading newer copy'; duplicate.qaState.records[0].revision = 100;
    writeFileSync(fallbackPaths.head, JSON.stringify(duplicate)); writeFileSync(fallbackPaths.rows, readFileSync(localPaths.rows));
    const both = [f.bytes('local'), f.bytes('fallback')];
    const inspect = await f.merged.qa!.inspect!(qaScope); assert.equal(inspect.capability.safeToMutate, false);
    refused(await port.mutate(f.patch(3)), 'unsupported'); assert.deepEqual([f.bytes('local'), f.bytes('fallback')], both);
    assert.notEqual(f.merged.get(f.initial.id)!.title, duplicate.title, 'reads do not choose Q&A by timestamp or max revision');
    assert.throws(() => f.merged.append(f.initial.id, { role: 'user', text: 'Cannot hide divergent state', at: f.initial.createdAt }), QaSessionWriteRefused);
  } finally { f.close(); }
  const g = fixture('fallback');
  try {
    // Ordinary stale local data exists, but only the fallback owns canonical Q&A.
    g.initial.title = 'Local stale title'; g.local.save({ ...g.initial });
    const fallback = g.fallback.get(g.initial.id)!; fallback.title = 'Canonical fallback title'; g.fallback.save(fallback);
    g.safe = false; const port = await g.admit(); g.safe = true;
    g.merged.setStatus(g.initial.id, 'waiting-input');
    assert.equal(g.merged.get(g.initial.id)!.title, fallback.title);
    assert.equal(g.merged.list().find(s => s.id === g.initial.id)?.title, fallback.title);
    assert.equal(g.merged.activeChats().find(s => s.id === g.initial.id)?.status, 'waiting-input');
    saved(await port.mutate(g.patch(1))); assert.equal(g.local.get(g.initial.id)!.qaState, undefined);
    const opaque = { ...g.local, qa: { presence: () => undefined as unknown as 'absent' } };
    const uncertain = createMergedChatSessionStore(opaque, g.merged);
    const bytes = g.bytes('fallback');
    refused(await (await uncertain.qa!.bind!(g.context)).mutate(g.patch(2)), 'storage'); assert.equal(g.bytes('fallback'), bytes);
  } finally { g.close(); }
});


test('native completed retention preserves unsupported live and unreadable Q&A homes', async () => {
  const f = fixture('fallback', 1);
  try {
    const guard = createFallbackEvictionGuard({ local: f.local, fallback: f.fallback, promoted: f.promoted, evicted: f.evictionLog });
    f.evictionGuard = guard;
    const port = await f.admit(); assert.equal(guard(f.initial.id), false); assert.equal(f.notes, 0);
    saved(await port.mutate({ kind: 'resolve', target: { identity: f.record.identity, expectedRevision: 1, viewGeneration: 1 }, resolutionId: 'done', outcome: { kind: 'cancelled' } }));
    const update = (expectedRevision: number, next: import('../../../../src/shared/chat-qa.js').QaDelivery) => port.commitHost({ kind: 'delivery-transition', identity: f.record.identity, expectedRevision, resolutionId: 'done', ownershipToken: 'owner', next });
    saved(await update(2, { state: 'launch-intent', resolutionId: 'done', attemptId: 'attempt' }));
    saved(await update(3, { state: 'running', resolutionId: 'done', attemptId: 'attempt', continuationTurnId: 'continuation', pid: 123, startedAt: 456 }));
    saved(await update(4, { state: 'completed', resolutionId: 'done', continuationTurnId: 'continuation' }));
    const get = f.fallback.get; f.fallback.get = () => undefined;
    assert.equal(guard(f.initial.id), false, 'a raw present signal with failed get cannot establish completed state'); assert.equal(f.notes, 0);
    f.fallback.get = get;
    const path = sessionPaths(f.roots.fallback, f.initial.id).head, supported = f.bytes('fallback')!;
    const future = JSON.parse(supported); future.qaState.version = 2; writeFileSync(path, JSON.stringify(future));
    assert.equal(guard(f.initial.id), false); assert.equal(f.notes, 0); writeFileSync(path, supported);
    f.fallback.create('codex');
    assert.equal(f.bytes('fallback'), undefined, 'a sole supported completed home follows the existing cap');
    assert.equal(f.evictionLog.has(f.initial.id), true); assert.equal(f.promoted.has(f.initial.id), true);
  } finally { f.close(); }
});


test('retention cannot resolve conflicting Q&A authority in any physical root pair', async () => {
  for (const pair of [['local', 'fallback'], ['local', 'global'], ['fallback', 'global']] as const) {
    const [first, second] = pair, f = fixture(first, 1);
    try {
      const port = await f.admit();
      saved(await port.mutate({ kind: 'resolve', target: { identity: f.record.identity, expectedRevision: 1, viewGeneration: 1 }, resolutionId: 'done', outcome: { kind: 'cancelled' } }));
      for (const [expectedRevision, next] of [
        [2, { state: 'launch-intent', resolutionId: 'done', attemptId: 'attempt' }],
        [3, { state: 'running', resolutionId: 'done', attemptId: 'attempt', continuationTurnId: 'continuation', pid: 123, startedAt: 456 }],
        [4, { state: 'completed', resolutionId: 'done', continuationTurnId: 'continuation' }],
      ] as const) saved(await port.commitHost({ kind: 'delivery-transition', identity: f.record.identity, expectedRevision, resolutionId: 'done', ownershipToken: 'owner', next }));
      const original = f.bytes(first)!, sourcePaths = sessionPaths(f.roots[first], f.initial.id), targetPaths = sessionPaths(f.roots[second], f.initial.id);
      mkdirSync(f.roots[second], { recursive: true });
      const divergent = JSON.parse(original); divergent.qaState.records[0].revision += 100; divergent.qaState.records[0].terminal.response.outcome = { kind: 'rejected' };
      const duplicate = JSON.stringify(divergent); writeFileSync(targetPaths.head, duplicate); writeFileSync(targetPaths.rows, readFileSync(sourcePaths.rows));
      const globalGuard = createQaRetentionGuard([f.local, f.fallback, f.global]);
      assert.equal(globalGuard(f.initial.id), false);
      assert.equal((await f.merged.qa!.inspect!(qaScope)).capability.safeToMutate, false);
      assert.throws(() => f[first].save({ ...f[first].get(f.initial.id)!, title: 'Cannot modify a conflicting root directly' }), QaSessionWriteRefused);
      const native = await f[first].qa!.bind!(f.context);
      const refusedNative = await native.commitHost({ kind: 'admit', identity: f.record.identity, request: f.record.request, proof: f.proof });
      assert.equal(refusedNative.ok, false, 'a concrete capability also observes registered conflicting peers');
      for (const root of pair) {
        const draft = f[root].draft('codex'); f[root].save({ ...draft, id: root + '-new' });
        assert.equal(f.bytes(first), original); assert.equal(f.bytes(second), duplicate, 'cap pressure retains both completed copies');
      }
      assert.equal((await f.merged.qa!.inspect!(qaScope)).capability.safeToMutate, false, 'retention cannot silently restore mutation authority');
      refused(await port.mutate(f.patch(5)), 'unsupported');
      assert.equal(f.notes, 0, 'no suppression marker is recorded for a conflicting owner');
    } finally { f.close(); }
  }
});


test('root retargeting cannot hide acknowledged Q&A or redirect publication cleanup', async () => {
  for (const boundary of ['before', 'dedicated', 'ordinary'] as const) {
    const dir = mkdtempSync(join(tmpdir(), 'insrc-qa-root-pin-'));
    try {
      const actual = join(dir, 'physical'), replacement = join(dir, 'replacement'), alias = join(dir, 'local'), fallbackRoot = join(dir, 'fallback'), lockRoot = join(dir, 'locks');
      mkdirSync(actual); mkdirSync(replacement); symlinkSync(actual, alias, 'dir');
      const paths = sessionPaths(actual, qaScope.sessionId), redirected = sessionPaths(replacement, qaScope.sessionId);
      let armed = false, notes = 0;
      const retarget = () => { unlinkSync(alias); symlinkSync(replacement, alias, 'dir'); };
      const fs = { ...nodeSessionFilesFs, syncFile(path: string) {
        nodeSessionFilesFs.syncFile!(path);
        if (armed && path === paths.head + '.' + process.pid + '.tmp') { armed = false; retarget(); }
      } };
      const local = createFileChatSessionStore({ root: alias, lockRoot, repoKey: qaScope.repoKey, fs, genId: () => qaScope.sessionId });
      const fallback = createFileChatSessionStore({ root: fallbackRoot, lockRoot, repoKey: qaScope.repoKey });
      const promoted = { ids: () => new Set<string>(), note: () => { notes++; } };
      const store = createVerifiedStore({ local, fallback, isLocalSafe: () => true, promoted });
      const old = local.create('codex'); old.transcript.push({ role: 'user', text: 'Before admission', at: old.createdAt }); local.save(old);
      const stale = structuredClone(old); fallback.save({ ...stale, title: 'Stale fallback' });
      const fallbackBytes = readFileSync(sessionPaths(fallbackRoot, old.id).head, 'utf8');
      const record = qaPending(), proof = { originTurnId: record.identity.originTurnId, nativeSessionId: 'native', terminalObserved: true, processExitVerified: true };
      const context: QaMemoryContext = { identity: record.identity, currentViewGeneration: () => 1, owns: () => false, verifiesProducer: p => p.nativeSessionId === 'native' };
      const port = await store.qa!.bind!(context);
      saved(await port.commitHost({ kind: 'admit', identity: record.identity, request: record.request, proof }));
      saved(await port.commitHost({ kind: 'activate', identity: record.identity, expectedRevision: 0, proof }));
      const acknowledged = readFileSync(paths.head, 'utf8');
      const unowned = redirected.head + '.' + process.pid + '.tmp'; writeFileSync(unowned, 'unowned replacement-root temp');
      const patch = { kind: 'patch-draft' as const, target: { identity: record.identity, expectedRevision: 1, viewGeneration: 1 }, questionId: 'q', answer: { questionId: 'q', value: { type: 'boolean' as const, value: false } }, activeQuestionId: 'q' };
      if (boundary === 'before') retarget();
      else {
        armed = true;
        if (boundary === 'dedicated') refused(await port.mutate(patch), 'storage');
        else {
          const metadata = local.get(old.id)!; metadata.title = 'Unacknowledged';
          assert.throws(() => local.save(metadata), QaStorageRefused);
        }
      }
      assert.equal(local.qa!.presence(old.id), 'unknown', 'a changed binding never becomes absent');
      refused(await port.mutate(patch), 'storage');
      refused(await port.commitHost({ kind: 'admit', identity: record.identity, request: record.request, proof }), 'storage');
      assert.equal((await store.qa!.inspect!(qaScope)).capability.safeToMutate, false);
      assert.throws(() => store.save(stale), QaSessionWriteRefused);
      assert.throws(() => fallback.save(stale), QaSessionWriteRefused, 'registered peers fence direct native fallback writes');
      assert.equal(notes, 0); assert.equal(readFileSync(paths.head, 'utf8'), acknowledged);
      assert.equal(readFileSync(sessionPaths(fallbackRoot, old.id).head, 'utf8'), fallbackBytes);
      assert.equal(existsSync(redirected.head), false); assert.equal(readFileSync(unowned, 'utf8'), 'unowned replacement-root temp');
      assert.equal(existsSync(paths.head + '.' + process.pid + '.tmp'), false, 'only the operation-owned physical temp is cleaned');
      unlinkSync(alias); symlinkSync(actual, alias, 'dir');
      assert.equal((await port.read(record.identity))?.revision, 1);
      assert.equal(saved(await port.mutate(patch)).revision, 2, 'restoring the same physical root resumes the existing state');
      assert.equal(notes, 0);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});


test('repeated native inspections re-read bytes ownership and physical rows without exposing inspection objects', async () => {
  const f=fixture();
  try {
    const port=await f.admit(),qa=f.merged.qa!,paths=sessionPaths(f.roots.local,f.initial.id);
    const original=readFileSync(paths.head,'utf8'),rows=readFileSync(paths.rows,'utf8');
    const first=await qa.inspect!(qaScope);assert.equal(first.capability.safeToMutate,true);
    (first.records[0]!.request as {title:string}).title='caller mutation';
    const second=await qa.inspect!(qaScope);assert.equal(second.records[0]!.request.title,f.record.request.title);
    f.safe=false;assert.equal((await qa.inspect!(qaScope)).capability.safeToMutate,false);f.safe=true;
    assert.equal((await qa.inspect!(qaScope)).capability.safeToMutate,true);
    const answer={questionId:f.record.request.questions[0]!.id,value:{type:'boolean' as const,value:false}};
    saved(await port.mutate({kind:'patch-draft',target:{identity:f.record.identity,viewGeneration:1,expectedRevision:1},questionId:answer.questionId,answer,activeQuestionId:answer.questionId}));
    assert.equal((await qa.inspect!(qaScope)).records[0]!.revision,2);
    writeFileSync(paths.head,original);assert.equal((await qa.inspect!(qaScope)).records[0]!.revision,1,'fresh exact bytes win over an older parsed value');
    writeFileSync(paths.head,original.replace('"qaState":','"qaState":{},"qaState":'));
    assert.equal((await qa.inspect!(qaScope)).capability.safeToMutate,false,'duplicate keys are still rejected');
    writeFileSync(paths.head,original);assert.equal((await qa.inspect!(qaScope)).capability.safeToMutate,true);
    writeFileSync(paths.rows,'{"broken":\n'+rows.slice(rows.indexOf('\n')+1));
    assert.equal((await qa.inspect!(qaScope)).capability.safeToMutate,false,'unchanged head cannot mask damaged committed rows');
    writeFileSync(paths.rows,rows);assert.equal((await qa.inspect!(qaScope)).capability.safeToMutate,true);
    unlinkSync(paths.head);assert.equal((await qa.inspect!(qaScope)).capability.safeToMutate,false,'parsed observations never replace a missing physical head');
  } finally {f.close();}
});

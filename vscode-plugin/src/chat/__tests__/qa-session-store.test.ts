import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { QaHostStore, QaRequestV1 } from '../../../../src/shared/chat-qa.js';
import type { QaIdentity, QaMemoryContext, QaMutation, QaMutationResult, QaOutcome, QaRecord } from '../../../../src/shared/chat-qa.js';
import { createFileChatSessionStore, nodeSessionFilesFs, sessionPaths } from '../session-file-store.js';
import type { SessionFilesFs } from '../session-file-store.js';
import { createQaFileBinding } from '../qa-session-store.js';
import { acquireSessionFileLock } from '../session-file-lock.js';
import { QaPublicationUncertain, QaStorageRefused } from '../qa-session-files.js';
import { qaPending, qaScope, qaState } from './qa-session-fixture.js';
import { qaNativeTemp } from './qa-native-temp.js';

function fixture(record = qaPending()) {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-qa-store-')), root = join(dir, 'sessions'), lockRoot = join(dir, 'locks');
  const session = createFileChatSessionStore({ root, lockRoot, repoKey: qaScope.repoKey, genId: () => qaScope.sessionId }).create('codex');
  const paths = sessionPaths(root, session.id), events: string[] = [];
  let identity = record.identity, generation = 1, safe = true;
  let hook: ((event: string) => void) | undefined;
  const event = (e: string) => { events.push(e); hook?.(e); };
  const fs: SessionFilesFs = { ...nodeSessionFilesFs,
    syncFile(p) { event('file:' + p); nodeSessionFilesFs.syncFile!(p); },
    syncDirectory(p) { event('dir:' + p); nodeSessionFilesFs.syncDirectory!(p); },
    rename(from, to) { event('rename-before:' + to); nodeSessionFilesFs.rename(from, to); event('rename-after:' + to); },
  };
  const context: QaMemoryContext = { get identity() { return identity; }, currentViewGeneration: () => generation,
    owns: token => token === 'owner', verifiesProducer: proof => proof.nativeSessionId === 'native' && proof.originTurnId === identity.originTurnId };
  const bind = (override = fs) => createQaFileBinding({ root, lockRoot, paths, fs: override, context, writeGuard: () => safe });
  const bytes = () => readFileSync(paths.head, 'utf8');
  const seed = (state: unknown) => writeFileSync(paths.head, JSON.stringify({ ...JSON.parse(bytes()), qaState: state }));
  seed(qaState([record]));
  const target = (expectedRevision: number) => ({ identity, expectedRevision, viewGeneration: generation });
  return { root, lockRoot, paths, fs, context, events, bind, seed, bytes, target,
    set hook(h: typeof hook) { hook = h; }, set generation(n: number) { generation = n; },
    get identity() { return identity; }, set identity(i: QaIdentity) { identity = i; }, set safe(b: boolean) { safe = b; },
    close: () => rmSync(dir, { recursive: true, force: true }) };
}
function saved(result: QaMutationResult): QaRecord { assert.equal(result.ok, true); if (!result.ok) throw new Error(result.code); return result.record; }
function refused(result: QaMutationResult, code: string) { assert.equal(result.ok, false); if (!result.ok) assert.equal(result.code, code); }
const normalize = (result: unknown): unknown => JSON.parse(JSON.stringify(result, (k, v) => k === 'at' ? '<timestamp>' : v));
const patch = (f: ReturnType<typeof fixture>, rev = 1): QaMutation => ({ kind: 'patch-draft', target: f.target(rev), questionId: 'q', answer: { questionId: 'q', value: { type: 'boolean', value: false } }, activeQuestionId: 'q' });

test('uncommitted rows cannot mask damaged committed Q&A transcript prefixes or trigger repair', async () => {
  const dir = qaNativeTemp('committed-prefix-');
  try {
    const root = join(dir, 'sessions'), lockRoot = join(dir, 'locks');
    const store = createFileChatSessionStore({ root, lockRoot, repoKey: qaScope.repoKey, genId: () => qaScope.sessionId });
    const session = store.create('codex');
    const message = { role: 'user' as const, text: 'committed message', at: '2026-12-07T00:00:00.000Z' };
    session.transcript.push(message, { ...message }); // duplicate physical rows are legitimate
    store.save(session);
    const paths = sessionPaths(root, session.id), record = qaPending();
    const binding = createQaFileBinding({ root, lockRoot, paths, fs: nodeSessionFilesFs, context: {
      identity: record.identity, currentViewGeneration: () => 1, owns: () => true, verifiesProducer: () => true,
    } });
    const proof = { originTurnId: record.identity.originTurnId, nativeSessionId: 'native', terminalObserved: true, processExitVerified: true };
    saved(await binding.commitHost({ kind: 'admit', identity: record.identity, request: record.request, proof }));
    saved(await binding.commitHost({ kind: 'activate', identity: record.identity, expectedRevision: 0, proof }));
    const head = readFileSync(paths.head, 'utf8'), rows = readFileSync(paths.rows, 'utf8');
    const committed = rows.trimEnd().split('\n');
    assert.equal(JSON.parse(head).rows, 3);
    const stale = store.get(session.id)!;
    assert.deepEqual(stale.transcript.slice(0, 2), [message, message]);
    const command: QaMutation = { kind: 'patch-draft', target: { identity: record.identity, expectedRevision: 1, viewGeneration: 1 },
      questionId: 'q', answer: { questionId: 'q', value: { type: 'boolean', value: true } }, activeQuestionId: 'q' };
    for (const index of [0, committed.length - 1]) {
      for (const tail of ['', '{"torn":']) {
        const damaged = [...committed]; damaged[index] = '{"broken":';
        const bytes = damaged.join('\n') + '\n' + JSON.stringify({ ...message, text: 'uncommitted orphan' }) + '\n' + tail;
        writeFileSync(paths.rows, bytes);
        assert.equal((await binding.inspect()).capability.safeToMutate, false);
        refused(await binding.mutate(command), 'storage');
        await assert.rejects(binding.read(record.identity), e => e instanceof QaStorageRefused && e.reason === 'storage');
        assert.equal(store.get(session.id), undefined, 'ordinary read cannot hide committed damage');
        assert.throws(() => store.save(stale), 'ordinary save cannot normalize the damage away');
        assert.equal(readFileSync(paths.head, 'utf8'), head);
        assert.equal(readFileSync(paths.rows, 'utf8'), bytes, 'inspection/read/save must preserve damaged evidence, including torn tail');
      }
    }
    // A valid committed prefix still permits normal recovery of an uncommitted torn tail.
    writeFileSync(paths.rows, rows + '{"torn":');
    assert.equal((await binding.inspect()).capability.safeToMutate, true);
    assert.deepEqual(store.get(session.id)?.transcript, stale.transcript);
    assert.equal(readFileSync(paths.rows, 'utf8'), rows);
    saved(await binding.mutate(command));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('durable Q&A transitions match S001 memory behavior across historical decisions', async () => {
  for (const outcome of [{ kind: 'submitted', answers: [{ questionId: 'q', value: { type: 'boolean', value: false } }], omittedQuestionIds: [] }, { kind: 'rejected' }, { kind: 'cancelled' }] satisfies QaOutcome[]) {
    const f = fixture();
    try {
      const memory = QaHostStore.memory(f.context), disk = f.bind();
      const proof = { originTurnId: f.identity.originTurnId, nativeSessionId: 'native', terminalObserved: true, processExitVerified: true };
      const initial = qaPending();
      saved(await memory.commitHost({ kind: 'admit', identity: f.identity, request: initial.request, proof }));
      saved(await memory.commitHost({ kind: 'activate', identity: f.identity, expectedRevision: 0, proof }));
      const commands: QaMutation[] = [patch(f), patch(f), { ...patch(f, 2), activeQuestionId: 'unknown' },
        { ...patch(f, 2), answer: null }, patch(f, 3),
        { kind: 'resolve', target: f.target(4), resolutionId: 'resolved-once', outcome },
        { kind: 'resolve', target: f.target(4), resolutionId: 'resolved-once', outcome },
        patch(f, 5), { kind: 'resolve', target: f.target(5), resolutionId: 'conflict', outcome: { kind: 'cancelled' } }];
      for (const command of commands) assert.deepEqual(normalize(await disk.mutate(command)), normalize(await memory.mutate(command)));
      assert.deepEqual(normalize(await f.bind().read(f.identity)), normalize(await memory.read(f.identity)), 'cold reopen preserves the same terminal/draft');
      const historic = await disk.read(f.identity); assert.ok(historic?.terminal);
      const nextRequest = { ...initial.request, id: 'second' };
      f.identity = { ...f.identity, originTurnId: 'second-turn', requestId: nextRequest.id, requestHash: createHash('sha256').update(QaRequestV1.canonical(nextRequest)).digest('hex') };
      const nextProof = { ...proof, originTurnId: f.identity.originTurnId };
      saved(await memory.commitHost({ kind: 'admit', identity: f.identity, request: nextRequest, proof: nextProof }));
      const next = saved(await memory.commitHost({ kind: 'activate', identity: f.identity, expectedRevision: 0, proof: nextProof }));
      f.seed(qaState([historic, next]));
      const collision: QaMutation = { kind: 'resolve', target: f.target(1), resolutionId: 'resolved-once', outcome: { kind: 'cancelled' } };
      assert.deepEqual(await disk.mutate(collision), await memory.mutate(collision));
      refused(await disk.mutate(collision), 'stale');
      assert.deepEqual(normalize(await disk.read(historic.identity)), normalize(historic), 'historical immutable outcome is retained');
      const read = await disk.read(next.identity); assert.ok(read);
      (read.draft.answers as unknown[]).push('poison');
      assert.deepEqual((await disk.read(next.identity))?.draft.answers, [], 'read snapshots never alias validated cache');
      const bad = { ...patch(f), target: { ...f.target(1), extra: undefined } };
      assert.deepEqual(await disk.mutate(bad), await memory.mutate(bad), 'unknown undefined fields do not disappear through canonical copying');
    } finally { f.close(); }
  }
});

test('file-backed drafts and terminal mutations enforce current ownership revision and immutable outcomes', async () => {
  const f = fixture(); let release: (() => void) | undefined;
  try {
    const disk = f.bind(), initialBytes = f.bytes();
    refused(await disk.mutate({ ...patch(f), target: { ...f.target(1), identity: { ...f.identity, sessionId: 'foreign' } } }), 'not-owner');
    refused(await disk.mutate({ ...patch(f), target: { ...f.target(1), viewGeneration: 0 } }), 'not-owner');
    assert.equal(await disk.read({ ...f.identity, requestHash: '0'.repeat(64) }), undefined);
    assert.equal(f.bytes(), initialBytes);
    const writes = await Promise.all([disk.mutate(patch(f)), f.bind().mutate(patch(f))]);
    assert.equal(writes.filter(r => r.ok).length, 1); refused(writes.find(r => !r.ok)!, 'stale');
    const beforeWait = f.bytes();
    release = acquireSessionFileLock(f.lockRoot, f.root, f.identity.sessionId, 0); assert.ok(release);
    const queued = disk.mutate(patch(f, 2));
    await new Promise(resolve => setTimeout(resolve, 15)); f.generation = 2; release(); release = undefined;
    refused(await queued, 'not-owner'); assert.equal(f.bytes(), beforeWait);
    f.events.length = 0;
    let finalSyncSeen = false;
    const durable = await disk.mutate(patch(f, 2)); saved(durable);
    finalSyncSeen = f.events.lastIndexOf('dir:/') > f.events.indexOf('rename-after:' + f.paths.head);
    assert.equal(finalSyncSeen, true, 'success follows the final file/directory barriers');
    const metadata = JSON.parse(beforeWait), nextMetadata = JSON.parse(f.bytes()); delete metadata.qaState; delete nextMetadata.qaState;
    assert.deepEqual(nextMetadata, metadata, 'draft-only changes preserve unrelated head fields and row count');
    const beforeLost = f.bytes();
    f.hook = e => { if (e === 'file:' + f.paths.head + '.' + process.pid + '.tmp') f.generation = 3; };
    refused(await disk.mutate(patch(f, 3)), 'not-owner'); assert.equal(f.bytes(), beforeLost);
    f.hook = undefined;
    f.safe = false; refused(await disk.mutate(patch(f, 3)), 'storage'); assert.equal(f.bytes(), beforeLost); f.safe = true;
    let invoked = false;
    const getter = Object.defineProperty({ ...patch(f, 3) }, 'answer', { enumerable: true, get() { invoked = true; return null; } });
    refused(await disk.mutate(getter), 'invalid'); assert.equal(invoked, false);
    const noSync = { ...f.fs }; delete noSync.syncDirectory;
    refused(await f.bind(noSync).mutate(patch(f, 3)), 'unsupported');
    const unsupported = { ...f.fs, syncDirectory() { throw Object.assign(new Error('unsupported'), { code: 'ENOTSUP' }); } };
    refused(await f.bind(unsupported).mutate(patch(f, 3)), 'unsupported'); assert.equal(f.bytes(), beforeLost);
    assert.equal((await f.bind(unsupported).inspect()).capability.safeToMutate, false, 'method presence alone cannot report writable storage');
    let afterRename = false;
    f.hook = e => { if (e === 'rename-after:' + f.paths.head) afterRename = true; if (afterRename && e.startsWith('dir:')) throw new Error('Injected postpublication failure'); };
    const resolve: QaMutation = { kind: 'resolve', target: f.target(3), resolutionId: 'terminal', outcome: { kind: 'rejected' } };
    await assert.rejects(disk.mutate(resolve), QaPublicationUncertain);
    const committed = f.bytes(); assert.equal(JSON.parse(committed).qaState.records[0].phase, 'resolved');
    f.hook = undefined; f.events.length = 0;
    const retry = saved(await disk.mutate(resolve)); assert.equal(retry.terminal?.resolutionId, 'terminal');
    assert.equal(f.events.some(e => e.startsWith('rename')), false, 'retry resynchronizes the exact head without a second publication');
    assert.equal(f.bytes(), committed);
    refused(await disk.mutate({ ...resolve, outcome: { kind: 'cancelled' } }), 'stale');
    const head = JSON.parse(committed); f.seed({ ...head.qaState, version: 2, minimumQaReader: 2 });
    const unknown = f.bytes(); refused(await disk.mutate(resolve), 'unsupported'); assert.equal(f.bytes(), unknown);
    await assert.rejects(disk.read(f.identity), e => e instanceof QaStorageRefused && e.reason === 'unsupported');
    assert.equal((await disk.inspect()).capability.safeToMutate, false);
    release = acquireSessionFileLock(f.lockRoot, f.root, f.identity.sessionId, 0); assert.ok(release, 'all settled branches release the shared lock');
  } finally { release?.(); f.close(); }
});


test('independent response budget and committed-row integrity hold at the file boundary', async () => {
  const base = qaPending();
  const request = { version: 1 as const, id: 'large', title: 'Large answers', questions: Array.from({ length: 32 }, (_, i) => ({ id: 'q' + i, type: 'text' as const, title: 'Question', prompt: '', required: false })) };
  const identity = { ...base.identity, requestId: request.id, requestHash: createHash('sha256').update(QaRequestV1.canonical(request)).digest('hex') };
  const record: QaRecord = { ...base, request, identity, draft: { answers: [], activeQuestionId: 'q0' } };
  const f = fixture(record);
  try {
    const answers = request.questions.map(q => ({ questionId: q.id, value: { type: 'text' as const, text: 'x' } }));
    const outcome = { kind: 'submitted' as const, answers, omittedQuestionIds: [] };
    const response = { version: 1, resolutionId: 'maximum', requestId: identity.requestId, requestHash: identity.requestHash, outcome };
    let remaining = 262144 - Buffer.byteLength(JSON.stringify(response));
    for (const answer of answers) { const n = Math.min(16383, remaining); answer.value.text += 'x'.repeat(n); remaining -= n; }
    assert.equal(remaining, 0); assert.equal(Buffer.byteLength(JSON.stringify(response)), 262144);
    const command: QaMutation = { kind: 'resolve', target: f.target(1), resolutionId: 'maximum', outcome };
    assert.ok(Buffer.byteLength(JSON.stringify(command)) > 262144, 'wrapper fields do not consume the independent response budget');
    saved(await f.bind().mutate(command));
    assert.deepEqual((await f.bind().read(identity))?.terminal?.response.outcome, outcome);
    const before = JSON.parse(f.bytes()); before.rows = 1; writeFileSync(f.paths.head, JSON.stringify(before));
    const damaged = f.bytes();
    refused(await f.bind().mutate(command), 'storage'); assert.equal(f.bytes(), damaged, 'cannot acknowledge a head whose committed rows are missing');
    await assert.rejects(f.bind().read(identity), e => e instanceof QaStorageRefused && e.reason === 'storage');
    assert.equal((await f.bind().inspect()).capability.safeToMutate, false);
  } finally { f.close(); }
});

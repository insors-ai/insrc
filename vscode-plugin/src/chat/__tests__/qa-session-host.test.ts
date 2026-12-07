import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { QaHostStore, QaRequestV1 } from '../../../../src/shared/chat-qa.js';
import type { QaDelivery, QaHostMutation, QaIdentity, QaMemoryContext, QaMutation, QaMutationResult, QaRecord } from '../../../../src/shared/chat-qa.js';
import { createFileChatSessionStore, nodeSessionFilesFs, sessionPaths } from '../session-file-store.js';
import type { SessionFilesFs } from '../session-file-store.js';
import { createQaFileBinding } from '../qa-session-store.js';
import { QaPublicationUncertain } from '../qa-session-files.js';
import { readQaTranscriptRef } from '../qa-session-state.js';
import { latestAssistantPin } from '../chat-panel.js';
import { renderRegistryWebviewSource, toViewModel } from '../render-registry.js';
import { bodyStub } from './fake-dom.js';
import { maximumQaRequest } from './qa-widget-evidence.js';
import { qaPending, qaScope } from './qa-session-fixture.js';

function fixture(initial = qaPending()) {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-qa-host-')), root = join(dir, 'sessions'), lockRoot = join(dir, 'locks');
  createFileChatSessionStore({ root, lockRoot, repoKey: qaScope.repoKey, genId: () => qaScope.sessionId }).create('codex');
  const paths = sessionPaths(root, qaScope.sessionId), events: string[] = [];
  let identity = initial.identity, verified = true, terminal = false, exited = false, token = 'owner';
  let hook: ((event: string) => void) | undefined;
  const event = (e: string) => { events.push(e); hook?.(e); };
  const fs: SessionFilesFs = { ...nodeSessionFilesFs,
    appendText(p, data) { event('append:' + p); nodeSessionFilesFs.appendText(p, data); },
    syncFile(p) { event('file:' + p); nodeSessionFilesFs.syncFile!(p); },
    syncDirectory(p) { event('dir:' + p); nodeSessionFilesFs.syncDirectory!(p); },
    rename(from, to) { event('rename-before:' + to); nodeSessionFilesFs.rename(from, to); event('rename-after:' + to); },
  };
  const context: QaMemoryContext = { get identity() { return identity; }, currentViewGeneration: () => 1, owns: candidate => candidate === token,
    verifiesProducer: proof => verified && proof.nativeSessionId === 'native' && proof.originTurnId === identity.originTurnId && proof.terminalObserved === terminal && proof.processExitVerified === exited };
  const bind = () => createQaFileBinding({ root, lockRoot, paths, fs, context });
  const bytes = () => readFileSync(paths.head, 'utf8');
  const rows = () => { try { return readFileSync(paths.rows, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)); } catch { return []; } };
  const proof = () => ({ originTurnId: identity.originTurnId, nativeSessionId: 'native', terminalObserved: terminal, processExitVerified: exited });
  const admit = (): QaHostMutation => ({ kind: 'admit', identity, request: initial.request, proof: proof() });
  const activate = (rev = 0): QaHostMutation => ({ kind: 'activate', identity, expectedRevision: rev, proof: proof() });
  return { root, paths, events, fs, context, bind, bytes, rows, proof, admit, activate, initial,
    set hook(h: typeof hook) { hook = h; }, set verified(b: boolean) { verified = b; }, set finished(b: boolean) { terminal = b; exited = b; },
    set token(t: string) { token = t; }, get identity() { return identity; }, set identity(i: QaIdentity) { identity = i; }, close: () => rmSync(dir, { recursive: true, force: true }) };
}
function saved(result: QaMutationResult): QaRecord { assert.equal(result.ok, true); if (!result.ok) throw new Error(result.code); return result.record; }
function refused(result: QaMutationResult, code: string) { assert.equal(result.ok, false); if (!result.ok) assert.equal(result.code, code); }
const normalize = (result: unknown): unknown => JSON.parse(JSON.stringify(result, (k, v) => k === 'at' ? '<timestamp>' : v));

test('host-only durable Q&A mutations require trusted proofs and preserve delivery transitions', async () => {
  for (const stop of ['completed', 'blocked'] as const) {
    const f = fixture();
    try {
      const disk = f.bind(), memory = QaHostStore.memory(f.context);
      const compare = async (command: QaHostMutation) => {
        const a = await disk.commitHost(command), b = await memory.commitHost(command);
        assert.deepEqual(normalize(a), normalize(b)); return a;
      };
      f.verified = false; refused(await compare(f.admit()), 'not-owner'); assert.equal(f.rows().length, 0);
      f.verified = true;
      const preparing = saved(await compare(f.admit())); assert.equal(preparing.phase, 'preparing');
      assert.deepEqual(saved(await compare(f.admit())), preparing); assert.equal(f.rows().length, 1);
      const forged = { ...f.activate(), proof: { ...f.proof(), terminalObserved: true, processExitVerified: true } };
      refused(await compare(forged), 'not-owner');
      refused(await disk.mutate(f.activate() as unknown as QaMutation), 'invalid');
      refused(await disk.commitHost({ kind: 'resolve' } as unknown as QaHostMutation), 'invalid');
      f.finished = true; saved(await compare(f.activate()));
      refused(await compare(f.activate()), 'stale');
      const resolve: QaMutation = { kind: 'resolve', target: { identity: f.identity, expectedRevision: 1, viewGeneration: 1 }, resolutionId: 'resolution', outcome: { kind: 'cancelled' } };
      const terminal = saved(await disk.mutate(resolve)); assert.deepEqual(normalize(terminal), normalize(saved(await memory.mutate(resolve))));
      const response = terminal.terminal;
      const transition = (expectedRevision: number, next: QaDelivery, ownershipToken = 'owner'): QaHostMutation => ({ kind: 'delivery-transition', identity: f.identity, expectedRevision, resolutionId: 'resolution', next, ownershipToken });
      const intent: QaDelivery = { state: 'launch-intent', resolutionId: 'resolution', attemptId: 'attempt' };
      refused(await compare(transition(2, intent, 'forged-owner')), 'not-owner');
      refused(await compare(transition(1, intent)), 'stale');
      refused(await compare(transition(2, { ...intent, resolutionId: 'different' })), 'invalid');
      saved(await compare(transition(2, intent)));
      const running: QaDelivery = { state: 'running', resolutionId: 'resolution', attemptId: 'attempt', continuationTurnId: 'continuation', pid: 123, startedAt: 456 };
      refused(await compare(transition(3, { ...running, attemptId: 'different' })), 'invalid');
      saved(await compare(transition(3, running)));
      const end: QaDelivery = stop === 'completed' ? { state: 'completed', resolutionId: 'resolution', continuationTurnId: 'continuation' }
        : { state: 'blocked', resolutionId: 'resolution', reason: 'delivery-unknown', message: 'Delivery requires attention.' };
      const done = saved(await compare(transition(4, end))); assert.deepEqual(done.terminal, response);
      refused(await compare(transition(5, { state: 'ready', resolutionId: 'resolution' })), 'invalid');
      assert.deepEqual(saved(await disk.mutate(resolve)), done, 'an old identical resolution does not reset delivery');
      assert.deepEqual(saved(await compare(f.admit())), done, 'repeated admission does not reactivate a terminal group');
      assert.equal(f.rows().length, 1);
      const reference = readQaTranscriptRef(f.rows()[0], qaScope); assert.ok(reference); assert.equal(reference.terminalSnapshot, undefined, 'resolution never rewrites the immutable anchor');
      assert.equal(reference.identity.originTurnId, f.identity.originTurnId);
    } finally { f.close(); }
  }
});

test('admission anchors are durable idempotent and inert before canonical head publication', async () => {
  for (const failure of ['rows-sync', 'temp-sync', 'post-rename', 'partial-row'] as const) {
    const f = fixture();
    try {
      const before = f.bytes(); let failed = false, published = false;
      f.hook = e => {
        if (e === 'rename-after:' + f.paths.head) published = true;
        if (!failed && ((failure === 'rows-sync' && e === 'file:' + f.paths.rows) ||
          (failure === 'temp-sync' && e === 'file:' + f.paths.head + '.' + process.pid + '.tmp') ||
          (failure === 'post-rename' && published && e.startsWith('dir:')))) { failed = true; throw new Error('Injected storage failure'); }
      };
      if (failure === 'partial-row') {
        const append = f.fs.appendText;
        f.fs.appendText = (path, data) => { if (!failed) { failed = true; append(path, data.slice(0, 40)); throw new Error('Partial write'); } append(path, data); };
      }
      const disk = f.bind();
      if (failure === 'post-rename') await assert.rejects(disk.commitHost(f.admit()), QaPublicationUncertain);
      else { refused(await disk.commitHost(f.admit()), 'storage'); assert.equal(f.bytes(), before); assert.equal(await f.bind().read(f.identity), undefined, 'orphan row cannot admit or activate a record'); }
      f.hook = undefined; f.events.length = 0;
      const result = saved(await f.bind().commitHost(f.admit())); assert.equal(result.phase, 'preparing');
      assert.equal(f.rows().length, 1, 'retry reuses a complete orphan or repairs only its proven uncommitted torn tail');
      assert.equal(JSON.parse(f.bytes()).rows, 1);
      const reference = readQaTranscriptRef(f.rows()[0], qaScope); assert.ok(reference);
      assert.equal(latestAssistantPin(f.rows()), null, 'Q&A rows cannot become assistant pins');
      const vm = toViewModel(reference); assert.equal(vm.kind, 'fallback'); assert.equal(vm.role, undefined);
      const factory = eval('(' + renderRegistryWebviewSource() + ')') as (doc: unknown, line: unknown) => { toViewModel(row: unknown): unknown };
      const registry = factory({ createElement: (tag: string) => bodyStub(tag) }, () => bodyStub('div'));
      assert.deepEqual(registry.toViewModel(reference), vm, 'host and actual shell mapping both remain inert');
      const again = saved(await disk.commitHost(f.admit())); assert.deepEqual(again, result); assert.equal(f.rows().length, 1);
      const text = readFileSync(f.paths.rows, 'utf8'); assert.equal(readQaTranscriptRef({ ...f.rows()[0], requestSnapshot: { ...reference.requestSnapshot, title: 'Changed' } }, qaScope), undefined);
      writeFileSync(f.paths.rows, text.replace('Questions', 'Poisoned!'));
      refused(await disk.commitHost(f.admit()), 'unsupported');
    } finally { f.close(); }
  }
  const f = fixture();
  try {
    const result = saved(await f.bind().commitHost(f.admit())); assert.equal(result.phase, 'preparing');
    const rowSync = f.events.indexOf('file:' + f.paths.rows), rowDir = f.events.indexOf('dir:' + f.root, rowSync), headRename = f.events.indexOf('rename-before:' + f.paths.head);
    assert.ok(rowSync >= 0 && rowDir > rowSync && headRename > rowDir, 'row bytes and directory entry are durable before head publication');
    assert.equal(await f.bind().read({ ...f.identity, sessionId: 'other' }), undefined);
    f.finished = true;
    const before = f.bytes();
    f.hook = e => { if (e === 'file:' + f.paths.head + '.' + process.pid + '.tmp') f.verified = false; };
    refused(await f.bind().commitHost(f.activate()), 'not-owner'); assert.equal(f.bytes(), before, 'authentic producer proof is checked again immediately before activation publication');
  } finally { f.close(); }
});


test('maximum request anchors and owner revocation preserve host boundaries', async () => {
  const base = qaPending(), request = maximumQaRequest();
  const identity = { ...base.identity, requestId: request.id, requestHash: createHash('sha256').update(QaRequestV1.canonical(request)).digest('hex') };
  const f = fixture({ ...base, identity, request, draft: { answers: [], activeQuestionId: request.questions[0]!.id } });
  try {
    const noLock = createQaFileBinding({ root: f.root, paths: f.paths, fs: f.fs, context: f.context });
    const before = f.bytes(); refused(await noLock.commitHost(f.admit()), 'unsupported'); assert.equal(f.bytes(), before);
    const disk = f.bind(); saved(await disk.commitHost(f.admit()));
    assert.equal(f.rows().length, 1); assert.ok(Buffer.byteLength(JSON.stringify(f.rows()[0])) > 262144, 'reference wrapper does not reduce the request budget');
    assert.deepEqual(readQaTranscriptRef(f.rows()[0], qaScope)?.requestSnapshot, request);
    assert.deepEqual(saved(await disk.commitHost(f.admit())).request, request);
    f.finished = true; saved(await disk.commitHost(f.activate()));
    saved(await disk.mutate({ kind: 'resolve', target: { identity: f.identity, expectedRevision: 1, viewGeneration: 1 }, resolutionId: 'resolution', outcome: { kind: 'cancelled' } }));
    const resolved = f.bytes();
    const intent: QaHostMutation = { kind: 'delivery-transition', identity: f.identity, expectedRevision: 2, resolutionId: 'resolution', ownershipToken: 'owner', next: { state: 'launch-intent', resolutionId: 'resolution', attemptId: 'attempt' } };
    f.hook = e => { if (e === 'file:' + f.paths.head + '.' + process.pid + '.tmp') f.token = 'new-owner'; };
    refused(await disk.commitHost(intent), 'not-owner'); assert.equal(f.bytes(), resolved);
    f.hook = undefined;
    refused(await disk.commitHost({ ...intent, extra: undefined } as QaHostMutation), 'invalid');
    let getterRan = false;
    const getter = Object.defineProperty({ ...intent }, 'next', { enumerable: true, get() { getterRan = true; return intent.next; } });
    refused(await disk.commitHost(getter), 'invalid'); assert.equal(getterRan, false);
  } finally { f.close(); }
});

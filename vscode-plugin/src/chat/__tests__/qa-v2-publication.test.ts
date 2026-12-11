import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { QaMutationResult, QaRecord, QaRecoveryAction, QaRecoveryAuthorization, QaRecoveryCommit } from '../../../../src/shared/chat-qa.js';
import { createFileChatSessionStore, nodeSessionFilesFs, sessionPaths } from '../session-file-store.js';
import type { SessionFilesFs } from '../session-file-store.js';
import { createQaFileBinding, createQaV2FileBinding } from '../qa-session-store.js';
import { QaPublicationUncertain, QaStorageRefused } from '../qa-session-files.js';
import { acquireSessionFileLock } from '../session-file-lock.js';
import { qaNativeTemp } from './qa-native-temp.js';
import { qaScope } from './qa-session-fixture.js';
import { qaPending } from './qa-session-fixture.js';

function saved(result: QaMutationResult): QaRecord { assert.ok(result.ok, JSON.stringify(result)); if (!result.ok) throw Error(result.code); return result.record; }
function fixture() {
  const dir = qaNativeTemp('v2-publication-'), root = join(dir, 'sessions'), lockRoot = join(dir, 'locks');
  const store = createFileChatSessionStore({ root, lockRoot, repoKey: qaScope.repoKey, genId: () => qaScope.sessionId });
  const session = store.create('codex'), paths = sessionPaths(root, session.id), pending = qaPending();
  const authorizations = new Map<string, QaRecoveryAuthorization>(), commands = new Map<string, QaRecoveryCommit>();
  const attemptIds: string[] = [];
  let owner = true, guard = true;
  const context = { identity: pending.identity, currentViewGeneration: () => 1, owns: (token: string) => owner && token === 'owner', verifiesProducer: () => true,
    authorizeRecovery: (r: QaRecoveryCommit['request']) => authorizations.get(r.recoveryId) };
  const deps = { root, lockRoot, paths, fs: nodeSessionFilesFs, context, writeGuard: () => guard };
  const legacy = () => createQaFileBinding(deps);
  const bind = (fs: SessionFilesFs = nodeSessionFilesFs) => createQaV2FileBinding({ ...deps, fs,
    recoveryHistory: () => ({ commands, attemptIds }) });
  const bytes = () => readFileSync(paths.head, 'utf8');
  const initialize = async () => {
    const proof = { originTurnId: pending.identity.originTurnId, nativeSessionId: 'fixture', terminalObserved: true, processExitVerified: true };
    saved(await legacy().commitHost({ kind: 'admit', identity: pending.identity, request: pending.request, proof }));
    saved(await legacy().commitHost({ kind: 'activate', identity: pending.identity, expectedRevision: 0, proof }));
    saved(await legacy().mutate({ kind: 'patch-draft', target: { identity: pending.identity, expectedRevision: 1, viewGeneration: 1 },
      questionId: 'q', answer: { questionId: 'q', value: { type: 'boolean', value: false } }, activeQuestionId: 'q' }));
    return saved(await legacy().mutate({ kind: 'resolve', target: { identity: pending.identity, expectedRevision: 2, viewGeneration: 1 }, resolutionId: 'decision',
      outcome: { kind: 'submitted', answers: [{ questionId: 'q', value: { type: 'boolean', value: false } }], omittedQuestionIds: [] } }));
  };
  const command = async (action: QaRecoveryAction, recoveryId: string, priorAttemptId?: string) => {
    const record = await bind().read(pending.identity); assert.ok(record);
    const command: QaRecoveryCommit = { kind: 'recover', request: { identity: pending.identity, expectedRevision: record.revision, recoveryId, action,
      ...(action === 'cancel-request' ? {} : { resolutionId: record.terminal!.resolutionId }), ...(priorAttemptId ? { expectedAttemptId: priorAttemptId } : {}) },
      proof: { authorizationId: 'authorization-' + recoveryId, ownershipToken: 'owner', processProofRef: 'process-' + recoveryId } };
    authorizations.set(recoveryId, { request: command.request, proof: command.proof, at: '2026-12-11T12:00:00.000Z', priorProcess: 'exit-proven',
      ...(priorAttemptId ? { priorAttemptId } : {}),
      ...(action === 'cancel-request' ? { cancellationResolutionId: 'cancelled' } : {}),
      ...(action === 'retry-delivery' || action === 'restart-session' ? { nextAttemptId: 'attempt-' + recoveryId, bindingHash: 'b'.repeat(64) } : {}) });
    commands.set(recoveryId, structuredClone(command));
    return command;
  };
  return { dir, root, lockRoot, paths, pending, context, deps, legacy, bind, bytes, initialize, command, authorizations, commands, attemptIds,
    set owner(v: boolean) { owner = v; }, set guard(v: boolean) { guard = v; }, close: () => rmSync(dir, { recursive: true, force: true }) };
}

test('native v2 recovery publication and v1 migration are atomic and lossless', async () => {
  const f = fixture();
  try {
    const original = await f.initialize(), rows = readFileSync(f.paths.rows, 'utf8');
    const source = JSON.parse(f.bytes()); source.custom = { preserve: ['unrelated', 42] };
    writeFileSync(f.paths.head, JSON.stringify(source));
    const before = JSON.parse(f.bytes());
    const migrated = await f.bind().migrate('owner'); assert.equal(migrated.kind, 'supported');
    const after = JSON.parse(f.bytes());
    assert.deepEqual(after, { ...before, qaState: { ...before.qaState, version: 2, minimumQaReader: 2, recoveryEvents: [] } });
    assert.equal(JSON.stringify(after.qaState.records), JSON.stringify(before.qaState.records), 'migration preserves serialized record components');
    assert.equal(readFileSync(f.paths.rows, 'utf8'), rows);
    const migratedBytes = f.bytes(); await f.bind().migrate('owner'); assert.equal(f.bytes(), migratedBytes);
    assert.equal((await f.legacy().inspect()).kind, 'unsupported');
    for (const action of ['retry-delivery', 'restart-session', 'skip-delivery'] as const) {
      const prior = f.attemptIds.at(-1), command = await f.command(action, action, prior);
      const next = saved(await f.bind().commitHost(command));
      if (next.delivery?.state === 'launch-intent') f.attemptIds.push(next.delivery.attemptId);
      assert.deepEqual(next.terminal, original.terminal); assert.deepEqual(next.draft, original.draft);
      const state = JSON.parse(f.bytes()).qaState;
      assert.equal(state.recoveryEvents.length, ['retry-delivery', 'restart-session', 'skip-delivery'].indexOf(action) + 1);
      assert.deepEqual(state.records[0], next);
      assert.equal(JSON.stringify(state.records[0].terminal), JSON.stringify(before.qaState.records[0].terminal));
      assert.equal(JSON.stringify(state.records[0].request), JSON.stringify(before.qaState.records[0].request));
      assert.equal(JSON.stringify(state.records[0].draft), JSON.stringify(before.qaState.records[0].draft));
      const exact = f.bytes(), mtime = statSync(f.paths.head).mtimeMs;
      assert.deepEqual(saved(await f.bind().commitHost(command)), next);
      assert.equal(f.bytes(), exact); assert.equal(statSync(f.paths.head).mtimeMs, mtime);
      assert.equal(readFileSync(f.paths.rows, 'utf8'), rows);
    }
    const skipped = await f.bind().read(f.pending.identity); assert.equal(skipped?.delivery?.state, 'skipped');
  } finally { f.close(); }
  const automatic = fixture();
  try {
    const original = await automatic.initialize(), rows = readFileSync(automatic.paths.rows, 'utf8');
    const command = await automatic.command('skip-delivery', 'automatic-migration');
    assert.deepEqual(saved(await automatic.bind().commitHost(command)).terminal, original.terminal);
    assert.equal(JSON.parse(automatic.bytes()).qaState.version, 2);
    assert.equal(readFileSync(automatic.paths.rows, 'utf8'), rows);
  } finally { automatic.close(); }
  const pending = fixture();
  try {
    const record = pending.pending, proof = { originTurnId: record.identity.originTurnId, nativeSessionId: 'fixture', terminalObserved: true, processExitVerified: true };
    saved(await pending.legacy().commitHost({ kind: 'admit', identity: record.identity, request: record.request, proof }));
    saved(await pending.legacy().commitHost({ kind: 'activate', identity: record.identity, expectedRevision: 0, proof }));
    const cancel = await pending.command('cancel-request', 'pending');
    const result = saved(await pending.bind().commitHost(cancel));
    assert.deepEqual(result.terminal?.response.outcome, { kind: 'cancelled' });
    assert.equal(result.delivery?.state, 'ready');
    assert.deepEqual(saved(await pending.bind().commitHost(cancel)), result);
    assert.equal(JSON.parse(pending.bytes()).qaState.recoveryEvents.length, 1);
  } finally { pending.close(); }
});

test('recovery publication uncertainty retains actual work and identical retry semantics', async () => {
  for (const boundary of ['temp', 'rename-before', 'rename-after', 'directory'] as const) {
    const f = fixture();
    try {
      await f.initialize(); await f.bind().migrate('owner');
      const command = await f.command('retry-delivery', 'uncertain'), before = f.bytes();
      let hit = false, renamed = false;
      const fs: SessionFilesFs = { ...nodeSessionFilesFs,
        syncFile(path) { nodeSessionFilesFs.syncFile!(path); if (boundary === 'temp' && path.endsWith('.tmp')) { hit = true; throw Error('temp sync'); } },
        rename(from, to) { if (boundary === 'rename-before') { hit = true; throw Error('rename uncertain'); }
          nodeSessionFilesFs.rename(from, to); renamed = true; if (boundary === 'rename-after') { hit = true; throw Error('rename acknowledgement'); } },
        syncDirectory(path) { nodeSessionFilesFs.syncDirectory!(path); if (boundary === 'directory' && renamed) { hit = true; throw Error('directory sync'); } },
      };
      const operation = f.bind(fs).commitHost(command);
      if (boundary === 'temp') { const result = await operation; assert.ok(!result.ok && result.code === 'storage'); }
      else await assert.rejects(operation, QaPublicationUncertain);
      assert.equal(hit, true);
      if (!renamed) assert.equal(f.bytes(), before);
      const result = saved(await f.bind().commitHost(command)); assert.equal(result.delivery?.state, 'launch-intent');
      assert.equal(JSON.parse(f.bytes()).qaState.recoveryEvents.length, 1);
      const exact = f.bytes(); saved(await f.bind().commitHost(command)); assert.equal(f.bytes(), exact);
    } finally { f.close(); }
  }
  const f = fixture(); let release: (() => void) | undefined;
  try {
    await f.initialize(); await f.bind().migrate('owner'); const command = await f.command('skip-delivery', 'serialized');
    release = acquireSessionFileLock(f.lockRoot, f.root, qaScope.sessionId); assert.ok(release);
    const port = f.bind(); let firstSettled = false, secondSettled = false;
    const first = port.commitHost(command).finally(() => { firstSettled = true; });
    const second = port.commitHost(command).finally(() => { secondSettled = true; });
    await new Promise(r => setTimeout(r, 30)); assert.equal(firstSettled, false); assert.equal(secondSettled, false);
    release(); release = undefined;
    const a = saved(await first), b = saved(await second); assert.deepEqual(a, b);
    assert.equal(JSON.parse(f.bytes()).qaState.recoveryEvents.length, 1);
  } finally { release?.(); f.close(); }
});

test('v2 recovery refuses unverified scope ownership proofs and damaged committed storage', async () => {
  const f = fixture();
  try {
    await f.initialize(); const command = await f.command('skip-delivery', 'refusal'); const before = f.bytes(), rows = readFileSync(f.paths.rows, 'utf8');
    const unknown = { ...JSON.parse(before), qaState: { version: 3, minimumQaReader: 3, records: [] } };
    for (const text of [JSON.stringify(unknown), before.replace('"version":1', '"version":1,"version":1')]) {
      writeFileSync(f.paths.head, text);
      const result = await f.bind().commitHost(command); assert.equal(result.ok, false); assert.equal(f.bytes(), text);
    }
    writeFileSync(f.paths.head, before); writeFileSync(f.paths.rows, '{"damaged":\n' + rows);
    const result = await f.bind().commitHost(command); assert.ok(!result.ok && result.code === 'storage');
    assert.equal(f.bytes(), before); assert.equal(readFileSync(f.paths.rows, 'utf8'), '{"damaged":\n' + rows);
    writeFileSync(f.paths.rows, rows);
    f.owner = false; assert.equal((await f.bind().commitHost(command)).ok, false); await assert.rejects(f.bind().migrate('owner'), QaStorageRefused);
    f.owner = true; f.guard = false; assert.equal((await f.bind().commitHost(command)).ok, false); f.guard = true;
    f.authorizations.delete('refusal'); assert.equal((await f.bind().commitHost(command)).ok, false);
    assert.equal(f.bytes(), before);
  } finally { f.close(); }
});

test('automatic migration fault boundaries retain either old or complete recovery state', async () => {
  for (const publication of [1, 2]) for (const boundary of ['temp', 'rename', 'after-rename', 'directory']) {
    const f = fixture();
    try {
      const original = await f.initialize(), command = await f.command('skip-delivery', 'migration-fault');
      const rows = readFileSync(f.paths.rows, 'utf8');
      let stage = 0, renamed = false, hit = false;
      const fault = () => { hit = true; throw Error('owned publication fault'); };
      const fs: SessionFilesFs = { ...nodeSessionFilesFs,
        writeExclusive(path, text) { stage++; renamed = false; nodeSessionFilesFs.writeExclusive!(path, text); },
        syncFile(path) { nodeSessionFilesFs.syncFile!(path); if (stage === publication && path.endsWith('.tmp') && boundary === 'temp') fault(); },
        rename(from, to) { if (stage === publication && boundary === 'rename') fault(); nodeSessionFilesFs.rename(from, to); renamed = true; if (stage === publication && boundary === 'after-rename') fault(); },
        syncDirectory(path) { nodeSessionFilesFs.syncDirectory!(path); if (stage === publication && renamed && boundary === 'directory') fault(); },
      };
      try { const result = await f.bind(fs).commitHost(command); assert.equal(result.ok, false); }
      catch (error) { assert.ok(error instanceof QaPublicationUncertain); }
      assert.equal(hit, true);
      const head = JSON.parse(f.bytes()), events = head.qaState.recoveryEvents ?? [];
      assert.ok(events.length === 0 || events.length === 1);
      assert.deepEqual(head.qaState.records[0].terminal, original.terminal);
      assert.equal(head.qaState.records[0].delivery.state, events.length ? 'skipped' : 'ready');
      assert.equal(readFileSync(f.paths.rows, 'utf8'), rows);
      saved(await f.bind().commitHost(command));
      assert.equal(JSON.parse(f.bytes()).qaState.recoveryEvents.length, 1);
    } finally { f.close(); }
  }
});

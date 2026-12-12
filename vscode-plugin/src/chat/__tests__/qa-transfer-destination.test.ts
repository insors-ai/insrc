import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { existsSync, readFileSync, writeFileSync, mkdirSync, lstatSync, unlinkSync, symlinkSync } from 'node:fs';
import { qaQueueFixture } from './qa-queue-fixture.js';
import { observeProcess } from '../session-lock.js';
import { createAttachmentStore } from '../attachment-store.js';
import { createQaTransferPreparer, nativeQaTransferIo } from '../qa-transfer-destination.js';
import type { QaTransferIo } from '../qa-transfer-destination.js';
import { sessionPaths, createFileChatSessionStore } from '../session-file-store.js';
import { sessionFileName } from '../session-output.js';

const titles = ['recovery destination owns durable attachment copies after source deletion', 'failed recovery preparation retains source data and staging custody'];
if (process.env['INSRC_QA_CUTOVER_NAMESPACE'] !== '1') {
  for (const title of titles) test(title, () => {
    const env = { ...process.env, INSRC_QA_CUTOVER_NAMESPACE: '1' }; delete env['NODE_TEST_CONTEXT'];
    const run = spawnSync('unshare', ['-Urpf', '--mount-proc', '--kill-child=SIGKILL', process.execPath, '--import', 'tsx', '--test', '--test-reporter=tap', '--test-name-pattern=' + title, fileURLToPath(import.meta.url)], { env, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(run.status, 0, run.stdout + run.stderr); assert.match(run.stdout, /# fail 0/);
  });
} else {
async function fixture() {
  const f = qaQueueFixture(), store = f.upgrade(), actual = observeProcess(process.pid);
  assert.equal(actual.kind, 'present'); if (actual.kind !== 'present') throw Error('native identity');
  const owner = { windowKey: 'A', pid: process.pid, pidStartedAt: actual.startedAt }; store.presence(owner);
  const assets = createAttachmentStore({ root: join(f.home, 'chat-attachments') });
  const picked = join(f.dir, 'source.txt'), bytes = Buffer.alloc(768 * 1024 + 41, 123); bytes[999] = 34; writeFileSync(picked, bytes);
  const ref = await assets.addFile('source', picked);
  const sent = store.enqueue({ key: 'source::one', sessionId: 'source', turnId: 'one', windowKey: 'A', origin: 'review-pane', text: 'selected text', attachments: [ref] }); assert.ok(sent.ok);
  const command = { sourceSessionId: 'source', recoveryId: 'one-recovery', selected: store.qaTransfers!.select('source'), intent: { provider: 'codex' as const, cwd: f.workspaceRoot, permissionMode: 'manual' as const, runConfig: { model: 'captured', effort: 'high' } } };
  const reservation = store.qaTransfers!.reserve(command, owner); assert.equal(reservation?.kind, 'reserved'); if (reservation?.kind !== 'reserved') throw Error('reservation');
  const sourceHead = sessionPaths(f.fallbackRoot, 'source').head; mkdirSync(f.fallbackRoot, { recursive: true }); writeFileSync(sourceHead, '{old corrupt head with uncertain native handle');
  const destination = join(reservation.paths.attachmentRoot, sessionFileName(reservation.destinationSessionId), ref.id);
  return { ...f, store, owner, assets, bytes, ref, sent, command, reservation, sourceHead, destination, closeAll() { store.close(); f.close(); } };
}
test(titles[0]!, async () => {
  const f = await fixture();
  try {
    const preparer = createQaTransferPreparer(f.store.qaTransfers!), phases: string[] = [];
    const a = createQaTransferPreparer(f.store.qaTransfers!, { progress: phase => phases.push(phase) });
    const work = a.run(f.reservation); assert.equal(preparer.run(f.reservation), work, 'duplicate observers share actual accepted IO');
    const result = await work; assert.equal(result.kind, 'committed'); if (result.kind !== 'committed') throw Error(result.reason);
    const stored = createFileChatSessionStore({ root: f.fallbackRoot, lockRoot: f.reservation.paths.lockRoot }).get(result.destinationSessionId)!;
    assert.equal(stored.nativeSessionId, undefined); assert.equal(stored.liveTurn, undefined); assert.equal(stored.transcript.length, 0); assert.equal(stored.provider, 'codex'); assert.equal(stored.model, 'captured'); assert.equal(stored.effort, 'high');
    assert.deepEqual(stored.recoveryOrigin, { repoKey: f.reservation.repoKey, sessionId: 'source', recoveryId: f.command.recoveryId });
    assert.equal(readFileSync(f.sourceHead, 'utf8'), '{old corrupt head with uncertain native handle');
    const moved = f.store.list().filter(row => row.sessionId === result.destinationSessionId); assert.equal(moved.length, 1); assert.equal(moved[0]!.origin, 'review-pane'); assert.equal(moved[0]!.text, 'selected text'); assert.equal(moved[0]!.attachments[0]!.path, f.destination);
    assert.notEqual(lstatSync(f.ref.path).ino, lstatSync(f.destination).ino); assert.deepEqual(readFileSync(f.destination), f.bytes);
    await f.assets.removeSession('source'); assert.equal(existsSync(f.ref.path), false); assert.deepEqual(readFileSync(f.destination), f.bytes, 'destination owns bytes independently of source removal');
    unlinkSync(f.sourceHead); assert.ok(createFileChatSessionStore({ root: f.fallbackRoot }).get(result.destinationSessionId), 'destination survives loss of the source head');
    assert.deepEqual(await preparer.run(f.reservation), result, 'receipt replay requires no source file or new copy');
    assert.deepEqual(phases, ['creating','copying','verifying','publishing']);
    await assert.rejects(preparer.run(structuredClone(f.reservation)), /native reservation/);
  } finally { f.closeAll(); }
});
test(titles[1]!, async () => {
  const paused = await fixture();
  let unblock!: () => void;
  try {
    let enter!: () => void;
    const entered = new Promise<void>(resolve => { enter = resolve; }), wait = new Promise<void>(resolve => { unblock = resolve; });
    const io: QaTransferIo = { ...nativeQaTransferIo, open: (async (...args: Parameters<typeof nativeQaTransferIo.open>) => {
      const fd = await nativeQaTransferIo.open(...args);
      if (args[0] !== paused.destination) return fd;
      return new Proxy(fd, { get(target, key) {
        if (key === 'write') return async (...values: unknown[]) => { enter(); await wait; return (target.write as Function).apply(target, values); };
        const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value;
      } });
    }) as typeof nativeQaTransferIo.open };
    const work = createQaTransferPreparer(paused.store.qaTransfers!, { io }).run(paused.reservation);
    try {
      await entered;
      assert.equal(await Promise.race([work, Promise.resolve('notification deadline')]), 'notification deadline');
      assert.equal(createQaTransferPreparer(paused.store.qaTransfers!).run(paused.reservation), work, 'deadline/observer replacement cannot repeat accepted copy work');
      assert.equal(paused.store.qaTransfers!.receipt(paused.command.recoveryId), undefined);
      await paused.assets.removeSession('source'); await paused.assets.removeSession(paused.reservation.destinationSessionId);
      assert.ok(existsSync(paused.ref.path)); assert.ok(existsSync(paused.destination), 'actual in-flight files remain pinned');
      unblock(); assert.equal((await work).kind, 'committed');
    } finally { unblock(); await work; }
  } finally { paused.closeAll(); }
  for (const fault of ['write','sync','commit','symlink','orphan','changed-row'] as const) {
    const f = await fixture();
    try {
      let calls = 0;
      const io: QaTransferIo = { ...nativeQaTransferIo, open: (async (...args: Parameters<typeof nativeQaTransferIo.open>) => {
        const fd = await nativeQaTransferIo.open(...args);
        if (args[0] !== f.destination || !['write','sync'].includes(fault)) return fd;
        return new Proxy(fd, { get(target, key) {
          if (key === fault) return async (...values: unknown[]) => {
            if (++calls === (fault === 'write' ? 2 : 1)) throw Error('injected ' + fault + ' failure');
            return (target[key as 'write'] as Function).apply(target, values);
          };
          const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value;
        } });
      }) as typeof nativeQaTransferIo.open };
      if (fault === 'symlink') { unlinkSync(f.ref.path); symlinkSync(join(f.dir, 'source.txt'), f.ref.path); }
      if (fault === 'orphan') { mkdirSync(join(f.reservation.paths.attachmentRoot, sessionFileName(f.reservation.destinationSessionId)), { recursive: true }); writeFileSync(f.destination, 'unrecorded orphan'); }
      const ledger = fault === 'commit' ? { ...f.store.qaTransfers!, commit() { throw Error('injected commit failure'); } } : f.store.qaTransfers!;
      const preparer = createQaTransferPreparer(ledger, { io, progress(phase) { if (phase === 'publishing' && fault === 'changed-row') assert.equal(f.store.cancel(f.sent.message.seq), true); } });
      const result = await preparer.run(f.reservation); assert.equal(result.kind, 'retained', fault); assert.equal(f.store.qaTransfers!.receipt(f.command.recoveryId), undefined);
      assert.equal(readFileSync(f.sourceHead, 'utf8'), '{old corrupt head with uncertain native handle');
      if (fault !== 'changed-row') assert.equal(f.store.list().filter(row => row.sessionId === 'source').length, 1);
      assert.equal(f.store.list().filter(row => row.sessionId === f.reservation.destinationSessionId).length, 0, 'failure never publishes destination rows or a view-switch receipt');
      await f.assets.removeSession('source'); await f.assets.removeSession(f.reservation.destinationSessionId); assert.ok(existsSync(f.ref.path), 'failed preparation retains source custody');
      assert.ok(f.store.qaTransfers!.pinnedSessionIds().has(f.reservation.destinationSessionId));
      if (['write','sync','commit'].includes(fault)) {
        const ino = lstatSync(f.destination).ino;
        const retry = await createQaTransferPreparer(f.store.qaTransfers!).run(f.reservation);
        assert.equal(retry.kind, 'committed', fault + ' retry'); assert.equal(lstatSync(f.destination).ino, ino, 'recorded partial copy is resumed without another file'); assert.deepEqual(readFileSync(f.destination), f.bytes);
      } else if (fault === 'orphan') assert.equal(readFileSync(f.destination, 'utf8'), 'unrecorded orphan', 'orphan is neither adopted nor deleted');
    } finally { f.closeAll(); }
  }
});
}

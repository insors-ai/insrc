import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QaHostStore } from '../../../../src/shared/chat-qa.js';
import type { QaStore, QaMutation, QaMutationResult, QaRecord, QaOutcome } from '../../../../src/shared/chat-qa.js';
import { createQaWidgetController } from '../qa-widget-controller.js';
import type { QaClientAction, QaHostMessage, QaViewTarget } from '../qa-widget-protocol.js';

function deferred() { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; }
async function fixture(options: { read?: (port: QaStore) => Promise<QaRecord | undefined>; mutate?: (command: QaMutation, port: QaStore) => Promise<QaMutationResult>; post?: (message: QaHostMessage) => void | Promise<void>; postTimeoutMs?: number; storeTimeoutMs?: number } = {}) {
  const identity = { repoKey: 'repo', sessionId: 's', originTurnId: 't', requestId: 'r', requestHash: 'a'.repeat(64) };
  let current: QaViewTarget | undefined = { ...identity, viewGeneration: 1 };
  const port = QaHostStore.memory({ get identity() { if (!current) return identity; const { viewGeneration: _generation, ...value } = current; return value; }, currentViewGeneration: () => current?.viewGeneration ?? -1, owns: () => true, verifiesProducer: () => true });
  const request = { version: 1 as const, id: 'r', title: 'Group', questions: [{ id: 'q', type: 'boolean' as const, title: 'Q', prompt: '?', required: true, feedback: 'none' as const }, { id: 'notes', type: 'text' as const, title: 'Notes', prompt: '?', required: false }] };
  const proof = { originTurnId: 't', nativeSessionId: 'native', terminalObserved: true, processExitVerified: true };
  assert.ok((await port.commitHost({ kind: 'admit', identity, request, proof })).ok);
  assert.ok((await port.commitHost({ kind: 'activate', identity, expectedRevision: 0, proof })).ok);
  let reads = 0, writes = 0;
  const events: QaHostMessage[] = [], attempts: QaHostMessage[] = [], faults: string[] = [];
  const store: QaStore = { read: id => { reads++; return options.read ? options.read(port) : port.read(id); }, mutate: cmd => { writes++; return options.mutate ? options.mutate(cmd, port) : port.mutate(cmd); } };
  const initialRecord = (await port.read(identity))!;
  const controller = createQaWidgetController({ store, initialRecord, currentTarget: () => current, post: async message => { attempts.push(structuredClone(message)); await options.post?.(message); events.push(message); }, onFault: code => { faults.push(code); }, ...(options.postTimeoutMs !== undefined ? { postTimeoutMs: options.postTimeoutMs } : {}), ...(options.storeTimeoutMs !== undefined ? { storeTimeoutMs: options.storeTimeoutMs } : {}) });
  const target = { ...current };
  const draft = (expectedRevision = 1, editId = 'e', value = false): Extract<QaClientAction, { type: 'qa-draft' }> => ({ type: 'qa-draft', target, expectedRevision, editId, questionId: 'q', answer: { questionId: 'q', value: { type: 'boolean', value } }, activeQuestionId: 'q' });
  return { identity, target, request, port, store, controller, events, attempts, faults, draft, get reads() { return reads; }, get writes() { return writes; }, set current(next: QaViewTarget | undefined) { current = next; } };
}
const acks = (events: QaHostMessage[]) => events.filter(e => e.type === 'qa-ack');

test('serialized drafts acknowledge committed revisions and deduplicate identical edits', async () => {
  const entered = deferred(), release = deferred();
  const f = await fixture({ mutate: async (command, port) => { entered.resolve(); await release.promise; return port.mutate(command); } });
  await f.controller.show(); f.events.length = 0;
  const first = f.controller.handle(f.draft()); await entered.promise;
  const second = f.controller.handle(f.draft(2, 'second', true));
  assert.equal(f.writes, 1); assert.equal(acks(f.events).length, 0); assert.equal((await f.port.read(f.identity))?.revision, 1);
  release.resolve(); await first; await second;
  assert.deepEqual(acks(f.events).map(e => [e.editId, e.savedRevision]), [['e', 2], ['second', 3]]);
  const state = await f.port.read(f.identity); assert.equal(state?.revision, 3);
  const reordered = { ...f.draft(), target: { viewGeneration: 1, requestHash: f.target.requestHash, requestId: 'r', originTurnId: 't', sessionId: 's', repoKey: 'repo' } };
  await f.controller.handle(reordered);
  assert.equal(f.writes, 2); assert.equal(acks(f.events).at(-1)?.savedRevision, 2);
  assert.deepEqual(await f.port.read(f.identity), state);
  await f.controller.handle(f.draft(1, 'e', true));
  assert.equal(f.writes, 2); assert.equal(f.faults.at(-1), 'stale');

  let lost = false;
  const retry = await fixture({ post: message => { if (message.type === 'qa-ack' && !lost) { lost = true; throw Error('transport failed'); } } });
  await retry.controller.handle(retry.draft()); await retry.controller.handle(retry.draft());
  assert.equal(retry.writes, 1); assert.equal(acks(retry.events).length, 1); assert.ok(retry.faults.includes('transport'));
  assert.ok(retry.events.some(e => e.type === 'qa-state' && e.projection.saveState === 'error'));

  const absent = await fixture({ postTimeoutMs: 5, post: message => message.type === 'qa-ack' ? new Promise<void>(() => {}) : undefined });
  await absent.controller.handle(absent.draft());
  assert.ok(absent.events.some(e => e.type === 'qa-state' && e.projection.saveState === 'error'));
  await absent.controller.handle(absent.draft(2, 'next'));
  assert.equal((await absent.port.read(absent.identity))?.revision, 3, 'an absent acknowledgement cannot block subsequent queued work');
  const dead = await fixture({ postTimeoutMs: 5, post: () => new Promise<void>(() => {}) });
  await dead.controller.handle(dead.draft());
  assert.equal(dead.attempts.length, 2, 'one failed state and one bounded error publication');
  assert.ok(dead.attempts.some(e => e.type === 'qa-state' && e.projection.saveState === 'error'));
  assert.equal(acks(dead.attempts).length, 0);

  const evicted = await fixture();
  for (let i = 0; i < 66; i++) await evicted.controller.handle(evicted.draft(i + 1, 'edit-' + i, i % 2 === 0));
  const before = await evicted.port.read(evicted.identity), count = acks(evicted.events).length;
  await evicted.controller.handle(evicted.draft(1, 'edit-0', true));
  assert.deepEqual(await evicted.port.read(evicted.identity), before);
  assert.equal(acks(evicted.events).length, count);
  assert.equal(evicted.faults.at(-1), 'stale');
});

const terminalAction = (target: QaViewTarget, outcome: QaOutcome, resolutionId = 'resolution', expectedRevision = 1): QaClientAction => ({ type: 'qa-resolve', target, expectedRevision, resolutionId, outcome });
test('explicit group outcomes preserve validation immutability and resolution identity', async () => {
  const f = await fixture();
  await f.controller.handle(terminalAction(f.target, { kind: 'submitted', answers: [], omittedQuestionIds: [] }));
  assert.equal(f.writes, 0); assert.equal((await f.port.read(f.identity))?.phase, 'pending');
  assert.ok(f.events.some(e => e.type === 'qa-state' && e.projection.issues.some(i => i.questionId === 'q' && i.code === 'missing-required')));
  const valid: QaOutcome = { kind: 'submitted', answers: [{ questionId: 'q', value: { type: 'boolean', value: false } }], omittedQuestionIds: [] };
  const command = terminalAction(f.target, valid);
  await f.controller.handle(command);
  const first = await f.port.read(f.identity); assert.equal(first?.revision, 2);
  assert.equal(first?.phase, 'resolved');
  assert.deepEqual(first?.terminal?.response.outcome, { ...valid, omittedQuestionIds: ['notes'] });
  assert.deepEqual(first?.delivery, { state: 'ready', resolutionId: 'resolution' });
  await f.controller.handle(command);
  await f.controller.handle({ ...command, resolutionId: 'conflict' });
  await f.controller.handle(terminalAction(f.target, { kind: 'cancelled' }));
  assert.deepEqual(await f.port.read(f.identity), first);
  assert.equal(acks(f.events).length, 0, 'terminal responses use state, never a draft acknowledgement');
  assert.ok(f.events.filter(e => e.type === 'qa-state' && e.projection.record.phase === 'resolved').every(e => e.type === 'qa-state' && !e.projection.editable));
  const count = f.events.length;
  await f.controller.handle({ ...command, target: { ...f.target, viewGeneration: 2 } });
  await f.controller.handle({ ...command, target: { ...f.target, sessionId: 'foreign' }, unexpected: true });
  assert.equal(f.events.length, count, 'malformed old-view actions cannot change the active view state');

  let lost = false;
  const retry = await fixture({ post: message => { if (message.type === 'qa-state' && message.projection.record.phase === 'resolved' && !lost) { lost = true; throw Error('lost terminal reply'); } } });
  const resolved = terminalAction(retry.target, valid);
  await retry.controller.handle(resolved); await retry.controller.handle(resolved);
  assert.equal((await retry.port.read(retry.identity))?.revision, 2);
  assert.ok(retry.events.some(e => e.type === 'qa-state' && e.projection.record.terminal?.resolutionId === 'resolution'));
  const release = deferred(), entered = deferred();
  const delayed = await fixture({ storeTimeoutMs: 5, mutate: async (cmd, port) => { entered.resolve(); await release.promise; return port.mutate(cmd); } });
  const delayedAction = terminalAction(delayed.target, valid);
  const uncertain = delayed.controller.handle(delayedAction); await entered.promise; await uncertain;
  assert.equal((await delayed.port.read(delayed.identity))?.phase, 'pending');
  assert.ok(delayed.events.some(e => e.type === 'qa-state' && e.projection.saveState === 'error'));
  const repeated = delayed.controller.handle(delayedAction);
  assert.equal(delayed.writes, 1);
  release.resolve(); await repeated;
  assert.equal((await delayed.port.read(delayed.identity))?.revision, 2);
  assert.equal(acks(delayed.events).length, 0);

  const invalidReply = await fixture({ mutate: async (cmd, port) => {
    const result = await port.mutate(cmd);
    if (!result.ok || !result.record.terminal) return result;
    return { ...result, record: { ...result.record, terminal: { ...result.record.terminal, response: { ...result.record.terminal.response, outcome: { kind: 'cancelled' } } } } };
  } });
  await invalidReply.controller.handle(terminalAction(invalidReply.target, valid));
  assert.ok(invalidReply.faults.includes('unsupported'));
  assert.ok(invalidReply.events.every(e => e.type !== 'qa-state' || e.projection.saveState !== 'saved'));

  const historical = await fixture();
  await historical.controller.handle(terminalAction(historical.target, { kind: 'cancelled' }, 'used'));
  const snapshot = await historical.port.read(historical.identity);
  const next = { ...historical.target, originTurnId: 'next', requestHash: 'b'.repeat(64) };
  historical.current = next;
  const { viewGeneration: _generation, ...identity } = next;
  const proof = { originTurnId: 'next', nativeSessionId: 'native', terminalObserved: true, processExitVerified: true };
  assert.ok((await historical.port.commitHost({ kind: 'admit', identity, request: historical.request, proof })).ok);
  assert.ok((await historical.port.commitHost({ kind: 'activate', identity, expectedRevision: 0, proof })).ok);
  await historical.controller.show();
  const pending = await historical.port.read(identity);
  await historical.controller.handle(terminalAction(next, { kind: 'rejected' }, 'used'));
  assert.deepEqual(await historical.port.read(identity), pending);
  await historical.controller.handle(terminalAction(next, { kind: 'rejected' }, 'fresh'));
  assert.equal((await historical.port.read(identity))?.terminal?.resolutionId, 'fresh');
  assert.deepEqual(await historical.port.read(historical.identity), snapshot);
});

test('reject and cancel bypass answer completeness without delivery or approval side effects', async () => {
  for (const kind of ['rejected', 'cancelled'] as const) {
    const f = await fixture();
    const invalid = f.controller.handle({ ...f.draft(), answer: { questionId: 'q', value: { type: 'text', text: 'wrong answer mode' } } });
    const decline = f.controller.handle(terminalAction(f.target, { kind, feedback: '  User explanation  ' }));
    await invalid; await decline;
    const record = await f.port.read(f.identity);
    assert.equal(record?.phase, 'resolved'); assert.equal(record?.revision, 2);
    assert.deepEqual(record?.terminal?.response.outcome, { kind, feedback: '  User explanation  ' });
    assert.deepEqual(record?.delivery, { state: 'ready', resolutionId: 'resolution' });
    assert.equal(acks(f.events).length, 0);
    const snapshot = await f.port.read(f.identity);
    await f.controller.handle({ ...terminalAction(f.target, { kind }), grant: true });
    await f.controller.handle(f.draft(2, 'after-terminal'));
    assert.deepEqual(await f.port.read(f.identity), snapshot);
  }
  const f = await fixture({ postTimeoutMs: 5, post: () => new Promise<void>(() => {}) });
  const invalid = { ...terminalAction(f.target, { kind: 'cancelled' }), unexpected: true };
  await Promise.all(Array.from({ length: 100 }, () => f.controller.handle(invalid)));
  assert.equal(f.writes, 0);
  assert.equal(f.attempts.length, 2, 'malformed-input error publications are coalesced, with only one bounded fallback');
});

test('foreign stale failed and conflicting draft mutations leave records unchanged', async () => {
  const unreadable = await fixture({ read: async () => { throw Error('private read failure'); } });
  await unreadable.controller.handle(unreadable.draft());
  assert.equal(unreadable.writes, 0);
  assert.ok(unreadable.events.some(e => e.type === 'qa-state' && e.projection.saveState === 'error'));
  assert.doesNotMatch(JSON.stringify(unreadable.events), /private read failure/);
  const neverRead = await fixture({ storeTimeoutMs: 5, read: () => new Promise(() => {}) });
  await neverRead.controller.show();
  assert.ok(neverRead.events.some(e => e.type === 'qa-state' && e.projection.saveState === 'error'));
  assert.equal(neverRead.writes, 0); neverRead.controller.dispose();
  const finishWrite = deferred(), writeEntered = deferred();
  const stalled = await fixture({ storeTimeoutMs: 5, mutate: async (cmd, port) => { writeEntered.resolve(); await finishWrite.promise; return port.mutate(cmd); } });
  const early = stalled.controller.handle(stalled.draft()); await writeEntered.promise; await early;
  assert.ok(stalled.events.some(e => e.type === 'qa-state' && e.projection.saveState === 'error'));
  assert.equal(acks(stalled.events).length, 0);
  const later = stalled.controller.handle(stalled.draft(2, 'later'));
  assert.equal(stalled.writes, 1, 'timeout reports an error but never releases uncertain write serialization');
  finishWrite.resolve(); await later;
  assert.deepEqual(acks(stalled.events).map(e => e.savedRevision), [2, 3]);
  const f = await fixture(); await f.controller.show();
  const before = await f.port.read(f.identity), baseline = f.reads;
  let accessed = false;
  await f.controller.handle({ ...f.draft(), get answer() { accessed = true; return null; } });
  for (const key of Object.keys(f.target) as (keyof QaViewTarget)[]) {
    await f.controller.handle({ ...f.draft(), target: { ...f.target, [key]: typeof f.target[key] === 'number' ? 2 : key === 'requestHash' ? 'b'.repeat(64) : 'foreign' } });
  }
  assert.equal(accessed, false); assert.equal(f.reads, baseline); assert.equal(f.writes, 0);
  await f.controller.handle(f.draft(0));
  await f.controller.handle({ ...f.draft(), answer: { questionId: 'q', value: { type: 'text', text: 'bad' } } });
  assert.deepEqual(await f.port.read(f.identity), before); assert.equal(acks(f.events).length, 0);
  assert.ok(f.events.some(e => e.type === 'qa-state' && e.projection.saveState === 'error'));

  for (const mode of ['throw', 'typed', 'unsupported', 'not-owner'] as const) {
    const failed = await fixture({ mutate: async () => {
      if (mode === 'throw') throw Error('secret answer body must not be exposed');
      return { ok: false, code: mode === 'typed' ? 'storage' : mode === 'not-owner' ? 'not-owner' : 'unsupported' };
    } });
    await failed.controller.handle(failed.draft()); // No preceding show(): retain the read snapshot on first-write failure.
    assert.equal((await failed.port.read(failed.identity))?.revision, 1);
    assert.equal(acks(failed.events).length, 0);
    assert.ok(failed.events.some(e => e.type === 'qa-state' && e.projection.saveState === 'error'));
    assert.doesNotMatch(JSON.stringify(failed.events) + JSON.stringify(failed.faults), /secret answer body/);
    if (mode === 'unsupported' || mode === 'not-owner') {
      assert.ok(failed.events.some(e => e.type === 'qa-state' && e.projection.editable === false));
      const writes = failed.writes;
      await failed.controller.handle({ ...failed.draft(), bad: true });
      await failed.controller.handle(failed.draft());
      await failed.controller.show();
      assert.equal(failed.writes, writes);
      assert.ok(failed.events.filter(e => e.type === 'qa-state' && e.projection.saveState === 'error').every(e => e.type === 'qa-state' && !e.projection.editable));
    }
  }

  const hold = deferred(), entered = deferred();
  const switched = await fixture({ mutate: async (cmd, port) => { entered.resolve(); await hold.promise; return port.mutate(cmd); } });
  const one = switched.controller.handle(switched.draft()); await entered.promise;
  const queued = switched.controller.handle(switched.draft(2, 'queued'));
  switched.current = { ...switched.target, viewGeneration: 2 }; hold.resolve();
  await one; await queued;
  assert.equal(switched.writes, 1); assert.equal((await switched.port.read(switched.identity))?.revision, 1);
  assert.equal(switched.events.length, 0);
  switched.controller.dispose(); await switched.controller.handle(switched.draft()); assert.equal(switched.writes, 1);

  const clones = await fixture({ post: message => { if (message.type === 'qa-state') (message.projection.record as { revision: number }).revision = -1; } });
  await clones.controller.show(); await clones.controller.handle({ ...clones.draft(), bad: true });
  assert.equal((await clones.port.read(clones.identity))?.revision, 1);
  assert.equal(acks(clones.events).length, 0);

  const gate = deferred(), started = deferred();
  const flooded = await fixture({ mutate: async (cmd, port) => { started.resolve(); await gate.promise; return port.mutate(cmd); } });
  await flooded.controller.show();
  const initial = flooded.controller.handle(flooded.draft()); await started.promise;
  const excess = Array.from({ length: 100 }, (_, i) => flooded.controller.handle(flooded.draft(1, 'flood-' + i)));
  assert.equal(flooded.writes, 1); assert.ok(flooded.faults.includes('busy'));
  gate.resolve(); await initial; await Promise.all(excess);
  assert.equal(flooded.writes, 64); assert.equal(acks(flooded.events).length, 1);
  assert.equal((await flooded.port.read(flooded.identity))?.revision, 2);
});

test('queued actions and identical retries cannot outlive a read-only refusal',async()=>{
 for(const code of ['unsupported','not-owner'] as const){
  const entered=deferred(),release=deferred();let calls=0;
  const f=await fixture({mutate:async(command,port)=>{calls++;if(calls===1){entered.resolve();await release.promise;return {ok:false,code,current:(await port.read(command.target.identity))!};}return port.mutate(command);}});
  try{
   const before=await f.port.read(f.identity),first=f.controller.handle(f.draft());await entered.promise;
   const retry=f.controller.handle(f.draft()); // Same immutable edit: the normal lost-ack retry.
   const other=f.controller.handle(f.draft(1,'already-queued',true));
   const terminal=f.controller.handle(terminalAction(f.target,{kind:'cancelled'},'queued-terminal'));
   const show=f.controller.show();const reads=f.reads;release.resolve();await first;await retry;await other;await terminal;await show;
   assert.equal(calls,1);assert.equal(f.writes,1);assert.equal(f.reads,reads,'latched queued jobs cannot read or mutate the port');assert.deepEqual(await f.port.read(f.identity),before);assert.equal(acks(f.events).length,0);
   assert.ok(f.events.filter(e=>e.type==='qa-state').every(e=>e.type==='qa-state'&&!e.projection.editable));
  }finally{release.resolve();f.controller.dispose();}
 }
 // A retry after a reported deadline still joins the unknown operation.
 const release=deferred(),refused=deferred();let patches=0;
 const delayed=await fixture({storeTimeoutMs:5,post:m=>{if(m.type==='qa-state'&&m.projection.issues.some(i=>i.code==='storage-refused'))refused.resolve();},mutate:async(c,p)=>{if(c.kind==='patch-draft'){patches++;await release.promise;return {ok:false,code:'storage',current:(await p.read(c.target.identity))!};}return p.mutate(c);}});
 try{const first=delayed.controller.handle(delayed.draft());await first;await delayed.controller.handle(delayed.draft());assert.equal(patches,1);release.resolve();await refused.promise;await delayed.controller.handle(terminalAction(delayed.target,{kind:'cancelled'},'after-refusal'));assert.equal(patches,1);assert.equal((await delayed.port.read(delayed.identity))?.phase,'resolved');}finally{release.resolve();delayed.controller.dispose();}
 // A duplicate terminal attempt cannot commit after its original was refused.
 const terminalEntered=deferred(),terminalRelease=deferred();let terminalCalls=0;
 const terminal=await fixture({mutate:async(c,p)=>{terminalCalls++;if(terminalCalls===1){terminalEntered.resolve();await terminalRelease.promise;return {ok:false,code:'storage',current:(await p.read(c.target.identity))!};}return p.mutate(c);}});
 try{const command=terminalAction(terminal.target,{kind:'cancelled'},'old-intent');const first=terminal.controller.handle(command);await terminalEntered.promise;const retry=terminal.controller.handle(command);terminalRelease.resolve();await first;await retry;assert.equal(terminalCalls,1);assert.equal((await terminal.port.read(terminal.identity))?.phase,'pending');await terminal.controller.handle(terminalAction(terminal.target,{kind:'rejected'},'new-intent'));assert.equal((await terminal.port.read(terminal.identity))?.terminal?.response.outcome.kind,'rejected');}finally{terminalRelease.resolve();terminal.controller.dispose();}
 // Completed typed failure has a distinct receipt from a thrown/unknown write.
 const settled=await fixture({mutate:async()=>({ok:false,code:'storage'})});try{await settled.controller.handle(settled.draft());assert.ok(settled.events.some(e=>e.type==='qa-state'&&e.projection.issues.some(i=>i.code==='storage-refused')));assert.equal(acks(settled.events).length,0);}finally{settled.controller.dispose();}
 const unknown=await fixture({mutate:async()=>{throw Error('unknown commit');}});try{await unknown.controller.handle(unknown.draft());assert.ok(unknown.events.some(e=>e.type==='qa-state'&&e.projection.issues.some(i=>i.code==='storage')));assert.ok(!unknown.events.some(e=>e.type==='qa-state'&&e.projection.issues.some(i=>i.code==='storage-refused')));}finally{unknown.controller.dispose();}
});

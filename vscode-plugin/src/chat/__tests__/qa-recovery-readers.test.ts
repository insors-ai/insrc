import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { QaRecord, QaRecoveryEvent } from '../../../../src/shared/chat-qa.js';
import { inspectQaSession, readQaRecord } from '../qa-session-state.js';
import { parseQaHostMessage } from '../qa-widget-protocol.js';
import { qaPending, qaResolved, qaScope } from './qa-session-fixture.js';

const at = '2026-12-11T12:00:00.000Z';
const head = (records: readonly QaRecord[], recoveryEvents: readonly QaRecoveryEvent[] = []) =>
  ({ id: qaScope.sessionId, qaState: { version: 2, minimumQaReader: 2, records, recoveryEvents } });
const event = (record: QaRecord): QaRecoveryEvent => ({ recoveryId: 'retry', identity: record.identity,
  action: 'retry-delivery', at, resolutionId: record.terminal!.resolutionId, nextAttemptId: 'new', bindingHash: 'b'.repeat(64) });

test('Q&A readers strictly separate v1 v2 and future recovery state', () => {
  const ready = qaResolved(), retry = event(ready);
  const launched: QaRecord = { ...ready, revision: 3, delivery: { state: 'launch-intent', resolutionId: 'resolution', attemptId: 'new' } };
  const skip: QaRecoveryEvent = { recoveryId: 'skip', identity: ready.identity, action: 'skip-delivery', at,
    resolutionId: 'resolution', priorAttemptId: 'new' };
  const skipped: QaRecord = { ...ready, revision: 4, delivery: { state: 'skipped', resolutionId: 'resolution', recoveryId: 'skip', at } };
  for (const raw of [head([qaPending()]), head([ready]), head([launched], [retry]), head([skipped], [retry, skip])]) {
    const before = JSON.stringify(raw);
    assert.equal(inspectQaSession(raw, qaScope).kind, 'unsupported');
    const inspected = inspectQaSession(raw, qaScope, 2);
    assert.equal(inspected.kind, 'supported'); assert.equal(inspected.capability.supportedVersion, 2);
    assert.equal(JSON.stringify(raw), before);
  }
  assert.equal(readQaRecord(skipped, qaScope), undefined);
  assert.deepEqual(readQaRecord(skipped, qaScope, 2), skipped);
  const malformed: unknown[] = [
    { id: qaScope.sessionId, qaState: { version: 1, minimumQaReader: 1, records: [skipped] } },
    { id: qaScope.sessionId, qaState: { version: 1, minimumQaReader: 1, records: [ready], recoveryEvents: [] } },
    { id: qaScope.sessionId, qaState: { ...head([ready]).qaState, version: 3, minimumQaReader: 3 } },
    { id: qaScope.sessionId, qaState: { ...head([ready]).qaState, minimumQaReader: 1 } },
    head([skipped]), head([launched], [retry, retry]), head([ready], [retry]),
    head([launched], [{ ...retry, identity: { ...retry.identity, requestHash: 'a'.repeat(64) } }]),
    head([launched], [{ ...retry, resolutionId: 'different' }]),
    head([launched], [{ ...retry, nextAttemptId: 'different' }]),
    head([launched], [{ ...retry, at: '2026-02-30T00:00:00Z' }]),
    head([launched], [{ ...retry, proof: true } as QaRecoveryEvent]),
    head([launched], [{ ...retry, bindingHash: undefined }]),
    head([skipped], [retry, { ...skip, priorAttemptId: 'wrong' }]),
    head([skipped], [retry, skip, { ...retry, recoveryId: 'late' }]),
    head([{ ...skipped, delivery: { ...skipped.delivery!, at: '2026-12-12T00:00:00Z' } } as QaRecord], [retry, skip]),
    head([{ ...launched, identity: { ...launched.identity, future: undefined } } as QaRecord], [retry]),
  ];
  for (const raw of malformed) {
    const before = JSON.stringify(raw);
    assert.equal(inspectQaSession(raw, qaScope, 2).kind, 'unsupported');
    assert.equal(JSON.stringify(raw), before);
  }
  const used: QaRecoveryEvent = { ...retry, priorAttemptId: 'original' };
  assert.equal(inspectQaSession(head([launched], [used, { ...retry, recoveryId: 'reuse', priorAttemptId: 'new', nextAttemptId: 'original' }]), qaScope, 2).kind, 'unsupported');
  const cancelled = { ...ready, terminal: { ...ready.terminal!, at } };
  const cancel: QaRecoveryEvent = { recoveryId: 'cancel', identity: ready.identity, action: 'cancel-request', at, resolutionId: 'resolution' };
  assert.equal(inspectQaSession(head([cancelled], [cancel]), qaScope, 2).kind, 'supported');
  assert.equal(inspectQaSession(head([launched], [cancel, { ...retry, priorAttemptId: 'normal-cancellation-delivery' }]), qaScope, 2).kind, 'unsupported', 'cancel audit must retain its original terminal timestamp');
  assert.equal(inspectQaSession(head([{ ...launched, terminal: cancelled.terminal }], [cancel, { ...retry, priorAttemptId: 'normal-cancellation-delivery' }]), qaScope, 2).kind, 'supported', 'normal delivery may run between cancellation and explicit retry');
  assert.equal(inspectQaSession(head([ready], [cancel]), qaScope, 2).kind, 'unsupported');
  let read = false;
  const getter = Object.defineProperty({}, '0', { enumerable: true, get() { read = true; return retry; } });
  assert.equal(inspectQaSession(head([launched], getter as unknown as QaRecoveryEvent[]), qaScope, 2).kind, 'unsupported');
  const array = [retry]; Object.defineProperty(array, '0', { enumerable: true, get() { read = true; return retry; } });
  assert.equal(inspectQaSession(head([launched], array), qaScope, 2).kind, 'unsupported'); assert.equal(read, false);
});

test('recovery projections contain current state without exposing historical audit', () => {
  const ready = qaResolved(), skipped: QaRecord = { ...ready, revision: 3,
    delivery: { state: 'skipped', resolutionId: 'resolution', recoveryId: 'skip', at } };
  const state = { type: 'qa-state', projection: { target: { ...ready.identity, viewGeneration: 1 }, record: skipped,
    editable: false, saveState: 'saved', issues: [] } };
  assert.deepEqual(parseQaHostMessage(state), state);
  assert.equal(parseQaHostMessage({ ...state, recoveryEvents: [] }), undefined);
  assert.equal(parseQaHostMessage({ ...state, projection: { ...state.projection, recoveryEvents: [] } }), undefined);
  assert.equal(parseQaHostMessage({ ...state, projection: { ...state.projection, record: { ...skipped, recoveryEvents: [] } } }), undefined);
  assert.equal(parseQaHostMessage({ ...state, projection: { ...state.projection, editable: true } }), undefined);
});

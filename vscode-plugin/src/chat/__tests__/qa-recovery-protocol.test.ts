import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ajv } from 'ajv';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { Static } from '@sinclair/typebox';
import type { QaRecoveryCommit, QaRecoveryEvent, QaRecoveryRequest } from '../../../../src/shared/chat-qa.js';
import { QA_RECOVERY_COMMIT_SCHEMA, QA_RECOVERY_EVENT_SCHEMA, QA_RECOVERY_REQUEST_SCHEMA } from '../../../../src/shared/chat-qa-recovery.js';
import { parseQaRecoverAction, parseQaRecoveryState, parseQaTransferAction, parseQaTransferState, parseQaSourceRecoverAction, parseQaSourceRecoveryState, QA_RECOVER_ACTION_SCHEMA, QA_RECOVERY_STATE_SCHEMA } from '../qa-recovery-protocol.js';
import type { QaRecoverAction, QaRecoveryStateMessage } from '../qa-recovery-protocol.js';
import { qaResolved } from './qa-session-fixture.js';

test('targeted recovery controls reject forged oversized and stale metadata', () => {
  const record = qaResolved(), target = { ...record.identity, viewGeneration: 7 }, current = { target, record };
  const action: QaRecoverAction = { type: 'qa-recover', target, expectedRevision: record.revision, recoveryId: 'operation', action: 'retry-delivery', resolutionId: 'resolution' };
  const state: QaRecoveryStateMessage = { type: 'qa-recovery-state', target, expectedRevision: record.revision,
    recovery: { status: 'available', actions: ['check-status', 'stop-and-recover', 'recover-new-chat'], message: 'Recovery is available.' } };
  const ajv = new Ajv({ strict: true });
  assert.equal(ajv.validate(QA_RECOVER_ACTION_SCHEMA, action), true);
  assert.equal(ajv.validate(QA_RECOVERY_STATE_SCHEMA, state), true);
  assert.deepEqual(parseQaRecoverAction(action, current), action);
  for (const name of ['check-status', 'stop-and-recover', 'recover-new-chat', 'retry-delivery', 'restart-session', 'skip-delivery'] as const)
    assert.ok(parseQaRecoverAction({ ...action, action: name }, current));
  assert.deepEqual(parseQaRecoveryState(state, current), state);
  const malformed: unknown[] = [null, {}, { ...action, proof: {} }, { ...action, proof: undefined }, { ...action, authorizationId: 'forged' },
    { ...action, expectedRevision: -1 }, { ...action, expectedRevision: Number.MAX_SAFE_INTEGER },
    { ...action, recoveryId: 'x'.repeat(257) }, { ...action, expectedAttemptId: 'x'.repeat(1025) },
    { ...action, target: { ...target, requestHash: 'bad' } }, { ...action, target: { ...target, future: true } },
    { ...action, action: 'cancel-request' }, { ...action, action: 'approve-artifact' },
    { ...action, resolutionId: undefined }, { ...action, resolutionId: 'foreign' },
    { ...action, expectedRevision: record.revision + 1 }, { ...action, target: { ...target, viewGeneration: 8 } },
    { ...action, target: { ...target, sessionId: 'elsewhere' } },
    { ...action, expectedAttemptId: 'foreign' },
  ];
  let accessed = false;
  malformed.push(Object.defineProperty({ ...action }, 'target', { enumerable: true, get() { accessed = true; return target; } }));
  for (const input of malformed) assert.equal(parseQaRecoverAction(input, current), undefined);
  assert.equal(accessed, false);
  const launching = { ...current, record: { ...record, delivery: { state: 'launch-intent' as const, resolutionId: 'resolution', attemptId: 'actual' } } };
  assert.equal(parseQaRecoverAction(action, launching), undefined, 'delivery-changing commands must name the current attempt');
  assert.equal(parseQaRecoverAction({ ...action, expectedAttemptId: 'foreign' }, launching), undefined);
  assert.ok(parseQaRecoverAction({ ...action, expectedAttemptId: 'actual' }, launching));
  const blocked = { ...current, record: { ...record, delivery: { state: 'blocked' as const, resolutionId: 'resolution', reason: 'failed' as const, message: 'Retry available' } } };
  assert.equal(parseQaRecoverAction({ ...action, expectedAttemptId: 'actual' }, blocked), undefined, 'public blocked state cannot establish an attempt');
  assert.ok(parseQaRecoverAction({ ...action, expectedAttemptId: 'actual' }, { ...blocked, blockedAttemptId: 'actual' }));
  assert.equal(parseQaRecoverAction(action, { ...blocked, blockedAttemptId: 'actual' }), undefined);
  const oversized = { ...action, target: { ...target, repoKey: '\u0001'.repeat(1024), sessionId: '\u0001'.repeat(1024), originTurnId: '\u0001'.repeat(1024) },
    expectedAttemptId: '\u0001'.repeat(1024), resolutionId: '\u0001'.repeat(256), recoveryId: '\u0001'.repeat(256) };
  assert.ok(parseQaRecoverAction(oversized), 'maximum valid action metadata fits the envelope');
  assert.equal(parseQaRecoverAction({ ...oversized, padding: 'x'.repeat(32768) }), undefined);
  for (const input of [{ ...state, recoveryEvents: [] }, { ...state, expectedRevision: 99 }, { ...state, target: { ...target, viewGeneration: 8 } },
    { ...state, recovery: { ...state.recovery, actions: ['check-status', 'check-status'] } },
    { ...state, recovery: { ...state.recovery, actions: ['grant-permission'] } },
    { ...state, recovery: { ...state.recovery, message: 'x'.repeat(8193) } },
    { ...state, recovery: { ...state.recovery, ownershipToken: 'forged' } },
  ]) assert.equal(parseQaRecoveryState(input, current), undefined);
  assert.equal(parseQaRecoveryState({ ...state, recovery: { ...state.recovery, message: '\u0001'.repeat(8192) } }), undefined);
});

test('recovery wire schemas retain independent public type parity', () => {
  type Mutable<T> = T extends readonly (infer E)[] ? Mutable<E>[] : T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;
  type Equal<A, B> = [A] extends [B] ? [B] extends [A] ? true : false : false;
  const parity: [Equal<Mutable<QaRecoverAction>, Static<typeof QA_RECOVER_ACTION_SCHEMA>>,
    Equal<Mutable<QaRecoveryStateMessage>, Static<typeof QA_RECOVERY_STATE_SCHEMA>>,
    Equal<Mutable<QaRecoveryCommit>, Static<typeof QA_RECOVERY_COMMIT_SCHEMA>>,
    Equal<Mutable<QaRecoveryRequest>, Static<typeof QA_RECOVERY_REQUEST_SCHEMA>>,
    Equal<Mutable<QaRecoveryEvent>, Static<typeof QA_RECOVERY_EVENT_SCHEMA>>] = [true, true, true, true, true];
  assert.ok(parity.every(Boolean));
  const compiler = spawnSync(process.execPath, [fileURLToPath(new URL('../../../../node_modules/typescript/bin/tsc', import.meta.url)),
    '--noEmit', '--strict', '--exactOptionalPropertyTypes', '--noUncheckedIndexedAccess', '--module', 'nodenext',
    '--target', 'es2022', '--skipLibCheck', '--verbatimModuleSyntax', fileURLToPath(import.meta.url)], { encoding: 'utf8', timeout: 60000 });
  assert.equal(compiler.status, 0, compiler.stdout + compiler.stderr);
});

test('source recovery and transfer selectors preserve closed authority and full queue capacity', () => {
  const target = { repoKey: 'repo', sessionId: 'chat', viewGeneration: 4 };
  const selected = Array.from({ length: 500 }, (_, i) => ({ seq: i + 1, hash: 'a'.repeat(64) }));
  const transfer = { type: 'qa-transfer', target, recoveryId: 'move', selected };
  assert.ok(Buffer.byteLength(JSON.stringify(transfer)) > 32768);
  assert.deepEqual(parseQaTransferAction(transfer), transfer, '500 explicit hashes fit the dedicated transfer metadata budget');
  for (const value of [{ ...transfer, selected: [...selected, selected[0]] }, { ...transfer, selected: [selected[0], selected[0]] }, { ...transfer, intent: {} }, { ...transfer, nativeSessionId: 'forged' }, { ...transfer, selected: [{ seq: 1, hash: 'wrong' }] }]) assert.equal(parseQaTransferAction(value), undefined);
  assert.ok(parseQaTransferAction({ ...transfer, selected: [] }), 'moving no source rows is explicit');
  assert.ok(parseQaTransferState({ type: 'qa-transfer-state', target, stage: 'available', candidates: selected, message: 'Choose rows.' }));
  const source = { type: 'qa-source-recover', target, sourceEpoch: 'producer', recoveryId: 'stop', action: 'stop-and-recover' };
  assert.deepEqual(parseQaSourceRecoverAction(source), source);
  for (const extra of [{ grant: true }, { resolutionId: 'forged' }, { nativePid: process.pid }, { ownershipToken: 'forged' }, { proof: {} }]) assert.equal(parseQaSourceRecoverAction({ ...source, ...extra }), undefined);
  const state = { type: 'qa-source-recovery-state', target, sourceEpoch: 'producer', recovery: { status: 'stopping', actions: ['check-status','recover-new-chat'], message: 'Stopping owned work.', recoveryId: 'stop', controlEpoch: 'current' } };
  const current = { target, sourceEpoch: 'producer', recoveryId: 'stop', controlEpoch: 'current' };
  assert.ok(parseQaSourceRecoveryState(state, current));
  assert.equal(parseQaSourceRecoveryState({ ...state, sourceEpoch: 'old' }, current), undefined);
  assert.equal(parseQaSourceRecoveryState({ ...state, recovery: { ...state.recovery, controlEpoch: 'old' } }, current), undefined);
  const record = qaResolved(), qaTarget = { ...record.identity, viewGeneration: 4 };
  const canonicalState = { type: 'qa-recovery-state', target: qaTarget, expectedRevision: record.revision, recovery: state.recovery };
  assert.ok(parseQaRecoveryState(canonicalState, { target: qaTarget, record, recovery: current }));
  assert.equal(parseQaRecoveryState({ ...canonicalState, recovery: { ...state.recovery, recoveryId: 'old' } }, { target: qaTarget, record, recovery: current }), undefined);
  assert.equal(parseQaRecoveryState({ ...canonicalState, recovery: { ...state.recovery, controlEpoch: 'old' } }, { target: qaTarget, record, recovery: current }), undefined);
});

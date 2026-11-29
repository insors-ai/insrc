// Epic E20261014613abdb3 Story S002 t3 — the outbox projection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectOutbox, projectSessionOutbox } from '../chat-outbox.js';
import { REPO_TURN_CAPACITY, sessionQueueWait, type QueuedMessage, type SessionQueueSnapshot } from '../chat-queue-store.js';

let next = 0;
const row = (sessionId: string, state: QueuedMessage['state'], text: string, extra: Partial<QueuedMessage> = {}): QueuedMessage => {
  next += 1;
  return { seq: next, key: `${sessionId}::t${next}`, sessionId, turnId: `t${next}`, windowKey: 'w-A', origin: 'typed', text, attachments: [], state, attempts: 0, createdAt: next, updatedAt: next, ...extra };
};
const titles: Record<string, string> = { mine: 'my chat', other: 'board search', third: 'docs' };
const titleOf = (id: string): string | undefined => titles[id];

test('wait reason uses shared eligibility for FIFO, retries, origin and capacity', () => {
  const activeA = row('A', 'processing', 'waiting for approval', { waitingOn: 'approval' });
  const youngerA = row('A', 'retrying', 'later A', { nextAttemptAt: 300, windowKey: 'unavailable' });
  const retryB = row('B', 'retrying', 'retry B', { nextAttemptAt: 300, windowKey: 'unavailable' });
  const missingC = row('C', 'queued', 'closed origin', { windowKey: 'unavailable' });
  const freeD = row('D', 'queued', 'eligible');
  const lease = (message: QueuedMessage) => ({ sessionId: message.sessionId, seq: message.seq, epoch: message.key,
    pid: 1, windowKey: message.windowKey, heartbeatAt: 200 });
  const snapshot: SessionQueueSnapshot = {
    at: 200, rows: [activeA, youngerA, retryB, missingC, freeD],
    leases: [lease(activeA)], presence: [{ pid: 1, windowKey: 'w-A', heartbeatAt: 200 }],
  };
  const projected = (s: SessionQueueSnapshot, m: QueuedMessage) => projectSessionOutbox(s, m.sessionId, { titleOf })
    .rows.find((entry) => entry.seq === m.seq)?.waitReason;
  for (const [message, reason] of [[youngerA, 'same-session'], [retryB, 'retry-delay'], [missingC, 'origin-unavailable'], [freeD, undefined]] as const) {
    assert.equal(sessionQueueWait(message, snapshot), reason);
    assert.equal(projected(snapshot, message), reason);
  }
  assert.equal(projected(snapshot, activeA), 'approval');
  // One slot short of the limit still runs D; the last free slot taken makes D wait for capacity.
  const others = Array.from({ length: REPO_TURN_CAPACITY - 1 }, (_, i) => row(`E${i}`, 'processing', `active ${i}`));
  const oneShort = { ...snapshot, rows: [...snapshot.rows, ...others.slice(1)], leases: [lease(activeA), ...others.slice(1).map(lease)] };
  assert.equal(projected(oneShort, freeD), undefined);
  const full = { ...snapshot, rows: [...snapshot.rows, ...others], leases: [lease(activeA), ...others.map(lease)] };
  assert.equal(projected(full, freeD), 'capacity');
  assert.deepEqual(projectSessionOutbox(full, 'D', { titleOf }).capacity, { occupied: REPO_TURN_CAPACITY, total: REPO_TURN_CAPACITY });
  assert.deepEqual(projectSessionOutbox(full, 'idle-draft', { titleOf }).rows, []);
});

test("outbox projection: with a turn running, the chat's two waiting messages show places 2 and 3, one message from another chat is ahead, and the running chat is named", () => {
  const rows = [
    row('other', 'processing', 'fix the board search', { windowKey: 'w-B' }),
    row('third', 'queued', 'update docs'),
    row('mine', 'queued', 'add a test'),
    row('mine', 'queued', 'then the docs'),
  ];
  const view = projectOutbox(rows, 'mine', { titleOf, here: (m) => m.windowKey === 'w-A' });
  assert.deepEqual(view.rows.map((r) => [r.text, r.position, r.state]), [['add a test', 2, 'queued'], ['then the docs', 3, 'queued']]);
  assert.equal(view.aheadFromOtherChats, 1);
  assert.deepEqual(view.runningChat, { title: 'board search', here: false });
  assert.equal(view.blockedBy, undefined, 'no card is waiting');
  assert.equal(view.sessionId, 'mine');

  // The same queue seen by the window that runs the other chat's message.
  assert.deepEqual(projectOutbox(rows, 'mine', { titleOf, here: (m) => m.windowKey === 'w-B' }).runningChat, { title: 'board search', here: true });
});

test('outbox projection: processing rows are dropped, failed and not-delivered rows have no place, blockedBy comes from another chat\'s processing row, attachments are counted and the note is carried', () => {
  const ref = { id: 'a', name: 'a.png', kind: 'image' as const, size: 1, path: '/a' };
  const rows = [
    row('mine', 'failed', 'stopped one', { error: 'stopped by the user', attachments: [ref, ref] }),
    row('other', 'processing', 'needs approval', { waitingOn: 'approval' }),
    row('mine', 'not-delivered', 'lost one', { error: 'its window was closed' }),
    row('mine', 'retrying', 'retry me', { attempts: 2, nextAttemptAt: 99 }),
    row('other', 'queued', 'after'),
  ];
  const view = projectOutbox(rows, 'mine', { titleOf, note: 'That message is no longer in the outbox.' });
  assert.deepEqual(
    view.rows.map((r) => ({ text: r.text, position: r.position, state: r.state, attachments: r.attachments, error: r.error })),
    [
      { text: 'stopped one', position: undefined, state: 'failed', attachments: 2, error: 'stopped by the user' },
      { text: 'lost one', position: undefined, state: 'not-delivered', attachments: 0, error: 'its window was closed' },
      { text: 'retry me', position: 1, state: 'retrying', attachments: 0, error: undefined },
    ],
  );
  assert.equal(view.rows[2]?.attempt, 2);
  assert.equal(view.rows[2]?.nextAttemptAt, 99);
  assert.equal(view.aheadFromOtherChats, 0, 'the other chat\'s waiting message is behind');
  assert.deepEqual(view.blockedBy, { chatTitle: 'board search', reason: 'approval' });
  assert.deepEqual(view.runningChat, { title: 'board search', here: false });
  assert.equal(view.note, 'That message is no longer in the outbox.');

  // The running chat itself: its processing row is in its transcript; no blockedBy about itself.
  const own = projectOutbox(rows, 'other', { titleOf });
  assert.deepEqual(own.rows.map((r) => r.text), ['after']);
  assert.equal(own.blockedBy, undefined);
  assert.equal(own.runningChat, undefined);
  assert.equal(own.aheadFromOtherChats, 1, "this chat's retrying message runs first");

  // A chat with nothing waiting counts every other chat's waiting message; an untitled chat is named plainly.
  const none = projectOutbox(rows, 'third', { titleOf: () => undefined });
  assert.deepEqual(none.rows, []);
  assert.equal(none.aheadFromOtherChats, 2);
  assert.deepEqual(none.blockedBy, { chatTitle: 'another chat', reason: 'approval' });
});

test('a retrying row carries attempt and nextAttemptAt', () => {
  const view = projectOutbox([row('mine', 'retrying', 'retry me', { attempts: 2, nextAttemptAt: 99 }), row('mine', 'queued', 'plain')], 'mine', { titleOf });
  const retrying = view.rows.find((r) => r.text === 'retry me');
  assert.equal(retrying?.attempt, 2);
  assert.equal(retrying?.nextAttemptAt, 99);
  const plain = view.rows.find((r) => r.text === 'plain');
  assert.equal(plain?.attempt, undefined, 'a message never retried carries neither');
  assert.equal(plain?.nextAttemptAt, undefined);
});

// Epic ccaff8742f67c4ff/s1: this chat's own processing message is exposed as `running` (the current
// prompt for the progress bar) — and is NOT also named as another chat's runningChat.
test("outbox projection: the chat's own processing message is running (text + attachment count), absent otherwise, on both projectors", () => {
  const ref = { id: 'a', name: 'a.png', kind: 'image' as const, size: 1, path: '/a' };
  const rows = [
    row('mine', 'processing', 'current prompt', { attachments: [ref] }),
    row('mine', 'queued', 'waiting one'),
  ];
  const view = projectOutbox(rows, 'mine', { titleOf });
  assert.deepEqual(view.running, { text: 'current prompt', attachments: 1 });
  assert.equal(view.runningChat, undefined, 'the running chat is this one, not another');
  // A different chat sees the same queue: no own running, the other chat is named instead.
  const other = projectOutbox(rows, 'other', { titleOf });
  assert.equal(other.running, undefined);
  assert.deepEqual(other.runningChat, { title: 'my chat', here: false });
  // Nothing processing at all: no running anywhere.
  const idle = projectOutbox([row('mine', 'queued', 'waiting one')], 'mine', { titleOf });
  assert.equal(idle.running, undefined);

  // The session-snapshot projector carries the same field (its rows keep the processing row).
  const lease = { sessionId: 'mine', seq: rows[0]!.seq, epoch: rows[0]!.key, pid: 1, windowKey: 'w-A', heartbeatAt: 200 };
  const snapshot: SessionQueueSnapshot = { at: 200, rows, leases: [lease], presence: [{ pid: 1, windowKey: 'w-A', heartbeatAt: 200 }] };
  const sv = projectSessionOutbox(snapshot, 'mine', { titleOf });
  assert.deepEqual(sv.running, { text: 'current prompt', attachments: 1 });
  assert.equal(sv.rows.some((r) => r.state === 'processing'), true, 'the processing row stays in the session view rows');
  assert.equal(projectSessionOutbox(snapshot, 'other', { titleOf }).running, undefined);
  const idleSnap: SessionQueueSnapshot = { at: 200, rows: [rows[1]!], leases: [], presence: [] };
  assert.equal(projectSessionOutbox(idleSnap, 'mine', { titleOf }).running, undefined);
});

/**
 * ISSUE-f90ce6f9ae6ea9c2 — the chat lock.
 *
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/chat-lock.test.ts
 *
 * Real temp directory, fake host process table. Two instances stand for two windows.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createChatLocks, UNREADABLE_RECORD_GRACE_MS, type ChatLockFs, type ChatLocks } from '../chat-lock.js';

/** pid → identity of each live fake host. */
function windows(dir: string): { live: Map<number, string>; errors: string[]; open(pid: number, id?: string, io?: ChatLockFs): ChatLocks } {
  const live = new Map<number, string>();
  const errors: string[] = [];
  return {
    live,
    errors,
    open(pid, id = `${pid}@1`, io = fs) {
      live.set(pid, id);
      return createChatLocks({
        fs: io,
        lockDir: dir,
        hostPid: pid,
        hostStartedAt: id,
        isAlive: (p, _s, identity) => live.has(p) && (identity === undefined || live.get(p) === identity),
        logger: { warn: () => {}, error: (m) => errors.push(m) },
      });
    },
  };
}

const temp = (): string => fs.mkdtempSync(join(tmpdir(), 'chat-lock-'));

test('hold is exclusive between two lock instances and returns at once', () => {
  const dir = temp();
  const w = windows(dir);
  const a = w.open(10);
  const b = w.open(20);
  assert.equal(a.hold('s1', 'shown'), true);
  // hold is synchronous: its answer is a boolean, not a promise to wait on.
  assert.equal(b.hold('s1', 'shown'), false);
  assert.equal(a.heldElsewhere('s1'), false);
  assert.equal(b.heldElsewhere('s1'), true);
  assert.equal(b.hold('s2', 'shown'), true, 'another chat is free');
  a.dropAll();
  assert.equal(b.heldElsewhere('s1'), false);
  assert.equal(b.hold('s1', 'shown'), true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the lock stays while any reason remains and its file goes when the last is dropped', () => {
  const dir = temp();
  const w = windows(dir);
  const a = w.open(10);
  const b = w.open(20);
  const file = join(dir, 's1.chat.lock');
  fs.writeFileSync(join(dir, 's1.lock'), 'turn lock');
  assert.equal(a.hold('s1', 'shown'), true);
  assert.equal(a.hold('s1', 'queued'), true);
  assert.equal(a.hold('s1', 'running'), true);
  a.drop('s1', 'shown');
  a.drop('s1', 'running');
  a.drop('s1', 'running'); // dropping a reason twice gives nothing more up
  assert.equal(fs.existsSync(file), true);
  assert.equal(b.hold('s1', 'shown'), false);
  b.drop('s1', 'shown'); // a window that does not hold it removes nothing
  assert.equal(fs.existsSync(file), true);
  a.drop('s1', 'queued');
  assert.equal(fs.existsSync(file), false);
  assert.equal(fs.readFileSync(join(dir, 's1.lock'), 'utf8'), 'turn lock');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a record of a dead or reused host pid is replaced; a live one never is', () => {
  const dir = temp();
  const w = windows(dir);
  const a = w.open(10);
  const b = w.open(20);
  assert.equal(a.hold('dead', 'shown'), true);
  assert.equal(a.hold('reused', 'shown'), true);
  assert.equal(b.hold('dead', 'shown'), false);
  w.live.delete(10);
  assert.equal(b.heldElsewhere('dead'), false);
  assert.equal(b.hold('dead', 'shown'), true);
  w.live.set(10, '10@2'); // the pid now belongs to another process
  assert.equal(b.hold('reused', 'shown'), true);
  // The old window comes too late: it neither removes nor re-takes the new holder's lock.
  a.drop('dead', 'shown');
  assert.equal(fs.existsSync(join(dir, 'dead.chat.lock')), true);
  assert.equal(a.hold('reused', 'queued'), false);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['dead.chat.lock', 'reused.chat.lock']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('an unreadable record counts as held only while it is new', () => {
  const dir = temp();
  const w = windows(dir);
  const a = w.open(10);
  const file = join(dir, 's1.chat.lock');
  fs.writeFileSync(file, '{"hostP');
  assert.equal(a.heldElsewhere('s1'), true);
  assert.equal(a.hold('s1', 'shown'), false);
  const old = new Date(Date.now() - UNREADABLE_RECORD_GRACE_MS - 1000);
  fs.utimesSync(file, old, old);
  assert.equal(a.heldElsewhere('s1'), false);
  assert.equal(a.hold('s1', 'shown'), true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('while one window replaces a stale record another does not', () => {
  const dir = temp();
  const w = windows(dir);
  const a = w.open(10);
  const b = w.open(20);
  assert.equal(a.hold('s1', 'shown'), true);
  w.live.delete(10);
  const guard = join(dir, 's1.chat.lock.replace');
  fs.writeFileSync(guard, '30');
  assert.equal(b.hold('s1', 'shown'), false);
  // A guard left by a window that died is cleared, and the next attempt takes the chat.
  const old = new Date(Date.now() - UNREADABLE_RECORD_GRACE_MS - 1000);
  fs.utimesSync(guard, old, old);
  assert.equal(b.hold('s1', 'shown'), false);
  assert.equal(b.hold('s1', 'shown'), true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('an unwritable lock directory refuses the hold, logs once and leaves turn locks alone', () => {
  const dir = temp();
  const w = windows(dir);
  const denied = (): never => {
    throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
  };
  const touched: string[] = [];
  const a = w.open(10, '10@1', {
    mkdirSync: fs.mkdirSync,
    writeFileSync: (p) => {
      touched.push(p);
      denied();
    },
    readFileSync: (p) => {
      touched.push(p);
      return fs.readFileSync(p, 'utf8');
    },
    unlinkSync: fs.unlinkSync,
    statSync: fs.statSync,
  });
  assert.equal(a.hold('s1', 'shown'), false);
  assert.equal(a.hold('s1', 'shown'), false);
  assert.equal(w.errors.length, 1);
  assert.deepEqual(touched.filter((p) => !p.endsWith('.chat.lock')), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

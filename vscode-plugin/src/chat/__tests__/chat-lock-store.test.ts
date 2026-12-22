/**
 * ISSUE-f90ce6f9ae6ea9c2 — the chat stores respect the chat lock.
 *
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/chat-lock-store.test.ts
 *
 * Real files. `holder` and `other` stand for two windows sharing the chat and lock directories.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createChatLocks } from '../chat-lock.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { createMergedChatSessionStore, createVerifiedStore, isWriteRefused } from '../session-store.js';
import type { TranscriptEntry } from '../protocol.js';

const row = (n: number): TranscriptEntry => ({ role: 'user', text: `row ${n}`, at: new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString() } as TranscriptEntry);

/** Every chat file under `dir`, name → content. */
const snapshot = (dir: string): Record<string, string> => fs.existsSync(dir)
  ? Object.fromEntries(fs.readdirSync(dir).filter((n) => !fs.statSync(join(dir, n)).isDirectory()).sort().map((n) => [n, fs.readFileSync(join(dir, n), 'utf8')]))
  : {};

function twoWindows() {
  const base = fs.mkdtempSync(join(tmpdir(), 'chat-lock-store-'));
  const lockDir = join(base, 'chat-locks');
  const window = (pid: number) => createChatLocks({ fs, lockDir, hostPid: pid, isAlive: () => true });
  let tick = 0;
  const now = (): string => new Date(Date.UTC(2026, 1, 1, 0, 0, ++tick)).toISOString();
  const holder = window(10);
  const other = window(20);
  const store = (name: string, locks: typeof holder, extra: Record<string, unknown> = {}) => createFileChatSessionStore({
    root: join(base, name), lockRoot: join(base, 'locks'), now, heldElsewhere: (id) => locks.heldElsewhere(id), ...extra,
  });
  return { base, holder, other, store };
}

test('the store refuses to save, evict or repair a chat another instance holds', () => {
  const w = twoWindows();
  const mine = w.store('chats', w.holder, { maxSessions: 2 });
  const held = mine.create('claude');
  mine.append(held.id, row(0));
  const free = mine.create('claude');
  mine.append(free.id, row(1));
  assert.equal(w.holder.hold(held.id, 'shown'), true);
  const theirs = w.store('chats', w.other, { maxSessions: 2 });
  const rows = join(w.base, 'chats', fs.readdirSync(join(w.base, 'chats')).find((n) => n.startsWith(held.id) && !n.includes('head'))!);

  // Save: append, status and whole save are all refused and nothing changes.
  const before = snapshot(join(w.base, 'chats'));
  assert.throws(() => theirs.append(held.id, row(2)), isWriteRefused);
  assert.throws(() => theirs.setStatus(held.id, 'working'), isWriteRefused);
  const copy = theirs.get(held.id)!;
  copy.transcript.push(row(2));
  assert.throws(() => theirs.save(copy), isWriteRefused);
  assert.deepEqual(snapshot(join(w.base, 'chats')), before);

  // Repair: a half-written last line stays as it is while another window holds the chat.
  const whole = fs.readFileSync(rows, 'utf8');
  fs.writeFileSync(rows, `${whole}{"role":"assistant","text":"half`);
  const reader = w.store('chats', w.other);
  assert.deepEqual(reader.get(held.id)!.transcript.length, 1);
  assert.equal(fs.readFileSync(rows, 'utf8'), `${whole}{"role":"assistant","text":"half`);
  fs.writeFileSync(rows, whole);

  // Eviction: the held chat is the oldest, so it is passed over and the next one goes.
  const fresh = theirs.create('claude');
  assert.ok(theirs.get(held.id), 'the held chat is kept');
  assert.ok(theirs.get(fresh.id), 'the save that needed the room succeeded');
  theirs.create('claude');
  assert.ok(theirs.get(held.id), 'and kept again');
  assert.equal(theirs.get(free.id), undefined);

  // Once the holder lets go the other window writes it, and repairs it.
  w.holder.dropAll();
  fs.appendFileSync(rows, '{"half');
  w.store('chats', w.other).get(held.id);
  assert.equal(fs.readFileSync(rows, 'utf8'), whole);
  theirs.append(held.id, row(2));
  assert.equal(theirs.get(held.id)!.transcript.length, 2);
  fs.rmSync(w.base, { recursive: true, force: true });
});

test('a held chat is not copied into the private fallback when its write is refused', () => {
  const w = twoWindows();
  const mine = w.store('local', w.holder);
  const held = mine.create('claude');
  mine.append(held.id, row(0));
  assert.equal(w.holder.hold(held.id, 'shown'), true);
  const theirs = createMergedChatSessionStore(
    createVerifiedStore({ local: w.store('local', w.other), fallback: w.store('fallback', w.other), isLocalSafe: () => true }),
    w.store('legacy', w.other),
  );
  const before = snapshot(join(w.base, 'local'));
  // Above the two roots an append or status for a refused chat ends in the fallback, which does not
  // have it: nothing is written anywhere. A save, which would create it there, is refused.
  for (const write of [() => theirs.append(held.id, row(1)), () => theirs.setStatus(held.id, 'working')]) {
    try { write(); } catch (e) { assert.ok(isWriteRefused(e), String(e)); }
  }
  const copy = theirs.get(held.id)!;
  assert.throws(() => theirs.save({ ...copy, transcript: [...copy.transcript, row(1)] }), isWriteRefused);
  assert.deepEqual(snapshot(join(w.base, 'local')), before);
  assert.deepEqual(snapshot(join(w.base, 'fallback')), {});
  assert.deepEqual(snapshot(join(w.base, 'legacy')), {});
  fs.rmSync(w.base, { recursive: true, force: true });
});

test('the extension gives one chat lock to every chat store', () => {
  const source = fs.readFileSync(new URL('../../extension.ts', import.meta.url), 'utf8');
  assert.equal(source.match(/createChatLocks\(/g)?.length, 1);
  const syntax = ts.createSourceFile('extension.ts', source, ts.ScriptTarget.Latest, true);
  for (const name of ['legacyChatStore', 'localChatStore', 'fallbackChatStore']) {
    const calls: ts.CallExpression[] = [];
    const findCalls = (node: ts.Node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'createFileChatSessionStore') calls.push(node);
      ts.forEachChild(node, findCalls);
    };
    const findStore = (node: ts.Node) => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name && node.initializer) findCalls(node.initializer);
      else ts.forEachChild(node, findStore);
    };
    findStore(syntax); assert.ok(calls.length > 0, name);
    for (const call of calls) {
      const config = call.arguments[0]; assert.ok(config && ts.isObjectLiteralExpression(config), name);
      assert.ok(config.properties.some(p => ts.isShorthandPropertyAssignment(p) && p.name.text === 'heldElsewhere' ||
        ts.isPropertyAssignment(p) && p.name.getText(syntax) === 'heldElsewhere' && ts.isIdentifier(p.initializer) && p.initializer.text === 'heldElsewhere'), name);
    }
  }
  // The local store keeps its own git checks beside the lock.
  assert.match(source, /const localChatStore = createFileChatSessionStore\(\{[^\n]*repairOnRead: \(id\) => localWriteAllowed\(id\), writeGuard: \(id\) => localWriteAllowed\(id\)/);
});

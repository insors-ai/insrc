/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic unify-vibe-one-plain-cli-adapter, s4/t2+t3: VibeConfigAccess's
 * read-only half (declaresServer/entries) over a REAL smol-toml parse, and
 * acquireVibeConfigLock's PID-liveness lock primitive.
 *
 * Run: npx tsx --test src/shared/__tests__/vibe-config-access.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { acquireVibeConfigLock, createVibeConfigAccess, nodeVibeConfigFs, type VibeConfigFs } from '../vibe-config-access.js';

/** A real, confirmed-dead pid (a child already exited by the time spawnSync
 *  returns), for testing the ESRCH-liveness reclaim path without mocking
 *  process.kill. */
function deadPid(): number {
  const r = spawnSync(process.execPath, ['-e', 'process.exit(0)']);
  const pid = r.pid;
  if (pid === undefined) throw new Error('spawnSync did not report a pid');
  return pid;
}

const fsOver = (text: string | undefined): VibeConfigFs => ({ read: () => text });

test('ac1: declaresServer/entries answer correctly against configs with quoted table names, inline tables, multiline strings and comments', () => {
  const text = `
[["mcp_servers"]]
"name" = "insrc"
command = "node"
args = ["mcp.js"]

# a comment before another server, and a quoted sub-table name below
[[mcp_servers]]
name = "other"
command = "foo"
args = ["a", """
multiline
string
""", "b"]

["mcp_servers"."env"]
SOME = "value"

meta = { version = "1", nested = { a = 1 } }

[unrelated."dotted.name"]
foo = "bar"
`;
  const access = createVibeConfigAccess('/x/config.toml', fsOver(text));
  assert.equal(access.declaresServer('insrc'), true);
  assert.equal(access.declaresServer('other'), true);
  assert.equal(access.declaresServer('nope'), false, 'an unrelated table name is never mistaken for a server');
  assert.deepEqual(access.entries, [
    { name: 'insrc', command: 'node', args: ['mcp.js'] },
    { name: 'other', command: 'foo', args: ['a', 'multiline\nstring\n', 'b'] },
  ], 'the multiline string is a real value, the comment and the quoted/inline tables elsewhere never leak into the entries');
});

test('a missing file reads as no entries, never thrown', () => {
  const access = createVibeConfigAccess('/x/config.toml', fsOver(undefined));
  assert.deepEqual(access.entries, []);
  assert.equal(access.declaresServer('insrc'), false);
});

test('malformed (unparseable) TOML reads as no entries, never thrown', () => {
  const access = createVibeConfigAccess('/x/config.toml', fsOver('not valid toml {{{'));
  assert.deepEqual(access.entries, []);
  assert.equal(access.declaresServer('insrc'), false);
});

test('a file with no mcp_servers table reads as no entries', () => {
  const access = createVibeConfigAccess('/x/config.toml', fsOver('[other]\nfoo = "bar"\n'));
  assert.deepEqual(access.entries, []);
});

test('entries re-reads the file on every access, reflecting whatever is currently on disk', () => {
  let text = '[[mcp_servers]]\nname = "insrc"\n';
  const fs: VibeConfigFs = { read: () => text };
  const access = createVibeConfigAccess('/x/config.toml', fs);
  assert.equal(access.declaresServer('insrc'), true);
  text = '[[mcp_servers]]\nname = "other"\n';
  assert.equal(access.declaresServer('insrc'), false);
  assert.equal(access.declaresServer('other'), true);
});

test('a server entry with a non-string command/args (invalid data) omits those fields rather than fabricating them', () => {
  const text = '[[mcp_servers]]\nname = "insrc"\ncommand = 1\nargs = "not-an-array"\n';
  const access = createVibeConfigAccess('/x/config.toml', fsOver(text));
  assert.deepEqual(access.entries, [{ name: 'insrc' }]);
});

test('A paused-but-alive holder (live pid) is never reclaimed regardless of lock age', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-lock-'));
  const path = join(root, 'config.toml.lock');
  // The current test process's own pid is genuinely alive; an ancient acquiredAt
  // must not matter -- age plays no part in the reclaim decision.
  nodeVibeConfigFs.createExclusive(path, JSON.stringify({ pid: process.pid, token: 'holder-token', acquiredAt: 0 }));
  const result = acquireVibeConfigLock(path, nodeVibeConfigFs);
  assert.ok('refused' in result && result.refused === true);
  assert.match((result as { reason: string }).reason, /held by pid/);
  assert.equal(readFileSync(path, 'utf8'), JSON.stringify({ pid: process.pid, token: 'holder-token', acquiredAt: 0 }), 'the live holder\'s lock is untouched');
});

test('A genuinely dead holder (process.kill throws ESRCH) is reclaimed via unlink-then-exclusive-create', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-lock-'));
  const path = join(root, 'config.toml.lock');
  nodeVibeConfigFs.createExclusive(path, JSON.stringify({ pid: deadPid(), token: 'dead-holder-token', acquiredAt: Date.now() }));
  const result = acquireVibeConfigLock(path, nodeVibeConfigFs);
  assert.ok(!('refused' in result), 'the dead holder is reclaimed, not refused');
  const content = readFileSync(path, 'utf8');
  assert.ok(!content.includes('dead-holder-token'), 'the dead holder\'s own lock content is gone, replaced by the reclaimer\'s');
  assert.equal(JSON.parse(content).pid, process.pid);
  (result as { release(): void }).release();
  assert.equal(existsSync(path), false, 'release() removes the reclaimed lock');
});

test('Two simulated reclaimers racing the post-unlink exclusive-create: the loser refuses busy, never retries a steal in the same attempt', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-lock-'));
  const path = join(root, 'config.toml.lock');
  const guardPath = `${path}.takeover`;
  nodeVibeConfigFs.createExclusive(path, JSON.stringify({ pid: deadPid(), token: 'dead-holder-token', acquiredAt: Date.now() }));
  // Simulates another reclaimer already holding the `.takeover` guard --
  // this call's own guard acquisition loses the race and must refuse
  // immediately, NEVER touching the main lock at all (no remove, no second
  // createExclusive against it).
  const mainLockCreates: string[] = [];
  const removedPaths: string[] = [];
  const racingFs: VibeConfigFs = {
    read: (p) => nodeVibeConfigFs.read(p),
    createExclusive: (p, content) => {
      if (p === guardPath) return 'exists'; // another reclaimer already holds the guard
      mainLockCreates.push(p);
      return nodeVibeConfigFs.createExclusive(p, content);
    },
    remove: (p) => { removedPaths.push(p); return nodeVibeConfigFs.remove(p); },
  };
  const result = acquireVibeConfigLock(path, racingFs);
  assert.ok('refused' in result && result.refused === true);
  assert.equal((result as { reason: string }).reason, 'lost the reclaim race to another writer');
  assert.equal(mainLockCreates.length, 1, 'only the initial optimistic attempt -- the guard loss pre-empts any reclaim attempt on the main lock');
  assert.equal(removedPaths.length, 0, 'the main lock (the dead holder\'s own) is never unlinked once the guard itself is busy');
});

test('the post-unlink exclusive-create on the main lock itself losing (e.g. a fresh acquirer winning the brief remove-to-create gap) refuses busy, never retries a steal in the same attempt', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-lock-'));
  const path = join(root, 'config.toml.lock');
  const guardPath = `${path}.takeover`;
  nodeVibeConfigFs.createExclusive(path, JSON.stringify({ pid: deadPid(), token: 'dead-holder-token', acquiredAt: Date.now() }));
  // The guard serializes RECLAIMERS against each other, but not a fresh
  // acquirer's own unguarded optimistic createExclusive (the function's
  // FIRST line) against this reclaimer's brief remove-then-create gap.
  // Force the main lock's SECOND createExclusive call (the one immediately
  // after this reclaimer's own remove()) to report 'exists', as if such a
  // fresh acquirer won that gap.
  let mainLockCreateCalls = 0;
  const removedPaths: string[] = [];
  const racingFs: VibeConfigFs = {
    read: (p) => nodeVibeConfigFs.read(p),
    createExclusive: (p, content) => {
      if (p === guardPath) return nodeVibeConfigFs.createExclusive(p, content);
      mainLockCreateCalls++;
      if (mainLockCreateCalls === 1) return nodeVibeConfigFs.createExclusive(p, content); // the dead holder's own lock is still there
      return 'exists'; // this reclaimer's OWN post-unlink attempt loses
    },
    remove: (p) => { removedPaths.push(p); return nodeVibeConfigFs.remove(p); },
  };
  const result = acquireVibeConfigLock(path, racingFs);
  assert.ok('refused' in result && result.refused === true);
  assert.equal((result as { reason: string }).reason, 'lost the reclaim race to another writer');
  assert.equal(mainLockCreateCalls, 2, 'the optimistic attempt, then exactly one reclaim attempt -- no further steal attempt within the same call');
  assert.ok(removedPaths.includes(path), 'the dead holder\'s own lock was genuinely unlinked before the losing re-create attempt');
  assert.equal(existsSync(guardPath), false, 'the guard is still released even though the reclaim itself refused');
});

test('a reclaimer never deletes a successor\'s freshly-created lock when the dead holder\'s content changed between the liveness check and the reclaim', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-lock-'));
  const path = join(root, 'config.toml.lock');
  const guardPath = `${path}.takeover`;
  const deadHolderContent = JSON.stringify({ pid: deadPid(), token: 'dead-holder-token', acquiredAt: Date.now() });
  nodeVibeConfigFs.createExclusive(path, deadHolderContent);
  // Simulates the lock content having changed (e.g. by whatever actually
  // held the now-released guard just before this call acquired it) between
  // this call's own dead-check read and its re-check immediately before
  // reclaiming, under the guard's own exclusion -- an unconditional remove()
  // here would delete that other content, not the dead holder's.
  let mainLockReads = 0;
  const mainLockRemoves: string[] = [];
  const mainLockCreates: string[] = [];
  const successorContent = JSON.stringify({ pid: process.pid, token: 'successor-token', acquiredAt: Date.now() });
  const toctouFs: VibeConfigFs = {
    read: (p) => {
      if (p !== path) return nodeVibeConfigFs.read(p);
      mainLockReads++;
      // First read: the dead-check. Second read: the re-check under the
      // guard -- by now the content has changed.
      return mainLockReads === 1 ? nodeVibeConfigFs.read(p) : successorContent;
    },
    createExclusive: (p, content) => {
      if (p === path) mainLockCreates.push(p);
      return nodeVibeConfigFs.createExclusive(p, content);
    },
    remove: (p) => {
      if (p === path) mainLockRemoves.push(p);
      return nodeVibeConfigFs.remove(p);
    },
  };
  const result = acquireVibeConfigLock(path, toctouFs);
  assert.ok('refused' in result && result.refused === true);
  assert.equal((result as { reason: string }).reason, 'the lock contents changed during the reclaim check');
  assert.equal(mainLockRemoves.length, 0, 'never unlinks the main lock once its content is seen to have changed');
  assert.equal(mainLockCreates.length, 1, 'only the initial optimistic attempt -- no reclaim create follows the detected change');
  assert.equal(nodeVibeConfigFs.read(path), deadHolderContent, 'the real file on disk (standing in for a successor\'s lock) is untouched');
  assert.equal(existsSync(guardPath), false, 'the guard is always released, even when the reclaim itself refuses');
});

test('end to end: two SEQUENTIAL real reclaim attempts against the same dead holder -- only the first succeeds, the second refuses, never both', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-lock-'));
  const path = join(root, 'config.toml.lock');
  nodeVibeConfigFs.createExclusive(path, JSON.stringify({ pid: deadPid(), token: 'dead-holder-token', acquiredAt: Date.now() }));
  const first = acquireVibeConfigLock(path, nodeVibeConfigFs);
  assert.ok(!('refused' in first), 'the first reclaimer succeeds');
  const firstContent = readFileSync(path, 'utf8');
  const second = acquireVibeConfigLock(path, nodeVibeConfigFs);
  assert.ok('refused' in second && second.refused === true, 'the second reclaimer, now facing the first\'s own LIVE lock, refuses rather than reclaiming it');
  assert.equal(readFileSync(path, 'utf8'), firstContent, 'the first reclaimer\'s lock is untouched by the second\'s refused attempt');
});

test('release() refusing to unlink when the lock\'s token no longer matches what was written at acquisition', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-lock-'));
  const path = join(root, 'config.toml.lock');
  const acquired = acquireVibeConfigLock(path, nodeVibeConfigFs);
  assert.ok(!('refused' in acquired));
  // A successor overwrites the lock file (simulating a reclaim this holder
  // does not know about) before this holder calls release().
  const successorContent = JSON.stringify({ pid: process.pid, token: 'successor-token', acquiredAt: Date.now() });
  nodeVibeConfigFs.remove(path);
  nodeVibeConfigFs.createExclusive(path, successorContent);
  (acquired as { release(): void }).release();
  assert.equal(readFileSync(path, 'utf8'), successorContent, 'the successor\'s lock survives -- release() never deletes a lock it did not write');
});

test('Lock-file creation creating its parent directory first when absent', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-lock-'));
  const path = join(root, 'nested', 'deeper', 'config.toml.lock');
  assert.equal(existsSync(join(root, 'nested')), false, 'the parent directory genuinely does not exist yet');
  const result = acquireVibeConfigLock(path, nodeVibeConfigFs);
  assert.ok(!('refused' in result), 'a first-ever registration succeeds without an ENOENT failure');
  assert.equal(existsSync(path), true);
});

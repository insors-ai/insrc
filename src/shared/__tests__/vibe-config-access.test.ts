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
import { chmodSync, existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse as parseToml } from 'smol-toml';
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

const fsOver = (text: string | undefined): VibeConfigFs => ({
  read: () => text,
  createExclusive: () => { throw new Error('fsOver is read-only'); },
  remove: () => { throw new Error('fsOver is read-only'); },
  write: () => { throw new Error('fsOver is read-only'); },
  rename: () => { throw new Error('fsOver is read-only'); },
  isRegularFile: () => text !== undefined,
  exists: () => text !== undefined,
});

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

test("an inline mcp_servers entry whose name is a DIFFERENT string that merely starts with 'insrc' (e.g. \"insrc'docs\") is never mistaken for the plain insrc server (ISSUE-0b3114f87754959b repro case 2: the old heuristic matcher found the embedded apostrophe and treated it as already-registered insrc)", () => {
  const access = createVibeConfigAccess('/x/config.toml', fsOver(`mcp_servers = [{ name = "insrc'docs", command = "docs" }]\n`));
  assert.equal(access.declaresServer('insrc'), false, "insrc'docs is a distinct name, not insrc");
  assert.deepEqual(access.entries, [{ name: "insrc'docs", command: 'docs' }], 'the real parser recovers the exact literal name, embedded apostrophe included');
});

test("upsertServer against the EXACT insrc'docs inline-array file REFUSES (file byte-unchanged) rather than adding insrc -- the file's mcp_servers is a plain inline array, this module's existing inline-array refusal, regardless of which name is involved (code review P2, round 2: the ISSUE closure previously overclaimed this proves the plugin's write path adds a new entry end-to-end)", () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, `mcp_servers = [{ name = "insrc'docs", command = "docs" }]\n`);
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  assert.equal(access.declaresServer('insrc'), false);
  const originalText = readFileSync(path, 'utf8');
  const result = access.upsertServer({ name: 'insrc', command: 'node' });
  assert.ok('kind' in result && result.kind === 'refused', 'refuses rather than guessing how to extend a plain inline array, regardless of the existing entry\'s name');
  assert.equal(readFileSync(path, 'utf8'), originalText, 'the file is left completely untouched -- no corruption, no false success');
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
  const fs: VibeConfigFs = { ...fsOver(undefined), read: () => text };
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
    ...nodeVibeConfigFs,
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

test('a takeover guard left behind by a reclaimer that crashed before releasing it is itself reclaimed once THAT recorded pid is confirmed dead, rather than refusing forever (review finding 5)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-lock-'));
  const path = join(root, 'config.toml.lock');
  const guardPath = `${path}.takeover`;
  // The main lock's own recorded holder is dead (reclaimable), AND a prior
  // reclaimer's own takeover guard was left behind -- itself recorded under
  // a second, now-also-dead pid, simulating that reclaimer crashing between
  // creating the guard and its own `finally`-removal of it. Before the fix,
  // the guard's bare-token content carried no liveness info at all, so
  // EVERY later reclaim attempt would see it as busy and refuse forever.
  nodeVibeConfigFs.createExclusive(path, JSON.stringify({ pid: deadPid(), token: 'dead-holder', acquiredAt: Date.now() }));
  nodeVibeConfigFs.createExclusive(guardPath, JSON.stringify({ pid: deadPid(), token: 'crashed-reclaimer', acquiredAt: Date.now() }));
  const result = acquireVibeConfigLock(path, nodeVibeConfigFs);
  assert.ok(!('refused' in result), 'a stale, dead-holder takeover guard is itself reclaimed rather than blocking forever');
  assert.equal(existsSync(guardPath), false, 'the stale guard is gone once reclaimed (removed in the finally, same as a fresh one)');
  (result as { release(): void }).release();
});

test('a takeover guard held by a genuinely LIVE reclaimer still refuses -- only a dead guard-holder is treated as stale', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-lock-'));
  const path = join(root, 'config.toml.lock');
  const guardPath = `${path}.takeover`;
  nodeVibeConfigFs.createExclusive(path, JSON.stringify({ pid: deadPid(), token: 'dead-holder', acquiredAt: Date.now() }));
  nodeVibeConfigFs.createExclusive(guardPath, JSON.stringify({ pid: process.pid, token: 'live-reclaimer', acquiredAt: Date.now() }));
  const result = acquireVibeConfigLock(path, nodeVibeConfigFs);
  assert.ok('refused' in result && result.refused === true);
  assert.equal(existsSync(guardPath), true, 'a live guard-holder\'s own guard is left exactly as it was');
});

test('two contenders racing to reclaim the SAME stale (dead-holder) takeover guard: the guard\'s own reclaim has the identical TOCTOU protection the main lock does, so the second contender never deletes the first\'s freshly-created guard (review finding 2)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-lock-'));
  const path = join(root, 'config.toml.lock');
  const guardPath = `${path}.takeover`;
  nodeVibeConfigFs.createExclusive(path, JSON.stringify({ pid: deadPid(), token: 'dead-main-holder', acquiredAt: Date.now() }));
  const deadGuardContent = JSON.stringify({ pid: deadPid(), token: 'crashed-reclaimer-guard', acquiredAt: Date.now() });
  nodeVibeConfigFs.createExclusive(guardPath, deadGuardContent);
  // The guard is reclaimed via a RECURSIVE acquireVibeConfigLock(guardPath,
  // ...) call -- this hook simulates a SECOND contender reclaiming (and
  // replacing) the guard's own dead content in the exact window between
  // THIS call's own dead-check read of the guard and its re-check under the
  // guard's own (recursive) takeover guard, exercising the identical TOCTOU
  // protection the main lock already has, one level down. Before this
  // round's fix (a hand-rolled, non-recursive re-check), the unconditional
  // `fs.remove(guardPath)` that followed would have deleted that second
  // contender's own freshly-created, live guard.
  let guardReads = 0;
  const guardRemoves: string[] = [];
  const guardCreates: string[] = [];
  const otherContenderGuardContent = JSON.stringify({ pid: process.pid, token: 'other-contender-guard', acquiredAt: Date.now() });
  const toctouFs: VibeConfigFs = {
    ...nodeVibeConfigFs,
    read: (p) => {
      if (p !== guardPath) return nodeVibeConfigFs.read(p);
      guardReads++;
      // First read: the guard's own dead-check. Second read: its own
      // re-check under ITS OWN (nested) takeover guard -- by now another
      // contender has really replaced it on disk (simulating that
      // contender's own real remove+create landing in this exact window).
      if (guardReads === 1) return nodeVibeConfigFs.read(p);
      nodeVibeConfigFs.remove(guardPath);
      nodeVibeConfigFs.createExclusive(guardPath, otherContenderGuardContent);
      return otherContenderGuardContent;
    },
    createExclusive: (p, content) => {
      if (p === guardPath) guardCreates.push(p);
      return nodeVibeConfigFs.createExclusive(p, content);
    },
    remove: (p) => {
      if (p === guardPath) guardRemoves.push(p);
      return nodeVibeConfigFs.remove(p);
    },
  };
  const result = acquireVibeConfigLock(path, toctouFs);
  assert.ok('refused' in result && result.refused === true, 'refuses rather than proceeding once the guard it thought it held was actually someone else\'s');
  assert.equal(guardRemoves.length, 0, 'never unlinks the guard once its content is seen to have changed from underneath it');
  assert.equal(nodeVibeConfigFs.read(guardPath), otherContenderGuardContent, 'the OTHER contender\'s own live guard survives untouched');
  void guardCreates;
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
    ...nodeVibeConfigFs,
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
    ...nodeVibeConfigFs,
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

function writeConfig(root: string, text: string): string {
  const path = join(root, 'config.toml');
  nodeVibeConfigFs.write(path, text);
  return path;
}

test('ac2: command/args retain (key absent) vs set (key present, defined) vs clear (key present, explicit undefined) as three distinct, correctly-ordered cases', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "insrc"\ncommand = "node"\nargs = ["a.js"]\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);

  // Case 1: both keys OMITTED -- retains the existing command/args untouched.
  const r1 = access.upsertServer({ name: 'insrc' });
  assert.equal(r1.kind, 'unchanged', 'omitting both fields changes nothing, since both are already retained as-is');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'node', args: ['a.js'] }]);

  // Case 2: command key PRESENT with a defined value -- SETS it; args still omitted, still retained.
  const r2 = access.upsertServer({ name: 'insrc', command: 'other' });
  assert.equal(r2.kind, 'written');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'other', args: ['a.js'] }], 'command set to the new value; args retained from before, never cleared by omission');

  // Case 3: args key PRESENT but explicitly undefined -- CLEARS it; command still omitted, still retained from case 2.
  const r3 = access.upsertServer({ name: 'insrc', args: undefined });
  assert.equal(r3.kind, 'written');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'other' }], 'args explicitly cleared; command retained from the prior case, never reverted by this one\'s omission');

  // Case 4: args key PRESENT with a defined value -- SETS it (the args-set case, not yet covered above); command still omitted, still retained.
  const r4 = access.upsertServer({ name: 'insrc', args: ['new.js'] });
  assert.equal(r4.kind, 'written');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'other', args: ['new.js'] }], 'args set to the new value; command retained from case 2');

  // Case 5: command key PRESENT but explicitly undefined -- CLEARS it (the command-clear case, not yet covered above); args still omitted, still retained.
  const r5 = access.upsertServer({ name: 'insrc', command: undefined });
  assert.equal(r5.kind, 'written');
  assert.deepEqual(access.entries, [{ name: 'insrc', args: ['new.js'] }], 'command explicitly cleared; args retained from case 4');
});

test('an incoming property outside name/command/args is read by nothing and never errors', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  // A THROWING getter directly proves the property is never READ at all --
  // not merely that it fails to appear in the output, which a test relying
  // only on the written result could pass even if the property were read
  // (just not serialized).
  const incoming = {
    name: 'insrc',
    command: 'node',
    get unexpected(): never { throw new Error('unexpected was read'); },
  } as unknown as { name: string; command: string };
  const result = access.upsertServer(incoming);
  assert.equal(result.kind, 'written', 'no throw escaped -- the getter was never invoked');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'node' }]);
  assert.ok(!readFileSync(path, 'utf8').includes('unexpected'), 'the unexpected property never reaches the file at all');
});

test('upsertServer/removeServer hold acquireVibeConfigLock for their own edit window and release it regardless of outcome', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "insrc"\ncommand = "node"\n');
  const lockPath = `${path}.lock`;
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);

  // Success path: the lock is held during the edit and released after.
  access.upsertServer({ name: 'insrc', command: 'other' });
  assert.equal(existsSync(lockPath), false, 'the lock is released after a successful upsertServer');
  access.removeServer('insrc');
  assert.equal(existsSync(lockPath), false, 'the lock is released after a successful removeServer');

  // Failure path: a write-time error must still release the lock (finally),
  // for BOTH upsertServer and removeServer.
  const throwingFs: VibeConfigFs = {
    ...nodeVibeConfigFs,
    write: () => { throw new Error('simulated write failure'); },
  };
  nodeVibeConfigFs.write(path, '[[mcp_servers]]\nname = "insrc"\ncommand = "node"\n');
  const throwingAccess = createVibeConfigAccess(path, throwingFs);
  assert.throws(() => throwingAccess.upsertServer({ name: 'another', command: 'node' }));
  assert.equal(existsSync(lockPath), false, 'the lock is released even when upsertServer itself throws');
  assert.throws(() => throwingAccess.removeServer('insrc'));
  assert.equal(existsSync(lockPath), false, 'the lock is released even when removeServer itself throws');

  // Observe the lock actually being held DURING the edit window.
  let lockHeldDuringEdit = false;
  const observingFs: VibeConfigFs = {
    ...nodeVibeConfigFs,
    write: (p, content) => { lockHeldDuringEdit = existsSync(lockPath); nodeVibeConfigFs.write(p, content); },
  };
  createVibeConfigAccess(path, observingFs).upsertServer({ name: 'third', command: 'node' });
  assert.equal(lockHeldDuringEdit, true, 'the lock file exists while the surgical write is actually in progress');
});

test('removeServer: absent (no matching entry), written (removes an existing entry, preserving unrelated content byte-for-byte)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '# a leading comment',
    '[other_table]',
    'foo = "bar"',
    '',
    '[[mcp_servers]]',
    'name = "keep-me"',
    'command = "node"',
    '',
    '[[mcp_servers]]',
    'name = "insrc"',
    'command = "node"',
    'args = ["mcp.js"]',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);

  assert.equal(access.removeServer('does-not-exist').kind, 'absent');

  const result = access.removeServer('insrc');
  assert.equal(result.kind, 'written');
  assert.deepEqual(access.entries, [{ name: 'keep-me', command: 'node' }], 'the unrelated server survives');
  const finalText = readFileSync(path, 'utf8');
  assert.match(finalText, /# a leading comment/);
  assert.match(finalText, /\[other_table]\nfoo = "bar"/);
  assert.doesNotMatch(finalText, /insrc/);
});

test('a quoted table header immediately after the edited entry is recognized as its own section, not swallowed into the replaced span', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc"',
    'command = "node"',
    '',
    '["a_quoted_table"]',
    'kept = "value"',
    '',
    '[["other"."quoted.dotted"]]',
    'also_kept = "yes"',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'other' });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.match(finalText, /\["a_quoted_table"]\nkept = "value"/, 'the quoted single-table header and its body survive verbatim');
  assert.match(finalText, /\[\["other"\."quoted\.dotted"]]\nalso_kept = "yes"/, 'the quoted dotted array-table header and its body survive verbatim');
  assert.equal(access.entries.length, 1, 'only the one real mcp_servers entry is ever reported -- the quoted tables are not mcp_servers at all');
});

test('a destination that is no longer a plain regular file immediately before the rename is refused, never overwritten', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "insrc"\ncommand = "node"\n');
  const originalText = readFileSync(path, 'utf8');
  const notAFileFs: VibeConfigFs = {
    ...nodeVibeConfigFs,
    isRegularFile: (p) => (p === path ? false : nodeVibeConfigFs.isRegularFile(p)),
  };
  const result = createVibeConfigAccess(path, notAFileFs).upsertServer({ name: 'insrc', command: 'other' });
  assert.ok('kind' in result && result.kind === 'refused');
  assert.equal(readFileSync(path, 'utf8'), originalText, 'the real file is untouched when the destination no longer looks like a plain file');
});

test('a surgical edit preserves an existing config\'s own restrictive file permissions, and gives a brand-new config a private default (round 1 review finding 2)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "docs"\ncommand = "d"\n');
  chmodSync(path, 0o600);
  assert.equal(statSync(path).mode & 0o777, 0o600, 'the fixture really is 0600 before the edit');
  const result = createVibeConfigAccess(path, nodeVibeConfigFs).upsertServer({ name: 'insrc', command: 'node' });
  assert.equal(result.kind, 'written');
  assert.equal(statSync(path).mode & 0o777, 0o600, 'an existing restrictive mode survives a surgical edit, never widened to a temp file\'s own default mode');

  const freshPath = join(root, 'fresh-config.toml');
  const freshResult = createVibeConfigAccess(freshPath, nodeVibeConfigFs).upsertServer({ name: 'insrc', command: 'node' });
  assert.equal(freshResult.kind, 'written');
  assert.equal(statSync(freshPath).mode & 0o777, 0o600, 'a brand-new config gets a private 0600 default, not writeFileSync\'s own umask-derived default');
});

test('the staging file itself is created private (0600) from its very first byte, never briefly sitting world/group-readable before the rename\'s own chmod (round 2 review finding 1)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "docs"\ncommand = "d"\n');
  chmodSync(path, 0o600);
  const seenTmpModes: number[] = [];
  const spyFs: VibeConfigFs = {
    ...nodeVibeConfigFs,
    write: (p, content) => {
      nodeVibeConfigFs.write(p, content);
      if (p !== path) seenTmpModes.push(statSync(p).mode & 0o777);
    },
  };
  const result = createVibeConfigAccess(path, spyFs).upsertServer({ name: 'insrc', command: 'node' });
  assert.equal(result.kind, 'written');
  assert.deepEqual(seenTmpModes, [0o600], 'the staging file is already 0600 the instant its content is written, not merely by the time it is renamed');
});

test('a write/rename failure never strands the staging file on disk', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "docs"\ncommand = "d"\n');
  let capturedTmp: string | undefined;
  const failingFs: VibeConfigFs = {
    ...nodeVibeConfigFs,
    rename: (from, to) => { capturedTmp = from; throw new Error('ENOSPC: no space left on device'); },
  };
  assert.throws(() => createVibeConfigAccess(path, failingFs).upsertServer({ name: 'insrc', command: 'node' }), /ENOSPC/);
  assert.ok(capturedTmp !== undefined);
  assert.equal(existsSync(capturedTmp), false, 'the staging file is cleaned up even when the rename itself throws');
});

test('upsertServer refuses rather than reporting success against an existing config that is not valid TOML at all (review finding 4)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  // An unterminated array: genuinely invalid TOML, not merely an unusual shape.
  const broken = 'theme = "x"\nbad_array = [1, 2,\n';
  const path = writeConfig(root, broken);
  const result = createVibeConfigAccess(path, nodeVibeConfigFs).upsertServer({ name: 'insrc', command: 'node' });
  assert.ok('kind' in result && result.kind === 'refused', 'refuses rather than appending onto unparseable text');
  assert.equal(readFileSync(path, 'utf8'), broken, 'the broken file is left untouched, never partially patched');
  assert.throws(() => parseToml(readFileSync(path, 'utf8')), 'the file was already invalid TOML and remains so -- unchanged, not further corrupted');
});

test('an unrelated top-level table literally named with a dot inside quotes is never mistaken for a dotted sub-table of mcp_servers', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc"',
    'command = "node"',
    '',
    '["mcp_servers.env"]',
    'keep = true',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.removeServer('insrc');
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.match(finalText, /\["mcp_servers\.env"]\nkeep = true/, 'the unrelated quoted single-segment table (not a real mcp_servers sub-table) survives');
});

test('a genuine dotted sub-table of the removed mcp_servers entry IS absorbed with it', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc"',
    'command = "node"',
    '',
    '[mcp_servers.env]',
    'SOME = "value"',
    '',
    '[other_table]',
    'unrelated = true',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.removeServer('insrc');
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.doesNotMatch(finalText, /mcp_servers\.env|SOME = "value"/, 'the genuine dotted sub-table (owned by the removed entry) is removed with it');
  assert.match(finalText, /\[other_table]\nunrelated = true/, 'a later, genuinely unrelated table still survives');
});

test('a genuine dotted sub-table of the removed entry is removed with it even when an UNRELATED table sits between the entry and its own sub-table -- the sub-table never silently re-attaches to a preceding server (review finding 1)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "docs"',
    'command = "d"',
    '',
    '[[mcp_servers]]',
    'name = "insrc"',
    'command = "node"',
    '',
    '[tools.bash]',
    'mode = 1',
    '',
    '[mcp_servers.env]',
    'API_KEY = "secret"',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.removeServer('insrc');
  assert.equal(result.kind, 'written');
  const parsed = parseToml(readFileSync(path, 'utf8')) as { mcp_servers: { name: string; command: string; env?: unknown }[] };
  assert.equal(parsed.mcp_servers.length, 1);
  assert.equal(parsed.mcp_servers[0]!.name, 'docs');
  assert.equal(parsed.mcp_servers[0]!.command, 'd');
  assert.equal(parsed.mcp_servers[0]!.env, undefined, 'docs never gains the removed entry\'s own env sub-table');
  const finalText = readFileSync(path, 'utf8');
  assert.doesNotMatch(finalText, /API_KEY/, 'the removed entry\'s own sub-table is dropped entirely, not transferred');
  assert.match(finalText, /\[tools\.bash]\nmode = 1/, 'the unrelated intervening table survives untouched, in place');
});

test('a command/args value containing control characters (newline, tab, backslash, quote) is escaped into valid TOML, round-tripping back to the exact original string', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const tricky = 'line one\nline two\tindented\\backslash"quote\rcr';
  const result = access.upsertServer({ name: 'insrc', command: tricky, args: [tricky] });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.doesNotMatch(finalText, /\n\t|line one\n/, 'the written file never contains a literal, unescaped control character from the value');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: tricky, args: [tricky] }], 'a real parse of the written file recovers the exact original string, control characters included');
});

test('upsertServer touches only the managed fields\' own lines within an EXISTING section, leaving unrelated settings/comments in that same section untouched', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    '# a comment describing this server',
    'name = "insrc"',
    'command = "node"',
    'timeout_ms = 5000  # an unrelated setting this module does not manage',
    '# a trailing comment immediately before the next header',
    '',
    '[[mcp_servers]]',
    'name = "other"',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'other-command' });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.match(finalText, /# a comment describing this server/, 'the leading comment inside the edited section survives');
  assert.match(finalText, /timeout_ms = 5000 {2}# an unrelated setting this module does not manage/, 'the unrelated managed-nothing setting survives byte-for-byte');
  assert.match(finalText, /# a trailing comment immediately before the next header/, 'the trailing comment right before the next server header is not swallowed');
  assert.match(finalText, /command = "other-command"/, 'the one field that was actually changed is updated');
  assert.equal(access.entries.find((e) => e.name === 'insrc')?.command, 'other-command');
});

test('upsertServer setting a field that was previously a MULTI-LINE array replaces every one of that value\'s own lines, never leaving an orphaned continuation line behind', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc"',
    'args = [',
    '  "old-one", # first',
    '  "old-two",',
    ']',
    '# kept comment',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', args: ['new'] });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.doesNotMatch(finalText, /old-one|old-two/, 'no continuation line of the replaced multi-line array survives');
  assert.match(finalText, /args = \["new"]/, 'the new value is written as a single line');
  assert.match(finalText, /# kept comment/, 'unrelated content after the multi-line value survives');
  assert.deepEqual(access.entries, [{ name: 'insrc', args: ['new'] }], 'a real parse of the written file recovers exactly the new value, proving the file is valid TOML');
});

test('upsertServer clearing a field that was previously a MULTI-LINE array drops every one of that value\'s own lines', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc"',
    'command = "node"',
    'args = [',
    '  "old-one",',
    '  "old-two",',
    ']',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'node', args: undefined });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.doesNotMatch(finalText, /args|old-one|old-two/, 'every line of the cleared multi-line array is gone');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'node' }]);
});

test('a managed field written as an ESCAPED quoted key (decoding to the same name) is recognized in place, never left as a stale duplicate alongside a freshly inserted one', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc"',
    '"com\\u006dand" = "node"',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'other' });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.equal((finalText.match(/command/g) ?? []).length, 1, 'exactly one command-meaning key remains, not a stale escaped one plus a freshly inserted duplicate');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'other' }]);
});

test('a line that merely LOOKS like a managed key, inside an unrelated multi-line (triple-quoted) string value, is never mistaken for a real key line', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc"',
    'command = "node"',
    'description = """',
    'some text',
    'command = "embedded, not real toml"',
    'more text',
    '"""',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'other' });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.match(finalText, /command = "embedded, not real toml"/, 'the embedded text inside the unrelated multi-line string survives verbatim');
  assert.match(finalText, /description = """/, 'the unrelated multi-line string value itself survives');
  assert.equal(access.entries.find((e) => e.name === 'insrc')?.command, 'other', 'the REAL command field was still updated');
});

test('a file with no trailing newline keeps having none after a real edit', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = join(root, 'config.toml');
  nodeVibeConfigFs.write(path, '[[mcp_servers]]\nname = "insrc"\ncommand = "node"');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'other' });
  assert.equal(result.kind, 'written');
  assert.ok(!readFileSync(path, 'utf8').endsWith('\n'), 'no trailing newline was added where the original file had none');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'other' }]);
});

test('a line that looks like a TOML header, sitting inside a MANAGED field\'s own multi-line string value, is never mistaken for a real section header', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc"',
    'command = """',
    '[fake]',
    '"""',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  // Prove the real parse itself treats this as one entry with a multi-line
  // command value, before even exercising the surgical write path.
  assert.deepEqual(access.entries, [{ name: 'insrc', command: '[fake]\n' }]);
  const result = access.upsertServer({ name: 'insrc', command: 'new' });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.doesNotMatch(finalText, /\[fake]/, 'the embedded header-lookalike line (really just string content) is gone with the rest of the replaced value');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'new' }], 'a real parse of the written file is still valid TOML with exactly the new value');
});

test('a server-name text match inside an UNRELATED entry\'s own multi-line string value is never mistaken for that entry\'s real name, so the actual target entry gets edited instead', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "other"',
    'description = """',
    'name = "insrc"',
    '"""',
    '',
    '[[mcp_servers]]',
    'name = "insrc"',
    'command = "node"',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'other-command' });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.match(finalText, /name = "other"/, 'the unrelated entry\'s own name survives');
  assert.match(finalText, /name = "other"\ndescription = """\nname = "insrc"\n"""/, 'the unrelated entry\'s embedded multi-line string content survives untouched');
  assert.deepEqual(access.entries.find((e) => e.name === 'other'), { name: 'other' }, 'the unrelated entry itself was never edited');
  assert.equal(access.entries.find((e) => e.name === 'insrc')?.command, 'other-command', 'the REAL target entry was the one actually updated');
});

test('a line that merely LOOKS like a managed key, inside an UNRELATED DOTTED key\'s own multi-line string value, is never mistaken for a real key line', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc"',
    'command = "node"',
    'metadata.description = """',
    'some text',
    'command = "embedded, not real toml"',
    'more text',
    '"""',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'other' });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.match(finalText, /command = "embedded, not real toml"/, 'the embedded text inside the unrelated dotted-key multi-line string survives verbatim');
  assert.match(finalText, /metadata\.description = """/, 'the unrelated dotted-key multi-line string value itself survives');
  assert.equal(access.entries.find((e) => e.name === 'insrc')?.command, 'other', 'the REAL command field was still updated');
});

test('a quoted key containing a literal \'=\' never misplaces where that line\'s OWN value scan starts', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc"',
    '"a=b" = "x"',
    'command = "old"',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'new' });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.equal((finalText.match(/command = /g) ?? []).length, 1, 'exactly one command line remains, never a stale one plus a freshly inserted duplicate');
  assert.match(finalText, /"a=b" = "x"/, 'the unrelated quoted-key line survives untouched');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'new' }]);
});

test('a managed field written with TOML\'s 8-digit \\U unicode escape (decoding to the same name) is recognized in place, not left as a stale duplicate', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc"',
    '"com\\U0000006Dand" = "node"',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'other' });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.equal((finalText.match(/command/g) ?? []).length, 1, 'exactly one command-meaning key remains, not a stale \\U-escaped one plus a freshly inserted duplicate');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'other' }]);
});

test('upsertServer on a GENUINELY MISSING file (never created at all, not merely empty) creates it rather than always refusing', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = join(root, 'does-not-exist', 'config.toml');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'node' });
  assert.equal(result.kind, 'written', 'creating a brand-new file is a real write, never refused as if something concurrently changed');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'node' }]);
});

test('a multi-line string ending with literal quote characters right before its closing delimiter (valid TOML, up to 2 extra) still closes at its REAL end, not at the first three quotes seen', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc"',
    'description = """text""""',
    'command = "old"',
    '',
  ].join('\n'));
  // Prove this is valid TOML with a single-line-looking-but-real multi-line
  // string value FIRST, via the real parse, before testing the surgical
  // write path against it.
  assert.deepEqual(
    { ...(parseToml(readFileSync(path, 'utf8')) as unknown as { mcp_servers: readonly { description: string }[] }).mcp_servers[0] },
    { name: 'insrc', description: 'text"', command: 'old' },
  );
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'new' });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.equal((finalText.match(/command = /g) ?? []).length, 1, 'exactly one command line remains, never a stale one plus a freshly inserted duplicate');
  assert.match(finalText, /description = """text""""/, 'the unrelated multi-line string value, quote-run and all, survives untouched');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'new' }]);
});

test('upsertServer creating a brand-new file refuses rather than renaming over something that concurrently appeared there (e.g. a dangling symlink, which reads as undefined too but is not "still absent")', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = join(root, 'config.toml');
  const danglingSymlinkFs: VibeConfigFs = {
    ...nodeVibeConfigFs,
    // A dangling symlink's target is unreadable, so `read` reports
    // `undefined` for it too -- exactly like a genuinely missing path.
    // Only `exists` (lstat-based, not following the link) can tell them
    // apart, which is the whole point of this test.
    exists: (p) => (p === path ? true : nodeVibeConfigFs.exists(p)),
  };
  const result = createVibeConfigAccess(path, danglingSymlinkFs).upsertServer({ name: 'insrc', command: 'node' });
  assert.ok('kind' in result && result.kind === 'refused', 'refuses rather than renaming its own tmp file over whatever concurrently appeared at the destination');
  assert.equal(nodeVibeConfigFs.read(path), undefined, 'the real filesystem path was never actually written to');
});

test('upsertServer changing ONE field never rewrites -- and so never drops a trailing comment from -- another UNCHANGED field on the same entry', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc" # keep',
    'command = "node"',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'other' });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.match(finalText, /name = "insrc" # keep/, 'the unchanged name field\'s own trailing comment survives, since nothing about that field actually changed');
  assert.match(finalText, /command = "other"/);
});

test('upsertServer refuses rather than appending a duplicate [[mcp_servers]] header when mcp_servers is already defined as a plain inline array this module cannot safely extend', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, 'mcp_servers = [{ name = "other" }]\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const originalText = readFileSync(path, 'utf8');
  const result = access.upsertServer({ name: 'insrc', command: 'node' });
  assert.ok('kind' in result && result.kind === 'refused', 'refuses rather than guessing how to extend a representation it does not support');
  assert.equal(readFileSync(path, 'utf8'), originalText, 'the file is left completely untouched');
});

test('upsertServer refuses against an EMPTY plain inline array (mcp_servers = []) too, not just a nonempty one, since appending a header would still redefine the same top-level key', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, 'mcp_servers = []\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const originalText = readFileSync(path, 'utf8');
  const result = access.upsertServer({ name: 'insrc', command: 'node' });
  assert.ok('kind' in result && result.kind === 'refused', 'refuses even though the inline array has zero entries, since the key is still already defined');
  assert.equal(readFileSync(path, 'utf8'), originalText, 'the file is left completely untouched');
});

test('upsertServer refuses rather than appending a conflicting [[mcp_servers]] header when mcp_servers is already defined as a dotted sub-table HEADER with no array-of-tables header to attach to (ISSUE-0b3114f87754959b repro case 1)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[mcp_servers."a#b"]\nfoo = "bar"\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  assert.equal(access.declaresServer('insrc'), false);
  const originalText = readFileSync(path, 'utf8');
  const result = access.upsertServer({ name: 'insrc', command: 'node' });
  assert.ok('kind' in result && result.kind === 'refused', 'refuses rather than redefining mcp_servers as an array when a dotted sub-table already defines it as a plain table, which smol-toml itself rejects as a duplicate key');
  assert.equal(readFileSync(path, 'utf8'), originalText, 'the file is left completely untouched');
  assert.doesNotThrow(() => parseToml(readFileSync(path, 'utf8')), 'the untouched file is still valid TOML, byte-preserved');
});

test('upsertServer ALSO refuses when mcp_servers is defined via a dotted-key PREAMBLE ASSIGNMENT (mcp_servers."a#b".foo = "bar", no header at all) with no array-of-tables header to attach to -- code review P1: the original fix only checked table HEADERS, missing this assignment form', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, 'mcp_servers."a#b".foo = "bar"\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  assert.equal(access.declaresServer('insrc'), false);
  const originalText = readFileSync(path, 'utf8');
  assert.doesNotThrow(() => parseToml(originalText), 'the original file is valid TOML before any edit is attempted');
  const result = access.upsertServer({ name: 'insrc', command: 'node' });
  assert.ok('kind' in result && result.kind === 'refused', 'refuses rather than redefining mcp_servers as an array when a dotted-key preamble assignment already defines it as a plain table');
  assert.equal(readFileSync(path, 'utf8'), originalText, 'the file is left completely untouched, byte-preserved on refusal');
  assert.doesNotThrow(() => parseToml(readFileSync(path, 'utf8')), 'the untouched file is still valid TOML');
});

test("upsertServer ADDS a genuine insrc registration (not just removes/reads one) when the ONLY apparent 'insrc' text in the file is fake, embedded inside an unrelated entry's own multi-line string value (ISSUE-0b3114f87754959b repro case 3, registration direction -- code review P2: the prior citations only covered the removal/cleanup direction)", () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "docs"',
    'notes = """',
    'fake section below, never real TOML:',
    '[[mcp_servers]]',
    'name = "insrc"',
    '"""',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  assert.equal(access.declaresServer('insrc'), false, 'the fake embedded text never counts as a real insrc registration');
  const result = access.upsertServer({ name: 'insrc', command: 'node' });
  assert.equal(result.kind, 'written', 'a genuine insrc entry is actually added, not skipped as already-registered');
  const finalText = readFileSync(path, 'utf8');
  assert.match(finalText, /fake section below, never real TOML:\n\[\[mcp_servers\]\]\nname = "insrc"\n"""/, 'the unrelated entry\'s own multi-line string, including its fake-looking embedded text, survives byte for byte');
  assert.deepEqual(access.entries, [{ name: 'docs' }, { name: 'insrc', command: 'node' }], 'exactly one real insrc entry now exists, alongside the untouched docs entry');
  assert.doesNotThrow(() => parseToml(finalText), 'the resulting file is valid TOML');
});

test('a dotted sub-table header immediately after a REAL [[mcp_servers]] array entry is still the standard TOML sub-table-of-the-last-element form, not a conflict -- upsertServer on a DIFFERENT name still writes normally', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "docs"\ncommand = "d"\n\n[mcp_servers.env]\nFOO = "bar"\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'node' });
  assert.ok('kind' in result && result.kind === 'written', 'a real [[mcp_servers]] header already exists, so the dotted sub-table is its own last-element sub-table, not a conflicting redefinition');
  assert.deepEqual(access.entries, [{ name: 'docs', command: 'd' }, { name: 'insrc', command: 'node' }]);
});

test("upsertServer refuses to UPDATE an existing entry whose 'command' is already defined via a dotted-key assignment (command.path = \"old\") rather than appending a conflicting plain 'command = ...' line (code review P1, round 2)", () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "insrc"\ncommand.path = "old"\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const originalText = readFileSync(path, 'utf8');
  assert.doesNotThrow(() => parseToml(originalText));
  const result = access.upsertServer({ name: 'insrc', command: 'node' });
  assert.ok('kind' in result && result.kind === 'refused', "refuses rather than defining 'command' both as a dotted key and a plain value");
  assert.equal(readFileSync(path, 'utf8'), originalText, 'the file is left completely untouched');
  assert.doesNotThrow(() => parseToml(readFileSync(path, 'utf8')), 'the untouched file is still valid TOML');
});

test("upsertServer refuses to UPDATE an existing entry whose 'args' is already defined via a trailing [mcp_servers.args] sub-table header (attached to THIS entry) rather than appending a conflicting plain 'args = [...]' line (code review P1, round 2)", () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "insrc"\n\n[mcp_servers.args]\nfoo = "bar"\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const originalText = readFileSync(path, 'utf8');
  assert.doesNotThrow(() => parseToml(originalText));
  const result = access.upsertServer({ name: 'insrc', args: ['x'] });
  assert.ok('kind' in result && result.kind === 'refused', "refuses rather than defining 'args' both as a sub-table and a plain inline array");
  assert.equal(readFileSync(path, 'utf8'), originalText, 'the file is left completely untouched');
  assert.doesNotThrow(() => parseToml(readFileSync(path, 'utf8')), 'the untouched file is still valid TOML');
});

test('upsertServer refuses an update when an UNRELATED table intervenes between the entry and its own trailing [mcp_servers.args] sub-table -- TOML still attaches the sub-table to this entry, skipping over the unrelated table, not stopping at it (code review P1, round 3)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "insrc"\n\n[other]\nkey = "value"\n\n[mcp_servers.args]\nmode = "one"\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const originalText = readFileSync(path, 'utf8');
  const result = access.upsertServer({ name: 'insrc', args: ['probe.js'] });
  assert.ok('kind' in result && result.kind === 'refused', 'refuses even though an unrelated [other] table sits between the entry and its own sub-table');
  assert.equal(readFileSync(path, 'utf8'), originalText, 'the file is left completely untouched');
  assert.doesNotThrow(() => parseToml(readFileSync(path, 'utf8')), 'the untouched file is still valid TOML');
});

test('upsertServer does NOT mistake text inside an unrelated multi-line string value for a real dotted-key conflict -- a line that merely LOOKS like "command.path = ..." inside a notes value never blocks updating the REAL command field (code review P2, round 3)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc"',
    'command = "old"',
    'notes = """',
    'some text',
    'command.path = "example"',
    'more text',
    '"""',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'node' });
  assert.ok('kind' in result && result.kind === 'written', 'the fake dotted-key text lives inside a string value, not a real line, so the update must succeed');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'node' }]);
  const finalText = readFileSync(path, 'utf8');
  assert.match(finalText, /command\.path = "example"/, 'the multi-line string\'s own content, including its fake-looking line, survives verbatim');
  assert.doesNotThrow(() => parseToml(finalText));
});

test("upsertServer does NOT refuse an update that only touches 'args' just because a DIFFERENT field ('command') is already dotted -- the collision check only fires for the field the merge is actually about to insert (code review P2, round 3)", () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "insrc"\ncommand.path = "old"\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', args: ['x'] });
  assert.ok('kind' in result && result.kind === 'written', "the update only inserts 'args', which has no conflict -- the unrelated dotted 'command.path' must not block it");
  const finalText = readFileSync(path, 'utf8');
  assert.match(finalText, /command\.path = "old"/, "the untouched dotted 'command.path' line survives");
  assert.doesNotThrow(() => parseToml(finalText));
});

test("commit refuses rather than write a generated candidate that does not itself re-parse as valid TOML, as a final backstop independent of every text-scan heuristic above -- live-confirmed against text-scan blind spots a line-based/regex check cannot fully close (code review P1, round 4: a TOML \\x two-digit hex escape the key decoder doesn't reject, and a literal Unicode line-separator inside a header's trailing comment the header regex's `.` doesn't match)", () => {
  const hexEscapePreamble = writeConfig(mkdtempSync(join(tmpdir(), 'insrc-vibe-config-')), '"\\x6dcp_servers".other = "value"\n');
  {
    const access = createVibeConfigAccess(hexEscapePreamble, nodeVibeConfigFs);
    const originalText = readFileSync(hexEscapePreamble, 'utf8');
    const result = access.upsertServer({ name: 'insrc', command: 'node' });
    assert.ok('kind' in result && result.kind === 'refused', 'a hex-escaped preamble key that already defines mcp_servers must still refuse, even though the preamble scan\'s own key decoder does not recognize the escape');
    assert.equal(readFileSync(hexEscapePreamble, 'utf8'), originalText);
    assert.doesNotThrow(() => parseToml(readFileSync(hexEscapePreamble, 'utf8')));
  }

  const hexEscapeCommand = writeConfig(mkdtempSync(join(tmpdir(), 'insrc-vibe-config-')), '[[mcp_servers]]\nname = "insrc"\n"\\x63ommand".path = "old"\n');
  {
    const access = createVibeConfigAccess(hexEscapeCommand, nodeVibeConfigFs);
    const originalText = readFileSync(hexEscapeCommand, 'utf8');
    const result = access.upsertServer({ name: 'insrc', command: 'node' });
    assert.ok('kind' in result && result.kind === 'refused', 'a hex-escaped dotted "command" key must still refuse');
    assert.equal(readFileSync(hexEscapeCommand, 'utf8'), originalText);
    assert.doesNotThrow(() => parseToml(readFileSync(hexEscapeCommand, 'utf8')));
  }

  const unicodeLineSep = writeConfig(mkdtempSync(join(tmpdir(), 'insrc-vibe-config-')), `[[mcp_servers]]\nname = "insrc"\n\n[mcp_servers.args] # notes${' '}continued\nmode = "one"\n`);
  {
    const access = createVibeConfigAccess(unicodeLineSep, nodeVibeConfigFs);
    const originalText = readFileSync(unicodeLineSep, 'utf8');
    const result = access.upsertServer({ name: 'insrc', args: ['x'] });
    assert.ok('kind' in result && result.kind === 'refused', 'a header comment containing a literal U+2028 line separator must still refuse');
    assert.equal(readFileSync(unicodeLineSep, 'utf8'), originalText);
    assert.doesNotThrow(() => parseToml(readFileSync(unicodeLineSep, 'utf8')));
  }
});

test("upsertServer refuses an EXPLICIT clear of a field that is already defined via a dotted key, rather than silently reporting 'unchanged' and leaving the real value in place -- parseEntries' own typeof guard hides the dotted value as undefined, which would otherwise make the clear look like a no-op (code review P2, round 4)", () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "insrc"\ncommand.path = "old"\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const originalText = readFileSync(path, 'utf8');
  const result = access.upsertServer({ name: 'insrc', command: undefined });
  assert.ok('kind' in result && result.kind === 'refused', "an explicit clear of a dotted 'command' must refuse, not silently report 'unchanged'");
  assert.equal(readFileSync(path, 'utf8'), originalText);
  assert.doesNotThrow(() => parseToml(readFileSync(path, 'utf8')));
});

test('upsertServer clearing a field (explicit undefined) removes only that field\'s own line, leaving the rest of the section untouched', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, [
    '[[mcp_servers]]',
    'name = "insrc"',
    'command = "node"',
    'args = ["mcp.js"]',
    '# kept comment',
    '',
  ].join('\n'));
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.upsertServer({ name: 'insrc', command: 'node', args: undefined });
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.doesNotMatch(finalText, /args = /, 'the cleared field\'s own line is gone');
  assert.match(finalText, /# kept comment/, 'unrelated content in the same section survives');
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'node' }]);
});

test("upsertServer EXPLICITLY CLEARS a field written with TOML's lenient 2-digit \\x hex escape (a plain, non-dotted key -- \"\\x63ommand\" decodes to 'command'), rather than silently reporting 'unchanged' and leaving the real value in place (code review P2, round 5): the hand-written key decoder previously had no \\x case at all, so the line-scan never recognized the existing escaped key as the real 'command' field, leaving the clear's generated text byte-identical to the original and making commit's own unchanged-shortcut fire on a request that should have written a real change", () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "insrc"\n"\\x63ommand" = "old"\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  assert.deepEqual(access.entries, [{ name: 'insrc', command: 'old' }], 'the real parse already decodes the hex-escaped key correctly');
  const result = access.upsertServer({ name: 'insrc', command: undefined });
  assert.equal(result.kind, 'written', "the clear must actually write, not report 'unchanged'");
  const finalText = readFileSync(path, 'utf8');
  assert.doesNotMatch(finalText, /command/, "the escaped key's own line is gone, not left in place alongside nothing");
  assert.deepEqual(access.entries, [{ name: 'insrc' }]);
});

test('upsertServer requesting an EXACT no-op update against a plain inline-array config (same command/args already present) returns \'unchanged\' rather than throwing or refusing -- the real-parse-based equality shortcut must fire BEFORE locateSection\'s own unrelated "cannot safely extend a plain inline array" refusal, since no text edit is needed at all when nothing would actually change (code review finding 3, round 5)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, 'mcp_servers = [{ name = "insrc", command = "node", args = ["probe.js"] }]\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const originalText = readFileSync(path, 'utf8');
  const result = access.upsertServer({ name: 'insrc', command: 'node', args: ['probe.js'] });
  assert.equal(result.kind, 'unchanged');
  assert.equal(readFileSync(path, 'utf8'), originalText, 'a genuine no-op never touches the file at all');
});

test('removeServer never deletes an UNRELATED table whose header sits immediately after the removed entry and carries a literal Unicode line-separator (U+2028) inside its own trailing comment -- the header regex\'s `.` does not match U+2028, so without the fix the header line (and everything after it) silently folds into the removed entry\'s own span instead of starting a new section (code review finding 1a, round 5)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const u2028 = '\u2028';
  const path = writeConfig(root, `[[mcp_servers]]\nname = "insrc"\ncommand = "node"\n\n[other] # note${u2028}here\nkey = "value"\n`);
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.removeServer('insrc');
  assert.equal(result.kind, 'written');
  const parsed = parseToml(readFileSync(path, 'utf8')) as { mcp_servers?: unknown; other?: { key?: string } };
  assert.equal(parsed.mcp_servers, undefined, 'insrc is gone');
  assert.equal(parsed.other?.key, 'value', 'the unrelated table, and its own content, survives the removal untouched');
});

test('removeServer drops a sub-table that attaches to the REMOVED entry even when an unrelated table carrying a U+2028-commented header sits between them -- the sub-table\'s own header also carries a U+2028 comment, so without the header-regex fix it silently reattaches to a DIFFERENT, earlier-defined entry instead of being removed with its real owner (code review finding 1b, round 5)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const u2028 = '\u2028';
  const path = writeConfig(root, `[[mcp_servers]]\nname = "docs"\ncommand = "d"\n\n[[mcp_servers]]\nname = "insrc"\ncommand = "node"\n\n[other] # note${u2028}here\nkey = "value"\n\n[mcp_servers.env] # note${u2028}here\nFOO = "bar"\n`);
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.removeServer('insrc');
  assert.equal(result.kind, 'written');
  const parsed = parseToml(readFileSync(path, 'utf8')) as { mcp_servers: { name: string; command: string; env?: unknown }[]; other?: { key?: string } };
  assert.equal(parsed.mcp_servers.length, 1);
  assert.equal(parsed.mcp_servers[0]!.name, 'docs');
  assert.equal(parsed.mcp_servers[0]!.env, undefined, 'docs never gains the removed insrc entry\'s own env sub-table');
  assert.equal(parsed.other?.key, 'value', 'the unrelated table survives untouched');
});

test('removeServer never deletes an unrelated table whose own quoted header key contains an UNRECOGNIZED TOML escape (\\e, decoding to ESC/U+001B in the real parser) that the OLD decoder mis-decoded as a plain literal character, coincidentally reconstructing the exact text "mcp_servers" and making an unrelated table look like mcp_servers\' own sub-table (code review finding 1, round 6)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "insrc"\n\n[other]\nkey = "keep"\n\n["mcp_s\\ervers".env]\nMARKER = "keep"\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.removeServer('insrc');
  assert.equal(result.kind, 'written');
  const parsed = parseToml(readFileSync(path, 'utf8')) as Record<string, unknown>;
  assert.equal(parsed.mcp_servers, undefined, 'insrc is gone');
  assert.equal((parsed.other as { key?: string } | undefined)?.key, 'keep', 'the unrelated [other] table survives untouched');
  const escapeKeyedTable = parsed['mcp_s\u001brvers'] as { env?: { MARKER?: string } } | undefined;
  assert.equal(escapeKeyedTable?.env?.MARKER, 'keep', 'the escape-keyed table is preserved under its own REAL (ESC-decoded) name, never absorbed as a managed sub-table');
});

test('upsertServer refuses rather than silently reporting \'unchanged\' when the requested name resolves to MORE THAN ONE real entry, even though the FIRST one happens to already match the request -- comparing against only the first match would otherwise mask a genuine duplicate registration as if it were a safe no-op (code review finding 2, round 6)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "insrc"\ncommand = "node"\nargs = ["a.js"]\n\n[[mcp_servers]]\nname = "insrc"\ncommand = "other"\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const originalText = readFileSync(path, 'utf8');
  const result = access.upsertServer({ name: 'insrc', command: 'node', args: ['a.js'] });
  assert.ok('kind' in result && result.kind === 'refused', 'a request exactly matching the FIRST duplicate must still refuse, not silently report unchanged');
  assert.equal(readFileSync(path, 'utf8'), originalText, 'an ambiguous duplicate is never silently treated as a no-op');
});

test('removeServer preserves a standalone comment that documents the NEXT [[mcp_servers]] entry, rather than deleting it along with the PRECEDING entry being removed -- a comment conventionally documents the header that follows it, not the one before (code review finding 1, round 7)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "insrc"\ncommand = "node"\n\n# docs server: read-only endpoint\n[[mcp_servers]]\nname = "docs"\ncommand = "d"\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.removeServer('insrc');
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.match(finalText, /# docs server: read-only endpoint\n\[\[mcp_servers]]\nname = "docs"/, 'the comment documenting docs survives, immediately preceding its own header');
  assert.doesNotMatch(finalText, /name = "insrc"/, 'insrc itself is still gone');
});

test('removeServer preserves a standalone comment that documents an UNRELATED table following the removed entry\'s own sub-table, rather than deleting it along with that sub-table (code review finding 1, round 7)', () => {
  const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
  const path = writeConfig(root, '[[mcp_servers]]\nname = "insrc"\ncommand = "node"\n\n[mcp_servers.env]\nFOO = "bar"\n\n# documents the other table below\n[other]\nkey = "value"\n');
  const access = createVibeConfigAccess(path, nodeVibeConfigFs);
  const result = access.removeServer('insrc');
  assert.equal(result.kind, 'written');
  const finalText = readFileSync(path, 'utf8');
  assert.match(finalText, /# documents the other table below\n\[other]\nkey = "value"/, 'the comment documenting [other] survives, immediately preceding its own header');
  const parsed = parseToml(finalText) as { mcp_servers?: unknown; other?: { key?: string } };
  assert.equal(parsed.mcp_servers, undefined, 'insrc and its own env sub-table are both gone');
  assert.equal(parsed.other?.key, 'value');
});

test('upsertServer updates a single-entry CRLF config, with or without a final newline, rather than refusing with a false textual-ambiguity error (code review finding, round 8): toLines splits only on \'\\n\', so each CRLF line keeps its own trailing \\r; sectionName re-parsing the section body in isolation left that trailing \\r as a bare, unterminated CR at the very end of the reconstructed text, which the real parser rejects, making every CRLF entry look like zero textual sections', () => {
  for (const text of [
    '[[mcp_servers]]\r\nname = "insrc"\r\ncommand = "node"\r\n',
    '[[mcp_servers]]\r\nname = "insrc"\r\ncommand = "node"',
  ]) {
    const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
    const path = writeConfig(root, text);
    const access = createVibeConfigAccess(path, nodeVibeConfigFs);
    const result = access.upsertServer({ name: 'insrc', command: 'other' });
    assert.equal(result.kind, 'written', `must update, not refuse, for input ${JSON.stringify(text)}`);
    const finalText = readFileSync(path, 'utf8');
    assert.match(finalText, /name = "insrc"\r\ncommand = "other"/, 'the surviving lines keep their own CRLF line endings');
    const parsed = parseToml(finalText) as { mcp_servers: { name: string; command: string }[] };
    assert.equal(parsed.mcp_servers[0]!.command, 'other');
  }
});

test('removeServer removes the target entry from a two-entry CRLF config, with or without a final newline, preserving the other entry\'s own CRLF line endings (code review finding, round 8)', () => {
  for (const text of [
    '[[mcp_servers]]\r\nname = "insrc"\r\ncommand = "node"\r\n\r\n[[mcp_servers]]\r\nname = "docs"\r\ncommand = "d"\r\n',
    '[[mcp_servers]]\r\nname = "insrc"\r\ncommand = "node"\r\n\r\n[[mcp_servers]]\r\nname = "docs"\r\ncommand = "d"',
  ]) {
    const root = mkdtempSync(join(tmpdir(), 'insrc-vibe-config-'));
    const path = writeConfig(root, text);
    const access = createVibeConfigAccess(path, nodeVibeConfigFs);
    const result = access.removeServer('insrc');
    assert.equal(result.kind, 'written', `must remove, not refuse, for input ${JSON.stringify(text)}`);
    const finalText = readFileSync(path, 'utf8');
    assert.doesNotMatch(finalText, /name = "insrc"/);
    const parsed = parseToml(finalText) as { mcp_servers: { name: string; command: string }[] };
    assert.equal(parsed.mcp_servers.length, 1);
    assert.equal(parsed.mcp_servers[0]!.name, 'docs');
    assert.match(finalText, /name = "docs"\r\ncommand = "d"/, 'the surviving entry keeps its own CRLF line endings');
  }
});

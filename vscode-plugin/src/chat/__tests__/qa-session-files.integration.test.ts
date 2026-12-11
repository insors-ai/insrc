import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileChatSessionStore, nodeSessionFilesFs, sessionPaths } from '../session-file-store.js';
import { acquireSessionFileLock, waitForSessionFileLock } from '../session-file-lock.js';
import { publishQaHead, syncQaHead, withQaFileLock, QaStorageRefused } from '../qa-session-files.js';

test('native session publication requires real synchronization and existing lock identity', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-qa-files-'));
  let release: (() => void) | undefined;
  try {
    const root = join(dir, 'sessions'), lockRoot = join(dir, 'locks');
    const store = createFileChatSessionStore({ root, lockRoot });
    const s = store.create('codex'), path = sessionPaths(root, s.id).head;
    const before = readFileSync(path, 'utf8'), after = JSON.stringify({ ...JSON.parse(before), title: 'durable metadata' });
    release = acquireSessionFileLock(lockRoot, root, s.id, 0); assert.ok(release);
    assert.equal(acquireSessionFileLock(lockRoot, root, s.id, 0), undefined);
    assert.throws(() => store.save(s), /another window/, 'legacy ordinary save uses exactly the same lock');
    let timerRan = false;
    const held = release; release = undefined;
    setTimeout(() => { timerRan = true; held(); }, 20);
    release = await waitForSessionFileLock(lockRoot, root, s.id, 1000);
    assert.ok(release); assert.equal(timerRan, true, 'Q&A acquisition yields instead of blocking Atomics.wait');
    assert.equal(await waitForSessionFileLock(lockRoot, root, s.id, 10), undefined);
    publishQaHead(nodeSessionFilesFs, path, before, after);
    assert.equal(readFileSync(path, 'utf8'), after); assert.equal(statSync(path).mode & 0o777, 0o600);
    syncQaHead(nodeSessionFilesFs, path, after);
    let renamed = false, ranUnlocked = false;
    const unsupported = { ...nodeSessionFilesFs,
      syncDirectory() { throw Object.assign(new Error('Directory synchronization unavailable'), { code: 'ENOTSUP' }); },
      rename() { renamed = true; },
    };
    assert.throws(() => publishQaHead(unsupported, path, after, before), e => e instanceof QaStorageRefused && e.reason === 'unsupported');
    assert.equal(renamed, false); assert.equal(readFileSync(path, 'utf8'), after);
    await assert.rejects(withQaFileLock(undefined, root, s.id, () => { ranUnlocked = true; }), e => e instanceof QaStorageRefused && e.reason === 'unsupported');
    assert.equal(ranUnlocked, false);
    const temp = `${path}.${process.pid}.tmp`; writeFileSync(temp, 'retained orphan');
    assert.throws(() => publishQaHead(nodeSessionFilesFs, path, after, before), QaStorageRefused);
    assert.equal(readFileSync(path, 'utf8'), after); assert.equal(readFileSync(temp, 'utf8'), 'retained orphan');
    release(); release = undefined;
    await withQaFileLock(lockRoot, root, s.id, () => {
      assert.equal(acquireSessionFileLock(lockRoot, root, s.id, 0), undefined);
      syncQaHead(nodeSessionFilesFs, path, after);
    });
    assert.ok((release = acquireSessionFileLock(lockRoot, root, s.id, 0)));
  } finally { release?.(); rmSync(dir, { recursive: true, force: true }); }
});

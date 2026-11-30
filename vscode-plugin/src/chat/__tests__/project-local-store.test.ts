/**
 * ISSUE-b16c94b48deb035a — unit suite for the project-local chat-session dir helper:
 * projectChatSessionsRoot + ensureGitInfoExclude (`.git/info/exclude` handling, incl. the
 * worktree `gitdir:` file case). Driven against real temp dirs with the node fs.
 *
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/project-local-store.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createKnownSessionIds, ensureGitInfoExclude, projectChatSessionsRoot, PROJECT_LOCAL_EXCLUDE_LINE } from '../project-local-store.js';

function tempProject(): string {
  return mkdtempSync(join(tmpdir(), 'insrc-proj-'));
}

test('projectChatSessionsRoot is <project>/.insrc/chat-sessions', () => {
  assert.equal(projectChatSessionsRoot('/repo/a'), join('/repo/a', '.insrc', 'chat-sessions'));
});

test('ensureGitInfoExclude appends .insrc/ to .git/info/exclude, creating info/ when needed', () => {
  const root = tempProject();
  try {
    mkdirSync(join(root, '.git'));
    ensureGitInfoExclude(root);
    const exclude = readFileSync(join(root, '.git', 'info', 'exclude'), 'utf8');
    assert.ok(exclude.split('\n').includes(PROJECT_LOCAL_EXCLUDE_LINE));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('ensureGitInfoExclude is idempotent and preserves existing lines', () => {
  const root = tempProject();
  try {
    mkdirSync(join(root, '.git', 'info'), { recursive: true });
    writeFileSync(join(root, '.git', 'info', 'exclude'), '# comment\nnode_modules/\n');
    ensureGitInfoExclude(root);
    ensureGitInfoExclude(root);
    const exclude = readFileSync(join(root, '.git', 'info', 'exclude'), 'utf8');
    assert.ok(exclude.startsWith('# comment\nnode_modules/\n'), 'existing content kept');
    assert.equal(exclude.split('\n').filter((l) => l.trim() === PROJECT_LOCAL_EXCLUDE_LINE).length, 1, 'added exactly once');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('ensureGitInfoExclude follows a worktree gitdir file (and commondir when present)', () => {
  const root = tempProject();
  const common = mkdtempSync(join(tmpdir(), 'insrc-common-'));
  const worktreeGit = mkdtempSync(join(tmpdir(), 'insrc-wt-'));
  try {
    writeFileSync(join(root, '.git'), `gitdir: ${worktreeGit}\n`);
    // commondir is resolved relative to the worktree gitdir: point it back at `common`
    writeFileSync(join(worktreeGit, 'commondir'), join('..', common.split('/').pop()!));
    ensureGitInfoExclude(root);
    assert.ok(existsSync(join(common, 'info', 'exclude')), 'exclude written into the common dir');
    assert.ok(readFileSync(join(common, 'info', 'exclude'), 'utf8').includes(PROJECT_LOCAL_EXCLUDE_LINE));
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(common, { recursive: true, force: true });
    rmSync(worktreeGit, { recursive: true, force: true });
  }
});

test('ensureGitInfoExclude walks up: a workspace opened on a repo SUBDIRECTORY excludes at the repo root', () => {
  const root = tempProject();
  try {
    mkdirSync(join(root, '.git'));
    const sub = join(root, 'packages', 'sub');
    mkdirSync(sub, { recursive: true });
    ensureGitInfoExclude(sub); // workspace folder = the subdirectory
    const exclude = readFileSync(join(root, '.git', 'info', 'exclude'), 'utf8');
    assert.ok(exclude.split('\n').includes(PROJECT_LOCAL_EXCLUDE_LINE), 'excluded at the repo root (the pattern matches .insrc at any depth)');
    assert.equal(existsSync(join(sub, '.git')), false, 'no .git created in the subdir');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('ensureGitInfoExclude honours an ABSOLUTE commondir path (not nested under the worktree gitdir)', () => {
  const root = tempProject();
  const common = mkdtempSync(join(tmpdir(), 'insrc-common-'));
  const worktreeGit = mkdtempSync(join(tmpdir(), 'insrc-wt-'));
  try {
    writeFileSync(join(root, '.git'), `gitdir: ${worktreeGit}\n`);
    writeFileSync(join(worktreeGit, 'commondir'), `${common}\n`); // absolute
    ensureGitInfoExclude(root);
    assert.ok(existsSync(join(common, 'info', 'exclude')), 'exclude written into the absolute common dir');
    assert.equal(existsSync(join(worktreeGit, 'info', 'exclude')), false, 'NOT nested under the worktree gitdir');
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(common, { recursive: true, force: true });
    rmSync(worktreeGit, { recursive: true, force: true });
  }
});

test('ensureGitInfoExclude is a no-op outside a git repo and never throws', () => {
  const root = tempProject();
  try {
    const warnings: string[] = [];
    ensureGitInfoExclude(root, undefined, (m) => warnings.push(m));
    assert.equal(warnings.length, 0);
    assert.equal(existsSync(join(root, '.git')), false, 'no .git created');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ---- the global known-session-ids registry (cross-project sweep protection) ----

test('known session ids: note() appends once per id, persists, and a new instance reads them back', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-known-'));
  try {
    const file = join(dir, 'chat-known-ids.txt');
    const a = createKnownSessionIds(file);
    a.note('s-1');
    a.note('s-2');
    a.note('s-1'); // duplicate: not appended again
    assert.deepEqual([...a.ids()].sort(), ['s-1', 's-2']);
    assert.equal(readFileSync(file, 'utf8'), 's-1\ns-2\n', 'append-only, one line per id');
    // Another "window" (a new instance) sees the ids another project noted.
    const b = createKnownSessionIds(file);
    b.note('s-3');
    assert.deepEqual([...b.ids()].sort(), ['s-1', 's-2', 's-3']);
    assert.equal(readFileSync(file, 'utf8'), 's-1\ns-2\ns-3\n', 'existing lines preserved, never rewritten');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('known session ids: a missing file starts empty and a failure only warns, never throws', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-known-'));
  try {
    const missing = join(dir, 'nope.txt');
    const warnings: string[] = [];
    const k = createKnownSessionIds(missing, undefined, (m) => warnings.push(m));
    assert.equal(k.ids().size, 0);
    k.note('s-1');
    assert.ok(existsSync(missing), 'the file is created on the first note');
    assert.equal(warnings.length, 0);
    // An unwritable location degrades to a warning, not a crash.
    const bad = createKnownSessionIds(join(dir, 'no-such-dir', 'x.txt'), undefined, (m) => warnings.push(m));
    bad.note('s-9');
    assert.equal(warnings.length, 1);
    assert.deepEqual([...bad.ids()], ['s-9'], 'the id is still known in-process');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

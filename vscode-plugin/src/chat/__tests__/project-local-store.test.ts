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
import { ensureGitInfoExclude, projectChatSessionsRoot, PROJECT_LOCAL_EXCLUDE_LINE } from '../project-local-store.js';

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

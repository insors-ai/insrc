/**
 * ISSUE-b16c94b48deb035a — unit suite for the project-local chat-session dir helpers:
 * projectChatSessionsRoot, the ANCHORED git-exclude pattern + ensureGitInfoExclude (verified
 * with real git: tracked .insrc/artifacts must stay addable, subdirectory workspaces covered,
 * worktree gitdir/commondir incl. absolute commondir), resolveProjectSessionsRoot (check-ignore
 * verification + private fallback), and the known-ids registry (retry failed appends, read health).
 * Driven against real temp dirs with the node fs and real git.
 *
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/project-local-store.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, appendFileSync, existsSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  areSessionFilesIgnored,
  chatSessionsExcludePattern,
  createKnownSessionIds,
  ensureGitInfoExclude,
  isGitIgnored,
  isLocalRootContractHeld,
  projectChatSessionsRoot,
  resolveProjectSessionsRoot,
  type ProjectLocalFs,
} from '../project-local-store.js';

function tempProject(): string {
  return mkdtempSync(join(tmpdir(), 'insrc-proj-'));
}

const git = (cwd: string, args: string[]): number => {
  try {
    execFileSync('git', args, { cwd, stdio: 'ignore' });
    return 0;
  } catch (e) {
    return typeof (e as { status?: unknown }).status === 'number' ? (e as { status: number }).status : 1;
  }
};

/** A real git repo at a temp dir (with one commit so tracked files behave). */
function tempRepo(): string {
  const root = tempProject();
  git(root, ['init', '-q']);
  git(root, ['config', 'user.email', 't@t']);
  git(root, ['config', 'user.name', 't']);
  writeFileSync(join(root, 'README.md'), 'x\n');
  git(root, ['add', 'README.md']);
  git(root, ['commit', '-qm', 'init']);
  return root;
}

test('projectChatSessionsRoot is <project>/.insrc/chat-sessions', () => {
  assert.equal(projectChatSessionsRoot('/repo/a'), join('/repo/a', '.insrc', 'chat-sessions'));
});

test('chatSessionsExcludePattern is anchored to the repo root and names ONLY the chat-session dir', () => {
  assert.equal(chatSessionsExcludePattern('/repo', '/repo'), '/.insrc/chat-sessions/');
  assert.equal(chatSessionsExcludePattern('/repo', '/repo/packages/sub'), '/packages/sub/.insrc/chat-sessions/');
});

test('ensureGitInfoExclude writes the anchored pattern; tracked .insrc/artifacts stays addable, chat-sessions ignored (real git)', () => {
  const root = tempRepo();
  try {
    // The repo tracks .insrc/artifacts by design: stage one artifact first.
    mkdirSync(join(root, '.insrc', 'artifacts'), { recursive: true });
    writeFileSync(join(root, '.insrc', 'artifacts', 'old.json'), '{}\n');
    git(root, ['add', '.insrc/artifacts/old.json']);
    git(root, ['commit', '-qm', 'artifacts']);

    assert.equal(ensureGitInfoExclude(root), true, 'the anchored pattern is verified present after the call');
    const exclude = readFileSync(join(root, '.git', 'info', 'exclude'), 'utf8');
    assert.ok(exclude.split('\n').includes('/.insrc/chat-sessions/'), 'anchored pattern written');
    assert.ok(!exclude.split('\n').some((l) => l.trim() === '.insrc/'), 'no unanchored .insrc/ rule');

    // Effective rules, verified with real git: chat-sessions ignored, artifacts NOT.
    assert.equal(isGitIgnored(root, '.insrc/chat-sessions/abc.head.json'), true, 'chat session files ignored');
    assert.equal(isGitIgnored(root, '.insrc/artifacts/new.json'), false, 'tracked-artifact dir NOT hidden');
    writeFileSync(join(root, '.insrc', 'artifacts', 'new.json'), '{}\n');
    assert.equal(git(root, ['add', '.insrc/artifacts/new.json']), 0, 'git add of a NEW artifact still works');
    // Another .insrc dir elsewhere in the repo is not hidden either.
    assert.equal(isGitIgnored(root, 'docs/.insrc/x'), false);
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
    assert.equal(exclude.split('\n').filter((l) => l.trim() === '/.insrc/chat-sessions/').length, 1, 'added exactly once');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('ensureGitInfoExclude walks up: a workspace on a repo SUBDIRECTORY gets the subdir-anchored pattern at the repo root', () => {
  const root = tempRepo();
  try {
    const sub = join(root, 'packages', 'sub');
    mkdirSync(sub, { recursive: true });
    ensureGitInfoExclude(sub);
    const exclude = readFileSync(join(root, '.git', 'info', 'exclude'), 'utf8');
    assert.ok(exclude.split('\n').includes('/packages/sub/.insrc/chat-sessions/'), 'anchored at the repo root for the subdir workspace');
    assert.equal(isGitIgnored(root, 'packages/sub/.insrc/chat-sessions/x.head.json'), true, 'effective for the subdir path');
    assert.equal(isGitIgnored(root, '.insrc/chat-sessions/x.head.json'), false, 'the repo-root chat dir is NOT covered by the subdir pattern');
    assert.equal(existsSync(join(sub, '.git')), false, 'no .git created in the subdir');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('ensureGitInfoExclude follows a worktree gitdir file + RELATIVE commondir', () => {
  const root = tempProject();
  const common = mkdtempSync(join(tmpdir(), 'insrc-common-'));
  const worktreeGit = mkdtempSync(join(tmpdir(), 'insrc-wt-'));
  try {
    writeFileSync(join(root, '.git'), `gitdir: ${worktreeGit}\n`);
    writeFileSync(join(worktreeGit, 'commondir'), join('..', common.split('/').pop()!));
    ensureGitInfoExclude(root);
    assert.ok(existsSync(join(common, 'info', 'exclude')), 'exclude written into the common dir');
    assert.ok(readFileSync(join(common, 'info', 'exclude'), 'utf8').includes('/.insrc/chat-sessions/'));
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(common, { recursive: true, force: true });
    rmSync(worktreeGit, { recursive: true, force: true });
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
  // Fake fs with no .git anywhere (a real temp dir under /tmp could sit inside some ancestor repo).
  const nowhere: ProjectLocalFs = {
    statSync: () => undefined,
    readFileSync: () => { throw new Error('none'); },
    mkdirSync: () => { throw new Error('must not be called'); },
    appendFileSync: () => { throw new Error('must not be called'); },
    existsSync: () => false,
  };
  const warnings: string[] = [];
  assert.equal(ensureGitInfoExclude('/any/where', nowhere, (m) => warnings.push(m)), false, 'outside a repo no rule can be verified -> false');
  assert.equal(warnings.length, 0, 'no warning, no write outside a repo');
});

test('resolveProjectSessionsRoot: project-local path when git verifiably ignores it', () => {
  const root = tempRepo();
  try {
    const got = resolveProjectSessionsRoot(root, '/fallback/private');
    assert.equal(got, projectChatSessionsRoot(root));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('resolveProjectSessionsRoot: a tracked .gitignore negation that overrides info/exclude falls back to the private root', () => {
  const root = tempRepo();
  try {
    writeFileSync(join(root, '.gitignore'), '!.insrc/chat-sessions/\n'); // .gitignore outranks info/exclude
    git(root, ['add', '.gitignore']);
    git(root, ['commit', '-qm', 'negation']);
    const warnings: string[] = [];
    const got = resolveProjectSessionsRoot(root, '/fallback/private', undefined, undefined, (m) => warnings.push(m));
    assert.equal(isGitIgnored(root, '.insrc/chat-sessions/x'), false, 'fixture: the negation really un-ignores the path');
    assert.equal(got, '/fallback/private', 'falls back to the approved private location');
    assert.equal(warnings.length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('resolveProjectSessionsRoot: a head-only ignore leaves transcripts stageable -> private fallback', () => {
  const root = tempRepo();
  try {
    // .gitignore outranks info/exclude: unignore the dir, re-ignore ONLY the head files.
    writeFileSync(join(root, '.gitignore'), '!/.insrc/chat-sessions/\n/.insrc/chat-sessions/*.head.json\n');
    git(root, ['add', '.gitignore']);
    git(root, ['commit', '-qm', 'head-only']);
    // Fixture sanity: the head probe IS ignored, the rows probe is NOT (transcripts stageable).
    assert.equal(isGitIgnored(root, '.insrc/chat-sessions/probe.head.json'), true, 'head probe ignored');
    assert.equal(isGitIgnored(root, '.insrc/chat-sessions/probe.rows.ndjson'), false, 'rows transcripts stageable');
    const warnings: string[] = [];
    const got = resolveProjectSessionsRoot(root, '/fallback/private', undefined, undefined, (m) => warnings.push(m));
    assert.equal(got, '/fallback/private', 'both file kinds must be ignored; otherwise the private fallback');
    assert.equal(warnings.length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('resolveProjectSessionsRoot: an unignored HEAD temp file (the writeWhole rename source) is stageable -> private fallback', () => {
  const root = tempRepo();
  try {
    // Unignore the dir, re-ignore every real file kind EXCEPT the head temp-write file.
    writeFileSync(join(root, '.gitignore'),
      '!/.insrc/chat-sessions/\n/.insrc/chat-sessions/*.head.json\n/.insrc/chat-sessions/*.rows.ndjson\n/.insrc/chat-sessions/*.rows.ndjson.*.tmp\n/.insrc/chat-sessions/*.rows.previous.ndjson\n/.insrc/chat-sessions/*.rows.previous.ndjson.*.tmp\n');
    git(root, ['add', '.gitignore']);
    git(root, ['commit', '-qm', 'head-tmp-exception']);
    assert.equal(isGitIgnored(root, '.insrc/chat-sessions/probe.head.json.0.1.tmp'), false, 'fixture: the head temp probe is NOT ignored');
    assert.equal(isGitIgnored(root, '.insrc/chat-sessions/probe.rows.ndjson.0.1.tmp'), true, 'fixture: the rows temp probe IS ignored');
    const warnings: string[] = [];
    const got = resolveProjectSessionsRoot(root, '/fallback/private', undefined, undefined, (m) => warnings.push(m));
    assert.equal(got, '/fallback/private', 'temp write files count too: a rename source git can stage means unsafe');
    assert.ok(warnings.some((w) => /probe-[0-9a-f]+\.head\.json\.\d+\.tmp/.test(w)), 'the failing (randomly-named) head-temp probe is named');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a stageable replay recovery file refuses project-local writes', () => {
  const root = tempRepo();
  try {
    writeFileSync(join(root, '.gitignore'),
      '!/.insrc/chat-sessions/\n/.insrc/chat-sessions/*\n!/.insrc/chat-sessions/*.rows.previous.ndjson\n');
    const warnings: string[] = [];
    assert.equal(resolveProjectSessionsRoot(root, '/fallback/private', undefined, undefined, (m) => warnings.push(m)), '/fallback/private');
    assert.ok(warnings.some((w) => w.includes('.rows.previous.ndjson')));
    assert.equal(areSessionFilesIgnored(root, 'existing-session'), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a filename-specific gitignore exception evades the random probes but is caught by the write-time guard on the REAL names', () => {
  const root = tempRepo();
  try {
    // Unignore the dir, ignore everything in it, then re-allow ONE specific transcript name —
    // the random dir-level probes stay ignored, so activation-time verification passes...
    writeFileSync(join(root, '.gitignore'), '!/.insrc/chat-sessions/\n/.insrc/chat-sessions/*\n!/.insrc/chat-sessions/live.rows.ndjson\n');
    git(root, ['add', '.gitignore']);
    git(root, ['commit', '-qm', 'one-name-exception']);
    const got = resolveProjectSessionsRoot(root, '/fallback/private');
    assert.equal(got, projectChatSessionsRoot(root), 'dir-level verification passes: no probe is stageable, nothing is tracked');
    // ...but the write-time guard checks the ACTUAL names of the session being written:
    assert.equal(areSessionFilesIgnored(root, 'live'), false, 'live.rows.ndjson is stageable: the write of session "live" is refused');
    assert.equal(areSessionFilesIgnored(root, 'other'), true, 'every other session name is fully ignored');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('resolveProjectSessionsRoot: a root with ALREADY-TRACKED transcripts is unsafe -> private fallback', () => {
  const root = tempRepo();
  try {
    // Commit a session file into the chat-sessions dir (force-add past the ignore rule).
    const dir = join(root, '.insrc', 'chat-sessions');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'abc.rows.ndjson'), '{"role":"user","text":"hi","at":"x"}\n');
    git(root, ['add', '-f', '.insrc/chat-sessions/abc.rows.ndjson']);
    git(root, ['commit', '-qm', 'tracked transcript']);
    ensureGitInfoExclude(root); // write the exclude rule first
    // The probes pass (new files would be ignored)...
    assert.equal(isGitIgnored(root, '.insrc/chat-sessions/probe.rows.ndjson'), true);
    // ...but the tracked file keeps the root unsafe: ignore rules never untrack.
    const warnings: string[] = [];
    const got = resolveProjectSessionsRoot(root, '/fallback/private', undefined, undefined, (m) => warnings.push(m));
    assert.equal(got, '/fallback/private', 'already-tracked transcripts force the private fallback');
    assert.ok(warnings.some((w) => w.includes('git-tracked')), 'the reason is reported');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('resolveProjectSessionsRoot: when the anchored info/exclude install FAILS, the private fallback is used even though check-ignore probes pass via .gitignore', () => {
  const root = tempRepo();
  try {
    // A tracked .gitignore already covers the path, so the probes pass on its strength...
    writeFileSync(join(root, '.gitignore'), '.insrc/chat-sessions/\n');
    git(root, ['add', '.gitignore']);
    git(root, ['commit', '-qm', 'gitignore']);
    assert.equal(isGitIgnored(root, '.insrc/chat-sessions/probe.head.json'), true, 'probes pass via .gitignore');
    // ...but the exclude install fails (failing append):
    const failingFs: ProjectLocalFs = {
      statSync: (p) => { try { return statSync(p); } catch { return undefined; } },
      readFileSync: (p) => readFileSync(p, 'utf8'),
      mkdirSync: (p) => mkdirSync(p, { recursive: true }),
      appendFileSync: () => { throw new Error('EACCES'); },
      existsSync: (p) => existsSync(p),
    };
    const warnings: string[] = [];
    const got = resolveProjectSessionsRoot(root, '/fallback/private', failingFs, undefined, (m) => warnings.push(m));
    assert.equal(got, '/fallback/private', 'the anchored info/exclude rule is REQUIRED — a .gitignore pass alone is not enough');
    assert.ok(warnings.some((w) => w.includes('anchored chat-sessions rule')), 'the reason is reported');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('isLocalRootContractHeld: re-checked per write — false the moment the anchored rule is removed or a transcript becomes tracked (no 30 s cache lag)', () => {
  const root = tempRepo();
  try {
    resolveProjectSessionsRoot(root, '/fallback/private'); // installs the anchored rule
    assert.equal(isLocalRootContractHeld(root), true, 'contract holds while the rule is present and nothing is tracked');
    // The rule is removed mid-window (.git/info/exclude edited by hand):
    writeFileSync(join(root, '.git', 'info', 'exclude'), '# comment\n');
    assert.equal(isLocalRootContractHeld(root), false, 'anchored rule gone -> contract broken IMMEDIATELY, not after the throttled window');
    // Restore, then a transcript becomes git-tracked under the root:
    ensureGitInfoExclude(root);
    assert.equal(isLocalRootContractHeld(root), true);
    mkdirSync(join(root, '.insrc', 'chat-sessions'), { recursive: true });
    writeFileSync(join(root, '.insrc', 'chat-sessions', 'abc.rows.ndjson'), '{}\n');
    git(root, ['add', '-f', '.insrc/chat-sessions/abc.rows.ndjson']);
    assert.equal(isLocalRootContractHeld(root), false, 'a tracked transcript under the root breaks the contract immediately (ignore rules never untrack)');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('resolveProjectSessionsRoot: outside a git repo the PRIVATE FALLBACK is used (the exclusion cannot be verified)', () => {
  const nowhere: ProjectLocalFs = {
    statSync: () => undefined,
    readFileSync: () => { throw new Error('none'); },
    mkdirSync: () => {},
    appendFileSync: () => {},
    existsSync: () => false,
  };
  const warnings: string[] = [];
  assert.equal(resolveProjectSessionsRoot('/any/where', '/fallback/private', nowhere, undefined, (m) => warnings.push(m)), '/fallback/private', 'no repo -> no verifiable ignore rule -> fallback');
  assert.ok(warnings.some((w) => w.includes('no git repository')), 'the reason is reported');
  // And the per-session write guard fails closed too: nothing is verifiably ignored outside a repo.
  assert.equal(areSessionFilesIgnored('/any/where', 's1', nowhere), false, 'outside a repo a session write is NOT verifiably ignored -> refused -> fallback');
});

test('known session ids: a FAILED append marks the registry unhealthy (the durable record must not be trusted while incomplete)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-known-'));
  try {
    const file = join(dir, 'sub', 'ids.txt');
    const a = createKnownSessionIds(file);
    a.note('s-1');
    assert.equal(a.healthy(), true);
    // Make the append fail: replace the file path's parent with a FILE so mkdirSync/append fails.
    const blocker = join(dir, 'blocked');
    writeFileSync(blocker, 'x');
    const b = createKnownSessionIds(join(blocker, 'ids.txt'), undefined, () => {});
    b.note('s-9');
    assert.equal(b.healthy(), false, 'a failed append marks the registry unhealthy');
    void b.ids(); // ids() re-reads the file — health must STAY false while the append is outstanding
    assert.equal(b.healthy(), false, 'a re-read does not restore health while the durable append failed');
    assert.ok(b.ids().has('s-9'), 'the id is still cached for this process (keep-set over-retention)');
    assert.equal(b.has('s-9'), false, 'but has() is false: a failed append is NOT durable evidence');
    assert.deepEqual([...b.persistedIds()], [], 'persistedIds() excludes the failed append — an eviction guard consulting it refuses');
    assert.equal(a.has('s-1'), true, 'a successful append is durable');
    // A healthy read restores health.
    const c = createKnownSessionIds(file);
    assert.equal(c.healthy(), true);
    assert.ok(c.ids().has('s-1'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('known session ids: one failed append is NOT masked by a later successful one (per-id tracking)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-known-'));
  try {
    const file = join(dir, 'ids.txt');
    let failAppends = false;
    const fs: ProjectLocalFs = {
      statSync: () => undefined,
      readFileSync: (p) => readFileSync(p, 'utf8'),
      mkdirSync: (p) => mkdirSync(p, { recursive: true }),
      appendFileSync: (p, d) => { if (failAppends) throw new Error('EACCES'); appendFileSync(p, d); },
      existsSync: (p) => existsSync(p),
    };
    const r = createKnownSessionIds(file, fs, () => {});
    r.note('a');
    assert.equal(r.healthy(), true);
    failAppends = true;
    r.note('b'); // fails — outstanding
    failAppends = false;
    r.note('c'); // succeeds — must NOT clear b
    assert.equal(r.healthy(), false, 'the failed append of b keeps the registry unhealthy');
    assert.ok(r.ids().has('b'), 'the failed id is still in the cached ids()');
    assert.equal(r.has('b'), false, 'but has() is false until the append is durably persisted — this is what blocks an eviction whose record failed');
    assert.deepEqual([...r.persistedIds()].sort(), ['a', 'c'], 'persistedIds() holds only the durable ids');
    r.note('b'); // retry succeeds durably
    assert.equal(r.healthy(), true, 'once every failed append is durably persisted, health is restored');
    assert.equal(r.has('b'), true, 'the retried append is now durable evidence');
  } finally {
    rmSync(dir, { recursive: true, force: true });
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
    assert.equal(a.healthy(), true);
    // Another "window" (a new instance) sees the ids another project noted.
    const b = createKnownSessionIds(file);
    b.note('s-3');
    assert.deepEqual([...b.ids()].sort(), ['s-1', 's-2', 's-3']);
    assert.equal(readFileSync(file, 'utf8'), 's-1\ns-2\ns-3\n', 'existing lines preserved, never rewritten');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** A fake fs whose append fails until `failAppends` is cleared — the one-time write failure. */
function flakyFs(file: string, state: { failAppends: boolean }): ProjectLocalFs {
  return {
    statSync: () => undefined,
    readFileSync: () => { throw new Error('no file'); },
    mkdirSync: (p) => mkdirSync(p, { recursive: true }),
    appendFileSync: (p, data) => {
      if (state.failAppends) throw new Error('disk full');
      writeFileSync(p, data); // the real file, so a second instance can read it back
      void file;
    },
    existsSync: (p) => existsSync(p),
  };
}

test('known session ids: a FAILED append is retried on the next note, not skipped', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-known-'));
  try {
    const file = join(dir, 'sub', 'chat-known-ids.txt'); // parent missing on purpose
    const state = { failAppends: true };
    const warnings: string[] = [];
    const a = createKnownSessionIds(file, flakyFs(file, state), (m) => warnings.push(m));
    a.note('s-1'); // append fails (parent missing + flaky)
    assert.equal(warnings.length, 1);
    assert.deepEqual([...a.ids()], ['s-1'], 'still known in-process');
    // Next save retries the append (parent is created), and it succeeds.
    state.failAppends = false;
    a.note('s-1');
    assert.equal(warnings.length, 1, 'no new warning: the retry succeeded');
    // A second instance (another window) can now see it — the sweep keep-set is complete.
    const b = createKnownSessionIds(file);
    assert.ok(b.ids().has('s-1'), 'persisted and visible to other windows');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('known session ids: ids() re-reads the file, so another window\'s LATER note is visible without a restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-known-'));
  try {
    const file = join(dir, 'chat-known-ids.txt');
    const a = createKnownSessionIds(file);
    a.note('s-1');
    assert.deepEqual([...a.ids()], ['s-1']);
    // Another window starts and notes a new id AFTER this instance was created.
    const b = createKnownSessionIds(file);
    b.note('s-2');
    assert.ok(a.ids().has('s-2'), 'the running instance sees the other window\'s registration');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('known session ids: a failed FRESH read marks unhealthy but keeps previously discovered ids cached', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-known-'));
  try {
    const file = join(dir, 'chat-known-ids.txt');
    const state = { failReads: false };
    const fs: ProjectLocalFs = {
      statSync: () => undefined,
      readFileSync: (p) => {
        if (state.failReads) throw new Error('EIO');
        return readFileSync(p, 'utf8');
      },
      mkdirSync: (p) => mkdirSync(p, { recursive: true }),
      appendFileSync: (p, d) => appendFileSync(p, d),
      existsSync: (p) => existsSync(p),
    };
    const warnings: string[] = [];
    const a = createKnownSessionIds(file, fs, (m) => warnings.push(m));
    a.note('s-1');
    const b = createKnownSessionIds(file); // another window
    b.note('s-2');
    assert.ok(a.ids().has('s-2'), 'fresh read sees the other window');
    assert.equal(a.healthy(), true);
    // Now reads start failing: discovered ids stay cached, health flips to unhealthy.
    state.failReads = true;
    const ids = a.ids();
    assert.ok(ids.has('s-1') && ids.has('s-2'), 'cached ids survive the failed read');
    assert.equal(a.healthy(), false, 'a failed read disables destructive decisions');
    // And a successful read restores health.
    state.failReads = false;
    a.ids();
    assert.equal(a.healthy(), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('known session ids: an unreadable registry at startup is unhealthy (keep a partial keep-set out of sweeps)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-known-'));
  try {
    const file = join(dir, 'chat-known-ids.txt');
    writeFileSync(file, 's-1\n');
    const badFs: ProjectLocalFs = {
      statSync: () => ({ isDirectory: () => false, isFile: () => true }),
      readFileSync: () => { throw new Error('EIO'); },
      mkdirSync: () => {},
      appendFileSync: () => {},
      existsSync: () => true,
    };
    const warnings: string[] = [];
    const k = createKnownSessionIds(file, badFs, (m) => warnings.push(m));
    assert.equal(k.healthy(), false, 'read failure marked unhealthy');
    assert.equal(k.ids().size, 0, 'partial (empty) id set');
    assert.equal(warnings.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('known session ids: a missing file starts empty and healthy, and a note failure only warns', () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-known-'));
  try {
    const missing = join(dir, 'nope.txt');
    const warnings: string[] = [];
    const k = createKnownSessionIds(missing, undefined, (m) => warnings.push(m));
    assert.equal(k.ids().size, 0);
    assert.equal(k.healthy(), true);
    k.note('s-1');
    assert.ok(existsSync(missing), 'the file is created on the first note');
    assert.equal(warnings.length, 0);
    // An unwritable location degrades to a warning, not a crash: a FILE blocks the parent mkdir.
    writeFileSync(join(dir, 'blocker'), '');
    const bad = createKnownSessionIds(join(dir, 'blocker', 'x.txt'), undefined, (m) => warnings.push(m));
    bad.note('s-9');
    assert.equal(warnings.length, 1);
    assert.deepEqual([...bad.ids()], ['s-9'], 'the id is still known in-process');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

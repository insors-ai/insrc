/**
 * Story E20261013b2e8109f:S001 / t2 — the git baseline against REAL git, in temporary
 * repositories the test makes and removes. Skipped when git is not installed.
 *
 * Run: npx tsx --test vscode-plugin/src/chat/__tests__/git-baseline.integration.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parsePatch } from '../diff-sections.js';
import { HAS_GIT, baselineFor, git } from './real-git.js';

const LINES = Array.from({ length: 20 }, (_, i) => `l${i + 1}`).join('\n') + '\n';

/** A repository with a `pkg` subfolder: tracked, untracked and ignored files, and one outside pkg. */
function seed(root: string): void {
  mkdirSync(join(root, 'pkg', 'src'), { recursive: true });
  writeFileSync(join(root, 'pkg', 'src', 'a.txt'), LINES);
  writeFileSync(join(root, 'pkg', 'gone.txt'), 'bye\n');
  writeFileSync(join(root, '.gitignore'), 'ig\n');
  writeFileSync(join(root, 'outside.txt'), 'out\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'init');
  writeFileSync(join(root, 'pkg', 'untracked-before.txt'), 'scratch\n');
  writeFileSync(join(root, 'pkg', 'ig'), 'secret\n');
  writeFileSync(join(root, 'outside.txt'), 'out\nmodified before the turn\n');
}

/** What a turn does: two edits of one file, a new file, a changed untracked file, a deletion, a binary, an ignored and an outside change. */
function turn(root: string): void {
  const pkg = join(root, 'pkg');
  writeFileSync(join(pkg, 'src', 'a.txt'), LINES.replace('l2\n', 'L2 changed\n').replace('l18\n', 'L18 changed\n'));
  writeFileSync(join(pkg, 'src', 'new file.txt'), 'new\n');
  writeFileSync(join(pkg, 'untracked-before.txt'), 'scratch\nmore\n');
  unlinkSync(join(pkg, 'gone.txt'));
  writeFileSync(join(pkg, 'bin.dat'), Buffer.from([0, 1, 2, 3]));
  writeFileSync(join(pkg, 'ig'), 'secret\nchanged\n');
  writeFileSync(join(root, 'outside.txt'), 'out\nmodified before the turn\nand in it\n');
}

async function check(root: string, tmp: string): Promise<void> {
  const pkg = join(root, 'pkg');
  const statusBefore = git(root, 'status', '--porcelain');
  const indexPath = git(root, 'rev-parse', '--path-format=absolute', '--git-path', 'index').trim();
  const indexBefore = readFileSync(indexPath);

  const baseline = baselineFor(pkg, tmp);
  assert.equal(await baseline.available(pkg), true);
  const handle = await baseline.snapshot(pkg);
  assert.match(handle.ref, /^[0-9a-f]{40,64}$/);
  assert.equal(await baseline.changes(handle), '', 'nothing changed yet');

  turn(root);
  const patch = await baseline.changes(handle);
  assert.ok(patch !== undefined && patch !== '');
  const sections = parsePatch(patch);
  assert.deepEqual(
    sections.map((s) => [s.path, s.fileState ?? '', s.binary === true, s.oldStart, s.added, s.removed]).sort(),
    [
      ['bin.dat', 'new', true, 0, 0, 0],
      ['gone.txt', 'deleted', false, 1, 0, 1],
      ['src/a.txt', '', false, 1, 1, 1],
      ['src/a.txt', '', false, 15, 1, 1],
      ['src/new file.txt', 'new', false, 0, 1, 0],
      // only the turn's change of a file that was untracked at the start
      ['untracked-before.txt', '', false, 1, 1, 0],
    ].sort(),
  );
  // Nothing for the ignored file, and nothing outside the folder the diff ran in.
  assert.ok(!patch.includes('secret') && !patch.includes('outside.txt'));

  // read gives the start content from the tree id, from a subfolder, tracked or not.
  assert.equal(await baseline.read(handle, join(pkg, 'src', 'a.txt')), LINES);
  assert.equal(await baseline.read(handle, 'untracked-before.txt'), 'scratch\n');
  assert.equal(await baseline.read(handle, 'gone.txt'), 'bye\n');
  assert.equal(await baseline.read(handle, 'src/new file.txt'), undefined);

  // The user's own index and status are what they were before the snapshot, apart from the turn's own changes.
  assert.deepEqual(readFileSync(indexPath), indexBefore, 'the index file is untouched');
  const statusAfter = git(root, 'status', '--porcelain');
  for (const line of statusBefore.split('\n').filter((l) => l !== '')) assert.ok(statusAfter.includes(line), line);
  assert.equal(git(root, 'diff', '--cached', '--name-only'), '', 'nothing was staged');

  await baseline.release(handle);
  assert.throws(() => readFileSync(handle.index!), /ENOENT/);
}

test('git-baseline (real git): tracked, untracked, new, deleted, binary and ignored files in a subfolder give the expected sections, read returns start content from the tree id, and the index and status are unchanged', { skip: !HAS_GIT }, async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'insrc-gitbase-'));
  try {
    // A plain repository.
    const plain = join(tmp, 'plain');
    mkdirSync(plain);
    git(plain, 'init', '-q');
    seed(plain);
    await check(plain, tmp);

    // A repository with a split index.
    const split = join(tmp, 'split');
    mkdirSync(split);
    git(split, 'init', '-q');
    git(split, 'config', 'core.splitIndex', 'true');
    seed(split);
    await check(split, tmp);

    // A linked worktree: its index is not at <worktree>/.git/index.
    const main = join(tmp, 'main');
    mkdirSync(main);
    git(main, 'init', '-q');
    writeFileSync(join(main, 'seed.txt'), 'seed\n');
    git(main, 'add', '-A');
    git(main, 'commit', '-q', '-m', 'seed');
    const linked = join(tmp, 'linked');
    git(main, 'worktree', 'add', '-q', '-b', 'wt', linked);
    seed(linked);
    await check(linked, tmp);

    // A repository with no commit and no index file yet.
    const fresh = join(tmp, 'fresh');
    mkdirSync(join(fresh, 'pkg'), { recursive: true });
    git(fresh, 'init', '-q');
    writeFileSync(join(fresh, 'pkg', 'only.txt'), 'one\n');
    const b = baselineFor(join(fresh, 'pkg'), tmp);
    const h = await b.snapshot(join(fresh, 'pkg'));
    writeFileSync(join(fresh, 'pkg', 'only.txt'), 'one\ntwo\n');
    assert.deepEqual(parsePatch((await b.changes(h))!).map((s) => [s.path, s.added]), [['only.txt', 1]]);
    await b.release(h);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('git-baseline (real git): both ids recorded on a changed file can be read from git after the turn', { skip: !HAS_GIT }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'blob-ids-'));
  try {
    git(root, 'init', '-q');
    git(root, 'config', 'user.email', 'a@b.c');
    git(root, 'config', 'user.name', 'a');
    writeFileSync(join(root, 'f.txt'), 'before\n');
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'init');
    const baseline = baselineFor(root, root);
    const handle = await baseline.snapshot(root);
    writeFileSync(join(root, 'f.txt'), 'after\n');
    writeFileSync(join(root, 'fresh.txt'), 'fresh\n');
    const sections = parsePatch((await baseline.changes(handle))!);
    const f = sections.find((s) => s.path === 'f.txt')!;
    assert.match(f.oldBlob!, /^[0-9a-f]{40,64}$/);
    assert.equal(git(root, 'cat-file', 'blob', f.oldBlob!), 'before\n');
    assert.equal(git(root, 'cat-file', 'blob', f.newBlob!), 'after\n');
    assert.ok(f.fileDiffBytes! > 0);
    const fresh = sections.find((s) => s.path === 'fresh.txt')!;
    assert.equal(fresh.oldBlob, undefined);
    assert.equal(git(root, 'cat-file', 'blob', fresh.newBlob!), 'fresh\n');
    await baseline.release(handle);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('git-baseline (real git): a file whose patch passes what one call of git may print stands as its counts and ids, and the other files still show their sections', { skip: !HAS_GIT }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'blob-over-'));
  try {
    git(root, 'init', '-q');
    const many = (tag: string): string => Array.from({ length: 5000 }, (_, i) => `${tag} ${i}\n`).join('');
    writeFileSync(join(root, 'huge.txt'), many('before'));
    writeFileSync(join(root, 'small.txt'), 'one\n');
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'init');
    const baseline = baselineFor(root, root, 20 * 1024); // git may print 20 KB per call here
    const handle = await baseline.snapshot(root);
    writeFileSync(join(root, 'huge.txt'), many('after'));
    writeFileSync(join(root, 'small.txt'), 'two\n');
    const sections = parsePatch((await baseline.changes(handle))!);
    const small = sections.find((s) => s.path === 'small.txt')!;
    assert.deepEqual(small.lines, ['-one', '+two']);
    const huge = sections.find((s) => s.path === 'huge.txt')!;
    assert.deepEqual([huge.added, huge.removed, huge.lines.length], [5000, 5000, 0]);
    assert.equal(git(root, 'cat-file', 'blob', huge.oldBlob!).slice(0, 8), 'before 0');
    assert.equal(git(root, 'cat-file', 'blob', huge.newBlob!).slice(0, 7), 'after 0');
    assert.ok(huge.fileDiffBytes! >= 64 * 1024 * 1024);
    await baseline.release(handle);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

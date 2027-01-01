/**
 * Story E20260925edb76e2e:S006 — the git-backed WorkspaceBaseline seam (vscode-free).
 * Story E20261013b2e8109f:S001 — the baseline is a git TREE of the working tree.
 *
 * Captures the working tree as it is when a turn starts, so the EditGovernor can show what the
 * turn changed and revert a rejected edit to its true pre-turn content. The snapshot is written
 * through a PRIVATE COPY of the repository's index (GIT_INDEX_FILE): `git add -A` then
 * `git write-tree` against the copy give a tree that holds tracked AND untracked files, leaves
 * out what git ignores, and never writes the user's own index. A later check writes a second tree
 * the same way and diffs the two, so one comparison covers every kind of change.
 *
 * Two subtleties:
 *   1. `git rev-parse --git-path index` prints the index path relative to the directory git ran
 *      in (the `-C` cwd), so it is resolved against cwd before the copy. In a linked worktree or
 *      with a split index the path is still the right one to copy.
 *   2. `git show <tree>:<path>` resolves <path> relative to the tree's root. We prefix `./` so it
 *      is cwd-relative — correct when the VS Code workspace folder is a subdirectory of the repo.
 * All git/fs access is injected, so the logic is unit-testable with fakes.
 */
import type { WorkspaceBaseline, BaselineHandle } from './edit-governor.js';

export interface GitBaselineDeps {
  /** Run `git -C cwd <args>` with `env` added to the environment; resolves { ok, stdout } and NEVER rejects. */
  runGit: (cwd: string, args: string[], env?: Record<string, string>) => Promise<{ ok: boolean; stdout: string }>;
  /** The workspace root (also the `git -C` dir). */
  cwd: () => string;
  /** Join the workspace root + a cwd-relative path into an absolute fs path. */
  toAbs: (cwd: string, rel: string) => string;
  /** Normalize an incoming edit path to a cwd-relative, forward-slash git path. */
  toRel: (cwd: string, path: string) => string;
  /** A fresh absolute path in the system temporary directory for one turn's private index. */
  tempIndexPath: () => string;
  /** Copy a file; false when the source does not exist or cannot be read. */
  copyFile: (from: string, to: string) => Promise<boolean>;
  /** Remove a file; a missing file is not an error. */
  removeFile: (path: string) => Promise<void>;
}

/** The arguments of the diff between two trees: plain, with fixed prefixes, cwd-relative. */
export const DIFF_ARGS: readonly string[] = [
  '-c', 'core.quotepath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '--full-index', '-U3',
  '--src-prefix=a/', '--dst-prefix=b/', '--relative',
];

/**
 * What git's output may hold in one call (the host's limit); a patch that would pass it is read file by
 * file instead, and a file whose own patch passes it is described by a line of ours (see parsePatch).
 */
export const PATCH_LIMIT_BYTES = 64 * 1024 * 1024;
/** The header line that stands for a file whose patch is too large to read: its counts, as git's --numstat gives them. */
/** A patch this small is kept even when the patches before it used up the limit. */
export const SMALL_PATCH_BYTES = 1024 * 1024;
export const OVERSIZE_LINE = 'insrc-oversize';

const NUL = String.fromCharCode(0);

export function createGitBaseline(deps: GitBaselineDeps): WorkspaceBaseline {
  /** The working tree as a tree id, written through the private index; undefined when write-tree fails. */
  const writeTree = async (cwd: string, index: string): Promise<string | undefined> => {
    const env = { GIT_INDEX_FILE: index };
    // A file git cannot read fails `add`; the rest is still added, and only write-tree decides.
    await deps.runGit(cwd, ['add', '-A', '--ignore-errors'], env);
    const tree = await deps.runGit(cwd, ['write-tree'], env);
    const id = tree.stdout.trim();
    return tree.ok && id !== '' ? id : undefined;
  };

  /** The patch read file by file; a file whose patch cannot be read stands as a line of ours. Undefined when even the file list cannot be read. */
  const bySize = async (cwd: string, from: string, to: string): Promise<string | undefined> => {
    const base = ['-c', 'core.quotepath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '--full-index', '--no-abbrev', '--relative', '-z'];
    const raw = await deps.runGit(cwd, [...base, '--raw', from, to]);
    const counts = await deps.runGit(cwd, [...base, '--numstat', from, to]);
    if (!raw.ok || !counts.ok) return undefined;
    // ":<old mode> <new mode> <old id> <new id> <status>", NUL, path, NUL
    const files: Array<{ path: string; oldId: string; newId: string; mode: string }> = [];
    const parts = raw.stdout.split(NUL);
    for (let k = 0; k + 1 < parts.length; k += 2) {
      const m = /^:(\d+) (\d+) ([0-9a-f]+) ([0-9a-f]+) /.exec(parts[k]!);
      if (m !== null) files.push({ path: parts[k + 1]!, oldId: m[3]!, newId: m[4]!, mode: m[2] === '000000' ? m[1]! : m[2]! });
    }
    // "<added>\t<removed>\t<path>", NUL
    const numbers = new Map<string, { added: string; removed: string }>();
    for (const entry of counts.stdout.split(NUL)) {
      const m = /^(\d+|-)\t(\d+|-)\t(.*)$/s.exec(entry);
      if (m !== null) numbers.set(m[3]!, { added: m[1]!, removed: m[2]! });
    }
    // What is kept: patches up to PATCH_LIMIT_BYTES in all, and besides them, small ones up to as much again, so a
    // few large files never turn the small files after them into counts.
    let budget = PATCH_LIMIT_BYTES;
    let smallBudget = PATCH_LIMIT_BYTES;
    let out = '';
    for (const file of files) {
      const one = await deps.runGit(cwd, [...DIFF_ARGS, from, to, '--', file.path]);
      if (one.ok) {
        const size = one.stdout.length;
        if (size <= budget) {
          out += one.stdout;
          budget -= size;
          continue;
        }
        if (size <= SMALL_PATCH_BYTES && size <= smallBudget) {
          out += one.stdout;
          smallBudget -= size;
          continue;
        }
      }
      const zero = '0'.repeat(file.oldId.length);
      const known = one?.ok === true ? Buffer.byteLength(one.stdout, 'utf8') : undefined;
      const n = numbers.get(file.path);
      const mode = file.mode === '000000' ? '100644' : file.mode;
      out += `diff --git a/${file.path} b/${file.path}\n${file.oldId === zero ? `new file mode ${mode}\n` : file.newId === zero ? `deleted file mode ${mode}\n` : ''}index ${file.oldId}..${file.newId} ${mode}\n${OVERSIZE_LINE} ${n?.added ?? '0'} ${n?.removed ?? '0'}${known !== undefined ? ` ${known}` : ''}\n`;
    }
    return out;
  };

  return {
    available: async (cwd) => (await deps.runGit(cwd, ['rev-parse', '--is-inside-work-tree'])).ok,

    snapshot: async (cwd): Promise<BaselineHandle> => {
      const index = deps.tempIndexPath();
      const where = await deps.runGit(cwd, ['rev-parse', '--git-path', 'index']);
      const printed = where.stdout.trim();
      // No index yet (a repository with nothing staged or committed): git starts the private one empty.
      if (where.ok && printed !== '') await deps.copyFile(deps.toAbs(cwd, printed), index);
      const ref = await writeTree(cwd, index);
      if (ref === undefined) {
        await deps.removeFile(index).catch(() => {});
        throw new Error('git write-tree failed');
      }
      return { ref, index };
    },

    changes: async (handle) => {
      if (handle.index === undefined) return undefined;
      const cwd = deps.cwd();
      const now = await writeTree(cwd, handle.index);
      if (now === undefined) return undefined;
      if (now === handle.ref) return '';
      const diff = await deps.runGit(cwd, [...DIFF_ARGS, handle.ref, now]);
      if (diff.ok) return diff.stdout;
      // Perhaps git printed more than one call may hold: read it file by file.
      return bySize(cwd, handle.ref, now);
    },

    read: async (handle, path) => {
      const cwd = deps.cwd();
      const rel = deps.toRel(cwd, path);
      const res = await deps.runGit(cwd, ['show', `${handle.ref}:./${rel}`]);
      // The tree holds every file that existed when the turn started, tracked or not; a path that
      // is not in it is a file the turn created (a reject removes it).
      return res.ok ? res.stdout : undefined;
    },

    release: async (handle) => {
      if (handle.index === undefined) return;
      await deps.removeFile(handle.index);
      await deps.removeFile(`${handle.index}.lock`);
    },
  };
}

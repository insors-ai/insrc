/**
 * ISSUE-b16c94b48deb035a — the project-local chat-session directory. New chat sessions are kept
 * under `<workspace>/.insrc/chat-sessions` (not the global `~/.insrc/chat-sessions`), and the
 * `.insrc/` folder is excluded through the repo's `.git/info/exclude`, so the project working
 * tree stays clean without touching a tracked `.gitignore`. vscode-free and fs-injectable so the
 * tests can drive it with the node fs against temp dirs.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export interface ProjectLocalFs {
  statSync(path: string): { isDirectory(): boolean; isFile(): boolean } | undefined;
  readFileSync(path: string, encoding: 'utf8'): string;
  mkdirSync(path: string, options: { recursive: boolean }): void;
  appendFileSync(path: string, data: string, encoding: 'utf8'): void;
  existsSync(path: string): boolean;
}

const nodeFs: ProjectLocalFs = {
  statSync: (path) => { try { return statSync(path); } catch { return undefined; } },
  readFileSync,
  mkdirSync,
  appendFileSync,
  existsSync,
};

/** The directory this project's NEW chat sessions are written to. */
export function projectChatSessionsRoot(projectRoot: string): string {
  return join(projectRoot, '.insrc', 'chat-sessions');
}

/** The `.git/info/exclude` line that keeps the project-local `.insrc/` out of the working tree. */
export const PROJECT_LOCAL_EXCLUDE_LINE = '.insrc/';

/**
 * The enclosing git repo root of `start` — the first ancestor (including `start` itself) that
 * carries a `.git` entry — so a workspace opened on a repo SUBDIRECTORY still gets excluded.
 * Undefined outside any git repo.
 */
export function findRepoRoot(start: string, fs: ProjectLocalFs = nodeFs): string | undefined {
  let dir = start;
  for (;;) {
    if (fs.statSync(join(dir, '.git')) !== undefined) return dir;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/**
 * Resolve the git dir of `repoRoot` (a directory that carries `.git`): `.git` as a directory, or a
 * `gitdir: <path>` file (worktrees/submodules), following `commondir` when present. Undefined when
 * the path is not a git repo. Absolute `gitdir:`/`commondir` paths are honoured (via `resolve`,
 * which — unlike `join` — does not nest an absolute path under the base).
 */
export function resolveGitDir(repoRoot: string, fs: ProjectLocalFs = nodeFs): string | undefined {
  const dotGit = join(repoRoot, '.git');
  const st = fs.statSync(dotGit);
  if (st === undefined) return undefined;
  if (st.isDirectory()) return dotGit;
  if (!st.isFile()) return undefined;
  let gitdir: string | undefined;
  try {
    const raw = fs.readFileSync(dotGit, 'utf8').trim();
    if (raw.startsWith('gitdir:')) gitdir = raw.slice('gitdir:'.length).trim();
  } catch {
    return undefined;
  }
  if (gitdir === undefined || gitdir === '') return undefined;
  gitdir = resolve(repoRoot, gitdir);
  // A linked worktree points at its own gitdir; info/exclude lives in the common dir.
  const commonFile = join(gitdir, 'commondir');
  if (fs.existsSync(commonFile)) {
    try {
      const common = fs.readFileSync(commonFile, 'utf8').trim();
      if (common !== '') return resolve(gitdir, common);
    } catch {
      /* fall through to the worktree's own gitdir */
    }
  }
  return gitdir;
}

/**
 * A process-wide, append-only registry of every session id any project-local store has written,
 * kept in ONE global file (`knownIdsFile`, under ~/.insrc). The session heads themselves are
 * project-local and invisible to other windows, but the chat-output / chat-attachments sweeps run
 * against the GLOBAL roots, so their keep-set must name ids from every project — otherwise opening
 * project B would age-sweep project A's retained output. `note(id)` appends once per id per process;
 * the file is only ever appended to, never rewritten, so a concurrent window's append cannot be
 * lost. Never throws: failures are reported through `warn` and degrade to "not noted".
 */
export interface KnownSessionIds {
  /** All ids known so far (file + this process's notes). */
  ids(): ReadonlySet<string>;
  /** Record an id (no-op when already known). */
  note(id: string): void;
}

export function createKnownSessionIds(file: string, fs: ProjectLocalFs = nodeFs, warn: (msg: string) => void = () => {}): KnownSessionIds {
  const known = new Set<string>();
  try {
    if (fs.existsSync(file)) {
      for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        const id = line.trim();
        if (id !== '') known.add(id);
      }
    }
  } catch (e) {
    warn(`could not read the known chat-session ids: ${e instanceof Error ? e.message : String(e)}`);
  }
  return {
    ids: () => new Set(known),
    note(id) {
      if (id === '' || known.has(id)) return;
      known.add(id);
      try {
        fs.appendFileSync(file, `${id}\n`, 'utf8');
      } catch (e) {
        warn(`could not note chat-session id ${id}: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
  };
}

/**
 * Make sure `<projectRoot>/.git/info/exclude` carries the `.insrc/` line, creating the file (and
 * `info/`) when needed. Idempotent; a no-op outside a git repo. Never throws — a failure here must
 * not block activation, it is only reported through `warn`.
 */
export function ensureGitInfoExclude(projectRoot: string, fs: ProjectLocalFs = nodeFs, warn: (msg: string) => void = () => {}): void {
  try {
    // The workspace may be a subdirectory of the repo: walk up to the root that carries .git.
    const repoRoot = findRepoRoot(projectRoot, fs);
    if (repoRoot === undefined) return;
    const gitDir = resolveGitDir(repoRoot, fs);
    if (gitDir === undefined) return;
    const infoDir = join(gitDir, 'info');
    const excludeFile = join(infoDir, 'exclude');
    fs.mkdirSync(infoDir, { recursive: true });
    const current = fs.existsSync(excludeFile) ? fs.readFileSync(excludeFile, 'utf8') : '';
    if (current.split('\n').some((line) => line.trim() === PROJECT_LOCAL_EXCLUDE_LINE)) return;
    const prefix = current === '' || current.endsWith('\n') ? '' : '\n';
    fs.appendFileSync(excludeFile, `${prefix}${PROJECT_LOCAL_EXCLUDE_LINE}\n`, 'utf8');
  } catch (e) {
    warn(`could not add .insrc/ to .git/info/exclude: ${e instanceof Error ? e.message : String(e)}`);
  }
}

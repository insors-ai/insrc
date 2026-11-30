/**
 * ISSUE-b16c94b48deb035a — the project-local chat-session directory. New chat sessions are kept
 * under `<workspace>/.insrc/chat-sessions` (not the global `~/.insrc/chat-sessions`), and the
 * `.insrc/` folder is excluded through the repo's `.git/info/exclude`, so the project working
 * tree stays clean without touching a tracked `.gitignore`. vscode-free and fs-injectable so the
 * tests can drive it with the node fs against temp dirs.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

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
 * Resolve the git dir of `projectRoot`: `.git` as a directory, or a `gitdir: <path>` file
 * (worktrees/submodules), following `commondir` when present. Undefined when not a git repo.
 */
export function resolveGitDir(projectRoot: string, fs: ProjectLocalFs = nodeFs): string | undefined {
  const dotGit = join(projectRoot, '.git');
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
  if (!gitdir.startsWith('/')) gitdir = join(projectRoot, gitdir);
  // A linked worktree points at its own gitdir; info/exclude lives in the common dir.
  const commonFile = join(gitdir, 'commondir');
  if (fs.existsSync(commonFile)) {
    try {
      const common = fs.readFileSync(commonFile, 'utf8').trim();
      if (common !== '') return join(gitdir, common);
    } catch {
      /* fall through to the worktree's own gitdir */
    }
  }
  return gitdir;
}

/**
 * Make sure `<projectRoot>/.git/info/exclude` carries the `.insrc/` line, creating the file (and
 * `info/`) when needed. Idempotent; a no-op outside a git repo. Never throws — a failure here must
 * not block activation, it is only reported through `warn`.
 */
export function ensureGitInfoExclude(projectRoot: string, fs: ProjectLocalFs = nodeFs, warn: (msg: string) => void = () => {}): void {
  try {
    const gitDir = resolveGitDir(projectRoot, fs);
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

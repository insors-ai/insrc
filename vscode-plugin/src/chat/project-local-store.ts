/**
 * ISSUE-b16c94b48deb035a — the project-local chat-session directory. New chat sessions are kept
 * under `<workspace>/.insrc/chat-sessions` (not the global `~/.insrc/chat-sessions`), excluded
 * from git through the ENCLOSING repo's `.git/info/exclude` with an ANCHORED pattern that names
 * only the project-relative chat-session directory — never a bare `.insrc/`, which would also hide
 * tracked workflow artifacts under `.insrc/artifacts/`. The effective rule is verified with real
 * `git check-ignore` before any transcript is written; when exclusion cannot protect the path, the
 * store falls back to the extension's private globalStorage location. vscode-free and fs-injectable
 * so the tests can drive it with the node fs / real git against temp dirs.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { sessionFileName } from './session-output.js';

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

/**
 * The ACTUAL file kinds the session store writes under its root, probed with real `git
 * check-ignore`: the head, the rows, and the temporary file `writeWhole` renames over the target
 * (`<name>.<pid>.<seq>.tmp`). The probe NAMES are randomized on every verification — fixed names
 * could be unignored one by one by a filename-specific gitignore exception while real transcripts
 * stay stageable, so each probe carries a fresh random stem no exception can name.
 */
export function sessionProbeNames(rand: () => string = () => randomBytes(6).toString('hex')): string[] {
  const stem = `probe-${rand()}`;
  // The temp names mirror writeWhole exactly: `<name>.<pid>.tmp` (one per process — the write is
  // synchronous), so the probe covers the ACTUAL temporary path shape.
  return [`${stem}.head.json`, `${stem}.rows.ndjson`, `${stem}.head.json.${process.pid}.tmp`, `${stem}.rows.ndjson.${process.pid}.tmp`];
}

/** Canonicalize a path, never throwing: a missing/unavailable workspace falls back to the path as given. */
export function canonicalPath(p: string, realpath: (x: string) => string = realpathSync): string {
  try {
    return realpath(p);
  } catch {
    return p;
  }
}

/**
 * The `.git/info/exclude` pattern that keeps ONLY this workspace's chat-session directory out of
 * the working tree, anchored at the repo root: `/.insrc/chat-sessions/` for a root workspace, or
 * `/<sub/dir>/.insrc/chat-sessions/` when the workspace is a repo subdirectory. Anchored, so it
 * can never hide other `.insrc` content (e.g. the tracked `.insrc/artifacts/`).
 */
export function chatSessionsExcludePattern(repoRoot: string, workspaceRoot: string): string {
  const rel = relative(repoRoot, workspaceRoot).split(sep).join('/');
  const prefix = rel === '' ? '' : `/${rel}`;
  return `${prefix}/.insrc/chat-sessions/`;
}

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

/** Runs a command and returns its exit status (injectable for tests). */
export type RunStatus = (args: readonly string[], cwd: string) => number;

const gitStatus: RunStatus = (args, cwd) => {
  try {
    execFileSync('git', args as string[], { cwd, stdio: 'ignore' });
    return 0;
  } catch (e) {
    return typeof (e as { status?: unknown }).status === 'number' ? (e as { status: number }).status : 1;
  }
};

/** True when git ignores `relPath` (repo-relative, posix) under `repoRoot` — a real `check-ignore`. */
export function isGitIgnored(repoRoot: string, relPath: string, run: RunStatus = gitStatus): boolean {
  try {
    return run(['check-ignore', '-q', '--', relPath.split(sep).join('/')], repoRoot) === 0;
  } catch {
    return false;
  }
}

/**
 * True when git ignores EVERY given repo-relative path under `repoRoot` — one batched
 * `git check-ignore` call (it prints exactly the ignored paths; exits 1 when none are).
 */
export function areGitPathsIgnored(repoRoot: string, relPaths: readonly string[], run: RunOutput = gitOutput): boolean {
  if (relPaths.length === 0) return true;
  const posix = relPaths.map((p) => p.split(sep).join('/'));
  try {
    // One batched call: check-ignore prints exactly the ignored paths (exit 0 when at least one
    // is ignored, exit 1 when none is — which throws here and means not verifiably safe).
    const out = run(['check-ignore', '--', ...posix], repoRoot);
    const ignored = new Set(out.split('\n').map((l) => l.trim()).filter((l) => l !== ''));
    return posix.every((p) => ignored.has(p));
  } catch {
    return false;
  }
}

/**
 * ISSUE-b16c94b48deb035a: write-time guard for ONE session — the ACTUAL file names that session
 * writes (head, rows, and both `writeWhole` temp names), checked with a real `git check-ignore`.
 * The activation-time probes use random stems, so a filename-specific gitignore exception can
 * only be caught here, against the real names. Outside any git repo the exclusion cannot be
 * verified at all, so the check FAILS CLOSED (false) and writes route to the private fallback.
 */
export function areSessionFilesIgnored(workspaceRoot: string, sessionId: string, fs: ProjectLocalFs = nodeFs, run: RunOutput = gitOutput): boolean {
  const repoRoot = findRepoRoot(workspaceRoot, fs);
  if (repoRoot === undefined) return false;
  const rel = relative(repoRoot, projectChatSessionsRoot(workspaceRoot));
  const base = `${rel}/${sessionFileName(sessionId)}`;
  return areGitPathsIgnored(
    repoRoot,
    [`${base}.head.json`, `${base}.rows.ndjson`, `${base}.head.json.${process.pid}.tmp`, `${base}.rows.ndjson.${process.pid}.tmp`],
    run,
  );
}

/** Runs a command and returns its stdout (injectable for tests). */
export type RunOutput = (args: readonly string[], cwd: string) => string;

const gitOutput: RunOutput = (args, cwd) =>
  execFileSync('git', args as string[], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/**
 * Paths under `rel` (repo-relative) that git ALREADY TRACKS — ignore rules never untrack an
 * existing file, so a root containing tracked transcripts is unsafe even when new files would be
 * ignored. Undefined when the listing itself fails (then the root cannot be verified safe).
 */
export function trackedFilesUnder(repoRoot: string, rel: string, run: RunOutput = gitOutput): string[] | undefined {
  try {
    return run(['ls-files', '--', rel.split(sep).join('/')], repoRoot)
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '');
  } catch {
    return undefined;
  }
}

/**
 * Make sure the enclosing repo's `.git/info/exclude` carries the anchored chat-sessions pattern for
 * this workspace, creating the file (and `info/`) when needed. Idempotent. Returns TRUE only when
 * the pattern is verifiably present in the exclude file afterwards (re-read after writing) — the
 * caller must treat false as "the anchored rule is NOT in place" and fall back. Outside a git repo
 * it is a no-op returning false. Never throws — a failure is reported through `warn` and returned.
 */
export function ensureGitInfoExclude(workspaceRoot: string, fs: ProjectLocalFs = nodeFs, warn: (msg: string) => void = () => {}): boolean {
  try {
    // The workspace may be a subdirectory of the repo: walk up to the root that carries .git.
    const repoRoot = findRepoRoot(workspaceRoot, fs);
    if (repoRoot === undefined) return false;
    const gitDir = resolveGitDir(repoRoot, fs);
    if (gitDir === undefined) return false;
    const pattern = chatSessionsExcludePattern(repoRoot, workspaceRoot);
    const infoDir = join(gitDir, 'info');
    const excludeFile = join(infoDir, 'exclude');
    fs.mkdirSync(infoDir, { recursive: true });
    const current = fs.existsSync(excludeFile) ? fs.readFileSync(excludeFile, 'utf8') : '';
    if (!current.split('\n').some((line) => line.trim() === pattern)) {
      const prefix = current === '' || current.endsWith('\n') ? '' : '\n';
      fs.appendFileSync(excludeFile, `${prefix}${pattern}\n`, 'utf8');
    }
    // Verify by re-reading: the rule must actually be present, not merely written.
    const after = fs.existsSync(excludeFile) ? fs.readFileSync(excludeFile, 'utf8') : '';
    return after.split('\n').some((line) => line.trim() === pattern);
  } catch (e) {
    warn(`could not add the chat-sessions exclude to .git/info/exclude: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}

/**
 * Read-only check that the anchored chat-sessions rule is PRESENT in the enclosing repo's
 * `.git/info/exclude` right now (no writing). False outside a repo or when it cannot be verified.
 */
export function hasAnchoredExcludeRule(workspaceRoot: string, fs: ProjectLocalFs = nodeFs): boolean {
  try {
    const repoRoot = findRepoRoot(workspaceRoot, fs);
    if (repoRoot === undefined) return false;
    const gitDir = resolveGitDir(repoRoot, fs);
    if (gitDir === undefined) return false;
    const excludeFile = join(gitDir, 'info', 'exclude');
    if (!fs.existsSync(excludeFile)) return false;
    const pattern = chatSessionsExcludePattern(repoRoot, workspaceRoot);
    return fs.readFileSync(excludeFile, 'utf8').split('\n').some((line) => line.trim() === pattern);
  } catch {
    return false;
  }
}

/**
 * The part of the local-root safety contract that can CHANGE mid-session and must therefore be
 * re-checked on EVERY write (not just inside the throttled root-verdict window): a git repo exists,
 * the anchored info/exclude rule is present right now, and no session file under the local root is
 * git-TRACKED (ignore rules never untrack). The per-session file-name check (areSessionFilesIgnored)
 * is separate. Never throws; any failure means false (fail closed).
 */
export function isLocalRootContractHeld(workspaceRoot: string, fs: ProjectLocalFs = nodeFs, runOut: RunOutput = gitOutput): boolean {
  try {
    const repoRoot = findRepoRoot(workspaceRoot, fs);
    if (repoRoot === undefined) return false;
    if (!hasAnchoredExcludeRule(workspaceRoot, fs)) return false;
    const tracked = trackedFilesUnder(repoRoot, relative(repoRoot, projectChatSessionsRoot(workspaceRoot)), runOut);
    return tracked !== undefined && tracked.length === 0;
  } catch {
    return false;
  }
}

/**
 * Where this project's NEW chat sessions are stored: `<workspace>/.insrc/chat-sessions` when the
 * enclosing repo's ignore rules verifiably cover that path (checked with real `git check-ignore`
 * AFTER writing the exclude — a tracked `.gitignore` negation can override info/exclude), else the
 * approved private fallback (the extension's globalStorage), so transcripts are never written to a
 * path git can stage. Outside any git repo the exclusion cannot be verified (there is no
 * .git/info/exclude to write), so the private fallback is used there too. Never throws.
 */
export function resolveProjectSessionsRoot(
  workspaceRoot: string,
  fallbackRoot: string,
  fs: ProjectLocalFs = nodeFs,
  run: RunStatus = gitStatus,
  warn: (msg: string) => void = () => {},
  runOut: RunOutput = gitOutput,
): string {
  try {
    const repoRoot = findRepoRoot(workspaceRoot, fs);
    if (repoRoot === undefined) {
      warn(`no git repository found above ${workspaceRoot}; storing chat sessions in the private fallback instead`);
      return fallbackRoot;
    }
    // The ANCHORED .git/info/exclude rule is REQUIRED — a mere `git check-ignore` pass is not enough,
    // because a tracked .gitignore negation could satisfy the probes while the info/exclude install
    // failed. Only a verified-present rule lets the local root be used.
    if (!ensureGitInfoExclude(workspaceRoot, fs, warn)) {
      warn(`the anchored chat-sessions rule is not present in .git/info/exclude under ${repoRoot}; storing chat sessions in the private fallback instead`);
      return fallbackRoot;
    }
    const root = projectChatSessionsRoot(workspaceRoot);
    const rel = relative(repoRoot, root);
    // The pattern ends in '/', so it matches directories; probe CHILD paths — check-ignore on the
    // bare (possibly nonexistent) dir itself does not evaluate trailing-slash patterns. Probe the
    // ACTUAL file kinds the store writes (head, rows, temp-write), because a higher-priority
    // .gitignore can unignore exactly one of them.
    for (const probe of sessionProbeNames()) {
      if (!isGitIgnored(repoRoot, `${rel}/${probe}`, run)) {
        warn(`git does not ignore ${rel}/${probe} under ${repoRoot}; storing chat sessions in the private fallback instead`);
        return fallbackRoot;
      }
    }
    // Ignore rules never UNTRACK an existing file: a root that already contains tracked session
    // files is unsafe even when new files would be ignored.
    const tracked = trackedFilesUnder(repoRoot, rel, runOut);
    if (tracked === undefined) {
      warn(`could not list tracked files under ${rel}; storing chat sessions in the private fallback instead`);
      return fallbackRoot;
    }
    if (tracked.length > 0) {
      warn(`${rel} already contains git-tracked files (${tracked.length}); storing chat sessions in the private fallback instead`);
      return fallbackRoot;
    }
    return root;
  } catch (e) {
    warn(`could not verify the chat-sessions git exclusion: ${e instanceof Error ? e.message : String(e)}; using the private fallback`);
    return fallbackRoot;
  }
}

/**
 * A process-wide, append-only registry of every session id any project-local store has written,
 * kept in ONE global file (`knownIdsFile`, under ~/.insrc). The session heads themselves are
 * project-local and invisible to other windows, but the chat-output / chat-attachments sweeps run
 * against the GLOBAL roots, so their keep-set must name ids from every project — otherwise opening
 * project B would age-sweep project A's retained output. The file is only ever appended to, never
 * rewritten, so a concurrent window's append cannot be lost. A FAILED append is NOT recorded as
 * persisted and is retried on the next note; a failed initial read marks the registry unhealthy so
 * callers can keep a partial keep-set out of destructive sweep decisions. Never throws.
 */
export interface KnownSessionIds {
  /** All ids known so far (file + this process's notes). May include ids whose durable append is still outstanding — safe for keep-sets (over-retention), NEVER sufficient evidence for a destructive decision. */
  ids(): ReadonlySet<string>;
  /** Only ids confirmed DURABLE: seen in the file on a successful read, or appended successfully. A failed append is excluded even though `ids()` still caches it. */
  persistedIds(): ReadonlySet<string>;
  /** True only when THIS id is durably recorded in the file right now — the evidence an eviction guard needs before deleting files. */
  has(id: string): boolean;
  /** Record an id; retries a previously failed append. */
  note(id: string): void;
  /** False when the LAST registry read failed or any append is still outstanding — `ids()` may then be partial, so destructive sweep/eviction decisions must be skipped. */
  healthy(): boolean;
}

export function createKnownSessionIds(file: string, fs: ProjectLocalFs = nodeFs, warn: (msg: string) => void = () => {}): KnownSessionIds {
  const known = new Set<string>();
  /** Ids confirmed persisted (read from the file or appended successfully) — failed appends retry. */
  const persisted = new Set<string>();
  /** Health of the LAST read attempt: a failed read disables destructive sweep/eviction decisions. */
  let readHealthy = true;
  /**
   * Ids whose append FAILED and is not yet durably persisted — tracked PER ID, so one failed
   * note(A) is not masked by a later successful note(B). Health stays false while any is
   * outstanding; a successful retry (or another window's durable write, seen on re-read) clears it.
   */
  const unpersisted = new Set<string>();
  /** One registry read: merges the file into the cached sets (so discovered ids survive later failed reads) and updates health. */
  const refresh = (report: boolean): void => {
    try {
      if (fs.existsSync(file)) {
        for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
          const id = line.trim();
          if (id !== '') {
            known.add(id);
            persisted.add(id);
            unpersisted.delete(id); // present in the file: durably persisted
          }
        }
      }
      readHealthy = true;
    } catch (e) {
      readHealthy = false;
      if (report) warn(`could not read the known chat-session ids: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  refresh(true);
  return {
    // Re-read the file on every call: another window's later registration becomes visible to this
    // window's keep-set/eviction decisions without a restart. Ids discovered by a successful read
    // are cached, so a later failed read degrades to the cached set AND marks the registry
    // unhealthy, keeping it out of destructive decisions.
    ids: () => {
      refresh(false);
      return new Set(known);
    },
    persistedIds: () => {
      refresh(false);
      return new Set(persisted);
    },
    has: (id) => {
      refresh(false);
      // Durable-only: an id whose append failed is in `known` but NOT in `persisted`, so a guard
      // consulting has() can never delete on the strength of an unpersisted note.
      return persisted.has(id);
    },
    healthy: () => readHealthy && unpersisted.size === 0,
    note(id) {
      if (id === '') return;
      known.add(id);
      if (persisted.has(id)) return;
      try {
        fs.mkdirSync(dirname(file), { recursive: true });
        fs.appendFileSync(file, `${id}\n`, 'utf8');
        persisted.add(id);
        unpersisted.delete(id); // durability restored
      } catch (e) {
        // NOT persisted: the next note/save retries the append instead of skipping it — AND the
        // registry is marked unhealthy, so callers that rely on the durable record (e.g. fallback
        // eviction suppression across reloads/windows) treat it as unreliable instead of acting
        // on a set that is missing this id.
        unpersisted.add(id); // health() stays false while any failed append is outstanding
        warn(`could not note chat-session id ${id}: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
  };
}

import * as parcelWatcher from '@parcel/watcher';
import { existsSync, lstatSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';

import { getLogger } from '../shared/logger.js';
import { changedIgnoreFile, excludesDirectory, nativelyIgnoredPaths, notePrunedDirs, unreadIgnoreFile, refreshFileFilter, type FileFilter } from './file-filter.js';

export type FileEventType = 'create' | 'update' | 'delete';
export interface FileEvent { type: FileEventType; path: string }
/** A config directory's nested subscription; `settled` resolves once a pending subscribe has finished and, if it was released meanwhile, been undone. */
interface DirEntry { repo: string; sub: parcelWatcher.AsyncSubscription | null; settled: Promise<void> }

export type EventHandler = (events: FileEvent[]) => void;
/** The subscribe function the Watcher uses; tests replace it to force a failure. */
export type SubscribeFn = typeof parcelWatcher.subscribe;

const DEBOUNCE_MS = 200;
/** File times lag the clock by up to a tick: how far before a resubscription a change still counts as made during it. */
const CLOCK_SLACK_MS = 20;
/** How long folder events are gathered before a repository's watches are compared with the disk. */
const SETTLE_MS = 300;

const log = getLogger('watcher');

/** One watched directory: its subscription, its FileFilter (absent for a
 *  config dir) and the native ignore list the subscription was made with. */
interface Watched {
  sub:     parcelWatcher.AsyncSubscription;
  readonly filter: FileFilter | undefined;
  ignored: readonly string[];
}

/**
 * One batch of a repository's file events through its FileFilter (Epic
 * c2ba6fa6 s6/t10). When the batch changes an ignore file -- or the clone's
 * exclude file or the global ignore file changed -- the filter is refreshed
 * FIRST, so the rest of the batch is judged by the new rules (ac5): a file
 * the new rules leave out is dropped and one they let in passes. The files
 * the refresh moved are then reported too, so the index follows the rules
 * without re-adding the repository: each file that left as a 'delete', each
 * that entered as a 'create' (unless the batch already carries an event for
 * it). `onRefreshed` is told of a refresh: a file indexed after the filter
 * was last rebuilt is not on its 'left' list, so the indexer runs its
 * clean-up pass too.
 */
export function filterBatch(filter: FileFilter, events: readonly FileEvent[], onRefreshed?: () => void): FileEvent[] {
  const changed = changedIgnoreFile(filter, events.map(e => e.path));
  const change = changed !== undefined ? refreshFileFilter(filter, changed) : undefined;
  if (change !== undefined) onRefreshed?.();
  const out = events.filter(e => filter.includes(e.path));
  if (change !== undefined) {
    const carried = new Set(out.map(e => e.path));
    for (const path of change.left) out.push({ type: 'delete', path });
    for (const path of change.entered) if (!carried.has(path)) out.push({ type: 'create', path });
  }
  return out;
}

/** Characters that make the watcher library read an ignore entry as a pattern instead of a path. */
const PATTERN_CHARS = /[\\*?[\]{}()!+@|]/;

/**
 * The ignore entries for a subscription of `root`, as the library understands them. A directory whose path
 * holds pattern characters (`src/[id]/node_modules`, or any directory of a repository that does) becomes an
 * escaped pattern relative to `root`; a pattern is matched against that relative path. Relative entries are
 * patterns already.
 */
function nativeIgnores(root: string, ignored: readonly string[]): string[] {
  return ignored.flatMap(entry => {
    if (!isAbsolute(entry)) return [entry];
    if (!PATTERN_CHARS.test(entry)) return [entry];
    const rel = relative(root, entry);
    if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`)) return [];   // not below this root
    return [`${rel.split(sep).map(name => name.replace(/[^A-Za-z0-9_\u0080-\u{10ffff}]/gu, c => c === '\\' ? '[\\\\]' : `\\${c}`)).join('/')}/**`];
  });
}

function isFolder(path: string): boolean {
  try { return lstatSync(path).isDirectory(); } catch { return false; }
}

/**
 * Wraps @parcel/watcher to provide multi-repo, debounced file event emission.
 *
 * Usage:
 *   const w = new Watcher();
 *   w.onEvents(events => { ... });
 *   await w.addRepo('/path/to/repo');
 *   // later:
 *   await w.close();
 */
export class Watcher {
  private readonly handlers:     EventHandler[]   = [];
  private readonly refreshHandlers: Array<(repoPath: string) => void> = [];
  private readonly subscriptions: Map<string, Watched> = new Map();
  /** Per repository or config directory, the resubscription in flight (they run
   *  one at a time, and close() waits for them: a parcel call still running
   *  when the daemon's worker ends aborts the process). */
  private readonly resyncs: Map<string, Promise<void>> = new Map();
  /**
   * A config directory's own subscriptions for directories that appeared with subdirectories. @parcel/watcher on
   * Linux reports a directory created together with its parent (mkdir -p a/b) but never watches the nested ones, so
   * files written there produce no event. A value with a null `sub` marks a subscription being created. (A
   * repository needs none: its watches are set again when its folders change, see settle.)
   */
  private readonly dirSubscriptions: Map<string, DirEntry> = new Map();
  /** Releases started by delete events and not finished; removeRepo() and close() wait for them. */
  private readonly releasing:    Set<Promise<void>> = new Set();
  /** Repositories whose first subscription is being made: events arriving meanwhile are kept. */
  private readonly adding:       Set<string> = new Set();
  private closing = false;
  /** Per repository, the kept folders (with their identity on disk) as they were when its watches were set. */
  private readonly shapes = new Map<string, Map<string, string>>();
  /** The comparison each repository has waiting. */
  private readonly settleTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Repositories left unwatched by a failed re-watch, and since when. */
  private readonly lostSince = new Map<string, number>();
  /** Per config directory, the files it was last known to hold: one that leaves with no event of its own
   *  (inside a folder moved away, or while no watch was set) is still reported as deleted. */
  private readonly configFiles = new Map<string, Set<string>>();
  /** How long after a failed re-watch the next try is made; a test shortens it. */
  protected retryMs = 30_000;
  /** Config directories watched only in the named folders, whether they exist yet or not. */
  private readonly configDirs:   Map<string, readonly string[]> = new Map();
  private debounceTimer:          ReturnType<typeof setTimeout> | null = null;
  private pendingEvents:          FileEvent[] = [];

  /** `subscribeFn` defaults to the real @parcel/watcher subscribe; a test may replace it, or override `subscribe`. */
  constructor(private readonly subscribeFn: SubscribeFn = parcelWatcher.subscribe) {}

  /** Register an event handler (call before addRepo). */
  onEvents(handler: EventHandler): void {
    this.handlers.push(handler);
  }

  /** Register a handler told when a repository's FileFilter was refreshed
   *  by an ignore-rule change in its event stream (call before addRepo). */
  onFilterRefreshed(handler: (repoPath: string) => void): void {
    this.refreshHandlers.push(handler);
  }

  /** Start watching a repo directory. Idempotent. `filter` (Epic c2ba6fa6
   *  s6) is the repo's FileFilter — the one rule for what the index holds;
   *  every emitted event is checked against it before reaching a handler,
   *  so the watcher agrees with the full walk and the single file event. A
   *  config dir has no FileFilter: see addConfigDir. */
  async addRepo(repoPath: string, filter?: FileFilter): Promise<void> {
    await this.add(repoPath, filter, filter === undefined ? [] : nativelyIgnoredPaths(filter));
  }

  private async add(repoPath: string, filter: FileFilter | undefined, ignored: readonly string[]): Promise<void> {
    if (this.subscriptions.has(repoPath) || this.adding.has(repoPath)) return;
    this.adding.add(repoPath);
    try {
      const shape = this.compared(repoPath, filter) ? this.scan(repoPath, filter).dirs : undefined;
      const sub = await this.subscribe(repoPath, filter, ignored);
      this.subscriptions.set(repoPath, { sub, filter, ignored });
      if (shape !== undefined) this.shapes.set(repoPath, shape);
      if (this.configDirs.has(repoPath)) this.configFiles.set(repoPath, new Set(this.watchedFiles(repoPath)));
    } finally {
      this.adding.delete(repoPath);
    }
    if (filter !== undefined) await this.settle(repoPath);
  }

  /** Whether a root's watches are kept by comparing folders: a repository's, and a config directory watched in
   *  named folders. A global config directory keeps to its events. */
  private compared(root: string, filter: FileFilter | undefined): boolean {
    return filter !== undefined || this.configDirs.has(root);
  }

  private settle(root: string): Promise<void> {
    return this.inTurn(root, 'watcher: watches not brought up to date', () => this.compare(root));
  }

  /**
   * The one way those watches are kept right. Events are not relied on to say what happened to folders (the
   * library merges them, watches nothing nested under a new folder, and leaves a moved folder's watches behind):
   * the disk is compared with what was there when the watches were set, and they are set again when a folder
   * appeared, went or was replaced, or when what is left out changed.
   *
   * One watch cannot be given back: while another root is watched, the library forgets a moved folder's own watch
   * without releasing it. It lasts until that folder is deleted or the process ends; nothing is delivered from it.
   */
  private async compare(repoPath: string): Promise<void> {
    const watched = this.subscriptions.get(repoPath);
    if (this.closing || watched === undefined || !this.compared(repoPath, watched.filter)) return;
    const filter = watched.filter;
    let now = this.scan(repoPath, filter);
    let ignored = watched.ignored;
    if (filter !== undefined) {
      // With none unread, the report still finds a changed exclude or global ignore file.
      const unread = unreadIgnoreFile(filter, now.ignoreFiles);
      const events: FileEvent[] = unread === undefined ? [] : [{ type: existsSync(unread) ? 'update' : 'delete', path: unread }];
      if (this.report(repoPath, filter, events)) now = this.scan(repoPath, filter);
      notePrunedDirs(filter, now.leftOut);
      ignored = nativelyIgnoredPaths(filter);
    }
    const old = this.shapes.get(repoPath) ?? new Map<string, string>();
    const fresh = new Set([...now.dirs].filter(([dir, id]) => old.get(dir) !== id).map(([dir]) => dir));
    const removed = [...old].some(([dir, id]) => now.dirs.get(dir) !== id);   // gone, or another in its place
    const sameIgnores = ignored.length === watched.ignored.length && ignored.every((p, i) => p === watched.ignored[i]);
    const lost = this.lostSince.has(repoPath);
    if (!lost && fresh.size === 0 && !removed && sameIgnores) return;
    const wasLeftOut = new Set(watched.ignored);   // their files are reported by the refresh that let them in
    if (!await this.resubscribe(repoPath, watched, ignored, removed || lost)) return;
    // Files of a folder that appeared or was replaced may have sent no event.
    for (const dir of fresh) {
      if (fresh.has(dirname(dir)) || wasLeftOut.has(dir)) continue;
      this.report(repoPath, filter, this.filesUnder(repoPath, dir).map(path => ({ type: 'create' as const, path })));
    }
  }

  /** Every folder to be watched, with its identity, the topmost left-out ones, and the ignore files passed. A
   *  config directory has no rules: its named folders and everything in them. */
  private scan(repoPath: string, filter: FileFilter | undefined): { dirs: Map<string, string>; leftOut: string[]; ignoreFiles: string[] } {
    const dirs = new Map<string, string>(), leftOut: string[] = [], ignoreFiles: string[] = [];
    const insrc = filter === undefined ? undefined : join(repoPath, '.insrc');
    const folders = this.configDirs.get(repoPath);
    const visit = (dir: string): void => {
      let entries;
      try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        const path = join(dir, e.name);
        if (e.name === '.gitignore' && e.isFile()) ignoreFiles.push(path);
        // Git's own directory is left to the library; a config folder's contents are all read, whatever the name.
        if (!e.isDirectory() || (filter !== undefined && e.name === '.git')) continue;
        if (dir === repoPath && folders !== undefined && !folders.includes(e.name)) continue;
        if (filter !== undefined && path !== insrc && excludesDirectory(filter, path)) { leftOut.push(path); continue; }
        try { const st = lstatSync(path); dirs.set(path, `${st.ino}:${st.birthtimeMs}`); } catch { continue; }
        if (path !== insrc) visit(path);
      }
    };
    visit(repoPath);
    return { dirs, leftOut, ignoreFiles };
  }

  /** Compare after `delay`, unless a comparison is already waiting. */
  private scheduleSettle(repoPath: string, delay: number = SETTLE_MS): void {
    if (this.closing || this.settleTimers.has(repoPath)) return;
    this.settleTimers.set(repoPath, setTimeout(() => {
      this.settleTimers.delete(repoPath);
      void this.settle(repoPath);
    }, delay));
  }

  /**
   * Bring a repository's watches in line after its FileFilter was refreshed -- by the watcher itself (an
   * ignore-file edit in its events) or by the indexer (a full index, a re-registration).
   */
  syncIgnores(repoPath: string): Promise<void> {
    return this.settle(repoPath);
  }

  /** Run a change to one directory's subscription after the one before it; a failure is logged. */
  private inTurn(key: string, failure: string, work: () => Promise<void>): Promise<void> {
    const prior = this.resyncs.get(key) ?? Promise.resolve();
    const next = prior.then(work).catch(err => {
      log.warn({ repo: key, err: err instanceof Error ? err.message : String(err) }, failure);
    });
    this.resyncs.set(key, next);
    void next.finally(() => { if (this.resyncs.get(key) === next) this.resyncs.delete(key); });
    return next;
  }

  /**
   * Bring a config directory's subscription in line with the disk. `changed`:
   * an event named the directory itself, so a subscription it has is dead.
   * `report`: it appeared after watching was asked for, so its files are new.
   */
  private syncConfigDir(dirPath: string, { changed, report }: { changed: boolean; report: boolean }): Promise<void> {
    return this.inTurn(dirPath, 'config directory not watched', async () => {
      // A directory that has gone took its files with it: no event may name them.
      if (changed || !existsSync(dirPath)) {
        const held = this.configFiles.get(dirPath) ?? [];
        await this.dropSubscription(dirPath);
        for (const path of held) if (!existsSync(path)) this.pendingEvents.push({ type: 'delete', path });
        this.scheduleDrain();
      }
      const folders = this.configDirs.get(dirPath);
      if (this.closing || folders === undefined || this.subscriptions.has(dirPath) || !existsSync(dirPath)) return;
      const others = `!(${folders.join('|')})`;
      await this.add(dirPath, undefined, [others, `${others}/**`]);
      await this.compare(dirPath);
      if (!report) return;
      for (const folder of folders) {
        for (const path of this.filesUnder(dirPath, join(dirPath, folder))) this.pendingEvents.push({ type: 'create', path });
      }
      this.scheduleDrain();
    });
  }

  private async dropSubscription(root: string): Promise<void> {
    const watched = this.subscriptions.get(root);
    if (watched === undefined) return;
    this.subscriptions.delete(root);
    this.forget(root);
    try { await watched.sub.unsubscribe(); } catch { /* the directory is gone */ }
    for (const [dir, entry] of [...this.dirSubscriptions]) {
      if (entry.repo === root) await this.releaseDirectory(dir);
    }
  }

  /** Drop what is remembered about a root's watches. */
  private forget(root: string): void {
    clearTimeout(this.settleTimers.get(root));
    this.settleTimers.delete(root);
    this.shapes.delete(root);
    this.configFiles.delete(root);
    this.lostSince.delete(root);
  }

  /** The files a compared root is watched for: a config directory's named folders only. */
  private watchedFiles(root: string): string[] {
    const folders = this.configDirs.get(root);
    return folders === undefined ? this.filesUnder(root, root) : folders.flatMap(folder => this.filesUnder(root, join(root, folder)));
  }

  /** The config directories that lie directly in a repository. */
  private configDirsOf(repoPath: string): string[] {
    return [...this.configDirs.keys()].filter(dir => dirname(dir) === repoPath);
  }

  /**
   * Set a repository's watches again. @parcel/watcher keeps one directory tree for each watched root, and a new
   * subscription made while an old one is alive reuses it, adding and removing no watch: so the old one is
   * dropped first. What changed in between is read from disk -- files that were not there before (a folder moved
   * in keeps its files' times) or were written since -- and deletions are left to the clean-up pass, which is
   * asked for when `cleanUp` says something went or a file is no longer there. False when no watch could be set:
   * it is tried again later.
   */
  private async resubscribe(repoPath: string, watched: Watched, ignored: readonly string[], cleanUp: boolean): Promise<boolean> {
    const filter = watched.filter;
    const since = this.lostSince.get(repoPath) ?? Date.now() - CLOCK_SLACK_MS;
    const before = this.watchedFiles(repoPath);
    const known = new Set(before);
    try { await watched.sub.unsubscribe(); } catch { /* already gone */ }
    const shape = this.scan(repoPath, filter).dirs;
    let failed: string | undefined;
    try {
      watched.sub = await this.subscribe(repoPath, filter, ignored);
      watched.ignored = ignored;
    } catch (err) {
      failed = err instanceof Error ? err.message : String(err);
      try {
        watched.sub = await this.subscribe(repoPath, filter, watched.ignored);   // stay watched
        log.warn({ repo: repoPath, err: failed }, 'watcher: watched as before, without the new ignore list');
      } catch {
        this.lostSince.set(repoPath, since);
        log.warn({ repo: repoPath, err: failed }, 'watcher: repository NOT watched; will try again');
        this.scheduleSettle(repoPath, this.retryMs);
        return false;
      }
    }
    this.lostSince.delete(repoPath);
    this.shapes.set(repoPath, shape);
    // A file with a report still waiting (one the refresh let in) is read when it is handled.
    const waiting = new Set(this.pendingEvents.map(e => e.path));
    const missed: FileEvent[] = [];
    const after = this.watchedFiles(repoPath);
    for (const file of after) {
      if (waiting.has(file)) continue;
      try {
        if (!known.has(file)) missed.push({ type: 'create', path: file });
        else if (lstatSync(file).ctimeMs >= since) missed.push({ type: 'update', path: file });
      } catch { /* removed meanwhile: the clean-up pass sees to it */ }
    }
    this.report(repoPath, filter, missed);
    const present = new Set(after);
    const held = this.configFiles.get(repoPath);
    if (held !== undefined) {
      this.report(repoPath, filter, [...held].filter(file => !present.has(file)).map(path => ({ type: 'delete' as const, path })));
      this.configFiles.set(repoPath, present);
    }
    // The clean-up pass is a repository's.
    if (filter !== undefined && (cleanUp || before.some(file => !present.has(file)))) {
      for (const handler of this.refreshHandlers) handler(repoPath);
    }
    // What happened while the watches were being set; after a failure, not at once.
    this.scheduleSettle(repoPath, failed === undefined ? SETTLE_MS : this.retryMs);
    // One that appeared while nothing was subscribed sent no event.
    for (const dir of this.configDirsOf(repoPath)) void this.syncConfigDir(dir, { changed: false, report: true });
    return true;
  }

  /** Protected: a test records the native ignores each subscription is made with. `owner` is the config
   *  directory a nested subscription belongs to (`root` itself for any other). */
  protected subscribe(root: string, filter: FileFilter | undefined, ignored: readonly string[], owner: string = root): Promise<parcelWatcher.AsyncSubscription> {
    return this.subscribeFn(
      root,
      (_err, events) => this.onBackendEvents(owner, filter, events),
      // What the filter leaves out with no rule change in between never
      // reaches JS (no watches under node_modules/ either); everything else
      // is judged by the filter itself.
      { ignore: nativeIgnores(root, ignored) },
    );
  }

  /** Events from a subscription of `owner`. */
  private onBackendEvents(owner: string, filter: FileFilter | undefined, events: readonly parcelWatcher.Event[]): void {
    if (!this.subscriptions.has(owner) && !this.adding.has(owner)) return;     // the repo was removed or the watcher closed: a late subscription delivers nothing
    const batch = events.map(e => ({ type: e.type as FileEventType, path: e.path }));
    this.report(owner, filter, batch);
    for (const e of events) {
      if (this.configDirs.has(e.path)) void this.syncConfigDir(e.path, { changed: e.type !== 'create', report: true });
      if (this.compared(owner, filter)) {
        // A folder's event, or one naming where a folder was. Git's own directory is not compared.
        if (filter !== undefined && relative(owner, e.path).split(sep).includes('.git')) continue;
        if (this.shapes.get(owner)?.has(e.path) === true || isFolder(e.path)) this.scheduleSettle(owner);
      }
      else if (e.type === 'create') void this.adoptDirectory(owner, e.path);
      else if (e.type === 'delete') this.trackRelease(this.releaseDirectory(e.path, true));
    }
  }

  /**
   * Queue a repository's files, however they were found -- named by an event or
   * read from disk -- as its filter judges them: an ignore file among them is
   * applied first, to the watches too. True when the rules were reloaded.
   */
  private report(repoPath: string, filter: FileFilter | undefined, events: FileEvent[]): boolean {
    let reloaded = false;
    const held = this.configFiles.get(repoPath);
    for (const e of held === undefined ? [] : events) {
      if (e.type === 'delete') held!.delete(e.path);
      else if (!isFolder(e.path)) held!.add(e.path);
    }
    this.pendingEvents.push(...(filter === undefined ? events : filterBatch(filter, events, () => {
      reloaded = true;
      for (const handler of this.refreshHandlers) handler(repoPath);
      void this.syncIgnores(repoPath);
    })));
    this.scheduleDrain();
    return reloaded;
  }

  private trackRelease(release: Promise<void>): void {
    this.releasing.add(release);
    void release.finally(() => this.releasing.delete(release));
  }

  /** Whether the repository's FileFilter leaves a path out. A repository without one (a config dir) ignores nothing.
   *  A directory is judged by the rules that prune a walk (excludesDirectory), not by includes(): a directory that
   *  just appeared has nothing tracked or included under it yet, and includes() would call it excluded. */
  private isIgnored(repoPath: string, path: string, directory = false): boolean {
    const watched = this.subscriptions.get(repoPath);
    if (watched === undefined) return true;
    if (watched.filter === undefined) return false;
    return directory ? excludesDirectory(watched.filter, path) : !watched.filter.includes(path);
  }

  /**
   * A directory that just appeared in a config directory: when it has subdirectories, watch it ourselves (first,
   * so a write between the two steps is not lost), then report every file already in its tree.
   */
  private async adoptDirectory(root: string, dir: string): Promise<void> {
    try {
      if (this.dirSubscriptions.has(dir) || !this.subscriptions.has(root)) return;
      if (!lstatSync(dir).isDirectory()) return;          // lstat: a symbolic link is not a directory here
      if (this.hasSubdirectory(dir)) {
        const entry: DirEntry = { repo: root, sub: null, settled: Promise.resolve() };
        this.dirSubscriptions.set(dir, entry);
        entry.settled = (async () => {
          try {
            // The config directory's ignores are patterns relative to its own root: none apply below it.
            const sub = await this.subscribe(dir, undefined, [], root);
            if (this.dirSubscriptions.get(dir) === entry && this.subscriptions.has(root)) entry.sub = sub;
            else await sub.unsubscribe();                   // the root or the directory went away meanwhile
          } catch (err) {
            if (this.dirSubscriptions.get(dir) === entry) this.dirSubscriptions.delete(dir);
            log.warn({ dir, err: err instanceof Error ? err.message : String(err) }, 'could not watch a new directory; its files are scanned once');
          }
        })();
        await entry.settled;
      }
      if (!this.subscriptions.has(root)) return;
      this.report(root, undefined, this.filesUnder(root, dir).map(path => ({ type: 'create' as const, path })));
    } catch (err) {
      log.debug({ dir, err: err instanceof Error ? err.message : String(err) }, 'new directory not adopted');
    }
  }

  /** Drop the subscription of a directory (and, for a delete event, of every directory under it). */
  private async releaseDirectory(dir: string, includeNested = false): Promise<void> {
    const prefix = dir + sep;
    for (const [key, entry] of [...this.dirSubscriptions]) {
      if (key !== dir && !(includeNested && key.startsWith(prefix))) continue;
      this.dirSubscriptions.delete(key);
      await entry.settled;                                  // a subscribe still in progress finishes and undoes itself first
      try { await entry.sub?.unsubscribe(); } catch { /* already gone */ }
    }
  }

  private hasSubdirectory(dir: string): boolean {
    try { return readdirSync(dir, { withFileTypes: true }).some(e => e.isDirectory()); } catch { return false; }
  }

  /** Every regular file under a directory, skipping what the filter leaves out and symbolic links. Ignore
   *  files are listed even when ignored themselves: their rules still apply. */
  private filesUnder(repoPath: string, dir: string): string[] {
    const files: string[] = [];
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch (err) {
      log.debug({ dir, err: err instanceof Error ? err.message : String(err) }, 'directory not scanned');
      return files;
    }
    for (const e of entries) {
      const path = join(dir, e.name);
      if (e.isSymbolicLink() || (e.name !== '.gitignore' && this.isIgnored(repoPath, path, e.isDirectory()))) continue;
      if (e.isDirectory()) files.push(...this.filesUnder(repoPath, path));
      else if (e.isFile()) files.push(path);
    }
    return files;
  }

  /**
   * Start watching a config directory. With `folders`, only those folders of it
   * are watched, whether they exist yet or not: a repository's `.insrc` also
   * holds temporary and working data that must cost no watches.
   */
  async addConfigDir(dirPath: string, folders?: readonly string[]): Promise<void> {
    if (folders === undefined) {
      await this.add(dirPath, undefined, []);
      return;
    }
    this.configDirs.set(dirPath, folders);
    await this.syncConfigDir(dirPath, { changed: false, report: false });
  }

  /** Stop watching a repo directory. */
  async removeRepo(repoPath: string): Promise<void> {
    for (const dir of this.configDirsOf(repoPath)) {
      this.configDirs.delete(dir);
      await this.inTurn(dir, 'config directory not released', () => this.dropSubscription(dir));
    }
    this.forget(repoPath);
    await this.resyncs.get(repoPath);
    const watched = this.subscriptions.get(repoPath);
    if (watched) {
      this.subscriptions.delete(repoPath);
      await watched.sub.unsubscribe();
    }
    for (const [dir, entry] of [...this.dirSubscriptions]) {
      if (entry.repo === repoPath) await this.releaseDirectory(dir);
    }
    await Promise.allSettled([...this.releasing]);
  }

  /** Stop all watchers. */
  async close(): Promise<void> {
    this.closing = true;
    for (const timer of this.settleTimers.values()) clearTimeout(timer);
    this.settleTimers.clear();
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    for (const pending of [...this.resyncs.values()]) await pending;
    for (const watched of this.subscriptions.values()) {
      await watched.sub.unsubscribe();
    }
    this.subscriptions.clear();
    this.configDirs.clear();
    for (const dir of [...this.dirSubscriptions.keys()]) await this.releaseDirectory(dir);
    await Promise.allSettled([...this.releasing]);
  }

  private scheduleDrain(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      const events = this.pendingEvents.splice(0);
      if (events.length > 0) {
        for (const handler of this.handlers) {
          handler(events);
        }
      }
    }, DEBOUNCE_MS);
  }
}

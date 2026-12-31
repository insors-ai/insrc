import * as parcelWatcher from '@parcel/watcher';
import { existsSync, lstatSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';

import { getLogger } from '../shared/logger.js';
import { changedIgnoreFile, excludesDirectory, nativelyIgnoredPaths, notePrunedDirs, unreadIgnoreFile, refreshFileFilter, type FileFilter } from './file-filter.js';

export type FileEventType = 'create' | 'update' | 'delete';
export interface FileEvent { type: FileEventType; path: string }
/** A nested-directory subscription; `settled` resolves once a pending subscribe has finished and, if it was released meanwhile, been undone. */
interface DirEntry { repo: string; sub: parcelWatcher.AsyncSubscription | null; settled: Promise<void> }

export type EventHandler = (events: FileEvent[]) => void;
/** The subscribe function the Watcher uses; tests replace it to force a failure. */
export type SubscribeFn = typeof parcelWatcher.subscribe;

const DEBOUNCE_MS = 200;
/** File times lag the clock by up to a tick: how far before a resubscription a change still counts as made during it. */
const CLOCK_SLACK_MS = 20;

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
 * patterns of the owner's root, so a subscription of a directory below it (`atOwnerRoot` false) takes none.
 */
function nativeIgnores(root: string, ignored: readonly string[], atOwnerRoot: boolean): string[] {
  return ignored.flatMap(entry => {
    if (!isAbsolute(entry)) return atOwnerRoot ? [entry] : [];
    if (!PATTERN_CHARS.test(entry)) return [entry];
    const rel = relative(root, entry);
    if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`)) return [];   // not below this root
    return [`${rel.split(sep).map(name => name.replace(/[\\*?[\]{}()!+@|^$.]/g, '\\$&')).join('/')}/**`];
  });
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
   * Own subscriptions for directories that appeared with subdirectories. @parcel/watcher on Linux reports a
   * directory created together with its parent (mkdir -p a/b) but never watches the nested ones, so files written
   * there produce no event. A value with a null `sub` marks a subscription being created.
   */
  private readonly dirSubscriptions: Map<string, DirEntry> = new Map();
  /** Releases started by delete events and not finished; removeRepo() and close() wait for them. */
  private readonly releasing:    Set<Promise<void>> = new Set();
  /** Repositories whose first subscription is being made: events arriving meanwhile are kept. */
  private readonly adding:       Set<string> = new Set();
  private closing = false;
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
      const sub = await this.subscribe(repoPath, filter, ignored);
      this.subscriptions.set(repoPath, { sub, filter, ignored });
    } finally {
      this.adding.delete(repoPath);
    }
    await this.dropMissedWatches(repoPath);
  }

  /**
   * What happened while watches were being placed sent no event, so look again under `dir`: a directory the
   * rules leave out may have been watched, and (for the whole repository) the rules themselves may have
   * changed. The watches are remade only if so.
   */
  private dropMissedWatches(repoPath: string, dir: string = repoPath): Promise<void> {
    const filter = this.subscriptions.get(repoPath)?.filter;
    if (filter === undefined) return Promise.resolve();
    const ignoreFiles: string[] = [];
    let leftOut = this.ignoredDirectoriesUnder(repoPath, dir, ignoreFiles);
    if (dir === repoPath) {
      // With none unread, the report still finds a changed exclude or global ignore file.
      const unread = unreadIgnoreFile(filter, ignoreFiles);
      const events: FileEvent[] = unread === undefined ? [] : [{ type: existsSync(unread) ? 'update' : 'delete', path: unread }];
      if (this.report(repoPath, filter, events)) leftOut = this.ignoredDirectoriesUnder(repoPath, dir);
    }
    notePrunedDirs(filter, leftOut);
    return this.syncIgnores(repoPath);
  }

  /**
   * Bring a repository's native ignores in line with its FileFilter after a
   * refresh -- the watcher's own (an ignore-file edit in its events) or the
   * indexer's (a full index, a re-registration). When the directories the
   * filter leaves out changed, the repository's subscriptions are dropped and
   * a new one is made (see resubscribe).
   */
  syncIgnores(repoPath: string): Promise<void> {
    return this.inTurn(repoPath, 'watcher: native ignores not updated; the filter still judges every event', async () => {
      const watched = this.subscriptions.get(repoPath);
      if (this.closing || watched?.filter === undefined) return;
      const ignored = nativelyIgnoredPaths(watched.filter);
      if (ignored.length === watched.ignored.length && ignored.every((p, i) => p === watched.ignored[i])) return;
      await this.resubscribe(repoPath, watched, ignored);
    });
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
      if (changed) await this.dropSubscription(dirPath);
      const folders = this.configDirs.get(dirPath);
      if (this.closing || folders === undefined || this.subscriptions.has(dirPath) || !existsSync(dirPath)) return;
      const others = `!(${folders.join('|')})`;
      await this.add(dirPath, undefined, [others, `${others}/**`]);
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
    try { await watched.sub.unsubscribe(); } catch { /* the directory is gone */ }
    for (const [dir, entry] of [...this.dirSubscriptions]) {
      if (entry.repo === root) await this.releaseDirectory(dir);
    }
  }

  /** The config directories that lie directly in a repository. */
  private configDirsOf(repoPath: string): string[] {
    return [...this.configDirs.keys()].filter(dir => dirname(dir) === repoPath);
  }

  /**
   * @parcel/watcher keeps one directory tree for each watched root, and a new
   * subscription made while an old one is alive reuses it: the new ignores
   * would add and remove no watch. So every subscription of the repository is
   * dropped first. What changed in between is read from disk -- files that
   * were not there before (a folder moved in keeps its files' times) or were
   * written since -- and deletions are left to the clean-up pass.
   */
  private async resubscribe(repoPath: string, watched: Watched, ignored: readonly string[]): Promise<void> {
    const since = Date.now() - CLOCK_SLACK_MS;
    const before = new Set(this.filesUnder(repoPath, repoPath));
    await watched.sub.unsubscribe();
    // The new subscription walks the whole tree, so the directory subscriptions are not needed again.
    for (const [dir, entry] of [...this.dirSubscriptions]) {
      if (entry.repo === repoPath) await this.releaseDirectory(dir);
    }
    try {
      watched.sub = await this.subscribe(repoPath, watched.filter, ignored);
      watched.ignored = ignored;
    } catch (err) {
      watched.sub = await this.subscribe(repoPath, watched.filter, watched.ignored);   // stay watched
      throw err;
    }
    // A file with a report still waiting (one the refresh let in) is read when it is handled.
    const waiting = new Set(this.pendingEvents.map(e => e.path));
    const missed: FileEvent[] = [];
    for (const file of this.filesUnder(repoPath, repoPath)) {
      if (waiting.has(file)) continue;
      try {
        if (!before.has(file)) missed.push({ type: 'create', path: file });
        else if (lstatSync(file).ctimeMs >= since) missed.push({ type: 'update', path: file });
      } catch { /* removed meanwhile: the clean-up pass sees to it */ }
    }
    this.report(repoPath, watched.filter, missed);
    for (const handler of this.refreshHandlers) handler(repoPath);
    void this.dropMissedWatches(repoPath);   // runs after this turn
    // One that appeared while nothing was subscribed sent no event.
    for (const dir of this.configDirsOf(repoPath)) void this.syncConfigDir(dir, { changed: false, report: true });
  }

  /** A directory the rules leave out that appeared after its parent was subscribed has a watch: drop it. */
  private dropWatchOnIgnored(repoPath: string, path: string): void {
    const filter = this.subscriptions.get(repoPath)?.filter;
    if (filter === undefined || !this.isLeftOutByRules(repoPath, path)) return;
    try { if (!lstatSync(path).isDirectory()) return; } catch { return; }
    notePrunedDirs(filter, [path]);
    void this.syncIgnores(repoPath);
  }

  /** Left out by the ignore rules. Not git's own directory (watched as before, and gaining
   *  subdirectories with every commit), nor `.insrc`, watched to see config folders appear. */
  private isLeftOutByRules(repoPath: string, dir: string): boolean {
    const rel = relative(repoPath, dir);
    return rel !== '.insrc' && !rel.split(sep).includes('.git') && this.isIgnored(repoPath, dir, true);
  }

  /** The directories under `dir` the ignore rules leave out, the topmost of each branch. The ignore files
   *  passed on the way are added to `ignoreFiles`. */
  private ignoredDirectoriesUnder(repoPath: string, dir: string, ignoreFiles: string[] = []): string[] {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return []; }
    // Not inside the repository's .insrc: its contents are left out by patterns, whatever is there.
    const insrc = join(repoPath, '.insrc');
    return entries.flatMap(e => {
      const path = join(dir, e.name);
      if (e.name === '.gitignore' && e.isFile()) ignoreFiles.push(path);
      if (!e.isDirectory() || e.name === '.git' || path === insrc) return [];
      return this.isLeftOutByRules(repoPath, path) ? [path] : this.ignoredDirectoriesUnder(repoPath, path, ignoreFiles);
    });
  }

  /** Protected: a test records the native ignores each subscription is made with. `owner` is the repository a
   *  nested-directory subscription belongs to (the repository itself for its own subscription). */
  protected subscribe(root: string, filter: FileFilter | undefined, ignored: readonly string[], owner: string = root): Promise<parcelWatcher.AsyncSubscription> {
    return this.subscribeFn(
      root,
      (_err, events) => this.onBackendEvents(owner, filter, events),
      // What the filter leaves out with no rule change in between never
      // reaches JS (no watches under node_modules/ either); everything else
      // is judged by the filter itself.
      { ignore: nativeIgnores(root, ignored, root === owner) },
    );
  }

  /** Events from a repository's subscription or from one of its directory subscriptions. */
  private onBackendEvents(owner: string, filter: FileFilter | undefined, events: readonly parcelWatcher.Event[]): void {
    if (!this.subscriptions.has(owner) && !this.adding.has(owner)) return;     // the repo was removed or the watcher closed: a late subscription delivers nothing
    const batch = events.map(e => ({ type: e.type as FileEventType, path: e.path }));
    this.report(owner, filter, batch);
    for (const e of events) {
      if (this.configDirs.has(e.path)) void this.syncConfigDir(e.path, { changed: e.type !== 'create', report: true });
      if (e.type === 'create') {
        this.dropWatchOnIgnored(owner, e.path);
        void this.adoptDirectory(owner, e.path);
      }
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
   * A directory that just appeared: when it has subdirectories, watch it ourselves (first, so a write between the
   * two steps is not lost), then report every file already in its tree.
   */
  private async adoptDirectory(repoPath: string, dir: string): Promise<void> {
    try {
      if (this.dirSubscriptions.has(dir) || this.isIgnored(repoPath, dir, true)) return;
      if (!lstatSync(dir).isDirectory()) return;          // lstat: a symbolic link is not a directory here
      const watched = this.subscriptions.get(repoPath);
      // Watches remade without what is left out here cover the new tree. They are remade only when the list
      // changes, which it does not for a folder back at a path already listed: that one needs its own watch.
      let remade = false;
      if (watched?.filter !== undefined) {
        const leftOut = this.ignoredDirectoriesUnder(repoPath, dir);
        if (leftOut.length > 0) {
          const listed = watched.ignored;
          notePrunedDirs(watched.filter, leftOut);
          await this.syncIgnores(repoPath);
          remade = watched.ignored !== listed;
        }
      }
      if (!remade && watched !== undefined && this.hasWatchableSubdirectory(repoPath, dir)) {
        const entry: DirEntry = { repo: repoPath, sub: null, settled: Promise.resolve() };
        this.dirSubscriptions.set(dir, entry);
        entry.settled = (async () => {
          try {
            // A config dir's ignores are patterns relative to its own root: none apply below it.
            const sub = await this.subscribe(dir, watched.filter, watched.filter === undefined ? [] : watched.ignored, repoPath);
            if (this.dirSubscriptions.get(dir) === entry && this.subscriptions.has(repoPath)) entry.sub = sub;
            else await sub.unsubscribe();                   // the repo or the directory went away meanwhile
          } catch (err) {
            if (this.dirSubscriptions.get(dir) === entry) this.dirSubscriptions.delete(dir);
            log.warn({ dir, err: err instanceof Error ? err.message : String(err) }, 'could not watch a new directory; its files are scanned once');
          }
        })();
        await entry.settled;
        await this.dropMissedWatches(repoPath, dir);
      }
      if (!this.subscriptions.has(repoPath)) return;
      const found = this.filesUnder(repoPath, dir).map(path => ({ type: 'create' as const, path }));
      this.report(repoPath, this.subscriptions.get(repoPath)?.filter, found);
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

  private hasWatchableSubdirectory(repoPath: string, dir: string): boolean {
    try {
      return readdirSync(dir, { withFileTypes: true })
        .some(e => e.isDirectory() && !this.isIgnored(repoPath, join(dir, e.name), true));
    } catch { return false; }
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

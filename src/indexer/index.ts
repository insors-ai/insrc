import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, extname, relative, sep, basename } from 'node:path';
import type { DbClient } from '../db/client.js';
import type { RegisteredRepo, RepoLastRun, IndexJob, ConfigScope, Entity, LLMProvider, Relation } from '../shared/types.js';
import type { SummariseDocResult } from '../analyze/summariser/index.js';
import { upsertEntities, listEntityFilesForRepo, deleteEntitiesForRepo, reconcileEntityVectors } from '../db/entities.js';
import {
  upsertRelations,
  deleteUnresolvedForRepo,
  listUnresolvedRelations,
} from '../db/relations.js';
import { beginFullIndexState, finishFullIndexState, markFullIndexUnfinished, addUncommittedFile, readIndexState, setEmbeddingAvailable, setUncommittedFiles } from '../db/index-state.js';
import { restoreCarriedDocSummaries } from '../db/doc-summaries.js';
import { restoreCarriedDocRelations } from '../db/doc-relations.js';
import { deleteCachedExplorationsForRepo } from '../db/exploration-cache.js';
import { runCrossFileResolver } from './cross-file-resolver.js';
import { withBackgroundHold } from '../shared/locks/maintenance-lock.js';
import { resolveExternalEndpoints } from './external-endpoints.js';
import { resolveMessagingEndpoints } from './messaging-endpoints.js';
import { detectSourceRoots } from './source-roots.js';
import { commitFile, entityU64ForId, getEntity } from '../db/entities.js';
import { writeOfRelation } from '../db/file-commit.js';
import { updateRepoStatus, lookupRepoId, UnregisteredRepoError } from '../db/repos.js';
import { bumpIndexRunDone, closeIndexRun, openIndexRun, readIndexRun, setIndexRunSelected } from './run-record.js';
import { SHARED_MODULES_REPO_ID } from '../shared/repo-namespaces.js';
import { embedEntities, embedText } from './embedder.js';
import { parseManifest } from './manifest.js';
import { resolveRelations } from './resolver.js';
import { getParser, supportedExtensions } from './parser/registry.js';
import { makeEntityId } from './parser/base.js';
// Side-effect imports — registers parsers so getParser() can find them
import './parser/typescript.js';
import './parser/python.js';
import './parser/go.js';
import './parser/java.js';
import './parser/scala.js';
import './parser/kotlin.js';
import './parser/c.js';
import './parser/cpp.js';
import './parser/rust.js';
import './parser/csharp.js';
import './parser/sql.js';
import './parser/artifact.js';
import { basenameParser } from './parser/artifact.js';
import { selectFile } from './file-selection.js';
import { runSubsystemPass } from './subsystem-pass.js';
import { asSubsystemsOutcome, SubsystemScheduler, type SchedulerClock, type SubsystemsOutcome } from './subsystem-scheduler.js';
import { Watcher } from './watcher.js';
import { createFileFilter, isGeneratedOrMinifiedFile, proposeIgnoreFile, refreshFileFilter, type CheapTierModel, type FileFilter } from './file-filter.js';
import { IndexQueue } from '../daemon/queue.js';
import { getLogger } from '../shared/logger.js';
import type { ConfigStore } from '../config/store.js';
import {
  parseConfigFrontmatter,
  stripFrontmatter,
} from '../config/frontmatter.js';
import {
  classifyConfigPath,
  configEntryId,
  inferNamespaceFromPath,
  formatScope,
  globalConfigDirs,
  projectConfigBase,
  CONFIG_CATEGORIES,
} from '../config/paths.js';

const log = getLogger('indexer');

// ---------------------------------------------------------------------------
// File walker — FileFilter is the one rule (Epic c2ba6fa6 s6)
// ---------------------------------------------------------------------------

/** Every file `filter` includes — the one rule for what the index holds,
 *  for a git repo and a plain folder alike (Epic c2ba6fa6 s6). */
function listRepoFiles(filter: FileFilter): string[] {
  return filter.listFiles();
}

/** Used in place of a real cheap-tier model when the daemon has not wired
 *  one in: `proposeIgnoreFile` treats the immediate rejection exactly like
 *  a real model failure, writing the plain fallback ignore file (ac7). */
const NO_MODEL: CheapTierModel = {
  complete: () => Promise.reject(new Error('no cheap-tier model configured')),
};

/**
 * Entities the backfill embeds and writes per round (Epic c2ba6fa6 s2), set
 * from t11's measurement on this repository's vector table (80,043 rows, 1024
 * dims; medians of 5): an upsert of 1 row took 25 ms, of 16 rows 29 ms, of 256
 * rows 49 ms (a plain add: 11 ms and 31 ms; a delete of 16 ids ~15 ms). The
 * write is nearly a fixed cost per call, and a round is one delete plus one add
 * (ISSUE-8c7d75b0), so 256 per round keeps the backfill's write time to ~0.2 ms per
 * entity while a round's embedding (16 Ollama batches) still finishes in
 * seconds, which bounds the work redone after a crash mid-round.
 */
const BACKFILL_BATCH = 256;

function contentHash(source: string): string {
  return createHash('sha256').update(source).digest('hex').slice(0, 16);
}

// ---------------------------------------------------------------------------
// IndexerService
// ---------------------------------------------------------------------------

/**
 * The check of a file's presence the index clean-up uses. Returns when
 * the file can be stat'ed and throws the file system's error otherwise;
 * the error's `code` decides between "absent" and "could not be told".
 */
export type FilePresenceCheck = (filePath: string) => void;

const statPresence: FilePresenceCheck = filePath => { statSync(filePath); };

/** Error codes that mean the file is not there: no such entry, or a
 *  directory on its path has been replaced by a file. */
const ABSENT_CODES = new Set(['ENOENT', 'ENOTDIR']);

/** How many stored files the clean-up compares between two yields of the event loop. */
const RECONCILE_YIELD_EVERY = 500;

/** What one index clean-up pass did (see `IndexerService.reconcileRepo`). */
export interface ReconcileResult {
  /** Stored files of the repo that were compared with the disk. */
  readonly compared: number;
  /** Files removed because they are no longer on disk. */
  readonly removedAbsent: number;
  /** Files removed because the repo's ignore list excludes them. */
  readonly removedIgnored: number;
  /** Files kept because their presence could not be determined. */
  readonly notChecked: number;
}

/** The counts of a pass while it runs. */
type ReconcileCounts = { -readonly [K in keyof ReconcileResult]: ReconcileResult[K] };

/** Whether a pass has begun writing to the store. */
interface ReconcileProgress { removalStarted: boolean }

/**
 * What the indexer uses of its queue: the IndexQueue itself on the thread that
 * hosts it, or, on the document-summary worker (Epic 86197ac6 s2), a view over
 * the indexing shared block whose single-document edits are taken from the
 * code-indexing worker's queue, which answers asynchronously.
 */
export interface IndexerQueue {
  enqueue(job: IndexJob): void;
  takeDocSummaryEdit(): { kind: 'doc-summarise-entity'; entityId: string } | undefined | Promise<{ kind: 'doc-summarise-entity'; entityId: string } | undefined>;
  readonly isStopping: boolean;
  readonly isIndexIdle: boolean;
  waitForIndexIdle(): Promise<void>;
}

export class IndexerService {
  private readonly db:      DbClient;
  private readonly queue:   IndexerQueue;
  /** When subsystem passes run (ISSUE-7d42b5dc): pacing by actual start, retry with back-off. */
  private readonly subsystems = new SubsystemScheduler({
    graphComplete: async repoPath => (await readIndexState(repoPath))?.graphComplete === true,
    enqueue:       repoPath => this.queue.enqueue({ kind: 'subsystems', repoPath }),
    isStopping:    () => this.queue.isStopping,
    clock:         this.subsystemSchedulerClock(),
  });
  /** When document-relations passes run (Epic c2ba6fa6 s10): the same pacing and retry, its own state. */
  private readonly docRelations = new SubsystemScheduler({
    graphComplete: async repoPath => (await readIndexState(repoPath))?.graphComplete === true,
    enqueue:       repoPath => this.queue.enqueue({ kind: 'doc-relations', repoPath }),
    isStopping:    () => this.queue.isStopping,
    clock:         this.docRelationsSchedulerClock(),
  });
  private readonly watcher: Watcher;
  private readonly supported: Set<string>;
  private readonly configStore: ConfigStore | null;
  /** Per-repo settle timer for the cross-file resolver pass (Phase 5).
   *  Each per-file index resets the repo's timer; when 2 s elapses with
   *  no further events for that repo, the cross-file pass runs over the
   *  files touched in the window. */
  private readonly settleTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private readonly settleScopeFiles: Map<string, Set<string>> = new Map();
  /** The settle passes running now (a test waits for them). */
  private readonly settlePasses: Set<Promise<void>> = new Set();

  /**
   * Set of registered repo root paths -- the source of truth for
   * `repoForFile()`. Maintained in lockstep with `watcher.addRepo()`
   * / `removeRepo()`. The earlier `repoForFile()` walked up the
   * filesystem looking for `.git / package.json / go.mod` markers,
   * which silently picked up nested package.json files (e.g.
   * `src/insrc/package.json` under the IDE workspace) and
   * auto-allocated phantom Repo registry entries for the subdir
   * paths. Now we restrict to the explicitly-registered roots.
   */
  private readonly registeredRepos: Set<string> = new Set();
  /** One FileFilter per registered repo (Epic c2ba6fa6 s6) -- built once at
   *  registration / daemon start, reused everywhere so the full walk, a
   *  single file event, and the clean-up pass all agree without rebuilding
   *  (a repo walk + a git subprocess call) on every event. Refreshed on an
   *  ignore-file edit (Story s6/t10) and on every full index. */
  private readonly repoFilters: Map<string, FileFilter> = new Map();
  /** See the constructor's `cheapTierModel` parameter. */
  private readonly cheapTierModel: CheapTierModel;
  /** The running document-summary sweep's progress (summarySweepProgress). */
  private sweepProgress: { repoPath: string; done: number; total: number } | undefined = undefined;

  /** How long to wait after the last file event before kicking the
   *  cross-file pass on the incremental path. Sits *on top of* the
   *  watcher's existing 200 ms event-debounce. */
  private readonly settleWindowMs: number;

  /** How the clean-up pass asks whether a stored file is still on disk. */
  private readonly filePresence: FilePresenceCheck;

  constructor(
    db: DbClient,
    queue: IndexerQueue,
    watcher: Watcher,
    configStore?: ConfigStore | undefined,
    settleWindowMs: number = 2000,
    filePresence: FilePresenceCheck = statPresence,
    /** The cheap-tier model `proposeIgnoreFile` asks when a newly-added
     *  repository has no root ignore file (Epic c2ba6fa6 s6/ac6). Absent,
     *  every repository still gets the plain fallback ignore file --
     *  `proposeIgnoreFile` itself never fails the add either way. */
    cheapTierModel?: CheapTierModel | undefined,
  ) {
    this.db             = db;
    this.queue          = queue;
    this.watcher        = watcher;
    this.supported      = new Set(supportedExtensions());
    this.configStore    = configStore ?? null;
    this.settleWindowMs = settleWindowMs;
    this.filePresence   = filePresence;
    this.cheapTierModel = cheapTierModel ?? NO_MODEL;
  }

  /**
   * Called once on daemon startup.
   * Starts watching all repos and enqueues full-index for pending ones.
   */
  async start(repos: RegisteredRepo[]): Promise<void> {
    log.info({ repos: repos.length }, 'indexer starting');
    // Before any job runs: the graph and the vector table agree again (Epic
    // c2ba6fa6 s2). A vector store that cannot be read must not stop the
    // indexer; the backfill and the next start try again.
    try {
      await reconcileEntityVectors();
    } catch (err) {
      log.warn({ err: err instanceof Error ? err.message : String(err) }, 'graph/vector reconciliation failed at start');
    }
    // A live ignore-rule change: the clean-up pass removes every stored file
    // the new rules leave out -- also one indexed after the filter was last
    // rebuilt, which the refresh's own 'left' list cannot name (s6 review).
    this.watcher.onFilterRefreshed?.(repoPath => this.queue.enqueue({ kind: 'reconcile', repoPath }));
    this.watcher.onEvents(events => {
      for (const e of events) {
        // Check if this is a config file event
        const configScope = classifyConfigPath(e.path);
        if (configScope && e.path.endsWith('.md')) {
          this.queue.enqueue({
            kind: 'config-file',
            filePath: e.path,
            scope: configScope,
            event: e.type,
          });
          continue;
        }

        if (this.supported.has(extname(e.path).toLowerCase()) || basenameParser.handles(e.path)) {
          this.queue.enqueue({ kind: 'file', filePath: e.path, event: e.type });
        }
      }
    });

    for (const repo of repos) {
      // Defense-in-depth: `listRepos()` already filters out
      // `kind: 'shared-modules'` rows, but the indexer is also fed
      // by direct registry pokes (tests, recovery hooks) so we
      // re-check here. shared-modules rows have `path: ''` -- the
      // watcher would fail `subscribe()` on it, and the recovery
      // path would loop trying to `fullIndex()` a non-directory.
      if (repo.kind === 'shared-modules') {
        log.debug({ namespace: repo.namespace }, 'skipping synthetic shared-modules registry row');
        continue;
      }

      this.registeredRepos.add(repo.path);
      await this.ensureRootIgnoreFile(repo.path, 'daemon start');
      // FileFilter is the one rule (Epic c2ba6fa6 s6) -- built fresh on
      // every daemon start, not persisted.
      await this.watcher.addRepo(repo.path, this.refreshedFileFilter(repo.path));

      if (
        repo.status === 'pending' ||
        repo.status === 'error' ||
        (repo.status === 'indexing' && !repo.lastIndexed) ||
        // A full index that never finished (interrupted, or none since the
        // index-state change) is redone from scratch (Epic c2ba6fa6 s1).
        (await readIndexState(repo.path))?.fullIndexFinished !== true
      ) {
        // 'pending':                 freshly-added repo, never indexed
        // 'error':                   prior run failed (e.g. resolver exception); retry on
        //                            startup since most error paths are code bugs that
        //                            shipped a fix in the deployed daemon. If the error
        //                            is persistent, operator sees it in the next-run logs.
        // 'indexing' && !lastIndexed: prior run was killed mid-pass before the first
        //                            successful checkpoint.
        log.info({ repo: repo.path, status: repo.status }, 'enqueuing full index (incomplete)');
        this.queue.enqueue({ kind: 'full', repoPath: repo.path });
      } else if (repo.status === 'ready' && repo.lastIndexed) {
        // Delta indexing: find files modified since last index
        const delta = this.detectDelta(repo.path, repo.lastIndexed);
        if (delta.length > 0) {
          log.info({ repo: repo.path, changed: delta.length }, 'delta index on startup');
          for (const filePath of delta) {
            this.queue.enqueue({ kind: 'file', filePath, event: 'update' });
          }
          // Update lastIndexed so next startup doesn't re-scan the same files
          await updateRepoStatus(this.db, repo.path, 'ready', new Date().toISOString());
        } else {
          log.info({ repo: repo.path }, 'no changes since last index');
        }
        // The delta only adds and updates. Files deleted, or put under an
        // ignored directory, while the daemon was not watching are removed
        // by the clean-up pass -- queued, so start-up does not wait for it.
        this.queue.enqueue({ kind: 'reconcile', repoPath: repo.path });
      }
      // The vector backfill, in its own lane, after the start-up reconciliation (Epic c2ba6fa6 s2).
      this.queue.enqueue({ kind: 'reembed', repoPath: repo.path });

      // Watch project config dir if it exists
      const projectConfig = projectConfigBase(repo.path);
      if (existsSync(projectConfig)) {
        await this.watcher.addConfigDir(projectConfig, CONFIG_CATEGORIES);
      }
    }

    // Watch global config dirs and enqueue initial config index
    if (this.configStore) {
      for (const dir of globalConfigDirs()) {
        if (existsSync(dir)) {
          await this.watcher.addConfigDir(dir);
        }
      }
      this.queue.enqueue({ kind: 'config-full', scope: { kind: 'global' } });
    }
  }

  /**
   * Detect files modified since last index using mtime comparison.
   * Returns absolute paths of files that need re-indexing.
   * Content-hash check in indexFile() will skip files that were
   * touched but not actually changed (e.g. `touch` or save-without-edit).
   */
  private detectDelta(repoPath: string, lastIndexed: string): string[] {
    const sinceMs = new Date(lastIndexed).getTime();
    if (Number.isNaN(sinceMs)) return [];

    const allFiles = listRepoFiles(this.fileFilterFor(repoPath));
    const changed: string[] = [];

    for (const filePath of allFiles) {
      const ext = extname(filePath).toLowerCase();
      if (!this.supported.has(ext) && !basenameParser.handles(filePath)) continue;

      try {
        const mtime = statSync(filePath).mtimeMs;
        if (mtime > sinceMs) {
          changed.push(filePath);
        }
      } catch {
        // File may have been deleted between ls-files and stat — skip
      }
    }

    return changed;
  }

  /** The repo's cached FileFilter, built fresh and cached when none is held
   *  yet (Epic c2ba6fa6 s6). Registration and a full index always build a
   *  new one (the repo may have changed since any previous build); every
   *  other caller reuses the cached instance. */
  private fileFilterFor(repoPath: string): FileFilter {
    let filter = this.repoFilters.get(repoPath);
    if (filter === undefined) {
      filter = createFileFilter(repoPath);
      this.repoFilters.set(repoPath, filter);
    }
    return filter;
  }

  /** The repo's FileFilter rebuilt from disk (created and cached when none
   *  is held) -- used at registration and by a full index, both of which
   *  already walk the whole repo so the extra build is not wasted work. */
  private refreshedFileFilter(repoPath: string): FileFilter {
    // The held instance is refreshed in place: the watcher holds the same
    // object and refreshes it on an ignore-file edit (s6/t10), so a new one
    // here would leave the two judging by different rules.
    const held = this.repoFilters.get(repoPath);
    if (held !== undefined) {
      refreshFileFilter(held, 'a full index or registration');
      void this.watcher.syncIgnores?.(repoPath);
      return held;
    }
    const filter = createFileFilter(repoPath);
    this.repoFilters.set(repoPath, filter);
    return filter;
  }

  /** A registered repository with no root ignore file gets one proposed by
   *  the cheap tier (or the plain fallback) before its FileFilter is built --
   *  at registration (ac6), and at start-up and before a full index for a
   *  repository registered before Story s6, which until then relied on the
   *  retired built-in list of directory names (user decision 2026-11-01, s6
   *  code review). An existing root ignore file is never touched (ac8), and
   *  this never fails: proposeIgnoreFile does not throw. */
  private async ensureRootIgnoreFile(repoPath: string, when: string): Promise<void> {
    if (existsSync(join(repoPath, '.gitignore'))) return;
    const proposal = await proposeIgnoreFile(repoPath, this.cheapTierModel);
    if (proposal.written) {
      log.info({ repo: repoPath, source: proposal.source, reason: proposal.reason }, `${when}: root ignore file created`);
    }
  }

  /** Add a repo: start watching + enqueue full index. */
  async addRepo(repoPath: string): Promise<void> {
    log.info({ repo: repoPath }, 'repo added, enqueuing full index');
    this.registeredRepos.add(repoPath);
    // A repo with no root ignore file gets one before the FileFilter below
    // reads it, so the first index already sees it (ac6, Epic c2ba6fa6 s6).
    await this.ensureRootIgnoreFile(repoPath, 'repo added');
    // FileFilter is the one rule (Epic c2ba6fa6 s6).
    await this.watcher.addRepo(repoPath, this.refreshedFileFilter(repoPath));
    this.queue.enqueue({ kind: 'full', repoPath });

    // Watch project config dir if it exists
    const projectConfig = projectConfigBase(repoPath);
    if (existsSync(projectConfig) && this.configStore) {
      await this.watcher.addConfigDir(projectConfig, CONFIG_CATEGORIES);
      this.queue.enqueue({ kind: 'config-full', scope: { kind: 'project', repoPath } });
    }
  }

  /** Remove a repo: stop watching. (DB cleanup handled by repos.removeRepo caller.) */
  async removeRepo(repoPath: string): Promise<void> {
    log.info({ repo: repoPath }, 'repo removed');
    this.registeredRepos.delete(repoPath);
    this.repoFilters.delete(repoPath);
    await this.watcher.removeRepo(repoPath);
  }

  /**
   * Process a single IndexJob — called by the queue worker loop. Resolves the
   * job's outcome where it has one (a subsystems job's, for the scheduler).
   */
  async processJob(job: IndexJob): Promise<unknown> {
    switch (job.kind) {
      case 'full':           await this.fullIndex(job.repoPath);            break;
      case 'file':           await this.fileEvent(job.filePath, job.event); break;
      case 'reembed':        await this.reembed(job.repoPath);             break;
      case 'reconcile':      await this.reconcileJob(job.repoPath);        break;
      case 'config-full':    await this.configFullIndex(job.scope);         break;
      case 'config-file':    await this.configFileEvent(job.filePath, job.scope, job.event); break;
      case 'config-reindex': await this.configReindex(job.scope);           break;
      case 'doc-summarise-repo':   await this.docSummariseRepo(job.repoPath);   break;
      case 'doc-summarise-entity': await this.docSummariseEntity(job.entityId); break;
      case 'subsystems':           return this.subsystemPass(job.repoPath);
      case 'doc-relations':        return this.docRelationsPass(job.repoPath);
      case 'doc-relations-measure': return this.docRelationsMeasure(job.repoPath, job.setHash);
    }
  }

  // -------------------------------------------------------------------------
  // Job handlers
  // -------------------------------------------------------------------------

  /**
   * The `reconcile` job: the clean-up pass for one repo, then -- only when
   * it removed something -- one whole-repo resolver run and the removal of
   * the repo's cached exploration results, all inside the job. It arms no
   * settle timer: the settle pass runs on a timer outside the queue, and
   * one per removed file would mean one whole-repo resolver run per file.
   */
  private async reconcileJob(repoPath: string): Promise<void> {
    const counts: ReconcileCounts = { compared: 0, removedAbsent: 0, removedIgnored: 0, notChecked: 0 };
    const progress: ReconcileProgress = { removalStarted: false };
    // A store failure part-way leaves the files before it removed (and
    // possibly part of the file it failed on), and a later pass no longer
    // sees them as stale: what follows the removals is done for them here,
    // before the failure is rethrown. The first failure is the job's.
    let failure: unknown;
    const attempt = async (what: string, step: () => Promise<void>): Promise<void> => {
      try {
        await step();
      } catch (err) {
        if (failure === undefined) {
          failure = err;
        } else {
          log.warn(
            { repo: repoPath, err: err instanceof Error ? err.message : String(err) },
            `index clean-up: ${what} failed after an earlier failure`,
          );
        }
      }
    };

    await attempt('the pass', () => this.reconcileInto(repoPath, counts, progress));
    if (progress.removalStarted) {
      // The cache key carries the repo's lastIndexed, which this job does
      // not stamp; without this an exploration cached before the clean-up
      // could still answer with the removed files. Dropped BEFORE the
      // resolver run so that a resolver failure cannot leave it in place.
      await attempt('dropping the cached explorations', () => deleteCachedExplorationsForRepo(repoPath));
      await attempt('the resolver run', () => this.resolveAfterReconcile(repoPath));
    }
    // Every clean-up -- the one each daemon start queues included -- queues the
    // subsystem pass, so a summary that failed is retried even when the
    // repository is never edited again (s8 review); the pass is cheap when the
    // groups are current and every summary is written.
    await attempt('queueing the subsystem pass', () => this.enqueueSubsystemsIfComplete(repoPath));
    log.info({ repo: repoPath, ...counts }, 'index clean-up complete');
    this.queue.enqueue({ kind: 'reembed', repoPath });
    if (failure !== undefined) throw failure;
  }

  /**
   * Compare the files the store holds for `repoPath` with the disk and
   * the repo's ignore list, and remove the stale ones: a file that is no
   * longer on disk, or that has a path segment (relative to the repo) in
   * the ignore list. Only THIS repo's entities and unresolved relations
   * of the file go -- the watcher's file deletes match a path in every
   * repo, which would strip a nested repo's entities for files it does
   * not ignore. Runs no resolver and touches no cache; the callers
   * (`reconcileJob`, `fullIndex`) do what has to follow.
   */
  async reconcileRepo(repoPath: string): Promise<ReconcileResult> {
    const counts: ReconcileCounts = { compared: 0, removedAbsent: 0, removedIgnored: 0, notChecked: 0 };
    await this.reconcileInto(repoPath, counts, { removalStarted: false });
    return counts;
  }

  /** The pass behind `reconcileRepo`. Counts into `counts` as it goes and
   *  sets `progress.removalStarted` before the first store write, so a
   *  caller still knows something may be gone when a store call throws. */
  private async reconcileInto(
    repoPath: string,
    counts: ReconcileCounts,
    progress: ReconcileProgress,
  ): Promise<void> {
    // A repo whose root is away (unmounted volume, moved directory) would
    // make every stored file look deleted. Remove nothing.
    let rootIsDir = false;
    try { rootIsDir = statSync(repoPath).isDirectory(); } catch { rootIsDir = false; }
    if (!rootIsDir) {
      log.warn({ repo: repoPath }, 'index clean-up skipped: repo root is not a directory');
      return;
    }

    const filter = this.fileFilterFor(repoPath);
    const stored = await listEntityFilesForRepo(this.db, repoPath);

    // Phase 1: decide, without writing. Nothing is removed until the whole
    // repo has been looked at, because of the check that follows.
    const stale: Array<{ file: string; ids: string[]; reason: 'absent' | 'ignored' }> = [];
    let anyOnDisk = false;
    let absent = 0;
    for (const [file, ids] of stored) {
      counts.compared++;
      // The presence check is a synchronous stat: hand the event loop back
      // now and then so IPC requests are not held behind a large repo.
      if (counts.compared % RECONCILE_YIELD_EVERY === 0) {
        await new Promise<void>(resolveYield => setImmediate(resolveYield));
      }

      // A generated/minified file is kept unindexed by the full walk's own
      // not-code check (file-selection.ts), not removed here as "ignored"
      // -- the clean-up pass's "ignored" reason is the gitignore-rule (and
      // .insrc) decision alone, unchanged from before this Story.
      const ignored = !filter.includes(file) && !isGeneratedOrMinifiedFile(file);
      // An ignored file goes whether or not it exists; it is stat'ed only
      // while no stored file has been seen on disk yet (see below).
      let onDisk: boolean | null = null;
      if (!ignored || !anyOnDisk) {
        try {
          this.filePresence(file);
          onDisk = true;
        } catch (err) {
          const code = (err as NodeJS.ErrnoException | null)?.code;
          if (code !== undefined && ABSENT_CODES.has(code)) {
            onDisk = false;
          } else if (!ignored) {
            // Permission / IO error: presence unknown, so keep the file.
            counts.notChecked++;
            log.debug({ file, code }, 'index clean-up: presence not determined, keeping');
          }
        }
      }
      if (onDisk === true) anyOnDisk = true;

      if (ignored) {
        stale.push({ file, ids, reason: 'ignored' });
      } else if (onDisk === false) {
        stale.push({ file, ids, reason: 'absent' });
        absent++;
      }
    }

    // An unmounted volume often leaves its mount point behind as an empty
    // directory, which passes the root check above. If files look deleted
    // and NOT ONE stored file is on disk, the repo is taken to be away and
    // nothing is removed -- a wrong guess here would empty the whole index.
    if (absent > 0 && !anyOnDisk) {
      log.warn(
        { repo: repoPath, compared: counts.compared, absent },
        'index clean-up skipped: none of the stored files is on disk (repo looks unmounted or moved)',
      );
      return;
    }

    // Phase 2: remove.
    for (const { file, ids, reason } of stale) {
      progress.removalStarted = true;
      await this.removeStoredFile(repoPath, file, ids);
      if (reason === 'absent') counts.removedAbsent++; else counts.removedIgnored++;
    }
  }

  /**
   * Remove what `repoPath` holds for one stale file. The unresolved
   * relations go first: the pass finds files through their entities, so
   * rows left behind by a stop between the two writes would never be
   * visited again, while entities left behind are found by the next pass.
   */
  protected async removeStoredFile(repoPath: string, file: string, ids: readonly string[]): Promise<void> {
    // One commit: the file's entities, relationships and pending rows go together (Epic c2ba6fa6 s2).
    void ids;
    await commitFile({ repoPath, filePath: file, contentHash: null, entities: [], relations: [] });
    await this.reReadCitingDocuments(repoPath, file);
  }

  /**
   * After a file's removal (s10): its incoming document links went back to
   * pending awaiting its file entity. Each markdown document holding one is
   * read again, so its link is written as 'no-candidate' and the repository
   * does not stay incomplete on a link to a file that is gone.
   */
  protected async reReadCitingDocuments(repoPath: string, filePath: string): Promise<void> {
    const rows = await listUnresolvedRelations(this.db, repoPath, undefined, { awaiting: [makeEntityId(repoPath, filePath, 'file', filePath)] });
    const docs = new Set(rows.filter(r => r.kind === 'REFERENCES' && /\.mdx?$/i.test(r.fromFile) && r.fromFile !== filePath).map(r => r.fromFile));
    for (const doc of docs) this.queue.enqueue({ kind: 'file', filePath: doc, event: 'update' });
    if (docs.size > 0) log.debug({ file: filePath, documents: docs.size }, 'documents citing a removed file queued for re-reading');
  }

  /**
   * The resolver work that follows a clean-up that removed files: one
   * whole-repo cross-file pass, then the two endpoint passes (non-fatal,
   * as in the settle pass).
   */
  protected async resolveAfterReconcile(repoPath: string): Promise<void> {
    const fileFilter = this.fileFilterFor(repoPath);
    const sourceRoots = detectSourceRoots(repoPath, fileFilter);
    const cf = await runCrossFileResolver({ db: this.db, repoRoot: repoPath, sourceRoots, mode: 'repository', fileFilter });
    log.info({ repo: repoPath, ...cf }, 'cross-file pass after index clean-up');
    try {
      await resolveExternalEndpoints({ db: this.db, repo: repoPath });
    } catch (err) {
      log.warn(
        { repo: repoPath, err: err instanceof Error ? err.message : String(err) },
        'external-endpoint pass after index clean-up failed (non-fatal)',
      );
    }
    try {
      await resolveMessagingEndpoints({ db: this.db, repo: repoPath });
    } catch (err) {
      log.warn(
        { repo: repoPath, err: err instanceof Error ? err.message : String(err) },
        'messaging-endpoint pass after index clean-up failed (non-fatal)',
      );
    }
    await this.enqueueSubsystemsIfComplete(repoPath);
  }

  /**
   * Queue the subsystem pass (Epic c2ba6fa6 s8) when the repository's graph is
   * complete: after a full index, a settle or a clean-up. The pass itself does
   * nothing when its stored groups are of the current generation.
   */
  /**
   * The subsystem pass for one repository, yielding to code work and stopping
   * on shutdown as the document sweep does (a seam: a test overrides it).
   */
  protected async subsystemPass(repoPath: string): Promise<SubsystemsOutcome> {
    const r = await runSubsystemPass({
      db: this.db, repoPath, provider: this.subsystemProvider(),
      waitForCodeIdle: () => this.queue.waitForIndexIdle(),
      isCodeIdle:      () => this.queue.isIndexIdle,
      shouldStop:      () => this.queue.isStopping,
    });
    return {
      summariesFailed: r.summariesFailed, stopped: r.stopped, startedAt: r.startedAt,
      ...((r.reason === 'graph-incomplete' || r.reason === 'superseded') && { grouped: false }),
    };
  }

  /** The summaries' model: undefined is the cheap tier (a seam: the stub summary worker runs none). */
  protected subsystemProvider(): LLMProvider | undefined {
    return undefined;
  }

  /**
   * Request a subsystem pass: the scheduler queues it now or when pacing allows
   * (ISSUE-7d42b5dc). Only the IndexerService that owns the queue requests.
   */
  protected async enqueueSubsystemsIfComplete(repoPath: string): Promise<void> {
    await this.subsystems.request(repoPath);
    // The document-relations pass (s10) follows the same triggers: it too starts only from a complete graph.
    await this.docRelations.request(repoPath);
  }

  /**
   * The document-relations pass for one repository (Epic c2ba6fa6 s10): its
   * outcome is a SubsystemsOutcome for the scheduler, or a non-outcome (the
   * provider is unavailable), which the scheduler counts as a failed pass.
   * A seam: a test overrides it.
   */
  protected async docRelationsPass(repoPath: string): Promise<unknown> {
    const { runDocRelationsPass } = await import('./doc-relations-pass.js');
    return runDocRelationsPass({
      repoPath,
      waitForCodeIdle: () => this.queue.waitForIndexIdle(),
      isCodeIdle:      () => this.queue.isIndexIdle,
      shouldStop:      () => this.queue.isStopping,
    });
  }

  /** The measurement against the repository's hand-checked set (Epic c2ba6fa6 s10). A seam: a test overrides it. */
  protected async docRelationsMeasure(repoPath: string, setHash: string): Promise<unknown> {
    const { runDocRelationsMeasurement } = await import('./doc-relations-measure.js');
    return runDocRelationsMeasurement({ repoPath, setHash, shouldStop: () => this.queue.isStopping });
  }

  /**
   * Run one queued job for the queue driver, telling the subsystem scheduler
   * when a subsystems job starts and how it ended -- its outcome, wherever it
   * ran (here, or on the document-summary worker), or a failure.
   */
  async runQueuedJob(job: IndexJob, run: () => Promise<unknown>): Promise<void> {
    // A subsystems or doc-relations job (s10) tells its own scheduler when it starts and how it ended: an
    // outcome, or undefined (a failure, an abandoned worker reply, an unavailable provider) -- a failed pass.
    const scheduler = job.kind === 'subsystems' ? this.subsystems : job.kind === 'doc-relations' ? this.docRelations : undefined;
    if (scheduler === undefined || !('repoPath' in job)) { await run(); return; }
    scheduler.started(job.repoPath);
    let outcome: SubsystemsOutcome | undefined;
    try {
      outcome = asSubsystemsOutcome(await run());
    } finally {
      scheduler.finished(job.repoPath, outcome);
    }
  }

  /** The subsystem scheduler's time and timers: the real ones (a seam for tests). */
  protected subsystemSchedulerClock(): SchedulerClock | undefined {
    return undefined;
  }

  /** The document-relations scheduler's time and timers: the real ones (a seam for tests). */
  protected docRelationsSchedulerClock(): SchedulerClock | undefined {
    return undefined;
  }

  /** Stop: clear the subsystem scheduler's timers (both stop paths call it). */
  disposeSubsystemScheduler(): void {
    this.subsystems.dispose();
    this.docRelations.dispose();
  }

  /** Test seam: the document-relations scheduler's armed timers. */
  _docRelationsTimersForTest(): { pacing: number; retry: number } {
    return this.docRelations._timersForTest();
  }

  /** Test seam: how many per-repo settle timers are armed. */
  _armedSettleTimersForTest(): number {
    return this.settleTimers.size;
  }

  /** Test seam: resolves once every settle pass that has started has ended. */
  async _settlePassesDoneForTest(): Promise<void> {
    while (this.settlePasses.size > 0) await Promise.all([...this.settlePasses]);
  }

  /** Test seam: runs right after a full index's repository delete (a test makes it throw). */
  protected async _afterRepositoryDeleteForTest(_repoPath: string): Promise<void> {}

  /** The registry status writes of a full index, in one place (a test counts them). */
  protected async writeIndexStatus(
    repoPath: string,
    status: RegisteredRepo['status'],
    lastIndexed?: string,
    errorMsg?: string,
    lastRun?: RepoLastRun,
  ): Promise<void> {
    await updateRepoStatus(this.db, repoPath, status, lastIndexed, errorMsg, lastRun);
  }

  private async fullIndex(repoPath: string): Promise<void> {
    log.info({ repo: repoPath }, 'full index started');
    await this.writeIndexStatus(repoPath, 'indexing');
    // How far the run has got, held in memory for readers (src/indexer/run-record.ts).
    // Its final figures are written once, with the final status; never per file.
    openIndexRun(repoPath);
    const lastRunOf = (outcome: RepoLastRun['outcome'], error?: string): RepoLastRun => {
      const view = readIndexRun(repoPath);
      return {
        startedAt:     view?.startedAt ?? Date.now(),
        endedAt:       Date.now(),
        filesSelected: view?.filesSelected ?? 0,
        filesDone:     view?.filesDone ?? 0,
        outcome,
        ...(error !== undefined ? { error } : {}),
      };
    };

    try {
      let fileCount = 0;
      let skipped = 0;
      let total = 0;
      const t0 = Date.now();

      // A full index rebuilds the repository from scratch (Epic c2ba6fa6 s1):
      // the relationships other repositories hold into it go back to pending
      // (the cross-file pass completes them), then every row it holds in both
      // stores goes, cached explorations included. Its document summaries are
      // carried across (ISSUE-dced4385) and written back below for every
      // document whose body is unchanged; the doc-summarise-repo job queued
      // at the end summarises only the changed and new ones. Marked unfinished
      // first, so a crash after the delete is redone at start-up.
      await markFullIndexUnfinished(repoPath);
      const { returnedToPending, carriedDocSummaries } = await deleteEntitiesForRepo(
        this.db, repoPath, { returnIncomingToPending: true, carryDocSummaries: true },
      );
      await this._afterRepositoryDeleteForTest(repoPath);
      await deleteUnresolvedForRepo(this.db, repoPath);
      await beginFullIndexState(repoPath);
      log.info({ repo: repoPath, returnedToPending, carriedDocSummaries }, 'full index: repository rows deleted');

      // FileFilter (Epic c2ba6fa6 s6) is the one rule for what the walk
      // holds; selectFile() asks the same filter, so a listed file is never
      // 'excluded-by-ignore' -- only not-code / generated / artifact remain.
      await this.ensureRootIgnoreFile(repoPath, 'full index');
      const filter = this.refreshedFileFilter(repoPath);
      const files = listRepoFiles(filter);
      const supported: string[] = [];
      let notCode = 0;
      for (const filePath of files) {
        if (selectFile(filePath, filter) === 'selected') supported.push(filePath);
        else notCode++;
      }
      setIndexRunSelected(repoPath, supported.length);
      log.info(
        { repo: repoPath, total: files.length, supported: supported.length, notCode },
        'full index: files to process',
      );

      const uncommitted: string[] = [];
      for (const filePath of supported) {
        total++;
        if (total % 50 === 0 || total === 1) {
          log.info({ repo: repoPath, progress: `${total}/${supported.length}`, fileCount, skipped }, 'full index: progress');
        }
        try {
          // Nothing of the repository is stored now: no unchanged-hash skip, no per-file delete.
          const indexed = await this.indexFile(filePath, repoPath, false, { fresh: true });
          // A selected file always has a parser, so false means its read failed.
          if (indexed) fileCount++; else { skipped++; uncommitted.push(filePath); }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          log.error({ file: filePath, err: msg }, 'full index: file error (skipping)');
          skipped++;
          uncommitted.push(filePath);
        }
        bumpIndexRunDone(repoPath);
        // (LMDB substrate: no periodic checkpoint needed -- there's no
        // buffer pool to evict and msync runs at every txn commit.)

        // Periodic Lance compaction. addEntityEmbeddings creates a
        // new transaction + data file per source file; over a long
        // pass the manifest version count grows linearly and per-
        // commit fsync time grows with it. Empirically: Hadoop run
        // degraded from 3.8 to 5.1 s/file by file 2000. Every 500
        // files, run the VACUUM-equivalent so the per-write cost
        // stays flat. Cheap when nothing's accumulated; non-fatal on
        // error.
        if (total % 500 === 0) {
          try {
            // Under the vector lock: the backfill lane may be writing (ISSUE-8c7d75b0 review).
            const { compactEntityVectors } = await import('../db/entities.js');
            const r = await compactEntityVectors();
            log.info({ repo: repoPath, progress: total, ...r }, 'lance entity_vec compacted');
          } catch (err) {
            log.warn({ repo: repoPath, progress: total, err: err instanceof Error ? err.message : String(err) }, 'lance compact failed (non-fatal)');
          }
        }
      }

      await setUncommittedFiles(repoPath, uncommitted);

      // The repository entity, so the manifest's DEPENDS_ON edges have a source.
      await this.storeRepoEntity(repoPath);
      // Emit DEPENDS_ON edges from repo manifest
      await this.indexManifest(repoPath);

      // Index clean-up: drop the stored files this pass did not see because
      // they are gone from disk or excluded by the repo's ignore list. Runs
      // before the cross-file resolver so that one resolver run covers the
      // removals too; a failure propagates like an indexing failure.
      const reconciled = await this.reconcileRepo(repoPath);
      log.info({ repo: repoPath, ...reconciled }, 'index clean-up inside full index');

      // Cross-file resolver: now that every file in the repo has been
      // parsed once, walk the unresolved relations and try to link
      // them up. See plans/cross-file-references.md §3-§5.
      //
      // Failure here is NOT recoverable inline -- the resolver is
      // load-bearing for cross-file analysis (graph_callers /
      // graph_callees / code-analyzer's tool loop all depend on the
      // post-resolve graph state). Letting the error propagate to the
      // outer catch correctly sets `status='error'` on the repo so the
      // next startup re-enqueues a full index instead of treating a
      // half-done index as ready.
      const fileFilter = this.fileFilterFor(repoPath);
      const sourceRoots = detectSourceRoots(repoPath, fileFilter);
      const cf = await runCrossFileResolver({ db: this.db, repoRoot: repoPath, sourceRoots, mode: 'full', fileFilter });
      log.info({ repo: repoPath, ...cf }, 'cross-file pass after full index');
      let endpointPassFailed = false;

      // External-endpoint pass (S003): resolve the unresolved CALLS_HTTP
      // relations the outbound detectors emitted into externalEndpoint nodes +
      // resolved boundary edges. Additive to the graph — a failure here is
      // NON-fatal (unlike the load-bearing cross-file resolver above): it must
      // not flip a good code index to `error`; the pass re-runs on re-index.
      try {
        const ee = await resolveExternalEndpoints({ db: this.db, repo: repoPath });
        log.info({ repo: repoPath, ...ee }, 'external-endpoint pass after cross-file resolve');
      } catch (err) {
        endpointPassFailed = true;
        log.warn(
          { repo: repoPath, err: err instanceof Error ? err.message : String(err) },
          'external-endpoint pass failed (non-fatal)',
        );
      }
      // Independent of the HTTP pass (its own try/catch): an HTTP-side failure
      // must not suppress messaging resolution, and vice-versa.
      try {
        const me = await resolveMessagingEndpoints({ db: this.db, repo: repoPath });
        log.info({ repo: repoPath, ...me }, 'messaging-endpoint pass after cross-file resolve');
      } catch (err) {
        endpointPassFailed = true;
        log.warn(
          { repo: repoPath, err: err instanceof Error ? err.message : String(err) },
          'messaging-endpoint pass failed (non-fatal)',
        );
      }
      // Every document the rebuild stores is stored by now (after the index clean-up).
      const summaries = await restoreCarriedDocSummaries(repoPath);
      log.info({ repo: repoPath, ...summaries }, 'full index: carried document summaries written back');
      // Model-proposed document relationships (s10): restored for documents whose text is unchanged, before
      // the full index requests the document-relations pass, so that pass does not send them again.
      const relations = await restoreCarriedDocRelations(repoPath);
      log.info({ repo: repoPath, ...relations }, 'full index: carried document relationships written back');
      await finishFullIndexState(repoPath, endpointPassFailed);

      // Build the entity_vec HNSW index now that the bulk-insert
      // phase is done. No-op below the row-count threshold; lazy
      // build above it. Search latency drops from brute-force scan
      // (~860 ms p99 at 1M rows) to ~10-50 ms p99 once this lands.
      try {
        const { optimizeEntityVectorIndex } = await import('../db/entities.js');
        const r = await optimizeEntityVectorIndex();
        if (r.built) {
          log.info({ repo: repoPath, rowCount: r.rowCount, elapsedMs: r.elapsedMs }, 'entity_vec HNSW index built');
        } else {
          log.debug({ repo: repoPath, rowCount: r.rowCount }, 'entity_vec HNSW index skipped (below threshold or already built)');
        }
      } catch (err) {
        log.warn({ repo: repoPath, err: err instanceof Error ? err.message : String(err) }, 'entity_vec index build failed (non-fatal; falls back to brute-force scan)');
      }

      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      log.info({ repo: repoPath, fileCount, skipped, elapsed: `${elapsed}s` }, 'full index complete');
      await this.writeIndexStatus(repoPath, 'ready', new Date().toISOString(), undefined, lastRunOf('completed'));
      // Post-indexing doc summarisation (docs/plans/docs-module.md Section 8).
      // Enqueued at background priority -- the queue runs it after
      // whatever else is pending. Skip-if-unchanged inside the driver
      // makes re-runs cheap; safe to fire on every full-index.
      this.queue.enqueue({ kind: 'doc-summarise-repo', repoPath });
      this.queue.enqueue({ kind: 'reembed', repoPath });
      await this.enqueueSubsystemsIfComplete(repoPath);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log.error({ repo: repoPath, err: msg }, 'full index failed');
      await this.writeIndexStatus(repoPath, 'error', undefined, msg, lastRunOf('failed', msg));
      throw err;
    } finally {
      closeIndexRun(repoPath);
    }
  }

  private async fileEvent(
    filePath: string,
    event:    'create' | 'update' | 'delete',
  ): Promise<void> {
    log.debug({ file: filePath, event }, 'file event');
    const repoPath = this.repoForFile(filePath);
    if (repoPath === '') {
      // File isn't inside any registered repo -- skip silently.
      // Most often a stale watcher event after the repo was removed,
      // or a config-dir event the watcher forwarded outside the
      // classifyConfigPath() short-circuit at the top of onEvents().
      log.debug({ file: filePath, event }, 'file event skipped: not in any registered repo');
      return;
    }
    if (event === 'delete') {
      // One commit removes the file's entities, relationships and pending rows together (ac4).
      await commitFile({ repoPath, filePath, contentHash: null, entities: [], relations: [] });
      await this.reReadCitingDocuments(repoPath, filePath);
      log.info({ file: filePath }, 'file deleted from index');
      this.scheduleSettle(repoPath, filePath);
      return;
    }
    // create or update. A file FileFilter excludes is not indexed: the
    // walker applies it, but a `file` job (the watcher, or the daemon's
    // `index.file` request for any path) is a separate entry point, so an
    // excluded file could re-enter the index between two clean-ups. Using
    // the same FileFilter here as the full walk is the invariant this
    // Story (Epic c2ba6fa6 s6) exists to hold: both must agree (ac4).
    if (!this.fileFilterFor(repoPath).includes(filePath)) {
      log.debug({ file: filePath, event }, 'file event skipped: excluded by the repo file filter');
      return;
    }
    try {
      await this.indexFile(filePath, repoPath, true);
    } catch (err) {
      // Nothing was written: the file's previous rows stand (ac1). The
      // repository reads incomplete with the file named until it next commits.
      await addUncommittedFile(repoPath, filePath).catch(e => log.warn({ file: filePath, err: e instanceof Error ? e.message : String(e) }, 'could not record the uncommitted file'));
      throw err;
    }
    this.scheduleSettle(repoPath, filePath);
    // Doc-summariser follow-up: if the touched file produced doc /
    // section entities, enqueue per-entity summarisation. Queue
    // dedups by entityId so rapid saves collapse; driver skip-if-
    // unchanged means re-fire on unchanged body is a cheap point
    // lookup + hash compare. See docs/plans/docs-module.md Section 8.
    await this.enqueueDocSummarisationForFile(filePath);
  }

  private async enqueueDocSummarisationForFile(filePath: string): Promise<void> {
    const ext = extname(filePath).toLowerCase();
    if (ext !== '.md' && ext !== '.mdx') return;
    try {
      const { findEntitiesByFile } = await import('../db/entities.js');
      const entities = await findEntitiesByFile(this.db, filePath);
      for (const e of entities) {
        if (e.kind === 'document' || e.kind === 'section') {
          this.queue.enqueue({ kind: 'doc-summarise-entity', entityId: e.id });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log.warn({ file: filePath, err: msg }, 'doc summarisation enqueue failed (non-fatal)');
    }
  }

  /**
   * Reset the repo's settle timer. After settleWindowMs of no further
   * events for the repo, fire the cross-file resolver pass scoped to
   * the files touched in the window. See plans/cross-file-references.md
   * §5.1.
   */
  private scheduleSettle(repoPath: string, filePath: string): void {
    if (repoPath === '') return;  // file outside any registered repo

    let scope = this.settleScopeFiles.get(repoPath);
    if (scope === undefined) {
      scope = new Set<string>();
      this.settleScopeFiles.set(repoPath, scope);
    }
    scope.add(filePath);

    const existing = this.settleTimers.get(repoPath);
    if (existing !== undefined) clearTimeout(existing);
    const timer = setTimeout(() => {
      this.settleTimers.delete(repoPath);
      // A background write: with daemon threads it waits for maintenance (bounded) instead of failing (Epic 86197ac6 s2).
      const pass = withBackgroundHold(() => this.runSettlePass(repoPath)).catch(err => {
        const msg = err instanceof Error ? err.message : String(err);
        log.warn({ repo: repoPath, err: msg }, 'settle pass failed');
      });
      this.settlePasses.add(pass);
      void pass.finally(() => this.settlePasses.delete(pass));
    }, this.settleWindowMs);
    timer.unref();  // don't keep the daemon alive just for the settle
    this.settleTimers.set(repoPath, timer);
  }

  private async runSettlePass(repoPath: string): Promise<void> {
    const scope = this.settleScopeFiles.get(repoPath);
    this.settleScopeFiles.delete(repoPath);
    if (scope === undefined || scope.size === 0) return;

    // The cached FileFilter: a settle follows every save, and building a
    // filter walks the whole repository.
    const fileFilter = this.fileFilterFor(repoPath);
    const sourceRoots = detectSourceRoots(repoPath, fileFilter);
    const result = await runCrossFileResolver({
      db: this.db, repoRoot: repoPath, sourceRoots, mode: 'settle', committedFiles: [...scope], fileFilter,
    });
    const totalResolved = result.resolved, totalAmbiguous = result.ambiguous, totalRewired = result.importsRewired;

    // S003: resolve any CALLS_HTTP relations the just-edited files emitted into
    // externalEndpoint nodes + edges — once per repo, after the per-file loop.
    // Without this the external graph only refreshed on a full index; a live
    // edit that adds an HTTP call would leave the CALLS_HTTP row unresolved
    // indefinitely. Non-fatal (additive), matching the fullIndex wiring.
    try {
      const ee = await resolveExternalEndpoints({ db: this.db, repo: repoPath });
      log.info({ repo: repoPath, ...ee }, 'external-endpoint settle pass complete');
    } catch (err) {
      log.warn(
        { repo: repoPath, err: err instanceof Error ? err.message : String(err) },
        'external-endpoint settle pass failed (non-fatal)',
      );
    }
    // Independent of the HTTP settle pass (its own try/catch).
    try {
      const me = await resolveMessagingEndpoints({ db: this.db, repo: repoPath });
      log.info({ repo: repoPath, ...me }, 'messaging-endpoint settle pass complete');
    } catch (err) {
      log.warn(
        { repo: repoPath, err: err instanceof Error ? err.message : String(err) },
        'messaging-endpoint settle pass failed (non-fatal)',
      );
    }

    log.info(
      { repo: repoPath, files: scope.size, resolved: totalResolved, ambiguous: totalAmbiguous, importsRewired: totalRewired },
      'cross-file settle pass complete',
    );
    await this.enqueueSubsystemsIfComplete(repoPath);
  }

  // ---------------------------------------------------------------------------
  // Doc summariser handlers (docs/plans/docs-module.md Section 8)
  // ---------------------------------------------------------------------------

  /**
   * Sweep every doc + section entity in the repo, call the
   * summariser LLM per entity. Sequential (no parallel LLM);
   * skip-if-unchanged in the driver means unchanged bodies short-
   * circuit at a hash compare. Background priority -- the queue
   * runs it after all user-priority jobs drain.
   *
   * Failure of ANY single entity's summarisation is logged +
   * swallowed; the sweep continues so partial progress accumulates
   * even if some docs consistently break.
   */
  /** The running document-summary sweep's progress, or undefined when none runs (Story b94cf2c9 S001). */
  summarySweepProgress(): { repoPath: string; done: number; total: number } | undefined {
    return this.sweepProgress === undefined ? undefined : { ...this.sweepProgress };
  }

  /** Summarise one document; a seam so tests run the sweep without a model. */
  protected async summariseEntity(entity: Entity): Promise<SummariseDocResult> {
    const { summariseDoc } = await import('../analyze/summariser/index.js');
    return summariseDoc({ db: this.db, entity });
  }

  private async docSummariseRepo(repoPath: string): Promise<void> {
    const { listEntitiesForRepo, getEntity } = await import('../db/entities.js');
    const { runDocSummarySweep } = await import('./doc-summary-sweep.js');
    const entities = await listEntitiesForRepo(this.db, repoPath);
    const docs = entities.filter(e => e.kind === 'document' || e.kind === 'section');
    if (docs.length === 0) {
      log.debug({ repo: repoPath }, 'doc summariser: no doc entities in repo');
      return;
    }
    log.info({ repo: repoPath, count: docs.length }, 'doc summariser: sweep started');
    const t0 = Date.now();
    this.sweepProgress = { repoPath, done: 0, total: docs.length };
    try {
      // The sweep re-reads each document before summarising it, runs queued
      // single-document jobs first, and stops between documents on shutdown.
      const counts = await runDocSummarySweep(docs.map(e => e.id), {
        getEntity:  id => getEntity(this.db, id),
        summarise:  entity => this.summariseEntity(entity),
        takeEdit:   async () => await this.queue.takeDocSummaryEdit(),
        runEdit:    entityId => this.docSummariseEntity(entityId),
        shouldStop: () => this.queue.isStopping,
        waitForCodeIdle: () => this.queue.waitForIndexIdle(),
        isCodeIdle: () => this.queue.isIndexIdle,
        onProgress: (done, total) => { this.sweepProgress = { repoPath, done, total }; },
      });
      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      log.info(
        { repo: repoPath, ...counts, elapsed: `${elapsed}s` },
        counts.stopped ? 'doc summariser: sweep stopped' : 'doc summariser: sweep complete',
      );
    } finally {
      this.sweepProgress = undefined;
    }
  }

  /**
   * Single-entity summarisation. Fired by the file-event handler
   * when a doc file changes. Cheap: driver skip-if-unchanged
   * makes no-op saves collapse to a hash compare.
   */
  private async docSummariseEntity(entityId: string): Promise<void> {
    const { getEntity } = await import('../db/entities.js');
    const entity = await getEntity(this.db, entityId);
    if (entity === null) {
      log.debug({ entityId }, 'doc summariser: entity gone (deleted between enqueue and run)');
      return;
    }
    // Code work that arrived while the document was read goes first (Story 0f0e4f45);
    // on shutdown the summary is not started. No await between the last check and the call.
    while (!this.queue.isStopping && !this.queue.isIndexIdle) await this.queue.waitForIndexIdle();
    if (this.queue.isStopping) return;
    try {
      await this.summariseEntity(entity);
    } catch (err) {
      log.warn(
        { entityId, err: err instanceof Error ? err.message : String(err) },
        'doc summariser: single-entity threw (non-fatal)',
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Reembed
  // ---------------------------------------------------------------------------

  /**
   * The vector backfill (Epic c2ba6fa6 s2), in its own queue lane: every
   * entity of the repository the embed step selects whose marker is empty --
   * a vector write that failed, a crash between a commit and its vectors, a
   * vector store reset -- is embedded in batches and written vector first,
   * marker second (writeBackfillVectors: one delete and one add per batch). A batch the backend returns no
   * vectors for means it cannot be reached: the repository records
   * embeddingAvailable false and the job stops; a successful run records true.
   */
  private async reembed(repoPath: string): Promise<void> {
    // Loaded lazily to avoid a circular import with db/entities
    const { listUnembeddedEntities, writeBackfillVectors } = await import('../db/entities.js');

    const entities = await listUnembeddedEntities(this.db, repoPath);
    if (entities.length === 0) {
      log.debug({ repo: repoPath }, 'backfill: no entity without a vector');
      return;
    }

    log.info({ repo: repoPath, count: entities.length }, 'backfill started');
    const t0 = Date.now();
    let written = 0;
    for (let i = 0; i < entities.length; i += BACKFILL_BATCH) {
      const batch = entities.slice(i, i + BACKFILL_BATCH);
      await this.embed(batch);
      const ready = batch.filter(e => e.embedding.length > 0);
      if (ready.length === 0) {
        await setEmbeddingAvailable(repoPath, false);
        log.warn({ repo: repoPath, remaining: entities.length - written }, 'backfill: the embedding backend returned no vectors; recorded as unavailable');
        return;
      }
      // One delete and one add per batch, then the batch's markers (writeBackfillVectors logs a failure).
      written += ready.length - await writeBackfillVectors(ready);
    }
    await setEmbeddingAvailable(repoPath, true);
    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    log.info({ repo: repoPath, written, total: entities.length, elapsed: `${elapsed}s` }, 'backfill complete');
  }

  // -------------------------------------------------------------------------
  // Core indexing pipeline: parse → resolve → embed → upsert
  // -------------------------------------------------------------------------

  /** @returns true if the file was indexed, false if skipped (unchanged or no parser). */
  protected async indexFile(
    filePath:   string,
    repoPath:   string,
    cleanFirst: boolean,
    /** `fresh`: the repository's rows were just deleted (a full index), so there is
     *  nothing to compare a hash with or to delete first; the file is always written. */
    opts?:      { readonly fresh?: boolean | undefined },
  ): Promise<boolean> {
    const parser = getParser(filePath) ?? (basenameParser.handles(filePath) ? basenameParser : null);
    if (!parser) return false;

    let source: string;
    try { source = readFileSync(filePath, 'utf8'); }
    catch (err) {
      // A full index has nothing stored for the file: skip it, as before.
      if (opts?.fresh === true) return false;
      // Gone between the event and the read: its rows go in one commit, as
      // the delete event's would (s2 review -- nothing is deleted first now).
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        await commitFile({ repoPath, filePath, contentHash: null, entities: [], relations: [] });
        await this.reReadCitingDocuments(repoPath, filePath);
        return false;
      }
      // Unreadable: the previous rows stay, and the caller records the file as uncommitted.
      throw err;
    }

    const hash = contentHash(source);

    // Skip if unchanged (handles editor save-without-change)
    if (opts?.fresh === true) {
      // nothing stored for the repository: write it
    } else if (!cleanFirst) {
      const existing = await getEntity(this.db, makeEntityId(repoPath, filePath, 'file', filePath));
      if (existing?.hash === hash) {
        log.debug({ file: filePath }, 'skipped (unchanged)');
        return false;
      }
    }
    // Nothing is deleted first (Epic c2ba6fa6 s2): the file's previous rows
    // stay readable until the one commit below replaces them (ac1, ac2).

    // Phase 5.x strict-contract: resolve the repoId once per file
    // and hand it to the parser. Lookup throws if the repo isn't
    // registered -- the indexer should always have called addRepo()
    // for any path it's indexing.
    const repoId = await lookupRepoId(repoPath);
    if (repoId === undefined) {
      throw new UnregisteredRepoError(repoPath);
    }

    // Parse
    const result = parser.parse(filePath, source, repoPath, repoId);

    // Stamp hash on the File entity
    const fileEntity = result.entities.find(e => e.kind === 'file' && e.file === filePath);
    if (fileEntity) fileEntity.hash = hash;

    // Resolve relative imports; then decide each document link stored or pending (s10).
    const resolved = await documentLinksForCommit(resolveRelations(result.relations, filePath, repoPath, result.entities), filePath, repoPath);
    const resolvedCount = resolved.filter(r => r.resolved).length;

    // Embed entities (no-op if Ollama is unavailable)
    await this.embed(result.entities);

    // Persist: ONE commit replaces the file's entities, relationships and pending rows.
    await commitFile({ repoPath, filePath, contentHash: hash, entities: result.entities, relations: resolved.map(writeOfRelation) });

    log.debug(
      { file: filePath, entities: result.entities.length, relations: resolved.length, resolved: resolvedCount },
      'indexed',
    );
    return true;
  }

  /** The embed step of a file refresh (a test holds or fails it to see a
   *  refresh in progress, or one that fails after the parse). */
  protected async embed(entities: Entity[]): Promise<void> {
    await embedEntities(entities);
  }

  /** The repository's own entity (kind 'repo'): the source of its DEPENDS_ON edges. */
  private async storeRepoEntity(repoPath: string): Promise<void> {
    const repoId = await lookupRepoId(repoPath);
    if (repoId === undefined) throw new UnregisteredRepoError(repoPath);
    await upsertEntities(this.db, [{
      id: makeEntityId(repoPath, '', 'repo', repoPath), kind: 'repo', name: basename(repoPath),
      language: 'config', repoId, repo: repoPath, file: '', startLine: 0, endLine: 0,
      body: '', embedding: [], indexedAt: new Date().toISOString(),
    }]);
  }

  private async indexManifest(repoPath: string): Promise<void> {
    const deps = parseManifest(repoPath);
    if (deps.length === 0) {
      log.debug({ repo: repoPath }, 'no manifest dependencies');
      return;
    }
    log.info({ repo: repoPath, deps: deps.length }, 'indexing manifest dependencies');

    // Phase 5.x strict-contract: resolve the workspace's u32 repoId
    // and the npm namespace's reserved repoId for the module entities.
    // package.json deps are TypeScript / JavaScript ecosystem -> npm.
    const workspaceRepoId = await lookupRepoId(repoPath);
    if (workspaceRepoId === undefined) throw new UnregisteredRepoError(repoPath);

    const now             = new Date().toISOString();
    const repoEntityId    = makeEntityId(repoPath, '', 'repo', repoPath);
    const moduleNamespace = SHARED_MODULES_REPO_ID.npm;

    for (const dep of deps) {
      // Module entities are shared across repos by design (same dep
      // imported from many repos -> single moduleId). They route to
      // the reserved npm-namespace registry row (provisioned by the
      // v2->v3 migration); their `repo: ''` field stays for hash
      // compatibility but `repoId` is the structurally-enforced
      // handle.
      const moduleId = makeEntityId('npm', '', 'module', dep.name);
      await upsertEntities(this.db, [{
        id: moduleId, kind: 'module', name: dep.name, language: 'typescript',
        repoId: moduleNamespace, repo: '', file: '', startLine: 0, endLine: 0,
        body: '', embedding: [], indexedAt: now,
      }]);
      await upsertRelations(this.db, [{
        kind: 'DEPENDS_ON', from: repoEntityId, to: moduleId, resolved: true,
        // The repository entity has no file: a refused or kept-pending write is
        // counted against this repository, and only its repository delete removes it.
        meta: { repo: repoPath, file: repoPath },
        // Read from the manifest's own text (s7).
        evidence: 'extracted',
      }]);
    }
    void workspaceRepoId;  // not directly referenced in this loop, but
                           // the lookup serves as the strict-contract
                           // guard for the manifest path.
  }

  // -------------------------------------------------------------------------
  // Config indexing
  // -------------------------------------------------------------------------

  /** Walk config directories for a scope and index each .md file. */
  private async configFullIndex(scope: ConfigScope): Promise<void> {
    if (!this.configStore) return;
    const scopeStr = formatScope(scope);
    log.info({ scope: scopeStr }, 'config full index started');
    const t0 = Date.now();

    const dirs = scope.kind === 'global'
      ? globalConfigDirs()
      : [join(projectConfigBase(scope.repoPath), 'templates'),
         join(projectConfigBase(scope.repoPath), 'feedback'),
         join(projectConfigBase(scope.repoPath), 'conventions')];

    let indexed = 0;
    let skipped = 0;
    for (const dir of dirs) {
      for (const filePath of this.walkConfigDir(dir)) {
        const result = await this.indexConfigFile(filePath, scope);
        if (result) indexed++; else skipped++;
      }
    }

    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    log.info({ scope: scopeStr, indexed, skipped, elapsed: `${elapsed}s` }, 'config full index complete');
  }

  /** Handle a single config file create/update/delete event. */
  private async configFileEvent(
    filePath: string,
    scope: ConfigScope,
    event: 'create' | 'update' | 'delete',
  ): Promise<void> {
    if (!this.configStore) return;
    log.debug({ file: filePath, event, scope: formatScope(scope) }, 'config file event');

    if (event === 'delete') {
      // We need the namespace to compute the ID — infer from path
      const namespace = inferNamespaceFromPath(filePath);
      const id = configEntryId(scope, namespace, filePath);
      await this.configStore.deleteEntry(id);
      log.info({ file: filePath }, 'config entry deleted');
      return;
    }

    await this.indexConfigFile(filePath, scope);
  }

  /** Drop all config entries for a scope, then re-index from scratch. */
  private async configReindex(scope: ConfigScope): Promise<void> {
    if (!this.configStore) return;
    const scopeStr = formatScope(scope);
    log.info({ scope: scopeStr }, 'config reindex: dropping entries');
    await this.configStore.deleteByScope(scopeStr);
    await this.configFullIndex(scope);
  }

  /**
   * Parse, embed, and upsert a single config markdown file.
   * Skips unchanged files (content hash check).
   * @returns true if indexed, false if skipped.
   */
  private async indexConfigFile(filePath: string, scope: ConfigScope): Promise<boolean> {
    if (!this.configStore) return false;
    if (!filePath.endsWith('.md')) return false;

    let content: string;
    try { content = readFileSync(filePath, 'utf8'); }
    catch { return false; }

    const hash = contentHash(content);

    // Parse frontmatter
    let frontmatter;
    try {
      frontmatter = parseConfigFrontmatter(content);
    } catch (err) {
      log.warn({ file: filePath, err: String(err) }, 'config frontmatter parse failed');
      return false;
    }

    const namespace = frontmatter.namespace ?? inferNamespaceFromPath(filePath);
    const id = configEntryId(scope, namespace, filePath);

    // Skip if unchanged
    const existing = await this.configStore.getEntry(id);
    if (existing?.contentHash === hash) {
      log.debug({ file: filePath }, 'config entry skipped (unchanged)');
      return false;
    }

    const body = stripFrontmatter(content);

    // Embed the body text
    const embedding = await embedText(body);

    await this.configStore.upsertEntry({
      id,
      scope,
      namespace,
      category:    frontmatter.category,
      language:    frontmatter.language,
      name:        frontmatter.name,
      filePath,
      body,
      tags:        frontmatter.tags,
      updatedAt:   new Date().toISOString(),
      contentHash: hash,
      embedding,
    });

    log.debug({ file: filePath, namespace, category: frontmatter.category }, 'config entry indexed');
    return true;
  }

  /** Recursively list .md files in a config directory. */
  private walkConfigDir(dir: string): string[] {
    const results: string[] = [];
    if (!existsSync(dir)) return results;

    try {
      const entries = readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...this.walkConfigDir(full));
        } else if (entry.isFile() && entry.name.endsWith('.md')) {
          results.push(full);
        }
      }
    } catch { /* ignore unreadable dirs */ }

    return results;
  }

  /**
   * Return the registered repo root that `filePath` belongs to, or
   * `''` if the file isn't inside any registered repo. Longest-prefix
   * match handles the nested-repo case (rare but legitimate -- e.g.
   * a sub-monorepo registered alongside its parent).
   *
   * Replaces an earlier walk-up-looking-for-markers implementation
   * that incorrectly treated any directory containing
   * `.git / package.json / go.mod / pyproject.toml` as a repo root,
   * silently auto-allocating phantom Repo registry rows for
   * subdirectories like `src/insrc/` that happened to ship their
   * own package.json.
   */
  private repoForFile(filePath: string): string {
    let best = '';
    for (const root of this.registeredRepos) {
      // Match either an exact equality or a strict child path
      // (`<root>/...`) -- not a sibling that shares a prefix
      // (e.g. `/foo` should NOT match `/foobar/x`).
      if (filePath === root || filePath.startsWith(root + '/')) {
        if (root.length > best.length) best = root;
      }
    }
    return best;
  }
}

/**
 * The document links of a markdown file as the file commit takes them (Epic
 * c2ba6fa6 s10). A path link whose target file entity is stored is written
 * stored; one whose target is not is written pending, awaiting that id, class
 * 'no-candidate' -- not a completeness cause -- so Pass 0 promotes it when the
 * target commits. A name reference is always written pending, 'no-candidate',
 * and resolved at read. Both pending forms name the citing file and the
 * repository, which the store requires of a pending row. Only a store read: no
 * file system probe.
 */
export async function documentLinksForCommit(relations: Relation[], filePath: string, repoPath: string): Promise<Relation[]> {
  const out: Relation[] = [];
  for (const rel of relations) {
    if (rel.kind !== 'REFERENCES' || rel.meta?.['docLink'] !== true) { out.push(rel); continue; }
    const where = { file: filePath, repo: repoPath };
    if (typeof rel.meta['nameRef'] === 'string') {
      out.push({ ...rel, resolved: false, meta: { ...rel.meta, ...where, class: 'no-candidate', reason: 'doc-name-ref' } });
    } else if (await entityU64ForId(rel.to) !== undefined) {
      const { awaitsId: _a, ...meta } = rel.meta;
      void _a;
      out.push({ ...rel, resolved: true, meta: { ...meta, repo: repoPath } });
    } else {
      out.push({ ...rel, resolved: false, meta: { ...rel.meta, ...where, awaitsId: true, class: 'no-candidate', reason: 'doc-link-target-absent' } });
    }
  }
  return out;
}

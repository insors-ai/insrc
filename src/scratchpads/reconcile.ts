/** Saved-source ingestion. Production runs this entire owner in a daemon worker,
 * so decoding, Markdown lexing and normalization never run on the IPC thread. */
import { watch } from 'node:fs';
import { join } from 'node:path';
import { isMainThread } from 'node:worker_threads';
import { withBackgroundHold } from '../shared/locks/maintenance-lock.js';
import { PATHS } from '../shared/paths.js';
import { HOME_SCRATCHPAD_SCOPE, isScratchpadId, type ScratchpadRef } from '../shared/scratchpad-identity.js';
import { createScratchSourceReader, nodeScratchReadFs, ScratchRefused, ScratchNotFound, type ScratchReadFs, type ScratchReadStat, type ScratchSavedSource } from '../shared/scratchpad-files.js';
import { projectScratchpad, type ScratchpadProjection } from './projection.js';
import { initializeScratchpadIndex, openScratchpadSnapshot, publishScratchpadRows, ScratchpadCacheUnavailable, ScratchpadPublicationSuperseded, type ScratchpadIndexMeta, type ScratchpadIssue, type ScratchpadRow } from './store.js';

export const SCRATCHPAD_WATCH_DEBOUNCE_MS = 100;
export const SCRATCHPAD_RECONCILE_MS = 10000;
interface Subscription { close(): void }
export type ScratchpadWatch = (root: string, changed: (id: string | undefined) => void, lost: () => void) => Subscription;
const nativeWatch: ScratchpadWatch = (root, changed, lost) => {
  const watcher = watch(root, (_event, name) => changed(name?.toString()));
  watcher.on('error', lost);
  watcher.on('close', lost);
  return { close: () => { watcher.removeAllListeners(); watcher.close(); } };
};
type Fingerprint = ScratchpadProjection['fingerprint'];
interface Known { readonly fingerprint?: Fingerprint | undefined }
interface ReconcilerDeps {
  readonly root: string;
  readonly fs?: ScratchReadFs | undefined;
  readonly watch?: ScratchpadWatch | undefined;
  /** Internal test seam. Production always uses the worker-only normalizer. */
  readonly project?: ((source: ScratchSavedSource) => Promise<ScratchpadProjection>) | undefined;
  readonly onActivity?: ((busy: boolean, queued: number) => void) | undefined;
}
function sameFingerprint(a: Fingerprint | undefined, b: ScratchReadStat): boolean {
  return !!a && !!b.identity && b.isFile && !b.isSymbolicLink && b.size === a.size
    && a.dev === b.identity.dev && a.ino === b.identity.ino && a.mtimeNs === b.identity.mtimeNs && a.ctimeNs === b.identity.ctimeNs;
}
const reason = (e: unknown): ScratchpadIssue => e instanceof ScratchRefused ? e.reason : 'unreadable';
const missing = (e: unknown): boolean => !!e && typeof e === 'object' && 'code' in e && e.code === 'ENOENT';

/** Internal injected owner; production callers use createSavedScratchpadIndex.
 * It retains fingerprints only, never a second full corpus in JS memory. */
export class ScratchpadReconciler {
  private readonly reader;
  private readonly fs;
  private readonly subscribe;
  private readonly project;
  private readonly known = new Map<string, Known>();
  private readonly versions = new Map<string, number>();
  private readonly pending = new Map<string, number>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private subscription: Subscription | undefined;
  private watchedIdentity = '';
  private rootVersion = 0;
  private watchLost = false;
  private disposed = false;
  private tail: Promise<unknown> = Promise.resolve();
  private periodic: ReturnType<typeof setInterval> | undefined;
  private meta: ScratchpadIndexMeta | undefined;
  private failed = false;
  private started = false;
  private inventoryRun: Promise<ScratchpadIndexMeta> | undefined;

  constructor(private readonly deps: ReconcilerDeps) {
    this.fs = deps.fs ?? nodeScratchReadFs; this.subscribe = deps.watch ?? nativeWatch;
    this.reader = createScratchSourceReader({ root: deps.root, fs: this.fs });
    this.project = deps.project ?? (async source => {
      if (isMainThread) throw new Error('Saved-note normalization requires the daemon ingestion worker');
      return projectScratchpad(source);
    });
  }
  private alive(): void { if (this.disposed) throw new ScratchpadCacheUnavailable(); }
  private serial<T>(action: () => Promise<T>): Promise<T> {
    const run = this.tail.catch(() => undefined).then(async () => {
      this.alive();
      this.deps.onActivity?.(true, this.pending.size);
      try { const result = await withBackgroundHold(action); this.failed = false; return result; }
      catch (e) { this.failed = true; throw e; }
      finally { this.deps.onActivity?.(false, this.pending.size); }
    });
    this.tail = run; return run;
  }
  private async publish(changes: readonly { stableId: string; row: ScratchpadRow | null }[], extra: { authoritative?: boolean; rootUnavailable?: boolean; reconciledAt?: number; isCurrent?: () => boolean } = {}): Promise<ScratchpadIndexMeta> {
    this.alive(); if (!this.meta) throw new ScratchpadCacheUnavailable();
    const next = await publishScratchpadRows({ indexEpoch: this.meta.indexEpoch, changes, ...extra });
    this.meta = next;
    for (const change of changes) {
      if (change.row === null) {
        this.known.delete(change.stableId);
        if (!this.pending.has(change.stableId) && !this.timers.has(change.stableId)) this.versions.delete(change.stableId);
      }
      else this.known.set(change.stableId, change.row.status === 'ready' ? { fingerprint: change.row.fingerprint } : {});
    }
    return next;
  }
  private invalidateRoot(): void { this.rootVersion++; this.watchLost = true; }
  private notify = (id: string | undefined): void => {
    if (this.disposed) return;
    if (id === undefined || !isScratchpadId(id)) {
      // Unsupported asset names do not affect saved-note rows. A nameless event
      // may mean overflow/root replacement: invalidate in-flight reads immediately.
      if (id !== undefined) return;
      this.invalidateRoot();
      void this.reconcile().catch(() => undefined); return;
    }
    const version = (this.versions.get(id) ?? 0) + 1;
    this.versions.set(id, version); this.pending.set(id, version);
    const old = this.timers.get(id); if (old) clearTimeout(old);
    this.timers.set(id, setTimeout(() => {
      this.timers.delete(id);
      void this.serial(() => this.refreshChanged(false)).catch(() => undefined);
    }, SCRATCHPAD_WATCH_DEBOUNCE_MS));
  };
  private lost = (): void => {
    if (this.disposed) return;
    this.invalidateRoot();
    void this.reconcile().catch(() => undefined);
  };
  /** Watch is established/replaced BEFORE inventory. Root identity is rechecked
   * every inventory, so a watcher on an unlinked inode cannot remain authoritative. */
  private async ensureWatch(): Promise<boolean> {
    let stat: ScratchReadStat;
    try { stat = await this.fs.lstat(this.deps.root); }
    catch (e) {
      if (!missing(e)) throw e;
      this.subscription?.close(); this.subscription = undefined; this.watchedIdentity = ''; this.watchLost = false;
      return false;
    }
    if (stat.isSymbolicLink || !stat.isDirectory || !stat.identity) throw new ScratchRefused('Unsafe saved-note root');
    const identity = stat.identity.dev + ':' + stat.identity.ino;
    if (this.watchLost || identity !== this.watchedIdentity || !this.subscription) {
      const replaced = !!this.watchedIdentity;
      if (this.watchLost || replaced && identity !== this.watchedIdentity) await this.markUnavailable('changed-during-read');
      this.rootVersion++;
      this.subscription?.close(); this.subscription = undefined;
      this.subscription = this.subscribe(this.deps.root, this.notify, this.lost);
      this.watchedIdentity = identity; this.watchLost = false;
      // A replaced root may reuse basenames; no old fingerprint is trusted.
      if (replaced) for (const id of this.known.keys()) this.known.set(id, {});
    }
    return true;
  }
  private async ingest(id: string, stat?: ScratchReadStat): Promise<void> {
    const version = this.versions.get(id) ?? 0, rootVersion = this.rootVersion;
    if (!stat) {
      try { stat = await this.fs.lstat(join(this.deps.root, id)); }
      catch { /* the guarded reader below classifies absent/unsafe/unreadable */ }
    }
    if (stat && sameFingerprint(this.known.get(id)?.fingerprint, stat)) return;
    let row: ScratchpadRow | null;
    try { row = { ...await this.project(await this.reader.read(id)), status: 'ready' }; }
    catch (e) { row = e instanceof ScratchNotFound ? null : { schemaVersion: 1, ref: { repo: HOME_SCRATCHPAD_SCOPE, stableId: id }, status: reason(e) }; }
    this.alive();
    if (rootVersion !== this.rootVersion || version !== (this.versions.get(id) ?? 0)) {
      // The new token, not the old read, owns publication.
      this.pending.set(id, this.versions.get(id) ?? 0); return;
    }
    try { await this.publish([{ stableId: id, row }], { isCurrent: () => !this.disposed && rootVersion === this.rootVersion && version === (this.versions.get(id) ?? 0) }); }
    catch (e) { if (!(e instanceof ScratchpadPublicationSuperseded)) throw e; this.pending.set(id, this.versions.get(id) ?? 0); }
  }
  private async drain(flush = true): Promise<void> {
    while (this.pending.size) {
      this.alive();
      const entry = [...this.pending.entries()].find(([id]) => flush || !this.timers.has(id));
      if (!entry) break;
      const [id] = entry;
      const timer = this.timers.get(id);
      // Reconcile is an explicit flush; watch-only turns enter after debounce.
      if (timer) { clearTimeout(timer); this.timers.delete(id); }
      this.pending.delete(id);
      await this.ingest(id);
      if (this.watchLost) break; // next inventory repairs root/watch health
    }
  }
  private async inventory(): Promise<ScratchpadIndexMeta> {
    let inventory: Awaited<ReturnType<typeof this.reader.inventory>>;
    try {
      await this.ensureWatch();
      inventory = await this.reader.inventory();
    } catch (e) {
      this.alive();
      // Storage failures must reject, not become a successful fresh inventory.
      if (e instanceof ScratchpadCacheUnavailable) throw e;
      return this.degraded(reason(e));
    }
    const rootVersion = this.rootVersion, present = new Set(inventory.map(row => row.id));
    // Remove stale persisted rows before ready can ever be published.
    for (const id of this.known.keys()) if (!present.has(id)) await this.publish([{ stableId: id, row: null }]);
    for (const item of inventory) { this.alive(); await this.ingest(item.id, item.stat); }
    for (;;) {
      await this.drain();
      try { await this.ensureWatch(); }
      catch (e) { return this.degraded(reason(e)); }
      if (this.watchLost || rootVersion !== this.rootVersion) return this.degraded('changed-during-read');
      try {
        return await this.publish([], { authoritative: true, rootUnavailable: false, reconciledAt: Date.now(),
          isCurrent: () => !this.disposed && !this.watchLost && this.rootVersion === rootVersion && this.pending.size === 0 });
      } catch (e) { if (!(e instanceof ScratchpadPublicationSuperseded)) throw e; this.alive(); }
    }
  }
  private async degraded(status: ScratchpadIssue): Promise<ScratchpadIndexMeta> {
    this.subscription?.close(); this.subscription = undefined; this.watchLost = true;
    return this.markUnavailable(status);
  }
  private async markUnavailable(status: ScratchpadIssue): Promise<ScratchpadIndexMeta> {
    const changes = [...this.known.keys()].map(stableId => ({ stableId, row: { schemaVersion: 1 as const, ref: { repo: HOME_SCRATCHPAD_SCOPE, stableId }, status } }));
    return this.publish(changes, { authoritative: false, rootUnavailable: true });
  }
  private async refreshChanged(flush: boolean): Promise<ScratchpadIndexMeta> {
    try { await this.ensureWatch(); } catch (e) { return this.degraded(reason(e)); }
    if (!this.meta?.authoritative) return this.inventory();
    await this.drain(flush);
    try { await this.ensureWatch(); } catch (e) { return this.degraded(reason(e)); }
    return this.current();
  }
  async start(): Promise<ScratchpadIndexMeta> {
    if (this.started) throw new Error('Saved-note owner already started');
    this.alive(); this.started = true;
    return this.serial(async () => {
      this.meta = await initializeScratchpadIndex(); this.alive();
      const snapshot = await openScratchpadSnapshot();
      try { for (const row of snapshot.rows()) this.known.set(row.ref.stableId, row.status === 'ready' ? { fingerprint: row.fingerprint } : {}); }
      finally { snapshot.close(); }
      this.periodic = setInterval(() => { void this.reconcile().catch(() => undefined); }, SCRATCHPAD_RECONCILE_MS);
      this.periodic.unref();
      return this.inventory();
    });
  }
  /** No refs means authoritative directory inventory; explicit refs are already
   * protocol-validated by the daemon, and are rechecked at this internal seam. */
  reconcile(refs?: readonly ScratchpadRef[]): Promise<ScratchpadIndexMeta> {
    this.alive();
    if (refs && (refs.length < 1 || refs.length > 20 || new Set(refs.map(ref => ref.stableId)).size !== refs.length || refs.some(ref => ref.repo !== HOME_SCRATCHPAD_SCOPE || !isScratchpadId(ref.stableId)))) return Promise.reject(new ScratchpadCacheUnavailable());
    if (refs) for (const ref of refs) {
      const version = (this.versions.get(ref.stableId) ?? 0) + 1;
      this.versions.set(ref.stableId, version); this.pending.set(ref.stableId, version);
    }
    if (!refs && this.inventoryRun) return this.inventoryRun;
    const result = this.serial(async () => {
      if (!refs || this.watchLost || this.failed || !this.meta?.authoritative) return this.inventory();
      return this.refreshChanged(true);
    });
    if (!refs) {
      this.inventoryRun = result;
      void result.finally(() => { if (this.inventoryRun === result) this.inventoryRun = undefined; }).catch(() => undefined);
    }
    return result;
  }
  current(): ScratchpadIndexMeta { this.alive(); if (this.failed || !this.meta) throw new ScratchpadCacheUnavailable(); return this.meta; }
  async ensureFresh(): Promise<ScratchpadIndexMeta> {
    if (!this.meta || this.failed || this.watchLost || !this.meta.authoritative || Date.now() - this.meta.reconciledAt >= SCRATCHPAD_RECONCILE_MS) return this.reconcile();
    await this.tail; return this.current();
  }
  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true; this.rootVersion++;
    if (this.periodic) clearInterval(this.periodic);
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear(); this.pending.clear(); this.subscription?.close(); this.subscription = undefined;
    await this.tail.catch(() => undefined);
  }
}

/** Fixed daemon-owned root, never supplied by IPC. Worker bootstrap must call
 * startDaemonWorker before this factory opens GraphStore during start(). */
export function createSavedScratchpadIndex(onActivity?: ReconcilerDeps['onActivity']): ScratchpadReconciler {
  if (isMainThread) throw new Error('Saved-note ingestion requires a daemon worker');
  return new ScratchpadReconciler({ root: join(PATHS.insrc, 'scratches'), onActivity });
}

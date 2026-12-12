/** Host-only physical routing. No Q&A state is copied between storage roots. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import type { QaHostStore, QaMemoryContext, QaMutationResult } from '../../../src/shared/chat-qa.js';
import type { ChatSessionStore } from './session-store.js';
import { isSession, ownsReplay, surplusRows } from './session-store.js';
import { hasQaState, parseQaProtectedHead, qaMayEvict, QaSessionWriteRefused } from './qa-session-guards.js';
import { inspectQaSession } from './qa-session-state.js';
import type { QaSessionInspection, QaSessionScope } from './qa-session-state.js';
import { createQaFileBinding, createQaV2FileBinding } from './qa-session-store.js';
import type { QaFileBinding, QaFileBindingDeps } from './qa-session-store.js';
import { hasQaDurability, syncQaHead, QaStorageRefused } from './qa-session-files.js';
import { acquireSessionFileLock, waitForSessionFileLock } from './session-file-lock.js';
import { qaHostWritesAllowed } from './qa-host-admission.js';

const nativeWriteChecks = new WeakMap<QaSessionCapability, (scope: QaSessionScope) => boolean>();
/** Current native root/write guards for the immediate pre-spawn hook. Full prefix inspection remains in readiness and writes. */
export function nativeQaWritable(capability: QaSessionCapability, scope: QaSessionScope): boolean {
  try { return nativeWriteChecks.get(capability)?.(scope) === true; } catch { return false; }
}

const nativeInspectors = new WeakMap<QaSessionCapability, (scope: QaSessionScope) => Promise<QaSessionInspection>>();
/** Captured factory reader; an arbitrary callback or patched public inspect grants no authority. */
export async function inspectNativeQaCapability(capability: QaSessionCapability, scope: QaSessionScope): Promise<QaSessionInspection | undefined> {
  return nativeInspectors.get(capability)?.(scope);
}

type Presence = 'absent' | 'present' | 'unknown';
export interface QaSessionCapability {
  presence(id: string): Presence;
  inspect?(scope: QaSessionScope): Promise<QaSessionInspection>;
  bind?(context: QaMemoryContext): Promise<QaHostStore & Pick<QaFileBinding, 'migrate'>>;
  /** Private composition surfaces; not serialized or exposed to the webview. */
  sources?(): readonly QaPhysicalSource[];
  home?(id: string): string | undefined;
  canEvict?(id: string): boolean;
  canWrite?(id: string): boolean;
}
export interface QaPhysicalSource {
  readonly key: string;
  readonly repoKey?: string | undefined;
  readonly lockRoot?: string | undefined;
  readonly store: () => ChatSessionStore;
  presence(id: string): Presence;
  exists(id: string): boolean;
  supports(scope: QaSessionScope): boolean;
  allowed(id: string): boolean;
  snapshot(scope: QaSessionScope): QaSessionInspection;
  bind(context: QaMemoryContext, guard: () => boolean): QaFileBinding;
  retainWith?(sources: readonly QaPhysicalSource[]): void;
  retentionReady?(id: string): boolean;
}
const unavailable = (reason: string): QaSessionInspection => ({ kind: 'unsupported', capability: { supportedVersion: 2, safeToMutate: false, reason }, reason, records: [] });
const readOnly = (inspection: QaSessionInspection, reason: string): QaSessionInspection => ({ ...inspection, capability: { ...inspection.capability, safeToMutate: false, reason } });
const refusedPort = (code: 'unsupported' | 'storage' = 'unsupported'): QaFileBinding => ({
  async inspect() { return unavailable(code); }, async read() { throw new QaStorageRefused(code); },
  async mutate() { return { ok: false, code }; }, async commitHost() { return { ok: false, code }; },
});
const contextFor = (scope: QaSessionScope): QaMemoryContext => ({ identity: { ...scope, originTurnId: 'inspection', requestId: 'inspection', requestHash: '0'.repeat(64) }, currentViewGeneration: () => 0, owns: () => false, verifiesProducer: () => false });

/** Resolve an existing ancestor too: a not-yet-created child of a symlink stays pinned. */
export function qaCanonicalRoot(root: string): string {
  let path = resolve(root); const suffix: string[] = [];
  for (;;) {
    try { return join(realpathSync(path), ...suffix.reverse()); } catch { /* find nearest existing ancestor */ }
    const parent = dirname(path); if (parent === path) return resolve(root);
    suffix.push(basename(path)); path = parent;
  }
}
interface HeldRoute { active: boolean }
const routes = new AsyncLocalStorage<Map<string, HeldRoute>>();
function routeIdentity(lockRoot: string, scope: QaSessionScope) {
  const canonical = qaCanonicalRoot(lockRoot);
  const root = join(canonical, 'qa-routing', createHash('sha256').update(scope.repoKey).digest('hex'));
  return { root, lockRoot: join(canonical, 'qa-routing-locks'), key: JSON.stringify([canonical, scope.repoKey, scope.sessionId]) };
}
function routeHeld(key: string): boolean { return routes.getStore()?.get(key)?.active === true; }
function enterRoute<T>(key: string, work: () => T): T {
  const held: HeldRoute = { active: true }, map = new Map(routes.getStore()); map.set(key, held);
  try {
    const result = routes.run(map, work);
    if (result instanceof Promise) return result.finally(() => { held.active = false; }) as T;
    held.active = false; return result;
  } catch (error) { held.active = false; throw error; }
}
export function withQaRouteSync<T>(lockRoot: string, scope: QaSessionScope, work: () => T): T {
  const route = routeIdentity(lockRoot, scope); if (routeHeld(route.key)) return work();
  const release = acquireSessionFileLock(route.lockRoot, route.root, scope.sessionId, 250);
  if (!release) throw new QaSessionWriteRefused();
  try { return enterRoute(route.key, work); } finally { release(); }
}
async function withQaRoute<T>(lockRoot: string, scope: QaSessionScope, work: () => Promise<T>): Promise<T> {
  const route = routeIdentity(lockRoot, scope); if (routeHeld(route.key)) return work();
  const release = await waitForSessionFileLock(route.lockRoot, route.root, scope.sessionId);
  if (!release) throw new QaStorageRefused('storage');
  try { return await enterRoute(route.key, work); } finally { release(); }
}

/** A legacy/opaque store explicitly refuses conditional mutation, including healthy Memento. */
export function createQaRefusedCapability(store: () => ChatSessionStore, presence: (id: string) => Presence): QaSessionCapability {
  const source: QaPhysicalSource = {
    key: 'unsupported:' + randomUUID(), store, presence,
    exists(id) { try { return store().list().some(s => s.id === id) || store().get(id) !== undefined; } catch { return true; } },
    supports: () => false, allowed: () => false,
    snapshot(scope) {
      try {
        const raw = store().get(scope.sessionId);
        if (!raw) return unavailable('unsupported');
        if (!hasQaState(raw)) return { kind: 'legacy', capability: { supportedVersion: 1, safeToMutate: false, reason: 'unsupported' }, records: [] };
        return readOnly(inspectQaSession(raw, scope, 2), 'unsupported');
      } catch { return unavailable('storage'); }
    },
    bind: () => refusedPort(),
  };
  return createQaRouter([source], () => source.key);
}

export function createQaFileCapability(deps: Omit<QaFileBindingDeps, 'context' | 'paths' | 'writeGuard'> & {
  readonly repoKey?: string | undefined;
  readonly paths: (id: string) => QaFileBindingDeps['paths'];
  readonly writeGuard?: ((id: string) => boolean) | undefined;
  readonly retentionGuard?: ((id: string) => boolean) | undefined;
  readonly store: () => ChatSessionStore;
  readonly presence: (id: string) => Presence;
}): QaSessionCapability {
  const canonical = qaCanonicalRoot(deps.root), retentionPeers = new Set<QaPhysicalSource>();
  const peerWriteAllowed = (id: string): boolean => {
    try {
      const peers = [...retentionPeers], groups = new Map<string, QaPhysicalSource[]>();
      for (const peer of peers) { const group = groups.get(peer.key) ?? []; if (!group.includes(peer)) group.push(peer); groups.set(peer.key, group); }
      const signals = [...groups.values()].map(group => ({ group, values: group.map(peer => peer.presence(id)) }));
      if (signals.some(({ values }) => new Set(values).size !== 1 || values.some(p => p !== 'absent' && p !== 'present'))) return false;
      const bearing = signals.filter(({ values }) => values[0] === 'present');
      if (bearing.length > 1 || bearing.length === 1 && bearing[0]!.group[0]!.key !== source.key) return false;
      if (!bearing.length) return true; // retain ordinary legacy behavior before Q&A exists
      const scope = deps.repoKey === undefined ? undefined : { repoKey: deps.repoKey, sessionId: id };
      return scope !== undefined && groups.get(source.key)!.every(peer => peer.supports(scope) && peer.allowed(id));
    } catch { return false; }
  };
  const source: QaPhysicalSource = {
    key: 'file:' + canonical, repoKey: deps.repoKey, lockRoot: deps.lockRoot, store: deps.store,
    presence(id) { return qaCanonicalRoot(deps.root) === canonical ? deps.presence(id) : 'unknown'; },
    exists(id) { try { return qaCanonicalRoot(deps.root) !== canonical || deps.fs.stat(deps.paths(id).head) !== undefined; } catch { return true; } },
    supports(scope) { return deps.repoKey === scope.repoKey && !!deps.lockRoot && hasQaDurability(deps.fs); },
    allowed(id) { try { return qaHostWritesAllowed(deps.lockRoot) && qaCanonicalRoot(deps.root) === canonical && (deps.writeGuard?.(id) ?? true); } catch { return false; } },
    snapshot(scope) {
      try {
        if (qaCanonicalRoot(deps.root) !== canonical) return unavailable('storage');
        const text = deps.fs.readText(deps.paths(scope.sessionId).head);
        if (text === undefined) return source.exists(scope.sessionId) ? unavailable('storage') : { kind: 'legacy', capability: { supportedVersion: 1, safeToMutate: false, reason: 'storage' }, records: [] };
        const raw = parseQaProtectedHead(text) as Record<string, unknown>;
        if (!raw || raw['v'] !== 1 || !isSession({ ...raw, transcript: [] })) return unavailable('unsupported');
        const inspection = inspectQaSession(raw, scope, 2);
        return source.supports(scope) && source.allowed(scope.sessionId) ? inspection : readOnly(inspection, 'storage');
      } catch { return unavailable('storage'); }
    },
    retainWith(peers) { for (const peer of peers) retentionPeers.add(peer); },
    retentionReady(id) {
      try {
        if (!deps.repoKey || !source.supports({ repoKey: deps.repoKey, sessionId: id }) || !source.allowed(id)) return false;
        const inspection = source.snapshot({ repoKey: deps.repoKey, sessionId: id });
        if (inspection.kind !== 'supported' || !inspection.capability.safeToMutate) return false;
        const session = deps.store().get(id);
        if (!session || !hasQaState(session) || !qaMayEvict(session, { repoKey: deps.repoKey, sessionId: id }, deps.retentionGuard?.(id))) return false;
        const path = deps.paths(id), text = deps.fs.readText(path.head);
        if (text === undefined || !qaMayEvict(parseQaProtectedHead(text), { repoKey: deps.repoKey, sessionId: id }, deps.retentionGuard?.(id))) return false;
        if (deps.fs.stat(path.rows) !== undefined) deps.fs.syncFile!(path.rows);
        syncQaHead(deps.fs, path.head, text);
        return deps.fs.readText(path.head) === text && qaMayEvict(parseQaProtectedHead(text), { repoKey: deps.repoKey, sessionId: id }, deps.retentionGuard?.(id));
      } catch { return false; }
    },
    bind(context, guard) {
      const scope = { repoKey: context.identity.repoKey, sessionId: context.identity.sessionId };
      if (!source.supports(scope)) return refusedPort();
      const binding = { root: canonical, lockRoot: deps.lockRoot, paths: deps.paths(scope.sessionId), fs: deps.fs, context,
        writeGuard: () => source.allowed(scope.sessionId) && peerWriteAllowed(scope.sessionId) && guard() };
      return context.qaVersion === 1 ? createQaFileBinding(binding) : createQaV2FileBinding({ ...binding,
        newAdmissionsVersion: context.qaVersion ?? 1,
        recoveryHistory: identity => context.recoveryHistory?.(identity) ?? { commands: new Map(), attemptIds: [] } });
    },
  };
  const capability = createQaRouter([source], () => source.key);
  const result: QaSessionCapability = { ...capability, canEvict: id => retentionAllowed([...retentionPeers], id), canWrite: peerWriteAllowed };
  nativeInspectors.set(result, nativeInspectors.get(capability)!);
  nativeWriteChecks.set(result, nativeWriteChecks.get(capability)!);
  return result;
}

export interface QaRouter extends QaSessionCapability {
  /** Synchronous ordinary writes preserve Q&A in its native home, without seeding. */
  ordinary(id: string, op: (store: ChatSessionStore) => void, legacy: () => void): void;
  /** Pinned read only when Q&A/unknown presence exists; undefined is not legacy fallback. */
  pinnedStore(id: string): ChatSessionStore | undefined;
  pinnedGet(id: string): ReturnType<ChatSessionStore['get']>;
}
export function createQaWrapperRouter(stores: readonly ChatSessionStore[], preferred: (id: string) => ChatSessionStore): QaRouter {
  const capabilities = stores.map(store => store.qa?.sources ? store.qa : createQaRefusedCapability(() => store, id => {
    try {
      if (store.qa !== undefined) { const p = store.qa.presence(id); return p === 'absent' || p === 'present' ? p : 'unknown'; }
      const session = store.get(id); if (session) return hasQaState(session) ? 'present' : 'absent';
      return store.list().some(s => s.id === id) ? 'unknown' : 'absent';
    } catch { return 'unknown'; }
  }));
  const sources = capabilities.flatMap(cap => cap.sources?.() ?? []);
  return createQaRouter(sources, id => {
    const index = stores.indexOf(preferred(id)); return index < 0 ? undefined : capabilities[index]?.home?.(id);
  });
}
/** A conflicting copy cannot be deleted to turn a read-only sibling into a writable owner. */
function retentionAllowed(sources: readonly QaPhysicalSource[], id: string): boolean {
  try {
    const groups = new Map<string, QaPhysicalSource[]>();
    for (const source of sources) { const group = groups.get(source.key) ?? []; if (!group.includes(source)) group.push(source); groups.set(source.key, group); }
    const states = [...groups.values()].map(group => ({ group, signals: group.map(source => source.presence(id)) }));
    if (states.some(({ signals }) => new Set(signals).size !== 1 || signals.some(p => p !== 'absent' && p !== 'present'))) return false;
    const bearing = states.filter(({ signals }) => signals[0] === 'present');
    if (!bearing.length) return true;
    if (bearing.length !== 1) return false;
    const owners = bearing[0]!.group;
    if (states.some(({ group }) => group[0]!.key !== owners[0]!.key && group.some(source => source.exists(id)))) return false;
    return owners.every(owner => owner.retentionReady?.(id) === true);
  } catch { return false; }
}
export function createQaRetentionGuard(stores: readonly ChatSessionStore[]): (id: string) => boolean {
  const sources = stores.flatMap(store => store.qa?.sources?.() ?? []);
  for (const source of sources) source.retainWith?.(sources);
  return id => stores.every(store => store.qa?.sources !== undefined) && retentionAllowed(sources, id);
}
function createQaRouter(all: readonly QaPhysicalSource[], preferred: (id: string) => string | undefined): QaRouter {
  for (const source of all) source.retainWith?.(all);
  // The extension's merged/verified composition can expose the same fallback several times.
  const groups = new Map<string, QaPhysicalSource[]>();
  for (const source of all) {
    const group = groups.get(source.key) ?? []; if (!group.includes(source)) group.push(source); groups.set(source.key, group);
  }
  const sources = [...groups.values()].map(g => g[0]!);
  const presence = (id: string): Presence => {
    const signals = [...groups.values()].map(group => {
      const aliases = group.map(s => { try { return s.presence(id); } catch { return 'unknown'; } });
      return new Set(aliases).size === 1 ? aliases[0] : 'unknown';
    });
    return signals.some(p => p !== 'present' && p !== 'absent') ? 'unknown' : signals.includes('present') ? 'present' : 'absent';
  };
  const home = (id: string): string | undefined => {
    const bearing = sources.filter(s => s.presence(id) === 'present');
    if (bearing.length > 1) return undefined;
    if (bearing.length === 1) return bearing[0]!.key;
    const exists = sources.filter(s => s.exists(id));
    const key = preferred(id);
    return exists.length === 1 ? exists[0]!.key : key;
  };
  const routeScope = (id: string): { scope: QaSessionScope; lockRoot: string } | undefined => {
    const native = all.filter(s => s.lockRoot !== undefined && s.repoKey !== undefined);
    const keys = new Set(native.map(s => JSON.stringify([qaCanonicalRoot(s.lockRoot!), s.repoKey])));
    if (keys.size !== 1) return undefined;
    const first = native[0]; return first?.lockRoot && first.repoKey ? { scope: { repoKey: first.repoKey, sessionId: id }, lockRoot: first.lockRoot } : undefined;
  };
  const select = (scope: QaSessionScope, write: boolean, complete = false): QaPhysicalSource => {
    if (presence(scope.sessionId) === 'unknown') throw new QaStorageRefused('storage');
    const bearing = sources.filter(s => s.presence(scope.sessionId) === 'present');
    if (bearing.length > 1) throw new QaStorageRefused('unsupported');
    const owner = sources.find(s => s.key === home(scope.sessionId));
    if (!owner || !groups.get(owner.key)!.every(s => s.supports(scope))) throw new QaStorageRefused('unsupported');
    if (write && !groups.get(owner.key)!.every(s => s.allowed(scope.sessionId))) throw new QaStorageRefused('storage');
    if (complete && bearing.length === 0) {
      const siblings = sources.filter(s => s.key !== owner.key && s.exists(scope.sessionId));
      if (siblings.length) {
        const current = owner.store().get(scope.sessionId);
        if (!current) throw new QaStorageRefused('storage');
        for (const source of siblings) {
          const sibling = source.store().get(scope.sessionId);
          if (!sibling || surplusRows(sibling.transcript, current.transcript).length || ownsReplay(sibling, current) && !ownsReplay(current, sibling)) throw new QaStorageRefused('storage');
        }
      }
    }
    return owner;
  };
  const stillOwner = (scope: QaSessionScope, key: string): boolean => {
    try { return select(scope, true).key === key; } catch { return false; }
  };
  const inspect = async (scope: QaSessionScope): Promise<QaSessionInspection> => {
    const route = routeScope(scope.sessionId);
    if (!route || route.scope.repoKey !== scope.repoKey) {
      const source = sources.find(s => s.presence(scope.sessionId) === 'present') ?? sources.find(s => s.exists(scope.sessionId));
      return source ? readOnly(source.snapshot(scope), 'unsupported') : unavailable('unsupported');
    }
    return withQaRoute(route.lockRoot, scope, async () => {
      try {
        const source = select(scope, false, true);
        const port = source.bind(contextFor(scope), () => stillOwner(scope, source.key));
        const result = await port.inspect();
        return stillOwner(scope, source.key) ? result : readOnly(result, 'storage');
      } catch (error) {
        const source = sources.find(s => s.presence(scope.sessionId) === 'present') ?? sources.find(s => s.exists(scope.sessionId));
        return source ? readOnly(source.snapshot(scope), error instanceof QaStorageRefused ? error.reason : 'storage') : unavailable('storage');
      }
    });
  };
  const router: QaRouter = {
    presence, sources: () => all, home, inspect, canEvict: id => retentionAllowed(all, id),
    async bind(context) {
      const scope = { repoKey: context.identity.repoKey, sessionId: context.identity.sessionId }, bindings = new Map<string, QaFileBinding>();
      const run = async <T>(write: boolean, work: (port: QaFileBinding) => Promise<T>): Promise<T> => {
        const route = routeScope(scope.sessionId);
        if (!route || route.scope.repoKey !== scope.repoKey) throw new QaStorageRefused('unsupported');
        return withQaRoute(route.lockRoot, scope, async () => {
          const source = select(scope, write, true);
          let port = bindings.get(source.key);
          if (!port) { port = source.bind(context, () => stillOwner(scope, source.key)); bindings.set(source.key, port); }
          return work(port);
        });
      };
      const mutation = async (work: (port: QaFileBinding) => Promise<QaMutationResult>): Promise<QaMutationResult> => {
        try { return await run(true, work); } catch (error) { if (error instanceof QaStorageRefused) return { ok: false, code: error.reason }; throw error; }
      };
      return { read: identity => run(false, port => port.read(identity)), mutate: command => mutation(port => port.mutate(command)), commitHost: command => mutation(port => port.commitHost(command)),
        migrate: token => run(true, port => { if (!port.migrate) throw new QaStorageRefused('unsupported'); return port.migrate(token); }) };
    },
    pinnedStore(id) { return (sources.find(s => s.presence(id) === 'present') ?? sources.find(s => s.exists(id)))?.store(); },
    pinnedGet(id) {
      const source = sources.find(s => s.presence(id) === 'present') ?? sources.find(s => s.exists(id));
      return source?.store().get(id);
    },
    ordinary(id, op, legacy) {
      const route = routeScope(id);
      const run = () => {
        if (presence(id) === 'absent') { legacy(); return; }
        if (!route) throw new QaSessionWriteRefused();
        let owner: QaPhysicalSource;
        try { owner = select(route.scope, true); } catch { throw new QaSessionWriteRefused(); }
        op(owner.store());
      };
      if (route) withQaRouteSync(route.lockRoot, route.scope, run); else run();
    },
  };
  nativeWriteChecks.set(router, scope => {
    const source = select(scope, true, true), snapshot = source.snapshot(scope);
    return snapshot.kind !== 'unsupported' && snapshot.capability.supportedVersion === 2 && snapshot.capability.safeToMutate;
  });
  nativeInspectors.set(router, inspect);
  return router;
}

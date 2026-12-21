/**
 * Epic E20261014613abdb3 Story S001 — setting up the repository's chat queue for a window.
 *
 * The pieces extension.ts needs, kept vscode-free so they are tested directly: the window key
 * (stable across reloads, kept in the workspace's state), the repository key (the real path of
 * the chat folder's git top-level, so windows on one working tree share a queue), the process
 * check, and the factory that opens the store and builds the window's worker. Epic
 * E20261014613abdb3 Story S005: when the queue cannot be opened the chat is disabled in that
 * window (there is no direct path), and the notice says so and names the cause.
 */

import type { ChatPanelLogger } from './chat-panel.js';
import { createChatQueueStore, StoreUnavailable, type LeaseClaim, type QueuedMessage, type SqliteDatabase, type SessionQueueStore } from './chat-queue-store.js';
import { createChatQueueWorker, createSessionQueueWorker, type ChatQueueWorker, type QueuedTurnRunner, type SessionQueueWorkerDeps } from './chat-queue-worker.js';
import { observeProcess, processDeparted, type ProcessObservation } from './session-lock.js';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { linuxProcessStart } from '../../../src/shared/daemon-process.js';
import type { QaQueueCutover } from './qa-queue-schema.js';
import { createQaAuthoringReadiness, createQaOutcomeReadiness, createQaRestartReadiness } from './qa-authoring-readiness.js';
import type { QaAuthoringPolicy } from './qa-authoring-readiness.js';
import { readQaOwnedGeneration } from './qa-generation-ownership.js';
import type { QaOwnedGeneration } from './qa-generation-ownership.js';
import type { QaStorageRegistration } from './qa-storage-inventory.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
import type { QaSessionCapability } from './qa-session-routing.js';

/** The workspace-state key of this window's queue key. */
export const WINDOW_KEY_STATE = 'insrc.chat.windowKey';

/** Why the chat queue could not be opened. */
export type QueueOpenFailure = 'no-sqlite' | 'newer-plugin' | 'other';

/** Said once when the queue cannot be used: the chat is disabled in this window. */
export const CHAT_DISABLED_NO_SQLITE_NOTICE = 'The chat is disabled in this window: this VS Code cannot load node:sqlite, which the chat queue needs.';
export const CHAT_DISABLED_NEWER_PLUGIN_NOTICE = 'The chat is disabled in this window: its queue was made by a newer insrc plugin; reload this window.';
export const chatDisabledOtherNotice = (reason: string): string => `The chat is disabled in this window: its queue could not be opened (${reason}).`;

/** Whether the chat is offered in a window: only when its queue could be created. */
export const chatIsOffered = (queue: unknown): boolean => queue !== undefined;

/** The cause of a failure to open the queue: a newer plugin's file, a runtime without node:sqlite, or anything else. */
export function classifyOpenFailure(err: unknown): QueueOpenFailure {
  const reason = err instanceof Error ? err.message : String(err);
  if (err instanceof StoreUnavailable && /newer plugin/.test(reason)) return 'newer-plugin';
  const code = (err as { code?: unknown } | null)?.code;
  if (code === 'ERR_UNKNOWN_BUILTIN_MODULE' || /node:sqlite/.test(reason)) return 'no-sqlite';
  return 'other';
}

export interface KeyValueState {
  get(key: string): string | undefined;
  update(key: string, value: string): unknown;
}

/** This window's key: created once and kept in the workspace's state, so a reload keeps it. */
export function windowKeyOf(state: KeyValueState, newId: () => string): string {
  const kept = state.get(WINDOW_KEY_STATE);
  if (typeof kept === 'string' && kept !== '') return kept;
  const id = newId();
  void state.update(WINDOW_KEY_STATE, id);
  return id;
}

export { repoKeyOf, queuePathOf } from './chat-queue-identity.js';

/**
 * ISSUE-056392991699e275: an owner window's identity, bound to its pid — `<pid>@<startedAt>`, where
 * startedAt is the boot-qualified start marker defaultIdentityOf reports (`linux:<boot_id>:<ticks>`
 * or `darwin-utc:<lstart>`). Binding the pid in makes a stale identity left beside a different pid (a
 * pre-fix window rewriting ownerHostPid only) unusable rather than misleading.
 */
export function formatOwnerIdentity(pid: number, startedAt: string): string {
  return `${pid}@${startedAt}`;
}

/** The start-marker kinds defaultIdentityOf produces; any other kind (e.g. a superseded local-time 'darwin:') is unusable. */
const OWNER_MARKER = /^(?:linux:[^:\s]+:\d+|darwin-utc:.+)$/;

/**
 * The pid and start marker of an owner identity; undefined for a missing or malformed value, or a marker
 * of a kind defaultIdentityOf never produces — such a record takes the legacy (bare probe) path.
 */
export function parseOwnerIdentity(value: string | null | undefined): { readonly pid: number; readonly startedAt: string } | undefined {
  if (typeof value !== 'string') return undefined;
  const at = value.indexOf('@'); // the start marker itself may contain ':' but never splits the pid off
  const pidText = at > 0 ? value.slice(0, at) : '';
  const startedAt = value.slice(at + 1);
  if (!/^[1-9]\d*$/.test(pidText) || !OWNER_MARKER.test(startedAt)) return undefined;
  const pid = Number(pidText);
  return Number.isSafeInteger(pid) ? { pid, startedAt } : undefined;
}

/** Seams of defaultIdentityOf; each defaults to the real platform call. */
export interface OwnerIdentityDeps {
  readonly platform?: NodeJS.Platform | undefined;
  readonly readFile?: ((path: string) => string) | undefined;
  /** darwin: `ps -o lstart=,stat=` for the pid, run with TZ=UTC and LC_ALL=C. */
  readonly runPs?: ((pid: number) => string) | undefined;
  readonly probe?: ((pid: number) => 'present' | 'absent' | 'unknown') | undefined;
}

const defaultRunPs = (pid: number): string =>
  execFileSync('ps', ['-p', String(pid), '-o', 'lstart=,stat='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000, env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' } });

const defaultProbe = (pid: number): 'present' | 'absent' | 'unknown' => {
  try { process.kill(pid, 0); return 'present'; }
  catch (err) { const code = (err as NodeJS.ErrnoException).code; return code === 'ESRCH' ? 'absent' : code === 'EPERM' ? 'present' : 'unknown'; }
};

/**
 * ISSUE-056392991699e275 (LLD-99660481453d1482-s1): a pid's boot-qualified start marker, read on the chat
 * side so the daemon's kill-safe readProcessIdentity is untouched. Linux: `linux:<boot_id>:<stat field 22>`
 * from /proc/<pid>/stat and the boot id only — never the command line, so a kernel thread or a thread id
 * yields its own marker. darwin: `darwin-utc:<lstart>` from ps under TZ=UTC, unaffected by time-zone
 * changes. Undefined when the pid is positively absent or a zombie; throws when unverifiable (callers
 * then treat the owner as alive). Never used to authorise a signal.
 */
export function defaultIdentityOf(pid: number, deps: OwnerIdentityDeps = {}): string | undefined {
  if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error('invalid process id');
  const platform = deps.platform ?? process.platform;
  if (platform === 'linux') {
    const readFile = deps.readFile ?? ((path: string) => readFileSync(path, 'utf8'));
    const stat = (): { startedAt: string; zombie: boolean } | undefined => {
      try { return linuxProcessStart(readFile(`/proc/${pid}/stat`)); }
      catch (err) { if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw err; }
    };
    const first = stat();
    if (first === undefined || first.zombie) return undefined;
    const boot = readFile('/proc/sys/kernel/random/boot_id').trim();
    if (boot === '') throw new Error('boot id unreadable');
    const last = stat();
    if (last === undefined || last.zombie) return undefined;
    if (last.startedAt !== first.startedAt) throw new Error(`process ${pid} changed during identity capture`);
    return `linux:${boot}:${first.startedAt}`;
  }
  if (platform === 'darwin') {
    const probe = deps.probe ?? defaultProbe;
    let out = '';
    try { out = (deps.runPs ?? defaultRunPs)(pid); } catch { /* judged by the probe below */ }
    const m = /^(\w{3}\s+\w{3}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\s+\d{4})\s+(\S+)$/.exec(out.trim());
    if (m === null) {
      if (probe(pid) === 'absent') return undefined;
      throw new Error(`cannot verify process ${pid} start marker`);
    }
    if (m[2]!.startsWith('Z')) return undefined;
    return `darwin-utc:${m[1]!.replace(/\s+/g, ' ')}`;
  }
  throw new Error(`process identity is unsupported on ${platform}`);
}

/**
 * ISSUE-056392991699e275: this window's own owner identity, read once at activation. When it cannot be
 * read (unsupported platform, unreadable /proc) the window records no identity — its turns and locks
 * stay legacy (bare pid probe, observer fallback) — and one warning says so.
 */
export function captureOwnerIdentity(pid: number, warn: (message: string) => void, identityOf: (pid: number) => string | undefined = defaultIdentityOf): string | undefined {
  try {
    const startedAt = identityOf(pid);
    if (startedAt !== undefined) return formatOwnerIdentity(pid, startedAt);
    warn(`[chat] this window's process identity (pid ${pid}) could not be read; its chat turns are recorded by pid only`);
  } catch (err) {
    warn(`[chat] this window's process identity (pid ${pid}) could not be read (${err instanceof Error ? err.message : String(err)}); its chat turns are recorded by pid only`);
  }
  return undefined;
}

/**
 * Treat an unverified departure as still occupied for legacy queue callers.
 *
 * ISSUE-056392991699e275: with an `identityOf` reader and an owner `identity` bound to the same pid,
 * liveness is decided by identity — gone or a different identity is departed (a reused pid or
 * thread id, or any pid after a reboot), the same identity is alive, and an unreadable identity is
 * alive (never steal from a window that might be live). An identity that is absent, malformed or
 * bound to another pid is ignored and the call behaves exactly as without it.
 */
export function processAliveCheck(
  isAlive: (pid: number) => boolean,
  startTimeOf: (pid: number) => number | undefined,
  identityOf?: (pid: number) => string | undefined,
): (pid: number, startedAt?: number, identity?: string) => boolean {
  return (pid, startedAt, identity) => {
    const bound = identityOf !== undefined ? parseOwnerIdentity(identity) : undefined;
    if (identityOf !== undefined && bound !== undefined && bound.pid === pid) {
      let current: string | undefined;
      try {
        current = identityOf(pid);
      } catch {
        return true;
      }
      return current !== undefined && current === bound.startedAt;
    }
    return !processDeparted(observeProcess(pid, isAlive, startTimeOf), startedAt);
  };
}

export interface QueueFactoryDeps {
  readonly generation?: QaOwnedGeneration | undefined;
  readonly path: string;
  readonly openDatabase: (path: string) => SqliteDatabase;
  readonly now: () => number;
  readonly pluginVersion: string;
  readonly claim: LeaseClaim;
  readonly isAlive: (pid: number, startedAt?: number) => boolean;
  readonly mode?: 'session-leases' | undefined;
  readonly qa?: QaQueueCutover | undefined;
  readonly storageRegistration?: QaStorageRegistration | undefined;
  readonly qaAdmission?: SessionQueueWorkerDeps['qaAdmission'];
  /** Queue opens/registers before file producers; capture the actual merged
   * native capability only when the later host runner is composed. */
  readonly qaCapability?: (() => QaSessionCapability | undefined) | undefined;
  /** Private host policy, deliberately absent in production until full qualification and approval. */
  readonly qaAuthoring?: QaAuthoringPolicy | undefined;
  readonly qaProducer?: ((message: QueuedMessage) => string | undefined) | undefined;
  readonly observe?: ((pid: number) => ProcessObservation) | undefined;
  readonly log: ChatPanelLogger;
  /** Shows a notice to the user (once per window). */
  readonly notify: (message: string) => void;
}

/**
 * Opens the repository's queue and returns the factory the chat host builds its worker with, or
 * undefined (with the notice shown once) when the queue cannot be used: the chat is then disabled.
 */
export function createQueueFactory(deps: QueueFactoryDeps): ((runner: QueuedTurnRunner) => ChatQueueWorker) | undefined {
  try {
    if (deps.generation && readQaOwnedGeneration(deps.generation).paths.queuePath !== deps.path) throw new StoreUnavailable('generation queue scope changed');
    if (deps.mode === 'session-leases') {
      let store: SessionQueueStore;
      try { store = createChatQueueStore({ ...deps, mode: 'session-leases', protectLegacyWriters: true }); }
      catch (error) {
        if (!deps.qa || deps.generation) throw error;
        // This succeeds only if cutover did not commit. A v4/newer/damaged queue
        // refuses the v3 constructor; never downgrade it to force ordinary sends.
        try { store = createChatQueueStore({ ...deps, qa: undefined, mode: 'session-leases', protectLegacyWriters: true }); }
        catch { throw error; }
        deps.log.warn(`[chat-queue] Q&A cutover unavailable; ordinary schema3 chat retained: ${error instanceof Error ? error.message : String(error)}`);
      }
      return (runner) => {
        const capability = deps.qaCapability?.();
        const admission: SessionQueueWorkerDeps['qaAdmission'] = deps.qaAdmission ?? (capability && runner.qaIntent ? { capability, intent: runner.qaIntent } : undefined);
        const readiness = admission ? createQaAuthoringReadiness(store, admission.capability, deps.qaAuthoring) : undefined;
        // Explicit production policy also governs delivery/restart when new
        // authoring is disabled. Omitted policy is only the old component seam.
        const outcomeReadiness = deps.qaAuthoring ? createQaOutcomeReadiness(store, deps.qaAuthoring) : undefined;
        return createSessionQueueWorker({ store, claim: deps.claim, runner, observe: deps.observe, now: deps.now, log: deps.log, qaProducer: deps.qaProducer,
          qaAdmission: admission && readiness ? { ...admission,
            intent: message => readiness.enabled() ? admission.intent(message) : undefined,
            ...(deps.qaAuthoring?.select ? { select: (intent: QaProducerIntent, message: QueuedMessage) => readiness.select(message.sessionId, intent) } : {}),
            ready: async (token, intent) => await readiness.ready(token, intent) && (await admission.ready?.(token, intent) ?? true) && readiness.current(token, intent),
            ensure: readiness.ensure,
            ...(readiness.invocation ? { invocation: readiness.invocation } : {}),
            canSpawn: (token, intent, turnId) => (admission.canSpawn?.(token, intent, turnId) ?? true) && readiness.beforeSpawn(token, intent, turnId),
            ...(outcomeReadiness ? { dispatchReady: outcomeReadiness.ready, dispatchCanSpawn: outcomeReadiness.beforeSpawn,
              dispatchEnsure: outcomeReadiness.ensure, ...(outcomeReadiness.invocation ? { dispatchInvocation: outcomeReadiness.invocation } : {}) } : {}),
            ...(deps.qaAuthoring ? { restartRuntime: createQaRestartReadiness(deps.qaAuthoring, store) } : {}),
          } : undefined });
      };
    }
    const store = createChatQueueStore({ path: deps.path, openDatabase: deps.openDatabase, now: deps.now, pluginVersion: deps.pluginVersion, log: deps.log });
    return (runner) => createChatQueueWorker({ store, claim: deps.claim, runner, isAlive: deps.isAlive, now: deps.now, log: deps.log });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    deps.log.warn(`[chat-queue] not available, the chat is disabled in this window: ${reason}`);
    const cause = classifyOpenFailure(err);
    deps.notify(cause === 'newer-plugin' ? CHAT_DISABLED_NEWER_PLUGIN_NOTICE : cause === 'no-sqlite' ? CHAT_DISABLED_NO_SQLITE_NOTICE : chatDisabledOtherNotice(reason.replace(/^the chat queue could not be (?:opened|prepared): /, '')));
    return undefined;
  }
}

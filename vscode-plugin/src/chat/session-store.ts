/**
 * Story E20260925edb76e2e:S003 / sc4 — the extension-local chat/session store.
 *
 * The persisted ChatSession record + the store interface every chat surface reads
 * (S005 history/provider, S006 edit-mode). Chat history is kept EXTENSION-LOCAL
 * (k3), never in the daemon graph/config store. The extension keeps NEW sessions in files under
 * <workspace>/.insrc/chat-sessions and still reads the legacy global ~/.insrc/chat-sessions
 * (session-file-store.ts, merged by createMergedChatSessionStore); the Memento binding below is
 * the store the tests build on, and its keys are what the one-time migration out of globalState reads.
 * A missing/corrupt entry degrades to empty rather than throwing (durability NFR).
 *
 * vscode-free: the store depends only on the structural {@link MementoLike} shape,
 * so the real vscode.Memento passes directly and tests inject an in-memory double.
 */
import type { HistoryFile, HistoryScan } from './session-merge.js';
import { scanHistory as scanHistoryFile, surplusInFile } from './session-merge.js';
import type { ProviderId, QaAdapterCheckpoint } from './cli-adapter.js';
import type { PermissionMode } from './protocol.js';
import type { AttachmentRef } from './attachment-store.js';
import type { QaTranscriptRef } from './qa-session-state.js';
import { hasQaState, qaMayEvict, QaSessionWriteRefused } from './qa-session-guards.js';
import { createQaRefusedCapability, createQaWrapperRouter } from './qa-session-routing.js';
import type { QaSessionCapability } from './qa-session-routing.js';

/**
 * A durable transcript row. A discriminated union over `role`:
 * - `user` / `assistant` — a plain message row carrying `text` (a user row may carry `attachments`).
 * - `marker` — a lifecycle marker row (S008) carrying `text` + an optional sc1 `cssClass`.
 * - `tool-result` — S001 (dev-chat ux polish): a structured tool-output row carrying the tool
 *   `output` and an optional correlated `command` (NO `text`). Plain-serialisable, so it round-trips
 *   through the Memento with no per-row migration (isSession does no per-row check).
 * - `permission-outcome` — S003 (dev-chat ux polish): the RESOLVED decision of a permission card
 *   (approve/deny), carrying the `toolName` + `decision`, so a restored session shows a decided,
 *   non-actionable chip in place of the live-only approval card. Plain-serialisable (same as above).
 *
 * Every variant carries `at`. Existing user/assistant/marker rows keep their exact shape (k1).
 */
export type TranscriptEntry =
  | QaTranscriptRef
  | {
      readonly role: 'user' | 'assistant' | 'marker';
      readonly text: string;
      /** sc1 marker class for a role:'marker' row (S008); absent on user/assistant + pre-S008 rows. */
      readonly cssClass?: string;
      readonly at: string;
      /**
       * Epic 475c05cb4d0b796a/s1: provenance for assistant rows — the turn whose assistant-delta
       * produced this row. Absent on pre-upgrade rows (and on user/marker rows), which keep their
       * exact shape; the pinned-response restore groups rows by this id when present.
       */
      readonly turnId?: string;
      /**
       * Epic 475c05cb4d0b796a/s1: true when this assistant row is an informational notice
       * (persistInfo), not a provider response — such rows are never eligible for the pinned
       * latest-response widget, live or after restore. Absent on pre-upgrade rows.
       */
      readonly info?: boolean;
      /**
       * Story E2026101259da3204:S001: the files a role:'user' message carried; absent when it had
       * none (so every other row keeps its exact shape). `text` stays the user's own words.
       */
      readonly attachments?: readonly AttachmentRef[];
    }
  | {
      readonly role: 'tool-result';
      /** The command the tool ran, when the adapter could correlate it back; absent otherwise. */
      readonly command?: string;
      /** The tool's output text (may be empty). */
      readonly output: string;
      readonly at: string;
    }
  | {
      readonly role: 'permission-outcome';
      /** The tool the approval card gated (e.g. 'Bash', 'Write'). */
      readonly toolName: string;
      /** The user's decision on the card. */
      readonly decision: 'approved' | 'rejected';
      readonly at: string;
    }
  | {
      /**
       * S004 (dev-chat ux polish): the RESOLVED choice of a selection widget (the user confirmed
       * one or more chips), so a restored session shows a decided, non-actionable chip listing the
       * chosen label(s) in place of the live-only widget. Plain-serialisable (same as tool-result /
       * permission-outcome above). `at` is the ISO timestamp, matching every other variant's style.
       */
      readonly role: 'selection-outcome';
      /** The chosen option labels (in confirm order). */
      readonly chosen: readonly string[];
      readonly at: string;
    }
  | {
      /**
       * Story E20261013b2e8109f:S001: one section of the diff of what a turn changed, drawn as a
       * widget. Rows are only ever pushed, so a section that changes again is saved as a NEW row:
       * the section's first row carries `sid`, unique in the transcript, and each later version
       * carries `replaces` with that sid (and no sid of its own). A row with `replaces` is never
       * drawn at its own place; the window cut (transcript-window.ts) gives the latest version at
       * the first row's place. The link is by id, never by position: another window's rows can sit
       * before this window's new rows in the file.
       */
      readonly role: 'diff';
      readonly sid?: string;
      readonly replaces?: string;
      /** As git names it: relative to the workspace folder, with forward slashes. */
      readonly path: string;
      readonly oldStart: number;
      readonly oldLines: number;
      readonly newStart: number;
      readonly newLines: number;
      /** Added and removed lines of the whole section, also when `lines` is cut. */
      readonly added: number;
      readonly removed: number;
      /** The diff lines with their ' ', '+', '-' or '\\' prefix (at most 400). */
      readonly lines: readonly string[];
      /** How many diff lines were left out of `lines`. */
      readonly omitted?: number;
      readonly binary?: true;
      readonly fileState?: 'new' | 'deleted';
      /** The git ids of the file's versions before and after the change, and the size of its whole patch (new rows only). */
      readonly oldBlob?: string;
      readonly newBlob?: string;
      readonly fileDiffBytes?: number;
      /** The section is gone (the change was undone): the widget is not drawn. */
      readonly withdrawn?: true;
      readonly at: string;
    };

/** The saved row of one diff section. */
export type DiffRow = Extract<TranscriptEntry, { role: 'diff' }>;

export interface ChatSession {
  /** Recovery creates an independent empty chat; this link grants no native or Q&A authority. */
  recoveryOrigin?: { readonly repoKey: string; readonly sessionId: string; readonly recoveryId: string };
  readonly id: string;
  readonly provider: ProviderId;
  nativeSessionId?: string;
  readonly createdAt: string;
  title: string;
  editMode: 'auto' | 'review';
  /**
   * S001 (bugfix): the per-session chat mode (Manual / Edit Automatically / Auto), persisted so it
   * survives reload + follows the session when switched. Optional for back-compat: a pre-mode
   * session (or a corrupt value) defaults to 'manual' on read.
   */
  mode?: PermissionMode;
  /**
   * The run config chosen in the chat panel's bottom-right controls: `model` is an
   * id/alias of the provider's family (absent = the CLI's own default model) and
   * `effort` a level of that model's efforts (absent = the CLI's default). Persisted
   * per session; optional for back-compat (pre-run-config sessions read as absent).
   */
  model?: string | undefined;
  effort?: string | undefined;
  transcript: TranscriptEntry[];
  /** Raw persisted extension: inspect through sc4 before treating it as supported state. */
  qaState?: unknown | undefined;
  /**
   * ISSUE-b16c94b48deb035a: wall-clock time of the last SAVE (persisted in the file-store head),
   * a true write-order signal — unlike the last row's timestamp, which a concurrent suffix shared
   * by two copies makes identical. Used to break replay-marker ties between two copies.
   */
  savedAt?: string | undefined;
  /**
   * Story E202610101d04e560:S001: while a turn's output segment (session-output.ts) has not been
   * fully handled, where the panel got to. Sessions are kept in files under ~/.insrc/chat-sessions,
   * shared by every window, so ownerHostPid names the extension host following it. Optional for
   * back-compat.
   */
  liveTurn?: LiveTurn;
  /** Latest active phase, persisted in the session head rather than the transcript. */
  progress?: TurnProgress | undefined;
  /** The latest turn epoch remains in the head after its progress is cleared. */
  progressTurnEpoch?: number | undefined;
  /** Monotonic checkpoint revision. Kept after completion so old writes cannot revive progress. */
  progressRevision?: number | undefined;
  /**
   * E202611031bd72813:S001: active-chat lifecycle status shown in the chat panel's active
   * dropdown (red/yellow/green). Optional for back-compat: old rows without it are not-active
   * until a turn sets a status.
   */
  status?: ChatStatus | undefined;
  /** E202611031bd72813:S001: ms epoch of the last status-affecting event; drives the 30-min purge. */
  lastActivityAt?: number | undefined;
  /** E202611031bd72813:S001: persisted approval/selection requests (full payload + resolution). */
  pendingRequests?: PersistedRequest[] | undefined;
  /** E202611031bd72813:S001 t6: the approval queue's full snapshot (waiting, batches, ended,
   * grants) persisted before the queue is cleared on a chat switch, restored on attach. */
  queueSnapshot?: ApprovalQueueSnapshot | undefined;
  /** E202611031bd72813:S001: durable checkpoint of the detached-session observer cursor/decoder. */
  observerCheckpoint?: ObserverCheckpoint | undefined;
  /**
   * E202611031bd72813:S001 (manual review MR4): durable per-conversation set of insrc_present
   * declaration ids already dispatched to the presenter — shared by the live-turn, follow-reader
   * and detached-observer paths, so a replayed declaration (reattach/reload) never opens a second
   * panel for a declaration that was already presented. Distinct call ids still open distinct panels.
   */
  presentedDeclarations?: string[] | undefined;
}

/** E202611031bd72813:S001 — active-chat lifecycle status: working | waiting-input | done. */
export type ChatStatus = 'working' | 'waiting-input' | 'done';

export interface SessionProgress {
  readonly turnId: string;
  readonly startedAt?: number | undefined;
  readonly phase: 'starting' | 'working' | 'waiting-approval' | 'waiting-choice';
  readonly label?: string | undefined;
}

export interface TurnProgress extends SessionProgress {
  readonly turnEpoch: number;
}

export function setTurnProgress(session: ChatSession, next: TurnProgress | undefined): boolean {
  const prior = session.progress;
  if (prior?.turnId === next?.turnId && prior?.turnEpoch === next?.turnEpoch &&
      prior?.phase === next?.phase && prior?.label === next?.label && prior?.startedAt === next?.startedAt) return false;
  session.progress = next;
  if (next !== undefined) session.progressTurnEpoch = next.turnEpoch;
  session.progressRevision = (session.progressRevision ?? 0) + 1;
  return true;
}

/** Older heads can identify a live turn without having a wall-clock start time. */
export function readTurnProgress(session: ChatSession): SessionProgress | undefined {
  if (session.progress !== undefined) return session.progress;
  const turnId = session.liveTurn?.cursor.turnId;
  if (turnId === undefined) return undefined;
  const waiting = session.pendingRequests?.find((request) => request.turnId === turnId && !request.resolved);
  return { turnId, phase: waiting === undefined ? 'working' : waiting.kind === 'approval' ? 'waiting-approval' : 'waiting-choice' };
}

/** E202611031bd72813:S001 t3: a done chat leaves the active list after this much inactivity. */
export const ACTIVE_PURGE_MS = 30 * 60 * 1000;

/** E202611031bd72813:S001 t3: one entry of the active-chats list (drives the chat panel dropdown). */
export interface ActiveChatEntry extends ChatSummary {
  readonly status: ChatStatus;
  readonly lastActivityAt: number | undefined;
}

/**
 * E202611031bd72813:S001 — one persisted approval/selection request. Carries the full
 * actionable payload (QueuedApproval fields + batch/grant context for approvals; the complete
 * normalized SelectionRequestEvent for selections) plus resolution state, so a restored chat
 * can show its resolvable card again even when its LiveTurn is gone.
 */
export interface PersistedRequest {
  readonly requestId: string;
  readonly kind: 'approval' | 'selection';
  readonly turnId?: string | undefined;
  readonly title?: string | undefined;
  readonly detail?: string | undefined;
  readonly blockKind?: string | undefined;
  readonly toolName?: string | undefined;
  readonly command?: string | undefined;
  readonly prompt?: string | undefined;
  readonly options?: readonly string[] | undefined;
  readonly multi?: boolean | undefined;
  readonly resolved: boolean;
  readonly outcome?: string | undefined;
}

/**
 * E202611031bd72813:S001 — durable checkpoint for one session's background observer: the
 * output segment generation + cursor offset + stateful decoder state (selectionSeq counter and
 * any split selectionBuffer fragment), plus already-dispatched presentation declaration ids.
 */
import type { ApprovalQueueSnapshot } from './approval-queue.js';

export interface ObserverCheckpoint {
  /** The turn this checkpoint belongs to — a checkpoint of another turn is never reused. */
  readonly turnId: string;
  readonly generation: number;
  readonly offset: number;
  readonly selectionSeq: number;
  readonly selectionBuffer?: string | undefined;
  /** The decoder's captured native session id (codex thread.started / claude init), so a budget-limited pass that consumed it before completing still persists it on the next pass. */
  readonly sessionId?: string | undefined;
  /** tool_use id -> command / edit path, so a pass boundary between tool_use and tool_result keeps the correlation. */
  readonly toolCommands?: Readonly<Record<string, string>> | undefined;
  readonly editPaths?: Readonly<Record<string, string>> | undefined;
  /** ISSUE-516707441b5dc636: Codex item ids whose item.started already drew a tool row, and Claude task_id -> tool_use_id. */
  readonly startedCalls?: readonly string[] | undefined;
  readonly vibeTurnId?: string | undefined;
  readonly vibeDoneCalls?: readonly string[] | undefined;
  readonly taskCalls?: Readonly<Record<string, string>> | undefined;
  /** Optional bounded parser transport; never a Q&A draft/head. */
  readonly qa?: QaAdapterCheckpoint | undefined;
  /** A refusal survives observer recovery; only a new producing turn may enable Q&A again. */
  readonly qaMode?: 1 | 'blocked' | undefined;
  readonly declaredIds?: readonly string[] | undefined;
  /** Set when the checkpoint was rewound to just before a terminal — rewound only once per terminal. */
  readonly rewound?: boolean | undefined;
  /** A real terminal (done, or a non-observation error) was ingested at/before this checkpoint. */
  readonly sawTerminal?: boolean | undefined;
  /** Transcript rows the observer had persisted when this checkpoint was saved — a replaying pass
   * truncates back to this length before re-appending, so re-ingested events never duplicate rows. */
  readonly transcriptLen?: number | undefined;
  /** Set when this checkpoint's save DISCARDED destination rows: the replay cut index. The cut is
   * authoritative for [replayFrom, ...) — a stale other-root copy's rows there are never
   * resurrected into reads, even when trimming that copy was refused (git guard). */
  readonly replayFrom?: number | undefined;
}

/** A turn still being read from the session output file. */
export interface LiveTurn {
  readonly cursor: { readonly turnId: string; readonly generation: number; readonly offset: number };
  /**
   * E202611031bd72813:S001 t5: the transcript-follow cursor's own decoder state (selectionSeq +
   * split-marker buffer), saved with the cursor so a reattach between marker fragments resumes with
   * it — the observer checkpoint is the OTHER cursor's state and stays independent.
   */
  readonly decoder?: {
    readonly selectionSeq: number;
    readonly selectionBuffer?: string | undefined;
    readonly sessionId?: string | undefined;
    readonly toolCommands?: Readonly<Record<string, string>> | undefined;
    readonly editPaths?: Readonly<Record<string, string>> | undefined;
    /** ISSUE-516707441b5dc636: Codex item ids whose item.started already drew a tool row, and Claude task_id -> tool_use_id. */
    readonly startedCalls?: readonly string[] | undefined;
    readonly vibeTurnId?: string | undefined;
    readonly vibeDoneCalls?: readonly string[] | undefined;
    readonly taskCalls?: Readonly<Record<string, string>> | undefined;
    /** Optional bounded parser transport; never a Q&A draft/head. */
    readonly qa?: QaAdapterCheckpoint | undefined;
    readonly qaMode?: 1 | 'blocked' | undefined;
  } | undefined;
  readonly ownerHostPid: number;
  /** ISSUE-056392991699e275: the owner window's pid-bound identity ('<pid>@<startedAt>', see
   * formatOwnerIdentity), written and cleared together with ownerHostPid. Absent on records written
   * before it existed or by a window that could not read its identity (legacy: bare pid probe). */
  readonly ownerHostStartedAt?: string | undefined;
  readonly pid?: number | undefined;
  readonly startedAt?: number | null | undefined;
  /** Transcript rows persisted when this cursor was last saved — the observer truncates back to
   * this before replaying from an earlier point, so live-reader rows are never duplicated. */
  readonly transcriptLen?: number | undefined;
  /** Transcript rows present when this turn STARTED — an observer replaying from the turn's start
   * truncates to this, so rows the live reader persisted for this turn are replaced, not duplicated. */
  readonly turnStartLen?: number | undefined;
}

export interface ChatSummary {
  readonly id: string;
  readonly provider: ProviderId;
  readonly title: string;
  readonly updatedAt: string;
}

/** Metadata used to reconcile file-backed history without loading transcripts. */
export interface ChatListHead extends ChatSummary {
  readonly savedAt?: string | undefined;
  readonly progressTurnEpoch?: number | undefined;
  readonly observerCheckpoint?: ObserverCheckpoint | undefined;
  readonly status?: ChatStatus | undefined;
  readonly lastActivityAt?: number | undefined;
}

export function chatSummary(head: ChatSummary): ChatSummary {
  const { id, provider, title, updatedAt } = head;
  return { id, provider, title, updatedAt };
}

export function activeChatEntry(head: ChatListHead, now: number): ActiveChatEntry | undefined {
  const { status, lastActivityAt } = head;
  if (status === undefined || (status === 'done' && (lastActivityAt === undefined || now - lastActivityAt >= ACTIVE_PURGE_MS))) return undefined;
  return { ...chatSummary(head), status, lastActivityAt };
}

/** The per-session run config (model id/alias + effort level), both optional. */
export interface RunConfig {
  readonly model?: string | undefined;
  readonly effort?: string | undefined;
}

export interface ChatSessionStore {
  /** Raw capability presence must distinguish a read failure from an absent legacy field. */
  readonly qa?: QaSessionCapability | undefined;
  create(provider: ProviderId, run?: RunConfig): ChatSession;
  /**
   * A new in-memory session that is NOT persisted yet — it enters the store (index + history)
   * only on the first {@link save} (i.e. once it has a message). Lets the chat open a fresh
   * "draft" without cluttering history with empty chats that are never used. Same shape as
   * {@link create}, minus the immediate save.
   */
  draft(provider: ProviderId, run?: RunConfig): ChatSession;
  get(id: string): ChatSession | undefined;
  list(): ReadonlyArray<ChatSummary>;
  listHeads?(): readonly ChatListHead[];
  /** The file this session's rows are kept in, when the store keeps them in one and holds the session. */
  historyFile?(id: string): HistoryFile | undefined;
  /**
   * ISSUE-0d3939248a956860: whether a stored session has at least one transcript row. The chat's
   * history feed leaves out a session without one (an empty "new chat"), without deleting it.
   * Cheap: it never reads the transcript. False for an unknown id.
   */
  hasMessages(id: string): boolean;
  append(id: string, entry: TranscriptEntry): void;
  save(session: ChatSession, opts?: SaveOptions): void;
  /**
   * E202611031bd72813:S001: set the active-chat lifecycle status, stamping `lastActivityAt`
   * with the current time (monotonic per session — callers must not move it backwards).
   */
  setStatus(id: string, status: ChatStatus): void;
  /**
   * E202611031bd72813:S001 t3: the active-chats list — working/waiting-input always; done only
   * while inactivity < ACTIVE_PURGE_MS. Pure read: the purge is computed here, never destructive.
   */
  activeChats(nowMs?: number): ReadonlyArray<ActiveChatEntry>;
}

/** Legacy wrappers without the new signal may only establish absence from a healthy read/list. */
export function qaPresenceOf(store: ChatSessionStore, id: string): 'absent' | 'present' | 'unknown' {
  try {
    if (store.qa) {
      const presence = store.qa.presence(id);
      return presence === 'absent' || presence === 'present' ? presence : 'unknown';
    }
    const session = store.get(id);
    if (session !== undefined) return hasQaState(session) ? 'present' : 'absent';
    const physical = store as ChatSessionStore & { hasHead?(id: string): boolean };
    if (physical.hasHead?.(id) || store.list().some(s => s.id === id)) return 'unknown';
    return 'absent';
  } catch { return 'unknown'; }
}
const combinedQaPresence = (...values: readonly ('absent' | 'present' | 'unknown')[]): 'absent' | 'present' | 'unknown' =>
  values.includes('unknown') ? 'unknown' : values.includes('present') ? 'present' : 'absent';

/**
 * Options for save(). `replaceFrom` makes an authoritative REPLAY CUT explicit at the storage
 * boundary: destination transcript rows at index >= replaceFrom are being REPLACED and are never
 * resurrected by the cross-writer union, while rows present in the supplied transcript (e.g. a
 * separately verified concurrent suffix another window appended) are kept.
 */
export interface SaveOptions {
  readonly replaceFrom?: number | undefined;
  /**
   * Set by createVerifiedStore when it has ALREADY applied replay-marker authority before
   * delegating: the destination store must then NOT apply its own persisted-head marker cut
   * (the supplied object may legitimately be the marked authoritative copy). Legacy/direct
   * saves leave it unset, so the file store enforces the persisted marker itself.
   */
  readonly reconciled?: boolean | undefined;
  /**
   * A new session's history is this file, already scanned: a store that keeps rows in a file on the
   * same file seam copies its bytes instead of writing the rows again. Ignored when the session
   * already has files, when the scan does not describe exactly the rows supplied, or when the
   * store keeps no such file.
   */
  readonly copyHistoryFrom?: { readonly file: HistoryFile; readonly scan: HistoryScan } | undefined;
  /**
   * Story E20261211a21e8a34:S001 t7: the history is about to pass one buffer: once saved, hold it
   * by segment even though it is not yet long.
   */
  readonly segment?: boolean | undefined;
}

/** The slice of vscode.Memento this store needs (kept structural so the store is vscode-free). */
export interface MementoLike {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): void | PromiseLike<void>;
}

export interface MementoStoreDeps {
  readonly memento: MementoLike;
  readonly now?: () => string;
  readonly genId?: () => string;
  /**
   * Optional cap on how many sessions the index retains (S005): when set, save()
   * evicts the oldest (least-recently-saved) sessions + their blobs beyond the cap,
   * so extension-local history (k3) stays bounded. Unset = S003 unbounded behaviour.
   */
  readonly maxSessions?: number;
  /** Called with the id of each session evicted beyond the cap (so its output files can go too). */
  readonly onEvict?: ((sessionId: string) => void) | undefined;
}

/** The Memento key of the session id list, least recently saved first. */
export const INDEX_KEY = 'insrc.chat.index';
/** The Memento key prefix of one session's record; the session id follows it. */
export const SESSION_PREFIX = 'insrc.chat.session.';

/** Whether a stored value has the fields every session record must carry. */
export function isSession(v: unknown): v is ChatSession {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s['id'] === 'string' &&
    typeof s['provider'] === 'string' &&
    typeof s['createdAt'] === 'string' &&
    typeof s['title'] === 'string' &&
    (s['editMode'] === 'auto' || s['editMode'] === 'review') &&
    Array.isArray(s['transcript'])
  );
}

/**
 * E202611031bd72813:S001 — merge the active-chat fields of an incoming session with the
 * persisted record, so a stale object saved by another writer can neither regress nor drop
 * them: the record with the newer `lastActivityAt` owns `status`; `lastActivityAt` is the max;
 * `pendingRequests`/`observerCheckpoint` fall back to the persisted values when absent.
 * Returns the incoming object itself when nothing needs preserving (callers key bookkeeping
 * off object identity).
 */
export function mergeActiveChatFields(
  incoming: ChatSession,
  existing: ChatSession | undefined,
  opts?: { readonly replay?: boolean | undefined },
): ChatSession {
  if (existing === undefined) return incoming;
  const persistedEpoch = existing.progressTurnEpoch ?? 0;
  const incomingEpoch = incoming.progressTurnEpoch ?? 0;
  if (persistedEpoch > incomingEpoch ||
      (persistedEpoch === incomingEpoch && (existing.progressRevision ?? 0) > (incoming.progressRevision ?? 0))) {
    incoming.progress = existing.progress;
    incoming.progressTurnEpoch = existing.progressTurnEpoch;
    incoming.progressRevision = existing.progressRevision;
    if (existing.liveTurn === undefined) delete incoming.liveTurn;
    else incoming.liveTurn = existing.liveTurn;
  }
  const incAt = incoming.lastActivityAt ?? 0;
  const exAt = existing.lastActivityAt ?? 0;
  const staleWrite = exAt > incAt;
  // A stale write (older lastActivityAt) loses entirely: the persisted record owns all four
  // active-chat fields. Otherwise the incoming values win, falling back to persisted when absent.
  const status = staleWrite ? existing.status : (incoming.status ?? existing.status);
  const lastActivityAt = Math.max(incAt, exAt);
  const pendingRequests = staleWrite ? existing.pendingRequests : (incoming.pendingRequests ?? existing.pendingRequests);
  // An explicit replay save (replaceFrom) carries the authoritative new checkpoint — a newer
  // persisted lastActivityAt must not replace it with the stale cursor, or the cut marker and
  // the replacement's cursor are lost. On an ordinary stale write the persisted cursor wins, but
  // the durable cut marker is never regressed: replayFrom stays the EARLIEST of both.
  const im = incoming.observerCheckpoint?.replayFrom;
  const em = existing.observerCheckpoint?.replayFrom;
  let observerCheckpoint: ObserverCheckpoint | undefined;
  if (opts?.replay === true) observerCheckpoint = incoming.observerCheckpoint ?? existing.observerCheckpoint;
  else if (staleWrite) {
    observerCheckpoint = existing.observerCheckpoint;
    if (im !== undefined) {
      observerCheckpoint =
        observerCheckpoint !== undefined
          ? { ...observerCheckpoint, replayFrom: Math.min(im, observerCheckpoint.replayFrom ?? im) }
          : incoming.observerCheckpoint;
    }
  } else observerCheckpoint = incoming.observerCheckpoint ?? existing.observerCheckpoint;
  // The durable cut marker is never regressed: replayFrom stays the EARLIEST of the incoming and
  // persisted markers in EVERY branch — a later incoming marker (e.g. replayFrom=2 over a
  // persisted cut of 1) or a missing one must not overwrite the earlier cut, or a subsequent
  // stale save would resurrect the discarded rows.
  if (em !== undefined && observerCheckpoint !== undefined && (observerCheckpoint.replayFrom === undefined || observerCheckpoint.replayFrom > em)) {
    observerCheckpoint = { ...observerCheckpoint, replayFrom: em };
  }
  if (status === incoming.status && lastActivityAt === incAt && pendingRequests === incoming.pendingRequests && observerCheckpoint === incoming.observerCheckpoint) {
    return incoming;
  }
  // Mutate in place and return the same object: the file store keys its rows bookkeeping off
  // object identity, so cloning here would make the next save rewrite the transcript whole.
  incoming.status = status;
  incoming.lastActivityAt = lastActivityAt > 0 ? lastActivityAt : undefined;
  incoming.pendingRequests = pendingRequests;
  incoming.observerCheckpoint = observerCheckpoint;
  return incoming;
}

/** When a session last changed: its last row's time, or its creation time when it has no row. */
export function updatedAtOf(s: ChatSession): string {
  const last = s.transcript[s.transcript.length - 1];
  return last?.at ?? s.createdAt;
}

/** When a session was last SAVED (persisted write time), falling back to its last row's time. */
export function savedAtOf(s: ChatSession): string {
  return s.savedAt ?? updatedAtOf(s);
}

/**
 * True when `a` is the at-least-as-recently-WRITTEN copy. Compares persisted save times when BOTH
 * copies carry them (a true write-order signal); otherwise falls back to last-row times for both,
 * so a pre-savedAt object is never mixed-scale compared against a savedAt.
 */
export function newerOrEqual(a: ChatSession, b: ChatSession): boolean {
  if (a.savedAt !== undefined && b.savedAt !== undefined) return a.savedAt >= b.savedAt;
  return updatedAtOf(a) >= updatedAtOf(b);
}

type ReplayRevision = Pick<ChatListHead, 'savedAt' | 'updatedAt' | 'observerCheckpoint' | 'progressTurnEpoch'>;

const revisionOf = (session: ChatSession): ReplayRevision => ({
  savedAt: session.savedAt,
  updatedAt: updatedAtOf(session),
  observerCheckpoint: session.observerCheckpoint,
  progressTurnEpoch: session.progressTurnEpoch,
});

/** Compare cuts only within a turn. Row offsets across turns describe different revisions. */
function replayAuthority<T extends ReplayRevision>(preferred: T, other: T): T | undefined {
  const p = preferred.observerCheckpoint;
  const o = other.observerCheckpoint;
  if (p?.replayFrom === undefined) return o?.replayFrom === undefined ? undefined : other;
  if (o?.replayFrom === undefined) return preferred;
  if (p.turnId === o.turnId) {
    if (p.replayFrom !== o.replayFrom) return p.replayFrom < o.replayFrom ? preferred : other;
  } else {
    const pEpoch = preferred.progressTurnEpoch;
    const oEpoch = other.progressTurnEpoch;
    if (pEpoch !== undefined && oEpoch !== undefined && pEpoch !== oEpoch) return pEpoch > oEpoch ? preferred : other;
  }
  const newer = preferred.savedAt !== undefined && other.savedAt !== undefined
    ? preferred.savedAt >= other.savedAt
    : preferred.updatedAt >= other.updatedAt;
  return newer ? preferred : other;
}

export function ownsReplay(preferred: ChatSession, other: ChatSession): boolean {
  const p = revisionOf(preferred);
  return replayAuthority(p, revisionOf(other)) === p;
}

export function headOwnsReplay(head: ReplayRevision, other: ChatSession): boolean {
  return replayAuthority(head, revisionOf(other)) === head;
}

/**
 * The sc4 real binding over a vscode Memento. Sessions are stored one-per-key under
 * `insrc.chat.session.<id>` with an `insrc.chat.index` id list; all reads are
 * corruption-tolerant (get -> undefined, list -> []). Writes are fire-and-forget.
 */
export function createMementoChatSessionStore(deps: MementoStoreDeps): ChatSessionStore {
  const { memento } = deps;
  const now = deps.now ?? (() => new Date().toISOString());
  const genId = deps.genId ?? (() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  // A non-positive / fractional cap would wipe the active session on save; treat only a
  // positive integer as a real cap, otherwise fall back to the unbounded S003 behaviour.
  const maxSessions =
    deps.maxSessions !== undefined && deps.maxSessions >= 1 ? Math.floor(deps.maxSessions) : undefined;

  const readIndex = (): string[] => {
    try {
      const raw = memento.get<unknown>(INDEX_KEY);
      return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  };
  const writeIndex = (ids: string[]): void => {
    void memento.update(INDEX_KEY, ids);
  };

  // Legacy callers intentionally share ordinary session objects. Reserve this unsupported
  // field before exposing/persisting one so an alias cannot author Q&A behind save's fence.
  const reserveQaField = (session: ChatSession): ChatSession => {
    for (const field of ['qaState', 'toJSON']) Object.defineProperty(session, field, { value: undefined, enumerable: false, writable: false, configurable: false });
    return session;
  };
  const get = (id: string): ChatSession | undefined => {
    try {
      const raw = memento.get<unknown>(SESSION_PREFIX + id);
      return isSession(raw) ? hasQaState(raw) ? structuredClone(raw) : reserveQaField(raw) : undefined;
    } catch {
      return undefined;
    }
  };

  const save = (session: ChatSession): void => {
    if (hasQaState(session) || hasQaState(memento.get<unknown>(SESSION_PREFIX + session.id))) throw new QaSessionWriteRefused();
    // E202611031bd72813:S001: never regress or drop the active-chat fields on a stale write.
    reserveQaField(session);
    const toWrite = reserveQaField(mergeActiveChatFields(session, get(session.id)));
    toWrite.savedAt = now(); // persisted write-order signal (ISSUE-b16c94b48deb035a)
    void memento.update(SESSION_PREFIX + toWrite.id, toWrite);
    const ids = readIndex();
    if (maxSessions === undefined) {
      // S003 unbounded behaviour, preserved byte-for-byte when no cap is set.
      if (!ids.includes(session.id)) writeIndex([...ids, session.id]);
      return;
    }
    // S005 bounded history (k3): LRU-order by moving the saved id to the end, then
    // evict the oldest (front) beyond the cap — dropping each evicted session's blob
    // too (no orphaned keys). The id being saved is at the end, so it is never evicted.
    const reordered = ids.filter((id) => id !== session.id);
    reordered.push(session.id);
    if (reordered.length > maxSessions) {
      const cut = reordered.length - maxSessions;
      // E202611031bd72813:S001 t3: never evict an active/waiting session or one with unresolved
      // requests — evict only done chats, oldest first, up to the cut (the list may stay over the
      // cap rather than drop an active chat).
      const isEvictable = (id: string): boolean => {
        if (id === session.id) return false;
        const s = get(id);
        return s !== undefined && !hasQaState(s) && (s.status === undefined || s.status === 'done') && !(s.pendingRequests ?? []).some((r) => !r.resolved);
      };
      const evicted = reordered.filter(isEvictable).slice(0, cut);
      const evictedSet = new Set(evicted);
      for (const id of evicted) {
        void memento.update(SESSION_PREFIX + id, undefined);
        try {
          deps.onEvict?.(id);
        } catch {
          /* cleanup is best-effort; eviction itself has happened */
        }
      }
      writeIndex(reordered.filter((id) => !evictedSet.has(id)));
    } else {
      writeIndex(reordered);
    }
  };

    const draft = (provider: ProviderId, run?: RunConfig): ChatSession => ({
      id: genId(),
      provider,
      createdAt: now(),
      title: 'new chat',
      editMode: 'auto',
      mode: 'manual',
      ...(run?.model !== undefined ? { model: run.model } : {}),
      ...(run?.effort !== undefined ? { effort: run.effort } : {}),
      transcript: [],
    });

  const store: ChatSessionStore = {
    qa: createQaRefusedCapability(() => store, id => {
      try {
        const raw = memento.get<unknown>(SESSION_PREFIX + id);
        return raw === undefined ? 'absent' : hasQaState(raw) ? 'present' : isSession(raw) && raw.id === id ? 'absent' : 'unknown';
      } catch { return 'unknown'; }
    }),
    draft,
    create(provider: ProviderId, run?: RunConfig): ChatSession {
      const session = draft(provider, run);
      save(session); // create persists immediately (S005 eviction relies on this)
      return session;
    },
    get,
    hasMessages: (id: string): boolean => (get(id)?.transcript.length ?? 0) > 0,
    list(): ReadonlyArray<ChatSummary> {
      const out: ChatSummary[] = [];
      for (const id of readIndex()) {
        const s = get(id);
        if (s) out.push({ id: s.id, provider: s.provider, title: s.title, updatedAt: updatedAtOf(s) });
      }
      return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
    },
    append(id: string, entry: TranscriptEntry): void {
      const s = get(id);
      if (s === undefined) return; // corrupt/missing -> no-op, never throw
      s.transcript.push(entry);
      save(s);
    },
    save,
    activeChats(nowMs?: number): ReadonlyArray<ActiveChatEntry> {
      const now = nowMs ?? Date.now();
      const out: ActiveChatEntry[] = [];
      for (const id of readIndex()) {
        const s = get(id);
        if (s?.status === undefined) continue; // old rows are not-active
        if (s.status === 'done' && (s.lastActivityAt === undefined || now - s.lastActivityAt >= ACTIVE_PURGE_MS)) continue;
        out.push({ id: s.id, provider: s.provider, title: s.title, updatedAt: updatedAtOf(s), status: s.status, lastActivityAt: s.lastActivityAt });
      }
      return out;
    },
    setStatus(id: string, status: ChatStatus): void {
      const s = get(id);
      if (s === undefined) return; // corrupt/missing -> no-op, never throw
      // mutate in place (the file store keys row bookkeeping off object identity), monotonic
      // lastActivityAt: never moves backwards, while the status itself always applies
      s.status = status;
      s.lastActivityAt = Math.max(s.lastActivityAt ?? 0, Date.now());
      save(s);
    },
  };
  return store;
}

/** A volatile, in-memory ChatSessionStore for tests — a Map-backed {@link MementoLike} behind the same logic. */
export function createInMemoryChatSessionStore(deps?: {
  now?: () => string;
  genId?: () => string;
  maxSessions?: number;
  onEvict?: ((sessionId: string) => void) | undefined;
}): ChatSessionStore {
  const map = new Map<string, unknown>();
  const memento: MementoLike = {
    get<T>(key: string): T | undefined {
      return map.get(key) as T | undefined;
    },
    update(key: string, value: unknown): void {
      map.set(key, value);
    },
  };
  return createMementoChatSessionStore({ memento, ...(deps ?? {}) });
}

/**
 * ISSUE-b16c94b48deb035a: a project-scoped view over the legacy global store. `primary` is the
 * project-local store (`<workspace>/.insrc/chat-sessions`); `legacy` is the old global one
 * (`~/.insrc/chat-sessions`). NEW sessions (create/draft and their first save) go only to the
 * primary. Reads merge both, deduplicated by id with the primary winning, so history shows the
 * current project's sessions plus everything already in the global dir — no migration, no
 * per-session tag. A write (save/append/setStatus) is routed to the store that already owns the
 * id (primary first, else legacy), so an existing global session is updated where it lives and is
 * never copied into the project dir; an unknown id is written to the primary.
 */
export function createMergedChatSessionStore(primary: ChatSessionStore, legacy: ChatSessionStore): ChatSessionStore {
  const qaPresence = (id: string) => combinedQaPresence(qaPresenceOf(primary, id), qaPresenceOf(legacy, id));
  /**
   * The store that owns an existing id: primary when it has it, else legacy, else primary (a new
   * id). Resolved from the HEAD LISTS (`list()` reads heads only), never from `get()` — the history
   * feed calls `hasMessages` per session, and `get()` parses (and can repair/truncate) the whole
   * transcript file, which must not happen on a lightweight read path. The ownership map is cached
   * and rebuilt at most once per listing/writing pass, so a history feed (one `list()` + N
   * `hasMessages`) costs O(1) head scans per store, not O(N).
   */
  let ownerCache: Map<string, ChatSessionStore> | undefined;
  const owners = (): Map<string, ChatSessionStore> => {
    if (ownerCache === undefined) {
      const m = new Map<string, ChatSessionStore>();
      for (const c of legacy.list()) m.set(c.id, legacy);
      for (const c of primary.list()) m.set(c.id, primary); // primary wins
      ownerCache = m;
    }
    return ownerCache;
  };
  const ownerOf = (id: string): ChatSessionStore => owners().get(id) ?? primary;
  const qa = createQaWrapperRouter([primary, legacy], ownerOf);
  const invalidate = (): void => {
    ownerCache = undefined;
  };
  /** Merge two id-keyed lists, `first` winning on a shared id. */
  const mergeById = <T extends { readonly id: string }>(first: ReadonlyArray<T>, second: ReadonlyArray<T>): T[] => {
    const out = new Map<string, T>();
    for (const e of second) out.set(e.id, e);
    for (const e of first) out.set(e.id, e);
    return [...out.values()];
  };
  const byUpdatedDesc = (a: ChatSummary, b: ChatSummary): number => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0);
  return {
    qa,
    // New sessions are always created in the project-local store.
    create: (provider, run) => {
      invalidate();
      return primary.create(provider, run);
    },
    draft: (provider, run) => {
      invalidate();
      return primary.draft(provider, run);
    },
    get: (id) => qaPresence(id) === 'absent' ? primary.get(id) ?? legacy.get(id) : qa.pinnedGet(id),
    list: () => {
      const primaryChats = primary.list();
      const legacyChats = legacy.list();
      ownerCache = new Map([
        ...legacyChats.map(({ id }) => [id, legacy] as const),
        ...primaryChats.map(({ id }) => [id, primary] as const),
      ]);
      return mergeById(primaryChats, legacyChats).map(c => qaPresence(c.id) === 'absent' ? c : qa.pinnedStore(c.id)?.list().find(h => h.id === c.id) ?? c).sort(byUpdatedDesc);
    },
    // Precedence is by OWNERSHIP, not OR-ed: a primary-owned id is answered by the primary alone,
    // so a legacy copy can neither add messages to an empty primary session nor resurface in the
    // active list when the primary's own record is filtered out (e.g. done + purged).
    hasMessages: (id) => (qaPresence(id) === 'absent' ? ownerOf(id) : qa.pinnedStore(id))?.hasMessages(id) ?? false,
    append: (id, entry) => {
      invalidate(); // rebuild ownership from CURRENT heads before routing the write
      qa.ordinary(id, store => store.append(id, entry), () => ownerOf(id).append(id, entry));
    },
    save: (session, opts) => {
      invalidate();
      qa.ordinary(session.id, store => store.save(session, opts), () => ownerOf(session.id).save(session, opts));
    },
    setStatus: (id, status) => {
      invalidate();
      qa.ordinary(id, store => store.setStatus(id, status), () => ownerOf(id).setStatus(id, status));
    },
    activeChats: (nowMs) => {
      invalidate();
      const primaryIds = new Set(primary.list().map((c) => c.id));
      return [
        ...primary.activeChats(nowMs),
        ...legacy.activeChats(nowMs).filter((a) => !primaryIds.has(a.id)),
      ].flatMap(entry => qaPresence(entry.id) === 'absent' ? [entry] : qa.pinnedStore(entry.id)?.activeChats(nowMs).filter(e => e.id === entry.id) ?? []);
    },
  };
}

/**
 * ISSUE-b16c94b48deb035a (code review rev14): durable handoff record — append-only id set (same
 * shape as the known-ids registry): an id promoted to the fallback must never resurface from its
 * stale local source after the fallback copy is evicted.
 */
/**
 * ISSUE-b16c94b48deb035a: thrown by a file store whose writeGuard refused the write — BEFORE any
 * file was touched. The verified store catches it and redirects the write to the fallback, so a
 * session-specific git rejection never silently drops a write.
 */
export class WriteRefusedError extends Error {
  constructor(readonly sessionId: string, readonly root: string) {
    super(`write of session ${sessionId} to ${root} was refused by its git write guard`);
    this.name = 'WriteRefusedError';
  }
}

/** True when `err` is a write-guard refusal (so the verified store can redirect to the fallback). */
export function isWriteRefused(err: unknown): boolean {
  return err instanceof WriteRefusedError;
}

/**
 * Stable (object-keys-sorted) stringify — a VALUE's content identity, so rows with the same
 * fields in a different property order compare equal. Used for all cross-writer row dedupe.
 */
export function stableContentKey(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableContentKey).join(',')}]`;
  if (v !== null && typeof v === 'object') {
    const entries = Object.keys(v as Record<string, unknown>)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableContentKey((v as Record<string, unknown>)[k])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

/**
 * The rows of `rows` BEYOND the occurrence counts already covered by `covered`, in order.
 * Reconciliation is by occurrence count (a multiset diff), NOT a set: two distinct stream chunks
 * with identical content (same text/turnId/millisecond) are TWO rows and stay two, while a
 * retried copy of an already-present row adds nothing (idempotent). Row order and multiplicity
 * within a transcript are always preserved.
 */
/** The rows of `session` that `covered`, another record of the same chat, does not hold. */
export function surplusOf(session: ChatSession, covered: ChatSession): TranscriptEntry[] {
  return surplusRows(session.transcript, covered.transcript);
}

export function surplusRows(rows: readonly TranscriptEntry[], covered: readonly TranscriptEntry[]): TranscriptEntry[] {
  const remaining = new Map<string, number>();
  for (const r of covered) {
    const k = stableContentKey(r);
    remaining.set(k, (remaining.get(k) ?? 0) + 1);
  }
  const out: TranscriptEntry[] = [];
  for (const r of rows) {
    const k = stableContentKey(r);
    const left = remaining.get(k) ?? 0;
    if (left > 0) {
      remaining.set(k, left - 1);
      continue;
    }
    out.push(r);
  }
  return out;
}

/** Multiset union preserving order and multiplicity: all of `base`, then `other`'s surplus rows. */
export function unionRows(base: readonly TranscriptEntry[], other: readonly TranscriptEntry[]): TranscriptEntry[] {
  const extra = surplusRows(other, base);
  return extra.length === 0 ? [...base] : [...base, ...extra];
}

export interface PromotionLog {
  ids(): ReadonlySet<string>;
  /**
   * Durable-only view for file-backed logs: true only when the id is confirmed persisted in the
   * file. Absent on in-memory logs (ids() is then trusted). The store uses has() when present so a
   * failed append is never treated as a durable handoff.
   */
  has?(id: string): boolean;
  persistedIds?(): ReadonlySet<string>;
  note(id: string): void;
}

export interface VerifiedStoreDeps {
  readonly local: ChatSessionStore & { hasHead?(id: string): boolean };
  readonly fallback: ChatSessionStore & { hasHead?(id: string): boolean };
  /**
   * Git verification of the local root (real check-ignore + ls-files). Consulted before EVERY
   * write routing — pass a THROTTLED checker (one shared cache!): the local store's writeGuard
   * and read-repair switch must read the SAME cached verdict, or the router and the guard could
   * disagree and a write would be refused instead of redirected (and silently dropped).
   */
  readonly isLocalSafe: () => boolean;
  readonly warn?: (msg: string) => void;
  readonly promoted?: PromotionLog | undefined;
  /**
   * Positively evicted ids (the fallback store's onEvict), as a DURABLE registry so suppression
   * survives reloads and other windows. Only a POSITIVE eviction suppresses the stale local copy
   * of a promoted id — a transient fallback READ error must not hide healthy local history.
   */
  readonly evicted?: (() => ReadonlySet<string>) | undefined;
}

/**
 * ISSUE-b16c94b48deb035a: a write store over two candidate roots. WRITES go to the local root while
 * the (throttled) git verification says it is safe, else to the private fallback — so an in-session
 * ignore-rule change (branch switch, .gitignore edit) redirects writes instead of staging
 * transcripts. Reads union both copies by stable row content (neither side's rows are ever
 * hidden); a fully handed-off id is recorded
 * in `promoted`: from then on the fallback is that session's HOME — writes keep going there (even
 * after the local root verifies safe again, so appends stay readable where reads look) and reads
 * prefer it; if the fallback copy is ever evicted the stale local source does NOT resurface.
 * Seeding copies the source object's full transcript, and the panel's own save(session) writes
 * that object whole — no row is dropped.
 */
export function createVerifiedStore(deps: VerifiedStoreDeps): ChatSessionStore {
  const qaPresence = (id: string) => combinedQaPresence(qaPresenceOf(deps.local, id), qaPresenceOf(deps.fallback, id));
  const refuseQaRouting = (id: string) => { if (qaPresence(id) !== 'absent') throw new QaSessionWriteRefused(); };
  // No cache of our own: isLocalSafe is the caller's (shared, throttled) verdict, consulted on
  // every routing so the router and the local store's writeGuard can never disagree.
  let wasSafe = true;
  const localSafe = (): boolean => {
    let safe: boolean;
    try {
      safe = deps.isLocalSafe();
    } catch {
      safe = false;
    }
    if (!safe && wasSafe) deps.warn?.('the project-local chat dir failed git verification; routing new writes to the private fallback');
    wasSafe = safe;
    return safe;
  };
  // Durable-only when the log can say so: a promotion whose append failed is cached in ids() but
  // must NOT be trusted — after a reload the record would be gone and a durably evicted fallback
  // copy would resurrect the stale local source.
  const isPromoted = (id: string): boolean =>
    deps.promoted !== undefined && (deps.promoted.has !== undefined ? deps.promoted.has(id) : deps.promoted.ids().has(id));
  /**
   * True ONLY on positive, durable evidence that the id was evicted from the fallback. An
   * unreadable or incomplete registry is NOT evidence — it must never suppress healthy local
   * history (availability over a stale-copy risk when no positive record exists).
   */
  const isEvicted = (id: string): boolean => deps.evicted !== undefined && deps.evicted().has(id);
  /** True while the fallback still lists the id — a get() failure with the head still listed is a transient read error, not an eviction. */
  const fallbackListsId = (id: string): boolean => deps.fallback.list().some((c) => c.id === id);
  /**
   * True when the fallback copy is TRULY GONE: not listed AND no head file left. The durable
   * eviction record alone is write-ahead INTENT — an aborted eviction or an unreadable head must
   * not suppress the local copy. Stores without hasHead fall back to list omission alone.
   */
  const fallbackCopyGone = (id: string): boolean =>
    !fallbackListsId(id) && (deps.fallback.hasHead === undefined || !deps.fallback.hasHead(id));
  /**
   * A row's identity for content merges: stable stringify (object keys sorted), so rows with the
   * same fields in a different property order are recognized as the same row, not a duplicate.
   */
  /**
   * Copy the session into the write destination: whole-transcript clone when the destination lacks
   * it, otherwise a CONTENT UNION of the diverged copies (rows the destination lacks are appended),
   * so a handoff can never hide source-only rows.
   */
  const seed = (id: string, dest: ChatSessionStore, src: ChatSessionStore): void => {
    refuseQaRouting(id);
    const fromSrc = src.get(id);
    if (fromSrc === undefined) return;
    const inDest = dest.get(id);
    const srcMarker = fromSrc.observerCheckpoint?.replayFrom;
    const destMarker = inDest?.observerCheckpoint?.replayFrom;
    // O(1) no-op when this source object is unchanged since the last seed: the last seed
    // already made the destination cover the source, and the destination
    // only grows (or is intentionally cut) afterwards — re-running the union would be O(transcript)
    // per save for a retained dual copy. The destination's current length is deliberately NOT part
    // of the condition: it changes on every ordinary save.
    const st = seedState.get(id);
    // The no-op also requires the destination copy to still be READABLE: a damaged/lost
    // destination (get() undefined) must be re-seeded from the intact source, not skipped.
    if (st !== undefined && inDest !== undefined && st.src === fromSrc && st.srcLen === fromSrc.transcript.length &&
        st.srcSavedAt === fromSrc.savedAt && st.checkpoint === fromSrc.observerCheckpoint) {
      return;
    }
    const destAuthoritative = inDest !== undefined && ownsReplay(inDest, fromSrc);
    const sourceAuthoritative = !destAuthoritative && srcMarker !== undefined;
    const cut = destAuthoritative ? undefined : srcMarker;
    const srcRows = destAuthoritative && destMarker !== undefined
      ? fromSrc.transcript.slice(0, Math.max(0, destMarker))
      : fromSrc.transcript;
    if (inDest === undefined) {
      // The source's history file is copied byte for byte when it is exactly the rows being seeded.
      const file = src.historyFile?.(id);
      const scan = file === undefined ? undefined : scanHistoryFile(file, undefined, { rows: srcRows, key: stableContentKey });
      const copy = file !== undefined && scan !== undefined && scan.clean && scan.same === true ? { file, scan } : undefined;
      dest.save({ ...fromSrc, transcript: [...srcRows] }, { reconciled: true, ...(copy !== undefined ? { copyHistoryFrom: copy } : {}) }); // the marker travels with fromSrc's checkpoint
      const counts = new Map<string, number>();
      for (const r of srcRows) { const k = stableContentKey(r); counts.set(k, (counts.get(k) ?? 0) + 1); }
      seedCopied.set(id, counts);
      seedState.set(id, seedSnapshot(fromSrc));
      return;
    }
    const destRows = cut !== undefined ? inDest.transcript.slice(0, Math.max(0, cut)) : inDest.transcript;
    // When the destination's rows are all its own and the source's are all the source's, the rows the
    // destination lacks are found by reading both history files in chunks and comparing row hashes.
    const destFile = dest.historyFile?.(id), srcFile = src.historyFile?.(id);
    const byFiles = !sourceAuthoritative && cut === undefined && srcRows === fromSrc.transcript && destFile !== undefined && srcFile !== undefined
      ? surplusInFile(destFile, srcFile, stableContentKey, { destination: destRows, source: srcRows })
      : undefined;
    // Only when each file holds exactly the rows its store handed out: a store's copy can have been changed since it was read.
    const filesHoldRows = byFiles !== undefined && byFiles.destination.clean && byFiles.source.clean &&
      byFiles.destination.same === true && byFiles.source.same === true;
    // Occurrence-count union: multiplicity of repeated identical rows is preserved on both sides.
    const surplusFromSource = filesHoldRows ? byFiles.surplus : undefined;
    // The merged rows are built only where they are needed: the file path adds the missing rows to the destination's own object instead.
    const mergedRows = (): TranscriptEntry[] => surplusFromSource !== undefined ? (surplusFromSource.length === 0 ? destRows : [...destRows, ...surplusFromSource]) : sourceAuthoritative ? unionRows(srcRows, destRows) : unionRows(destRows, srcRows);
    // Transfer the same revision's checkpoint as the rows. Keep the earliest durable cut
    // as protection against obsolete rows in either copy.
    const allMarkers = [destMarker, srcMarker].filter((c): c is number => c !== undefined);
    const markerCpRaw = destAuthoritative || srcMarker === undefined ? inDest.observerCheckpoint : fromSrc.observerCheckpoint;
    const markerCp = markerCpRaw !== undefined && allMarkers.length > 1 ? { ...markerCpRaw, replayFrom: Math.min(...allMarkers) } : markerCpRaw;
    // Persist when the merge differs in CONTENT, not only in length/marker: same-length copies
    // can still hold different rows (e.g. a replay replacement in the source vs the stale
    // destination row at the same index).
    const contentChanged = surplusFromSource !== undefined
      ? surplusFromSource.length > 0
      : (() => { const merged = mergedRows(); return merged.length !== inDest.transcript.length || merged.some((r, i) => stableContentKey(r) !== stableContentKey(inDest.transcript[i]!)); })();
    // Also persist when only the CHECKPOINT metadata advanced (generation/offset/selectionSeq of
    // the authoritative copy) with identical transcript and replayFrom — a stale cursor must not
    // survive recovery.
    const cpChanged = markerCp !== undefined && stableContentKey(markerCp) !== stableContentKey(inDest.observerCheckpoint);
    if (contentChanged || cpChanged || (markerCp !== undefined && markerCp.replayFrom !== destMarker)) {
      if (surplusFromSource !== undefined && !cpChanged && (markerCp === undefined || markerCp.replayFrom === destMarker)) {
        // Only rows were missing: the destination's own object gains them and is saved, so the
        // file is appended to and the rows it already holds are not written again.
        for (const row of surplusFromSource) inDest.transcript.push(row); // not push(...rows): a long history exceeds the argument limit
        dest.save(inDest, { reconciled: true });
      } else {
        const base = sourceAuthoritative ? fromSrc : inDest;
        dest.save({ ...base, transcript: mergedRows(), ...(markerCp !== undefined ? { observerCheckpoint: markerCp } : {}) }, { reconciled: true });
      }
    }
    const copied = surplusFromSource ?? surplusRows(srcRows, destRows);
    const counts = new Map<string, number>();
    for (const r of copied) { const k = stableContentKey(r); counts.set(k, (counts.get(k) ?? 0) + 1); }
    seedCopied.set(id, counts);
    seedState.set(id, seedSnapshot(fromSrc));
  };
  /** Last object saved to a routed destination, per id — a caller continuing to save the SAME
   * object (the common case after a handoff seeded a clone) skips the O(transcript) union. The
   * saved length is kept too: rows the object gains BEYOND it are freshly appended and must
   * survive replay reconciliation as a concurrent suffix. */
  const lastSaved = new Map<string, { dest: ChatSessionStore; obj: ChatSession; len: number }>();
  /** Per OBJECT: the length it had when get() handed it out — the baseline that separates
   * freshly appended rows from pre-existing (possibly replay-discarded) ones on a first save.
   * Keyed by object identity (not per id) so an intervening get() cannot orphan a retained one. */
  const loaded = new WeakMap<ChatSession, number>();
  /** Per id, for the current write: content-key -> count of SOURCE rows the seed just copied into
   * the destination. Lets the save wrapper drop only those tail rows the seed already persisted,
   * while a genuinely fresh identical row keeps its multiplicity. Cleared after each write. */
  const seedCopied = new Map<string, Map<string, number>>();
  const seedSnapshot = (src: ChatSession) => ({
    src, srcLen: src.transcript.length, srcSavedAt: src.savedAt, checkpoint: src.observerCheckpoint,
  });
  /** A source with the same transcript and checkpoint can skip a repeated seed. */
  const seedState = new Map<string, ReturnType<typeof seedSnapshot>>();
  const legacyWriteTo = (id: string, op: (s: ChatSessionStore) => void, opts?: SaveOptions): void => {
    history = undefined;
    // Legacy routing/seeding has no Q&A authority. Capability-aware physical-owner
    // routing must handle these sessions; never promote them through this fallback path.
    refuseQaRouting(id);
    const guardedOp = (store: ChatSessionStore) => { refuseQaRouting(id); op(store); };
    // Retry an outstanding promotion append: until the handoff record is durable, isPromoted
    // does not trust it — re-note on every write so a transient failure is healed.
    if (deps.promoted !== undefined && deps.promoted.has !== undefined && deps.promoted.ids().has(id) && !deps.promoted.has(id)) {
      refuseQaRouting(id);
      deps.promoted.note(id);
    }
    // A fallback-CREATED id (the fallback has it, and the local root VERIFIABLY does not — no head
    // file, not merely an unreadable one) stays in the fallback for its lifetime: record the
    // promotion up front, so reads, summaries and writes all treat the fallback copy as home —
    // otherwise after the local root recovers, get() would base on a fresh local copy while
    // list() kept the stale fallback summary (divergent titles).
    if (!isPromoted(id) && deps.fallback.get(id) !== undefined) {
      const localAbsent =
        deps.local.hasHead !== undefined ? !deps.local.hasHead(id) : !deps.local.list().some((c) => c.id === id);
      if (localAbsent) { refuseQaRouting(id); deps.promoted?.note(id); }
    }
    if (isPromoted(id)) {
      // Already handed off: the fallback stays the session's home (reads prefer it there, so writes
      // must too — routing back to a recovered local root would make appends invisible), and a stale
      // local copy is never re-seeded into the fallback after a fallback eviction.
      const fallback = deps.fallback.get(id);
      if (opts?.replaceFrom === undefined && fallback !== undefined) {
        const local = deps.local.get(id);
        if (local !== undefined && ownsReplay(local, fallback) && !ownsReplay(fallback, local)) {
          seed(id, deps.fallback, deps.local);
        }
      }
      const before = opts?.replaceFrom === undefined ? undefined : fallback?.transcript.slice();
      try {
        guardedOp(deps.fallback);
      } finally {
        seedCopied.delete(id);
      }
      // A replay cut saved into the fallback home must also trim the stale local copy — promoted
      // reads union local rows, so an untrimmed local copy would resurrect the discarded segment.
      if (opts?.replaceFrom !== undefined) {
        try {
          const lc = deps.local.get(id);
          if (lc !== undefined && before !== undefined && lc.transcript.length > opts.replaceFrom &&
              surplusRows(lc.transcript, before).length === 0) {
            deps.local.save({ ...lc, transcript: lc.transcript.slice(0, opts.replaceFrom) }, { ...opts, reconciled: true });
          }
        } catch {
          /* the local root may refuse writes (git guard) — best effort only */
        }
      }
      return;
    }
    if (localSafe()) {
      // Root-level verdict is safe; the local store's own writeGuard still checks THIS session's
      // actual file names. A refusal throws before touching any file — redirect to the fallback
      // instead of dropping the write.
      try {
        if (opts?.replaceFrom === undefined) seed(id, deps.local, deps.fallback);
        guardedOp(deps.local);
        seedCopied.delete(id);
        return;
      } catch (e) {
        if (!isWriteRefused(e)) throw e;
        deps.warn?.(`session ${id} is not git-safe in the project-local dir; writing it to the private fallback`);
      }
    }
    try {
      if (opts?.replaceFrom === undefined) seed(id, deps.fallback, deps.local);
    } catch (error) {
      if (error instanceof QaSessionWriteRefused) throw error;
      /* seeding failed: the op below may still persist the session — promotion is decided after it */
    }
    guardedOp(deps.fallback);
    seedCopied.delete(id);
    // Record the handoff ONLY if the fallback copy is COMPLETE — it holds the session AND every row
    // the local source has. A partial copy (e.g. a failed union seed followed by a successful
    // append) must not be promoted: promoted reads exclude the local source and would hide its
    // source-only rows.
    const fromLocal = deps.local.get(id);
    const inFallback = deps.fallback.get(id);
    // Promote ONLY on a positive, successful local read whose every row is in the fallback. A
    // failed/absent local read (get() undefined — missing, unreadable head, or a transient list
    // error, none of which can be distinguished from inside this store) is NOT proof of absence:
    // promoting on it could hide local-only rows once reads recover. Not promoting is always
    // safe — with no local copy there is nothing stale to resurface, and reads union both sides.
    // Complete by OCCURRENCE COUNT: every local row (repeats included) must be covered by the
    // fallback copy — local [r,r] vs fallback [r] is NOT complete.
    // With a replay cut, only the kept local prefix [0, replaceFrom) must be covered — the
    // discarded rows are intentionally absent from the fallback.
    const localKept = opts?.replaceFrom !== undefined && fromLocal !== undefined ? fromLocal.transcript.slice(0, Math.max(0, opts.replaceFrom)) : fromLocal?.transcript;
    const complete =
      inFallback !== undefined && localKept !== undefined && surplusRows(localKept, inFallback.transcript).length === 0;
    if (complete) {
      refuseQaRouting(id);
      try {
        deps.promoted?.note(id);
      } catch (e) {
        // A failed promotion record must not fail the (already persisted) write: the id simply
        // stays unpromoted, and reads reconcile both copies by marker recency instead.
        deps.warn?.(`session ${id} was handed off but the promotion record failed: ${String(e)}`);
      }
    } else deps.warn?.(`session ${id} was not fully handed off to the private fallback; it stays readable from the local root`);
  };
  const qa = createQaWrapperRouter([deps.local, deps.fallback], (id) => isPromoted(id) ? deps.fallback : localSafe() ? deps.local : deps.fallback);
  const writeTo = (id: string, op: (store: ChatSessionStore) => void, opts?: SaveOptions): void => {
    history = undefined;
    qa.ordinary(id, op, () => legacyWriteTo(id, op, opts));
  };
  const byUpdatedDesc = (a: ChatSummary, b: ChatSummary): number => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0);
  const getImpl = (id: string): ChatSession | undefined => {
    if (qaPresence(id) !== 'absent') return qa.pinnedGet(id);
    const promoted = isPromoted(id);
    const local = deps.local.get(id);
    const fallback = deps.fallback.get(id);
    if (fallback === undefined) {
      return promoted && fallbackCopyGone(id) && isEvicted(id) ? undefined : local;
    }
    if (local === undefined) return fallback;
    const preferred = promoted ? fallback : local;
    const sibling = promoted ? local : fallback;
    const preferredRevision = revisionOf(preferred);
    const authority = replayAuthority(preferredRevision, revisionOf(sibling));
    const base = authority === undefined || authority === preferredRevision ? preferred : sibling;
    const other = base === local ? fallback : local;
    const cut = base.observerCheckpoint?.replayFrom;
    const transcript = unionRows(base.transcript, cut === undefined ? other.transcript : other.transcript.slice(0, Math.max(0, cut)));
    return transcript.length === base.transcript.length ? base : { ...base, transcript };
  };

  // A feed calls list() and then hasMessages() synchronously for each listed id. Share that
  // snapshot within the feed, and let standalone lookups and routing see fresh durable evidence.
  let history: Map<string, { head: ChatListHead; owner: ChatSessionStore }> | undefined;
  const scanHistory = (): NonNullable<typeof history> => {
    const { local, fallback, promoted } = deps;
    const promotionIds = promoted?.persistedIds?.() ?? (promoted?.has === undefined ? promoted?.ids() : undefined);
    const evicted = deps.evicted?.();
    const localHeads = new Map((local.listHeads?.() ?? local.list()).map((head) => [head.id, head]));
    const fallbackHeads = new Map((fallback.listHeads?.() ?? fallback.list()).map((head) => [head.id, head]));
    const out: NonNullable<typeof history> = new Map();
    for (const id of new Set([...localHeads.keys(), ...fallbackHeads.keys()])) {
      const l = localHeads.get(id);
      const f = fallbackHeads.get(id);
      if (qaPresence(id) !== 'absent') {
        const owner = qa.pinnedStore(id);
        const head = (owner?.listHeads?.() ?? owner?.list())?.find(h => h.id === id);
        if (owner && head) out.set(id, { head, owner });
        continue;
      }
      const handedOff = promotionIds?.has(id) ?? isPromoted(id);
      if (f === undefined && handedOff && evicted?.has(id) && !fallback.hasHead?.(id)) continue;
      const preferred = handedOff ? f : l;
      const sibling = handedOff ? l : f;
      const head = preferred === undefined || sibling === undefined
        ? preferred ?? sibling
        : replayAuthority(preferred, sibling) ?? preferred;
      if (head !== undefined) out.set(id, { head, owner: head === l ? local : fallback });
    }
    return out;
  };

  return {
    qa,
    create: (provider, run) => {
      history = undefined;
      if (localSafe()) {
        try {
          return deps.local.create(provider, run);
        } catch (e) {
          if (!isWriteRefused(e)) throw e;
          deps.warn?.('the project-local dir refused the new session (git guard); creating it in the private fallback');
        }
      }
      const s = deps.fallback.create(provider, run);
      deps.promoted?.note(s.id);
      return s;
    },
    draft: (provider, run) => (localSafe() ? deps.local : deps.fallback).draft(provider, run),
    get: (id) => {
      const r = getImpl(id);
      // Baseline = the length at FIRST handout of this object, never raised afterwards: rows the
      // caller appends after loading are fresh, and a repeated get() of the same (grown) object
      // must not reclassify them as pre-existing.
      if (r !== undefined && !loaded.has(r)) loaded.set(r, r.transcript.length);
      return r;
    },
    list: () => {
      const snapshot = scanHistory();
      history = snapshot;
      queueMicrotask(() => {
        if (history === snapshot) history = undefined;
      });
      return [...snapshot.values()].map(({ head }) => qaPresence(head.id) === 'absent' ? chatSummary(head) : qa.pinnedStore(head.id)?.list().find(h => h.id === head.id) ?? chatSummary(head)).sort(byUpdatedDesc);
    },
    hasMessages: (id) => {
      if (qaPresence(id) !== 'absent') return qa.pinnedStore(id)?.hasMessages(id) ?? false;
      const cached = history?.get(id);
      if (cached !== undefined) {
        if (cached.owner.hasMessages(id)) return true;
        if (cached.head.observerCheckpoint?.replayFrom === 0) return false;
        return (cached.owner === deps.local ? deps.fallback : deps.local).hasMessages(id);
      }
      if (isPromoted(id) && fallbackCopyGone(id) && isEvicted(id)) return false;
      return deps.local.hasMessages(id) || deps.fallback.hasMessages(id);
    },
    append: (id, entry) =>
      writeTo(id, (s) => {
        const cur = s.get(id);
        if (cur === undefined) return; // missing or damaged: a no-op, as the file store does
        // Multiplicity: a row identical to an existing one is NOT rejected — two identical stream
        // chunks are two rows. (Cross-writer retries of the same row are still deduped by the
        // occurrence-count reconciliation against disk inside the destination store.)
        s.append(id, entry);
      }),
    save: (session, opts) =>
      writeTo(session.id, (s) => {
        // A save of an object the destination does not track (e.g. read from the other root while
        // an append routed here meanwhile) would whole-write and drop or duplicate rows: merge as
        // a content union — the object's rows in order (multiplicity preserved), then the
        // destination's SURPLUS rows it lacks (occurrence-count diff, so a retried row adds
        // nothing and repeated chunks stay). With opts.replaceFrom (an authoritative replay
        // cut), destination rows at/after that index are being replaced and are never
        // resurrected; rows the supplied transcript carries (e.g. a concurrent suffix) are kept.
        // Ordinary appends skip the union entirely: without replaceFrom, a supplied transcript at
        // least as long as the destination's is authoritative — reconciling it would cost
        // O(transcript) per save. The union runs only when the destination is LONGER (a stale
        // object that must not drop another writer's rows) or a cut is explicit.
        const cur = s.get(session.id);
        const last = lastSaved.get(session.id);
        // The lastSaved shortcut applies only when NO replay marker is involved: another window
        // may have persisted a replayFrom cut to the destination since this object was last saved,
        // and marker authority must then be reconciled, not bypassed. Ordinary saves of unmarked
        // sessions keep the O(1) path.
        const curMarkFast = cur?.observerCheckpoint?.replayFrom;
        const sessMarkFast = session.observerCheckpoint?.replayFrom;
        // ... and the destination has not grown beyond this object's last save — another window's
        // append since then must be reconciled in, not hidden by the cached object.
        if (cur === undefined || cur === session || (last !== undefined && last.dest === s && last.obj === session && curMarkFast === undefined && sessMarkFast === undefined && cur.transcript.length <= last.len)) {
          // No destination copy, the supplied object IS the destination's own record, or it was
          // already reconciled and saved to this destination — nothing to redo: ordinary saves
          // stay O(1) instead of re-serializing the whole transcript.
          s.save(session, { ...opts, reconciled: true });
          lastSaved.set(session.id, { dest: s, obj: session, len: session.transcript.length });
          // The saved content is known (not fresh): advance the object's baseline to the saved length.
          // The baseline is the length at the object's last SAVE (it shrank with the object) —
          // not the max ever seen: a saved-shorter retained object must not keep a stale larger
          // baseline that would swallow a later fresh append.
          loaded.set(session, session.transcript.length);
          return;
        }
        // Resolve authority by the same revision rule as reads and seeding. When the
        // destination is authoritative its rows are never cut, and the supplied copy's rows
        // at/after the destination's marker are the discarded stale segment — dropped before the
        // union, never resurrected (covers both unmarked stale clones and already-marked ones).
        // When the supplied object is authoritative, the destination's contribution is cut at the
        // earliest of the explicit option and the supplied marker instead.
        const curMark = cur.observerCheckpoint?.replayFrom;
        const sessMark = session.observerCheckpoint?.replayFrom;
        const curAuthoritative = opts?.replaceFrom === undefined && ownsReplay(cur, session);
        const wcut = (curAuthoritative ? [opts?.replaceFrom] : [opts?.replaceFrom, sessMark]).filter((c): c is number => c !== undefined);
        const cut = wcut.length > 0 ? Math.min(...wcut) : undefined;
        const eligible = cut !== undefined ? cur.transcript.slice(0, Math.max(0, cut)) : cur.transcript;
        let sessionRows = session.transcript;
        if (curAuthoritative) {
          // Splice the destination's authoritative segment into the supplied copy: its prefix
          // [0, marker) is kept and the stale segment [marker, curLen) is replaced by the
          // destination's rows. Beyond that, the supplied copy's rows survive as a concurrent
          // suffix only when they are FRESH: either the supplied copy is at least as recently
          // written as the destination, or they were appended to this very object since its last
          // save (lastSaved length). An older, unmodified stale clone's extra rows are discarded.
          const m = Math.max(0, curMark!);
          const curLen = cur.transcript.length;
          const baseLen = last !== undefined && last.dest === s && last.obj === session ? last.len : loaded.get(session);
          const tailFrom =
            baseLen !== undefined
              ? Math.max(m, Math.min(baseLen, session.transcript.length))
              : newerOrEqual(session, cur)
                ? Math.max(curLen, m)
                : session.transcript.length;
          // The tail is occurrence-filtered against the destination: rows the seed already copied
          // into the destination (e.g. the object's own fresh appends) must not be duplicated.
          sessionRows = [
            ...session.transcript.slice(0, Math.min(m, session.transcript.length)),
            ...cur.transcript.slice(Math.min(m, curLen)),
            // Tail rows drop only on PROVENANCE, never on content alone (a genuinely fresh row
            // identical to a destination row keeps its multiplicity): either the seed copied that
            // very row into the destination this write, or the destination's row at the same index
            // is reference-shared with the session (an aliased cache object, not another writer).
            ...(() => {
              const copied = seedCopied.get(session.id);
              const tail: TranscriptEntry[] = [];
              for (let i = tailFrom; i < session.transcript.length; i++) {
                const r = session.transcript[i]!;
                const k = stableContentKey(r);
                const c = copied?.get(k) ?? 0;
                if (c > 0 && copied !== undefined) { copied.set(k, c - 1); continue; }
                if (i < curLen && cur.transcript[i] !== undefined && stableContentKey(cur.transcript[i]!) === k && session.transcript.includes(cur.transcript[i]!)) continue;
                tail.push(r);
              }
              return tail;
            })(),
          ];
        }
        // Preserve the durable cut marker on the SAVED object: a stale supplied clone whose
        // checkpoint lacks replayFrom must not clear the destination's persisted marker, or a
        // later stale save would resurrect the discarded rows.
        if (curMark !== undefined) {
          // The AUTHORITATIVE side's checkpoint fields win; only the durable cut marker is forced
          // to the earliest replayFrom. When the destination is authoritative, a stale incoming
          // checkpoint (old generation/offset) must not regress the cursor; an explicit replay
          // save (opts.replaceFrom) keeps the incoming advanced fields.
          const minMark = sessMark !== undefined ? Math.min(curMark, sessMark) : curMark;
          // Take the AUTHORITATIVE side's checkpoint WHOLESALE — spreading both would resurrect
          // stale optional decoder fields (selectionBuffer, toolCommands, ...) that the
          // authoritative checkpoint has already consumed and dropped. Only replayFrom is forced.
          session.observerCheckpoint = curAuthoritative
            ? { ...cur.observerCheckpoint!, replayFrom: minMark }
            : { ...(session.observerCheckpoint ?? cur.observerCheckpoint!), replayFrom: minMark };
        }
        // Merge DESTINATION-FIRST (unionRows(eligible, sessionRows)): the rows file keeps disk
        // order, and the saved object must match it — a caller-first merge would leave the cached
        // object ordered differently from disk, so later replay indices would point at
        // different rows and could resurrect a discarded one.
        const merged = unionRows(eligible, sessionRows);
        if (merged.length !== session.transcript.length || merged.some((r, i) => r !== session.transcript[i])) {
          // The caller's object gains the destination-surplus rows (a merge, not a collapse), and
          // IT is saved: repeated saves of the same object then hit the lastSaved fast path and
          // the destination's tracked fast path — no repeated O(transcript) reconciliation or
          // whole-file rewrite.
          session.transcript = merged;
        }
        s.save(session, { ...opts, reconciled: true });
        lastSaved.set(session.id, { dest: s, obj: session, len: session.transcript.length });
          // The saved content is known (not fresh): advance the object's baseline to the saved length.
          // The baseline is the length at the object's last SAVE (it shrank with the object) —
          // not the max ever seen: a saved-shorter retained object must not keep a stale larger
          // baseline that would swallow a later fresh append.
          loaded.set(session, session.transcript.length);
      }, opts),
    setStatus: (id, status) => writeTo(id, (s) => s.setStatus(id, status)),
    activeChats: (nowMs) => {
      const now = nowMs ?? Date.now();
      const localActives = deps.local.listHeads === undefined ? new Map(deps.local.activeChats(now).map((entry) => [entry.id, entry])) : undefined;
      const fallbackActives = deps.fallback.listHeads === undefined ? new Map(deps.fallback.activeChats(now).map((entry) => [entry.id, entry])) : undefined;
      const out: ActiveChatEntry[] = [];
      for (const [id, { head, owner }] of history ?? scanHistory()) {
        if (qaPresence(id) !== 'absent') {
          const entry = qa.pinnedStore(id)?.activeChats(now).find(e => e.id === id);
          if (entry) out.push(entry);
          continue;
        }

        const entries = owner === deps.local ? localActives : fallbackActives;
        const entry = entries === undefined ? activeChatEntry(head, now) : entries.get(id);
        if (entry !== undefined) out.push(entry);
      }
      return out;
    },
  };
}

/**
 * ISSUE-b16c94b48deb035a (code review): whether evicting `id` from one store may delete its SHARED
 * global assets (chat output / attachments are keyed by session id in global roots). A duplicate id
 * can live in several stores — and in another project's project-local store, visible only through
 * the known-ids registry — so assets are removed only when NO owner retains the head any more:
 * none of the local `stores` has it and it is not in `knownIds`. Uncertain ownership retains assets.
 */
/**
 * ISSUE-b16c94b48deb035a: the fallback store's evictGuard, factored out so the durability contract
 * is unit-testable. Before the fallback copy of `id` is deleted while a LOCAL sibling copy exists,
 * the deletion is safe only when (a) the fallback copy is COMPLETE — it holds every local row,
 * otherwise suppressing the local copy after eviction would hide local-only rows — and (b) the
 * promotion is DURABLY recorded, so a reload or another window (which never saw this process's
 * in-memory cache) still treats the fallback as the session's home and suppresses the stale local
 * copy. When the local copy is unreadable, a separate existence check (hasHead) decides absence —
 * a transient read failure is never mistaken for "no local copy". The eviction itself is then
 * recorded write-ahead and deletion proceeds only when THAT record is durable (has()). Any refusal
 * keeps the fallback copy (over-retention is safe).
 */
export function createFallbackEvictionGuard(deps: {
  local: ChatSessionStore & { hasHead?(id: string): boolean };
  fallback: ChatSessionStore;
  promoted: PromotionLog;
  evicted: PromotionLog & { has(id: string): boolean };
}): (sessionId: string) => boolean {
  return (id) => {
    const qaAbsent = () => qaPresenceOf(deps.local, id) === 'absent' && qaPresenceOf(deps.fallback, id) === 'absent';
    if (deps.fallback.qa?.canEvict?.(id) === false) return false;
    if (!qaAbsent()) {
      // A sole, natively supported completed home follows the ordinary retention policy.
      // Any surviving/unknown sibling remains conservatively retained; no cross-root copy.
      const soleCompleted = () => {
        if (qaPresenceOf(deps.local, id) !== 'absent' || qaPresenceOf(deps.fallback, id) !== 'present') return false;
        const localExists = deps.local.hasHead?.(id) ?? deps.local.list().some(s => s.id === id);
        if (localExists) return false;
        const sources = deps.fallback.qa?.sources?.() ?? [];
        const homes = [...new Map(sources.filter(source => source.presence(id) === 'present').map(source => [source.key, source])).values()];
        const owner = homes.length === 1 ? homes[0] : undefined;
        if (!owner?.repoKey || !owner.supports({ repoKey: owner.repoKey, sessionId: id }) || !owner.allowed(id)) return false;
        const session = deps.fallback.get(id);
        return session !== undefined && hasQaState(session) && owner.retentionReady?.(id) === true;
      };
      if (!soleCompleted()) return false;
      deps.promoted.note(id);
      if (deps.promoted.has && !deps.promoted.has(id) || !soleCompleted()) return false;
      deps.evicted.note(id);
      return deps.evicted.has(id) && soleCompleted();
    }
    const localCopy = deps.local.get(id);
    if (localCopy !== undefined) {
      const fb = deps.fallback.get(id);
      // Complete by OCCURRENCE COUNT over the kept prefix: with a persisted replay cut (earliest
      // marker on either copy), local rows at/after it were intentionally discarded and need not
      // be in the fallback. The fallback must cover every local row when the local copy owns
      // the replay revision, because deleting the fallback also hides the local sibling.
      const gcut = fb !== undefined && ownsReplay(fb, localCopy) ? fb.observerCheckpoint?.replayFrom : undefined;
      const kept = gcut !== undefined ? localCopy.transcript.slice(0, Math.max(0, gcut)) : localCopy.transcript;
      const complete = fb !== undefined && surplusRows(kept, fb.transcript).length === 0;
      if (!complete) return false; // never orphan local-only rows behind an eviction
      if (!qaAbsent()) return false;
      deps.promoted.note(id); // retries a previously failed promotion append
      if (deps.promoted.has !== undefined && !deps.promoted.has(id)) return false; // promotion must be durable
    } else {
      // No READABLE local copy: allow the eviction only when no local head FILE exists. get()
      // returns undefined for a damaged/unreadable head too — a transient read failure must not
      // be mistaken for absence, or the surviving local copy would be suppressed after eviction.
      const localHeadExists = deps.local.hasHead !== undefined ? deps.local.hasHead(id) : deps.local.list().some((c) => c.id === id);
      if (localHeadExists) return false;
    }
    if (!qaAbsent()) return false;
    deps.evicted.note(id);
    return deps.evicted.has(id);
  };
}

export function shouldRemoveAssetsOnEvict(id: string, stores: readonly ChatSessionStore[], knownIds?: ReadonlySet<string>): boolean {
  if (stores.some(s => qaPresenceOf(s, id) !== 'absent')) return false;
  if (stores.some((s) => s.list().some((c) => c.id === id))) return false;
  if (knownIds !== undefined && knownIds.has(id)) return false;
  return true;
}

/**
 * Story E20260925edb76e2e:S002 / sc5 — the CLI provider + stream adapter.
 *
 * The boundary that spawns a selected agentic CLI (claude / codex) for one chat
 * turn and yields a normalized {@link TurnEvent} stream (sc2), plus the native
 * session-resume handle. This is the ONLY place a provider difference lives
 * (k1, k4): each provider has a private native->TurnEvent mapper, and nothing
 * provider-specific escapes past this module.
 *
 * Execution is EXTENSION-MANAGED and bypasses the daemon (k1): run() spawns the
 * CLI directly via an injected `spawn` seam (the production seam wraps
 * node:child_process — see {@link nodeSpawner}). Cloud LLM access happens only
 * through the user's own CLI OAuth session; this module makes NO direct cloud
 * REST call and stores no credentials (k2). Ollama and other plain-completion
 * providers are never registered (k4).
 *
 * vscode-free + deps-injected (the createWebviewPanelHost(deps) idiom), so all
 * of it is unit-testable with a fake spawner.
 *
 * Spike-pinned native stream contracts (S002 migration step 1):
 *   claude: `claude -p --input-format=stream-json --output-format=stream-json --replay-user-messages --verbose`
 *           (+ `--resume <session_id>`). Emits NDJSON lines:
 *             {type:'system',subtype:'init',session_id} — session id for resume
 *             {type:'assistant',message:{content:[{type:'text'|'tool_use',...}]}}
 *             {type:'result',user_message_uuid|user_message_uuids,...} — terminal only for own UUID
 *             {type:'rate_limit_event'|...}             — ignored noise
 *   codex:  `codex exec --json <prompt>` (+ `codex exec resume <id> --json`).
 *           Emits JSONL events; mapped best-effort (validated by the opt-in live test).
 *   vibe:   `vibe --prompt=<prompt> --output streaming` (+ `--resume <session_id>`).
 *           Emits one JSON session-entry object per line (the same entries the
 *           `--output json` array holds at the end): {type:'message', role,
 *           sessionId, content:[{type:'text'|'tool_call', ...}]}, plus
 *           {type:'reasoning'|'effect'} noise. tool_call blocks carry their
 *           arguments as a JSON STRING in `arguments_json`. There is no terminal
 *           event line — the adapter synthesizes `done` when the process exits 0.
 */
import { captureQaNativeChild } from './qa-native-child.js';
import { takeQaRuntimeInvocation } from './qa-runtime-preparation.js';
import type { QaRuntimeInvocation } from './qa-runtime-preparation.js';
import type { QaNativeChild } from './qa-native-child.js';
import { onUtf8Data } from '../../../src/shared/utf8-stream.js';
import { spawn as nodeChildSpawn, execFileSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync } from 'node:fs';
import { readFile as readFileAsync, rm as rmAsync } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { ollamaClaudeEnv, type ChatOllamaTarget } from './ollama-routing.js';
import type { TurnEvent, UnifiedDiff } from './stream-events.js';
import type { PermissionMode } from './protocol.js';
import { DEFAULT_GRACE_MS, defaultKillGroup, observeProcess, processDeparted, signalGroup, stopProcess } from './session-lock.js';
import { parseMarker, SegmentGone, type SegmentCursor, type SessionOutput, type TurnExit } from './session-output.js';

import type { VibeDispatchState, VibeExitEvidence, VibeSessionRequest, VibeTurnRequest } from '../../../src/shared/vibe-adapter.js';
import { buildArgv, readExitEvidence, vibeMcpNaming } from '../../../src/shared/vibe-adapter.js';
import { QA_REQUEST_SCHEMA } from '../../../src/shared/chat-qa.js';
import { readVibeJournalToolStarts, type ReadVibeJournalOptions, type VibeToolStart } from './vibe-journal.js';
import { QaEnvelopeDecoder, type QaDecoded, type QaDecoderCheckpoint, type QaSourcePosition } from './qa-envelope-decoder.js';
import { qaCanonicalJson } from '../../../src/shared/chat-qa-validation.js';

export type ProviderId = 'claude' | 'codex' | 'vibe';

export interface SessionHandle {
  readonly provider: ProviderId;
  readonly nativeSessionId: string;
}

export interface TurnRequest {
  readonly provider: ProviderId;
  readonly prompt: string;
  readonly resume?: SessionHandle;
  readonly cwd: string;
  /**
   * S004 (additive-optional): the tool-permission mode for this turn. `review`
   * makes the CLI raise host-answered permission prompts (surfaced as approval
   * cards); `auto` passes a no-prompt/bypass flag so the agent never blocks.
   * Undefined preserves today's argv exactly (k2) — the CLI's own default.
   */
  readonly permissionMode?: PermissionMode;
  /**
   * S001 (bugfix): tools to pre-allow for THIS turn (claude `--allowedTools`). Used by the
   * review-mode grant flow: claude in review mode denies a permission-needing tool and ends the
   * turn (it emits `system/permission_denied`, surfaced as an approval card); on Approve the host
   * re-runs the blocked action resuming the session with the tool named here, so it proceeds.
   */
  readonly allowedTools?: readonly string[];
  /**
   * Story E2026101259da3204:S001: directories outside `cwd` the CLI may read this turn — the
   * session's attachments directory when the session has an attachment (claude `--add-dir`).
   * The host sets it, never a click on an approval card. Codex needs no flag: it reads the
   * attached paths named in the prompt.
   */
  readonly readDirs?: readonly string[];
  /**
   * Run config from the chat panel's bottom-right controls: `model` is an id/alias of
   * the provider's family (absent = the CLI's own default), `effort` a level the
   * model accepts (absent = the CLI's default). For vibe, both are passed straight
   * through to the plain CLI (`--model`/`--thinking`) on a new session, exactly as
   * the provider itself resolves aliases -- no catalog lookup required.
   */
  readonly model?: string | undefined;
  readonly effort?: string | undefined;
  /** S001 development/test opt-in only. Production callers leave this absent until S004. */
  readonly qa?: { readonly version: 1; readonly originTurnId?: string; readonly stdin?: true } | undefined;
}

/** The started CLI process of a turn, handed to the caller so it can tie a session lease to it. */
export interface TurnProcess {
  readonly qaChild?: QaNativeChild | undefined;
  readonly pid: number | undefined;
  /** Settles when the process has exited. */
  readonly exit: Promise<{ code: number | null; signal: string | null }>;
  /** Signals the process group. */
  kill(signal: 'SIGTERM' | 'SIGKILL'): void;
  /** SIGTERM, then SIGKILL after a grace; resolves once the exit is confirmed (or the grace runs out). */
  stop(): Promise<void>;
  /**
   * MR3-R4b: like stop(), but resolves true ONLY when the exit was confirmed (false when the
   * process ignored even SIGKILL within the grace) — the verified-stop contract recovery needs.
   */
  stopVerified?(): Promise<boolean>;
  /** With a session output: where the turn's segment starts (session, turn, generation, offset). */
  readonly cursor?: SegmentCursor | undefined;
  /** With a session output: the session file the process writes to. */
  readonly outPath?: string | undefined;
}

export type TurnCursor = SegmentCursor;

/** Bounded parser/replay transport only; contains no user draft or dispatch authority. */
export interface QaAdapterCheckpoint {
  readonly version: 1;
  readonly parser: QaDecoderCheckpoint;
  readonly items: readonly { readonly id: string; readonly seen: number; readonly completed: boolean }[];
  readonly blocked: boolean;
}

export interface ResumeRequest {
  /** Explicit development/test opt-in for a fresh replay from the turn's start. */
  readonly qa?: { readonly version: 1 } | undefined;
  readonly cursor: SegmentCursor;
  /** The turn's CLI process, as recorded when it started. */
  readonly pid: number | undefined;
  /** That process's start time (processStartTime), so a reused pid is never mistaken for it. */
  readonly startedAt: number | null;
  /**
   * E202611031bd72813:S001 t5: the persisted decoder state for this cursor (selectionSeq counter +
   * a split selection marker's buffer), so a resumed read never reuses a selection id or loses a
   * marker that spans chunks. Absent -> an empty state (today's behaviour).
   */
  readonly decoderState?: {
    readonly selectionSeq?: number | undefined;
    readonly selectionBuffer?: string | undefined;
    readonly sessionId?: string | undefined;
    /** tool_use id -> command, and -> edit file path: without them a budget boundary between tool_use and tool_result loses the correlation. */
    readonly toolCommands?: Readonly<Record<string, string>> | undefined;
    readonly editPaths?: Readonly<Record<string, string>> | undefined;
    /** ISSUE-516707441b5dc636: Codex item ids whose item.started already drew a tool row, and Claude task_id -> tool_use_id. */
    readonly startedCalls?: readonly string[] | undefined;
    readonly vibeTurnId?: string | undefined;
    readonly vibeDoneCalls?: readonly string[] | undefined;
    readonly taskCalls?: Readonly<Record<string, string>> | undefined;
    readonly qa?: QaAdapterCheckpoint | undefined;
    readonly qaMode?: 1 | 'blocked' | undefined;
  } | undefined;
  /**
   * E202611031bd72813:S001 t5: a terminal was already ingested at/before this cursor (checkpoint
   * flag) — the resume must not report a synthetic EOF failure for it.
   */
  readonly sawTerminal?: boolean | undefined;
}

export interface ResumeOptions {
  readonly onProgress?: ((cursor: TurnCursor) => void) | undefined;
  /**
   * E202611031bd72813:S001 t5: the adapter's live decoder state after each ingested line, so the
   * observer can persist it (checkpoint) and a later resume continues with the same ids/buffers.
   */
  readonly onDecoderState?: ((state: {
    readonly selectionSeq: number;
    readonly selectionBuffer: string;
    readonly sessionId?: string | undefined;
    readonly toolCommands?: Readonly<Record<string, string>> | undefined;
    readonly editPaths?: Readonly<Record<string, string>> | undefined;
    /** ISSUE-516707441b5dc636: Codex item ids whose item.started already drew a tool row, and Claude task_id -> tool_use_id. */
    readonly startedCalls?: readonly string[] | undefined;
    readonly vibeTurnId?: string | undefined;
    readonly vibeDoneCalls?: readonly string[] | undefined;
    readonly taskCalls?: Readonly<Record<string, string>> | undefined;
    readonly qa?: QaAdapterCheckpoint | undefined;
    readonly qaMode?: 1 | 'blocked' | undefined;
  }) => void) | undefined;
  /** Aborting it stops following; the process is left running. */
  readonly signal?: AbortSignal | undefined;
  /** Hands over the followed turn's process, so Stop can end it. */
  readonly onAttach?: ((proc: TurnProcess) => void) | undefined;
  /**
   * E202611031bd72813:S001 t5: keep reading the WHOLE segment past the terminal event (the observer
   * uses this: 'caught up' means drained, and a request can arrive after the result line). Default
   * false: resume ends at the first terminal event, as before.
   */
  readonly drain?: boolean | undefined;
  /** Foreground lifecycle must retain its cursor until a terminal result can be safely finalized. */
  readonly waitForDeparture?: boolean | undefined;
}

export interface RunOptions {
  /** Called once the CLI process has started. */
  readonly onSpawn?: ((proc: TurnProcess) => void) | undefined;
  /** Called after the events of each output line have been yielded, with the position after that line. */
  readonly onProgress?: ((cursor: TurnCursor) => void) | undefined;
  /**
   * E202611031bd72813:S001 t5: the stateful decoder progress (selectionSeq + split-marker buffer)
   * after each output line, so a detach/reattach of the LIVE run resumes with it (the live cursor's
   * own checkpoint, independent of the observer's).
   */
  readonly onDecoderState?: ((state: {
    readonly selectionSeq: number;
    readonly selectionBuffer: string;
    readonly sessionId?: string | undefined;
    readonly toolCommands?: Readonly<Record<string, string>> | undefined;
    readonly editPaths?: Readonly<Record<string, string>> | undefined;
    /** ISSUE-516707441b5dc636: Codex item ids whose item.started already drew a tool row, and Claude task_id -> tool_use_id. */
    readonly startedCalls?: readonly string[] | undefined;
    readonly vibeTurnId?: string | undefined;
    readonly vibeDoneCalls?: readonly string[] | undefined;
    readonly taskCalls?: Readonly<Record<string, string>> | undefined;
    readonly qa?: QaAdapterCheckpoint | undefined;
    readonly qaMode?: 1 | 'blocked' | undefined;
  }) => void) | undefined;
  /**
   * MR3-R2 (manual review): cancellation predicate rechecked immediately BEFORE the child spawn —
   * the session-output beginTurn() await above can outlast the delivery timeout, so the lifecycle's
   * pre-run check alone cannot stop a timed-out continuation from launching.
   */
  readonly shouldSpawn?: ((turnId?: string) => boolean) | undefined;
  readonly prepareSpawn?: ((turnId: string) => Promise<boolean>) | undefined;
  /** Native opaque one-use runtime grant; never a renderer command override. */
  readonly runtimeInvocation?: ((turnId: string) => QaRuntimeInvocation | undefined) | undefined;
  /**
   * The chat session the turn belongs to. With AdapterDeps.sessionOutput, the turn's output is
   * kept in that session's file. Pass it only while holding the session's lease.
   */
  readonly sessionId?: string | undefined;
  /**
   * s3/t5: observes the vibe direct-spawn route's local dispatchState at each of its three
   * transition points (mirroring vibe-adapter.ts's own VibeDispatchState model). Never called
   * for claude/codex.
   */
  readonly onDispatchState?: ((state: VibeDispatchState) => void) | undefined;
  /**
   * s3/t7: the vibe direct-spawn route's outcome, classified from export.json's real
   * stopReason/outcome (readExitEvidence) once the process has exited. Never called for
   * claude/codex.
   */
  readonly onVibeOutcome?: ((outcome: VibeOutcome) => void) | undefined;
}

export interface StreamAdapter {
  /**
   * Spawn + stream one turn, yielding normalized sc2 events. Completes right after the first
   * terminal done/error event WITHOUT stopping the process: a CLI that keeps running after its
   * answer keeps running, and its live entry (for decide()) is dropped when it exits.
   */
  run(req: TurnRequest, opts?: RunOptions): AsyncIterable<TurnEvent>;
  /**
   * Follow an earlier turn's segment of the session file from a saved cursor (after a reload):
   * the same events a live run would have yielded for the lines after it, ending at the terminal
   * event, at the segment's end, or with an error once the recorded process is gone without one.
   */
  resume(req: ResumeRequest, opts?: ResumeOptions): AsyncIterable<TurnEvent>;
  /**
   * Stop an in-flight turn's process group by id (SIGTERM, then SIGKILL after a grace);
   * resolves once the exit is confirmed. No-op for unknown/exited turns.
   */
  cancel(turnId: string): Promise<void>;
  /**
   * MR3-R5: stop the process of EXACTLY this turn (identity-bound by turnId), resolving true only
   * when its exit was confirmed; `undefined` when this adapter holds no live process for it (the
   * caller must fail closed then — never stop another turn as a substitute).
   */
  stopTurnVerified?(turnId: string): Promise<boolean | undefined>;
  /**
   * S004: relay a review-mode permission decision back to the live turn's CLI.
   * Looks up the pending request registered for (turnId, requestId); if live, writes
   * the provider control response via the process write() seam and clears it. A
   * decision for an unknown/stale/dead requestId is a no-op (nothing written), and at
   * most one control response is ever written per requestId. Idempotent + safe.
   * E202611031bd72813:S001 t6: returns whether the decision was DELIVERED — a failed
   * write does not consume the request, so the caller can fall back to a follow-up run.
   */
  decide(turnId: string, requestId: string, decision: 'approve' | 'deny'): { readonly delivered: boolean };
  /** E202611031bd72813:S001 t6: re-register a restored request (reattach/reload) so decide() can answer it. */
  registerPending?(turnId: string, requestId: string): void;
  /** E202611031bd72813:S001 t6: subscribe to ASYNC write failures of a delivered decision — the
   * caller corrects the recorded outcome (delivery-failed) and can fall back to a follow-up run. */
  onDeliveryFailed?(cb: (turnId: string, requestId: string, decision: 'approve' | 'deny') => void): void;
  /** Static capabilities of this provider (e.g. whether native session resume is supported). */
  readonly capabilities: { readonly resume: boolean };
}

export interface ProviderRegistry {
  get(id: ProviderId): StreamAdapter;
  readonly available: ReadonlyArray<ProviderId>;
}

// ---- injected seams ---------------------------------------------------------

/** A spawned CLI process, reduced to the surface the adapter needs. Injectable for tests. */
export interface SpawnedProcess {
  readonly qaChild?: QaNativeChild | undefined;
  /** stdout as decoded, newline-delimited lines (trailing partial line flushed on close). */
  lines(): AsyncIterable<string>;
  /** Accumulated stderr text (for the failure-message tail). */
  stderr(): string;
  /** Resolves when the process exits. `code` null + a signal means it was killed. */
  readonly exit: Promise<{ code: number | null; signal: string | null }>;
  /** Reject reason if the process could not be spawned (e.g. ENOENT); undefined once spawned. */
  readonly spawnError: Promise<NodeJS.ErrnoException | undefined>;
  /** The OS pid, when known (the real spawner); fakes may omit it. */
  readonly pid?: number | undefined;
  /** Signal the process (its whole group, for the real spawner). Default SIGTERM. Idempotent. */
  kill(signal?: 'SIGTERM' | 'SIGKILL'): void;
  /**
   * S004 (additive-optional): write a native control line to the process stdin —
   * the review-mode permission-decision relay (host answers the CLI's prompt).
   * Optional so existing spawner impls/tests that never answer prompts keep
   * compiling and behaving as today (k2); the decision relay guards on its
   * presence before calling. Claude also requires it for initial structured user input.
   * A returned promise acknowledges writing; rejections are surfaced by the adapter.
   */
  /** E202611031bd72813:S001 t6: returns whether the write reached the process (false = dead/absent stdin). */
  write?(data: string, onError?: (err: unknown) => void): boolean;
  /**
   * Optional: end the process stdin (EOF). A CLI that reads structured input keeps waiting for
   * more after its result, so the adapter ends the input once a correlated turn is terminal and
   * the CLI exits, releasing the session's chat lock. Idempotent; never throws.
   */
  endInput?(): void;
  /** With a session output: the position just after the last line lines() yielded. */
  readonly cursor?: SegmentCursor | undefined;
}

/**
 * Where a turn's output goes when it is kept in the session's output file (session-output.ts):
 * the CLI's stdout and stderr are appended to these files, and lines() reads the turn's segment.
 */
export interface SpawnOutput {
  readonly outPath: string;
  readonly errPath: string;
  /** Just after the turn's turn-start marker. */
  readonly cursor: SegmentCursor;
  readonly tail: (cursor: SegmentCursor, finished: () => boolean) => AsyncIterable<{ readonly line: string; readonly cursor: SegmentCursor }>;
  readonly errTail: () => string;
}

export type SpawnFn = (
  command: string,
  args: readonly string[],
  opts: {
    readonly cwd: string;
    readonly output?: SpawnOutput | undefined;
    /**
     * ISSUE-2284d9b4: start the CLI with no input stream. For a CLI that reads its input as
     * prompt text until it ends, an open pipe means it never starts the turn.
     */
    readonly closeInput?: boolean | undefined;
    /** Let the supervisor interrupt its worker before a group-wide hard stop. */
    readonly gracefulLeader?: boolean | undefined;
    /** Full child environment (merged over nothing — pass a complete env). Absent -> inherit. */
    readonly env?: NodeJS.ProcessEnv | undefined;
  },
) => SpawnedProcess;

/** Minimal logger seam (the vscode-plugin does not pull the daemon's pino logger; never console.log). */
export interface AdapterLogger {
  warn(msg: string): void;
  error(msg: string): void;
}

/** Probe whether a provider's CLI binary is usable on this machine. */
export type BinaryProbe = (id: ProviderId) => boolean;

export interface AdapterDeps {
  readonly spawn: SpawnFn;
  readonly isInstalled: BinaryProbe;
  /** Resolve the selected model at launch, never from webview-supplied endpoint/auth data. */
  readonly resolveOllamaTarget?: ((request: TurnRequest) => Promise<ChatOllamaTarget | undefined>) | undefined;
  readonly logger?: AdapterLogger;
  /** cancel()'s wait after SIGTERM, and again after SIGKILL. Default 5000 ms. */
  readonly stopGraceMs?: number;
  /** Keeps each turn's output in its session's file; without it every turn uses the pipe. */
  readonly sessionOutput?: SessionOutput | undefined;
  /** Process seams for resume() (defaults: the real ones from session-lock.ts). */
  readonly isAlive?: ((pid: number) => boolean) | undefined;
  readonly killGroup?: ((pid: number, signal: 'SIGTERM' | 'SIGKILL') => void) | undefined;
  readonly processStartTime?: ((pid: number) => number | undefined) | undefined;
  /** How often resume() checks whether the followed process is still alive. Default 200 ms. */
  readonly livenessPollMs?: number | undefined;
  /** s3/t7: test-only override of the real fs/promises readFile, for reading a vibe turn's
   *  export.json (see readExitEvidence). Defaults to the real file read. */
  readonly readVibeExportFile?: ((path: string) => Promise<string>) | undefined;
  /** ISSUE-6062cafbcac5d979: Vibe's home folder (default VIBE_HOME, else ~/.vibe), whose session
   *  journal shows a tool call while it runs. */
  readonly vibeHome?: string | undefined;
  /** ISSUE-6062cafbcac5d979: test-only override of the session-journal reader. */
  readonly readVibeJournal?: ((opts: ReadVibeJournalOptions) => AsyncIterable<VibeToolStart>) | undefined;
}

/** s3/t7: classified from export.json's real outcome/stopReason (via readExitEvidence) --
 *  'ok' ONLY when the evidence exists, the run-level outcome is the live-confirmed
 *  successful value ('finished', e.g. 'deadline' is a real, distinct, non-successful value),
 *  AND no stopReason is present; never inferred from merely having decoded a row. 'no-evidence'
 *  when export.json is missing, unreadable, malformed, or carries invalid field data. */
export type VibeOutcome = 'ok' | 'no-evidence' | 'replay-unsafe';

/** The only run-level `outcome` value the installed vibe binary writes for a genuinely
 *  successful completion (live-confirmed); every other value (`'deadline'`, a future one, or
 *  one this codebase hasn't seen yet) is never assumed safe. */
const VIBE_SUCCESSFUL_OUTCOME = 'finished';

export function classifyVibeOutcome(evidence: VibeExitEvidence | undefined): VibeOutcome {
  if (evidence === undefined) return 'no-evidence';
  return evidence.outcome === VIBE_SUCCESSFUL_OUTCOME && evidence.stopReason === undefined ? 'ok' : 'replay-unsafe';
}

const NOOP_LOGGER: AdapterLogger = { warn: () => {}, error: () => {} };

// ---- provider mappers (private) ---------------------------------------------

/** Mutable per-turn state a mapper may thread across lines (e.g. the captured native session id). */
export interface TurnState {
  qa?: { decoder: QaEnvelopeDecoder; items: Map<string, { seen: number; completed: boolean }>; blocked: boolean };
  /** Expected native request identity, reconstructed from the durable host turn id. */
  requestUuid?: string;
  /** Most recent native result; legacy readers defer it until the segment ends. */
  result?: Extract<TurnEvent, { kind: 'done' }>;
  sessionId?: string;
  /**
   * S001 (dev-chat ux polish): tool_use `id` -> the command it ran, remembered so a later
   * claude tool_result message (which carries only `tool_use_id`) can correlate the command
   * back onto its ToolResultEvent. Absent when the tool exposed no command.
   */
  toolCommands?: Record<string, string>;
  /**
   * Story E20261013b2e8109f:S001: tool_use `id` of an edit tool call -> the file it was asked to
   * change, remembered so its tool_result (which carries only `tool_use_id`) can say which edit it
   * answers.
   */
  editPaths?: Record<string, string>;
  /**
   * ISSUE-516707441b5dc636: Codex item ids whose `item.started` already drew the tool row, so the
   * matching `item.completed` adds only the result (a re-attached decoder gets them from decoderState).
   */
  startedCalls?: string[];
  /** ISSUE-6062cafbcac5d979: Vibe's own turn id (stdout rows' turnId), which scopes the journal reader. */
  vibeTurnId?: string;
  /** ISSUE-6062cafbcac5d979: Vibe call ids whose effect line has been decoded this turn, so a
   *  late journal start for one of them never opens a row again (rides the checkpoint). */
  vibeDoneCalls?: string[];
  /** ISSUE-516707441b5dc636: Claude background task_id -> the tool_use id whose row shows it (task_updated carries no tool_use_id). */
  taskCalls?: Record<string, string>;
  /**
   * S004 (dev-chat ux polish): a partially-streamed `insrc:select` marker — the text from an
   * OPENED fence whose closing fence has not yet arrived in this turn's stream. Buffered here so
   * a half-marker never emits a selection-request and never leaks a partial fence to the visible
   * assistant text; flushed (parsed) once the closing fence arrives. See {@link extractSelectionMarkers}.
   */
  selectionBuffer?: string;
  /** S004: monotonically increasing per-turn counter used to mint a unique selection requestId. */
  selectionSeq?: number;
}

/**
 * S001 (dev-chat ux polish): coerce a claude tool_result block's `content` into a single output
 * string. claude sends it either as a plain string or as an array of `{type:'text',text}` blocks;
 * anything else (or an empty payload) yields '' (an empty-output tool result is still surfaced).
 */
function coerceToolResultOutput(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((b) => (isRecord(b) && b['type'] === 'text' && typeof b['text'] === 'string' ? (b['text'] as string) : ''))
      .join('');
  }
  return '';
}

/** A provider mapper turns ONE native stdout line into zero or more normalized TurnEvents. */
interface ProviderMapper {
  readonly id: ProviderId;
  readonly resume: boolean;
  /**
   * Build the argv for a turn (prompt + optional resume). `outputDir`: the vibe mapper's
   * own per-turn export directory (s3/t3), threaded through once run() allocates one
   * (a later Task in this Story); every other mapper ignores it.
   */
  buildArgs(req: TurnRequest, outputDir?: string): string[];
  /** Initial structured user input; absent for providers using argv/stdin prompt text. */
  formatInput?(req: TurnRequest, requestUuid: string): string;
  /** Map one native line to 0..n TurnEvents. Return [] to ignore (noise). Throw to signal an unparseable line. */
  mapLine(line: string, turnId: string, state: TurnState): TurnEvent[];
  /**
   * S004: format the native control line that answers a permission request on the
   * CLI's stdin (review-mode decision relay). The one place the provider's approval
   * wire-shape lives; the run-loop registry writes it via SpawnedProcess.write. The
   * exact envelope is pinned by the INSRC_LIVE_TESTS suite against the installed CLI.
   */
  formatDecision(requestId: string, decision: 'approve' | 'deny'): string;
  /**
   * ISSUE-2284d9b4: the CLI reads its input stream as prompt text until it ends, so it is started
   * with that input closed. Nothing can then be written to it: a decision for such a CLI is
   * reported as undeliverable. Absent -> the input stays open for the decision relay.
   */
  readonly inputIsPrompt?: boolean | undefined;
  /**
   * Per-turn environment for the spawn (e.g. vibe pins its model with VIBE_ACTIVE_MODEL,
   * which has no --model flag). Absent -> the child inherits the extension host's env.
   */
  envFor?(req: TurnRequest): NodeJS.ProcessEnv | undefined;
}

// ---- S004: permission-request normalizing adapter (over field aliases) -------
//
// The claude control line and the codex approval item name their fields
// differently (and may rename them cosmetically between versions). Rather than
// hard-code one shape, each mapper DETECTS its own permission line, then hands the
// raw object(s) to this shared normalizer, which maps a small candidate set of
// aliases onto the internal ApprovalRequest -> ApprovalRequestEvent. A line with no
// resolvable requestId yields null (the mapper returns [] — no uncorrelatable card).

const APPROVAL_ID_KEYS = ['request_id', 'requestId', 'id', 'call_id', 'callId'] as const;
const APPROVAL_TITLE_KEYS = ['title', 'tool_name', 'toolName', 'summary', 'name'] as const;
const APPROVAL_DETAIL_KEYS = ['detail', 'command', 'description', 'message', 'reason'] as const;
const APPROVAL_TOOL_KEYS = ['tool_name', 'toolName', 'tool', 'name'] as const;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** First non-empty string found for any of `keys` across the candidate `sources`, in order. */
function pickString(sources: ReadonlyArray<Record<string, unknown>>, keys: ReadonlyArray<string>): string | undefined {
  for (const src of sources) {
    for (const k of keys) {
      const v = src[k];
      if (typeof v === 'string' && v !== '') return v;
    }
  }
  return undefined;
}

/**
 * Normalize a provider's permission/approval object(s) into an ApprovalRequestEvent,
 * or null when no requestId can be resolved (an uncorrelatable line — the mapper
 * then yields []). `raw` and its common nested carriers (request / item / input)
 * are all searched for aliased fields.
 */
function normalizeApprovalEvent(turnId: string, raw: Record<string, unknown>): TurnEvent | null {
  const nested = [raw['request'], raw['item'], raw['input'], isRecord(raw['item']) ? raw['item']['input'] : undefined];
  const sources = [raw, ...nested].filter(isRecord);
  const requestId = pickString(sources, APPROVAL_ID_KEYS);
  if (requestId === undefined) return null; // idless -> no card (k2: not an error, just noise)
  const toolName = pickString(sources, APPROVAL_TOOL_KEYS);
  const title = pickString(sources, APPROVAL_TITLE_KEYS) ?? toolName ?? 'Permission request';
  const detail = pickString(sources, APPROVAL_DETAIL_KEYS) ?? '';
  return {
    kind: 'approval-request',
    turnId,
    requestId,
    title,
    detail,
    ...(toolName !== undefined ? { toolName } : {}),
    // ISSUE-6a811b8a: every request normalized here waits inside the running turn for decide().
    resolution: 'in-turn',
  };
}

/**
 * S001 (bugfix): classify a permission-denial message into what the host can actually do about it.
 * A tool-permission gate ('tool-gate') can be granted by pre-allowing the tool on a resume re-run
 * (--allowedTools); a working-directory / sandbox-allowlist block ('dir-block') CANNOT — no tool
 * grant adds a directory to the session's allowed working dirs, so Approve must not pretend to.
 *
 * CONSERVATIVE: only the sandbox working-directory phrasing (matched case-insensitively on
 * "allowed working directories") is a dir-block; everything else — including unknown/empty — is a
 * tool-gate (the safe default). A real tool-gate is never mis-classified as dir-block.
 */
export function classifyPermissionDenial(detail: string): 'tool-gate' | 'dir-block' {
  return /allowed working directories/i.test(detail) ? 'dir-block' : 'tool-gate';
}

// ---- S004: the `insrc:select` selection-marker parser -----------------------
//
// The provider streams carry NO native selection signal, so a selection request rides
// the assistant text as a fenced marker the model is asked to emit:
//
//   ```insrc:select
//   {"prompt":"Pick one","options":[{"id":"a","label":"Option A"}],"multi":false}
//   ```
//
// Grammar: a ``` code fence whose info string is EXACTLY `insrc:select`, whose body is a
// single JSON object { prompt: string (non-empty), options: [{id,label}, …] (non-empty),
// multi?: boolean }. Option ids SHOULD be unique — the webview keys chips by array index, so
// duplicate ids still render distinctly but map back ambiguously. A COMPLETE, VALID marker →
// one SelectionRequestEvent (with a minted requestId) + the raw marker stripped from the
// visible assistant text. A MALFORMED marker (bad JSON / missing prompt / empty options) →
// NO event, the raw marker left in the visible text, never a throw. A marker whose closing
// fence has not yet streamed is BUFFERED in TurnState so a half-marker never emits.

const SELECT_FENCE_INFO = 'insrc:select';
const SELECT_FENCE_OPEN = '```' + SELECT_FENCE_INFO;

/** A parsed selection marker body -> a SelectionRequestEvent, or null if the body is malformed. */
function parseSelectionBody(turnId: string, body: string, state: TurnState): TurnEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null; // not valid JSON -> not a marker (leave the raw text)
  }
  if (!isRecord(parsed)) return null;
  const prompt = parsed['prompt'];
  if (typeof prompt !== 'string' || prompt === '') return null; // prompt required + non-empty
  const rawOptions = parsed['options'];
  if (!Array.isArray(rawOptions) || rawOptions.length === 0) return null; // non-empty options required
  const options: { id: string; label: string }[] = [];
  for (const o of rawOptions) {
    if (!isRecord(o)) return null;
    const id = o['id'];
    const label = o['label'];
    if (typeof id !== 'string' || typeof label !== 'string') return null;
    options.push({ id, label });
  }
  const multi = parsed['multi'] === true;
  const seq = state.selectionSeq ?? 0;
  state.selectionSeq = seq + 1;
  const requestId = `sel-${turnId}-${seq}`;
  return { kind: 'selection-request', turnId, requestId, prompt, options, ...(multi ? { multi: true } : {}) };
}

/**
 * Scan an incoming assistant-text chunk for `insrc:select` fenced markers, prepending any
 * buffered partial from a prior chunk. Returns the VISIBLE text (markers stripped) plus any
 * SelectionRequestEvents parsed from complete, valid markers. An opened-but-unclosed marker is
 * buffered in `state.selectionBuffer` (nothing emitted for it until the closing fence arrives).
 * Pure over its inputs except for the buffer/seq it threads through `state`; never throws.
 */
function extractSelectionMarkers(turnId: string, incoming: string, state: TurnState): { text: string; events: TurnEvent[] } {
  let buf = (state.selectionBuffer ?? '') + incoming;
  delete state.selectionBuffer;
  let visible = '';
  const events: TurnEvent[] = [];
  for (;;) {
    const open = buf.indexOf(SELECT_FENCE_OPEN);
    if (open === -1) {
      visible += buf;
      break;
    }
    visible += buf.slice(0, open);
    const rest = buf.slice(open);
    const infoEnd = rest.indexOf('\n');
    if (infoEnd === -1) {
      // The opening fence line has not finished streaming — buffer from the fence and wait.
      state.selectionBuffer = rest;
      break;
    }
    // Require the info string to be EXACTLY `insrc:select` (guards `insrc:selectN` false positives).
    if (rest.slice(3, infoEnd).trim() !== SELECT_FENCE_INFO) {
      // Not our fence: emit the ``` and keep scanning past it (never an infinite loop — the
      // backticks are consumed, so the next indexOf cannot re-match at the same spot).
      visible += rest.slice(0, 3);
      buf = rest.slice(3);
      continue;
    }
    const close = rest.indexOf('\n```', infoEnd);
    if (close === -1) {
      // Opened, not yet closed — buffer the whole marker and wait for the closing fence.
      state.selectionBuffer = rest;
      break;
    }
    const body = rest.slice(infoEnd + 1, close);
    const afterFence = rest.indexOf('\n', close + 4); // skip past the closing ``` line
    const consumedEnd = afterFence === -1 ? rest.length : afterFence + 1;
    const ev = parseSelectionBody(turnId, body, state);
    if (ev !== null) {
      events.push(ev); // valid marker -> emit + strip (already excluded from `visible`)
    } else {
      visible += rest.slice(0, consumedEnd); // malformed -> leave the raw marker as visible text
    }
    buf = rest.slice(consumedEnd);
  }
  return { text: visible, events };
}

/**
 * S004: emit assistant text, first extracting any `insrc:select` markers. When there is no fence
 * in the chunk and no buffered partial, this is byte-identical to today (one assistant-delta, or
 * none for empty text); otherwise the visible (stripped) text becomes the delta and each complete
 * marker becomes a SelectionRequestEvent that follows it.
 */
function emitLegacyAssistantText(turnId: string, raw: string, state: TurnState): TurnEvent[] {
  if (state.selectionBuffer === undefined && !raw.includes(SELECT_FENCE_OPEN)) {
    return raw === '' ? [] : [{ kind: 'assistant-delta', turnId, text: raw }];
  }
  const { text, events } = extractSelectionMarkers(turnId, raw, state);
  const out: TurnEvent[] = [];
  if (text !== '') out.push({ kind: 'assistant-delta', turnId, text });
  out.push(...events);
  return out;
}

/** Source identity, rather than text equality, distinguishes snapshots from independent prose. */
function assistantItem(provider: ProviderId, id: unknown, block = 0): string | undefined {
  return typeof id === 'string' && id !== '' && id.length <= 512 ? `${provider}:${id}:${block}` : undefined;
}
function qaEvents(turnId: string, decoded: readonly QaDecoded[], state: TurnState): TurnEvent[] {
  return decoded.flatMap((event): TurnEvent[] => {
    if (event.kind === 'text') return state.qa?.blocked ? [{ kind: 'assistant-delta', turnId, text: event.text }] : emitLegacyAssistantText(turnId, event.text, state);
    if (event.kind === 'candidate') return [{ kind: 'qa-request-candidate', turnId, requestId: event.requestId, request: event.request, canonical: event.canonical }];
    if (event.code === 'checkpoint-invalid' && state.qa) state.qa.blocked = true;
    return [{ ...event, kind: 'qa-diagnostic', turnId }];
  });
}
function emitAssistantText(turnId: string, raw: string, state: TurnState, itemId?: string, mode: 'delta' | 'snapshot' = 'delta'): TurnEvent[] {
  const qa = state.qa;
  if (!qa) return emitLegacyAssistantText(turnId, raw, state);
  if (qa.blocked) return raw ? [{ kind: 'assistant-delta', turnId, text: raw }] : [];
  let text = raw;
  if (itemId !== undefined) {
    let item = qa.items.get(itemId);
    if (!item && qa.items.size >= 64) {
      // Preserve pending prose before disabling interpretation. Do not promote a candidate
      // merely because this budget boundary looks like EOF, or re-scan rejected text as legacy actions.
      const pending: TurnEvent[] = state.selectionBuffer ? [{ kind: 'assistant-delta', turnId, text: state.selectionBuffer }] : [];
      delete state.selectionBuffer;
      for (const event of qa.decoder.finish()) {
        if (event.kind === 'text') pending.push({ kind: 'assistant-delta', turnId, text: event.text });
        else if (event.kind === 'diagnostic') pending.push({ ...event, kind: 'qa-diagnostic', turnId });
      }
      qa.blocked = true;
      return [...pending, { kind: 'qa-diagnostic', turnId, code: 'source-limit', message: 'Q&A assistant source bookkeeping limit reached.' }, ...(raw ? [{ kind: 'assistant-delta' as const, turnId, text: raw }] : [])];
    }
    item ??= { seen: 0, completed: false };
    if (mode === 'snapshot') {
      if (item.completed || raw.length < item.seen) return [];
      text = raw.slice(item.seen);
      item.seen = raw.length; item.completed = true;
    } else {
      if (item.completed) return [];
      item.seen += raw.length;
    }
    qa.items.set(itemId, item);
  }
  return qaEvents(turnId, qa.decoder.push(text), state);
}
function finishQa(turnId: string, state: TurnState): TurnEvent[] {
  if (!state.qa) return [];
  const pending = qaEvents(turnId, state.qa.decoder.push(''), state);
  return state.qa.blocked ? pending : [...pending, ...qaEvents(turnId, state.qa.decoder.finish(), state)];
}
function withQaTerminal(turnId: string, events: TurnEvent[], state: TurnState): TurnEvent[] {
  return state.qa ? events.flatMap(event => event.kind === 'done' || event.kind === 'error' ? [...finishQa(turnId, state), event] : [event]) : events;
}
function restoreQa(position: QaSourcePosition, input?: unknown): NonNullable<TurnState['qa']> {
  position = { turnId: position.turnId, generation: position.generation, offset: position.offset };
  if (input === undefined) return { decoder: new QaEnvelopeDecoder(position), items: new Map(), blocked: false };
  let parser: unknown = {}, items: QaAdapterCheckpoint['items'] = [], blocked = false, valid = false;
  if (input && typeof input === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(input))) {
    const keys = Reflect.ownKeys(input);
    if (keys.length === 4 && keys.every(k => typeof k === 'string' && ['version', 'parser', 'items', 'blocked'].includes(k))) {
      const fields = Object.getOwnPropertyDescriptors(input);
      if (Object.values(fields).every(p => 'value' in p) && fields['version']?.value === 1 && typeof fields['blocked']?.value === 'boolean') {
        const copied = qaCanonicalJson(fields['items']?.value);
        if (copied.ok) {
          const rows: unknown = JSON.parse(copied.value);
          const original = fields['items']?.value;
          const closed = Array.isArray(original) && original.every(r => isRecord(r) && Object.keys(r).length === 3);
          if (closed && Array.isArray(rows) && rows.length <= 64 && rows.every(r => isRecord(r) && Object.keys(r).length === 3 && typeof r['id'] === 'string' && r['id'].length > 0 && r['id'].length <= 540 && Number.isSafeInteger(r['seen']) && (r['seen'] as number) >= 0 && (r['seen'] as number) <= position.offset && typeof r['completed'] === 'boolean') && new Set(rows.map(r => r.id)).size === rows.length) {
            valid = true; parser = fields['parser']?.value; items = rows; blocked = fields['blocked']!.value;
          }
        }
      }
    }
  }
  const decoder = new QaEnvelopeDecoder(position, valid && parser !== undefined ? parser : {});
  return { decoder, items: new Map(items.map(({ id, seen, completed }) => [id, { seen, completed }])), blocked: blocked || decoder.checkpoint().mode === 'disabled' };
}
function qaSnapshot(state: TurnState, position: QaSourcePosition): QaAdapterCheckpoint | undefined {
  if (!state.qa) return undefined;
  position = { turnId: position.turnId, generation: position.generation, offset: position.offset };
  let parser: QaDecoderCheckpoint;
  try { parser = state.qa.decoder.checkpoint(position); }
  catch { state.qa = restoreQa(position, {}); state.qa.blocked = true; parser = state.qa.decoder.checkpoint(position); }
  return { version: 1, parser, items: [...state.qa.items].map(([id, item]) => ({ id, ...item })), blocked: state.qa.blocked };
}
/** Validate and copy transport at an existing host cursor; absence is refusal, never fresh mode. */
export function checkedQaCheckpoint(position: QaSourcePosition, input: unknown): QaAdapterCheckpoint {
  const state: TurnState = { qa: restoreQa(position, input === undefined ? {} : input) };
  return qaSnapshot(state, position)!;
}
function mapSourceLine(mapper: ProviderMapper, line: string, turnId: string, state: TurnState, cursor?: TurnCursor): TurnEvent[] {
  const before = state.qa ? { version: 1 as const, parser: state.qa.decoder.checkpoint(), items: [...state.qa.items].map(([id, item]) => ({ id, ...item })), blocked: state.qa.blocked } : undefined;
  const selectionBuffer = state.selectionBuffer, selectionSeq = state.selectionSeq;
  let events: TurnEvent[];
  try { events = parseMarker(line) !== undefined ? [] : mapper.mapLine(line, turnId, state); }
  catch (error) {
    if (before) {
      state.qa = restoreQa(before.parser.position, before);
      if (selectionBuffer === undefined) delete state.selectionBuffer; else state.selectionBuffer = selectionBuffer;
      if (selectionSeq === undefined) delete state.selectionSeq; else state.selectionSeq = selectionSeq;
    }
    throw error;
  }
  const aligned = state.qa && cursor ? qaEvents(turnId, state.qa.decoder.push('', { turnId: cursor.turnId, generation: cursor.generation, offset: cursor.offset }), state) : [];
  if (state.qa?.blocked) events = events.filter(e => e.kind !== 'qa-request-candidate');
  return [...aligned, ...withQaTerminal(turnId, events, state)];
}
function qaAuthoringInstructions(): string {
  const example = { version: 1, id: 'proceed', title: 'Next step', questions: [{ id: 'confirm', type: 'boolean', title: 'Proceed?', prompt: 'Continue with this step?', required: true, feedback: 'comment' }] };
  return '\n\nStructured Q&A capability version 1 is enabled for this turn. Use only boolean, single, multiple or text questions from the fixed schema. Mark each question required or optional. Emit at most one question group, then end your turn and wait. Selection never sends an answer: only explicit group Submit, Reject or Cancel produces an outcome. Do not emit legacy insrc:select markers for this group. Use an exact column-zero envelope, outside all other Markdown fences, quotes and lists.\nSmall valid example:\n```insrc:qa\n' + JSON.stringify(example) + '\n```\nQ&A request schema (version 1):\n' + JSON.stringify(QA_REQUEST_SCHEMA);
}

/** Build a UnifiedDiff (single hunk) from a claude Edit/Write tool_use input. Best-effort, hunk-shaped. */
function diffFromClaudeEdit(path: string, input: Record<string, unknown>): UnifiedDiff {
  const before = typeof input['old_string'] === 'string' ? (input['old_string'] as string) : '';
  const after =
    typeof input['new_string'] === 'string'
      ? (input['new_string'] as string)
      : typeof input['content'] === 'string'
        ? (input['content'] as string)
        : '';
  const oldLines = before === '' ? 0 : before.split('\n').length;
  const newLines = after === '' ? 0 : after.split('\n').length;
  const lines = [
    ...(before === '' ? [] : before.split('\n').map((l) => `-${l}`)),
    ...(after === '' ? [] : after.split('\n').map((l) => `+${l}`)),
  ];
  return { path, hunks: [{ oldStart: 1, oldLines, newStart: 1, newLines, lines }] };
}

// Only the tools whose payload diffFromClaudeEdit actually parses (old_string/
// new_string/content). MultiEdit (edits[]) and NotebookEdit (new_source) would
// yield a degenerate hunk, so they surface as generic tool-calls for now (a
// richer diff for them is S006's concern).
const CLAUDE_EDIT_TOOLS = new Set(['Edit', 'Write']);

/** ISSUE-516707441b5dc636: a claude task status -> the tool-progress terminal state; undefined when not terminal. */
function claudeTaskEnd(status: unknown): 'completed' | 'failed' | 'stopped' | undefined {
  if (status === 'completed') return 'completed';
  if (status === 'failed') return 'failed';
  if (status === 'killed' || status === 'stopped') return 'stopped';
  return undefined;
}

/** ISSUE-516707441b5dc636: whether a codex item's start already drew its row; forgets the id once its completion is mapped. */
function takeStarted(state: TurnState, callId: string): boolean {
  const i = state.startedCalls?.indexOf(callId) ?? -1;
  if (i < 0) return false;
  state.startedCalls!.splice(i, 1);
  return true;
}

const nonEmpty = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined);

/**
 * ISSUE-516707441b5dc636: maps claude's tool_progress heartbeat and system task_* lines to
 * tool-progress events keyed by the call id of the row they belong to. Returns undefined for any
 * other line (the caller keeps its existing mapping) and [] for a progress line whose call id cannot
 * be resolved (it shows nothing rather than a generic status).
 */
function claudeProgress(obj: Record<string, unknown>, turnId: string, state: TurnState): TurnEvent[] | undefined {
  const type = obj['type'];
  if (type === 'tool_progress') {
    const callId = nonEmpty(obj['parent_tool_use_id']) ?? nonEmpty(obj['tool_use_id'])?.replace(/-heartbeat-\d+$/, '');
    if (callId === undefined) return [];
    const secs = obj['elapsed_time_seconds'];
    const description = nonEmpty(obj['description']);
    return [{
      kind: 'tool-progress', turnId, callId, state: 'running',
      ...(typeof secs === 'number' && Number.isFinite(secs) && secs >= 0 ? { elapsedMs: secs * 1000 } : {}),
      ...(description !== undefined ? { description } : {}),
    }];
  }
  if (type !== 'system') return undefined;
  const subtype = obj['subtype'];
  const taskId = nonEmpty(obj['task_id']);
  if (subtype === 'task_started') {
    const callId = nonEmpty(obj['tool_use_id']);
    if (callId === undefined) return [];
    if (taskId !== undefined) (state.taskCalls ??= {})[taskId] = callId;
    const description = nonEmpty(obj['description']);
    return [{
      kind: 'tool-progress', turnId, callId, state: 'running',
      ...(description !== undefined ? { description } : {}),
      ...(obj['is_backgrounded'] === true ? { background: true as const } : {}),
    }];
  }
  if (subtype === 'task_updated' || subtype === 'task_notification') {
    const patch = isRecord(obj['patch']) ? obj['patch'] : undefined;
    const end = claudeTaskEnd(subtype === 'task_updated' ? patch?.['status'] : obj['status']);
    const callId = nonEmpty(obj['tool_use_id']) ?? (taskId !== undefined ? state.taskCalls?.[taskId] : undefined);
    if (end === undefined || callId === undefined) return [];
    if (taskId !== undefined && state.taskCalls?.[taskId] !== undefined) {
      const { [taskId]: _done, ...rest } = state.taskCalls;
      state.taskCalls = rest;
    }
    const description = nonEmpty(obj['summary']) ?? nonEmpty(obj['description']);
    return [{ kind: 'tool-progress', turnId, callId, state: end, ...(description !== undefined ? { description } : {}) }];
  }
  return undefined;
}

const claudeMapper: ProviderMapper = {
  id: 'claude',
  resume: true,
  buildArgs(req: TurnRequest): string[] {
    // Structured input supplies stable request correlation and safely carries leading-dash prompts.
    const args = ['-p', '--input-format=stream-json', '--output-format=stream-json', '--replay-user-messages', '--verbose'];
    if (req.resume) args.push('--resume', req.resume.nativeSessionId);
    // Attachments: the directories the turn may read, before the permission flags. The next
    // flag (or the closing `--`) ends the variadic list. None => today's argv exactly.
    if (req.readDirs && req.readDirs.length > 0) args.push('--add-dir', ...req.readDirs);
    // S004: permission-mode flags (k3, verified spike 7100435). Undefined => no flag,
    // byte-identical argv to today (k2). review => host answers prompts (approval cards);
    // auto => bypass so the agent never blocks. Never both.
    // S001 (bugfix): the single chat mode → claude permission flags. manual: host answers every
    // prompt (edits + commands). edit-auto: auto-accept edits, host answers the rest. auto: bypass
    // all checks. Undefined => no flag (k2, today's argv). Never a bypass in manual/edit-auto.
    if (req.permissionMode === 'manual') args.push('--permission-prompts', 'host');
    else if (req.permissionMode === 'edit-auto') args.push('--permission-mode', 'acceptEdits', '--permission-prompts', 'host');
    else if (req.permissionMode === 'auto') args.push('--permission-mode', 'bypassPermissions');
    // Run config (chat panel): --model / --effort when set; absent = the CLI's own defaults.
    if (req.model !== undefined && req.model !== '') args.push('--model', req.model);
    if (req.effort !== undefined && req.effort !== '') args.push('--effort', req.effort);
    // S001 (bugfix): the manual/edit-auto grant re-run pre-allows the approved tool so the resumed
    // action proceeds instead of denying again. Space-separated names after --allowedTools.
    if (req.allowedTools && req.allowedTools.length > 0) args.push('--allowedTools', ...req.allowedTools);
    // End variadic tool/directory options; the prompt travels only in structured stdin.
    args.push('--');
    return args;
  },
  formatInput(req, requestUuid) {
    return JSON.stringify({ type: 'user', uuid: requestUuid, session_id: '', parent_tool_use_id: null,
      message: { role: 'user', content: req.prompt } }) + '\n';
  },
  mapLine(line: string, turnId: string, state: TurnState): TurnEvent[] {
    const trimmed = line.trim();
    if (trimmed === '') return [];
    const obj = JSON.parse(trimmed) as Record<string, unknown>; // throws on unparseable -> caller skips+logs
    const type = obj['type'];
    if (typeof obj['session_id'] === 'string' && state.sessionId === undefined) {
      state.sessionId = obj['session_id'] as string;
    }
    // ISSUE-516707441b5dc636: heartbeats and task lifecycle lines become per-row tool-progress.
    const progress = claudeProgress(obj, turnId, state);
    if (progress !== undefined) return progress;
    if (type === 'system') {
      // S001 (bugfix): claude's REAL review-mode permission signal — a tool that needs permission
      // surfaces as system/permission_denied (verified against the installed CLI; its capabilities
      // lack the in-turn can_use_tool control channel), then the turn ends. Surface it as the
      // in-chat approval card (the request that was NOT showing up). requestId = tool_use_id;
      // toolName rides the event so the host's grant re-run can pre-allow exactly that tool.
      if (obj['subtype'] === 'permission_denied') {
        const toolName = typeof obj['tool_name'] === 'string' ? (obj['tool_name'] as string) : 'tool';
        const rid =
          typeof obj['tool_use_id'] === 'string' && obj['tool_use_id'] !== ''
            ? (obj['tool_use_id'] as string)
            : `perm-${turnId}`;
        const message = typeof obj['message'] === 'string' ? (obj['message'] as string) : `${toolName} needs your permission`;
        // S001 (bugfix): harvest the blocked command when the line carries one (top-level `command`
        // or a nested `input.command`), so the Approve grant re-run can name the EXACT command
        // instead of a vague nudge. Empty string counts as absent; when there is no command the
        // emitted event is byte-identical to today (k2).
        const cmd =
          typeof obj['command'] === 'string'
            ? (obj['command'] as string)
            : isRecord(obj['input']) && typeof obj['input']['command'] === 'string'
              ? (obj['input']['command'] as string)
              : undefined;
        return [
          {
            kind: 'approval-request',
            turnId,
            requestId: rid,
            title: `Permission: ${toolName}`,
            detail: message,
            toolName,
            ...(cmd !== undefined && cmd !== '' ? { command: cmd } : {}),
            // ISSUE-6a811b8a: claude ends the turn after this line, so the approval is carried by a follow-up.
            resolution: 'turn-ended',
          },
        ];
      }
      return [{ kind: 'status', turnId, phase: 'thinking' }];
    }
    if (type === 'assistant') {
      const message = obj['message'] as { content?: unknown; id?: unknown } | undefined;
      const content = Array.isArray(message?.content) ? (message?.content as Array<Record<string, unknown>>) : [];
      const out: TurnEvent[] = [];
      for (const [blockIndex, block] of content.entries()) {
        const btype = block['type'];
        if (btype === 'text' && typeof block['text'] === 'string') {
          // S004: extract any `insrc:select` marker(s) — the visible text streams as an
          // assistant-delta, a complete marker becomes a selection-request (raw fence stripped).
          out.push(...emitAssistantText(turnId, block['text'] as string, state, assistantItem('claude', message?.id, blockIndex), 'snapshot'));
        } else if (btype === 'tool_use') {
          const toolName = typeof block['name'] === 'string' ? (block['name'] as string) : 'tool';
          const input = (block['input'] as Record<string, unknown> | undefined) ?? {};
          if (CLAUDE_EDIT_TOOLS.has(toolName) && typeof input['file_path'] === 'string') {
            if (typeof block['id'] === 'string' && block['id'] !== '') {
              (state.editPaths ??= {})[block['id'] as string] = input['file_path'] as string;
            }
            out.push({ kind: 'file-edit', turnId, path: input['file_path'] as string, diff: diffFromClaudeEdit(input['file_path'] as string, input) });
          } else {
            const mcp = parseMcpTool(toolName);
            // S001 sc2: surface the real command the tool ran (Bash `input.command`), when the
            // provider exposes one; command-less tools omit it and render as the tool name (k2).
            const command = typeof input['command'] === 'string' ? (input['command'] as string) : undefined;
            // S001 (dev-chat ux polish): remember this tool_use's command keyed by its id, so the
            // later tool_result message (carrying only tool_use_id) can correlate the command back.
            if (command !== undefined && typeof block['id'] === 'string' && block['id'] !== '') {
              (state.toolCommands ??= {})[block['id'] as string] = command;
            }
            // The declaration lives in the call's own input (never a tool result): Claude names the
            // tool server-qualified, so it is matched on the parsed MCP name, whichever server it is.
            const present = mcp?.name === PRESENT_TOOL ? declaredDocuments(input['documents']) : undefined;
            out.push({
              kind: 'tool-call',
              turnId,
              tool: toolName,
              ...(mcp ? { mcp } : {}),
              ...(present !== undefined ? { present } : {}),
              ...(command !== undefined ? { command } : {}),
              ...(typeof block['id'] === 'string' && block['id'] !== '' ? { callId: block['id'] as string } : {}),
            });
          }
        }
      }
      return out;
    }
    if (type === 'user') {
      // S001 (dev-chat ux polish): claude reports a tool's OUTPUT as a `type:'user'` message whose
      // content carries tool_result block(s). Surface each as a ToolResultEvent, correlating the
      // command from the preceding tool_use (via tool_use_id) when we tracked one. Previously this
      // line hit the noise fall-through and returned [] — that was the legibility gap.
      const message = obj['message'] as { content?: unknown; id?: unknown } | undefined;
      const content = Array.isArray(message?.content) ? (message?.content as Array<Record<string, unknown>>) : [];
      const out: TurnEvent[] = [];
      for (const block of content) {
        if (block['type'] !== 'tool_result') continue;
        const output = coerceToolResultOutput(block['content']);
        const tid = typeof block['tool_use_id'] === 'string' ? (block['tool_use_id'] as string) : undefined;
        const command = tid !== undefined ? state.toolCommands?.[tid] : undefined;
        const editPath = tid !== undefined ? state.editPaths?.[tid] : undefined;
        out.push({
          kind: 'tool-result',
          turnId,
          output,
          ...(command !== undefined ? { command } : {}),
          ...(tid !== undefined && tid !== '' ? { callId: tid } : {}),
          ...(editPath !== undefined ? { editPath } : {}),
          ...(block['is_error'] === true ? { isError: true } : {}),
        });
      }
      return out;
    }
    if (type === 'result') {
      if (state.requestUuid !== undefined) {
        const ids = obj['user_message_uuids'];
        const matched = obj['user_message_uuid'] === state.requestUuid ||
          (Array.isArray(ids) && ids.every(id => typeof id === 'string') && ids.includes(state.requestUuid));
        if (!matched) return []; // queued/background result, not this submitted request
      }
      // Story S004: an is_error result carries the provider's text; keep it on the done event.
      const failed = obj['is_error'] === true;
      const text = failed && typeof obj['result'] === 'string' && (obj['result'] as string).trim() !== '' ? (obj['result'] as string).trim() : undefined;
      state.result = { kind: 'done', turnId, ok: !failed, ...(text !== undefined ? { message: text } : {}) };
      return [state.result];
    }
    // S004: a host-answered permission prompt (--permission-prompts host). claude raises
    // it as a control_request / permission_request envelope (or a nested can_use_tool
    // request). Normalize to one ApprovalRequestEvent; an idless line -> [] (noise).
    const request = obj['request'];
    if (
      type === 'control_request' ||
      type === 'permission_request' ||
      type === 'can_use_tool' ||
      (isRecord(request) && request['subtype'] === 'can_use_tool')
    ) {
      const ev = normalizeApprovalEvent(turnId, obj);
      return ev ? [ev] : [];
    }
    // rate_limit_event and any other envelope: ignored noise.
    return [];
  },
  formatDecision(requestId: string, decision: 'approve' | 'deny'): string {
    // claude's stream-json control-response for a can_use_tool prompt. The exact
    // envelope is pinned by the live suite; the correlation (request_id) + behavior
    // are the load-bearing fields the host must supply.
    return (
      JSON.stringify({
        type: 'control_response',
        response: {
          subtype: 'can_use_tool',
          request_id: requestId,
          behavior: decision === 'approve' ? 'allow' : 'deny',
        },
      }) + '\n'
    );
  },
};

/** The MCP tool a controller calls to declare the documents a turn presents for review. */
const PRESENT_TOOL = 'insrc_present';
/** The most documents one declaration may name (the tool's own limit). */
const PRESENT_MAX_DOCUMENTS = 20;

/** The documents a declaration names: a list of one to twenty non-empty strings, else undefined. */
function declaredDocuments(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || value.length > PRESENT_MAX_DOCUMENTS) return undefined;
  const docs: string[] = [];
  for (const d of value as unknown[]) {
    if (typeof d !== 'string' || d === '') return undefined;
    docs.push(d);
  }
  return docs;
}

/** claude MCP tool-use names look like `mcp__<server>__<name>`. */
function parseMcpTool(tool: string): { server: string; name: string } | undefined {
  const m = /^mcp__([^_]+(?:_[^_]+)*)__(.+)$/.exec(tool);
  if (!m || m[1] === undefined || m[2] === undefined) return undefined;
  return { server: m[1], name: m[2] };
}

const codexMapper: ProviderMapper = {
  id: 'codex',
  resume: true,
  // `codex exec` waits for its input to end before it starts ("Reading additional input from stdin...").
  inputIsPrompt: true,
  buildArgs(req: TurnRequest): string[] {
    // `codex exec --json <prompt>`; resume via the `exec resume <id>` subcommand.
    // S004: auto => bypass approvals+sandbox so the agent never blocks (k3, spike 7100435);
    // review => codex's default on-request approval routing (no extra flag); undefined =>
    // byte-identical argv to today (k2). The flag goes before the prompt (positional).
    // ISSUE-65cb63f7: `--` ends the options, so a prompt starting with '-' stays the prompt.
    const auto = req.permissionMode === 'auto' ? ['--dangerously-bypass-approvals-and-sandbox'] : [];
    // Run config (chat panel): -m / -c model_reasoning_effort= when set; absent = CLI defaults.
    const runCfg = [
      ...(req.model !== undefined && req.model !== '' ? ['-m', req.model] : []),
      ...(req.effort !== undefined && req.effort !== '' ? ['-c', `model_reasoning_effort=${req.effort}`] : []),
    ];
    const prompt = req.qa?.stdin ? '-' : req.prompt;
    if (req.resume) return ['exec', 'resume', req.resume.nativeSessionId, '--json', ...auto, ...runCfg, '--', prompt];
    return ['exec', '--json', ...auto, ...runCfg, '--', prompt];
  },
  mapLine(line: string, turnId: string, state: TurnState): TurnEvent[] {
    const trimmed = line.trim();
    if (trimmed === '') return [];
    const obj = JSON.parse(trimmed) as Record<string, unknown>; // throws -> caller skips+logs
    const sid = obj['session_id'] ?? obj['thread_id'] ?? obj['id'];
    if (typeof sid === 'string' && state.sessionId === undefined && (obj['type'] === 'thread.started' || obj['type'] === 'session.created')) {
      state.sessionId = sid;
    }
    const type = typeof obj['type'] === 'string' ? (obj['type'] as string) : '';
    // S004: a codex approval request (default on-request approval routing) — top-level
    // (e.g. exec_approval_request / apply_patch_approval_request) or a completed item whose
    // type names an approval. Normalize to one ApprovalRequestEvent; an idless line -> [].
    const approvalItem = isRecord(obj['item']) ? (obj['item'] as Record<string, unknown>) : undefined;
    const approvalItemType = approvalItem && typeof approvalItem['type'] === 'string' ? (approvalItem['type'] as string) : '';
    if (type.includes('approval') || approvalItemType.includes('approval')) {
      const ev = normalizeApprovalEvent(turnId, approvalItem ?? obj);
      return ev ? [ev] : [];
    }
    // codex exec --json emits item/thread events; map the ones we normalize, ignore the rest.
    if (type.endsWith('.delta') || type === 'agent_message_delta') {
      const text = typeof obj['delta'] === 'string' ? (obj['delta'] as string) : typeof obj['text'] === 'string' ? (obj['text'] as string) : '';
      // S004: extract any `insrc:select` marker(s) from the streamed delta (buffered across chunks).
      if (state.qa && !(type === 'agent_message_delta' || type === 'agent_message.delta' || type === 'response.output_text.delta' || (type === 'item.delta' && approvalItemType === 'agent_message'))) return [];
      return emitAssistantText(turnId, text, state, assistantItem('codex', obj['item_id'] ?? approvalItem?.['id'] ?? obj['id']));
    }
    // ISSUE-516707441b5dc636: a tool item's row is drawn when it STARTS (item.started), so a long
    // command is visible while it runs; its item.completed then adds only the result. An item whose
    // start was not seen (older codex, or no id to pair by) keeps the completion-time mapping.
    if (type === 'item.completed' || type === 'agent_message' || type === 'item.started') {
      const starting = type === 'item.started';
      const item = (obj['item'] as Record<string, unknown> | undefined) ?? obj;
      const itemType = item['type'];
      if (itemType === 'file_change' || itemType === 'patch') {
        if (starting) return [];
        // Story E20261013b2e8109f:S001: a patch item lists every file it changed (`changes`); an
        // older shape names one `path`. The change is on disk unless the item failed.
        const changes = Array.isArray(item['changes']) ? (item['changes'] as Array<Record<string, unknown> | null>) : [];
        const listed = changes.map((c) => c?.['path']).filter((p): p is string => typeof p === 'string' && p !== '');
        const paths = listed.length > 0 ? listed : [typeof item['path'] === 'string' ? (item['path'] as string) : '(unknown)'];
        const applied = item['status'] !== 'failed';
        return paths.map((path): TurnEvent => ({ kind: 'file-edit', turnId, path, diff: { path, hunks: [] }, ...(applied ? { applied: true as const } : {}) }));
      }
      if (itemType === 'mcp_tool_call' && typeof item['tool'] === 'string' && item['tool'] !== '') {
        // Story E20261015067b05b6:S001: a codex MCP call (codex-cli 0.162.1: server, a bare tool name
        // and an `arguments` object, reported on item.started AND item.completed, even when the call
        // failed). The started item draws the row and declares; its completion then adds nothing
        // (ISSUE-516707441b5dc636), so a call declares once. The declaration is the call's own
        // arguments, never its result.
        const name = item['tool'] as string;
        const server = typeof item['server'] === 'string' && item['server'] !== '' ? (item['server'] as string) : undefined;
        const args = item['arguments'];
        const present =
          name === PRESENT_TOOL && typeof args === 'object' && args !== null && !Array.isArray(args)
            ? declaredDocuments((args as Record<string, unknown>)['documents'])
            : undefined;
        const callId = typeof item['id'] === 'string' && item['id'] !== '' ? (item['id'] as string) : undefined;
        if (starting) {
          if (callId === undefined) return [];
          (state.startedCalls ??= []).push(callId);
        } else if (callId !== undefined && takeStarted(state, callId)) {
          // Declared once, when it started; the completion closes the row with its result, as a
          // claude MCP call's tool_result does (the result content's text, or the error message).
          const result = isRecord(item['result']) ? item['result'] : undefined;
          const error = isRecord(item['error']) ? item['error'] : undefined;
          const failed = item['status'] === 'failed' || error !== undefined;
          const output = coerceToolResultOutput(result?.['content']) || (typeof error?.['message'] === 'string' ? error['message'] : '');
          return [{ kind: 'tool-result', turnId, output, callId, ...(failed ? { isError: true as const } : {}) }];
        }
        return [
          {
            kind: 'tool-call',
            turnId,
            tool: name,
            ...(server !== undefined ? { mcp: { server, name } } : {}),
            ...(present !== undefined ? { present } : {}),
            ...(callId !== undefined ? { callId } : {}),
          },
        ];
      }
      if (itemType === 'command_execution' || itemType === 'tool_call') {
        // S001 sc2: carry the actual command (codex `item.command`) as the additive command
        // field, while `tool` keeps its existing label fallback. Command-less items omit it (k2).
        const command = typeof item['command'] === 'string' ? (item['command'] as string) : undefined;
        const tool = typeof item['tool'] === 'string' ? (item['tool'] as string) : command ?? 'tool';
        // ISSUE-1163888072faa9f2: the item id pairs this call's result onto its row (live-only).
        const callId = typeof item['id'] === 'string' && item['id'] !== '' ? (item['id'] as string) : undefined;
        const call: TurnEvent = { kind: 'tool-call', turnId, tool, ...(command !== undefined ? { command } : {}), ...(callId !== undefined ? { callId } : {}) };
        if (starting) {
          if (callId === undefined) return [];
          (state.startedCalls ??= []).push(callId);
          return [call];
        }
        const wasStarted = callId !== undefined && takeStarted(state, callId);
        const events: TurnEvent[] = wasStarted ? [] : [call];
        // S001 (dev-chat ux polish): a completed codex command/tool item also carries its OUTPUT
        // (aggregated_output / output / stdout) — surface it as a ToolResultEvent so the transcript
        // shows the collapsed result. An output-less completion is byte-identical to today (k2).
        const rawOut = item['aggregated_output'] ?? item['output'] ?? item['stdout'];
        // ISSUE-516707441b5dc636: a row drawn at start is always closed by a result, even an empty one.
        if (typeof rawOut === 'string' || wasStarted) {
          const exitCode = typeof item['exit_code'] === 'number' ? (item['exit_code'] as number) : undefined;
          events.push({
            kind: 'tool-result',
            turnId,
            output: typeof rawOut === 'string' ? rawOut : '',
            ...(command !== undefined ? { command } : {}),
            ...(exitCode !== undefined ? { exitCode } : {}),
            ...(callId !== undefined ? { callId } : {}),
          });
        }
        return events;
      }
      if (starting) return [];
      const text = typeof item['text'] === 'string' ? (item['text'] as string) : '';
      // S004: a completed assistant message item may also carry an `insrc:select` marker.
      if (state.qa && itemType !== 'agent_message' && !(itemType === 'message' && item['role'] === 'assistant')) return [];
      return emitAssistantText(turnId, text, state, assistantItem('codex', item['id']), 'snapshot');
    }
    if (type === 'turn.completed' || type === 'thread.completed' || type === 'result') {
      // Story S004: a failed codex result carries its error text (a string, or an object with a message, or the result text).
      const failed = obj['is_error'] === true || obj['error'] !== undefined;
      const err = obj['error'];
      const text = !failed
        ? undefined
        : typeof err === 'string'
          ? err
          : typeof err === 'object' && err !== null && typeof (err as { message?: unknown }).message === 'string'
            ? (err as { message: string }).message
            : typeof obj['result'] === 'string'
              ? (obj['result'] as string)
              : undefined;
      return [{ kind: 'done', turnId, ok: !failed, ...(text !== undefined && text.trim() !== '' ? { message: text.trim() } : {}) }];
    }
    if (type === 'error' || type === 'turn.failed') {
      const message = typeof obj['message'] === 'string' ? (obj['message'] as string) : 'codex turn failed';
      return [{ kind: 'error', turnId, message }];
    }
    return [];
  },
  formatDecision(requestId: string, decision: 'approve' | 'deny'): string {
    // codex submission op answering an approval request. Envelope pinned by the live
    // suite; the correlation id + decision are the load-bearing fields.
    return (
      JSON.stringify({
        id: requestId,
        op: { type: 'approval', decision: decision === 'approve' ? 'approved' : 'denied' },
      }) + '\n'
    );
  },
};

/** s3/t2: delegates to VibeMcpNaming.fromStreamedName (sc2) — the single live-confirmed
 *  `mcp_<server>.<tool>` parser — rather than an independent parser of its own (ac4). */
export function parseVibeMcpTool(tool: string): { server: string; name: string } | undefined {
  const identity = vibeMcpNaming.fromStreamedName(tool);
  return identity === undefined ? undefined : { server: identity.server, name: identity.tool };
}

/** Same output precedence the deleted worker-bridge's own emitEffectResult used for this
 *  same native row (vibe-session-process.ts, removed in s3/t11) -- outputText, else output,
 *  else the error message, else reason, else empty; never a fabricated payload. */
function effectResultOutput(state: Record<string, unknown> | undefined): string {
  if (state === undefined) return '';
  const outputText = state['outputText'];
  if (typeof outputText === 'string' && outputText !== '') return outputText;
  const output = state['output'];
  if (typeof output === 'string' && output !== '') return output;
  const error = isRecord(state['error']) ? state['error'] : undefined;
  const errorMessage = error?.['message'];
  if (typeof errorMessage === 'string' && errorMessage !== '') return errorMessage;
  const reason = state['reason'];
  if (typeof reason === 'string' && reason !== '') return reason;
  return '';
}

/**
 * ISSUE-6062cafbcac5d979: the tool-call a Vibe tool start decodes to. Built from a stdout
 * effect's detail.input or from the session journal's call.arguments (same fields), so a
 * row opened early from the journal is identical to the one the effect line would open.
 */
export function vibeToolCallEvent(
  turnId: string,
  toolName: string,
  callId: string,
  input: Record<string, unknown>,
  state: TurnState,
): Extract<TurnEvent, { kind: 'tool-call' }> {
  const command = typeof input['command'] === 'string' ? (input['command'] as string) : undefined;
  if (command !== undefined) (state.toolCommands ??= {})[callId] = command;
  const mcp = parseVibeMcpTool(toolName);
  const present = mcp !== undefined && /(?:^|_)insrc_present$/.test(mcp.name) ? declaredDocuments(input['documents']) : undefined;
  return {
    kind: 'tool-call',
    turnId,
    tool: toolName,
    ...(mcp ? { mcp } : {}),
    ...(present !== undefined ? { present } : {}),
    ...(command !== undefined ? { command } : {}),
    callId,
  };
}

/** ISSUE-6062cafbcac5d979: one item of a Vibe turn's source: a line of its output, or a tool
 *  call its session journal shows starting before that output reports it. */
type VibeSourceItem<T> = { readonly kind: 'line'; readonly value: T } | { readonly kind: 'start'; readonly start: VibeToolStart };

/**
 * ISSUE-6062cafbcac5d979: yields `source`'s lines unchanged and, once the decoder knows Vibe's
 * session and turn ids, races Vibe's session journal against the next line so a tool call shows
 * while it runs. A reader that fails or ends is dropped (the turn goes on as before, logged by the
 * reader); the reader is aborted however this generator ends. Used on the Vibe route only.
 */
async function* raceVibeJournal<T>(
  source: AsyncIterator<T>,
  state: TurnState,
  deps: Pick<AdapterDeps, 'vibeHome' | 'readVibeJournal'>,
  log: AdapterLogger,
  /** Close `source` when this generator ends, as a for-await over it would (the reattach tail).
   *  run() keeps its stdout open: it goes on draining it after the terminal event. */
  closeSource: boolean,
  /** Stops the reader at once, even while this generator waits on a read: a consumer's return()
   *  queues behind that wait, so the caller aborts this instead (run()'s return, resume's signal). */
  stop: AbortSignal | undefined,
): AsyncGenerator<VibeSourceItem<T>, void, undefined> {
  const ac = new AbortController();
  const onStop = (): void => ac.abort();
  if (stop?.aborted === true) ac.abort();
  else stop?.addEventListener('abort', onStop, { once: true });
  let reader: AsyncIterator<VibeToolStart> | undefined;
  let readerOver = false;
  let startP: Promise<{ readonly start: IteratorResult<VibeToolStart> } | { readonly failed: unknown }> | undefined;
  let lineP: Promise<IteratorResult<T>> | undefined;
  try {
    for (;;) {
      if (reader === undefined && !readerOver && state.sessionId !== undefined && state.vibeTurnId !== undefined) {
        try {
          const read = deps.readVibeJournal ?? readVibeJournalToolStarts;
          reader = read({
            vibeHome: deps.vibeHome ?? process.env['VIBE_HOME'] ?? join(homedir(), '.vibe'),
            sessionId: state.sessionId,
            vibeTurnId: state.vibeTurnId,
            signal: ac.signal,
            log: { warn: (m) => log.warn(`[chat:vibe] session journal: ${m}`) },
          })[Symbol.asyncIterator]();
        } catch (err) {
          readerOver = true;
          log.warn(`[chat:vibe] session journal reader did not start: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      if (reader !== undefined && startP === undefined) {
        // a reader whose next() throws synchronously is dropped like one that rejects
        try { startP = reader.next().then((start) => ({ start }), (failed: unknown) => ({ failed })); }
        catch (failed) { startP = Promise.resolve({ failed }); }
      }
      lineP ??= source.next();
      const won = startP === undefined ? { line: await lineP } : await Promise.race([lineP.then((line) => ({ line })), startP]);
      if ('line' in won) {
        lineP = undefined;
        if (won.line.done === true) return;
        yield { kind: 'line', value: won.line.value };
        continue;
      }
      startP = undefined;
      if ('failed' in won || won.start.done === true) {
        if ('failed' in won) log.warn(`[chat:vibe] session journal reader failed: ${won.failed instanceof Error ? won.failed.message : String(won.failed)}`);
        reader = undefined;
        readerOver = true;
        continue;
      }
      yield { kind: 'start', start: won.start.value };
    }
  } finally {
    stop?.removeEventListener('abort', onStop);
    ac.abort();
    // a line read still pending when the consumer stopped must not surface as an unhandled rejection
    lineP?.catch(() => {});
    if (closeSource) void source.return?.(undefined)?.catch(() => {});
  }
}

/** ISSUE-6062cafbcac5d979: the tool-call row for a journal start, or undefined for a call this
 *  turn has already opened or closed. Records the call as started. */
function vibeJournalCallEvent(start: VibeToolStart, turnId: string, state: TurnState): TurnEvent | undefined {
  if (state.startedCalls?.includes(start.callId) === true || state.vibeDoneCalls?.includes(start.callId) === true) return undefined;
  (state.startedCalls ??= []).push(start.callId);
  return vibeToolCallEvent(turnId, start.toolName, start.callId, start.input, state);
}

export const vibeMapper: ProviderMapper = {
  id: 'vibe',
  // `vibe -p --resume <session_id>` continues a saved session in headless mode.
  resume: true,
  // s3/t3: buildArgs now delegates to the shared adapter's own buildArgv, whose bare
  // `-p` reads the prompt from stdin (sc1's contract) rather than embedding it in argv
  // -- so the prompt travels via stdin like claude/codex, not as a positional/flag value.
  inputIsPrompt: false,
  buildArgs(req: TurnRequest, outputDir?: string): string[] {
    // s3/t11: explicit model/effort selection now goes straight to the plain CLI (--model/
    // --thinking on a new session) -- the same aliases the picker shows, resolved by vibe
    // itself, exactly as buildArgv already does for the backend. A resumed session carries no
    // selection fields (VibeResumedSession's own type); vibe keeps whatever the session started with.
    const session: VibeSessionRequest = req.resume
      ? { kind: 'resume', resumeHandle: req.resume.nativeSessionId }
      : { kind: 'new', ...(req.model !== undefined ? { model: req.model } : {}), ...(req.effort !== undefined ? { thinking: req.effort } : {}) };
    const request: VibeTurnRequest = {
      prompt: req.prompt,
      outputMode: 'streaming',
      session,
      mode: 'default',
      ...(req.permissionMode !== undefined ? { approval: req.permissionMode } : {}),
      ...(req.readDirs !== undefined ? { readDirs: req.readDirs } : {}),
    };
    // run() always allocates and passes a real per-turn outputDir (t4); the OS temp root is a
    // pure fallback for a caller that calls buildArgs directly with none (e.g. a unit test).
    return [...buildArgv(request, outputDir ?? tmpdir())];
  },
  mapLine(line: string, turnId: string, state: TurnState): TurnEvent[] {
    const trimmed = line.trim();
    if (trimmed === '') return [];
    const obj = JSON.parse(trimmed) as Record<string, unknown>; // throws -> caller skips+logs
    if (typeof obj['sessionId'] === 'string' && state.sessionId === undefined) {
      state.sessionId = obj['sessionId'] as string;
    }
    // ISSUE-6062cafbcac5d979: Vibe's own turn id scopes the session-journal reader
    if (typeof obj['turnId'] === 'string' && obj['turnId'] !== '' && state.vibeTurnId === undefined) {
      state.vibeTurnId = obj['turnId'] as string;
    }
    const type = typeof obj['type'] === 'string' ? (obj['type'] as string) : '';
    if (type === 'insrc-vibe-thinking') return [{ kind: 'status', turnId, phase: 'thinking' }];
    if (type === 'insrc-vibe-result') {
      return [{
        kind: 'done', turnId, ok: obj['ok'] === true,
        ...(typeof obj['message'] === 'string' ? { message: obj['message'] } : {}),
        ...(obj['replayUnsafe'] === true ? { replayUnsafe: true } : {}),
      }];
    }
    // An approval-shaped entry (if a future vibe emits one): normalize; idless -> [].
    if (type.includes('approval')) {
      const ev = normalizeApprovalEvent(turnId, obj);
      return ev ? [ev] : [];
    }
    if (type === 'error') {
      const message = typeof obj['message'] === 'string' ? (obj['message'] as string) : 'vibe turn failed';
      return [{ kind: 'error', turnId, message }];
    }
    // Native top-level rows (direct-spawn path, no worker bridge). Carried alongside the
    // legacy 'insrc-vibe-thinking'/synthetic-message branches above (lc2): a session file
    // written by either path decodes exactly the same way.
    if (type === 'reasoning') return [{ kind: 'status', turnId, phase: 'thinking' }];
    if (type === 'effect') {
      const toolCallId = obj['toolCallId'];
      const detail = isRecord(obj['detail']) ? obj['detail'] : undefined;
      const toolName = detail?.['toolName'];
      if (typeof toolCallId !== 'string' || toolCallId === '' || typeof toolName !== 'string') return [];
      const input = isRecord(detail?.['input']) ? (detail['input'] as Record<string, unknown>) : {};
      const effectState = isRecord(obj['state']) ? (obj['state'] as Record<string, unknown>) : undefined;
      const status = effectState?.['status'];
      const terminal = status === 'completed' || status === 'failed' || status === 'cancelled' || status === 'skipped';
      // ISSUE-6062cafbcac5d979: a call already opened from Vibe's session journal is not declared
      // again; its terminal effect only closes it (a non-terminal one leaves it open).
      const started = state.startedCalls?.includes(toolCallId) === true;
      if (started && !terminal) return [];
      if (started) takeStarted(state, toolCallId);
      const call = started ? undefined : vibeToolCallEvent(turnId, toolName, toolCallId, input, state);
      const command = call !== undefined ? call.command : (typeof input['command'] === 'string' ? (input['command'] as string) : state.toolCommands?.[toolCallId]);
      const out: TurnEvent[] = call ? [call] : [];
      if (terminal) {
        if (!(state.vibeDoneCalls ??= []).includes(toolCallId)) state.vibeDoneCalls.push(toolCallId);
        out.push({
          kind: 'tool-result',
          turnId,
          output: effectResultOutput(effectState),
          ...(command !== undefined ? { command } : {}),
          callId: toolCallId,
          ...(status !== 'completed' ? { isError: true } : {}),
        });
      }
      return out;
    }
    if (type !== 'message') return []; // anything else: noise
    const role = obj['role'];
    const content = Array.isArray(obj['content']) ? (obj['content'] as Array<Record<string, unknown>>) : [];
    if (role === 'assistant') {
      const out: TurnEvent[] = [];
      for (const [blockIndex, block] of content.entries()) {
        const btype = block['type'];
        if (btype === 'text' && typeof block['text'] === 'string') {
          out.push(...emitAssistantText(turnId, block['text'] as string, state, assistantItem('vibe', obj['id'] ?? obj['messageId'], blockIndex), 'snapshot'));
        } else if (btype === 'tool_call') {
          const toolName = typeof block['name'] === 'string' ? (block['name'] as string) : 'tool';
          // vibe carries the arguments as a JSON string in `arguments_json`.
          let input: Record<string, unknown> = {};
          if (typeof block['arguments_json'] === 'string') {
            try {
              const parsed: unknown = JSON.parse(block['arguments_json'] as string);
              if (isRecord(parsed)) input = parsed;
            } catch { /* malformed arguments_json: the call still surfaces, command-less */ }
          } else if (isRecord(block['arguments'])) {
            input = block['arguments'] as Record<string, unknown>;
          }
          const command = typeof input['command'] === 'string' ? (input['command'] as string) : undefined;
          if (command !== undefined && typeof block['id'] === 'string' && block['id'] !== '') {
            (state.toolCommands ??= {})[block['id'] as string] = command;
          }
          const mcp = parseVibeMcpTool(toolName);
          // vibe MCP names fold separators to `_`, so the present tool matches on its suffix.
          const present = mcp !== undefined && /(?:^|_)insrc_present$/.test(mcp.name)
            ? declaredDocuments(input['documents'])
            : undefined;
          out.push({
            kind: 'tool-call',
            turnId,
            tool: toolName,
            ...(mcp ? { mcp } : {}),
            ...(present !== undefined ? { present } : {}),
            ...(command !== undefined ? { command } : {}),
            ...(typeof block['id'] === 'string' && block['id'] !== '' ? { callId: block['id'] as string } : {}),
          });
        }
      }
      return out;
    }
    if (role === 'user') {
      // Tool output rides back as a user message carrying tool_result blocks
      // (ACP shape: tool_call_id + content, is_error).
      const out: TurnEvent[] = [];
      for (const block of content) {
        if (block['type'] !== 'tool_result') continue;
        const output = coerceToolResultOutput(block['content']);
        const tid = typeof block['tool_call_id'] === 'string' ? (block['tool_call_id'] as string)
          : typeof block['tool_use_id'] === 'string' ? (block['tool_use_id'] as string)
          : undefined;
        const command = tid !== undefined ? state.toolCommands?.[tid] : undefined;
        const editPath = tid !== undefined ? state.editPaths?.[tid] : undefined;
        out.push({
          kind: 'tool-result',
          turnId,
          output,
          ...(command !== undefined ? { command } : {}),
          ...(tid !== undefined && tid !== '' ? { callId: tid } : {}),
          ...(editPath !== undefined ? { editPath } : {}),
          ...(block['is_error'] === true ? { isError: true } : {}),
        });
      }
      return out;
    }
    return [];
    // No terminal event line exists in vibe's stream: the adapter synthesizes
    // `done` when the process exits (see run()).
  },
  formatDecision(requestId: string, decision: 'approve' | 'deny'): string {
    // Headless vibe has no stdin control channel (inputIsPrompt), so decide()
    // never writes this; kept for interface completeness as a JSON-RPC-style
    // response envelope, should a future vibe accept one.
    return JSON.stringify({ jsonrpc: '2.0', id: requestId, result: { decision } }) + '\n';
  },
};

const MAPPERS: Record<ProviderId, ProviderMapper> = { claude: claudeMapper, codex: codexMapper, vibe: vibeMapper };

/** Heuristic: does a native line/stderr indicate an auth failure the user must fix by re-logging-in? */
function looksLikeAuthError(text: string): boolean {
  return /\b(unauthorized|not (logged in|authenticated)|authentication (failed|required)|please (run )?login|401)\b/i.test(text);
}

// ---- adapter ----------------------------------------------------------------

const BINARY: Record<ProviderId, string> = { claude: 'claude', codex: 'codex', vibe: 'vibe' };

/** Reads and discards the rest of a stream (stdout after the terminal event). Never throws. */
async function drain(it: AsyncIterator<string>): Promise<void> {
  try {
    for (;;) if ((await it.next()).done === true) return;
  } catch {
    /* stdout closed or errored: nothing left to discard */
  }
}

function makeStreamAdapter(mapper: ProviderMapper, deps: AdapterDeps): StreamAdapter {
  const log = deps.logger ?? NOOP_LOGGER;
  const stopGraceMs = deps.stopGraceMs ?? DEFAULT_GRACE_MS;
  let outputFallbackLogged = false;
  const live = new Map<string, SpawnedProcess>();
  // S004: outstanding permission requests per live turn (the a2 pending-request registry).
  // t6: listeners notified when a decision's stdin write fails ASYNChronously (after decide()
  // already returned delivered:true) so the host can correct the outcome and fall back
  const deliveryFailedCbs = new Set<(turnId: string, requestId: string, decision: 'approve' | 'deny') => void>();

  // register on an emitted approval-request; decide() consumes; auto-cleaned on cancel()/exit.
  const pendingByTurn = new Map<string, Set<string>>();
  let turnSeq = 0;

  /**
   * ISSUE-6062cafbcac5d979: a Vibe turn's iterator stops its session-journal reader as soon as the
   * consumer returns (a detach), not only once the generator's pending read settles.
   */
  function stoppable(start: (stop: AbortSignal) => AsyncGenerator<TurnEvent, void, undefined>): AsyncIterable<TurnEvent> {
    const stop = new AbortController();
    const gen = start(stop.signal);
    const it: AsyncGenerator<TurnEvent, void, undefined> = {
      next: (...args: [] | [undefined]) => gen.next(...args),
      return: (value?: void | PromiseLike<void>) => { stop.abort(); return gen.return(value as void); },
      throw: (err?: unknown) => { stop.abort(); return gen.throw(err); },
      [Symbol.asyncIterator]() { return it; },
    };
    return it;
  }

  function run(req: TurnRequest, opts?: RunOptions): AsyncIterable<TurnEvent> {
    return mapper.id === 'vibe' ? stoppable((stop) => runTurn(req, opts, stop)) : runTurn(req, opts, undefined);
  }

  /** ISSUE-6062cafbcac5d979: as run(), a reattached Vibe turn stops its journal reader on return. */
  function resume(req: ResumeRequest, opts?: ResumeOptions): AsyncIterable<TurnEvent> {
    return mapper.id === 'vibe' ? stoppable((stop) => resumeTurn(req, opts, stop)) : resumeTurn(req, opts, undefined);
  }

  async function* runTurn(req: TurnRequest, opts: RunOptions | undefined, journalStop: AbortSignal | undefined): AsyncGenerator<TurnEvent, void, undefined> {
    const requestUuid = mapper.formatInput === undefined ? undefined : randomUUID();
    const turnId = req.qa?.originTurnId ?? (requestUuid === undefined ? `${mapper.id}-${Date.now()}-${turnSeq++}` : `claude-request-${requestUuid}`);
    // Honor the capability: if this provider can't resume, drop the handle and
    // start a fresh session rather than passing an unsupported flag (never throw).
    let effectiveReq = req;
    if (!mapper.resume && req.resume !== undefined) {
      const { resume: _drop, ...rest } = req;
      effectiveReq = rest;
    }
    if (effectiveReq.qa?.version === 1) effectiveReq = { ...effectiveReq, prompt: effectiveReq.prompt + qaAuthoringInstructions() };
    let ollama: ChatOllamaTarget | undefined;
    try {
      if (deps.resolveOllamaTarget !== undefined) ollama = await deps.resolveOllamaTarget(effectiveReq);
      if (ollama !== undefined) {
        if (mapper.id !== 'claude') throw new Error('Ollama chat routing is supported only for Claude.');
        effectiveReq = { ...effectiveReq, model: ollama.model };
      }
    } catch (err) {
      yield { kind: 'error', turnId, message: err instanceof Error ? err.message : String(err) };
      return;
    }
    // Keep the turn's output in its session's file when we can; otherwise the pipe, as before.
    const sessionOutput = deps.sessionOutput;
    const sessionId = opts?.sessionId;
    let segment: Awaited<ReturnType<SessionOutput['beginTurn']>> | undefined;
    if (sessionOutput !== undefined && sessionId !== undefined) {
      try {
        segment = await sessionOutput.beginTurn(sessionId, turnId);
      } catch (err) {
        if (!outputFallbackLogged) log.error(`[chat:${mapper.id}] session output unavailable (${err instanceof Error ? err.message : String(err)}); reading this turn from the pipe`);
        outputFallbackLogged = true;
      }
    }
    const output: SpawnOutput | undefined =
      segment !== undefined && sessionOutput !== undefined && sessionId !== undefined
        ? {
            outPath: segment.outPath,
            errPath: segment.errPath,
            cursor: segment.cursor,
            tail: (cursor, finished) => sessionOutput.tail(cursor, { finished }),
            errTail: () => sessionOutput.errTail(sessionId),
          }
        : undefined;
    // MR3-R2: recheck cancellation immediately before the actual spawn; a timed-out continuation
    // whose delivery-failed was already recorded must not launch a child. The begun output segment
    // is closed again so no orphaned turn file remains.
    if (opts?.prepareSpawn !== undefined && !await opts.prepareSpawn(turnId) ||
        opts?.shouldSpawn !== undefined && !opts.shouldSpawn(turnId)) {
      if (segment !== undefined && sessionOutput !== undefined && sessionId !== undefined) {
        void sessionOutput.endTurn(sessionId, turnId, { code: null, signal: null }).catch(() => {});
      }
      return;
    }
    // s3/t4: the vibe direct-spawn route owns its own per-turn export directory (LLD 3.2/3.3
    // precondition) -- a fresh one every turn, allocated here (after the abort recheck above,
    // so an aborted turn never allocates one) and threaded into buildArgs's outputDir. Removing
    // it on exit is a later Task in this Story (t7), once readExitEvidence needs to read it first.
    const isVibeDirectSpawn = mapper.id === 'vibe';
    const vibeOutputDir = isVibeDirectSpawn ? mkdtempSync(join(tmpdir(), 'insrc-vibe-turn-')) : undefined;
    // s3/t5: mirrors vibe-adapter.ts's own VibeDispatchState model exactly, at the same three
    // transition points -- 'not-sent' (here, before spawn) -> 'possibly-sent' (immediately after
    // spawn succeeds, before the stdin write) -> 'accepted' (once a session-identity row is
    // decoded). A spawn failure leaves it at 'not-sent': deterministic pre-dispatch-safe, since
    // no child ever existed. A later stdin write/end failure never reverts it (t6 classifies by
    // whatever it already reached, not a fresh guess).
    let vibeDispatchState: VibeDispatchState = 'not-sent';
    // Review r2/r3 (0196de296, 9cc97b3f6): a native vibe error row OR an early stdin/stdout
    // I/O failure (t6's own write-failure gate) terminates this generator BEFORE proc.exit --
    // the SEPARATE vibeFinalize chain below computes its own outcome from export.json alone,
    // with no idea either happened, and could legitimately read a LATER-written 'finished'
    // export (vibe recovering internally, or simply writing its exit summary after the kill
    // signal) as 'ok'. The durable marker must never disagree with what the live observer
    // already saw: once EITHER early-termination path is taken, the marker's own vibeOutcome
    // is forced to 'replay-unsafe' regardless of what export.json says.
    let sawVibeUnsafeTermination = false;
    // s3/t9: vibeDispatchState's 'accepted' transition depends on this generator's OWN decode
    // loop actually reaching that line, which only happens while a consumer keeps pulling
    // events -- unlike `proc.exit` (a plain process-level event, independent of consumption).
    // close() (below) must not read vibeDispatchState before the decode loop has genuinely
    // settled it, or it can observe a stale 'possibly-sent' despite real session-identity
    // output already having arrived. Resolved once, unconditionally, in this function's own
    // `finally` below -- every normal/early-return/thrown exit reaches it. A genuinely
    // abandoned (never-resumed) generator never reaches that finally; close() bounds its own
    // wait rather than hanging forever on that case (an accepted, disclosed limitation --
    // properly fixed by t10's re-decode-on-reattach, not this Task's own scope).
    let resolveDecodeSettled!: () => void;
    const decodeSettled = new Promise<void>((res) => { resolveDecodeSettled = res; });
    const isCodexQaStdin = mapper.id === 'codex' && effectiveReq.qa?.stdin === true;
    let proc: SpawnedProcess;
    try {
      let command = BINARY[mapper.id], args = mapper.buildArgs(effectiveReq, vibeOutputDir);
      const mappedEnv = ollama !== undefined ? ollamaClaudeEnv(process.env, ollama.host) : mapper.envFor?.(effectiveReq);
      let env = mappedEnv;
      if (opts?.runtimeInvocation) {
        if (mapper.id !== 'claude' && mapper.id !== 'codex' && mapper.id !== 'vibe') throw Error('Unsupported qualified runtime provider');
        if (effectiveReq.permissionMode === undefined) throw Error('Qualified runtime requires explicit native permission intent');
        const grant = opts.runtimeInvocation(turnId), invocation = grant ? takeQaRuntimeInvocation(grant, turnId, {
          provider: mapper.id, cwd: effectiveReq.cwd, permissionMode: effectiveReq.permissionMode,
          runConfig: { ...(effectiveReq.model ? { model: effectiveReq.model } : {}), ...(effectiveReq.effort ? { effort: effectiveReq.effort } : {}) },
        }) : undefined;
        if (!invocation) throw Error('Qualified runtime changed before execution; recovery is retained');
        command = invocation.command; args = [...invocation.argsPrefix, ...args];
        // An invocation supplies overrides, not a replacement login environment.
        // Keep a mapper's explicit environment (including intentional removals),
        // otherwise inherit the same native session as an ordinary CLI launch.
        env = { ...(mappedEnv ?? process.env), ...invocation.env };
      }
      proc = deps.spawn(command, args, {
        cwd: effectiveReq.cwd,
        ...(output !== undefined ? { output } : {}),
        ...(mapper.inputIsPrompt === true && !isCodexQaStdin ? { closeInput: true } : {}),
        ...(env !== undefined ? { env } : {}),
      });
      if (isVibeDirectSpawn) {
        vibeDispatchState = 'possibly-sent';
        // A throwing callback must never be treated as a spawn failure: the child already
        // exists at this point, and the `catch` below assumes no child ran, so it skips
        // killing the process and never constructs vibeFinalize's exit-driven cleanup --
        // orphaning the running child and its export directory.
        try { opts?.onDispatchState?.(vibeDispatchState); } catch { /* caller's own bug */ }
      }
    } catch (err) {
      // s3/t7: the spawn attempt itself failed -- no child ever ran, so there is nothing to
      // read from export.json (no outcome to classify), but the directory t4 already
      // allocated still needs removing on this exit path too.
      if (vibeOutputDir !== undefined) await rmAsync(vibeOutputDir, { recursive: true, force: true }).catch(() => {});
      if (segment !== undefined && sessionOutput !== undefined && sessionId !== undefined) {
        void sessionOutput.endTurn(sessionId, turnId, { code: null, signal: null }).catch(() => {});
      }
      yield { kind: 'error', turnId, message: failureMessage(mapper.id, err) };
      return;
    }
    live.set(turnId, proc);
    // The live entry (decide()'s route to stdin) and the turn's pending permission requests
    // last as long as the process, not the stream: a CLI may keep running after its answer.
    const forget = (): void => {
      if (live.get(turnId) === proc) live.delete(turnId);
      pendingByTurn.delete(turnId);
    };
    proc.exit.then(forget, forget);
    // s3/t7+t9: computed ONCE (memoized -- every awaiter gets the same settled value, no
    // re-read), after the process has truly exited so a write still in flight is never read
    // as absent/malformed. Reports onVibeOutcome, removes the export directory, THEN resolves
    // to the outcome -- so an awaiter never sees the directory still present after this settles.
    const vibeFinalize: Promise<VibeOutcome> | undefined = isVibeDirectSpawn && vibeOutputDir !== undefined
      ? proc.exit.catch(() => {}).then(async () => {
          try {
            const evidence = await readExitEvidence(join(vibeOutputDir, 'export.json'), deps.readVibeExportFile ?? ((p) => readFileAsync(p, 'utf8')));
            const outcome = classifyVibeOutcome(evidence);
            try { opts?.onVibeOutcome?.(outcome); } catch { /* caller's own bug; cleanup still runs */ }
            return outcome;
          } finally {
            // Removal must run even if reading/classifying the evidence above throws -- the
            // directory is this call's own responsibility and must never be left behind.
            await rmAsync(vibeOutputDir, { recursive: true, force: true }).catch(() => {});
          }
        })
      : undefined;
    if (segment !== undefined && sessionOutput !== undefined && sessionId !== undefined) {
      // Close the turn's segment after the process's real exit (not at its answer). If this host is
      // gone by then, the next beginTurn closes it instead.
      const close = async (e: { code: number | null; signal: string | null }): Promise<void> => {
        // s3/t9: `proc.exit` (driving this handler) is a plain process-level event, independent
        // of whether this generator's own decode loop has actually finished reading vibeDispatchState's
        // last transition -- wait for decodeSettled first (bounded, so a genuinely abandoned
        // generator that never reaches its own finally cannot hang this forever) before reading
        // the final vibeDispatchState and the computed vibeOutcome, then thread both onto the SAME
        // endTurn call site every provider already uses. A non-vibe turn never computes
        // vibeFinalize, so its TurnExit is byte-identical to before.
        // No bound: a genuinely abandoned generator (the consumer dropped the iterator without
        // ever calling .return(), so its own finally below never runs) simply leaves this
        // particular endTurn call pending rather than ever reading a stale value -- beginTurn's
        // OWN pre-existing fallback (a still-open turn on the NEXT beginTurn for this session
        // gets its own unknown:true marker) is the established safety net for that case, exactly
        // as it already is for claude/codex's own abandon-without-return scenario today. A
        // `for await` consumer that `break`s (as every caller in this codebase does) always
        // triggers `.return()`, which runs the finally below immediately -- this never actually
        // blocks the well-behaved detach path this Task's own test exercises.
        if (isVibeDirectSpawn) await decodeSettled;
        const finalizedOutcome = vibeFinalize !== undefined ? await vibeFinalize.catch(() => undefined) : undefined;
        // Review r2 (0196de296): a native error row already seen live always wins over
        // whatever export.json says by the time it's read -- see sawVibeUnsafeTermination's own
        // declaration comment.
        const vibeOutcome = sawVibeUnsafeTermination ? 'replay-unsafe' : finalizedOutcome;
        const exit: TurnExit = { ...e, ...(isVibeDirectSpawn ? { vibeDispatchState, vibeOutcome } : {}) };
        void sessionOutput.endTurn(sessionId, turnId, exit).catch((err: unknown) => log.warn(`[chat:${mapper.id}] could not close the output segment of ${turnId}: ${String(err)}`));
      };
      proc.exit.then(close, () => close({ code: null, signal: null }));
    }
    const state: TurnState = requestUuid === undefined ? {} : { requestUuid };
    if (req.qa?.version === 1) state.qa = restoreQa({ turnId, generation: segment?.cursor.generation ?? 0, offset: segment?.cursor.offset ?? 0 });
    let sawError = false;
    let sawDone = false;
    let inputFailure: Error | undefined;
    // Set BEFORE a terminal event is yielded, so a consumer that returns at it (the panel)
    // does not stop the process in the finally below.
    let terminal = false;
    // Stamp the captured native session id onto a terminal `done` so the caller
    // (S005) can persist the resume handle; a dead capture would strand resume.
    const doneEvent = (ok: boolean, message?: string, replayUnsafe?: true): TurnEvent => ({
      kind: 'done',
      turnId,
      ok,
      ...(state.sessionId !== undefined ? { sessionId: state.sessionId } : {}),
      ...(!ok && message !== undefined ? { message } : {}),
      ...(replayUnsafe === true ? { replayUnsafe } : {}),
    });
    const stdout = proc.lines()[Symbol.asyncIterator]();
    // ISSUE-6062cafbcac5d979: on the Vibe route the turn's lines are raced against its session journal
    const vibeSource = isVibeDirectSpawn ? raceVibeJournal(stdout, state, deps, log, false, journalStop) : undefined;
    // the position after the last line decoded: a journal start's checkpoint must not use
    // proc.cursor, which a pending read may already have moved past an undecoded line
    let decodedAt: TurnCursor | undefined;
    try {
      const spawnErr = await proc.spawnError;
      if (spawnErr !== undefined) {
        forget();
        terminal = true;
        yield { kind: 'error', turnId, message: spawnErr.code === 'ENOENT' ? `${BINARY[mapper.id]} CLI not found — install it or check your PATH` : failureMessage(mapper.id, spawnErr) };
        return;
      }
      const reportNativeSpawn = (): void => { opts?.onSpawn?.({
        ...(proc.qaChild ? { qaChild: proc.qaChild } : {}),
        pid: proc.pid,
        exit: proc.exit,
        kill: (signal) => proc.kill(signal),
        stop: () => stopTurnProcess(proc).then(() => {}),
        stopVerified: () => stopTurnProcess(proc),
        ...(segment !== undefined ? { cursor: segment.cursor, outPath: segment.outPath } : {}),
      }); };
      // Retain the actual Q&A child before any input write can fail.
      if (effectiveReq.qa?.version === 1) reportNativeSpawn();
      // s3/t3: the vibe direct-spawn route reads its prompt from stdin (bare -p, no --prompt=)
      // -- one write, then end input immediately (vibe's bare -p reads stdin to EOF as the whole
      // prompt; it cannot start before that, unlike claude/codex's formatInput path, which stays
      // open until the turn's terminal event for a possible later decision write). A failure here
      // falls through to the same generic 'CLI stdin is closed' handling claude/codex already
      // use -- and never reverts vibeDispatchState (s3/t5), classified by dispatchState in the
      // stdin-write gate (s3/t6).
      if ((mapper.formatInput !== undefined && requestUuid !== undefined) || isVibeDirectSpawn || isCodexQaStdin) {
        if (proc.write === undefined) throw new Error('CLI stdin unavailable for correlated input');
        const input = isVibeDirectSpawn || isCodexQaStdin ? effectiveReq.prompt : mapper.formatInput!(effectiveReq, requestUuid!);
        // The turn's one user message goes through the same seam as the approval decisions: false is a
        // dead or absent stdin, and an asynchronous failure arrives on onError. Either one fails the turn.
        let accepted = false;
        try {
          accepted = proc.write(input, (err) => {
            if (inputFailure === undefined) inputFailure = new Error(`CLI stdin write failed: ${err instanceof Error ? err.message : String(err)}`);
            proc.kill('SIGTERM');
          });
        } catch { /* a seam that throws is a seam that did not deliver */ }
        if (!accepted) throw new Error('CLI stdin is closed');
        if (isVibeDirectSpawn || isCodexQaStdin) proc.endInput?.();
      }
      if (effectiveReq.qa?.version !== 1) reportNativeSpawn();
      for (;;) {
        let next: IteratorResult<string>;
        if (vibeSource !== undefined) {
          const item = await vibeSource.next();
          if (inputFailure !== undefined) throw inputFailure;
          if (item.done === true) break;
          if (item.value.kind === 'start') {
            // a tool call Vibe's journal shows running: draw its row now; the effect line closes it
            const call = vibeJournalCallEvent(item.value.start, turnId, state);
            if (call !== undefined) {
              yield call;
              // decoder state then the position of the last decoded line, so the live checkpoint
              // saves startedCalls now without skipping a line still being read
              // (a started call is only ever seen after a decoded line names the session, so with
              // a session output decodedAt is set here; on the pipe there is no position at all)
              opts?.onDecoderState?.(decoderSnapshot(state, decodedAt));
              if (decodedAt !== undefined) opts?.onProgress?.(decodedAt);
            }
            continue;
          }
          next = { done: false, value: item.value.value };
        } else {
          next = await stdout.next();
          if (inputFailure !== undefined) throw inputFailure;
          if (next.done === true) break;
        }
        let events: TurnEvent[] | undefined;
        try {
          // Host-written marker lines (session output segments) are never CLI events.
          events = mapSourceLine(mapper, next.value, turnId, state, proc.cursor);
        } catch {
          log.warn(`[chat:${mapper.id}] skipped unparseable stream line`);
        } finally {
          // s3/t5: a decoded session-identity row is the 'accepted' transition point -- the
          // shared adapter's own model reaches it at the identical moment (a row carrying
          // sessionId), via the same state.sessionId capture mapLine performs. mapLine may
          // capture it and THEN throw later in the same call (e.g. a malformed later content
          // block); the transition must still be observed, so this runs in `finally`, not only
          // on mapLine's successful return.
          if (isVibeDirectSpawn && vibeDispatchState !== 'accepted' && state.sessionId !== undefined) {
            vibeDispatchState = 'accepted';
            // A throwing callback must not replace whatever this `finally` was already
            // unwinding for (a thrown mapLine error, or none at all).
            try { opts?.onDispatchState?.(vibeDispatchState); } catch { /* caller's own bug */ }
          }
        }
        if (events === undefined) continue; // non-fatal: skip malformed line, never yield a malformed event
        for (const ev of events) {
          // S004: register a surfaced permission request so decide() can later answer it.
          if (ev.kind === 'approval-request') {
            let set = pendingByTurn.get(turnId);
            if (set === undefined) {
              set = new Set<string>();
              pendingByTurn.set(turnId, set);
            }
            set.add(ev.requestId);
          }
          if (ev.kind === 'done') sawDone = true;
          if (ev.kind === 'error') sawError = true;
          if (isVibeDirectSpawn && ev.kind === 'error') sawVibeUnsafeTermination = true;
          if (sawDone || sawError) {
            terminal = true;
            // Keep reading (and discarding) stdout so a CLI that outlives its answer never
            // blocks on a full pipe; nothing after the terminal event is yielded.
            void drain(stdout);
            // A correlated turn has its answer: end the input the CLI is still waiting on so it
            // exits and frees the session's chat lock instead of idling until the next turn kills it.
            if (state.requestUuid !== undefined) proc.endInput?.();
          }
          // Checkpoint before terminal yield: consumers commonly return immediately at done.
          if (terminal && proc.cursor !== undefined) {
            opts?.onDecoderState?.(decoderSnapshot(state, proc.cursor));
            opts?.onProgress?.(proc.cursor);
          }
          // Review r2 (0196de296): a native vibe error row (mapLine's own type:'error' branch)
          // terminates BEFORE proc.exit, so export.json cannot be consulted yet -- but the
          // export/marker path is the only place that ever sets replayUnsafe, so this diagnostic
          // would otherwise reach the panel as a confident-looking terminal error with NO replay
          // safety signal at all, even though the prompt was already sent. Give it the same
          // conservative classification every other early-termination path already gets:
          // preserve the message, but ok:false + replayUnsafe:true, never inferred safe.
          yield ev.kind === 'done' ? doneEvent(ev.ok, ev.message, ev.replayUnsafe)
            : isVibeDirectSpawn && ev.kind === 'error' ? doneEvent(false, ev.message, true)
            : ev;
          if (sawDone || sawError) return;
        }
        // Every event of this line has been handed over: report the position after it, and the
        // decoder progress (selectionSeq / split-marker buffer) with it.
        const at = proc.cursor;
        decodedAt = at;
        // decoder state FIRST, then the offset (same consistent-save ordering as resume)
        opts?.onDecoderState?.(decoderSnapshot(state, at));
        if (at !== undefined) opts?.onProgress?.(at);
      }
      if (inputFailure !== undefined) throw inputFailure;
      // stdout closed without a terminal event: the process is ending; report how.
      const { code, signal } = await proc.exit;
      yield* finishQa(turnId, state);
      if (state.qa && proc.cursor) { opts?.onDecoderState?.(decoderSnapshot(state, proc.cursor)); opts?.onProgress?.(proc.cursor); }
      terminal = true;
      if (isVibeDirectSpawn) {
        // Review r1 (a5afdf302): the live-emitted done and a reattached reader's done must
        // never disagree on replay safety. export.json's own stopReason (vibeFinalize) is the
        // one authoritative completion signal for a vibe turn -- not exit code/signal
        // heuristics built for claude/codex -- and proc.exit has already settled here, so
        // vibeFinalize (driven by the same proc.exit) is either already resolved or resolves
        // immediately. Use the SAME ok/replayUnsafe rule t10's readTurnEndMarker path uses
        // (replayUnsafe whenever the outcome isn't 'ok') for every exit shape: clean, signal,
        // nonzero exit or missing/malformed evidence.
        const vibeOutcome = vibeFinalize !== undefined ? await vibeFinalize.catch(() => undefined) : undefined;
        yield doneEvent(vibeOutcome === 'ok', undefined, vibeOutcome !== 'ok' ? true : undefined);
        return;
      }
      if (signal !== null) {
        // Killed (e.g. via cancel()) without a terminal event from the stream.
        yield doneEvent(false);
        return;
      }
      const stderrTail = proc.stderr().slice(-2000);
      if (looksLikeAuthError(stderrTail)) {
        yield { kind: 'error', turnId, message: `${BINARY[mapper.id]} is not authenticated — run its login command, then retry` };
      } else if (code !== 0) {
        yield { kind: 'error', turnId, message: `${BINARY[mapper.id]} exited with code ${code}${stderrTail ? `: ${stderrTail.trim()}` : ''}` };
      } else if (state.requestUuid !== undefined) {
        yield { kind: 'error', turnId, message: 'Claude ended without a result for this request; update the CLI if it does not support request correlation' };
      } else {
        // Exited cleanly but emitted no terminal event — synthesize one.
        yield doneEvent(true);
      }
    } catch (err) {
      // Any I/O failure (e.g. the stdout stream erroring) surfaces as a terminal
      // error event, never a thrown/rejected generator — unless a terminal event
      // already went out. The stream is unusable, so the process is stopped.
      if (!terminal) {
        yield* finishQa(turnId, state);
        terminal = true;
        proc.kill('SIGTERM');
        // s3/t6: the vibe direct-spawn route's stdin-write gate -- classify a write/end
        // failure by the turn's OWN dispatchState (as it already stands at the moment of
        // failure), never unconditionally one way or the other. In practice a write only
        // ever happens after spawn succeeds, so this is 'possibly-sent' or 'accepted' here,
        // never 'not-sent' -- replay-unsafe, exactly like vibe-adapter.ts's own classification
        // of any failure once dispatchState has left 'not-sent'.
        if (isVibeDirectSpawn) {
          const unsafe = vibeDispatchState !== 'not-sent';
          // Review r3 (9cc97b3f6): this early-termination path can yield replayUnsafe:true
          // well before proc.exit -- the durable marker must agree, not independently read
          // whatever export.json happens to say by the time close() runs (see
          // sawVibeUnsafeTermination's own declaration comment).
          if (unsafe) sawVibeUnsafeTermination = true;
          yield doneEvent(false, failureMessage(mapper.id, err), unsafe ? true : undefined);
        } else yield { kind: 'error', turnId, message: failureMessage(mapper.id, err) };
      }
    } finally {
      // ISSUE-6062cafbcac5d979: stop reading the session journal however the turn's read ends
      void vibeSource?.return(undefined).catch(() => {});
      // s3/t9: vibeDispatchState will not change again past this point -- see its own
      // declaration comment above.
      resolveDecodeSettled();
      // A correlated Claude turn waits for more input after its answer, so a reader that is
      // abandoned before the result must end the input: the CLI then finishes its in-flight work
      // (background tasks included) and exits, releasing the session's chat lock. Never earlier
      // than that; a failing seam must not skip the cleanup below.
      if (!terminal && state.requestUuid !== undefined) {
        try { proc.endInput?.(); } catch { /* the seam failed; the cleanup below still runs */ }
      }
      // A consumer that abandons a PIPE turn before any terminal event must never orphan the
      // child: stop it (kill is idempotent + safe on an already-exited process). A turn writing to
      // its session file is only detached from: the CLI goes on writing there and the turn can be
      // resumed from its cursor. After a terminal event the process is left to finish either way.
      if (!terminal && output === undefined) {
        proc.kill('SIGTERM');
        pendingByTurn.delete(turnId);
      }
      // s3/t7: vibeFinalize (constructed unconditionally above, right after spawn) already
      // reads export.json, reports onVibeOutcome and removes the directory on its own --
      // self-driving via its own .then chain, never needing to be awaited here. This runs on
      // every exit path (clean, error, or an abandoned/killed turn left running in the
      // background after detach) without blocking this generator's return.
    }
  }

  function stopTurnProcess(proc: SpawnedProcess): Promise<boolean> {
    return stopProcess({ pid: proc.pid, exit: proc.exit, kill: (signal) => proc.kill(signal) }, stopGraceMs);
  }

  async function cancel(turnId: string): Promise<void> {
    // Clear outstanding permission requests first so a decide() racing the teardown is a
    // guaranteed no-op.
    pendingByTurn.delete(turnId);
    const proc = live.get(turnId);
    if (proc === undefined) return; // unknown / already exited — no-op
    await stopTurnProcess(proc);
  }

  async function stopTurnVerified(turnId: string): Promise<boolean | undefined> {
    const proc = live.get(turnId);
    if (proc === undefined) return undefined; // no handle for THIS turn — the caller fails closed
    return stopTurnProcess(proc);
  }

  function decide(turnId: string, requestId: string, decision: 'approve' | 'deny'): { delivered: boolean } {
    const set = pendingByTurn.get(turnId);
    if (set === undefined || !set.has(requestId)) return { delivered: false }; // unknown / stale / already answered — no-op
    const proc = live.get(turnId);
    if (proc === undefined || typeof proc.write !== 'function' || mapper.inputIsPrompt === true) {
      // Process gone or no write seam: the decision is undeliverable — and NOT consumed, so a
      // later retry or a follow-up run can still answer this requestId. Never throw into the caller.
      log.warn(`[chat:${mapper.id}] permission decision for ${requestId} undeliverable (no live stdin)`);
      return { delivered: false };
    }
    let written = false;
    try {
      written = proc.write(mapper.formatDecision(requestId, decision), (err) => {
        if (err !== null && err !== undefined) {
          // ASYNC write failure: the CLI never got the decision. Re-register the request (the
          // entry was consumed synchronously below) so a later decide stays possible, and notify
          // the host so the recorded outcome is corrected to delivery-failed and the follow-up
          // fallback answers the request instead of leaving it approved.
          log.warn(`[chat:${mapper.id}] permission decision for ${requestId} failed asynchronously: ${err instanceof Error ? err.message : String(err)}`);
          let set2 = pendingByTurn.get(turnId);
          if (set2 === undefined) {
            set2 = new Set();
            pendingByTurn.set(turnId, set2);
          }
          set2.add(requestId);
          for (const cb of deliveryFailedCbs) {
            try {
              cb(turnId, requestId, decision);
            } catch { /* a failing listener must not break the stream loop */ }
          }
        }
      });
    } catch {
      written = false;
    }
    if (!written) {
      log.warn(`[chat:${mapper.id}] permission decision for ${requestId} undeliverable (write failed)`);
      return { delivered: false };
    }
    // Consume on write acceptance, so a duplicate/late decide is a guaranteed no-op (at most one
    // control response per requestId); an async failure re-registers + notifies (see callback).
    set.delete(requestId);
    if (set.size === 0) pendingByTurn.delete(turnId);
    return { delivered: true };
  }

  function onDeliveryFailed(cb: (turnId: string, requestId: string, decision: 'approve' | 'deny') => void): void {
    deliveryFailedCbs.add(cb);
  }

  function registerPending(turnId: string, requestId: string): void {
    let set = pendingByTurn.get(turnId);
    if (set === undefined) {
      set = new Set();
      pendingByTurn.set(turnId, set);
    }
    set.add(requestId);
  }

  async function* resumeTurn(req: ResumeRequest, opts: ResumeOptions | undefined, journalStop: AbortSignal | undefined): AsyncGenerator<TurnEvent, void, undefined> {
    const aborted = () => opts?.signal?.aborted === true;
    if (aborted()) return;
    const turnId = req.cursor.turnId;
    const sessionOutput = deps.sessionOutput;
    if (sessionOutput === undefined) {
      yield { kind: 'error', turnId, message: `${mapper.id} turn output is not kept, so it cannot be resumed` };
      return;
    }
    let qaState: TurnState['qa'];
    try {
      if (req.decoderState?.qaMode === 'blocked') qaState = restoreQa(req.cursor, {});
      else if (req.decoderState?.qa !== undefined) qaState = restoreQa(req.cursor, req.decoderState.qa);
      else if (req.decoderState?.qaMode === 1) qaState = restoreQa(req.cursor, {}); // Never infer fresh state from a missing checkpoint.
      else if (req.qa?.version === 1) {
        // Fresh mode is valid only at a verified turn-start anchor, never as a fallback
        // for missing state at an advanced offset.
        const start = await sessionOutput.recoverTurn(req.cursor.sessionId, turnId).catch(() => undefined);
        const atStart = start?.generation === req.cursor.generation && start.offset === req.cursor.offset;
        qaState = restoreQa(req.cursor, atStart ? undefined : {});
      }
    } catch {
      yield { kind: 'qa-diagnostic', turnId, code: 'checkpoint-invalid', message: 'Q&A output cursor is invalid.' };
      yield { kind: 'error', turnId, message: 'The saved Q&A output cursor cannot be resumed.', observationFailure: true };
      return;
    }
    const killGroup = deps.killGroup ?? defaultKillGroup;
    const pid = req.pid;
    const observe = () => observeProcess(pid, deps.isAlive, deps.processStartTime);
    const finished = () => processDeparted(observe(), req.startedAt);
    const watchExit = () => {
      let departed = false;
      let resolve!: (result: { code: null; signal: null }) => void;
      const exit = new Promise<{ code: null; signal: null }>((done) => { resolve = done; });
      const check = (): boolean => {
        if (!departed && finished()) {
          departed = true;
          clearInterval(timer);
          resolve({ code: null, signal: null });
        }
        return departed;
      };
      const timer = setInterval(check, deps.livenessPollMs ?? 200);
      timer.unref?.();
      check();
      return { exit, check, dispose: () => clearInterval(timer) };
    };
    const follower = watchExit();
    const waitForDeparture = async (): Promise<boolean> => {
      if (opts?.waitForDeparture !== true) return true;
      if (follower.check()) return true;
      const signal = opts.signal;
      if (signal === undefined) {
        await follower.exit;
        return true;
      }
      if (signal.aborted) return false;
      let onAbort!: () => void;
      const interrupted = new Promise<false>((resolve) => {
        onAbort = () => resolve(false);
        signal.addEventListener('abort', onAbort, { once: true });
      });
      try {
        return await Promise.race([follower.exit.then(() => true), interrupted]);
      } finally {
        signal.removeEventListener('abort', onAbort);
      }
    };
    const kill = (signal: 'SIGTERM' | 'SIGKILL'): void => {
      const observation = observe();
      if (pid !== undefined && observation.kind === 'present' && observation.startedAt === req.startedAt) {
        killGroup(pid, signal);
      }
    };
    const stopVerified = async (): Promise<boolean> => {
      const observation = observe();
      if (processDeparted(observation, req.startedAt)) return true;
      if (observation.kind !== 'present' || observation.startedAt !== req.startedAt) return false;
      const stopping = watchExit();
      try {
        return await stopProcess({ pid, exit: stopping.exit, kill }, stopGraceMs);
      } finally {
        stopping.dispose();
      }
    };
    const handle: TurnProcess = {
      pid,
      exit: follower.exit,
      cursor: req.cursor,
      kill,
      stop: () => stopVerified().then(() => {}),
      stopVerified,
    };

    const requestUuid = mapper.id === 'claude' ? /^claude-request-([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/.exec(turnId)?.[1] : undefined;
    // E202611031bd72813:S001 t5: restore the persisted decoder state instead of starting empty, so a
    // resumed read never reuses a selection id (sel-<turn>-<seq>) or loses a split marker.
    const state: TurnState = requestUuid === undefined ? {} : { requestUuid };
    if (qaState !== undefined) state.qa = qaState;
    let lastQaCursor = req.cursor;
    if (req.decoderState?.selectionSeq !== undefined) state.selectionSeq = req.decoderState.selectionSeq;
    if (req.decoderState?.selectionBuffer !== undefined) state.selectionBuffer = req.decoderState.selectionBuffer;
    // the native session id captured by an earlier pass (codex thread.started / claude init) survives the resume
    if (req.decoderState?.sessionId !== undefined) state.sessionId = req.decoderState.sessionId;
    // and so do the tool_use -> command/edit-path correlations, so a pass boundary between
    // tool_use and tool_result cannot drop them
    if (req.decoderState?.toolCommands !== undefined) state.toolCommands = { ...req.decoderState.toolCommands };
    if (req.decoderState?.editPaths !== undefined) state.editPaths = { ...req.decoderState.editPaths };
    // ISSUE-516707441b5dc636: and the started-row / task correlations, so a re-attach never draws a duplicate row
    if (req.decoderState?.startedCalls !== undefined) state.startedCalls = [...req.decoderState.startedCalls];
    if (req.decoderState?.vibeTurnId !== undefined) state.vibeTurnId = req.decoderState.vibeTurnId;
    if (req.decoderState?.vibeDoneCalls !== undefined) state.vibeDoneCalls = [...req.decoderState.vibeDoneCalls];
    if (req.decoderState?.taskCalls !== undefined) state.taskCalls = { ...req.decoderState.taskCalls };
    const doneEvent = (ok: boolean, message?: string, replayUnsafe?: true): TurnEvent => ({
      kind: 'done',
      turnId,
      ok,
      ...(state.sessionId !== undefined ? { sessionId: state.sessionId } : {}),
      ...(!ok && message !== undefined ? { message } : {}),
      ...(replayUnsafe === true ? { replayUnsafe } : {}),
    });
    let sawTerminalInDrain = req.sawTerminal === true;
    try {
      opts?.onAttach?.(handle);
      // Publish a refusal even when no native row arrives: observer recovery must not
      // mistake a corrupt/idle decoder for permission to start Q&A again at the turn's start.
      if (state.qa?.blocked) {
        const diagnostics = qaEvents(turnId, state.qa.decoder.push(''), state);
        opts?.onDecoderState?.(decoderSnapshot(state, req.cursor));
        opts?.onProgress?.(req.cursor);
        yield* diagnostics;
      }
      if (state.qa && req.sawTerminal === true && opts?.drain !== true) {
        // A QA foreground handoff can start after an observer's terminal cursor.
        // Reconstruct only native completion evidence in an isolated mapper state;
        // never replay its visible events or infer success from a checkpoint boolean.
        const prefix: TurnState = requestUuid === undefined ? {} : { requestUuid };
        let known: Extract<TurnEvent, { kind: 'done' | 'error' }> | undefined;
        for await (const { line } of sessionOutput.tail(req.cursor, { finished: () => true, fromTurnStart: true, beforeOffset: req.cursor.offset, signal: opts?.signal })) {
          try { known = mapper.mapLine(line, turnId, prefix).find((e): e is Extract<TurnEvent, { kind: 'done' | 'error' }> => e.kind === 'done' || e.kind === 'error' && e.observationFailure !== true); }
          catch { log.warn(`[chat:${mapper.id}] skipped unparseable terminal-prefix line`); }
          if (known || aborted()) break;
        }
        if (aborted()) return;
        if (known) {
          if (!await waitForDeparture()) return;
          if (state.sessionId === undefined && prefix.sessionId !== undefined) state.sessionId = prefix.sessionId;
          opts?.onDecoderState?.(decoderSnapshot(state, req.cursor)); opts?.onProgress?.(req.cursor);
          yield known.kind === 'done' ? doneEvent(known.ok, known.message, known.replayUnsafe)
            : mapper.id === 'vibe' ? doneEvent(false, known.message, true) : known;
          return;
        }
      }
      // A caller that carries no saved decoder state (a reloaded live reader) has a saved cursor
      // that holds identity but not the result: rebuild it from the turn's prefix without replaying
      // visible events. The background observer passes its decoder state and checkpoint, so it never
      // re-reads the turn from its start on every pass (sync decision D8).
      if (requestUuid !== undefined && req.decoderState === undefined && req.sawTerminal !== true) {
        for await (const { line } of sessionOutput.tail(req.cursor, {
          finished: () => true, fromTurnStart: true, beforeOffset: req.cursor.offset, signal: opts?.signal,
        })) {
          try { mapper.mapLine(line, turnId, state); }
          catch { log.warn(`[chat:${mapper.id}] skipped unparseable prefix line`); }
          if (state.result !== undefined) break;
        }
        if (aborted()) return;
        // The terminal line may have been checkpointed immediately before a reload.
        if (state.result !== undefined) {
          if (!await waitForDeparture()) return;
          yield doneEvent(state.result.ok, state.result.message, state.result.replayUnsafe);
          return;
        }
      }
      // E202611031bd72813:S001 t5: the read ends at the segment's turn-end marker or when the writer
      // is dead — never at a soft EOF while it lives (an unterminated trailing line may still be
      // completed by the writer and must not be abandoned).
      // E202611031bd72813:S001 t5: an ABSENT pid is not 'finished' (unverifiable) — the read ends at
      // the turn-end marker or a verified-dead recorded pid only.
      const tail = sessionOutput.tail(req.cursor, { finished: follower.check, signal: opts?.signal });
      // ISSUE-6062cafbcac5d979: a reattached Vibe turn races its session journal too, so a call
      // still running shows its row; Claude and Codex read the tail exactly as before.
      const source: AsyncIterable<{ line: string; cursor: TurnCursor } | VibeSourceItem<{ line: string; cursor: TurnCursor }>> =
        mapper.id === 'vibe' ? raceVibeJournal(tail[Symbol.asyncIterator](), state, deps, log, true, opts?.signal !== undefined && journalStop !== undefined ? AbortSignal.any([opts.signal, journalStop]) : opts?.signal ?? journalStop) : tail;
      for await (const item of source) {
        if (aborted()) return; // A buffered tail batch must still honor the saved frame boundary.
        if ('kind' in item) {
          if (item.kind === 'start') {
            const call = vibeJournalCallEvent(item.start, turnId, state);
            if (call !== undefined) {
              yield call;
              opts?.onDecoderState?.(decoderSnapshot(state, lastQaCursor));
              opts?.onProgress?.(lastQaCursor);
            }
            continue;
          }
        }
        const { line, cursor } = 'kind' in item ? item.value : item;
        lastQaCursor = cursor;
        let events: TurnEvent[];
        try {
          // tail() consumes and never yields marker lines (they end its own iteration instead,
          // per its own contract) -- parseMarker(line) here is always undefined by construction;
          // kept for defense only. The real turn-end marker is read separately, below, via
          // sessionOutput.readTurnEndMarker.
          events = mapSourceLine(mapper, line, turnId, state, cursor);
        } catch {
          log.warn(`[chat:${mapper.id}] skipped unparseable stream line`);
          continue;
        }
        for (const ev of events) {
          // A draining reader (the observer) keeps its cursor before the terminal until it has caught up, so
          // its rewind has a pre-terminal point (sync decision D8); any other follower checkpoints first.
          if ((ev.kind === 'done' || ev.kind === 'error') && opts?.drain !== true) {
            if (!await waitForDeparture()) return;
            opts?.onDecoderState?.(decoderSnapshot(state, cursor));
            opts?.onProgress?.(cursor);
          }
          // Review r2 (0196de296): mirror run()'s own conservative classification of a native
          // vibe error row, so a reattached reader never disagrees with the live one on replay
          // safety for the exact same row.
          yield ev.kind === 'done' ? doneEvent(ev.ok, ev.message, ev.replayUnsafe)
            : mapper.id === 'vibe' && ev.kind === 'error' ? doneEvent(false, ev.message, true)
            : ev;
          // Default: end at the first terminal event. With drain (the observer), keep reading to the
          // segment's end so nothing after the terminal is abandoned.
          if (ev.kind === 'done' || ev.kind === 'error') {
            sawTerminalInDrain = true;
            if (opts?.drain !== true) return;
          }
        }
        // decoder state FIRST, then the offset: the lifecycle saves liveTurn on both, and the
        // later (offset) save must already carry this line's decoder state — no stale-buffer window.
        opts?.onDecoderState?.(decoderSnapshot(state, cursor));
        opts?.onProgress?.(cursor);
      }
    } catch (err) {
      if (err instanceof SegmentGone) {
        // The file rolled over past this turn's segment: report an OBSERVATION failure (not a
        // terminal) so the caller can re-anchor into an older retained generation and replay.
        log.warn(`[chat:${mapper.id}] ${err.message}`);
        yield { kind: 'error', turnId, message: err.message, observationFailure: true };
        return;
      }
      yield { kind: 'error', turnId, message: `the output of this turn could not be read: ${err instanceof Error ? err.message : String(err)}`, observationFailure: true };
      return;
    } finally {
      follower.dispose();
    }
    if (aborted()) return; // stopped following; the turn goes on
    // E202611031bd72813:S001 t5: EOF without a terminal event is an OBSERVATION failure (no real
    // terminal was ingested and the pid may still be alive) — never a synthetic completion. A drain
    // that DID see a terminal ends cleanly instead (the segment's turn-end marker closed it).
    if (sawTerminalInDrain && opts?.drain === true) return;
    // s3/t10: vibe has no native terminal row at all (run() itself synthesizes 'done' from the
    // process exit the same way) -- a seen turn-end marker is definitive proof the turn ended,
    // stronger evidence than pid liveness, so it classifies BEFORE the generic verifiedDead
    // fallback below. A host-loss synthesized marker (unknown:true) is always replay-unsafe,
    // regardless of any vibeOutcome (which a host-loss marker never carries anyway, written by
    // a different, non-vibeFinalize-aware call site); otherwise classify from the real written
    // vibeOutcome -- 'ok' is the only safe case, never inferred, never a flat unclassified error.
    if (mapper.id === 'vibe') {
      // Review r1 (a5afdf302): a read failure here (e.g. the segment rolling away mid-read)
      // must land in this function's own observation-failure handling, not escape uncaught --
      // readTurnEndMarker already treats a gone segment as "nothing to classify from", so only
      // a genuine read error (not file-not-found) can reach this catch.
      const vibeTurnEndMarker = await sessionOutput.readTurnEndMarker(req.cursor).catch(() => undefined);
      if (vibeTurnEndMarker !== undefined) {
        yield* finishQa(turnId, state);
        if (state.qa) { opts?.onDecoderState?.(decoderSnapshot(state, lastQaCursor)); opts?.onProgress?.(lastQaCursor); }
        const replayUnsafe = vibeTurnEndMarker.unknown === true || vibeTurnEndMarker.vibeOutcome !== 'ok';
        yield doneEvent(!replayUnsafe, undefined, replayUnsafe ? true : undefined);
        return;
      }
      // The marker is the ONE authoritative completion signal for a vibe turn; a verified-dead
      // pid proves nothing on its own -- close()'s own async chain (decodeSettled, vibeFinalize,
      // the export read, the marker write) may simply still be in flight. Never report a
      // confident terminal error from pid liveness alone here; always an observation failure,
      // so the caller retries rather than treating an in-flight write as a confirmed failure.
      yield { kind: 'error', turnId, message: 'the turn ended without a result', observationFailure: true };
      return;
    }
    // E202611031bd72813:S001 t5: EOF without a terminal event — a plain terminal error ONLY when a
    // recorded pid is verified dead; alive OR ABSENT pid is an observation failure (an absent pid
    // is unverifiable, never a synthetic completion).
    const verifiedDead = follower.check();
    yield { kind: 'error', turnId, message: 'the turn ended without a result', ...(verifiedDead ? {} : { observationFailure: true }) };
  }

  return { run, resume, cancel, stopTurnVerified, decide, registerPending, onDeliveryFailed, capabilities: { resume: mapper.resume } };
}

/** The decoder progress a reader reports with every checkpoint (selection ids, split marker, correlations). */
function decoderSnapshot(state: TurnState, position?: TurnCursor): {
  readonly selectionSeq: number;
  readonly selectionBuffer: string;
  readonly sessionId?: string | undefined;
  readonly toolCommands?: Readonly<Record<string, string>> | undefined;
  readonly editPaths?: Readonly<Record<string, string>> | undefined;
  /** ISSUE-516707441b5dc636: Codex item ids whose item.started already drew a tool row, and Claude task_id -> tool_use_id. */
  readonly startedCalls?: readonly string[] | undefined;
  readonly vibeTurnId?: string | undefined;
  readonly vibeDoneCalls?: readonly string[] | undefined;
  readonly taskCalls?: Readonly<Record<string, string>> | undefined;
  readonly qa?: QaAdapterCheckpoint | undefined;
  readonly qaMode?: 1 | 'blocked' | undefined;
} {
  const qa = position && state.qa ? qaSnapshot(state, position) : undefined;
  return {
    ...(qa ? { qa, qaMode: qa.blocked || qa.parser.mode === 'disabled' ? 'blocked' as const : 1 as const } : {}),
    selectionSeq: state.selectionSeq ?? 0,
    selectionBuffer: state.selectionBuffer ?? '',
    ...(state.sessionId !== undefined ? { sessionId: state.sessionId } : {}),
    ...(state.toolCommands !== undefined ? { toolCommands: { ...state.toolCommands } } : {}),
    ...(state.editPaths !== undefined ? { editPaths: { ...state.editPaths } } : {}), ...(state.startedCalls !== undefined ? { startedCalls: [...state.startedCalls] } : {}), ...(state.vibeTurnId !== undefined ? { vibeTurnId: state.vibeTurnId } : {}), ...(state.vibeDoneCalls !== undefined ? { vibeDoneCalls: [...state.vibeDoneCalls] } : {}), ...(state.taskCalls !== undefined ? { taskCalls: { ...state.taskCalls } } : {}),
  };
}

function failureMessage(provider: ProviderId, reason: unknown): string {
  const raw = reason instanceof Error ? reason.message : String(reason);
  return `${provider} turn failed: ${raw}`;
}

/**
 * Build the provider registry over injected deps. `available` reflects only the
 * agentic coding CLIs actually installed (per the binary probe) — Ollama and
 * other plain-completion providers are never members (k4).
 */
export function createProviderRegistry(deps: AdapterDeps): ProviderRegistry {
  const adapters = new Map<ProviderId, StreamAdapter>();
  const available: ProviderId[] = [];
  for (const id of ['claude', 'codex', 'vibe'] as const) {
    if (deps.isInstalled(id)) {
      adapters.set(id, makeStreamAdapter(MAPPERS[id], deps));
      available.push(id);
    }
  }
  return {
    available,
    get(id: ProviderId): StreamAdapter {
      const a = adapters.get(id);
      if (a === undefined) throw new Error(`unknown-provider: ${id} is not installed/registered`);
      return a;
    },
  };
}

/**
 * LLM chat titling (option 1): a SEPARATE one-shot over the provider — no `resume`, so it never
 * pollutes the real conversation — that asks for a short title for the chat's first message. It is
 * TIMEOUT-BOUNDED and abandons the iterator (`it.return()`) on timeout/error so a slow or hung CLI
 * can NEVER stall the caller (unlike a bare `for await`). Returns the raw model text (the caller
 * sanitizes) or undefined on any failure. vscode-free; the host injects this via deps.deriveTitle.
 */
export async function deriveChatTitle(
  providers: ProviderRegistry,
  input: { readonly provider: ProviderId; readonly prompt: string; readonly cwd: string; readonly model?: string | undefined; readonly effort?: string | undefined },
  opts?: { readonly timeoutMs?: number | undefined },
): Promise<string | undefined> {
  let adapter: StreamAdapter;
  try {
    adapter = providers.get(input.provider);
  } catch {
    return undefined;
  }
  const instruction =
    `Reply with ONLY a concise 3-6 word title (no quotes, no punctuation, no preamble) ` +
    `for a developer chat that begins with this message:\n\n${input.prompt}`;
  const req: TurnRequest = { provider: input.provider, prompt: instruction, cwd: input.cwd, ...(input.model !== undefined ? { model: input.model } : {}), ...(input.effort !== undefined ? { effort: input.effort } : {}) };
  let stopped = false;
  const it = adapter.run(req, { shouldSpawn: () => !stopped })[Symbol.asyncIterator]();
  const deadline = Date.now() + (opts?.timeoutMs ?? 8000);
  let turnId: string | undefined;
  let text = '';
  // The reliable stop is adapter.cancel(turnId) — it kills the CLI child, which ends the stream
  // (asyncIterator.return() cannot break a generator stuck in a no-yield await loop while a
  // .next() is pending — the S003 lesson). A zero-output turn has no turnId yet, so it cannot be
  // force-cancelled; real claude/codex emit an init event within ms, so slow titles are bounded.
  const stop = (val: string | undefined): string | undefined => {
    stopped = true;
    if (turnId !== undefined) {
      try {
        void adapter.cancel(turnId);
      } catch {
        /* already finished */
      }
    }
    try {
      void it.return?.(undefined);
    } catch {
      /* returning an already-finished iterator is a no-op */
    }
    return val;
  };
  try {
    for (;;) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) return stop(undefined);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<'timeout'>((r) => {
        timer = setTimeout(() => r('timeout'), remaining);
      });
      const res = await Promise.race([it.next(), timeout]);
      if (timer !== undefined) clearTimeout(timer);
      if (res === 'timeout') return stop(undefined);
      if (res.done === true) return stop(text);
      const ev = res.value;
      turnId = ev.turnId;
      if (ev.kind === 'assistant-delta') text += ev.text;
      else if (ev.kind === 'error' || (ev.kind === 'done' && !ev.ok)) return stop(undefined);
    }
  } catch {
    return stop(undefined);
  }
}

/**
 * E202611031bd72813:S001 t6: whether a stdin write reached the process. `stream.write()` returns
 * false on BACKPRESSURE — the chunk is already buffered and will be flushed — so that boolean is
 * NOT a delivery failure; only a destroyed or ended stream is undelivered.
 */
export function writeReachedStdin(stream: { readonly destroyed: boolean; readonly writableEnded: boolean }, writeOk: boolean): boolean {
  void writeOk; // false = backpressure: the chunk is buffered and will flush, so still delivered
  return !stream.destroyed && !stream.writableEnded;
}

// ---- production spawner (the only child_process user) ------------------------

/**
 * The production {@link SpawnFn}: spawns the CLI with node:child_process and
 * exposes stdout as decoded newline-delimited lines. This is the sole place the
 * extension launches the chat CLI — directly, never through the daemon IPC (k1),
 * and with no HTTP/REST client (k2).
 */
export const nodeSpawner: SpawnFn = (command, args, opts) => {
  // stdin is a pipe (not 'ignore') so the review-mode permission-decision relay can
  // write a control line back to the CLI (S004 write() seam); stdout/stderr piped as before.
  // ISSUE-2284d9b4: with closeInput the CLI gets no input stream at all, so one that reads its
  // input to the end before starting (codex exec) starts at once.
  const stdin = opts.closeInput === true ? 'ignore' : 'pipe';
  // Off Windows the CLI leads its own process group (detached), so a stop reaches every
  // process it started, not just the direct child.
  const ownGroup = process.platform !== 'win32';
  // With a session output the CLI writes its stdout and stderr straight into the session's
  // files (append mode), so its output survives whatever happens to this extension host.
  const out = opts.output;
  const fds = out !== undefined ? [openSync(out.outPath, 'a'), openSync(out.errPath, 'a')] : undefined;
  let child: ReturnType<typeof nodeChildSpawn>;
  try {
    child = nodeChildSpawn(command, [...args], {
      cwd: opts.cwd,
      stdio: fds !== undefined ? [stdin, fds[0]!, fds[1]!] : [stdin, 'pipe', 'pipe'],
      detached: ownGroup,
      ...(opts.env !== undefined ? { env: opts.env } : {}),
    });
  } finally {
    // The child holds its own copies of the descriptors; ours are not needed after spawn.
    for (const fd of fds ?? []) closeSync(fd);
  }
  const qaChild = captureQaNativeChild(child, ownGroup, out?.cursor);
  // write callbacks report failures to the adapter; the error event must also be handled.
  child.stdin?.on('error', () => {});
  let exited = false;
  child.on('exit', () => {
    exited = true;
  });
  let cursor = out?.cursor;
  let stderrBuf = '';
  onUtf8Data(child.stderr, (decodedChunk, chunkBytes) => {
    stderrBuf += decodedChunk;
  });

  let resolveSpawnErr!: (e: NodeJS.ErrnoException | undefined) => void;
  const spawnError = new Promise<NodeJS.ErrnoException | undefined>((r) => {
    resolveSpawnErr = r;
  });
  let resolveExit!: (v: { code: number | null; signal: string | null }) => void;
  const exit = new Promise<{ code: number | null; signal: string | null }>((r) => {
    resolveExit = r;
  });
  let spawned = false;
  child.on('spawn', () => {
    spawned = true;
    resolveSpawnErr(undefined);
  });
  child.on('error', (err: NodeJS.ErrnoException) => {
    if (!spawned) resolveSpawnErr(err);
    resolveExit({ code: null, signal: null });
  });
  if (opts.gracefulLeader === true) {
    // The worker's death is confirmed at exit even if a paused reader has
    // not drained its pipe yet. Waiting for close would stall cancellation.
    child.on('exit', (code, signal) => resolveExit({ code, signal }));
  }
  child.on('close', (code, signal) => {
    exited = true;
    resolveExit({ code, signal });
  });

  async function* lines(): AsyncIterable<string> {
    if (out !== undefined) {
      // Read the turn's segment of the session file, until the process has exited and it is read.
      for await (const r of out.tail(out.cursor, () => exited)) {
        cursor = r.cursor;
        yield r.line;
      }
      return;
    }
    let buf = '';
    const stdout = child.stdout;
    if (stdout === null) return;
    stdout.setEncoding('utf8');
    for await (const chunk of stdout) {
      buf += chunk as string;
      let nl = buf.indexOf('\n');
      while (nl !== -1) {
        yield buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        nl = buf.indexOf('\n');
      }
    }
    if (buf !== '') yield buf;
  }

  return {
    ...(qaChild ? { qaChild } : {}),
    lines,
    stderr: () => (out !== undefined ? out.errTail() : stderrBuf),
    exit,
    spawnError,
    get pid() {
      return child.pid;
    },
    get cursor() {
      return cursor;
    },
    kill: (signal = 'SIGTERM') => {
      const pid = child.pid;
      // The CLI leads its group (detached): signal the group; else, or once it is gone, the child.
      if (ownGroup && pid !== undefined && (signal === 'SIGKILL' || opts.gracefulLeader !== true) && signalGroup(pid, signal)) return;
      child.kill(signal);
    },
    endInput: () => {
      const input = child.stdin;
      if (input !== null && !input.destroyed && !input.writableEnded) input.end();
    },
    write: (data: string, onError?: (err: unknown) => void) => {
      // E202611031bd72813:S001 t6: report whether the write reached the process. A closed/absent
      // stdin (destroyed/ended/writableEnded) returns false synchronously — never delivered —
      // and an ASYNC write failure is reported through onError (decide re-registers the request,
      // so it stays actionable). Never throws into the stream loop.
      const stdin = child.stdin;
      if (stdin === null || stdin === undefined) return false;
      if (stdin.destroyed || stdin.writableEnded || stdin.writableFinished) return false;
      try {
        // write() returns false on BACKPRESSURE: the chunk is already buffered and will be
        // flushed, so it counts as delivered — only a destroyed/closed stream is not.
        const ok = stdin.write(data, (err) => {
          if (err !== null && err !== undefined) {
            onError?.(err); // the caller (decide) re-registers the request; no logger in this seam
          }
        });
        return writeReachedStdin(stdin, ok);
      } catch {
        return false;
      }
    },
  };
};

/** Default binary probe: is the CLI resolvable on PATH? Uses a synchronous `which`/`where` check. */
export const defaultBinaryProbe: BinaryProbe = (id) => {
  const bin = BINARY[id];
  try {
    if (process.platform === 'win32') {
      execFileSync('where', [bin], { stdio: 'ignore' });
    } else {
      execFileSync('sh', ['-c', `command -v ${bin}`], { stdio: 'ignore' });
    }
    return true;
  } catch {
    return false;
  }
};

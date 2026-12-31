import { reviewUnavailable } from '../workflow/review-unavailable.js';
/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Streaming socket client for the daemon `workflow.run` operation.
 *
 * `src/cli/client.ts`'s `rpc()` is UNARY — it closes on the first line — so it
 * cannot drive a streaming op. This client instead opens a socket to the
 * daemon, sends a `{ stream: true, method: 'workflow.run' }` request, and reads
 * newline-delimited frames `{ id, stream, data }` until a terminal `done`
 * (resolve) or `error` (reject). Intermediate `progress` / `delta` frames are
 * forwarded to `opts.onFrame` — the MCP tool maps them to `notifications/progress`.
 *
 * Aborting `opts.signal` destroys the socket. The daemon's IPC server aborts a
 * streaming handler when its client socket closes (see `daemon/server.ts` —
 * socket `close`/`error` → `AbortController.abort()`), and `workflow.run`
 * threads that signal through `runWorkflowServerSide` (checked at every step),
 * so destroying the socket is a REAL mid-run abort, not just a stop-forwarding.
 */

import { onUtf8Data } from '../shared/utf8-stream.js';
import { StringDecoder } from 'node:string_decoder';
import { createConnection, type Socket } from 'node:net';
import { PATHS } from '../shared/paths.js';
import { getLogger } from '../shared/logger.js';
import type { RunWorkflowResult, WorkflowProgress } from '../daemon/workflow-rpc.js';
import type { RunStatus } from '../daemon/workflow-run-registry.js';
import type { WorkflowApproveResult, WorkflowCorrectResult } from '../workflow/gates.js';
import type { StepClient } from '../shared/step-context.js';
import type { ProjectTempLocation } from '../shared/managed-temp-authority.js';
import type { ManagedTempOperation } from '../shared/managed-temp-ipc.js';
import type { WorkflowPendingError, WorkflowPendingResult } from '../workflow/pending.js';
import type { DocGenOutcome, RenderedDocumentShell, SerializableDocTypeRegistration } from '../docgen/types.js';
import type { InsrcGuideResult } from '../daemon/guide-sections.js';
import type { WorkflowReviewDone } from '../daemon/workflow-review-rpc.js';
import type {
	CodeReviewFreshnessResult, CodeReviewGroundingResult,
	CodeReviewStreamParams, CodeReviewStreamResult, ReviewArtifactStreamParams, ReviewStreamFailure, ReviewStreamOpts,
} from '../shared/review-stream.js';

// Moved to src/shared/review-stream.ts (Epic c2ba6fa6, Story s11) so the
// daemon's in-process review client can use them too; re-exported here so
// existing importers are unchanged.
export { ReviewStreamError } from '../shared/review-stream.js';
export type {
	CodeReviewStreamParams, CodeReviewStreamResult, ReviewArtifactStreamParams, ReviewStreamFailure, ReviewStreamOpts,
} from '../shared/review-stream.js';

const log = getLogger('mcp:workflow-run');

let _nextId = 1;

/** Params for a daemon `workflow.run` — a subset of the daemon's
 *  `WorkflowRunParams` (see `daemon/workflow-rpc.ts`). */
export interface RunWorkflowStreamParams {
	readonly repo?:     string | undefined;
	readonly workflow:  string;
	readonly focus:     string;
	readonly params?:   Record<string, unknown> | undefined;
	/** Legacy request flag; reports review unavailability without starting review work. */
	readonly review?:   boolean | undefined;
}

/** Terminal `done` payload from the daemon (`workflow-rpc.ts` runStart). */
export interface RunWorkflowStreamResult {
	readonly path:     string;
	readonly runId:    string;
	readonly model:    string;
	readonly artifact: unknown;
	readonly review?:  unknown;
	/** Team repos only (draft hook): whether every unit of the draft has its tracker issue. */
	readonly issueReadiness?: unknown | undefined;
	/** Team repos only, when the draft is not ready: what the author is told. */
	readonly notice?:  string | undefined;
}

export interface RunWorkflowStreamOpts {
	/** Forward each non-terminal frame. `stream` is `'progress'` (a
	 *  `StageProgressEvent`) or `'delta'` (a `TokenProgressEvent`). */
	readonly onFrame: (stream: 'progress' | 'delta', data: unknown) => void;
	/** Abort the run mid-stream — destroys the socket → daemon aborts. */
	readonly signal?: AbortSignal | undefined;
}

/** Test seam: inject the socket factory. Defaults to the daemon socket. */
export interface RunWorkflowStreamDeps {
	readonly connect?: (() => Socket) | undefined;
}

/** One frame off the daemon stream. `id` is echoed by the IPC server. */
interface DaemonFrame {
	readonly id?:    number;
	readonly stream: 'progress' | 'delta' | 'done' | 'error';
	readonly data:   unknown;
}

/**
 * Drive the daemon `workflow.run` streaming op. Forwards `progress` / `delta`
 * frames to `opts.onFrame`; resolves on `done`; rejects on `error`, an aborted
 * `opts.signal`, an unreachable daemon, or a socket close before completion.
 */
export function runWorkflowStream(
	params: RunWorkflowStreamParams,
	opts:   RunWorkflowStreamOpts,
	deps:   RunWorkflowStreamDeps = {},
): Promise<RunWorkflowStreamResult> {
	return new Promise<RunWorkflowStreamResult>((resolve, reject) => {
		const socket = deps.connect !== undefined ? deps.connect() : createConnection(PATHS.sockFile);
		let   buffer  = '';
		let   settled = false;

		const cleanup = (): void => {
			opts.signal?.removeEventListener('abort', onAbort);
			socket.removeListener('data', onData);
		};
		/** Run the terminal action once; later frames/events are ignored. */
		const finish = (action: () => void): void => {
			if (settled) return;
			settled = true;
			cleanup();
			action();
		};

		function onAbort(): void {
			finish(() => {
				socket.destroy();
				reject(new Error('workflow.run: aborted by client'));
			});
		}

		// Already aborted before we even connected — bail immediately.
		if (opts.signal?.aborted) { onAbort(); return; }
		opts.signal?.addEventListener('abort', onAbort);

		socket.on('connect', () => {
			const req = {
				id:     _nextId++,
				method: 'workflow.run',
				stream: true,
				client: { label: 'mcp', pid: process.pid }, // self-identify to the daemon registry (Story s4)
				params: {
					workflow: params.workflow,
					focus:    params.focus,
					...(params.repo   !== undefined ? { repo:   params.repo }   : {}),
					...(params.params !== undefined ? { params: params.params } : {}),
					...(params.review !== undefined ? { review: params.review } : {}),
				},
			};
			socket.write(JSON.stringify(req) + '\n');
		});

		const decoder = new StringDecoder('utf8');
		function onData(chunk: Buffer): void {
			buffer += decoder.write(chunk);
			const lines = buffer.split('\n');
			buffer = lines.pop() ?? '';   // keep the partial trailing line

			for (const line of lines) {
				if (!line.trim()) continue;
				let frame: DaemonFrame;
				try {
					frame = JSON.parse(line) as DaemonFrame;
				} catch {
					finish(() => {
						socket.destroy();
						reject(new Error('workflow.run: invalid frame from daemon'));
					});
					return;
				}
				if (frame.stream === 'progress' || frame.stream === 'delta') {
					opts.onFrame(frame.stream, frame.data);
				} else if (frame.stream === 'done') {
					const data = frame.data as RunWorkflowStreamResult;
					finish(() => { socket.end(); resolve(data); });
					return;
				} else if (frame.stream === 'error') {
					const data = frame.data as { error?: string } | undefined;
					finish(() => {
						socket.end();
						reject(new Error(data?.error ?? 'workflow.run: daemon error'));
					});
					return;
				}
				// Unknown stream kind — ignore (forward-compatible).
			}
		}
		socket.on('data', onData);

		socket.on('error', (err: NodeJS.ErrnoException) => {
			finish(() => {
				if (err.code === 'ENOENT' || err.code === 'ECONNREFUSED') {
					reject(new Error('daemon is not running — start it with: insrc daemon start'));
				} else {
					reject(err);
				}
			});
		});

		socket.on('close', () => {
			// A close before any terminal frame is an abnormal end.
			finish(() => {
				log.warn({ workflow: params.workflow }, 'workflow.run: socket closed before completion');
				reject(new Error('workflow.run: connection closed before completion'));
			});
		});
	});
}

// ---------------------------------------------------------------------------
// Unary start/poll/abort client — the async (non-streaming) `workflow.run`
// lifecycle. `startRun` kicks a detached daemon run and returns its runId;
// `pollRun` fetches new progress frames + the terminal result via a cursor;
// `abortRun` cancels mid-run. Same socket framing as `src/cli/client.ts`'s
// `rpc()` (one request → one `{ id, result | error }` line → close).
// ---------------------------------------------------------------------------

/** Test seam: inject the socket factory for the unary calls. */
export interface UnaryRpcDeps {
	readonly connect?: (() => Socket) | undefined;
	readonly timeoutMs?: number | undefined;
}

/** Send one JSON-RPC request to the daemon and resolve its `result`. Rejects on
 *  a daemon error, an unreachable socket, or an unparseable line. */
function unaryRpc<T>(method: string, params: unknown, deps: UnaryRpcDeps): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const socket = deps.connect !== undefined ? deps.connect() : createConnection(PATHS.sockFile);
		let   buffer = '';
		if (deps.timeoutMs !== undefined) {
			socket.setTimeout(deps.timeoutMs, () => socket.destroy(new Error('daemon request timed out')));
			socket.once('close', () => reject(new Error('daemon closed the connection before responding')));
		}

		socket.on('connect', () => {
			socket.write(JSON.stringify({ id: _nextId++, method, params, client: { label: 'mcp', pid: process.pid } }) + '\n');
		});
		onUtf8Data(socket, (decodedChunk, chunkBytes) => {
			buffer += decodedChunk;
			const lines = buffer.split('\n');
			buffer = lines.pop() ?? '';
			for (const line of lines) {
				if (!line.trim()) continue;
				try {
					const res = JSON.parse(line) as { error?: string; result?: unknown };
					socket.end();
					if (res.error !== undefined) reject(new Error(res.error));
					else                          resolve(res.result as T);
				} catch {
					socket.end();
					reject(new Error('invalid response from daemon'));
				}
				return;
			}
		});
		socket.on('error', (err: NodeJS.ErrnoException) => {
			if (err.code === 'ENOENT' || err.code === 'ECONNREFUSED') {
				reject(new Error('daemon is not running — start it with: insrc daemon start'));
			} else {
				reject(err);
			}
		});
	});
}

/** Result of `workflow.run.start` — the detached run's id. */
export interface StartRunResult {
	readonly runId: string;
}

/** Result of `workflow.run.poll` — new frames since the caller's cursor + the
 *  status, plus the terminal `result`/`error` once done. Mirrors the daemon
 *  registry's `PollResult`. */
export interface PollRunResult {
	readonly status:  RunStatus | 'unknown';
	readonly frames:  WorkflowProgress[];
	readonly cursor:  number;
	readonly model?:  string | undefined;
	readonly result?: RunWorkflowResult | undefined;
	readonly error?:  string | undefined;
}

/** Start a detached daemon workflow run; returns its runId immediately. */
export function startRun(params: RunWorkflowStreamParams & { client?: StepClient | undefined }, deps: UnaryRpcDeps = {}): Promise<StartRunResult> {
	return unaryRpc<StartRunResult>('workflow.run.start', {
		workflow: params.workflow,
		focus:    params.focus,
		...(params.repo   !== undefined ? { repo:   params.repo }   : {}),
		...(params.params !== undefined ? { params: params.params } : {}),
		...(params.review !== undefined ? { review: params.review } : {}),
		...(params.client !== undefined ? { client: params.client } : {}),
	}, deps);
}

/** Poll a detached run for new progress frames + status. */
export function pollRun(runId: string, cursor: number, deps: UnaryRpcDeps = {}): Promise<PollRunResult> {
	return unaryRpc<PollRunResult>('workflow.run.poll', { runId, cursor }, deps);
}

/** Ask the daemon which registered repo contains `cwd` (most-specific on
 *  nesting), or null when none does. Rejects (surfacing an unreachable-daemon
 *  error) rather than resolving null when the socket is down, so a broken
 *  daemon is never misread as "no repo". */
export function resolveRepoForCwd(cwd: string, deps: UnaryRpcDeps = {}): Promise<string | null> {
	return unaryRpc<{ path: string | null }>('repo.resolveForCwd', { cwd }, deps).then(r => r.path);
}

export function resolveProjectTemp(fullProjectPath: string, deps: UnaryRpcDeps = {}): Promise<ProjectTempLocation> {
	return unaryRpc<ProjectTempLocation>('temp.resolve', { fullProjectPath }, deps);
}

export function managedTempCall<T = unknown>(operation: ManagedTempOperation, args: unknown): Promise<T> {
	return unaryRpc<T>(`temp.${operation}`, args, { timeoutMs: 10_000 });
}

/** Forward a workflow-approval request to the daemon `workflow.approve` IPC
 *  (single artifact by path, or batch by epicHash). Pure forward — approval
 *  logic lives daemon-side in approveWorkflowTarget. */
export function approveWorkflow(
	req: { repo: string; artifactPath?: string; epicHash?: string; overrideReview?: string; defer?: string },
	deps: UnaryRpcDeps = {},
): Promise<WorkflowApproveResult> {
	return unaryRpc<WorkflowApproveResult>('workflow.approve', req, deps);
}

/** Forward a correction request to the daemon `workflow.correct` IPC (one artifact by path).
 *  Pure forward -- correction logic lives daemon-side in correctWorkflowTarget. */
export function correctWorkflow(
	req: { repo: string; artifactPath: string; note?: string; expectedHeadHash: string },
	deps: UnaryRpcDeps = {},
): Promise<WorkflowCorrectResult | { error: string }> {
	return unaryRpc<WorkflowCorrectResult | { error: string }>('workflow.correct', req, deps);
}

/** Forward an end-record request to the daemon `workflow.end` IPC (Story e1bfe4a4e63b6e95/s1). Pure forward -- the
 *  daemon's handleWorkflowEnd answers the record's end or a structured refusal (`{ error, detail, ... }`). */
export function endWorkflowRecord(
	req: { repo: string; artifactPath: string; expectedHeadHash: string; op: 'withdraw' | 'supersede'; reason?: string; supersededBy?: string },
	deps: UnaryRpcDeps = {},
): Promise<Record<string, unknown>> {
	return unaryRpc<Record<string, unknown>>('workflow.end', req, deps);
}

/** Forward a revise request to the daemon `workflow.revise` IPC (Story e1bfe4a4e63b6e95/s2). Pure forward -- the daemon's
 *  handleWorkflowRevise answers the record's new draft revision or a structured refusal (`{ error, detail, ... }`). */
export function reviseWorkflowRecord(
	req: { repo: string; artifactPath: string; expectedHeadHash: string; body: Record<string, unknown>; citations?: unknown[]; reason: string },
	deps: UnaryRpcDeps = {},
): Promise<Record<string, unknown>> {
	return unaryRpc<Record<string, unknown>>('workflow.revise', req, deps);
}

/** Forward a definition note to the daemon `workflow.proposeDefinitionNote` IPC (Story e1bfe4a4e63b6e95/s6). Pure forward --
 *  the daemon answers `{ amendmentId }` for the pending AMD or a coded refusal (`{ error, detail }`). It never approves. */
export function proposeDefinitionNoteWorkflow(
	req: { repo: string; epicHash: string; target: Record<string, unknown>; effect: Record<string, unknown>; reason: string; decidingRecord?: string; rationale?: string },
	deps: UnaryRpcDeps = {},
): Promise<Record<string, unknown>> {
	return unaryRpc<Record<string, unknown>>('workflow.proposeDefinitionNote', req, deps);
}

/** Forward an acknowledgement to the daemon `workflow.ackDrift` IPC (Story e1bfe4a4e63b6e95/s3). Pure forward -- the daemon's
 *  handleWorkflowAckDrift answers the DriftResolution or a structured refusal (`{ error, detail, ... }`). */
export function ackDriftWorkflow(
	req: { repo: string; artifactPath: string; expectedHeadHash: string; reason: string },
	deps: UnaryRpcDeps = {},
): Promise<Record<string, unknown>> {
	return unaryRpc<Record<string, unknown>>('workflow.ackDrift', req, deps);
}

/** Forward a resume request to the daemon `workflow.resumeDeferred` IPC (Story e1bfe4a4e63b6e95/s1). Pure forward --
 *  the daemon clears the deferral and answers the bugfix advance's followOn and nextCall, or a structured refusal. */
export function resumeDeferredWorkflow(
	req: { repo: string; artifactPath: string; expectedHeadHash: string },
	deps: UnaryRpcDeps = {},
): Promise<Record<string, unknown>> {
	return unaryRpc<Record<string, unknown>>('workflow.resumeDeferred', req, deps);
}

/** Forward a pending-list request to the daemon `workflow.pending` IPC: the
 *  artifacts still awaiting approval, or a structured `{ error }`. Pure forward. */
export function pendingWorkflow(
	req: { repo: string },
	deps: UnaryRpcDeps = {},
): Promise<WorkflowPendingResult | WorkflowPendingError> {
	return unaryRpc<WorkflowPendingResult | WorkflowPendingError>('workflow.pending', req, deps);
}

/** One declared name resolved to an openable, hash-mismatched record: `requestedName` is exactly the name
 *  the caller declared, `artifactId` the RESOLVED canonical id (never the caller's own alias -- a path name
 *  cannot itself be used for an evidence read). `mdPath` is always '': a correction target is never opened
 *  from its rendered document, which can be stale relative to the canonical head. */
export interface CorrectionPresentable {
	readonly requestedName: string;
	readonly artifactId:    string;
	readonly mdPath:        '';
	/** The raw file hash (journal.ts's headHashOf) of the exact content read to decide this is
	 *  presentable; carry it as insrc_workflow_correct's own expectedHeadHash to bind the eventual
	 *  correction call back to this exact preview. */
	readonly headHash:      string;
	/** The exact content this headHash was computed from -- the WHOLE of what the lifecycle hash covers. */
	readonly description:   string;
	readonly body:          Readonly<Record<string, unknown>>;
	readonly citations:     readonly unknown[];	/** Story e1bfe4a4 s3: the record's drift flag, when it carries one. */
	readonly drift?:        Readonly<Record<string, unknown>> | undefined;
}

/** Forward a request to the daemon `workflow.correctionPresentable` IPC: which of `names` identify a
 *  hash-mismatched artifact, and where each one opens (insrc_present's fallback for a name its own pending
 *  list does not recognize, e.g. a TASK or an already-approved head). Pure forward; read-only daemon-side. */
export function correctionPresentableWorkflow(
	req: { repo: string; names: readonly string[] },
	deps: UnaryRpcDeps = {},
): Promise<{ presentable: readonly CorrectionPresentable[] } | { error: string }> {
	return unaryRpc<{ presentable: readonly CorrectionPresentable[] } | { error: string }>('workflow.correctionPresentable', req, deps);
}

/** One declared name resolved to an APPROVED record workflow.revise accepts (Story e1bfe4a4 s2): its digest and
 *  the exact content that digest covers, so insrc_workflow_revise's caller can bind to what the user was shown. */
export interface RevisionPresentable {
	readonly requestedName: string;
	readonly artifactId:    string;
	readonly headHash:      string;
	readonly status:        string;
	readonly description:   string;
	readonly body:          Readonly<Record<string, unknown>>;
	readonly citations:     readonly unknown[];
	/** Story e1bfe4a4 s3: the record's drift flag, when it carries one. */
	readonly drift?:        Readonly<Record<string, unknown>> | undefined;
	/** false for a flagged completed record: acknowledgeable, never revisable. */
	readonly revisable?:    false | undefined;
	/** true for an open Epic or Story unit record: endable (insrc_workflow_end) only. */
	readonly endOnly?:      true | undefined;
}

/** Forward to the daemon `workflow.revisionPresentable` IPC: which of `names` are approved revisable records
 *  (insrc_present's fallback for a name neither the pending list nor the correction check resolves). Read-only. */
export function revisionPresentableWorkflow(
	req: { repo: string; names: readonly string[] },
	deps: UnaryRpcDeps = {},
): Promise<{ presentable: readonly RevisionPresentable[] } | { error: string }> {
	return unaryRpc<{ presentable: readonly RevisionPresentable[] } | { error: string }>('workflow.revisionPresentable', req, deps);
}

/** Abort a detached run mid-flight. */
export function abortRun(runId: string, deps: UnaryRpcDeps = {}): Promise<{ ok: boolean }> {
	return unaryRpc<{ ok: boolean }>('workflow.run.abort', { runId }, deps);
}

/** Compatibility helper: code review is unavailable; never open a connection. */
export async function fetchCodeReviewGrounding(
	params: { repo: string; epicHash: string; storyId: string },
	deps: UnaryRpcDeps = {},
): Promise<CodeReviewGroundingResult> { return reviewUnavailable('code'); }

/** Compatibility helper: code review is unavailable; never open a connection. */
export async function fetchCodeReviewFreshness(
	params: { repo: string; epicHash: string; storyId: string; changedFiles: readonly string[] },
	deps: UnaryRpcDeps = {},
): Promise<CodeReviewFreshnessResult> { return reviewUnavailable('code'); }

/** Forward a docgen generation request to the daemon `docgen.generate` IPC. The
 *  read happens entirely inside the daemon (k2/ac2) — only the finished outcome
 *  crosses back. `params` is the whole `{ docType, repo, ...perTypeFields }`. */
export function docgenGenerate(
	params: Record<string, unknown>,
	deps: UnaryRpcDeps = {},
): Promise<DocGenOutcome<RenderedDocumentShell>> {
	return unaryRpc<DocGenOutcome<RenderedDocumentShell>>('docgen.generate', params, deps);
}

/** Enumerate the registered docgen doc types via the daemon `docgen.list` IPC —
 *  the single registry source the MCP tool derives its input schema from (k4). */
export function docgenList(
	deps: UnaryRpcDeps = {},
): Promise<{ docTypes: readonly SerializableDocTypeRegistration[] }> {
	return unaryRpc<{ docTypes: readonly SerializableDocTypeRegistration[] }>('docgen.list', {}, deps);
}

/** insrc_guide (sc2): fetch one workflow's guidance section via the daemon
 *  `guide.get` IPC — the read + partition happen inside the daemon over the
 *  canonical steering asset; only the structured result crosses back. */
export function guideGet(
	params: { workflow: string },
	deps: UnaryRpcDeps = {},
): Promise<InsrcGuideResult> {
	return unaryRpc<InsrcGuideResult>('guide.get', params, deps);
}

/** insrc_guide (sc2): list the workflow keys with an authored guidance section
 *  via the daemon `guide.list` IPC. */
export function guideList(
	deps: UnaryRpcDeps = {},
): Promise<{ workflows: string[] }> {
	return unaryRpc<{ workflows: string[] }>('guide.list', {}, deps);
}

// ---------------------------------------------------------------------------
// Review requests — the two daemon reviews the review tools ask for when the
// work was authored by the controller: `workflow.review` (a design artifact)
// and `codeReview.run` (a Story's code).
//
// Built like `runWorkflowStream`, with one required difference. For a stream
// request it has no handler for, the daemon answers with a PLAIN line,
// `{ id, error: 'unknown method: …' }`, that has no `stream` field, and it
// leaves the socket open. `runWorkflowStream` ignores every line that is not a
// stream frame, so against an older daemon it would wait out its whole timer
// and report a timeout. These helpers treat a plain line as final.
// ---------------------------------------------------------------------------

export interface ReviewStreamDeps {
	readonly connect?:    (() => Socket) | undefined;
}

export function reviewArtifactStream(
	params: ReviewArtifactStreamParams,
	opts:   ReviewStreamOpts,
	deps:   ReviewStreamDeps = {},
): Promise<WorkflowReviewDone> { return reviewUnavailable(); }

/** Ask the daemon to review a Story's code (`codeReview.run`). */
export function codeReviewStream(
	params: CodeReviewStreamParams,
	opts:   ReviewStreamOpts,
	deps:   ReviewStreamDeps = {},
): Promise<CodeReviewStreamResult> { return reviewUnavailable('code'); }
